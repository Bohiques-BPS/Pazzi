import React, { useEffect, useMemo, useState } from 'react';
import { PinInput } from './PinInput';
import { useNavigate } from 'react-router-dom';
import { Modal } from '../Modal';
import { Client } from '../../types';
import { clientsService, type ClientSummary, type PaymentReceipt } from '../../services/clients';
import { salesService } from '../../services/sales';
import { authService } from '../../services/auth';
import { ApiError } from '../../services/api';
import { toast } from '../../hooks/useToast';
import { LoadingSkeleton } from './LoadingSkeleton';
import { EmptyState } from './EmptyState';
import { useTranslation, useGlobalSettings } from '../../contexts/GlobalSettingsContext';
import { usePermissions } from '../../hooks/usePermissions';
import { ClientCreditPaymentModal } from './ClientCreditPaymentModal';
import { printPaymentReceipt } from '../../utils/printPaymentReceipt';
import { printSaleReceipt } from '../../utils/printSaleReceipt';
import { leadsService } from '../../services/leads';
import { useModules } from '../../hooks/useModules';
import { AppModule, Lead, Pipeline } from '../../types';
import { clientDocName } from '../../utils/clientName';
import { ClientStatementModal } from './ClientStatementModal';
import { deliveriesService, deliveryAddress, type Delivery } from '../../services/deliveries';
import { DeliveryDetailModal, DeliveryStatusChip, DeliveryBadge, fmtDeliveryDay } from '../pos/DeliveryDetailModal';
import { formatNumber } from '../../utils/numberFormat';

interface ClientAccountModalProps {
    isOpen: boolean;
    onClose: () => void;
    client: Client | null;
    /** Desde la caja: solo Ventas, Cuentas por cobrar y Recibos de pago (la caja no gestiona
     *  proyectos de gestión; sus "proyectos" son solo para cobro). Oculta Proyectos/Cotizaciones/etc. */
    fromPos?: boolean;
    /** Caja abierta en el POS (los abonos cobrados aquí cuentan en su cuadre). */
    cajaId?: string | null;
}

const money = (n: number) => `$${formatNumber((Number(n) || 0))}`;
const shortId = (id: string) => `#${String(id).slice(-6).toUpperCase()}`;
const dateStr = (d?: string | null) => d ? new Date(d).toLocaleDateString() : '—';

const SummaryCard: React.FC<{ label: string; value: string; tone?: 'default' | 'positive' | 'negative' }> = ({ label, value, tone = 'default' }) => (
    <div className="p-2.5 rounded-md border border-neutral-200 dark:border-neutral-600 bg-neutral-50 dark:bg-neutral-700/50 min-w-[130px]">
        <div className="text-[10px] uppercase tracking-wide text-neutral-500 dark:text-neutral-400">{label}</div>
        <div className={`text-base font-bold ${tone === 'positive' ? 'text-green-600 dark:text-green-400' : tone === 'negative' ? 'text-red-600 dark:text-red-400' : 'text-neutral-800 dark:text-neutral-100'}`}>{value}</div>
    </div>
);

// ── Tabla reutilizable: buscador + orden por columna + filtros + paginado ──
interface Col<T> {
    key: string;
    label: string;
    align?: 'left' | 'right' | 'center';
    render: (r: T) => React.ReactNode;
    text: (r: T) => string;                 // para búsqueda y orden (fallback)
    sort?: (r: T) => string | number;       // valor de orden (si difiere del texto)
    sortable?: boolean;
}
interface SelectFilter<T> { key: string; label: string; get: (r: T) => string; }

function SmartTable<T>({ rows, columns, selectFilters = [], initialSortKey, initialSortDir = 'desc', emptyText }: {
    rows: T[];
    columns: Col<T>[];
    selectFilters?: SelectFilter<T>[];
    initialSortKey?: string;
    initialSortDir?: 'asc' | 'desc';
    emptyText: string;
}) {
    const [q, setQ] = useState('');
    const [sortKey, setSortKey] = useState(initialSortKey || columns[0]?.key);
    const [sortDir, setSortDir] = useState<'asc' | 'desc'>(initialSortDir);
    const [filters, setFilters] = useState<Record<string, string>>({});
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(15);

    useEffect(() => { setPage(1); }, [q, filters, pageSize, rows]);

    const filterOptions = useMemo(() => {
        const m: Record<string, string[]> = {};
        for (const f of selectFilters) m[f.key] = Array.from(new Set(rows.map(r => f.get(r)).filter(Boolean))).sort();
        return m;
    }, [rows, selectFilters]);

    const filtered = useMemo(() => {
        const needle = q.trim().toLowerCase();
        return rows.filter(r => {
            if (needle && !columns.some(c => c.text(r).toLowerCase().includes(needle))) return false;
            for (const f of selectFilters) { const v = filters[f.key]; if (v && f.get(r) !== v) return false; }
            return true;
        });
    }, [rows, q, filters, columns, selectFilters]);

    const sorted = useMemo(() => {
        const col = columns.find(c => c.key === sortKey);
        if (!col) return filtered;
        const val = (r: T) => (col.sort ? col.sort(r) : col.text(r));
        const arr = [...filtered].sort((a, b) => {
            const va = val(a), vb = val(b);
            if (typeof va === 'number' && typeof vb === 'number') return va - vb;
            return String(va).localeCompare(String(vb), undefined, { numeric: true });
        });
        if (sortDir === 'desc') arr.reverse();
        return arr;
    }, [filtered, columns, sortKey, sortDir]);

    const total = sorted.length;
    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, pageCount);
    const pageRows = sorted.slice((safePage - 1) * pageSize, safePage * pageSize);

    const toggleSort = (key: string) => {
        if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
        else { setSortKey(key); setSortDir('asc'); }
    };

    return (
        <div className="flex flex-col h-full">
            {/* Toolbar: buscador + filtros */}
            <div className="flex flex-wrap items-center gap-2 mb-2">
                <input
                    value={q}
                    onChange={e => setQ(e.target.value)}
                    placeholder="Buscar en esta tabla…"
                    className="px-3 py-1.5 rounded-md border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-700 text-sm w-64 max-w-full"
                />
                {selectFilters.map(f => (
                    <select
                        key={f.key}
                        value={filters[f.key] || ''}
                        onChange={e => setFilters(prev => ({ ...prev, [f.key]: e.target.value }))}
                        className="px-2 py-1.5 rounded-md border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-700 text-sm"
                    >
                        <option value="">{f.label}: todos</option>
                        {(filterOptions[f.key] || []).map(o => <option key={o} value={o}>{o}</option>)}
                    </select>
                ))}
                <span className="ml-auto text-xs text-neutral-500">{total} registro(s)</span>
                <select value={pageSize} onChange={e => setPageSize(Number(e.target.value))} className="px-2 py-1.5 rounded-md border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-700 text-sm">
                    {[10, 15, 25, 50, 100].map(n => <option key={n} value={n}>{n}/pág</option>)}
                </select>
            </div>

            {/* Tabla */}
            <div className="flex-1 overflow-auto border border-neutral-200 dark:border-neutral-700 rounded-md">
                <table className="min-w-full text-sm">
                    <thead className="bg-neutral-100 dark:bg-neutral-900 sticky top-0">
                        <tr>
                            {columns.map(c => (
                                <th
                                    key={c.key}
                                    onClick={() => c.sortable !== false && toggleSort(c.key)}
                                    className={`p-2 font-semibold text-neutral-600 dark:text-neutral-300 whitespace-nowrap ${c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : 'text-left'} ${c.sortable !== false ? 'cursor-pointer select-none hover:text-primary' : ''}`}
                                >
                                    {c.label}{sortKey === c.key ? (sortDir === 'asc' ? ' ▲' : ' ▼') : ''}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">
                        {pageRows.length === 0 ? (
                            <tr><td colSpan={columns.length} className="p-6 text-center text-neutral-500">{emptyText}</td></tr>
                        ) : pageRows.map((r, i) => (
                            <tr key={i} className="hover:bg-neutral-50 dark:hover:bg-neutral-700/40">
                                {columns.map(c => (
                                    <td key={c.key} className={`p-2 ${c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : 'text-left'}`}>{c.render(r)}</td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            {/* Paginado */}
            <div className="flex items-center justify-between mt-2 text-sm">
                <span className="text-neutral-500">Página {safePage} de {pageCount}</span>
                <div className="flex gap-1">
                    <button onClick={() => setPage(1)} disabled={safePage <= 1} className="px-2 py-1 rounded border border-neutral-300 dark:border-neutral-600 disabled:opacity-40">«</button>
                    <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={safePage <= 1} className="px-2 py-1 rounded border border-neutral-300 dark:border-neutral-600 disabled:opacity-40">‹</button>
                    <button onClick={() => setPage(p => Math.min(pageCount, p + 1))} disabled={safePage >= pageCount} className="px-2 py-1 rounded border border-neutral-300 dark:border-neutral-600 disabled:opacity-40">›</button>
                    <button onClick={() => setPage(pageCount)} disabled={safePage >= pageCount} className="px-2 py-1 rounded border border-neutral-300 dark:border-neutral-600 disabled:opacity-40">»</button>
                </div>
            </div>
        </div>
    );
}

type TabKey = 'ar' | 'sales' | 'estimates' | 'layaways' | 'projects' | 'products' | 'receipts' | 'leads' | 'deliveries';

export const ClientAccountModal: React.FC<ClientAccountModalProps> = ({ isOpen, onClose, client, fromPos, cajaId }) => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { settings } = useGlobalSettings();
    const { can } = usePermissions();
    const canAssignCredit = can('clients.assignCredit');
    const canRecordPayment = can('accounts.recordPayment');
    const storeInfo = { businessName: (settings as any)?.receiptConfig?.businessName, address: (settings as any)?.receiptConfig?.address, phone: (settings as any)?.receiptConfig?.phone };

    // Acción con permiso o, si no lo tiene, con PIN de supervisor.
    const [pin, setPin] = useState('');
    const [pinBusy, setPinBusy] = useState(false);
    const [pinAction, setPinAction] = useState<{ run: () => void | Promise<void>; label: string } | null>(null);
    const runGated = (perm: string, run: () => void | Promise<void>, label = 'esta acción') => {
        if (can(perm)) { void run(); return; }
        setPin(''); setPinAction({ run, label });
    };
    const confirmPin = async () => {
        if (!pinAction) return;
        if (!pin.trim()) { toast.error('Ingresa el PIN del supervisor.'); return; }
        setPinBusy(true);
        try {
            await authService.verifySupervisorPin(pin.trim());
            const act = pinAction; setPinAction(null); setPin('');
            await act.run();
        } catch (e) { toast.error(e instanceof ApiError ? e.message : 'PIN incorrecto.'); }
        finally { setPinBusy(false); }
    };

    // Acciones reutilizables (cada una gated por su permiso / PIN).
    const actPrintSale = (saleId: string) => runGated('pos.viewHistory', async () => {
        try { const sale = await salesService.getById(saleId); printSaleReceipt(sale, storeInfo); }
        catch (e) { toast.error(e instanceof ApiError ? e.message : 'No se pudo cargar la venta.'); }
    }, 'imprimir el recibo/factura');
    const actAbonar = () => runGated('accounts.recordPayment', () => setPayOpen(true), 'registrar abono');
    const actOpenProject = (projectId: string) => runGated('projects.view', () => { onClose(); navigate(`/pm/projects/${projectId}`); }, 'abrir el proyecto');
    const actPrintReceipt = (r: PaymentReceipt) => runGated('pos.viewHistory', () => printPaymentReceipt(r, storeInfo), 'imprimir el recibo');
    const [data, setData] = useState<ClientSummary | null>(null);
    const [loading, setLoading] = useState(false);
    const [tab, setTab] = useState<TabKey>('ar');
    // Filtro por proyecto (desde la pestaña Proyectos → "Ver"): acota Ventas y Cuentas por cobrar.
    const [projectFilter, setProjectFilter] = useState<{ id: string; name: string } | null>(null);
    // Abono (Pagos y Créditos) + recibos.
    const [payOpen, setPayOpen] = useState(false);
    const [statementOpen, setStatementOpen] = useState(false);
    const [receipts, setReceipts] = useState<PaymentReceipt[]>([]);
    const [reloadKey, setReloadKey] = useState(0);
    // Asignar crédito (requiere PIN de supervisor).
    const [creditLimit, setCreditLimit] = useState<number>(0);
    const [creditOpen, setCreditOpen] = useState(false);
    const [creditValue, setCreditValue] = useState('');
    const [creditPin, setCreditPin] = useState('');
    const [savingCredit, setSavingCredit] = useState(false);
    // Leads / oportunidades del cliente (CRM). No aplica desde la caja.
    const { isModuleEnabled } = useModules();
    const showLeads = !fromPos && isModuleEnabled(AppModule.LEADS) && can('leads.view');
    const [clientLeads, setClientLeads] = useState<Lead[]>([]);
    // Entregas del cliente (Control de Entregas). También se ven desde la caja.
    const [clientDeliveries, setClientDeliveries] = useState<Delivery[]>([]);
    const [deliveryOpen, setDeliveryOpen] = useState<string | null>(null);
    const [deliveriesKey, setDeliveriesKey] = useState(0);
    useEffect(() => {
        if (!isOpen || !client) { setClientDeliveries([]); return; }
        let cancelled = false;
        deliveriesService.list({ clientId: client.id, bucket: 'all' }).then(r => { if (!cancelled) setClientDeliveries(r.rows || []); }).catch(() => {});
        return () => { cancelled = true; };
    }, [isOpen, client, deliveriesKey]);
    const [leadPipelines, setLeadPipelines] = useState<Pipeline[]>([]);

    useEffect(() => {
        if (!isOpen || !client || !showLeads) { setClientLeads([]); return; }
        let cancelled = false;
        leadsService.list({ clientId: client.id, limit: 200 }).then(r => { if (!cancelled) setClientLeads(Array.isArray(r) ? r : []); }).catch(() => {});
        leadsService.getConfig().then(c => { if (!cancelled) setLeadPipelines(c.pipelines || []); }).catch(() => {});
        return () => { cancelled = true; };
    }, [isOpen, client, showLeads]);
    const leadStageName = (id: string) => leadPipelines.flatMap(p => p.stages).find(st => st.id === id)?.name || '—';
    const leadStatusLabel = (st: Lead['status']) => t(`leads.common.status.${st}`);
    const openLead = (id: string) => { onClose(); navigate(`/leads?lead=${id}`); };
    const newLeadForClient = () => { if (!client) return; onClose(); navigate(`/leads?new=1&clientId=${client.id}`); };

    useEffect(() => {
        if (!isOpen || !client) return;
        let cancelled = false;
        setLoading(true);
        setData(null);
        setProjectFilter(null);
        // period amplio (~10 años) para ver historial completo, no solo 90 días.
        clientsService.getSummary(client.id, { period: 3650 })
            .then(res => { if (!cancelled) { setData(res); setTab(prev => prev && prev !== 'ar' ? prev : (res.accountsReceivable.length ? 'ar' : 'sales')); setCreditLimit(Number((res.client as any)?.creditLimit ?? (client as any)?.creditLimit ?? 0)); } })
            .catch(err => { if (!cancelled && err instanceof ApiError) toast.error(err.message); })
            .finally(() => { if (!cancelled) setLoading(false); });
        clientsService.getPaymentReceipts(client.id).then(r => { if (!cancelled) setReceipts(Array.isArray(r) ? r : []); }).catch(() => {});
        return () => { cancelled = true; };
    }, [isOpen, client, reloadKey]);

    const openCreditModal = () => { setCreditValue(creditLimit ? String(creditLimit) : ''); setCreditPin(''); setCreditOpen(true); };
    const saveCredit = async () => {
        if (!client) return;
        const val = creditValue === '' ? 0 : Number(creditValue);
        if (!Number.isFinite(val) || val < 0) { toast.error('Monto inválido.'); return; }
        if (!creditPin.trim()) { toast.error('Ingresa el PIN de supervisor.'); return; }
        setSavingCredit(true);
        try {
            const r = await clientsService.setCreditLimit(client.id, val, creditPin.trim());
            setCreditLimit(Number(r.creditLimit) || 0);
            toast.success('Crédito asignado.');
            setCreditOpen(false);
        } catch (err) {
            toast.error(err instanceof ApiError ? err.message : 'No se pudo asignar el crédito.');
        } finally {
            setSavingCredit(false);
        }
    };

    if (!isOpen || !client) return null;

    // Entrega de cada venta (para la columna "Entrega" de Ventas); se prefiere la vigente sobre una cancelada.
    const deliveryBySale = new Map<string, Delivery>();
    for (const d of clientDeliveries) {
        if (!d.saleId) continue;
        const prev = deliveryBySale.get(d.saleId);
        if (!prev || prev.status === 'cancelled') deliveryBySale.set(d.saleId, d);
    }

    const s = data?.summary;
    const itemsText = (items: { quantity: number; product?: { name: string } }[]) =>
        (items || []).map(it => `${it.product?.name || 'Producto'} ×${it.quantity}`).join(', ');

    const TABS: { key: TabKey; label: string; count: number }[] = data ? [
        { key: 'ar', label: 'Cuentas por cobrar', count: data.accountsReceivable.length },
        { key: 'sales', label: 'Ventas', count: data.recentSales.length },
        { key: 'estimates', label: 'Cotizaciones', count: data.recentEstimates.length },
        { key: 'layaways', label: 'Apartados', count: data.recentLayaways.length },
        { key: 'projects', label: 'Proyectos', count: data.projects.length },
        { key: 'products', label: 'Top productos', count: data.topProducts.length },
        { key: 'receipts', label: 'Recibos de pago', count: receipts.length },
        { key: 'deliveries', label: 'Entregas', count: clientDeliveries.length },
        ...(showLeads ? [{ key: 'leads' as TabKey, label: t('leads.common.client_tab'), count: clientLeads.length }] : []),
    ] : [];

    return (
      <>
        <Modal isOpen={isOpen} onClose={onClose} title={`Estado de cuenta — ${client.name} ${client.lastName || ''}${client.companyName ? ` (${client.companyName})` : ''}`} size="screen">
            {loading && <LoadingSkeleton variant="form" rows={8} />}

            {!loading && data && s && (
                <div className="flex flex-col h-full gap-3">
                    {/* KPIs */}
                    <div className="flex flex-wrap gap-2">
                        <SummaryCard label="Total facturado" value={money(s.totalRevenue)} />
                        <SummaryCard label="Total pagado" value={money(s.totalPaid)} tone="positive" />
                        <SummaryCard label="Balance pendiente" value={money(s.totalBalance)} tone={s.totalBalance > 0 ? 'negative' : 'positive'} />
                        <SummaryCard label="Ventas" value={String(s.totalSalesCount)} />
                        <SummaryCard label="Cotizaciones" value={String(s.totalEstimates)} />
                        <SummaryCard label="Apartados" value={String(s.totalLayaways)} />
                        <SummaryCard label="Proyectos" value={String(s.totalProjects)} />
                        <SummaryCard label="C×C pendientes" value={`${s.accountsReceivableCount} (${money(s.accountsReceivableTotal)})`} tone={s.accountsReceivableCount > 0 ? 'negative' : 'default'} />
                        <div className="p-2.5 rounded-md border border-neutral-200 dark:border-neutral-600 bg-neutral-50 dark:bg-neutral-700/50 min-w-[150px]">
                            <div className="text-[10px] uppercase tracking-wide text-neutral-500 dark:text-neutral-400">Límite de crédito</div>
                            <div className="flex items-center gap-2">
                                <span className="text-base font-bold text-neutral-800 dark:text-neutral-100">{money(creditLimit)}</span>
                                {canAssignCredit && (
                                    <button type="button" onClick={openCreditModal} className="text-xs font-semibold px-2 py-0.5 rounded bg-primary/10 text-primary hover:bg-primary/20">Asignar</button>
                                )}
                            </div>
                        </div>
                        <button type="button" onClick={() => setStatementOpen(true)} className="self-stretch px-4 rounded-md border border-primary text-primary hover:bg-primary/10 text-sm font-semibold">
                            Estado de cuenta (PDF)
                        </button>
                        {canRecordPayment && s.accountsReceivableCount > 0 && (
                            <button type="button" onClick={() => setPayOpen(true)} className="self-stretch px-4 rounded-md bg-primary hover:bg-primary/90 text-white text-sm font-semibold flex items-center gap-1">
                                💵 Registrar abono
                            </button>
                        )}
                    </div>

                    {/* Tabs */}
                    <div className="flex flex-wrap gap-1 border-b border-neutral-200 dark:border-neutral-700">
                        {TABS.map(tb => (
                            <button
                                key={tb.key}
                                onClick={() => setTab(tb.key)}
                                className={`px-3 py-2 text-sm font-medium border-b-2 -mb-px ${tab === tb.key ? 'border-primary text-primary' : 'border-transparent text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-200'}`}
                            >
                                {tb.label} <span className="opacity-60">({tb.count})</span>
                            </button>
                        ))}
                    </div>

                    {/* Filtro activo por proyecto (acota Ventas y Cuentas por cobrar). */}
                    {projectFilter && (tab === 'ar' || tab === 'sales') && (
                        <div className="mb-2 flex items-center gap-2 text-sm">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary/10 text-primary font-medium">
                                📁 {projectFilter.name}
                                <button type="button" onClick={() => setProjectFilter(null)} className="hover:text-primary/70" title="Quitar filtro">✕</button>
                            </span>
                            <span className="text-neutral-400 text-xs">Mostrando solo de este proyecto</span>
                        </div>
                    )}

                    {/* Contenido del tab */}
                    <div className="flex-1 min-h-0">
                        {tab === 'ar' && (
                            <SmartTable
                                rows={projectFilter ? data.accountsReceivable.filter(r => r.projectId === projectFilter.id) : data.accountsReceivable}
                                emptyText="Sin saldos pendientes."
                                initialSortKey="balance" initialSortDir="desc"
                                selectFilters={[{ key: 'st', label: 'Estado', get: r => r.paymentStatus || '' }]}
                                columns={[
                                    { key: 'folio', label: 'Folio', text: r => (r as any).kind === 'invoice' && (r as any).number != null ? `#${(r as any).number}` : shortId(r.saleId), render: r => <span className="font-mono text-xs">{(r as any).kind === 'invoice' && (r as any).number != null ? `#${(r as any).number}` : shortId(r.saleId)}</span> },
                                    { key: 'date', label: 'Fecha', text: r => dateStr(r.saleDate), sort: r => new Date(r.saleDate).getTime(), render: r => dateStr(r.saleDate) },
                                    { key: 'due', label: 'Vence', text: r => dateStr(r.dueDate), sort: r => r.dueDate ? new Date(r.dueDate).getTime() : 0, render: r => dateStr(r.dueDate) },
                                    { key: 'total', label: 'Total', align: 'right', text: r => String(r.totalAmount), sort: r => r.totalAmount, render: r => money(r.totalAmount) },
                                    { key: 'paid', label: 'Pagado', align: 'right', text: r => String(r.paid), sort: r => r.paid, render: r => money(r.paid) },
                                    { key: 'balance', label: 'Balance', align: 'right', text: r => String(r.balance), sort: r => r.balance, render: r => <span className="font-bold text-red-600 dark:text-red-400">{money(r.balance)}</span> },
                                    { key: 'days', label: 'Atraso', align: 'center', text: r => String(r.daysOverdue), sort: r => r.daysOverdue, render: r => r.daysOverdue > 0 ? `${r.daysOverdue} d` : '—' },
                                    { key: 'st', label: 'Estado', text: r => r.paymentStatus || '', render: r => <span className="text-xs">{r.paymentStatus}</span> },
                                    { key: 'acc', label: 'Acciones', sortable: false, align: 'center', text: () => '', render: r => (
                                        <div className="flex gap-1 justify-center whitespace-nowrap">
                                            {(r as any).kind !== 'invoice' && <button type="button" onClick={() => actAbonar()} className="text-xs font-semibold px-2 py-1 rounded bg-primary/10 text-primary hover:bg-primary/20">Abonar</button>}
                                            {(r as any).kind === 'invoice'
                                                ? <button type="button" onClick={() => { onClose(); navigate(`/pos/invoices?invoice=${r.saleId}`); }} title="Ver factura" className="text-xs px-2 py-1 rounded bg-neutral-100 dark:bg-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-600">🧾</button>
                                                : <button type="button" onClick={() => actPrintSale(r.saleId)} title="Recibo / Factura" className="text-xs px-2 py-1 rounded bg-neutral-100 dark:bg-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-600">🖨️</button>}
                                        </div>
                                    ) },
                                ]}
                            />
                        )}
                        {tab === 'sales' && (
                            <SmartTable
                                rows={projectFilter ? data.recentSales.filter(r => r.projectId === projectFilter.id) : data.recentSales}
                                emptyText="Sin ventas."
                                initialSortKey="date" initialSortDir="desc"
                                selectFilters={[
                                    { key: 'st', label: 'Estado', get: r => r.paymentStatus || '' },
                                    { key: 'tipo', label: 'Tipo', get: r => r.isReturn ? 'Devolución' : 'Venta' },
                                ]}
                                columns={[
                                    { key: 'folio', label: 'Folio', text: r => shortId(r.id), render: r => <span className="font-mono text-xs">{shortId(r.id)}</span> },
                                    { key: 'date', label: 'Fecha', text: r => dateStr(r.date), sort: r => new Date(r.date).getTime(), render: r => dateStr(r.date) },
                                    { key: 'method', label: 'Método', text: r => r.paymentMethod || '', render: r => r.paymentMethod },
                                    { key: 'st', label: 'Estado', text: r => r.paymentStatus || '', render: r => <span className="text-xs">{r.paymentStatus}</span> },
                                    { key: 'items', label: 'Productos', text: r => itemsText(r.items), render: r => <span className="text-xs text-neutral-500 line-clamp-1 max-w-[320px] inline-block align-bottom" title={itemsText(r.items)}>{itemsText(r.items) || '—'}</span> },
                                    { key: 'total', label: 'Total', align: 'right', text: r => String(r.totalAmount), sort: r => r.totalAmount, render: r => <span className={`font-bold ${r.isReturn ? 'text-orange-600' : 'text-primary'}`}>{r.isReturn ? '−' : ''}{money(r.totalAmount)}</span> },
                                    { key: 'dlv', label: 'Entrega', text: r => deliveryBySale.get(r.id)?.status || '', render: r => { const d = deliveryBySale.get(r.id); return d ? <DeliveryBadge d={d} onClick={() => setDeliveryOpen(d.id)} /> : <span className="text-neutral-400 text-xs">—</span>; } },
                                    { key: 'acc', label: 'Acciones', sortable: false, align: 'center', text: () => '', render: r => (
                                        <button type="button" onClick={() => actPrintSale(r.id)} title="Recibo / Factura" className="text-xs font-semibold px-2 py-1 rounded bg-neutral-100 dark:bg-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-600 whitespace-nowrap">🖨️ Recibo/Factura</button>
                                    ) },
                                ]}
                            />
                        )}
                        {tab === 'estimates' && (
                            <SmartTable
                                rows={data.recentEstimates}
                                emptyText="Sin cotizaciones."
                                initialSortKey="date" initialSortDir="desc"
                                selectFilters={[{ key: 'st', label: 'Estado', get: r => r.status || '' }]}
                                columns={[
                                    { key: 'folio', label: 'Folio', text: r => shortId(r.id), render: r => <span className="font-mono text-xs">{shortId(r.id)}</span> },
                                    { key: 'date', label: 'Fecha', text: r => dateStr(r.date), sort: r => new Date(r.date).getTime(), render: r => dateStr(r.date) },
                                    { key: 'st', label: 'Estado', text: r => r.status || '', render: r => <span className="text-xs">{r.status}</span> },
                                    { key: 'items', label: 'Productos', text: r => itemsText(r.items), render: r => <span className="text-xs text-neutral-500 line-clamp-1 max-w-[320px] inline-block align-bottom" title={itemsText(r.items)}>{itemsText(r.items) || '—'}</span> },
                                    { key: 'total', label: 'Total', align: 'right', text: r => String(r.totalAmount), sort: r => r.totalAmount, render: r => money(r.totalAmount) },
                                ]}
                            />
                        )}
                        {tab === 'layaways' && (
                            <SmartTable
                                rows={data.recentLayaways.map(l => ({ ...l, paid: (l.payments || []).reduce((a, p) => a + p.amountPaid, 0) }))}
                                emptyText="Sin apartados."
                                initialSortKey="date" initialSortDir="desc"
                                selectFilters={[{ key: 'st', label: 'Estado', get: r => r.status || '' }]}
                                columns={[
                                    { key: 'folio', label: 'Folio', text: r => shortId(r.id), render: r => <span className="font-mono text-xs">{shortId(r.id)}</span> },
                                    { key: 'date', label: 'Fecha', text: r => dateStr(r.date), sort: r => new Date(r.date).getTime(), render: r => dateStr(r.date) },
                                    { key: 'st', label: 'Estado', text: r => r.status || '', render: r => <span className="text-xs">{r.status}</span> },
                                    { key: 'paid', label: 'Abonado', align: 'right', text: r => String((r as any).paid), sort: r => (r as any).paid, render: r => money((r as any).paid) },
                                    { key: 'total', label: 'Total', align: 'right', text: r => String(r.totalAmount), sort: r => r.totalAmount, render: r => money(r.totalAmount) },
                                    { key: 'bal', label: 'Balance', align: 'right', text: r => String(r.totalAmount - (r as any).paid), sort: r => r.totalAmount - (r as any).paid, render: r => money(r.totalAmount - (r as any).paid) },
                                ]}
                            />
                        )}
                        {tab === 'projects' && (
                            <SmartTable
                                rows={data.projects}
                                emptyText="Sin proyectos."
                                initialSortKey="createdAt" initialSortDir="desc"
                                selectFilters={[{ key: 'st', label: 'Estado', get: r => r.status || '' }]}
                                columns={[
                                    { key: 'name', label: 'Proyecto', text: r => r.name, render: r => r.name },
                                    { key: 'st', label: 'Estado', text: r => r.status || '', render: r => <span className="text-xs px-2 py-0.5 rounded-full bg-neutral-200 dark:bg-neutral-700">{r.status}</span> },
                                    { key: 'createdAt', label: 'Creado', text: r => dateStr(r.createdAt), sort: r => new Date(r.createdAt).getTime(), render: r => dateStr(r.createdAt) },
                                    { key: 'acc', label: 'Acciones', sortable: false, align: 'center', text: () => '', render: r => (
                                        // Desde la caja: ver facturas/CxC de ese proyecto (no navega a Gestión).
                                        fromPos
                                            ? <button type="button" onClick={() => { setProjectFilter({ id: r.id, name: r.name }); setTab('ar'); }} className="text-xs font-semibold px-2 py-1 rounded bg-primary/10 text-primary hover:bg-primary/20 whitespace-nowrap">Ver cobros</button>
                                            : <button type="button" onClick={() => actOpenProject(r.id)} className="text-xs font-semibold px-2 py-1 rounded bg-primary/10 text-primary hover:bg-primary/20 whitespace-nowrap">Abrir</button>
                                    ) },
                                ]}
                            />
                        )}
                        {tab === 'leads' && showLeads && (
                            <div className="flex flex-col gap-2 h-full">
                                {can('leads.create') && (
                                    <div className="flex justify-end">
                                        <button type="button" onClick={newLeadForClient} className="text-sm font-semibold px-3 py-1.5 rounded-md bg-primary text-white hover:bg-primary/90">+ {t('leads.common.client_new_lead')}</button>
                                    </div>
                                )}
                                <SmartTable
                                    rows={clientLeads}
                                    emptyText={t('leads.common.client_no_leads')}
                                    initialSortKey="createdAt" initialSortDir="desc"
                                    selectFilters={[{ key: 'st', label: t('leads.common.status_label'), get: r => leadStatusLabel(r.status) }]}
                                    columns={[
                                        { key: 'name', label: t('leads.common.lead'), text: r => `${r.name} ${r.lastName || ''}`, render: r => <span translate="no">{r.name} {r.lastName || ''}</span> },
                                        { key: 'stage', label: t('leads.common.stage'), text: r => leadStageName(r.stageId), render: r => <span translate="no">{leadStageName(r.stageId)}</span> },
                                        { key: 'st', label: t('leads.common.status_label'), text: r => leadStatusLabel(r.status), render: r => (
                                            <span className={`text-xs px-2 py-0.5 rounded-full ${r.status === 'won' ? 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300' : r.status === 'lost' ? 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300' : 'bg-neutral-200 dark:bg-neutral-700'}`}>{leadStatusLabel(r.status)}</span>
                                        ) },
                                        { key: 'value', label: t('leads.common.value'), align: 'right', text: r => String(r.value ?? ''), sort: r => r.value ?? 0, render: r => r.value != null ? money(r.value) : '—' },
                                        { key: 'createdAt', label: t('leads.common.created'), text: r => dateStr(r.createdAt), sort: r => new Date(r.createdAt).getTime(), render: r => dateStr(r.createdAt) },
                                        { key: 'acc', label: '', sortable: false, align: 'center', text: () => '', render: r => (
                                            <button type="button" onClick={() => openLead(r.id)} className="text-xs font-semibold px-2 py-1 rounded bg-primary/10 text-primary hover:bg-primary/20 whitespace-nowrap">{t('leads.common.open')}</button>
                                        ) },
                                    ]}
                                />
                            </div>
                        )}
                        {tab === 'products' && (
                            <SmartTable
                                rows={data.topProducts}
                                emptyText="Sin productos."
                                initialSortKey="qty" initialSortDir="desc"
                                columns={[
                                    { key: 'name', label: 'Producto', text: r => r.name, render: r => r.name },
                                    { key: 'price', label: 'Precio', align: 'right', text: r => String(r.unitPrice), sort: r => r.unitPrice, render: r => money(r.unitPrice) },
                                    { key: 'qty', label: 'Cantidad', align: 'right', text: r => String(r.totalQuantity), sort: r => r.totalQuantity, render: r => <span className="font-bold text-primary">{r.totalQuantity}u</span> },
                                ]}
                            />
                        )}
                        {tab === 'receipts' && (
                            <SmartTable
                                rows={receipts}
                                emptyText="Sin recibos de pago."
                                initialSortKey="num" initialSortDir="desc"
                                selectFilters={[{ key: 'm', label: 'Método', get: r => r.method || '' }]}
                                columns={[
                                    { key: 'num', label: 'Recibo #', text: r => String(r.receiptNumber), sort: r => r.receiptNumber, render: r => <span className="font-mono">{r.receiptNumber}</span> },
                                    { key: 'date', label: 'Fecha', text: r => new Date(r.date).toLocaleString(), sort: r => new Date(r.date).getTime(), render: r => new Date(r.date).toLocaleString() },
                                    { key: 'm', label: 'Método', text: r => r.method || '', render: r => r.method },
                                    { key: 'facturas', label: 'Facturas', text: r => (r.allocations || []).map(a => a.saleNumber != null ? `#${a.saleNumber}` : '').join(' '), render: r => <span className="text-xs text-neutral-500">{(r.allocations || []).map(a => a.saleNumber != null ? `#${a.saleNumber}` : a.saleId.slice(-6)).join(', ')}</span> },
                                    { key: 'total', label: 'Total pagado', align: 'right', text: r => String(r.totalPaid), sort: r => r.totalPaid, render: r => <span className="font-bold text-green-600 dark:text-green-400">{money(r.totalPaid)}</span> },
                                    { key: 'bal', label: 'Balance después', align: 'right', text: r => String(r.balanceAfter), sort: r => r.balanceAfter, render: r => money(r.balanceAfter) },
                                    { key: 'print', label: 'Acciones', sortable: false, align: 'center', text: () => '', render: r => <button type="button" onClick={() => actPrintReceipt(r)} className="text-xs font-semibold px-2 py-1 rounded bg-primary/10 text-primary hover:bg-primary/20">🖨️ Imprimir</button> },
                                ]}
                            />
                        )}
                        {tab === 'deliveries' && (
                            <SmartTable
                                rows={clientDeliveries}
                                emptyText="Sin entregas."
                                initialSortKey="date" initialSortDir="desc"
                                selectFilters={[{ key: 'st', label: 'Estado', get: r => r.overdue ? 'Atrasada' : ({ pending: 'Pendiente', in_route: 'En ruta', partial: 'Entrega parcial', delivered: 'Entregada', cancelled: 'Cancelada' } as Record<string, string>)[r.status] }]}
                                columns={[
                                    { key: 'date', label: 'Fecha', text: r => fmtDeliveryDay(r.scheduledDate), sort: r => r.scheduledDate || '', render: r => <span className={r.overdue ? 'text-red-600 dark:text-red-400 font-semibold' : ''}>{fmtDeliveryDay(r.scheduledDate)}{r.timeWindow ? ` · ${r.timeWindow}` : ''}</span> },
                                    { key: 'fac', label: 'Factura', text: r => r.saleNumber ? `#${r.saleNumber}` : '', sort: r => r.saleNumber || 0, render: r => <span className="font-mono text-xs">{r.saleNumber ? `#${r.saleNumber}` : '—'}</span> },
                                    { key: 'addr', label: 'Dirección', text: r => deliveryAddress(r), render: r => <span className="text-xs">{deliveryAddress(r) || '—'}</span> },
                                    { key: 'pend', label: 'Pendiente', text: r => r.items.filter(i => i.pending > 0).map(i => i.name).join(' '), render: r => <span className="text-xs text-neutral-500">{r.items.filter(i => i.pending > 1e-9).map(i => `${i.name} ×${Math.round(i.pending * 100) / 100}`).join(', ') || '—'}</span> },
                                    { key: 'st', label: 'Estado', text: r => r.status, render: r => <DeliveryStatusChip d={r} /> },
                                    { key: 'acc', label: 'Acciones', sortable: false, align: 'center', text: () => '', render: r => <button type="button" onClick={() => setDeliveryOpen(r.id)} className="text-xs font-semibold px-2 py-1 rounded bg-primary/10 text-primary hover:bg-primary/20">Ver</button> },
                                ]}
                            />
                        )}
                    </div>
                </div>
            )}

            {!loading && !data && (
                <EmptyState title={t('cmpx.account.no_data_title')} description={t('cmpx.account.no_data_desc')} />
            )}
        </Modal>

        {/* Asignar crédito (requiere PIN de supervisor) */}
        <Modal isOpen={creditOpen} onClose={() => setCreditOpen(false)} title={`Asignar crédito — ${client.name} ${client.lastName || ''}`} size="sm">
            <div className="space-y-3">
                <div>
                    <label className="block text-sm text-neutral-600 dark:text-neutral-300 mb-1">Límite de crédito</label>
                    <input type="number" min="0" step="0.01" inputMode="decimal" value={creditValue} onChange={e => setCreditValue(e.target.value)} placeholder="0.00" autoFocus className="w-full px-3 py-2 rounded-md border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-700 text-sm" />
                    <p className="text-[11px] text-neutral-400 mt-1">Deja 0 para quitar el crédito.</p>
                </div>
                <div>
                    <label className="block text-sm text-neutral-600 dark:text-neutral-300 mb-1">PIN de supervisor (gerente)</label>
                    <PinInput value={creditPin} onChange={e => setCreditPin(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') saveCredit(); }} placeholder="••••" className="w-full px-3 py-2 rounded-md border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-700 text-sm tracking-widest" />
                </div>
                <div className="flex justify-end gap-2 pt-1">
                    <button type="button" onClick={() => setCreditOpen(false)} className="px-4 py-2 rounded-md bg-neutral-200 dark:bg-neutral-700 text-neutral-800 dark:text-neutral-100 text-sm font-semibold">Cancelar</button>
                    <button type="button" onClick={saveCredit} disabled={savingCredit || !creditPin.trim()} className="px-4 py-2 rounded-md bg-primary hover:bg-primary/90 text-white text-sm font-semibold disabled:opacity-50">{savingCredit ? 'Guardando…' : 'Asignar crédito'}</button>
                </div>
            </div>
        </Modal>

        <ClientStatementModal isOpen={statementOpen} onClose={() => setStatementOpen(false)} clientId={client.id} clientName={clientDocName(client)} />
        {/* Registrar abono (Pagos y Créditos) desde el estado de cuenta */}
        <ClientCreditPaymentModal
            isOpen={payOpen}
            onClose={() => setPayOpen(false)}
            clientId={client.id}
            clientName={clientDocName(client)}
            cajaId={cajaId}
            onPaid={(info) => {
                setPayOpen(false);
                if (info.receipt) {
                    printPaymentReceipt(info.receipt, { businessName: (settings as any)?.receiptConfig?.businessName, address: (settings as any)?.receiptConfig?.address, phone: (settings as any)?.receiptConfig?.phone });
                }
                setReloadKey(k => k + 1); // refresca resumen + recibos
            }}
        />

        {/* Autorización con PIN de supervisor cuando el usuario no tiene el permiso de la acción */}
        <Modal isOpen={!!pinAction} onClose={() => setPinAction(null)} title="Autorización requerida" size="sm">
            <div className="space-y-3">
                <p className="text-sm text-neutral-600 dark:text-neutral-300">No tienes permiso para <b>{pinAction?.label}</b>. Ingresa el <b>PIN del supervisor</b> para autorizarlo.</p>
                <PinInput value={pin} onChange={e => setPin(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') confirmPin(); }} placeholder="PIN del supervisor" autoFocus className="w-full px-3 py-2 rounded-md border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-700 text-sm tracking-widest" />
                <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setPinAction(null)} className="px-4 py-2 rounded-md bg-neutral-200 dark:bg-neutral-700 text-neutral-800 dark:text-neutral-100 text-sm font-semibold">Cancelar</button>
                    <button type="button" onClick={confirmPin} disabled={pinBusy || !pin.trim()} className="px-4 py-2 rounded-md bg-primary hover:bg-primary/90 text-white text-sm font-semibold disabled:opacity-50">{pinBusy ? 'Verificando…' : 'Autorizar'}</button>
                </div>
            </div>
        </Modal>

        {/* Detalle de una entrega del cliente */}
        <DeliveryDetailModal deliveryId={deliveryOpen} onClose={() => { setDeliveryOpen(null); setDeliveriesKey(k => k + 1); }} />
      </>
    );
};
