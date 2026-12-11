/**
 * Imágenes que el usuario sube: validación antes de la vista previa y reducción en el navegador.
 *
 * Las fotos de celular pesan 4-12 MB. Antes de subirlas se reducen en el navegador (lado mayor
 * según el uso (ver IMAGE_MAX_SIDE), JPEG/WebP de buena calidad): la subida es más rápida y no choca con el límite del
 * servidor de imágenes. El servidor además las vuelve a limitar al guardarlas (Cloudinary).
 */

/** Tamaño máximo que se SUBE (después de reducir). Cloudinary rechaza archivos muy pesados. */
export const MAX_IMAGE_MB = 5;
/** Tamaño máximo que se acepta al ELEGIR una foto que el navegador puede reducir (JPEG/PNG/WebP). */
export const MAX_SOURCE_IMAGE_MB = 30;

/**
 * Lado mayor (px) con que se guarda cada tipo de imagen. Las listas usan miniaturas aparte
 * (utils/imageThumb.ts); esto define la versión "grande" que se ve al abrirla.
 */
export const IMAGE_MAX_SIDE = {
    /** Foto de perfil, logo, categoría, imagen del proyecto: se ven pequeñas. */
    small: 800,
    /** Productos: la tienda en línea y la ficha los muestran grandes. */
    product: 1200,
    /** Adjuntos (chat, tareas, notas, comprobantes): legible la letra de una factura fotografiada. */
    attachment: 1600,
    /** Banner de la tienda en línea: ocupa todo el ancho. */
    banner: 2000,
} as const;

const MAX_SIDE = IMAGE_MAX_SIDE.attachment;
/** Formatos que el navegador puede abrir y volver a guardar más livianos. */
const SHRINKABLE = /^image\/(jpe?g|png|webp|bmp)$/i;

/** Mensaje de error si el archivo no sirve como imagen (o null si está bien). */
export function imageFileError(file: File, maxMb?: number): string | null {
    if (!/^image\//.test(file.type || '')) return 'El archivo no es una imagen.';
    const limit = maxMb ?? (SHRINKABLE.test(file.type) ? MAX_SOURCE_IMAGE_MB : MAX_IMAGE_MB);
    if (file.size > limit * 1024 * 1024) {
        const mb = (file.size / (1024 * 1024)).toFixed(1);
        return `La imagen pesa ${mb} MB; el máximo es ${limit} MB. Use una imagen más liviana.`;
    }
    return null;
}

/** Mensaje del servidor al fallar la subida (o uno genérico). */
export async function uploadErrorMessage(res: Response): Promise<string> {
    const body = await res.json().catch(() => null);
    if (res.status === 413) return `La imagen es demasiado pesada para el servidor (máx. ${MAX_IMAGE_MB} MB).`;
    return (body && (body.error || body.message)) || 'No se pudo subir la imagen al servidor.';
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
    return new Promise(resolve => canvas.toBlob(b => resolve(b), type, quality));
}

async function decode(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
    // createImageBitmap respeta la orientación EXIF (fotos de celular giradas).
    if (typeof createImageBitmap === 'function') {
        try {
            const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
            return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
        } catch { /* cae al <img> */ }
    }
    const url = URL.createObjectURL(file);
    try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const i = new Image();
            i.onload = () => resolve(i);
            i.onerror = () => reject(new Error('decode'));
            i.src = url;
        });
        return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
    } catch (e) {
        URL.revokeObjectURL(url);
        throw e;
    }
}

/**
 * Reduce una imagen en el navegador antes de subirla. Devuelve el mismo archivo si no es una
 * imagen reducible (GIF, SVG, HEIC, documentos…), si ya es liviana y pequeña, o si algo falla
 * (nunca impide la subida por esto).
 */
export async function shrinkImage(file: File, maxSide: number = MAX_SIDE): Promise<File> {
    if (!file || !SHRINKABLE.test(file.type || '')) return file;
    let decoded: Awaited<ReturnType<typeof decode>> | null = null;
    try {
        decoded = await decode(file);
        const { width, height } = decoded;
        if (!width || !height) return file;
        const scale = Math.min(1, maxSide / Math.max(width, height));
        // Ya es pequeña y liviana: se deja tal cual.
        if (scale === 1 && file.size <= 1.5 * 1024 * 1024) return file;

        const w = Math.round(width * scale), h = Math.round(height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return file;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(decoded.source, 0, 0, w, h);

        // PNG/WebP pueden tener transparencia (logos): se guardan en WebP, que la conserva; si el
        // navegador no sabe crear WebP, en PNG. Las fotos (JPEG/BMP) van en JPEG.
        const keepAlpha = /png|webp/i.test(file.type);
        let blob: Blob | null = null;
        let type = 'image/jpeg';
        if (keepAlpha) {
            blob = await canvasToBlob(canvas, 'image/webp', 0.9);
            type = 'image/webp';
            if (!blob || blob.type !== 'image/webp') { blob = await canvasToBlob(canvas, 'image/png', 1); type = 'image/png'; }
        } else {
            blob = await canvasToBlob(canvas, 'image/jpeg', 0.85);
        }
        if (!blob || blob.size >= file.size) return file; // no mejoró: se sube la original
        const ext = type === 'image/jpeg' ? 'jpg' : type.split('/')[1];
        const name = (file.name || 'imagen').replace(/\.[^.]+$/, '') + '.' + ext;
        return new File([blob], name, { type, lastModified: Date.now() });
    } catch {
        return file;
    } finally {
        decoded?.close();
    }
}

/**
 * ¿Pasa del límite? Las fotos que el navegador reduce antes de subir (JPEG/PNG/WebP) se aceptan
 * hasta MAX_SOURCE_IMAGE_MB; el resto (GIF, HEIC, videos, documentos) usa el límite indicado.
 */
export function fileTooBig(file: File, maxMb: number): boolean {
    const limit = SHRINKABLE.test(file.type || '') ? Math.max(maxMb, MAX_SOURCE_IMAGE_MB) : maxMb;
    return file.size > limit * 1024 * 1024;
}
