import React, { useMemo, useState } from 'react';
import type { Invoice } from '../../services/invoices';
import { money, isoAFecha, hoyISO } from './InvoiceModals';
import { INPUT_SM_CLASSES } from '../../constants';

/**
 * Encabezado de Facturas: selector de período + resumen del estado de la facturación
 * (facturado, cobrado, pendiente y lo que vence en los próximos N días).
 * El período también filtra la tabla (fija dateFrom/dateTo de la página).
 */

export type InvoicePeriod = 'month' | 'prevMonth' | 'quarter' | 'year' | 'all' | 'custom';

const PERIODS: { id: InvoicePeriod; label: string }[] = [
    { id: 'month', label: 'Este mes' },
    { id: 'prevMonth', label: 'Mes anterior' },
    { id: 'quarter', label: 'Trimestre' },
    { id: 'year', label: 'Año' },
    { id: 'all', label: 'Todo' },
    { id: 'custom', label: 'Personalizado' },
];

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Rango YYYY-MM-DD de un período predefinido ('' = sin límite). */
export function periodRange(p: InvoicePeriod, now = new Date()): { from: string; to: string } {
    const y = now.getFullYear(), m = now.getMonth();
    switch (p) {
        case 'month': return { from: iso(new Date(y, m, 1)), to: iso(new Date(y, m + 1, 0)) };
        case 'prevMonth': return { from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 0)) };
        case 'quarter': { const q = Math.floor(m / 3) * 3; return { from: iso(new Date(y, q, 1)), to: iso(new Date(y, q + 3, 0)) }; }
        case 'year': return { from: iso(new Date(y, 0, 1)), to: iso(new Date(y, 11, 31)) };
        default: return { from: '', to: '' };
    }
}

const fmtDay = (s: string) => { const [y, mo, d] = s.split('-').map(Number); return new Date(y, mo - 1, d).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' }); };
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const DUE_OPTIONS = [7, 15, 30, 60, 90];
const balanceOf = (i: Invoice) => Math.max(0, (i.total || 0) - (i.amountPaid || 0));

export const InvoicePeriodBar: React.FC<{
    period: InvoicePeriod;
    onPeriod: (p: InvoicePeriod) => void;
    from: string; to: string;
    onFrom: (v: string) => void; onTo: (v: string) => void;
}> = ({ period, onPeriod, from, to, onFrom, onTo }) => (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 mb-3">
        <span className="text-sm text-neutral-500 dark:text-neutral-400">Período:</span>
        <div className="inline-flex flex-wrap rounded-lg bg-neutral-100 dark:bg-neutral-800 p-0.5 border border-neutral-200 dark:border-neutral-700" role="tablist">
            {PERIODS.map(p => (
                <button key={p.id} type="button" role="tab" aria-selected={period === p.id} onClick={() => onPeriod(p.id)}
                    className={`px-3 py-1 text-sm rounded-md transition-colors ${period === p.id ? 'bg-white dark:bg-neutral-700 text-neutral-900 dark:text-white shadow-sm font-medium' : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'}`}>
                    {p.label}
                </button>
            ))}
        </div>
        {period === 'custom' ? (
            <div className="flex items-center gap-2">
                <input type="date" value={from} onChange={e => onFrom(e.target.value)} className={INPUT_SM_CLASSES} aria-label="Desde" />
                <span className="text-neutral-400">–</span>
                <input type="date" value={to} min={from || undefined} onChange={e => onTo(e.target.value)} className={INPUT_SM_CLASSES} aria-label="Hasta" />
            </div>
        ) : (from || to) ? (
            <span className="text-sm text-neutral-500 dark:text-neutral-400">{from ? fmtDay(from) : '…'} – {to ? fmtDay(to) : '…'}</span>
        ) : null}
    </div>
);

const Card: React.FC<{ label: React.ReactNode; value: string; hint: React.ReactNode; tone?: string; onClick?: () => void; title?: string }> = ({ label, value, hint, tone = 'text-neutral-900 dark:text-white', onClick, title }) => {
    const body = (
        <>
            <div className="text-sm text-neutral-500 dark:text-neutral-400 flex items-center justify-between gap-2">{label}</div>
            <div className={`text-2xl font-bold tabular-nums mt-1 ${tone}`}>{value}</div>
            <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">{hint}</div>
        </>
    );
    const cls = 'text-left bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg p-4 min-w-0';
    return onClick
        ? <button type="button" onClick={onClick} title={title} className={`${cls} hover:border-primary/60 transition-colors`}>{body}</button>
        : <div className={cls} title={title}>{body}</div>;
};

export const InvoicesSummaryCards: React.FC<{
    /** Facturas activas (sin eliminar). */
    items: Invoice[];
    from: string; to: string;
    /** Al tocar una tarjeta: filtrar la tabla por ese estado. */
    onPick?: (what: 'all' | 'paid' | 'balance') => void;
}> = ({ items, from, to, onPick }) => {
    const [dueDays, setDueDays] = useState<number>(() => Number(localStorage.getItem('invoices.dueDays')) || 30);
    const s = useMemo(() => {
        const fromTs = from ? new Date(from + 'T00:00:00').getTime() : null;
        const toTs = to ? new Date(to + 'T23:59:59').getTime() : null;
        const inPeriod = items.filter(i => {
            if (i.status === 'cancelled' || i.deletedAt) return false;
            const ts = new Date(i.createdAt).getTime();
            return !(fromTs && ts < fromTs) && !(toTs && ts > toTs);
        });
        const billed = inPeriod.reduce((a, i) => a + (i.total || 0), 0);
        const paidList = inPeriod.filter(i => (i.amountPaid || 0) > 0.004);
        const collected = paidList.reduce((a, i) => a + (i.amountPaid || 0), 0);
        const balList = inPeriod.filter(i => balanceOf(i) > 0.004);
        const pending = balList.reduce((a, i) => a + balanceOf(i), 0);
        // Vencimientos: mirando hacia adelante, sobre TODAS las facturas con saldo (no solo el período).
        const today = hoyISO();
        const limit = iso(new Date(Date.now() + dueDays * 86400000));
        const open = items.filter(i => !i.deletedAt && (i.status === 'pending' || i.status === 'partial') && balanceOf(i) > 0.004 && i.dueDate);
        const dueSoon = open.filter(i => { const d = isoAFecha(i.dueDate!); return d >= today && d <= limit; });
        const overdue = open.filter(i => isoAFecha(i.dueDate!) < today);
        return {
            count: inPeriod.length, billed, collected, paidCount: paidList.length, pending, balCount: balList.length,
            dueSoon: dueSoon.reduce((a, i) => a + balanceOf(i), 0), dueSoonCount: dueSoon.length,
            overdue: overdue.reduce((a, i) => a + balanceOf(i), 0), overdueCount: overdue.length,
        };
    }, [items, from, to, dueDays]);

    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 mb-4">
            <Card label="Facturas" value={money(s.billed)} hint={plural(s.count, 'factura emitida', 'facturas emitidas')} onClick={onPick && (() => onPick('all'))} title="Total facturado en el período (sin canceladas)" />
            <Card label="Cobrado" value={money(s.collected)} tone="text-emerald-600 dark:text-emerald-400" hint={plural(s.paidCount, 'con pagos recibidos', 'con pagos recibidos')} onClick={onPick && (() => onPick('paid'))} title="Pagos recibidos de las facturas del período" />
            <Card label="Pendiente" value={money(s.pending)} tone="text-red-600 dark:text-red-400" hint={plural(s.balCount, 'factura con saldo', 'facturas con saldo')} onClick={onPick && (() => onPick('balance'))} title="Saldo por cobrar de las facturas del período" />
            <Card
                label={<>
                    <span>Vence el pago en</span>
                    <select value={dueDays} onClick={e => e.stopPropagation()} onChange={e => { const n = Number(e.target.value); setDueDays(n); localStorage.setItem('invoices.dueDays', String(n)); }}
                        className="text-xs rounded-md border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 px-1.5 py-0.5" aria-label="Días">
                        {DUE_OPTIONS.map(d => <option key={d} value={d}>{d} días</option>)}
                    </select>
                </>}
                value={money(s.dueSoon)}
                tone="text-amber-600 dark:text-amber-400"
                hint={<>
                    {plural(s.dueSoonCount, `factura en los próximos ${dueDays} días`, `facturas en los próximos ${dueDays} días`)}
                    {s.overdueCount > 0 && <span className="block text-red-600 dark:text-red-400">Ya vencido: {money(s.overdue)} ({s.overdueCount})</span>}
                </>}
                title="Saldo de facturas (de cualquier fecha) cuyo vencimiento cae en los próximos días"
            />
        </div>
    );
};
