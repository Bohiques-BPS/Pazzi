import React, { useEffect, useMemo, useState } from 'react';
import { Modal } from '../Modal';
import { INPUT_SM_CLASSES, BUTTON_PRIMARY_SM_CLASSES, BUTTON_SECONDARY_SM_CLASSES } from '../../constants';
import { salesService } from '../../services/sales';
import { invoicesService, type Invoice } from '../../services/invoices';
import type { PaymentReceipt } from '../../services/clients';
import { ApiError } from '../../services/api';
import { toast } from '../../hooks/useToast';
import { LoadingSkeleton } from './LoadingSkeleton';
import { useTranslation } from '../../contexts/GlobalSettingsContext';
import { formatNumber } from '../../utils/numberFormat';

const money = (n: number) => `$${formatNumber((Number(n) || 0))}`;
const r2 = (n: number) => Math.round(n * 100) / 100;
const METHODS = ['Efectivo', 'Tarjeta', 'ATH Móvil', 'Cheque', 'Transferencia'];

/** Un documento con saldo del cliente: una venta a crédito o una factura del módulo Facturas.
 *  En Cuentas por Cobrar salen en la misma lista, así que aquí también. */
interface PendingDoc {
    kind: 'sale' | 'invoice';
    id: string;
    /** Folio: nº de venta o nº de factura. */
    number?: number | null;
    date: string;
    totalAmount: number;
    balance: number;
}

interface ClientCreditPaymentModalProps {
    isOpen: boolean;
    onClose: () => void;
    clientId: string;
    clientName?: string;
    /** Caja donde se cobra (desde el POS), para que el abono cuente en su cuadre. */
    cajaId?: string | null;
    /** Se llama tras registrar el abono (para refrescar y/o imprimir comprobante). */
    onPaid?: (info: { total: number; method: string; reference?: string; receipt?: any }) => void;
}

/** "Pagos y Créditos a Clientes": abona a varias facturas pendientes distribuyendo el pago. */
export const ClientCreditPaymentModal: React.FC<ClientCreditPaymentModalProps> = ({ isOpen, onClose, clientId, clientName, cajaId, onPaid }) => {
    const { t } = useTranslation();
    const [loading, setLoading] = useState(false);
    /** Ventas a crédito Y facturas con saldo, mezcladas y ordenadas por fecha. */
    const [sales, setSales] = useState<PendingDoc[]>([]);
    const [amounts, setAmounts] = useState<Record<string, string>>({});
    const [selected, setSelected] = useState<Record<string, boolean>>({});
    const [method, setMethod] = useState('Efectivo');
    const [reference, setReference] = useState('');
    const [distribute, setDistribute] = useState('');
    // Qué hacer con el excedente. Por defecto saldo a favor: en un abono a deuda lo normal es no dar vuelto.
    const [excessAction, setExcessAction] = useState<'change' | 'credit'>('credit');
    // Monto que se repartió de verdad (botón Repartir / Pagar todo). Solo con un reparto hecho hay
    // excedente; antes, con solo escribir en "Repartir" ya salía todo como "vuelto".
    const [distributedTotal, setDistributedTotal] = useState<number | null>(null);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!isOpen || !clientId) return;
        let cancelled = false;
        setLoading(true); setAmounts({}); setSelected({}); setMethod('Efectivo'); setReference(''); setDistribute(''); setExcessAction('credit'); setDistributedTotal(null);
        // Mismo criterio que "Cuentas por Cobrar": pendiente = SALDO > 0 (total − pagos), no el
        // campo paymentStatus exacto (que puede diferir). Así siempre coincide con lo que ve el
        // usuario en CxC. Excluimos anuladas y devoluciones.
        // Y como en CxC, entran los DOS tipos de documento: ventas a crédito y facturas del módulo
        // Facturas. Cuando esto solo miraba las ventas, a un cliente que solo debía facturas el
        // modal le decía "no tiene facturas pendientes" aunque la lista de atrás las mostrara.
        Promise.all([
            salesService.getAll({ clientId, isReturn: false }),
            // Sin permiso del módulo Facturas se sigue con las ventas, como hace la pantalla de CxC.
            invoicesService.listByClient(clientId).catch(() => [] as Invoice[]),
        ])
            .then(([saleData, invoiceData]: [any[], Invoice[]]) => {
                if (cancelled) return;
                const saleRows: PendingDoc[] = (Array.isArray(saleData) ? saleData : [])
                    .filter(s => s.paymentStatus !== 'Anulado' && !s.isReturn)
                    .map(s => {
                        const paid = (s.payments || []).reduce((a: number, p: any) => a + (Number(p.amountPaid) || 0), 0);
                        // Total en centavos: ventas viejas guardaron fracciones de centavo (residuos de $0.01–0.02).
                        return { kind: 'sale' as const, id: s.id, number: s.saleNumber ?? null, date: s.date, totalAmount: Number(s.totalAmount) || 0, balance: r2(r2(Number(s.totalAmount) || 0) - paid) };
                    });
                const invoiceRows: PendingDoc[] = (Array.isArray(invoiceData) ? invoiceData : [])
                    .filter(inv => !inv.deletedAt && (inv.status === 'pending' || inv.status === 'partial'))
                    .map(inv => {
                        const paid = inv.amountPaid ?? (inv.payments || []).reduce((a: number, pm: any) => a + (Number(pm.amount) || 0), 0);
                        return { kind: 'invoice' as const, id: inv.id, number: inv.number ?? null, date: inv.createdAt, totalAmount: Number(inv.total) || 0, balance: r2(r2(Number(inv.total) || 0) - paid) };
                    });
                setSales([...saleRows, ...invoiceRows]
                    .filter(d => d.balance >= 0.01)
                    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())); // más antiguos primero
            })
            .catch(err => { if (!cancelled && err instanceof ApiError) toast.error(err.message); })
            .finally(() => { if (!cancelled) setLoading(false); });
        return () => { cancelled = true; };
    }, [isOpen, clientId]);

    const totalBalance = useMemo(() => r2(sales.reduce((s, x) => s + x.balance, 0)), [sales]);
    const num = (v?: string) => { const n = parseFloat(v ?? ''); return isNaN(n) ? 0 : n; };
    const assigned = useMemo(() => r2(sales.reduce((s, x) => s + Math.min(num(amounts[x.id]), x.balance), 0)), [sales, amounts]);

    const setAmount = (id: string, v: string) => setAmounts(prev => ({ ...prev, [id]: v }));

    const anySelected = useMemo(() => sales.some(s => selected[s.id]), [sales, selected]);
    // El monto a "Repartir" es lo que paga el cliente. Si paga de más, el excedente es el vuelto
    // (en efectivo) o saldo a favor. El excedente = lo que paga − lo aplicado a facturas.
    // El vuelto solo existe en efectivo; con otros métodos el excedente solo puede quedar a favor.
    const isCash = method === 'Efectivo';
    const excess = useMemo(() => distributedTotal != null && Math.abs(distributedTotal - num(distribute)) < 0.005
        ? r2(Math.max(0, distributedTotal - assigned)) : 0, [distributedTotal, distribute, assigned]);
    const effectiveAction = isCash ? excessAction : 'credit';
    const change = effectiveAction === 'change' ? excess : 0;
    const accountCredit = effectiveAction === 'credit' ? excess : 0;

    // Marca/desmarca una factura: al marcarla, autocompleta su saldo (editable); al desmarcar, limpia.
    const toggleSelect = (s: PendingDoc, on: boolean) => {
        setSelected(prev => ({ ...prev, [s.id]: on }));
        setAmounts(prev => ({ ...prev, [s.id]: on ? s.balance.toFixed(2) : '' }));
    };
    const toggleAll = (on: boolean) => {
        const nextSel: Record<string, boolean> = {};
        const nextAmt: Record<string, string> = {};
        for (const s of sales) { nextSel[s.id] = on; nextAmt[s.id] = on ? s.balance.toFixed(2) : ''; }
        setSelected(nextSel); setAmounts(nextAmt);
    };

    // Reparte un total, más antiguas primero. Si hay facturas marcadas, reparte SOLO entre esas.
    const doDistribute = (total: number) => {
        let remaining = total;
        const targets = anySelected ? sales.filter(s => selected[s.id]) : sales;
        const next: Record<string, string> = { ...amounts };
        const nextSel: Record<string, boolean> = { ...selected };
        // Limpia primero las que están en el set de destino para recalcular.
        for (const s of targets) next[s.id] = '';
        for (const s of targets) {
            const take = Math.min(r2(remaining), s.balance);
            next[s.id] = take > 0 ? take.toFixed(2) : '';
            // Marca automáticamente el check de las facturas que reciben abono (y desmarca las que no).
            nextSel[s.id] = take > 0;
            remaining = r2(remaining - take);
        }
        setAmounts(next);
        setSelected(nextSel);
        setDistributedTotal(r2(total));
    };

    const canSubmit = assigned > 0.001 && !saving;

    const submit = async () => {
        const picked = sales
            .map(d => ({ doc: d, amount: r2(Math.min(num(amounts[d.id]), d.balance)) }))
            .filter(a => a.amount > 0.001);
        if (picked.length === 0) return toast.error(t('cmpx.credit.enter_amount'));
        // Cada tipo de documento va por su llave: el backend registra un SalePayment o un
        // InvoicePayment según corresponda, todo en la misma transacción y con un solo recibo.
        const allocations = picked.filter(a => a.doc.kind === 'sale').map(a => ({ saleId: a.doc.id, amount: a.amount }));
        const invoiceAllocations = picked.filter(a => a.doc.kind === 'invoice').map(a => ({ invoiceId: a.doc.id, amount: a.amount }));
        setSaving(true);
        try {
            const res = await salesService.bulkPayment({ clientId, method, reference: reference.trim() || undefined, allocations, invoiceAllocations, accountCredit: accountCredit > 0 ? accountCredit : undefined, cajaId: cajaId || undefined });
            toast.success(t('cmpx.credit.payment_ok', { amount: money(res.total), count: res.count }));
            if (accountCredit > 0) toast.success(t('cmpx.credit.credit_added', { amount: money(accountCredit) }));
            // Recibo que muestra cada abono y la deuda final (se imprime en el padre vía onPaid).
            // Si el backend ya devolvió un recibo con folio real, se usa ese; si no, se arma aquí.
            const built: PaymentReceipt = {
                id: (res as any).receipt?.id || '',
                receiptNumber: (res as any).receipt?.receiptNumber ?? 0,
                clientId,
                clientName: clientName || null,
                date: new Date().toISOString(),
                method,
                reference: reference.trim() || null,
                totalPaid: r2(res.total + accountCredit),
                accountCredit: accountCredit || null,
                balanceAfter: r2(totalBalance - res.total),
                cashierName: null,
                allocations: picked.map(a => ({
                    saleId: a.doc.id,
                    kind: a.doc.kind,
                    saleNumber: a.doc.kind === 'sale' ? (a.doc.number ?? null) : null,
                    invoiceNumber: a.doc.kind === 'invoice' ? (a.doc.number ?? null) : null,
                    amount: a.amount,
                    balanceAfter: r2(a.doc.balance - a.amount),
                })),
            };
            onPaid?.({ total: res.total, method, reference: reference.trim() || undefined, receipt: (res as any).receipt || built });
            onClose();
        } catch (err) {
            toast.error(err instanceof ApiError ? err.message : t('cmpx.credit.payment_error'));
        } finally { setSaving(false); }
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} title={`${t('cmpx.credit.title')} — ${clientName || t('common.client')}`} size="2xl">
            {loading ? (
                <LoadingSkeleton variant="table" rows={5} />
            ) : sales.length === 0 ? (
                <p className="text-center text-neutral-500 py-8">{t('cmpx.credit.no_pending')}</p>
            ) : (
                <div className="space-y-3">
                    <div className="flex items-center justify-between bg-red-50 dark:bg-red-900/20 rounded-md px-4 py-2">
                        <span className="font-medium text-red-700 dark:text-red-300">{t('cmpx.credit.balance_owed')}</span>
                        <span className="text-xl font-bold text-red-700 dark:text-red-300">{money(totalBalance)}</span>
                    </div>

                    {/* Repartir un total */}
                    <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm text-neutral-500">{t('cmpx.credit.distribute')}</span>
                        <div className="relative">
                            <span className="absolute left-2 top-1/2 -translate-y-1/2 text-neutral-400">$</span>
                            <input type="number" min="0" step="0.01" value={distribute}
                                onChange={e => setDistribute(e.target.value)}
                                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); doDistribute(num(distribute)); } }} placeholder="0.00" className={`${INPUT_SM_CLASSES} w-32 pl-5`} />
                        </div>
                        <button type="button" onClick={() => doDistribute(num(distribute))} className={BUTTON_SECONDARY_SM_CLASSES}>{t('cmpx.credit.distribute_oldest')}</button>
                        <button type="button" onClick={() => { setDistribute(totalBalance.toFixed(2)); doDistribute(totalBalance); }} className={BUTTON_SECONDARY_SM_CLASSES}>{t('cmpx.credit.pay_all')}</button>
                        <button type="button" onClick={() => { setAmounts({}); setSelected({}); setDistribute(''); setDistributedTotal(null); }} className={`${BUTTON_SECONDARY_SM_CLASSES} !text-red-600`}>{t('cmpx.credit.clear')}</button>
                    </div>

                    {/* Facturas */}
                    <div className="max-h-[40vh] overflow-y-auto border rounded-md dark:border-neutral-700">
                        <table className="w-full text-sm">
                            <thead className="bg-neutral-100 dark:bg-neutral-900 sticky top-0">
                                <tr>
                                    <th className="p-2 w-8 text-center">
                                        <input type="checkbox" aria-label={t('cmpx.credit.select_all')} title={t('cmpx.credit.select_all')}
                                            checked={sales.length > 0 && sales.every(s => selected[s.id])}
                                            onChange={e => toggleAll(e.target.checked)} className="h-4 w-4" />
                                    </th>
                                    <th className="text-left p-2">{t('cmpx.credit.col_invoice')}</th>
                                    <th className="text-left p-2">{t('common.date')}</th>
                                    <th className="text-right p-2">{t('cmpx.credit.col_balance')}</th>
                                    <th className="text-right p-2 w-32">{t('cmpx.credit.col_pay')}</th>
                                    <th className="text-right p-2">{t('cmpx.credit.col_remaining')}</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700">
                                {sales.map(s => (
                                    <tr key={s.id} className={selected[s.id] ? 'bg-primary/5 dark:bg-primary/10' : ''}>
                                        <td className="p-2 text-center">
                                            <input type="checkbox" aria-label={`#${s.number ?? s.id.slice(0, 6)}`}
                                                checked={!!selected[s.id]}
                                                onChange={e => toggleSelect(s, e.target.checked)} className="h-4 w-4" />
                                        </td>
                                        <td className="p-2 font-medium whitespace-nowrap">
                                            {s.kind === 'invoice' && (
                                                <span className="mr-1.5 text-[10px] px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300 font-medium align-middle">
                                                    {t('cmpx.credit.invoice_badge')}
                                                </span>
                                            )}
                                            #{s.number ?? s.id.slice(0, 6)}
                                        </td>
                                        <td className="p-2 text-neutral-500">{new Date(s.date).toLocaleDateString()}</td>
                                        <td className="p-2 text-right tabular-nums">{money(s.balance)}</td>
                                        <td className="p-2 text-right">
                                            <input
                                                type="number" min="0" max={s.balance} step="0.01"
                                                value={amounts[s.id] ?? ''}
                                                onChange={e => setAmount(s.id, e.target.value)}
                                                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (canSubmit) submit(); } }}
                                                placeholder="0.00"
                                                className={`${INPUT_SM_CLASSES} w-28 text-right tabular-nums`}
                                            />
                                        </td>
                                        <td className="p-2 text-right tabular-nums font-medium">
                                            {(() => {
                                                const rem = r2(s.balance - Math.min(num(amounts[s.id]), s.balance));
                                                return <span className={rem < 0.005 ? 'text-green-600 dark:text-green-400' : 'text-neutral-600 dark:text-neutral-300'}>{money(rem)}</span>;
                                            })()}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label className="block text-xs text-neutral-500 mb-1">{t('cmpx.credit.method')}</label>
                            <select value={method} onChange={e => setMethod(e.target.value)} className={`${INPUT_SM_CLASSES} w-full`}>
                                {METHODS.map(m => <option key={m} value={m}>{m}</option>)}
                            </select>
                        </div>
                        <div>
                            <label className="block text-xs text-neutral-500 mb-1">{t('cmpx.credit.reference')}</label>
                            <input type="text" value={reference} onChange={e => setReference(e.target.value)} placeholder={t('cmpx.credit.reference_ph')} className={`${INPUT_SM_CLASSES} w-full`} />
                        </div>
                    </div>

                    {/* Excedente de un reparto: si el cliente paga más de lo que debe, el sobrante queda
                        como saldo a favor (por defecto) o, solo en efectivo, se devuelve como vuelto. */}
                    {excess > 0.001 && (
                        <div className="space-y-2">
                            <div className={`flex items-center justify-between rounded-md px-3 py-2 border ${accountCredit > 0 ? 'bg-indigo-50 dark:bg-indigo-900/20 border-indigo-200 dark:border-indigo-800' : 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800'}`}>
                                <span className={`text-sm font-medium ${accountCredit > 0 ? 'text-indigo-700 dark:text-indigo-300' : 'text-green-700 dark:text-green-300'}`}>
                                    {accountCredit > 0 ? t('cmpx.credit.to_account') : t('cmpx.credit.change')}
                                </span>
                                <span className={`text-lg font-bold tabular-nums ${accountCredit > 0 ? 'text-indigo-700 dark:text-indigo-300' : 'text-green-700 dark:text-green-300'}`}>
                                    {money(accountCredit > 0 ? accountCredit : change)}
                                </span>
                            </div>
                            {isCash && <div className="flex flex-wrap items-center gap-2 text-sm">
                                <span className="text-neutral-500">{t('cmpx.credit.excess_q', { amount: money(excess) })}</span>
                                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                                    <input type="radio" name="excessAction" checked={excessAction === 'change'} onChange={() => setExcessAction('change')} className="h-4 w-4" />
                                    {t('cmpx.credit.give_change')}
                                </label>
                                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                                    <input type="radio" name="excessAction" checked={excessAction === 'credit'} onChange={() => setExcessAction('credit')} className="h-4 w-4" />
                                    {t('cmpx.credit.leave_as_credit')}
                                </label>
                            </div>}
                        </div>
                    )}

                    <div className="flex items-center justify-between border-t dark:border-neutral-700 pt-3">
                        <span className="text-sm text-neutral-500">{t('cmpx.credit.assigned')} <b className="text-neutral-800 dark:text-neutral-100">{money(assigned)}</b></span>
                        <div className="flex gap-2">
                            <button type="button" onClick={onClose} className={BUTTON_SECONDARY_SM_CLASSES}>{t('common.cancel')}</button>
                            <button type="button" onClick={submit} disabled={!canSubmit} className={`${BUTTON_PRIMARY_SM_CLASSES} disabled:opacity-50`}>
                                {saving ? t('cmpx.credit.saving') : t('cmpx.credit.register_payment', { amount: money(assigned) })}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </Modal>
    );
};
