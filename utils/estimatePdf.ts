/**
 * PDF de cotización (estimado) con la misma plantilla y diseño que la factura
 * (Config. Factura › Diseño de la factura). Lo usan la lista de Estimados y el modal de estimados
 * del cliente en la caja (individual o varios combinados).
 */
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { renderInvoicePdf, type InvoiceDocModel, type InvoiceBizModel } from './invoiceTemplates';
import { loadImageAsDataUrl } from './imageData';
import { splitTax } from './taxBreakdown';
import { formatNumber } from './numberFormat';
import { formatQty } from './units';

export interface EstimatePdfInput {
    /** receiptConfig del negocio (datos, logo e invoiceDesign). */
    receiptConfig: any;
    /** Nombre de la tienda si no hay businessName en receiptConfig. */
    fallbackBusinessName?: string;
    clientName?: string;
    /** Número corto para mostrar (ej. últimos 6 del id). Vacío en estimados combinados. */
    number?: string;
    date: string | Date;
    expiryDate?: string | Date | null;
    items: { name: string; quantity: number; unitPrice: number; unit?: string | null; description?: string | null }[];
    subtotal: number;
    tax: number;
    /** Desglose IVU Estatal/Municipal. */
    taxBreakdown?: { enabled: boolean; stateRate?: number | null; municipalRate?: number | null };
    notes?: string | null;
    fileName: string;
}

const money = (n: number) => `$${formatNumber(Number(n) || 0)}`;
const fmtDate = (v: string | Date) => {
    const s = typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T12:00:00` : v;
    return new Date(s).toLocaleDateString();
};

export async function downloadEstimatePdf(input: EstimatePdfInput): Promise<void> {
    const rc: any = input.receiptConfig || {};
    const d: any = rc.invoiceDesign || {};
    const L = (k: string, dflt: string) => (d.labels && d.labels[k]) || dflt;

    const meta: InvoiceDocModel['meta'] = [];
    if (input.number) meta.push({ label: L('number', 'Número'), value: `#${input.number}` });
    meta.push({ label: L('date', 'Fecha'), value: fmtDate(input.date) });
    if (input.expiryDate) meta.push({ label: 'Válido hasta', value: fmtDate(input.expiryDate) });

    const totals: InvoiceDocModel['totals'] = [{ label: `${L('subtotal', 'Subtotal')}:`, value: money(input.subtotal) }];
    const taxLabel = L('tax', 'IVU');
    if (input.taxBreakdown?.enabled) {
        const sp = splitTax(input.tax, input.taxBreakdown.stateRate, input.taxBreakdown.municipalRate);
        totals.push({ label: `${taxLabel} Estatal:`, value: money(sp.state) });
        totals.push({ label: `${taxLabel} Municipal:`, value: money(sp.municipal) });
    } else {
        totals.push({ label: `${taxLabel}:`, value: money(input.tax) });
    }
    totals.push({ label: 'Total estimado:', value: money(input.subtotal + input.tax), kind: 'total' });

    const terms = [
        input.expiryDate ? `Esta estimación es válida hasta el ${fmtDate(input.expiryDate)}.` : 'Esta estimación es válida por 30 días.',
        'Los precios no incluyen costos de instalación o envío a menos que se indique explícitamente.',
        'Los precios pueden variar según la disponibilidad de los productos.',
    ].map(t => `- ${t}`).join('\n');
    const notes = input.notes && String(input.notes).trim();

    const model: InvoiceDocModel = {
        title: 'Estimado',
        numberText: input.number ? `#${input.number}` : undefined,
        meta,
        client: d.showClient !== false && input.clientName
            ? { heading: 'Estimación para', lines: [input.clientName] }
            : null,
        columns: [L('colProduct', 'Producto'), L('colQty', 'Cant'), L('colPrice', 'Precio Unit.'), L('colTotal', 'Total')],
        items: input.items.map(it => ({
            name: it.name,
            sub: d.showLineDescription && it.description ? [{ text: String(it.description) }] : [],
            qty: formatQty(it.quantity, it.unit as any),
            price: money(it.unitPrice),
            total: money(it.unitPrice * it.quantity),
        })),
        totals,
        note: { label: notes ? 'Notas y términos:' : 'Términos:', text: notes ? `${notes}\n\n${terms}` : terms },
        footer: '¡Esperamos poder servirle!',
    };
    const biz: InvoiceBizModel = {
        name: d.showBusiness !== false ? (rc.businessName || input.fallbackBusinessName || '') : undefined,
        lines: [
            d.showAddress !== false ? rc.address : '',
            d.showPhone !== false ? rc.phone : '',
            d.showEmail !== false ? rc.email : '',
            (d.showRnc !== false && rc.rnc) ? `RNC/Reg: ${rc.rnc}` : '',
        ].filter(Boolean) as string[],
        logoUrl: d.showLogo !== false && rc.logoUrl ? await loadImageAsDataUrl(rc.logoUrl) : null,
    };

    const doc = new jsPDF({ unit: 'pt', format: 'letter' });
    renderInvoicePdf(doc, autoTable as any, model, biz, d);
    doc.save(input.fileName);
}
