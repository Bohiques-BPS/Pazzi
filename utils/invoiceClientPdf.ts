import { jsPDF } from 'jspdf';
import { shortRef } from './shortRef';
import autoTable from 'jspdf-autotable';
import type { Invoice } from '../services/invoices';
import { loadImageAsDataUrl, dataUrlFormat } from './imageData';
import { splitTax } from './taxBreakdown';
import { lineDiscount, invoiceDisplayTotals, discountLabel } from './invoiceTotals';
import { renderInvoicePdf, type InvoiceDocModel, type InvoiceBizModel } from './invoiceTemplates';
import { formatNumber } from './numberFormat';
import { formatQty } from './units';

/** Datos del negocio para el encabezado (de settings.receiptConfig). */
export interface InvoicePdfBusiness {
    businessName?: string;
    rnc?: string;
    address?: string;
    phone?: string;
    email?: string;
    logoUrl?: string;
    /** Tasas IVU (de settings) para desglosar Estatal/Municipal cuando el documento solo guarda el total. */
    taxStateRate?: number | null;
    taxMunicipalRate?: number | null;
    /** Qué mostrar en la factura (de Config. Factura). Por defecto todo visible. */
    design?: {
        template?: string;
        headerColor?: string;
        accentColor?: string;
        title?: string;
        footerText?: string;
        labels?: Record<string, string>;
        showPaymentMethod?: boolean;
        showNotes?: boolean;
        showLogo?: boolean;
        /** Tamaño del logo en % (50–250, default 100). */
        logoScale?: number;
        showBusiness?: boolean;   // nombre del negocio
        showAddress?: boolean;
        showPhone?: boolean;
        showEmail?: boolean;
        showRnc?: boolean;
        showClient?: boolean;
        /** Mostrar la descripción de cada línea debajo del nombre del producto. */
        showLineDescription?: boolean;
    };
}

const money = (n: number) => `$${formatNumber((Number(n) || 0))}`;

/** Diseño efectivo: el global (Config. Factura) con la personalización de esta factura encima. */
function designFor(inv: Invoice, biz: InvoicePdfBusiness): any {
    const g: any = biz.design || {};
    const o: any = (inv as any).designOverride && typeof (inv as any).designOverride === 'object' ? (inv as any).designOverride : {};
    return { ...g, ...o, labels: { ...(g.labels || {}), ...(o.labels || {}) } };
}

/** Arma el contenido de la factura (textos ya formateados) para el motor de plantillas. */
export function invoiceDocModel(inv: Invoice, biz: InvoicePdfBusiness, d: any): { model: InvoiceDocModel; bizModel: InvoiceBizModel } {
    const L = (k: string, dflt: string) => (d.labels && d.labels[k]) || dflt;
    const paid = inv.status === 'paid';
    const fmtDate = (v: any) => v ? new Date(v).toLocaleDateString('es-PR') : '';
    const showNotes = d.showNotes !== false;
    const showLineDesc = !!d.showLineDescription;

    const meta: InvoiceDocModel['meta'] = [
        { label: L('number', 'Número'), value: inv.number ? `#${inv.number}` : '—' },
        { label: L('date', 'Fecha'), value: fmtDate(inv.createdAt || Date.now()) },
    ];
    if (inv.dueDate) meta.push({ label: L('dueDate', 'Vence'), value: new Date(`${String(inv.dueDate).slice(0, 10)}T12:00:00`).toLocaleDateString('es-PR') });
    if (inv.type) meta.push({ label: L('type', 'Tipo'), value: String(inv.type) });
    if (d.showPaymentMethod !== false && paid && inv.paidMethod) meta.push({ label: L('paymentMethod', 'Método de pago'), value: String(inv.paidMethod) });
    meta.push({ label: L('status', 'Estado'), value: paid ? L('paid', 'PAGADA') : L('pending', 'PENDIENTE') });

    const items = (Array.isArray(inv.items) ? inv.items : []).map((it: any) => {
        const q = Number(it.quantity) || 0, u = Number(it.unitPrice) || 0;
        const ld = lineDiscount(it);
        const sub: InvoiceDocModel['items'][number]['sub'] = [];
        if (showLineDesc && it.description && String(it.description).trim()) sub.push({ text: String(it.description).trim() });
        if (showNotes && (it.note || it.terms)) sub.push({ text: String(it.note || it.terms) });
        if (ld > 0) sub.push({ text: `Descuento ${discountLabel(it.discount, it.discountType)} (−${money(ld)})`, tone: 'good' });
        return { name: String(it.name || ''), sub, qty: formatQty(q, it.unit), price: money(u), total: money(q * u - ld) };
    });

    const amountPaid = Number(inv.amountPaid || 0);
    const paysArr = Array.isArray(inv.payments) ? inv.payments : [];
    const paysSum = paysArr.reduce((s: number, p: any) => s + (Number(p.amount) || 0), 0);
    const paidEff = amountPaid > 0 ? amountPaid : (paid ? (inv.total || 0) : paysSum);
    const balance = Math.max(0, (inv.total || 0) - paidEff);
    const dt = invoiceDisplayTotals(inv as any);
    const totals: InvoiceDocModel['totals'] = [{ label: `${L('subtotal', 'Subtotal')}:`, value: money(dt.linesSubtotal) }];
    if (dt.invoiceDiscount > 0) totals.push({ label: `${L('discount', 'Descuento')}:`, value: '-' + money(dt.invoiceDiscount), kind: 'good' });
    if ((inv.tax || 0) > 0) {
        const sp = splitTax(inv.tax || 0, biz.taxStateRate, biz.taxMunicipalRate);
        const tl = L('tax', 'IVU');
        if (sp.municipal > 0) {
            totals.push({ label: `${tl} Estatal:`, value: money(sp.state) });
            totals.push({ label: `${tl} Municipal:`, value: money(sp.municipal) });
        } else totals.push({ label: `${tl}:`, value: money(inv.tax) });
    }
    totals.push({ label: `${L('total', 'Total')}:`, value: money(inv.total), kind: 'total' });
    if (paidEff > 0 || paid) {
        totals.push({ label: `${L('paidAmount', 'Pagado')}:`, value: money(paidEff), kind: 'muted' });
        totals.push({ label: `${L('balance', 'Saldo')}:`, value: money(balance), kind: balance > 0 ? 'balance' : 'muted' });
    }

    const payRows = paysArr.length > 0
        ? paysArr.map((p: any) => [fmtDate(p.paidAt) || '—', String(p.method || inv.paidMethod || '—'), String(shortRef(p.reference) || ''), money(Number(p.amount) || 0)])
        : (paid || paidEff > 0 ? [[fmtDate(inv.paidAt || inv.createdAt), String(inv.paidMethod || '—'), String(inv.paidReference || ''), money(paidEff)]] : []);

    const footer = d.footerText != null ? String(d.footerText) : '¡Gracias por su preferencia!';
    const model: InvoiceDocModel = {
        title: d.title || 'FACTURA',
        numberText: inv.number ? `#${inv.number}` : undefined,
        meta,
        client: d.showClient !== false && (inv.clientName || inv.clientEmail)
            ? { heading: L('clientHeading', 'Datos del Cliente'), lines: [inv.clientName, inv.clientEmail].filter(Boolean).map(String) }
            : null,
        columns: [L('colProduct', 'Producto'), L('colQty', 'Cant'), L('colPrice', 'Precio Unit.'), L('colTotal', 'Total')],
        items,
        totals,
        payments: payRows.length ? { title: L('paymentHeading', 'Pago'), head: ['Fecha', 'Método', 'Referencia', 'Monto'], rows: payRows } : null,
        note: showNotes && inv.description && String(inv.description).trim() ? { label: `${L('note', 'Nota')}:`, text: String(inv.description).trim() } : null,
        footer,
    };
    const bizModel: InvoiceBizModel = {
        name: d.showBusiness !== false ? biz.businessName : undefined,
        lines: [
            d.showAddress !== false ? biz.address : '',
            d.showPhone !== false ? biz.phone : '',
            d.showEmail !== false ? biz.email : '',
            (d.showRnc !== false && biz.rnc) ? `RNC/Reg: ${biz.rnc}` : '',
        ].filter(Boolean) as string[],
        logoUrl: null,
    };
    return { model, bizModel };
}

/**
 * Construye el PDF de una factura 100% en el navegador (jsPDF) con la plantilla y los colores de
 * Config. Factura. No depende del backend (sirve de respaldo si el PDF del servidor falla).
 */
function buildInvoiceDoc(inv: Invoice, biz: InvoicePdfBusiness, logoDataUrl: string | null): jsPDF {
    const doc = new jsPDF({ unit: 'pt', format: 'letter' });
    const d = designFor(inv, biz);
    const { model, bizModel } = invoiceDocModel(inv, biz, d);
    bizModel.logoUrl = d.showLogo !== false ? logoDataUrl : null;
    renderInvoicePdf(doc, autoTable as any, model, bizModel, d);
    return doc;
}

/** URL blob para previsualizar en un <iframe>. Recuerda revocarla con URL.revokeObjectURL. */
export async function invoicePdfBlobUrl(inv: Invoice, biz: InvoicePdfBusiness): Promise<string> {
    const logo = await loadImageAsDataUrl(biz.logoUrl);
    return buildInvoiceDoc(inv, biz, logo).output('bloburl') as unknown as string;
}

/** Abre el PDF en una pestaña nueva. */
export async function openInvoicePdf(inv: Invoice, biz: InvoicePdfBusiness) {
    const logo = await loadImageAsDataUrl(biz.logoUrl);
    window.open(buildInvoiceDoc(inv, biz, logo).output('bloburl') as unknown as string, '_blank', 'noopener');
}

/** Descarga el PDF al disco. */
export async function downloadInvoicePdf(inv: Invoice, biz: InvoicePdfBusiness) {
    const logo = await loadImageAsDataUrl(biz.logoUrl);
    buildInvoiceDoc(inv, biz, logo).save(`factura-${inv.number ?? (inv.id || '').slice(0, 6)}.pdf`);
}
