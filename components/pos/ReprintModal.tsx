import React, { useEffect, useMemo, useState } from 'react';
import { Modal } from '../Modal';
import { INPUT_SM_CLASSES } from '../../constants';
import { salesService } from '../../services/sales';
import { ApiError } from '../../services/api';
import { toast } from '../../hooks/useToast';
import { LoadingSkeleton } from '../ui/LoadingSkeleton';
import { EmptyState } from '../ui/EmptyState';
import type { ReceiptSale } from './ReceiptModal';
import { useTranslation, useGlobalSettings } from '../../contexts/GlobalSettingsContext';
import { printPaymentReceipt } from '../../utils/printPaymentReceipt';
import { printPayoutVoucher, payoutFolio } from '../../utils/printPayoutVoucher';
import { cajasService } from '../../services/cajas';
import { clientDocName } from '../../utils/clientName';
import { formatNumber } from '../../utils/numberFormat';

const money = (n: number) => `$${formatNumber((Number(n) || 0))}`;

/** Convierte una venta del backend al formato de recibo para reimprimir. */
export function toReceiptSale(sale: any): ReceiptSale {
    // Notas internas que el sistema pone por defecto: no son una referencia real del pago.
    const realRef = (n?: string | null) => (n && !/^pago desde pos$/i.test(n.trim()) ? n : undefined);
    const change = Number(sale.changeDue) || 0;
    let pendingChange = change;
    const payments = (sale.isReturn
        ? (Array.isArray(sale.refundBreakdown) && sale.refundBreakdown.length
            ? sale.refundBreakdown.map((p: any) => ({ method: p.method, amount: Number(p.amount) || 0 }))
            : [{ method: sale.paymentMethod || 'Efectivo', amount: Math.abs(sale.totalAmount) }])
        : Array.isArray(sale.payments) && sale.payments.length
        ? sale.payments.map((p: any) => ({ method: p.paymentMethodUsed, amount: p.amountPaid, reference: realRef(p.notes) }))
        : [{ method: sale.paymentMethod || 'Pago', amount: sale.totalAmount }])
        // Igual que el recibo original: el efectivo muestra lo ENTREGADO (aplicado + cambio).
        .map((p: any) => {
            if (pendingChange > 0.001 && /efectivo|cash/i.test(p.method || '')) {
                const out = { ...p, amount: Math.round((p.amount + pendingChange) * 100) / 100 };
                pendingChange = 0;
                return out;
            }
            return p;
        });
    return {
        saleNumber: sale.saleNumber != null ? String(sale.saleNumber) : String(sale.id).slice(0, 8),
        date: sale.date,
        items: (sale.items || []).map((it: any) => ({ name: it.name || it.product?.name || 'Ítem', quantity: it.quantity, unitPrice: it.unitPrice, unit: it.unit || it.product?.saleUnit || undefined, description: it.description || it.product?.description || undefined })),
        subtotal: sale.subtotal ?? (sale.totalAmount - (sale.taxAmount || 0)),
        tax: sale.taxAmount ?? 0,
        taxState: sale.taxState ?? undefined,
        taxMunicipal: sale.taxMunicipal ?? undefined,
        taxReduced: sale.taxReduced ?? undefined,
        discount: sale.discountAmount ?? 0,
        total: sale.totalAmount,
        payments,
        changeDue: change,
        clientName: sale.client ? clientDocName(sale.client) : undefined,
        cashierName: sale.employee ? `${sale.employee.name} ${sale.employee.lastName || ''}`.trim() : undefined,
        ...(sale.isReturn ? {
            total: Math.abs(sale.totalAmount),
            docLabel: 'DEVOLUCIÓN',
            returnInfo: { originalNumber: sale.originalSaleNumber != null ? String(sale.originalSaleNumber) : undefined, originalDate: sale.originalSale?.date, reason: sale.receivableNotes || undefined },
        } : {}),
    };
}

type TabKey = 'facturas' | 'pagos' | 'devoluciones' | 'desembolsos';
const TABS: { key: TabKey; label: string }[] = [
    { key: 'facturas', label: 'Facturas' },
    { key: 'pagos', label: 'Pagos Recibidos' },
    { key: 'devoluciones', label: 'Devoluciones / Void' },
    { key: 'desembolsos', label: 'Desembolsos' },
];

interface ReprintModalProps {
    isOpen: boolean;
    onClose: () => void;
    employeeId: string;
    /** Se llama con el recibo a reimprimir (el POS lo pasa al ReceiptModal). */
    onSelectReceipt: (receipt: ReceiptSale) => void;
}

export const ReprintModal: React.FC<ReprintModalProps> = ({ isOpen, onClose, employeeId, onSelectReceipt }) => {
    const { t } = useTranslation();
    const { settings } = useGlobalSettings();
    const storeInfo = { businessName: (settings as any)?.receiptConfig?.businessName, address: (settings as any)?.receiptConfig?.address, phone: (settings as any)?.receiptConfig?.phone };
    const [tab, setTab] = useState<TabKey>('facturas');
    const [rows, setRows] = useState<any[]>([]);
    const [loading, setLoading] = useState(false);
    const [q, setQ] = useState('');
    const [lastTx, setLastTx] = useState<any | null>(null);

    // Carga la lista según la pestaña (facturas / devoluciones). Las otras son placeholders.
    // NO se filtra por employeeId: se muestran TODAS las transacciones de la tienda (el backend
    // ya las acota por storeOwnerId), para que se reconozcan las ventas pasadas de cualquier cajero.
    useEffect(() => {
        if (!isOpen) return;
        setQ('');
        let cancelled = false;
        if (tab === 'desembolsos') {
            setLoading(true);
            cajasService.recentPayouts(150)
                .then(data => { if (!cancelled) setRows(Array.isArray(data) ? data : []); })
                .catch(err => { if (!cancelled && err instanceof ApiError) toast.error(err.message); })
                .finally(() => { if (!cancelled) setLoading(false); });
            return () => { cancelled = true; };
        }
        if (tab === 'pagos') {
            setLoading(true);
            salesService.paymentReceipts(200)
                .then(data => { if (!cancelled) setRows(Array.isArray(data) ? data : []); })
                .catch(err => { if (!cancelled && err instanceof ApiError) toast.error(err.message); })
                .finally(() => { if (!cancelled) setLoading(false); });
            return () => { cancelled = true; };
        }
        if (tab !== 'facturas' && tab !== 'devoluciones') { setRows([]); return; }
        setLoading(true);
        salesService.getAll({ isReturn: tab === 'devoluciones' })
            .then(data => {
                if (cancelled) return;
                const list = Array.isArray(data) ? data.slice(0, 100) : [];
                setRows(list);
                if (tab === 'facturas' && list.length) setLastTx(list[0]); // la más reciente
            })
            .catch(err => { if (!cancelled && err instanceof ApiError) toast.error(err.message); })
            .finally(() => { if (!cancelled) setLoading(false); });
        return () => { cancelled = true; };
    }, [isOpen, employeeId, tab]);

    // Al abrir, arranca en Facturas.
    useEffect(() => { if (isOpen) { setTab('facturas'); setLastTx(null); } }, [isOpen]);

    const isPagos = tab === 'pagos';
    const isPayouts = tab === 'desembolsos';
    const filtered = useMemo(() => {
        const term = q.trim().toLowerCase();
        if (!term) return rows;
        if (isPayouts) return rows.filter(r =>
            payoutFolio(r.id).toLowerCase().includes(term) ||
            `${r.reason || ''} ${r.invoiceNumber || ''} ${r.createdBy || ''} ${r.cajaName || ''}`.toLowerCase().includes(term)
        );
        if (isPagos) return rows.filter(r =>
            String(r.receiptNumber ?? '').includes(term) ||
            String(r.clientName || '').toLowerCase().includes(term)
        );
        return rows.filter(s =>
            String(s.saleNumber ?? '').includes(term) ||
            (s.client && `${s.client.name} ${s.client.lastName || ''}`.toLowerCase().includes(term))
        );
    }, [rows, q, isPagos, isPayouts]);

    const reprint = (sale: any) => { if (sale) onSelectReceipt(toReceiptSale(sale)); };

    const listable = tab === 'facturas' || tab === 'devoluciones' || isPagos || isPayouts;
    const reprintPayout = (r: any) => {
        printPayoutVoucher({
            movementId: r.id, cajaName: r.cajaName || undefined, amount: r.amount, reason: r.reason,
            receiptCount: r.receiptCount ?? undefined, invoiceNumber: r.invoiceNumber, recordedBy: r.createdBy,
            authorizedBy: r.authorizedBy, date: r.createdAt, reprint: true,
        }, storeInfo).catch(() => toast.error('No se pudo imprimir el comprobante.'));
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} title={t('cmpx.reprint.title')} size="2xl">
            {/* Última transacción — re-impresión rápida */}
            <div className="flex items-center justify-between gap-3 border border-neutral-200 dark:border-neutral-700 rounded-md p-3 mb-3 bg-neutral-50 dark:bg-neutral-800/50">
                <div className="min-w-0">
                    <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">{t('cmpx.reprint.last_tx')}</p>
                    {lastTx
                        ? <p className="text-base font-bold text-neutral-800 dark:text-neutral-100 truncate">#{lastTx.saleNumber ?? '—'} · {money(lastTx.totalAmount)}</p>
                        : <p className="text-sm text-neutral-400">{t('cmpx.reprint.no_recent')}</p>}
                </div>
                <button
                    type="button"
                    onClick={() => reprint(lastTx)}
                    disabled={!lastTx}
                    className="flex-shrink-0 bg-yellow-400 hover:bg-yellow-500 disabled:opacity-40 text-neutral-800 font-bold py-2 px-4 rounded-md text-sm"
                >
                    🖨️ {t('cmpx.reprint.reprint_btn')}
                </button>
            </div>

            {/* Categorías (menú) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
                {TABS.map(tb => (
                    <button
                        key={tb.key}
                        type="button"
                        onClick={() => setTab(tb.key)}
                        className={`py-2 px-2 rounded-md border text-sm font-medium transition-colors ${tab === tb.key ? 'border-primary bg-primary/10 text-primary ring-1 ring-primary' : 'border-neutral-300 dark:border-neutral-600 hover:bg-neutral-50 dark:hover:bg-neutral-700'}`}
                    >
                        {t(`cmpx.reprint.tab_${tb.key}`)}
                    </button>
                ))}
            </div>

            {listable ? (
                <>
                    <input
                        type="text"
                        value={q}
                        onChange={e => setQ(e.target.value)}
                        placeholder={t('cmpx.reprint.search_ph')}
                        className={`${INPUT_SM_CLASSES} w-full mb-3`}
                        autoFocus
                    />
                    {loading ? (
                        <LoadingSkeleton variant="list" rows={5} />
                    ) : filtered.length === 0 ? (
                        <EmptyState title={t('cmpx.reprint.no_results')} description={isPayouts ? 'No hay desembolsos registrados.' : isPagos ? t('cmpx.reprint.no_payments') : tab === 'devoluciones' ? t('cmpx.reprint.no_returns') : t('cmpx.reprint.no_invoices')} />
                    ) : isPayouts ? (
                        <div className="max-h-[45vh] overflow-y-auto border rounded-md divide-y divide-neutral-100 dark:divide-neutral-700 dark:border-neutral-700">
                            {filtered.map(r => (
                                <button
                                    key={r.id}
                                    onClick={() => reprintPayout(r)}
                                    className="w-full flex items-center justify-between p-3 hover:bg-neutral-50 dark:hover:bg-neutral-700/40 text-left transition-colors"
                                >
                                    <div className="min-w-0">
                                        <p className="font-semibold text-neutral-800 dark:text-neutral-100">
                                            Folio {payoutFolio(r.id)}
                                            <span className="ml-2 text-xs font-normal text-neutral-400">{new Date(r.createdAt).toLocaleString()}</span>
                                        </p>
                                        <p className="text-xs text-neutral-500 truncate">
                                            {r.reason}{r.cajaName ? ` · ${r.cajaName}` : ''} · {r.createdBy}{r.authorizedBy ? ` (autorizó ${r.authorizedBy})` : ''}
                                        </p>
                                    </div>
                                    <div className="text-right flex-shrink-0 ml-3">
                                        <p className="font-bold text-red-600 dark:text-red-400">-{money(r.amount)}</p>
                                        <span className="text-xs text-primary">🖨️ {t('cmpx.reprint.reprint_btn')}</span>
                                    </div>
                                </button>
                            ))}
                        </div>
                    ) : isPagos ? (
                        <div className="max-h-[45vh] overflow-y-auto border rounded-md divide-y divide-neutral-100 dark:divide-neutral-700 dark:border-neutral-700">
                            {filtered.map(r => (
                                <button
                                    key={r.id}
                                    onClick={() => printPaymentReceipt(r, storeInfo)}
                                    className="w-full flex items-center justify-between p-3 hover:bg-neutral-50 dark:hover:bg-neutral-700/40 text-left transition-colors"
                                >
                                    <div className="min-w-0">
                                        <p className="font-semibold text-neutral-800 dark:text-neutral-100">
                                            {t('cmpx.reprint.receipt_no', { n: r.receiptNumber })}
                                            <span className="ml-2 text-xs font-normal text-neutral-400">{new Date(r.date).toLocaleString()}</span>
                                        </p>
                                        <p className="text-xs text-neutral-500 truncate">
                                            {r.clientName || t('cmpx.reprint.walkin')} · {r.method}{(r.allocations?.length ? ` · ${r.allocations.length} fact.` : '')}
                                        </p>
                                    </div>
                                    <div className="text-right flex-shrink-0 ml-3">
                                        <p className="font-bold text-green-600 dark:text-green-400">{money(r.totalPaid)}</p>
                                        <span className="text-xs text-primary">🖨️ {t('cmpx.reprint.reprint_btn')}</span>
                                    </div>
                                </button>
                            ))}
                        </div>
                    ) : (
                        <div className="max-h-[45vh] overflow-y-auto border rounded-md divide-y divide-neutral-100 dark:divide-neutral-700 dark:border-neutral-700">
                            {filtered.map(s => (
                                <button
                                    key={s.id}
                                    onClick={() => reprint(s)}
                                    className="w-full flex items-center justify-between p-3 hover:bg-neutral-50 dark:hover:bg-neutral-700/40 text-left transition-colors"
                                >
                                    <div className="min-w-0">
                                        <p className="font-semibold text-neutral-800 dark:text-neutral-100">
                                            #{s.saleNumber ?? '—'}
                                            <span className="ml-2 text-xs font-normal text-neutral-400">{new Date(s.date).toLocaleString()}</span>
                                        </p>
                                        <p className="text-xs text-neutral-500 truncate">
                                            {s.client ? `${s.client.name} ${s.client.lastName || ''}`.trim() : t('cmpx.reprint.walkin')} · {s.paymentMethod}
                                        </p>
                                    </div>
                                    <div className="text-right flex-shrink-0 ml-3">
                                        <p className="font-bold text-neutral-800 dark:text-neutral-100">{money(s.totalAmount)}</p>
                                        <span className="text-xs text-primary">🖨️ Reimprimir</span>
                                    </div>
                                </button>
                            ))}
                        </div>
                    )}
                </>
            ) : (
                <EmptyState
                    title={t('cmpx.reprint.tab_desembolsos')}
                    description={t('cmpx.reprint.coming_soon')}
                />
            )}
        </Modal>
    );
};
