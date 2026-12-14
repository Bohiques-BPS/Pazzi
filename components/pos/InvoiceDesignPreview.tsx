import React from 'react';
import { taxLines } from '../../utils/taxBreakdown';
import { lineDiscount, discountLabel } from '../../utils/invoiceTotals';
import { renderInvoiceHtml, type InvoiceDocModel, type InvoiceBizModel } from '../../utils/invoiceTemplates';
import { formatNumber } from '../../utils/numberFormat';
import { formatQty } from '../../utils/units';

interface DesignLike {
    template?: string;
    headerColor?: string;
    accentColor?: string;
    title?: string;
    footerText?: string;
    labels?: Record<string, string>;
    showLogo?: boolean;
    logoScale?: number;
    showBusiness?: boolean;
    showAddress?: boolean;
    showPhone?: boolean;
    showEmail?: boolean;
    showRnc?: boolean;
    showClient?: boolean;
    showPaymentMethod?: boolean;
    showNotes?: boolean;
}

interface Props {
    design: DesignLike;
    business: { name?: string; logoUrl?: string; rnc?: string; address?: string; phone?: string };
    clientName?: string;
    notes?: string;
    items: { name: string; quantity: number; unitPrice: number; description?: string; discount?: number; discountType?: 'percent' | 'amount' }[];
    /** Suma de las líneas (ya con su descuento). */
    subtotal: number;
    /** Descuento a toda la factura. */
    discount?: number;
    tax: number;
    total: number;
    /** Abonos ya realizados (para mostrar Pagado / Saldo). */
    amountPaid?: number;
}

/** Vista previa de la factura con la plantilla y el diseño actuales (mismo motor que el PDF). */
export const InvoiceDesignPreview: React.FC<Props> = ({ design, business, clientName, notes, items, subtotal, discount = 0, tax, total, amountPaid = 0 }) => {
    const d: any = design || {};
    const L = (k: string, dflt: string) => (d.labels && d.labels[k]) || dflt;
    const money = (n: number) => `$${formatNumber((Number(n) || 0))}`;
    const paid = Math.min(total, Math.max(0, amountPaid || 0));
    const rows = items.filter(it => it.name.trim());

    const model: InvoiceDocModel = {
        title: d.title || 'FACTURA',
        numberText: '#0000',
        meta: [{ label: L('number', 'Número'), value: '#0000' }, { label: L('date', 'Fecha'), value: new Date().toLocaleDateString() }],
        client: d.showClient !== false ? { heading: L('clientHeading', 'Datos del Cliente'), lines: [clientName || 'Sin cliente'] } : null,
        columns: [L('colProduct', 'Producto'), L('colQty', 'Cant'), L('colPrice', 'Precio Unit.'), L('colTotal', 'Total')],
        items: rows.map(it => {
            const sub: InvoiceDocModel['items'][number]['sub'] = [];
            if (d.showLineDescription && it.description) sub.push({ text: it.description });
            if (lineDiscount(it) > 0) sub.push({ text: `Descuento ${discountLabel(it.discount, it.discountType)}`, tone: 'good' });
            return { name: it.name, sub, qty: formatQty(it.quantity, (it as any).unit), price: money(it.unitPrice), total: money(it.quantity * it.unitPrice - lineDiscount(it)) };
        }),
        totals: [
            { label: `${L('subtotal', 'Subtotal')}:`, value: money(subtotal) },
            ...(discount > 0 ? [{ label: `${L('discount', 'Descuento')}:`, value: `-${money(discount)}`, kind: 'good' as const }] : []),
            ...taxLines(tax, undefined, undefined, L('tax', 'IVU')).map(l => ({ label: `${l.label}:`, value: money(l.amount) })),
            { label: `${L('total', 'Total')}:`, value: money(total), kind: 'total' as const },
            ...(paid > 0 ? [
                { label: `${L('paid', 'Pagado')}:`, value: money(paid), kind: 'muted' as const },
                { label: `${L('balance', 'Saldo pendiente')}:`, value: money(Math.max(0, total - paid)), kind: 'balance' as const },
            ] : []),
        ],
        note: d.showNotes !== false && notes ? { label: `${L('note', 'Nota')}:`, text: notes } : null,
        footer: d.footerText != null ? d.footerText : '¡Gracias por su preferencia!',
    };
    const biz: InvoiceBizModel = {
        name: d.showBusiness !== false ? (business.name || 'Tu Negocio') : undefined,
        lines: [
            d.showAddress !== false ? business.address : '',
            d.showPhone !== false ? business.phone : '',
            (d.showRnc !== false && business.rnc) ? `RNC/Reg: ${business.rnc}` : '',
        ].filter(Boolean) as string[],
        logoUrl: d.showLogo !== false ? business.logoUrl : null,
    };
    return <ScaledInvoice html={renderInvoiceHtml(model, biz, d)} maxWidth={640} />;
};

/** Muestra la factura carta (216 mm) reducida al ancho disponible. */
export const ScaledInvoice: React.FC<{ html: string; maxWidth?: number; className?: string }> = ({ html, maxWidth, className }) => {
    const boxRef = React.useRef<HTMLDivElement>(null);
    const innerRef = React.useRef<HTMLDivElement>(null);
    const [scale, setScale] = React.useState(0.5);
    const [h, setH] = React.useState(0);
    React.useLayoutEffect(() => {
        const box = boxRef.current, inner = innerRef.current;
        if (!box || !inner) return;
        const update = () => {
            const page = inner.firstElementChild as HTMLElement | null;
            const pw = page?.offsetWidth || 816;
            const sc = Math.min(1, box.clientWidth / pw);
            setScale(sc);
            setH((page?.offsetHeight || 1056) * sc);
        };
        update();
        const ro = new ResizeObserver(update);
        ro.observe(box);
        return () => ro.disconnect();
    }, [html]);
    return (
        <div ref={boxRef} translate="no" className={`pazzi-paper relative overflow-hidden bg-white rounded-lg shadow-md border border-neutral-200 ${className || ''}`} style={{ width: '100%', maxWidth, height: h || undefined }}>
            <div ref={innerRef} style={{ transform: `scale(${scale})`, transformOrigin: '0 0', position: 'absolute', left: 0, top: 0 }} dangerouslySetInnerHTML={{ __html: html }} />
        </div>
    );
};
