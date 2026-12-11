import DOMPurify from 'dompurify';

/**
 * Limpia HTML de usuarios (descripciones, notas, mensajes del chat) antes de mostrarlo o meterlo
 * en el editor: quita <script>, <iframe>, atributos on*, enlaces javascript:, etc. y conserva el
 * formato. El backend también limpia al guardar (utils/sanitizeRichText.ts); esto cubre lo que ya
 * estaba guardado y cualquier ruta que se escape.
 */
let hooked = false;
function ensureHook() {
    if (hooked) return;
    hooked = true;
    // Enlaces que abren en otra pestaña: siempre con rel seguro.
    DOMPurify.addHook('afterSanitizeAttributes', node => {
        if (node.tagName === 'A' && node.getAttribute('target') === '_blank') {
            node.setAttribute('rel', 'noopener noreferrer');
        }
    });
}

export function sanitizeHtml(html: string | null | undefined): string {
    if (!html) return '';
    ensureHook();
    return DOMPurify.sanitize(html, {
        ADD_ATTR: ['target'],
        FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select'],
    });
}

/** Texto plano a partir de HTML, sin ejecutar nada (DOMParser no carga imágenes ni scripts). */
export function htmlToText(html: string | null | undefined): string {
    if (!html) return '';
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return doc.body.textContent || '';
}
