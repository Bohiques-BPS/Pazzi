/**
 * Plantillas de la factura carta (Config. de recibo › Diseño de la factura).
 *
 * Un solo motor para todas las vistas: el que llama arma un `InvoiceDocModel` (textos ya formateados,
 * con las etiquetas del negocio) y estas funciones lo dibujan según la plantilla elegida:
 *  - `renderInvoiceHtml`: vista previa (Config., editor de facturas) e impresión de la factura de la caja.
 *  - `renderInvoicePdf`: PDF en el navegador (descarga desde Facturas y factura carta de la caja).
 * El PDF del correo (pazi-be/utils/invoicePdf.ts) tiene su propia copia de las mismas plantillas.
 *
 * Todas respetan la configuración existente: colores (encabezado de tabla y título/total), título,
 * pie, tamaño del logo, qué datos mostrar y los textos editables.
 */
import type { jsPDF } from 'jspdf';
import { logoScaleOf } from './logoScale';
import { dataUrlFormat } from './imageData';

export type InvoiceTemplateId = 'modern' | 'banner' | 'classic' | 'corporate' | 'elegant' | 'minimal' | 'bold' | 'sidebar';

type HeaderKind = 'split' | 'band' | 'centered' | 'titleRight' | 'titleBand' | 'minimal' | 'dark' | 'sidebar';
type InfoKind = 'plain' | 'shaded' | 'accentLabels' | 'clientBusiness';
type TableKind = 'solid' | 'gray' | 'light' | 'line' | 'grid' | 'striped';
type TotalsKind = 'plain' | 'rule' | 'box' | 'bar';
type FooterKind = 'text' | 'band' | 'rule' | 'darkBand';

interface TemplateSpec {
    id: InvoiceTemplateId;
    name: string;
    description: string;
    header: HeaderKind;
    info: InfoKind;
    table: TableKind;
    totals: TotalsKind;
    footer: FooterKind;
    /** Franja fina de color arriba de la página. */
    topBar?: boolean;
}

export const INVOICE_TEMPLATES: TemplateSpec[] = [
    { id: 'modern', name: 'Moderno', description: 'Logo a la izquierda, título de color', header: 'split', info: 'plain', table: 'solid', totals: 'plain', footer: 'text' },
    { id: 'banner', name: 'Banner', description: 'Banda de color arriba con el negocio', header: 'band', info: 'plain', table: 'solid', totals: 'plain', footer: 'text' },
    { id: 'classic', name: 'Clásico', description: 'Centrado y sobrio, sin colores fuertes', header: 'centered', info: 'plain', table: 'gray', totals: 'rule', footer: 'text' },
    { id: 'corporate', name: 'Corporativo', description: 'Título a la derecha y datos en recuadro gris', header: 'titleRight', info: 'shaded', table: 'line', totals: 'rule', footer: 'text', topBar: true },
    { id: 'elegant', name: 'Elegante', description: 'Título grande en banda de color, tabla con cuadrícula', header: 'titleBand', info: 'clientBusiness', table: 'grid', totals: 'box', footer: 'band' },
    { id: 'minimal', name: 'Minimalista', description: 'Mucho espacio en blanco y líneas finas', header: 'minimal', info: 'plain', table: 'line', totals: 'rule', footer: 'rule' },
    { id: 'bold', name: 'Contraste', description: 'Encabezado oscuro, filas alternas y total destacado', header: 'dark', info: 'plain', table: 'striped', totals: 'bar', footer: 'darkBand' },
    { id: 'sidebar', name: 'Lateral', description: 'Título vertical al costado y etiquetas de color', header: 'sidebar', info: 'accentLabels', table: 'solid', totals: 'plain', footer: 'rule' },
];

export const templateSpecOf = (id?: string | null): TemplateSpec =>
    INVOICE_TEMPLATES.find(t => t.id === id) || INVOICE_TEMPLATES[0];

/** Lo que el motor necesita del diseño guardado. */
export interface InvoiceDesignLike {
    template?: string;
    headerColor?: string;
    accentColor?: string;
    logoScale?: number;
    showLogo?: boolean;
}

/** Datos del negocio ya filtrados según los interruptores de la configuración. */
export interface InvoiceBizModel {
    name?: string;
    lines: string[];
    /** URL (para HTML) o data URL (para PDF). Vacío = sin logo. */
    logoUrl?: string | null;
}

export type TotalKind = 'normal' | 'good' | 'total' | 'balance' | 'muted';

/** Contenido de la factura con los textos ya formateados. */
export interface InvoiceDocModel {
    title: string;
    /** Número para mostrar junto al título en algunas plantillas (ej. "#123"). */
    numberText?: string;
    meta: { label: string; value: string }[];
    client?: { heading: string; lines: string[] } | null;
    columns: [string, string, string, string];
    items: { name: string; sub: { text: string; tone?: 'muted' | 'good' }[]; qty: string; price: string; total: string }[];
    totals: { label: string; value: string; kind?: TotalKind }[];
    payments?: { title: string; head: string[]; rows: string[][] } | null;
    note?: { label: string; text: string } | null;
    footer?: string;
}

// ─── Colores ────────────────────────────────────────────────────────────────

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;
export function hexToRgb(hex?: string | null, fallback = '#4CAF50'): [number, number, number] {
    const m = HEX.exec(String(hex || '').trim()) || HEX.exec(fallback)!;
    let h = m[1];
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
const toHex = (rgb: [number, number, number]) => '#' + rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
/** Mezcla el color con blanco: amount 0 = blanco, 1 = el color. */
export function tint(hex: string, amount: number): string {
    const [r, g, b] = hexToRgb(hex);
    return toHex([255 - (255 - r) * amount, 255 - (255 - g) * amount, 255 - (255 - b) * amount]);
}
/** Texto legible (blanco o casi negro) sobre un fondo del color dado. */
export function readableOn(hex: string): string {
    const [r, g, b] = hexToRgb(hex);
    return (0.299 * r + 0.587 * g + 0.114 * b) > 170 ? '#111111' : '#ffffff';
}

export function designColors(d: InvoiceDesignLike) {
    const header = toHex(hexToRgb(d.headerColor, '#4CAF50'));
    const accent = toHex(hexToRgb(d.accentColor, '#7E57C2'));
    return { header, accent, onHeader: readableOn(header), onAccent: readableOn(accent) };
}

// ─── HTML ───────────────────────────────────────────────────────────────────

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] || c));

/**
 * Factura carta en HTML autocontenido (estilos en línea). Mide 216 mm de ancho (carta); para una
 * miniatura, envolverla y escalarla con CSS.
 */
export function renderInvoiceHtml(m: InvoiceDocModel, biz: InvoiceBizModel, d: InvoiceDesignLike): string {
    const t = templateSpecOf(d.template);
    const c = designColors(d);
    const ls = logoScaleOf(d);
    const PAD_X = t.header === 'sidebar' ? '14mm 14mm 14mm 34mm' : '14mm';
    const bleed = t.header === 'sidebar' ? 'margin:0 -14mm 0 -34mm;padding:0 14mm 0 34mm;' : 'margin:0 -14mm;padding:0 14mm;';
    const logo = (maxW = 150, maxH = 70) => (d.showLogo !== false && biz.logoUrl)
        ? `<img src="${esc(biz.logoUrl)}" alt="" style="max-width:${Math.round(maxW * ls)}px;max-height:${Math.round(maxH * ls)}px;object-fit:contain;display:block;"/>` : '';
    const bizBlock = (align: 'left' | 'right' | 'center', color = '#111', sub = '#555', size = 16) => `
        <div style="text-align:${align};">
            ${biz.name ? `<div style="font-size:${size}px;font-weight:700;color:${color};">${esc(biz.name)}</div>` : ''}
            ${biz.lines.length ? `<div style="font-size:11.5px;line-height:1.5;color:${sub};">${biz.lines.map(esc).join('<br/>')}</div>` : ''}
        </div>`;
    const metaLines = (align: 'left' | 'right', labelColor = '#111', valueColor = '#333') => m.meta.map(r =>
        `<div style="text-align:${align};"><span style="font-weight:700;color:${labelColor};">${esc(r.label)}:</span> <span style="color:${valueColor};">${esc(r.value)}</span></div>`).join('');
    const clientLines = (headColor = '#111', headStyle = '') => m.client ? `
        <div style="font-weight:700;color:${headColor};margin-bottom:3px;${headStyle}">${esc(m.client.heading)}</div>
        ${m.client.lines.map((l, i) => `<div style="color:${i ? '#666' : '#222'};${i ? 'font-size:11.5px;' : 'font-weight:600;'}">${esc(l)}</div>`).join('')}` : '';

    // ── Encabezado ──
    let header = '';
    switch (t.header) {
        case 'band':
            header = `<div style="background:${c.header};color:${c.onHeader};${bleed}margin-top:-14mm;padding-top:12mm;padding-bottom:9mm;display:flex;justify-content:space-between;align-items:flex-start;gap:16px;">
                <div>${logo(140, 60)}</div>${bizBlock('right', c.onHeader, c.onHeader === '#ffffff' ? 'rgba(255,255,255,.88)' : '#333', 17)}</div>
                <div style="font-size:28px;font-weight:800;color:${c.accent};margin:16px 0 12px;">${esc(m.title)}</div>`;
            break;
        case 'centered':
            header = `<div style="text-align:center;">${logo() ? `<div style="display:flex;justify-content:center;margin-bottom:4px;">${logo()}</div>` : ''}${bizBlock('center')}</div>
                <div style="text-align:center;font-size:22px;font-weight:800;letter-spacing:1px;border-bottom:2px solid #111;padding-bottom:6px;margin:12px 0 14px;">${esc(m.title.toUpperCase())}</div>`;
            break;
        case 'titleRight':
            header = `<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px;margin-bottom:16px;">
                <div>${logo(150, 60)}<div style="margin-top:6px;">${bizBlock('left', '#111', '#555', 15)}</div></div>
                <div style="font-size:32px;font-weight:700;color:${c.accent};text-align:right;line-height:1;">${esc(m.title)}</div></div>`;
            break;
        case 'titleBand':
            header = `<div style="background:${c.header};color:${c.onHeader};${bleed}margin-top:-14mm;padding-top:14mm;padding-bottom:10mm;display:flex;justify-content:space-between;align-items:flex-end;gap:16px;">
                <div>
                    <div style="font-size:52px;font-weight:900;letter-spacing:2px;line-height:1;">${esc(m.title.toUpperCase())}</div>
                    <div style="margin-top:12px;font-size:12px;font-weight:700;letter-spacing:2px;line-height:1.7;text-transform:uppercase;">${m.meta.map(r => `${esc(r.label)}: ${esc(r.value)}`).join('<br/>')}</div>
                </div>
                <div>${logo(140, 70)}</div></div>`;
            break;
        case 'minimal':
            header = `<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px;padding-bottom:14px;border-bottom:1px solid #e5e7eb;margin-bottom:16px;">
                <div><div style="font-size:15px;font-weight:700;letter-spacing:4px;color:${c.accent};text-transform:uppercase;">${esc(m.title)}</div>
                ${m.numberText ? `<div style="font-size:12px;color:#6b7280;margin-top:4px;">${esc(m.numberText)}</div>` : ''}</div>
                <div style="display:flex;gap:12px;align-items:flex-start;">${bizBlock('right', '#111', '#6b7280', 14)}${logo(90, 50)}</div></div>`;
            break;
        case 'dark':
            header = `<div style="background:${c.accent};color:${c.onAccent};${bleed}margin-top:-14mm;padding-top:12mm;padding-bottom:9mm;display:flex;justify-content:space-between;align-items:center;gap:16px;">
                <div style="display:flex;gap:12px;align-items:center;">${logo(110, 56)}${bizBlock('left', c.onAccent, c.onAccent === '#ffffff' ? 'rgba(255,255,255,.8)' : '#333', 16)}</div>
                <div style="font-size:38px;font-weight:900;letter-spacing:1px;">${esc(m.title.toUpperCase())}</div></div>
                <div style="height:16px;"></div>`;
            break;
        case 'sidebar':
            header = `<div style="position:absolute;left:0;top:0;bottom:0;width:24mm;display:flex;align-items:flex-end;justify-content:center;padding-bottom:30mm;">
                    <div style="writing-mode:vertical-rl;transform:rotate(180deg);font-size:34px;font-weight:300;white-space:nowrap;color:#222;">${esc(m.title)} <span style="color:${c.accent};font-weight:600;">${esc(m.numberText || '')}</span></div></div>
                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px;padding-bottom:12px;border-bottom:1px solid ${c.header};margin-bottom:14px;">
                ${bizBlock('left', c.accent, '#333', 17)}<div>${logo(110, 70)}</div></div>`;
            break;
        default: // split (moderno)
            header = `<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px;"><div>${logo()}</div>${bizBlock('right')}</div>
                <div style="font-size:28px;font-weight:800;color:${c.accent};margin:18px 0 12px;">${esc(m.title)}</div>`;
    }

    // ── Cliente y datos de la factura ──
    let info = '';
    switch (t.info) {
        case 'shaded':
            info = `<div style="background:#f3f4f6;padding:12px 14px;display:flex;justify-content:space-between;gap:20px;margin-bottom:16px;font-size:12px;">
                <div style="max-width:55%;">${clientLines('#111')}</div>
                <div style="min-width:40%;"><div style="font-weight:700;margin-bottom:3px;">Detalles</div>${metaLines('left', '#374151', '#111')}</div></div>`;
            break;
        case 'accentLabels':
            info = `<div style="display:flex;justify-content:space-between;gap:20px;margin-bottom:16px;">
                <div style="max-width:55%;">${clientLines(c.accent)}</div>
                <div>${m.meta.map(r => `<div style="display:flex;justify-content:space-between;gap:18px;"><span style="color:${c.accent};font-weight:600;">${esc(r.label)}</span><span>${esc(r.value)}</span></div>`).join('')}</div></div>`;
            break;
        case 'clientBusiness':
            info = `<div style="display:flex;justify-content:space-between;gap:20px;margin:6px 0 18px;">
                <div style="max-width:50%;">${clientLines('#111', 'text-transform:uppercase;letter-spacing:2px;text-decoration:underline;')}</div>
                ${(biz.name || biz.lines.length) ? `<div>${bizBlock('right', '#111', '#555', 15)}</div>` : ''}</div>`;
            break;
        default:
            info = `<div style="display:flex;justify-content:space-between;gap:20px;margin-bottom:14px;">
                <div style="max-width:55%;">${clientLines()}</div><div style="font-size:12.5px;">${metaLines('right')}</div></div>`;
    }

    // ── Tabla ──
    const thBase = 'padding:9px 8px;font-size:12px;';
    let thStyle = `background:${c.header};color:${c.onHeader};font-weight:700;`;
    let tdBorder = 'border-bottom:1px solid #eee;';
    if (t.table === 'gray') thStyle = 'background:#e5e7eb;color:#111;font-weight:700;';
    if (t.table === 'light') thStyle = `background:${tint(c.header, 0.18)};color:#111;font-weight:700;`;
    if (t.table === 'line') thStyle = `background:transparent;color:#6b7280;font-weight:700;text-transform:uppercase;font-size:11px;letter-spacing:.5px;border-bottom:2px solid ${c.header};`;
    if (t.table === 'grid') tdBorder = `border:1px solid ${tint(c.header, 0.45)};`;
    const thGrid = t.table === 'grid' ? `border:1px solid ${c.header};` : '';
    const rows = m.items.map((it, i) => {
        const zebra = t.table === 'striped' && i % 2 === 1 ? `background:${tint(c.header, 0.09)};` : '';
        const td = `padding:8px;${tdBorder}${zebra}`;
        return `<tr>
            <td style="${td}"><div style="font-weight:600;">${esc(it.name)}</div>${it.sub.map(s => `<div style="font-size:11px;margin-top:2px;color:${s.tone === 'good' ? '#0f9d58' : '#666'};white-space:pre-wrap;">${esc(s.text)}</div>`).join('')}</td>
            <td style="${td}text-align:center;">${esc(it.qty)}</td>
            <td style="${td}text-align:right;">${esc(it.price)}</td>
            <td style="${td}text-align:right;font-weight:600;">${esc(it.total)}</td></tr>`;
    }).join('');
    const table = `<table style="width:100%;border-collapse:collapse;">
        <thead><tr>
            <th style="${thBase}${thStyle}${thGrid}text-align:left;">${esc(m.columns[0])}</th>
            <th style="${thBase}${thStyle}${thGrid}text-align:center;width:70px;">${esc(m.columns[1])}</th>
            <th style="${thBase}${thStyle}${thGrid}text-align:right;width:115px;">${esc(m.columns[2])}</th>
            <th style="${thBase}${thStyle}${thGrid}text-align:right;width:115px;">${esc(m.columns[3])}</th>
        </tr></thead><tbody>${rows}</tbody></table>`;

    // ── Totales ──
    const toneColor = (k?: TotalKind) => k === 'good' ? '#0f9d58' : k === 'balance' ? '#c0392b' : k === 'muted' ? '#276e3c' : '#555';
    const totRows = m.totals.map(r => {
        const isTotal = r.kind === 'total';
        if (t.totals === 'box') {
            return `<tr><td style="background:${isTotal ? c.accent : c.header};color:${isTotal ? c.onAccent : c.onHeader};padding:7px 12px;text-align:center;font-size:${isTotal ? 13 : 11.5}px;font-weight:${isTotal ? 800 : 600};border:2px solid #fff;">${esc(r.label)}</td>
                <td style="border:1px solid ${tint(c.header, 0.45)};padding:7px 12px;text-align:right;min-width:120px;font-weight:${isTotal ? 800 : 500};color:${isTotal ? '#111' : toneColor(r.kind)};">${esc(r.value)}</td></tr>`;
        }
        if (isTotal && t.totals === 'bar') {
            return `<tr><td colspan="2" style="padding:0;padding-top:6px;"><div style="background:${c.header};color:${c.onHeader};display:flex;justify-content:space-between;gap:24px;padding:9px 12px;font-size:17px;font-weight:800;"><span>${esc(r.label)}</span><span>${esc(r.value)}</span></div></td></tr>`;
        }
        if (isTotal) {
            const rule = t.totals === 'rule' ? 'border-top:2px solid #111;' : '';
            const lc = t.totals === 'rule' ? '#111' : c.accent;
            return `<tr><td style="${rule}text-align:right;padding:8px 10px 4px;font-size:18px;font-weight:800;color:${lc};">${esc(r.label)}</td><td style="${rule}text-align:right;padding:8px 0 4px;font-size:18px;font-weight:800;color:${c.accent};min-width:120px;">${esc(r.value)}</td></tr>`;
        }
        const bold = r.kind === 'balance' ? 'font-weight:800;' : '';
        return `<tr><td style="text-align:right;padding:3px 10px;color:#555;${bold}">${esc(r.label)}</td><td style="text-align:right;padding:3px 0;min-width:120px;color:${r.kind ? toneColor(r.kind) : '#222'};${bold}">${esc(r.value)}</td></tr>`;
    }).join('');
    const totals = `<table style="margin-left:auto;margin-top:14px;border-collapse:collapse;">${totRows}</table>`;

    const payments = m.payments && m.payments.rows.length ? `
        <div style="margin-top:18px;font-weight:700;">${esc(m.payments.title)}</div>
        <table style="width:100%;border-collapse:collapse;margin-top:4px;font-size:11.5px;">
            <thead><tr>${m.payments.head.map((h, i) => `<th style="background:#787878;color:#fff;padding:6px;text-align:${i === m.payments!.head.length - 1 ? 'right' : 'left'};">${esc(h)}</th>`).join('')}</tr></thead>
            <tbody>${m.payments.rows.map(r => `<tr>${r.map((v, i) => `<td style="padding:5px 6px;border-bottom:1px solid #eee;text-align:${i === r.length - 1 ? 'right' : 'left'};">${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '';
    const note = m.note ? `<div style="margin-top:18px;"><div style="font-weight:700;${t.info === 'accentLabels' ? `color:${c.accent};` : ''}">${esc(m.note.label)}</div><div style="white-space:pre-wrap;color:#333;">${esc(m.note.text)}</div></div>` : '';

    // ── Pie ──
    let footer = '';
    if (m.footer) {
        if (t.footer === 'band') footer = `<div style="${bleed}margin-top:auto;margin-bottom:-14mm;background:${tint(c.header, 0.3)};padding-top:8mm;padding-bottom:8mm;text-align:center;color:#333;font-size:12px;">${esc(m.footer)}</div>`;
        else if (t.footer === 'darkBand') footer = `<div style="${bleed}margin-top:auto;margin-bottom:-14mm;background:${c.accent};color:${c.onAccent};padding-top:6mm;padding-bottom:6mm;text-align:center;font-size:12px;font-weight:600;">${esc(m.footer)}</div>`;
        else if (t.footer === 'rule') footer = `<div style="margin-top:auto;padding-top:10px;border-top:1px solid ${c.header};color:${c.accent};font-size:12px;font-weight:600;">${esc(m.footer)}</div>`;
        else footer = `<div style="margin-top:auto;padding-top:30px;text-align:center;color:#999;font-size:11px;">${esc(m.footer)}</div>`;
    }
    const topBar = t.topBar ? `<div style="${bleed}margin-top:-14mm;height:6px;background:${c.header};margin-bottom:12mm;"></div>` : '';

    return `<div class="pazzi-invoice" style="position:relative;width:216mm;min-height:277mm;margin:0 auto;padding:${PAD_X};box-sizing:border-box;display:flex;flex-direction:column;background:#fff;color:#222;font-family:'Segoe UI',Helvetica,Arial,sans-serif;font-size:12.5px;overflow:hidden;">
        ${topBar}${header}${info}${table}${totals}${payments}${note}${footer}
    </div>`;
}

// ─── PDF (jsPDF, puntos, carta 612 × 792) ─────────────────────────────────────

type RGB = [number, number, number];

/**
 * Dibuja la factura en un jsPDF carta (unidad 'pt'). `biz.logoUrl` debe ser un data URL ya cargado.
 * Usa jspdf-autotable para la tabla de artículos (paginación automática).
 */
export function renderInvoicePdf(doc: jsPDF, autoTable: (doc: jsPDF, opts: any) => void, m: InvoiceDocModel, biz: InvoiceBizModel, d: InvoiceDesignLike): void {
    const t = templateSpecOf(d.template);
    const c = designColors(d);
    const rgb = (hex: string): RGB => hexToRgb(hex);
    const H = rgb(c.header), A = rgb(c.accent), onH = rgb(c.onHeader), onA = rgb(c.onAccent);
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const ML = t.header === 'sidebar' ? 96 : 46;
    const MR = 46;
    const R = pageW - MR;
    const W = R - ML;
    const ls = logoScaleOf(d);
    const fill = (col: RGB) => doc.setFillColor(col[0], col[1], col[2]);
    const color = (col: RGB | number) => typeof col === 'number' ? doc.setTextColor(col) : doc.setTextColor(col[0], col[1], col[2]);
    const font = (style: 'normal' | 'bold', size: number) => doc.setFont('helvetica', style).setFontSize(size);

    /** Logo ajustado a una caja sin deformar. Devuelve el alto usado. */
    const drawLogo = (x: number, y: number, maxW: number, maxH: number, align: 'left' | 'right' | 'center' = 'left'): { w: number; h: number } => {
        if (d.showLogo === false || !biz.logoUrl) return { w: 0, h: 0 };
        try {
            const props = doc.getImageProperties(biz.logoUrl);
            const bw = maxW * ls, bh = maxH * ls;
            const ratio = props.width && props.height ? props.width / props.height : bw / bh;
            let w = bw, h = bw / ratio;
            if (h > bh) { h = bh; w = bh * ratio; }
            const lx = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
            doc.addImage(biz.logoUrl, dataUrlFormat(biz.logoUrl), lx, y, w, h, undefined, 'FAST');
            return { w, h };
        } catch { return { w: 0, h: 0 }; }
    };
    /** Nombre + líneas del negocio. Devuelve la y final. */
    const drawBiz = (x: number, y: number, align: 'left' | 'right' | 'center', nameCol: RGB | number = 17, subCol: RGB | number = 85, nameSize = 14): number => {
        if (biz.name) { font('bold', nameSize); color(nameCol); doc.text(biz.name, x, y + nameSize * 0.8, { align }); y += nameSize + 4; }
        font('normal', 9); color(subCol);
        for (const l of biz.lines) { doc.text(l, x, y + 8, { align }); y += 12; }
        return y;
    };
    const drawMeta = (x: number, y: number, align: 'left' | 'right', labelCol: RGB | number = 17, valCol: RGB | number = 51, width = 230): number => {
        for (const r of m.meta) {
            if (align === 'right') {
                font('normal', 10); color(valCol);
                doc.text(r.value, x, y, { align: 'right' });
                const vw = doc.getTextWidth(r.value);
                font('bold', 10); color(labelCol);
                doc.text(`${r.label}:`, x - vw - 5, y, { align: 'right' });
            } else {
                font('bold', 10); color(labelCol); doc.text(r.label, x, y);
                font('normal', 10); color(valCol); doc.text(r.value, x + width, y, { align: 'right' });
            }
            y += 15;
        }
        return y;
    };
    const drawClient = (x: number, y: number, headCol: RGB | number = 17, upper = false): number => {
        if (!m.client) return y;
        font('bold', 11); color(headCol);
        doc.text(upper ? m.client.heading.toUpperCase() : m.client.heading, x, y);
        y += 15;
        m.client.lines.forEach((l, i) => {
            font(i ? 'normal' : 'bold', i ? 9 : 10.5); color(i ? 102 : 34);
            doc.text(doc.splitTextToSize(l, W / 2 - 10), x, y); y += i ? 12 : 14;
        });
        return y;
    };

    let y = 46;
    if (t.topBar) { fill(H); doc.rect(0, 0, pageW, 6, 'F'); y = 40; }

    // ── Encabezado ──
    switch (t.header) {
        case 'band': {
            const lg = { h: Math.min(60 * ls, 90) };
            const bandH = Math.max(96, lg.h + 44);
            fill(H); doc.rect(0, 0, pageW, bandH, 'F');
            drawLogo(ML, 24, 140, 60);
            drawBiz(R, 24, 'right', onH, onH, 16);
            y = bandH + 34;
            font('bold', 24); color(A); doc.text(m.title, ML, y);
            y += 24;
            break;
        }
        case 'centered': {
            const lg = drawLogo(pageW / 2, y, 140, 60, 'center');
            if (lg.h) y += lg.h + 6;
            y = drawBiz(pageW / 2, y, 'center', 17, 85, 15) + 14;
            font('bold', 19); color(17); doc.text(m.title.toUpperCase(), pageW / 2, y, { align: 'center' });
            doc.setDrawColor(17); doc.setLineWidth(1.2); doc.line(ML, y + 7, R, y + 7);
            y += 28;
            break;
        }
        case 'titleRight': {
            const lg = drawLogo(ML, y, 150, 60);
            const by = drawBiz(ML, y + (lg.h ? lg.h + 6 : 0), 'left', 17, 85, 13);
            font('bold', 30); color(A); doc.text(m.title, R, y + 26, { align: 'right' });
            y = Math.max(by, y + 40) + 14;
            break;
        }
        case 'titleBand': {
            const metaH = m.meta.length * 15;
            const bandH = 70 + 46 + metaH;
            fill(H); doc.rect(0, 0, pageW, bandH, 'F');
            font('bold', 46); color(onH); doc.text(m.title.toUpperCase(), ML, 92);
            let my = 118;
            font('bold', 10); color(onH);
            for (const r of m.meta) { doc.text(`${r.label.toUpperCase()}: ${r.value}`, ML, my, { charSpace: 1 }); my += 15; }
            drawLogo(R, 46, 140, 70, 'right');
            y = bandH + 34;
            break;
        }
        case 'minimal': {
            font('bold', 13); color(A); doc.text(m.title.toUpperCase(), ML, y + 10, { charSpace: 3 });
            if (m.numberText) { font('normal', 10); color(107); doc.text(m.numberText, ML, y + 26); }
            const lg = drawLogo(R, y, 90, 50, 'right');
            const bx = lg.w ? R - lg.w - 12 : R;
            const by = drawBiz(bx, y, 'right', 17, 107, 12);
            y = Math.max(by, y + (lg.h || 30)) + 12;
            doc.setDrawColor(229, 231, 235); doc.setLineWidth(0.8); doc.line(ML, y, R, y);
            y += 22;
            break;
        }
        case 'dark': {
            const bandH = Math.max(96, 60 * ls + 40);
            fill(A); doc.rect(0, 0, pageW, bandH, 'F');
            const lg = drawLogo(ML, (bandH - 56 * ls) / 2, 110, 56);
            drawBiz(ML + (lg.w ? lg.w + 12 : 0), bandH / 2 - 18, 'left', onA, onA, 14);
            font('bold', 34); color(onA); doc.text(m.title.toUpperCase(), R, bandH / 2 + 12, { align: 'right' });
            y = bandH + 30;
            break;
        }
        case 'sidebar': {
            // Título vertical (de abajo hacia arriba) en el margen izquierdo.
            font('normal', 30); color(34);
            const titleW = doc.getTextWidth(m.title + ' ');
            doc.text(m.title + ' ', 62, pageH - 140, { angle: 90 });
            if (m.numberText) { font('bold', 30); color(A); doc.text(m.numberText, 62, pageH - 140 - titleW, { angle: 90 }); }
            const by = drawBiz(ML, y, 'left', A, 51, 16);
            const lg = drawLogo(R, y, 110, 70, 'right');
            y = Math.max(by, y + lg.h) + 10;
            doc.setDrawColor(H[0], H[1], H[2]); doc.setLineWidth(0.8); doc.line(ML, y, R, y);
            y += 20;
            break;
        }
        default: { // split
            const lg = drawLogo(ML, y, 120, 60);
            const by = drawBiz(R, y, 'right', 17, 85, 14);
            y = Math.max(y + lg.h, by) + 26;
            font('bold', 24); color(A); doc.text(m.title, ML, y);
            y += 26;
        }
    }

    // ── Cliente y datos ──
    const infoTop = y;
    switch (t.info) {
        case 'shaded': {
            const rowsH = Math.max((m.client ? 15 + m.client.lines.length * 13 : 0), 15 + m.meta.length * 15) + 16;
            fill(rgb('#f3f4f6')); doc.rect(ML, y - 4, W, rowsH, 'F');
            drawClient(ML + 12, y + 10);
            font('bold', 11); color(17); doc.text('Detalles', ML + W / 2 + 10, y + 10);
            drawMeta(ML + W / 2 + 10, y + 25, 'left', 55, 17, W / 2 - 22);
            y = infoTop + rowsH + 14;
            break;
        }
        case 'accentLabels': {
            const cy = drawClient(ML, y, A);
            const my = drawMeta(ML + W / 2 + 20, y, 'left', A, 34, W / 2 - 20);
            y = Math.max(cy, my) + 12;
            break;
        }
        case 'clientBusiness': {
            const cy = drawClient(ML, y, 17, true);
            // En esta plantilla los datos del negocio van aquí (la banda lleva título y datos).
            const by = drawBiz(R, y - 11, 'right', 17, 85, 13);
            y = Math.max(cy, by) + 14;
            break;
        }
        default: {
            const cy = drawClient(ML, y);
            const my = drawMeta(R, y, 'right');
            y = Math.max(cy, my) + 10;
        }
    }
    // En la banda elegante los datos ya salieron arriba; en las demás, la meta se dibujó en "info".

    // ── Tabla ──
    const headStyles: any = { fillColor: H, textColor: onH, fontStyle: 'bold' };
    const bodyStyles: any = {};
    let theme: 'striped' | 'grid' | 'plain' = 'plain';
    let lineColor: RGB = [238, 238, 238];
    if (t.table === 'gray') { headStyles.fillColor = [229, 231, 235]; headStyles.textColor = [17, 17, 17]; }
    if (t.table === 'light') { headStyles.fillColor = rgb(tint(c.header, 0.18)); headStyles.textColor = [17, 17, 17]; }
    if (t.table === 'line') { headStyles.fillColor = false; headStyles.textColor = [107, 114, 128]; headStyles.fontSize = 8.5; }
    if (t.table === 'grid') { theme = 'grid'; lineColor = rgb(tint(c.header, 0.45)); }
    const zebra = rgb(tint(c.header, 0.09));
    autoTable(doc, {
        startY: y,
        theme,
        head: [[m.columns[0], m.columns[1], m.columns[2], m.columns[3]]],
        body: m.items.map(it => [
            it.name + it.sub.map(s => `\n${s.text}`).join(''),
            it.qty, it.price, it.total,
        ]),
        styles: { fontSize: 9.5, cellPadding: 6, lineColor, lineWidth: theme === 'grid' ? 0.6 : 0 },
        headStyles,
        bodyStyles,
        columnStyles: { 0: { halign: 'left' }, 1: { halign: 'center', cellWidth: 56 }, 2: { halign: 'right', cellWidth: 90 }, 3: { halign: 'right', cellWidth: 90, fontStyle: 'bold' } },
        margin: { left: ML, right: MR, top: 46 },
        didParseCell: (data: any) => {
            if (data.section === 'head') {
                if (data.column.index === 1) data.cell.styles.halign = 'center';
                if (data.column.index >= 2) data.cell.styles.halign = 'right';
                if (t.table === 'line') data.cell.text = data.cell.text.map((s: string) => s.toUpperCase());
            }
            if (data.section === 'body' && t.table === 'striped' && data.row.index % 2 === 1) data.cell.styles.fillColor = zebra;
        },
        didDrawCell: (data: any) => {
            // Línea bajo cada fila (las plantillas sin cuadrícula) y bajo el encabezado "line".
            if (theme === 'grid') return;
            if (data.section === 'body') {
                doc.setDrawColor(238, 238, 238); doc.setLineWidth(0.8);
                doc.line(data.cell.x, data.cell.y + data.cell.height, data.cell.x + data.cell.width, data.cell.y + data.cell.height);
            } else if (data.section === 'head' && t.table === 'line') {
                doc.setDrawColor(H[0], H[1], H[2]); doc.setLineWidth(1.6);
                doc.line(data.cell.x, data.cell.y + data.cell.height, data.cell.x + data.cell.width, data.cell.y + data.cell.height);
            }
        },
    });
    y = ((doc as any).lastAutoTable?.finalY || y) + 18;

    // ── Totales ──
    const ensure = (need: number) => { if (y + need > pageH - 70) { doc.addPage(); y = 50; } };
    const valX = R, labelX = R - 110;
    const toneRgb = (k?: TotalKind): RGB => k === 'good' ? [15, 157, 88] : k === 'balance' ? [192, 57, 43] : k === 'muted' ? [39, 110, 60] : [51, 51, 51];
    for (const r of m.totals) {
        const isTotal = r.kind === 'total';
        ensure(isTotal ? 30 : 18);
        if (t.totals === 'box') {
            const bw = 110, vw = 120, h = isTotal ? 24 : 20, x0 = R - vw - bw - 4;
            fill(isTotal ? A : H); doc.rect(x0, y - h + 6, bw, h, 'F');
            font(isTotal ? 'bold' : 'normal', isTotal ? 11 : 9.5); color(isTotal ? onA : onH);
            doc.text(r.label, x0 + bw / 2, y - h / 2 + 9, { align: 'center' });
            doc.setDrawColor(...rgb(tint(c.header, 0.45))); doc.setLineWidth(0.6); doc.rect(R - vw, y - h + 6, vw, h);
            font(isTotal ? 'bold' : 'normal', isTotal ? 11 : 10); color(isTotal ? 17 : toneRgb(r.kind));
            doc.text(r.value, R - 8, y - h / 2 + 9, { align: 'right' });
            y += h + 4;
            continue;
        }
        if (isTotal && t.totals === 'bar') {
            y += 4;
            fill(H); doc.rect(R - 250, y - 16, 250, 26, 'F');
            font('bold', 14); color(onH);
            doc.text(r.label, R - 240, y + 2); doc.text(r.value, R - 10, y + 2, { align: 'right' });
            y += 30;
            continue;
        }
        if (isTotal) {
            if (t.totals === 'rule') { doc.setDrawColor(17); doc.setLineWidth(1.4); doc.line(R - 250, y - 6, R, y - 6); y += 10; }
            font('bold', 14); color(t.totals === 'rule' ? 17 : A); doc.text(r.label, labelX, y, { align: 'right' });
            color(A); doc.text(r.value, valX, y, { align: 'right' });
            y += 22;
            continue;
        }
        font(r.kind === 'balance' ? 'bold' : 'normal', r.kind === 'balance' ? 12 : 10);
        color(r.kind === 'balance' ? toneRgb('balance') : 85); doc.text(r.label, labelX, y, { align: 'right' });
        color(r.kind ? toneRgb(r.kind) : 34); doc.text(r.value, valX, y, { align: 'right' });
        y += r.kind === 'balance' ? 18 : 15;
    }

    // ── Pagos ──
    if (m.payments && m.payments.rows.length) {
        y += 14; ensure(60);
        font('bold', 11); color(17); doc.text(m.payments.title, ML, y); y += 4;
        autoTable(doc, {
            startY: y,
            head: [m.payments.head],
            body: m.payments.rows,
            styles: { fontSize: 9, cellPadding: 4 },
            headStyles: { fillColor: [120, 120, 120], textColor: 255, fontStyle: 'bold' },
            columnStyles: { [m.payments.head.length - 1]: { halign: 'right' } },
            margin: { left: ML, right: MR },
        });
        y = ((doc as any).lastAutoTable?.finalY || y) + 6;
    }

    // ── Nota ──
    if (m.note) {
        y += 16; ensure(40);
        font('bold', 10); color(t.info === 'accentLabels' ? A : 17); doc.text(m.note.label, ML, y); y += 14;
        font('normal', 10); color(51);
        const lines = doc.splitTextToSize(m.note.text, W);
        for (const ln of lines) { ensure(14); doc.text(ln, ML, y); y += 13; }
    }

    // ── Pie (al final de la última página) ──
    if (m.footer) {
        const pages = doc.getNumberOfPages();
        doc.setPage(pages);
        if (t.footer === 'band' || t.footer === 'darkBand') {
            const bandCol = t.footer === 'band' ? rgb(tint(c.header, 0.3)) : A;
            fill(bandCol); doc.rect(0, pageH - 46, pageW, 46, 'F');
            font(t.footer === 'band' ? 'normal' : 'bold', 10); color(t.footer === 'band' ? 51 : onA);
            doc.text(m.footer, pageW / 2, pageH - 20, { align: 'center' });
        } else if (t.footer === 'rule') {
            doc.setDrawColor(H[0], H[1], H[2]); doc.setLineWidth(0.8); doc.line(ML, pageH - 64, R, pageH - 64);
            font('bold', 10); color(A); doc.text(m.footer, ML, pageH - 46);
        } else {
            font('normal', 9); color(153); doc.text(m.footer, pageW / 2, pageH - 40, { align: 'center' });
        }
    }
}

// ─── Datos de muestra (miniaturas de Config.) ────────────────────────────────

export const SAMPLE_INVOICE_MODEL: InvoiceDocModel = {
    title: 'FACTURA',
    numberText: '#1024',
    meta: [{ label: 'Número', value: '#1024' }, { label: 'Fecha', value: '14/12/2026' }, { label: 'Vence', value: '13/01/2027' }],
    client: { heading: 'Datos del Cliente', lines: ['Constructora del Este', 'compras@cliente.com'] },
    columns: ['Producto', 'Cant', 'Precio Unit.', 'Total'],
    items: [
        { name: 'Instalación de gabinetes', sub: [], qty: '1', price: '$1,200.00', total: '$1,200.00' },
        { name: 'Puerta de madera 36"', sub: [], qty: '2', price: '$185.00', total: '$370.00' },
        { name: 'Bisagras de acero', sub: [], qty: '8', price: '$6.50', total: '$52.00' },
    ],
    totals: [
        { label: 'Subtotal:', value: '$1,622.00' },
        { label: 'IVU:', value: '$186.53' },
        { label: 'Total:', value: '$1,808.53', kind: 'total' },
    ],
    footer: '¡Gracias por su preferencia!',
};
