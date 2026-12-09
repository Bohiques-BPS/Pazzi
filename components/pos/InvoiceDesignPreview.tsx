import React from 'react';
import { taxLines } from '../../utils/taxBreakdown';
import { lineDiscount, discountLabel } from '../../utils/invoiceTotals';
import { logoScaleOf } from '../../utils/logoScale';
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

/** Vista aproximada de cómo quedará la factura con el diseño actual (no es el PDF final). */
export const InvoiceDesignPreview: React.FC<Props> = ({ design, business, clientName, notes, items, subtotal, discount = 0, tax, total, amountPaid = 0 }) => {
    const d = design || {};
    const template = d.template || 'modern';
    const header = d.headerColor || '#4CAF50';
    const accent = d.accentColor || '#7E57C2';
    const title = d.title || 'FACTURA';
    const footer = d.footerText || '¡Gracias por su preferencia!';
    const L = (k: string, dflt: string) => (d.labels && d.labels[k]) || dflt;
    const money = (n: number) => `$${formatNumber((Number(n) || 0))}`;
    const rows = items.filter(it => it.name.trim());
    const paid = Math.min(total, Math.max(0, amountPaid || 0));

    const isBanner = template === 'banner';
    const isClassic = template === 'classic';

    const Logo = () => (d.showLogo !== false && business.logoUrl)
        ? <img src={business.logoUrl} alt="logo" className="object-contain rounded bg-white/20 shrink-0" style={{ height: 48 * logoScaleOf(d), maxWidth: 96 * logoScaleOf(d) }} />
        : null;

    return (
        <div className="pazzi-paper bg-white text-neutral-800 rounded-lg shadow-md border border-neutral-200 overflow-hidden text-[11px] leading-tight" style={{ width: '100%', maxWidth: 640 }}>
            {/* Encabezado según plantilla */}
            {isBanner ? (
                <div style={{ background: header }} className="text-white p-4 flex items-center justify-between">
                    <div className="min-w-0">
                        <div className="text-lg font-extrabold tracking-wide truncate">{title}</div>
                        {d.showBusiness !== false && <div className="text-xs opacity-90 truncate">{business.name || 'Tu Negocio'}</div>}
                    </div>
                    <Logo />
                </div>
            ) : isClassic ? (
                <div className="p-4 border-b-2 flex items-start justify-between" style={{ borderColor: header }}>
                    <div className="min-w-0">
                        <div className="text-lg font-bold" style={{ color: '#111' }}>{title}</div>
                        {(d.showBusiness !== false || d.showRnc !== false) && <div className="text-[11px] text-neutral-500 truncate">{d.showBusiness !== false ? (business.name || 'Tu Negocio') : ''}{(d.showRnc !== false && business.rnc) ? ` · RNC ${business.rnc}` : ''}</div>}
                        {d.showAddress !== false && business.address && <div className="text-[10px] text-neutral-400 truncate">{business.address}</div>}
                    </div>
                    <Logo />
                </div>
            ) : (
                // modern
                <div className="p-4 flex items-start justify-between" style={{ background: header }}>
                    <div className="text-white min-w-0">
                        <div className="text-lg font-extrabold truncate">{title}</div>
                        {d.showBusiness !== false && <div className="text-xs opacity-90 truncate">{business.name || 'Tu Negocio'}</div>}
                        {d.showPhone !== false && business.phone && <div className="text-[10px] opacity-80 truncate">{business.phone}</div>}
                    </div>
                    <Logo />
                </div>
            )}

            <div className="p-4 space-y-3">
                {/* Cliente */}
                {d.showClient !== false && (
                    <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: accent }}>{L('clientHeading', 'Datos del Cliente')}</div>
                        <div className="text-[11px] text-neutral-600">{clientName || 'Sin cliente'}</div>
                    </div>
                )}

                {/* Tabla de artículos */}
                <div>
                    <div className="grid grid-cols-12 gap-1 py-1 text-white text-[10px] font-semibold rounded" style={{ background: isClassic ? '#e5e7eb' : header, color: isClassic ? '#374151' : '#fff' }}>
                        <div className="col-span-6 px-2">{L('colProduct', 'Producto')}</div>
                        <div className="col-span-2 text-center">{L('colQty', 'Cant')}</div>
                        <div className="col-span-2 text-right">{L('colPrice', 'Precio')}</div>
                        <div className="col-span-2 text-right px-2">{L('colTotal', 'Total')}</div>
                    </div>
                    {rows.length === 0 ? (
                        <div className="text-center text-neutral-300 py-3 text-[11px]">Agrega artículos para verlos aquí…</div>
                    ) : rows.map((it, i) => (
                        <div key={i} className="grid grid-cols-12 gap-1 py-1 border-b border-neutral-100">
                            <div className="col-span-6 px-2">
                                <div className="truncate">{it.name}</div>
                                {(d as any).showLineDescription && (it as any).description && (
                                    <div className="text-[10px] text-neutral-500 whitespace-pre-wrap">{(it as any).description}</div>
                                )}
                                {lineDiscount(it) > 0 && <div className="text-[10px] text-green-600">Descuento {discountLabel(it.discount, it.discountType)}</div>}
                            </div>
                            <div className="col-span-2 text-center">{formatQty(it.quantity, (it as any).unit)}</div>
                            <div className="col-span-2 text-right">{money(it.unitPrice)}</div>
                            <div className="col-span-2 text-right px-2">{money(it.quantity * it.unitPrice - lineDiscount(it))}</div>
                        </div>
                    ))}
                </div>

                {/* Totales */}
                <div className="ml-auto w-1/2 space-y-0.5 text-[11px]">
                    <div className="flex justify-between"><span className="text-neutral-500">{L('subtotal', 'Subtotal')}</span><span>{money(subtotal)}</span></div>
                    {discount > 0 && <div className="flex justify-between text-green-700"><span>{L('discount', 'Descuento')}</span><span>-{money(discount)}</span></div>}
                    {taxLines(tax, undefined, undefined, L('tax', 'IVU')).map(l => (
                        <div key={l.label} className="flex justify-between"><span className="text-neutral-500">{l.label}</span><span>{money(l.amount)}</span></div>
                    ))}
                    <div className="flex justify-between font-bold text-[13px] pt-1 mt-1 border-t" style={{ color: accent, borderColor: accent }}>
                        <span>{L('total', 'Total')}</span><span>{money(total)}</span>
                    </div>
                    {paid > 0 && (
                        <>
                            <div className="flex justify-between text-green-700"><span>{L('paid', 'Pagado')}</span><span>-{money(paid)}</span></div>
                            <div className="flex justify-between font-bold"><span>{L('balance', 'Saldo pendiente')}</span><span>{money(Math.max(0, total - paid))}</span></div>
                        </>
                    )}
                </div>

                {/* Notas */}
                {d.showNotes !== false && notes && <div className="text-[10px] text-neutral-500 italic border-t border-neutral-100 pt-2">{notes}</div>}

                {/* Pie */}
                <div className="text-center text-[10px] pt-2" style={{ color: accent }}>{footer}</div>
            </div>
        </div>
    );
};
