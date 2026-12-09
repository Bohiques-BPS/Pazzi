/**
 * Descripción del producto en recibos y facturas. Sale solo si está encendido
 * "Mostrar descripción por línea" (Config. de recibo › Diseño de la factura → invoiceDesign.showLineDescription):
 * el mismo check vale para la factura y para el recibo de la caja.
 * La descripción del producto puede venir en HTML (editor enriquecido): se deja en texto plano.
 */
const ENTITIES: Record<string, string> = {
    nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
    aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', uuml: 'ü',
    Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Ntilde: 'Ñ', Uuml: 'Ü',
    iexcl: '¡', iquest: '¿', deg: '°', reg: '®', copy: '©', trade: '™', hellip: '…', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“',
};

export const plainText = (html?: string | null): string =>
    String(html || '')
        .replace(/<br\s*\/?>|<\/(p|div|li)>/gi, ' ')
        .replace(/<[^>]*>/g, ' ')
        .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
        .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
        .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name] ?? m)
        .replace(/\s+/g, ' ')
        .trim();

export const showsLineDescription = (cfg: any): boolean => !!cfg?.invoiceDesign?.showLineDescription;

/** Texto de la descripción para una línea ('' si el check está apagado o no hay descripción). */
export function receiptLineDesc(it: { description?: string | null }, cfg: any, max = 300): string {
    if (!showsLineDescription(cfg)) return '';
    const t = plainText(it?.description);
    return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}
