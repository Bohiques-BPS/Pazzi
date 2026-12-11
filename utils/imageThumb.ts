/**
 * Miniatura de una imagen de Cloudinary al tamaño en que se muestra.
 *
 * Las imágenes subidas se guardan tal cual (fotos de 2-4 MB); en listas y tarjetas se muestran a
 * 40-300 px. Cloudinary sirve una versión reducida si se le pide en la URL:
 *   f_auto  → formato liviano que el navegador soporte (webp/avif)
 *   q_auto  → calidad automática
 *   c_limit,w_N → ancho máximo N (sin agrandar las pequeñas)
 * Se pide al doble del ancho mostrado para pantallas retina. Las URLs que no son de Cloudinary
 * (disco local, logos del sistema, data:) se devuelven igual.
 */
export function thumbUrl<T extends string | null | undefined>(url: T, displayWidth: number): T {
  if (!url) return url;
  const m = /^(https?:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(.+)$/.exec(url);
  if (!m) return url;
  const rest = m[2];
  const first = rest.split('/')[0];
  // Ya trae una transformación (p. ej. "w_200,c_fill"): no se toca.
  if (/^[a-z]{1,3}_/.test(first) && !/^v\d+$/.test(first)) return url;
  const w = Math.min(2000, Math.max(32, Math.round(displayWidth * 2)));
  return `${m[1]}f_auto,q_auto,c_limit,w_${w}/${rest}` as T;
}
