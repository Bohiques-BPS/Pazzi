import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { usePagination, PaginationFooter } from '../../components/ui/tableTools';
import { useData } from '../../contexts/DataContext';
import { useTranslation, useGlobalSettings } from '../../contexts/GlobalSettingsContext';
import { recurringService, type RecurringPayment, type RecurringCharge, type CreateRecurringInput, type RecurringMode, type LinkMethod, type RecurringItem } from '../../services/recurring';
import { ApiError } from '../../services/api';
import { toast } from '../../hooks/useToast';
import { BUTTON_PRIMARY_SM_CLASSES, BUTTON_SECONDARY_SM_CLASSES, BUTTON_CLOSE_SM_CLASSES, INPUT_SM_CLASSES } from '../../constants';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { ConfirmationModal, Modal } from '../../components/Modal';
import { ClientAutocomplete } from '../../components/ui/ClientAutocomplete';
import { ClientNameLink } from '../../components/ui/EntityNameLink';
import { MoneyInput } from '../../components/ui/MoneyInput';
import { useAuth } from '../../contexts/AuthContext';
import { RecurringEmailTemplateModal } from '../../components/pos/RecurringEmailTemplateModal';
import { ProjectSelectForClient } from '../../components/pos/ProjectSelectForClient';
import { buildInvoiceTaxContext, productTaxRate as prodRate } from '../../utils/invoiceTax';
import { formatNumber } from '../../utils/numberFormat';

const money = (n: number) => `$${formatNumber((Number(n) || 0))}`;
// Los *_LABEL guardan CLAVES i18n; se resuelven con t() al renderizar.
const INTERVAL_LABEL: Record<string, string> = { daily: 'posx.recurring.interval.daily', weekly: 'posx.recurring.interval.weekly', biweekly: 'posx.recurring.interval.biweekly', monthly: 'posx.recurring.interval.monthly', quarterly: 'posx.recurring.interval.quarterly', annual: 'posx.recurring.interval.annual' };
const STATUS_LABEL: Record<string, string> = { active: 'posx.recurring.status.active', paused: 'posx.recurring.status.paused', cancelled: 'posx.recurring.status.cancelled', completed: 'posx.recurring.status.completed', pending_card: 'posx.recurring.status.pending_card' };
const STATUS_COLOR: Record<string, string> = { active: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300', paused: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300', cancelled: 'bg-neutral-200 text-neutral-500 dark:bg-neutral-700 dark:text-neutral-300', completed: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300', pending_card: 'bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300' };

// Estado de pago de un período (para el modo factura + link, y compat con el modo cobro).
const PAY_LABEL: Record<string, string> = {
    approved: 'posx.recurring.pay.approved', declined: 'posx.recurring.pay.declined', error: 'posx.recurring.pay.error',
    paid: 'posx.recurring.pay.paid', partial: 'posx.recurring.pay.partial', pending: 'posx.recurring.pay.pending', overdue: 'posx.recurring.pay.overdue', cancelled: 'posx.recurring.pay.cancelled',
};
const PAY_COLOR: Record<string, string> = {
    approved: 'text-green-600', paid: 'text-green-600',
    partial: 'text-amber-600', pending: 'text-neutral-500',
    overdue: 'text-red-600', declined: 'text-red-600', error: 'text-red-600', cancelled: 'text-neutral-400',
};
const PAY_BADGE: Record<string, string> = {
    approved: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300', paid: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
    partial: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300', pending: 'bg-neutral-100 text-neutral-600 dark:bg-neutral-700 dark:text-neutral-300',
    overdue: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300', declined: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300', error: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300', cancelled: 'bg-neutral-100 text-neutral-500 dark:bg-neutral-700 dark:text-neutral-400',
};

const LABEL = 'block text-sm font-medium text-neutral-700 dark:text-neutral-200 mb-1';
const SECTION = 'text-xs font-semibold uppercase tracking-wide text-neutral-400 dark:text-neutral-500 mb-2';
const FREQS: { val: 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'annual'; key: string }[] = [
    { val: 'daily', key: 'posx.recurring.interval.daily' },
    { val: 'weekly', key: 'posx.recurring.interval.weekly' },
    { val: 'biweekly', key: 'posx.recurring.interval.biweekly' },
    { val: 'monthly', key: 'posx.recurring.interval.monthly' },
    { val: 'quarterly', key: 'posx.recurring.interval.quarterly' },
    { val: 'annual', key: 'posx.recurring.interval.annual' },
];

const payState = (c: RecurringCharge) => c.payState || c.status;

// Último pago REALIZADO: el cargo más reciente que quedó pagado.
const lastPaidDate = (rp: RecurringPayment): string | null => {
    const paid = rp.charges
        .filter(c => c.payState === 'paid' || /aprobad|approved|paid|pagad/i.test(c.status || '') || !!c.invoicePaidAt)
        .map(c => c.invoicePaidAt || c.date)
        .filter(Boolean) as string[];
    if (paid.length === 0) return null;
    return paid.sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0];
};

// Línea editable del plan (tipo factura).
type DraftItem = { name: string; quantity: string; unitPrice: string; taxRate?: number };
const emptyItem = (): DraftItem => ({ name: '', quantity: '1', unitPrice: '' });
const normRate = (r?: number) => r == null ? 0 : (r > 1 ? r / 100 : r); // acepta fracción (0.115) o % (11.5)

// Tarjeta seleccionable (estilo radio): muestra un check cuando está marcada y resalta el borde.
const SelectableCard: React.FC<{ selected: boolean; disabled?: boolean; onClick: () => void; title: string; desc?: string }> = ({ selected, disabled, onClick, title, desc }) => (
    <button
        type="button"
        disabled={disabled}
        onClick={onClick}
        aria-pressed={selected}
        className={`relative text-left p-3 rounded-lg border-2 transition-colors ${selected ? 'border-primary bg-primary/10 ring-1 ring-primary/30' : 'border-neutral-200 dark:border-neutral-700 hover:border-primary/50'} ${disabled ? 'opacity-60 cursor-not-allowed' : ''}`}
    >
        <div className="flex items-start gap-2">
            <span className={`mt-0.5 flex-shrink-0 w-4 h-4 rounded-full border-2 flex items-center justify-center ${selected ? 'border-primary bg-primary text-white' : 'border-neutral-300 dark:border-neutral-600'}`}>
                {selected && <svg className="w-2.5 h-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>}
            </span>
            <div className="min-w-0">
                <div className={`font-medium text-sm ${selected ? 'text-primary' : 'text-neutral-700 dark:text-neutral-200'}`}>{title}</div>
                {desc && <div className="text-xs text-neutral-500 mt-0.5">{desc}</div>}
            </div>
        </div>
    </button>
);

export const RecurringPaymentsPage: React.FC = () => {
    const { t } = useTranslation();
    const { currentUser: currentUserForTpl } = useAuth();
    const { clients, products } = useData();
    const { settings } = useGlobalSettings();
    const [items, setItems] = useState<RecurringPayment[]>([]);
    const [loading, setLoading] = useState(false);
    const [showForm, setShowForm] = useState(false);
    const [expanded, setExpanded] = useState<string | null>(null);
    const [toCancel, setToCancel] = useState<string | null>(null);
    const [toDelete, setToDelete] = useState<string | null>(null);
    // Enviar el enlace de enrolamiento por correo (además de copiarlo).
    const [sendEnrollFor, setSendEnrollFor] = useState<RecurringPayment | null>(null);
    const [sendEnrollEmail, setSendEnrollEmail] = useState('');
    const [sendingEnroll, setSendingEnroll] = useState(false);
    // Paso de confirmación: "¿Seguro que quieres enviar el correo a …?"
    const [confirmSendEnroll, setConfirmSendEnroll] = useState(false);
    const submitSendEnroll = async () => {
        if (!sendEnrollFor) return;
        setSendingEnroll(true);
        try {
            const r = await recurringService.sendEnroll(sendEnrollFor.id, sendEnrollEmail.trim() || undefined);
            toast.success(`Enlace enviado a ${r.to}`);
            setSendEnrollFor(null);
            setConfirmSendEnroll(false);
        } catch (err: any) {
            toast.error(err?.message || 'No se pudo enviar el correo.');
        } finally { setSendingEnroll(false); }
    };
    const [showDeleted, setShowDeleted] = useState(false);
    // Filtros
    const [search, setSearch] = useState('');
    const [statusF, setStatusF] = useState<'all' | 'active' | 'paused' | 'cancelled'>('all');
    const [modeF, setModeF] = useState<'all' | 'invoice_link' | 'auto'>('all');
    const [payF, setPayF] = useState<'all' | 'paid' | 'unpaid'>('all');
    const [showFilters, setShowFilters] = useState(false);

    // Form. mode = '' hasta que el usuario elija un modo (no se muestran los campos antes).
    const [mode, setMode] = useState<'' | RecurringMode>('');
    const [clientId, setClientId] = useState('');
    // Proyecto vinculado (opcional): las facturas del plan aparecen en la Facturación del proyecto.
    const [projectId, setProjectId] = useState('');
    const [editProjectName, setEditProjectName] = useState<string | null>(null);
    // A dónde volver tras crear el plan (p. ej. la pestaña Facturación del proyecto que lo abrió).
    const [returnTo, setReturnTo] = useState<string | null>(null);
    const navigate = useNavigate();
    const [lines, setLines] = useState<DraftItem[]>([emptyItem()]);
    const [openLine, setOpenLine] = useState<number | null>(null);
    const [interval, setInterval] = useState<CreateRecurringInput['interval']>('monthly');
    const [intervalCount, setIntervalCount] = useState('1');
    const [monthlyDay, setMonthlyDay] = useState('');
    const [retryEnabled, setRetryEnabled] = useState(true);
    const [maxRetries, setMaxRetries] = useState('3');
    const [startDate, setStartDate] = useState('');
    const [execType, setExecType] = useState<'until' | 'occurrences' | 'indefinite'>('indefinite');
    const [endDate, setEndDate] = useState('');
    const [maxOccurrences, setMaxOccurrences] = useState('');
    const [description, setDescription] = useState('');
    // auto_charge
    const [card, setCard] = useState('');
    const [expiry, setExpiry] = useState('');
    const [cvv, setCvv] = useState('');
    const [zip, setZip] = useState('');
    const [enrollByClient, setEnrollByClient] = useState(false); // el cliente ingresa su tarjeta por correo
    // invoice_link
    const [email, setEmail] = useState('');
    const [sendEmail, setSendEmail] = useState(true);
    const [methods, setMethods] = useState<LinkMethod[]>(['agilpay', 'ath']);
    const [graceDays, setGraceDays] = useState('3');
    const [saving, setSaving] = useState(false);
    const [editId, setEditId] = useState<string | null>(null);

    const load = useCallback(async () => {
        setLoading(true);
        try { setItems(await recurringService.list(showDeleted)); }
        catch (err) { if (err instanceof ApiError) toast.error(err.message); }
        finally { setLoading(false); }
    }, [showDeleted]);
    useEffect(() => { load(); }, [load]);

    // Apertura directa del formulario de creación desde "+ Nuevo" del navbar (?new=1).
    const [recSearchParams, setRecSearchParams] = useSearchParams();
    // Prellenado opcional (desde un Proyecto): clientId, projectId, description, mode, returnTo.
    useEffect(() => {
        if (recSearchParams.get('new') !== '1') return;
        resetForm(); setShowForm(true);
        const pre = {
            clientId: recSearchParams.get('clientId'), projectId: recSearchParams.get('projectId'),
            description: recSearchParams.get('description'), mode: recSearchParams.get('mode'), returnTo: recSearchParams.get('returnTo'),
        };
        if (pre.mode === 'invoice_link' || pre.mode === 'auto_charge') setMode(pre.mode);
        if (pre.clientId) {
            setClientId(pre.clientId);
            const c = clients.find(x => x.id === pre.clientId);
            if (c?.email) setEmail(c.email);
        }
        if (pre.projectId) setProjectId(pre.projectId);
        if (pre.description) setDescription(pre.description);
        // Solo rutas internas (evita redirecciones abiertas).
        if (pre.returnTo && pre.returnTo.startsWith('/') && !pre.returnTo.startsWith('//')) setReturnTo(pre.returnTo);
        ['new', 'clientId', 'projectId', 'description', 'mode', 'returnTo'].forEach(k => recSearchParams.delete(k));
        setRecSearchParams(recSearchParams, { replace: true });
    }, [recSearchParams]); // eslint-disable-line

    const confirmRestore = async (id: string) => {
        try { await recurringService.restore(id); toast.success(t('posx.recurring.toast.restored')); load(); }
        catch (err) { toast.error(err instanceof ApiError ? err.message : t('posx.recurring.toast.error')); }
    };

    const resetForm = () => {
        setEditId(null); setMode('');
        setClientId(''); setProjectId(''); setEditProjectName(null); setReturnTo(null); setLines([emptyItem()]); setInterval('monthly'); setDescription('');
        setIntervalCount('1'); setMonthlyDay(''); setRetryEnabled(true); setMaxRetries('3'); setStartDate(''); setExecType('indefinite'); setEndDate(''); setMaxOccurrences('');
        setCard(''); setExpiry(''); setCvv(''); setZip(''); setEnrollByClient(false);
        setEmail(''); setSendEmail(true); setMethods(['agilpay', 'ath']); setGraceDays('3');
    };

    // Cargar un plan existente en el formulario para EDITARLO.
    const toISODate = (d?: string | null) => d ? new Date(d).toISOString().slice(0, 10) : '';
    const openEdit = (rp: RecurringPayment) => {
        setEditId(rp.id);
        setMode(rp.mode);
        setClientId(rp.clientId);
        setProjectId(rp.projectId || '');
        setEditProjectName(rp.projectName || null);
        const its = Array.isArray(rp.items) ? rp.items : null;
        setLines(its && its.length
            ? its.map(it => ({ name: it.name, quantity: String(it.quantity), unitPrice: String(it.unitPrice), taxRate: it.taxRate ?? undefined }))
            : [{ name: rp.description || 'Pago recurrente', quantity: '1', unitPrice: String(rp.amount), taxRate: 0 }]);
        setInterval(rp.interval);
        setIntervalCount(String(rp.intervalCount || 1));
        setMonthlyDay(rp.monthlyDay != null ? String(rp.monthlyDay) : '');
        setRetryEnabled(rp.retryEnabled !== false);
        setMaxRetries(String(rp.maxRetries || 3));
        setStartDate(toISODate(rp.startDate));
        if (rp.maxOccurrences != null) { setExecType('occurrences'); setMaxOccurrences(String(rp.maxOccurrences)); setEndDate(''); }
        else if (rp.endDate) { setExecType('until'); setEndDate(toISODate(rp.endDate)); setMaxOccurrences(''); }
        else { setExecType('indefinite'); setEndDate(''); setMaxOccurrences(''); }
        setDescription(rp.description || '');
        setEmail(rp.clientEmail || '');
        setSendEmail(rp.sendEmail !== false);
        setMethods((rp.linkMethods ? rp.linkMethods.split(',') : ['agilpay', 'ath']).filter(Boolean) as LinkMethod[]);
        setGraceDays(String(rp.graceDays ?? 3));
        setShowForm(true);
        setTimeout(() => window.scrollTo({ top: 0, behavior: 'smooth' }), 50);
    };

    const onCard = (v: string) => { const d = v.replace(/\D/g, '').slice(0, 19); setCard(d.match(/.{1,4}/g)?.join(' ') || d); };
    const onExpiry = (v: string) => { let d = v.replace(/\D/g, '').slice(0, 4); if (d.length >= 2) d = d.slice(0, 2) + '/' + d.slice(2); setExpiry(d); };

    // Al elegir cliente, precargar su correo (siempre que el cliente tenga uno).
    const onSelectClient = (id: string) => {
        // Los proyectos son del cliente: al cambiarlo se quita el proyecto elegido.
        if (id !== clientId) setProjectId('');
        setClientId(id);
        const c = clients.find(c => c.id === id);
        if (c?.email) setEmail(c.email);
    };

    // ── Líneas tipo factura ──
    const setLine = (i: number, patch: Partial<DraftItem>) => setLines(ls => ls.map((l, idx) => idx === i ? { ...l, ...patch } : l));
    const addLine = () => setLines(ls => [...ls, emptyItem()]);
    const removeLine = (i: number) => setLines(ls => ls.length > 1 ? ls.filter((_, idx) => idx !== i) : [emptyItem()]);

    // Tasa de IVU efectiva de una línea (lógica compartida con Facturas en utils/invoiceTax).
    const selClient: any = clients.find(c => c.id === clientId);
    const { lineTaxRate } = useMemo(() => buildInvoiceTaxContext(settings, selClient, products), [settings, selClient, products]);
    const subtotal = lines.reduce((s, l) => s + (Number(l.quantity) || 0) * (Number(l.unitPrice) || 0), 0);
    const taxTotal = lines.reduce((s, l) => s + (Number(l.quantity) || 0) * (Number(l.unitPrice) || 0) * normRate(lineTaxRate(l)), 0);
    const grandTotal = subtotal + taxTotal;

    const toggleMethod = (m: LinkMethod) => setMethods(prev => prev.includes(m) ? prev.filter(x => x !== m) : [...prev, m]);

    const create = async () => {
        if (!mode) return; // sin modo no hay formulario visible
        if (!clientId) return toast.error(t('posx.recurring.toast.selectClient'));

        // Construir las líneas (tipo factura). La tasa se envía como FRACCIÓN por línea
        // (ya resuelta igual que en Facturas) para que el total del BE coincida con el mostrado.
        const items: RecurringItem[] = [];
        for (const l of lines) {
            if (!l.name.trim() && !(Number(l.unitPrice) > 0)) continue; // ignora líneas vacías
            if (!l.name.trim()) return toast.error(t('posx.recurring.toast.lineDesc') || 'Cada línea necesita una descripción.');
            const q = Number(l.quantity), p = Number(l.unitPrice);
            if (!(q > 0)) return toast.error(t('posx.recurring.toast.lineQty') || 'Cantidad inválida en una línea.');
            if (!(p >= 0)) return toast.error(t('posx.recurring.toast.linePrice') || 'Precio inválido en una línea.');
            items.push({ name: l.name.trim(), quantity: q, unitPrice: p, taxRate: normRate(lineTaxRate(l)) });
        }
        if (items.length === 0) return toast.error(t('posx.recurring.toast.noItems') || 'Agrega al menos un producto o servicio.');
        if (!(grandTotal > 0)) return toast.error(t('posx.recurring.toast.invalidAmount'));

        const base: CreateRecurringInput = {
            clientId, mode, items, interval, description: description || undefined,
            projectId: projectId || null,
            intervalCount: Math.max(1, Number(intervalCount) || 1),
            monthlyDay: (['monthly', 'quarterly', 'annual'].includes(interval) && Number(monthlyDay) >= 1 && Number(monthlyDay) <= 31) ? Number(monthlyDay) : null,
            retryEnabled,
            maxRetries: Math.max(1, Number(maxRetries) || 3),
            startDate: startDate || null,
            endDate: execType === 'until' ? (endDate || null) : null,
            maxOccurrences: execType === 'occurrences' ? (Number(maxOccurrences) > 0 ? Number(maxOccurrences) : null) : null,
        };

        if (mode === 'invoice_link') {
            if (methods.length === 0) return toast.error(t('posx.recurring.toast.selectMethod'));
            const client = clients.find(c => c.id === clientId);
            const finalEmail = (email || client?.email || '').trim();
            // Solo se exige correo si se va a enviar la factura por correo.
            if (sendEmail && !finalEmail) return toast.error(t('posx.recurring.toast.noEmail'));
            base.email = finalEmail || undefined;
            base.sendEmail = sendEmail;
            base.linkMethods = methods;
            base.graceDays = Math.max(0, Number(graceDays) || 0);
        } else if (!editId) {
            if (enrollByClient) {
                // El cliente ingresa su tarjeta por un link enviado por correo.
                const client = clients.find(c => c.id === clientId);
                const finalEmail = (email || client?.email || '').trim();
                if (!finalEmail) return toast.error(t('posx.recurring.toast.noEmail'));
                base.enrollByClient = true;
                base.email = finalEmail;
                base.sendEmail = sendEmail;
            } else {
                // Datos de tarjeta solo al CREAR un cobro automático (al editar no se re-tokeniza).
                const [mm, yy] = expiry.split('/');
                if (!mm || !yy) return toast.error(t('posx.recurring.toast.invalidExpiry'));
                base.card = card.replace(/\s/g, '');
                base.expMonth = mm; base.expYear = yy;
                base.cvv = cvv.replace(/\D/g, '');
                base.zipCode = zip || undefined;
            }
        }

        setSaving(true);
        try {
            if (editId) {
                // Editar: no cambia modo ni re-tokeniza; actualiza configuración y montos.
                const upd = await recurringService.update(editId, {
                    items, interval, description: description || null,
                    projectId: projectId || null,
                    intervalCount: base.intervalCount, monthlyDay: base.monthlyDay,
                    retryEnabled, maxRetries: base.maxRetries,
                    startDate: base.startDate, endDate: base.endDate, maxOccurrences: base.maxOccurrences,
                    ...(mode === 'invoice_link' ? { email: (base.email ?? null), sendEmail, linkMethods: methods, graceDays: base.graceDays } : {}),
                });
                toast.success(t('posx.recurring.toast.updated') || 'Pago recurrente actualizado.');
                if (upd?.warning) toast.warning(upd.warning);
            } else {
                const res: any = await recurringService.create(base);
                if (res?.warning) toast.warning(res.warning);
                if (mode === 'auto_charge' && enrollByClient) {
                    const link = res?.enrollLink;
                    toast.success(res?.emailSent
                        ? (t('posx.recurring.toast.enrollSent') || 'Enlace de enrolamiento enviado al cliente por correo.')
                        : (t('posx.recurring.toast.enrollCreated') || 'Plan creado. Comparte el enlace de enrolamiento con el cliente.'));
                    if (link) navigator.clipboard?.writeText(link).then(() => toast.success(t('posx.recurring.toast.linkCopied')), () => {});
                } else {
                    toast.success(mode === 'invoice_link' ? t('posx.recurring.toast.createdInvoice') : t('posx.recurring.toast.createdCharge'));
                }
            }
            const back = !editId ? returnTo : null;
            setShowForm(false); resetForm(); load();
            // Creado desde un proyecto → volver a su pestaña Facturación.
            if (back) navigate(back);
        } catch (err) {
            toast.error(err instanceof ApiError ? err.message : t('posx.recurring.toast.createFailed'));
        } finally { setSaving(false); }
    };

    // Desvincular tarjeta (borra el token de cobro y pausa el plan) y solicitudes de cancelación.
    const [toUnlink, setToUnlink] = useState<RecurringPayment | null>(null);
    const confirmUnlink = async () => {
        if (!toUnlink) return;
        try { await recurringService.unlinkCard(toUnlink.id); toast.success('Tarjeta desvinculada. El plan quedó en pausa.'); load(); }
        catch (err) { toast.error(err instanceof ApiError ? err.message : t('posx.recurring.toast.error')); }
        finally { setToUnlink(null); }
    };
    const decideRequest = async (id: string, decision: 'resolved' | 'dismissed') => {
        try { await recurringService.decideCancelRequest(id, decision); load(); }
        catch (err) { toast.error(err instanceof ApiError ? err.message : t('posx.recurring.toast.error')); }
    };
    const [onlyRequests, setOnlyRequests] = useState(false);

    const doAction = async (id: string, action: 'pause' | 'resume' | 'cancel') => {
        try { await recurringService.setStatus(id, action); load(); }
        catch (err) { toast.error(err instanceof ApiError ? err.message : t('posx.recurring.toast.error')); }
    };

    // Cancelación con confirmación en modal (antes era un confirm() nativo).
    const confirmCancel = async () => {
        if (!toCancel) return;
        await doAction(toCancel, 'cancel');
        setToCancel(null);
    };

    // Eliminación permanente del plan recurrente (con sus cargos).
    const confirmDelete = async () => {
        if (!toDelete) return;
        try {
            await recurringService.remove(toDelete);
            toast.success(t('posx.recurring.toast.deleted'));
            setToDelete(null);
            load();
        } catch (err) { toast.error(err instanceof ApiError ? err.message : t('posx.recurring.toast.error')); }
    };

    // "Cobrar ahora" mueve dinero real: siempre pide confirmación, un solo cobro a la vez, y si el
    // servidor detecta un cobro reciente (409 RECENT_CHARGE) pide una segunda confirmación explícita.
    const [chargeConfirm, setChargeConfirm] = useState<null | { rp: RecurringPayment; force: boolean; warning?: string }>(null);
    const [charging, setCharging] = useState(false);
    const chargeNow = (rp: RecurringPayment) => { if (!charging) setChargeConfirm({ rp, force: false }); };
    const runCharge = async () => {
        if (!chargeConfirm || charging) return;
        const { rp, force } = chargeConfirm;
        setCharging(true);
        const loadingId = toast.loading(t('posx.recurring.confirmCharge.processing'));
        try {
            const r = await recurringService.chargeNow(rp.id, force);
            setChargeConfirm(null);
            if (rp.mode === 'invoice_link') toast.success(r.message || t('posx.recurring.toast.invoiceSent'));
            else if (r.status === 'approved') toast.success(t('posx.recurring.toast.chargeApproved', { ref: r.reference || '—' }));
            else toast.warning(t('posx.recurring.toast.chargeResult', { status: r.status, message: r.message }));
            load();
        } catch (err) {
            if (err instanceof ApiError && err.code === 'RECENT_CHARGE') {
                setChargeConfirm({ rp, force: true, warning: err.message });
            } else {
                setChargeConfirm(null);
                toast.error(err instanceof ApiError ? err.message : t('posx.recurring.toast.error'));
            }
        } finally { toast.dismiss(loadingId); setCharging(false); }
    };

    const copyLink = (token: string, enroll = false) => {
        const url = `${window.location.origin}/${enroll ? 'enroll' : 'pay'}/${token}`;
        navigator.clipboard?.writeText(url).then(() => toast.success(t('posx.recurring.toast.linkCopied')), () => toast.error(t('posx.recurring.toast.copyFailed')));
    };

    // Filtrado + paginación (estilo Facturas).
    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        return items.filter(rp => {
            if (onlyRequests && rp.cancelRequestStatus !== 'pending') return false;
            if (statusF !== 'all' && rp.status !== statusF) return false;
            if (modeF === 'invoice_link' && rp.mode !== 'invoice_link') return false;
            if (modeF === 'auto' && rp.mode === 'invoice_link') return false;
            if (payF !== 'all') {
                const paid = rp.currentState === 'paid';
                if (payF === 'paid' && !paid) return false;
                if (payF === 'unpaid' && paid) return false;
            }
            if (q) {
                const hay = `${rp.clientName || ''} ${rp.description || ''} ${rp.clientEmail || ''}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });
    }, [items, search, statusF, modeF, payF, onlyRequests]);
    const pendingRequests = useMemo(() => items.filter(rp => rp.cancelRequestStatus === 'pending').length, [items]);
    const pg = usePagination(filtered, 25);
    const hasActiveFilters = statusF !== 'all' || modeF !== 'all' || payF !== 'all';
    // Plantilla del correo de autorización (enrolamiento): la edita el gerente.
    const [showTemplate, setShowTemplate] = useState(false);
    const isManagerUser = currentUserForTpl?.role === 'MANAGER';

    return (
        <div>
            <div className="flex justify-between items-center mb-2">
                <h1 className="text-2xl font-semibold text-neutral-700 dark:text-neutral-200">{t('posx.recurring.title')}</h1>
                <div className="flex items-center gap-2">
                    {isManagerUser && <button onClick={() => setShowTemplate(true)} className={BUTTON_SECONDARY_SM_CLASSES}>{t('posx.recurring.tpl.button')}</button>}
                    <button onClick={() => setShowDeleted(s => !s)} className={`${BUTTON_SECONDARY_SM_CLASSES} ${showDeleted ? 'ring-1 ring-primary text-primary' : ''}`}>{showDeleted ? t('common.show_active') : t('common.show_deleted')}</button>
                    {!showDeleted && <button onClick={() => setShowForm(s => !s)} className={showForm ? BUTTON_CLOSE_SM_CLASSES : BUTTON_PRIMARY_SM_CLASSES}>{showForm ? t('posx.recurring.close') : t('posx.recurring.new')}</button>}
                </div>
            </div>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-4">{t('posx.recurring.subtitle.a')} <b>{t('posx.recurring.subtitle.autoCharge')}</b> {t('posx.recurring.subtitle.b')} <b>{t('posx.recurring.subtitle.invoiceLink')}</b> {t('posx.recurring.subtitle.c')}</p>

            {showForm && (
                <div className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg p-4 mb-4 space-y-3">
                    <h3 className="font-semibold text-primary">{editId ? (t('posx.recurring.form.edit_title') || 'Editar pago recurrente') : t('posx.recurring.form.title')}</h3>

                    {/* Selector de modo (no se puede cambiar al editar). */}
                    <div>
                        <label className={LABEL}>{t('posx.recurring.form.chooseMode') || 'Elige cómo se cobrará cada período'}</label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <SelectableCard
                                selected={mode === 'invoice_link'} disabled={!!editId}
                                onClick={() => setMode('invoice_link')}
                                title={`📧 ${t('posx.recurring.mode.invoiceLink')}`}
                                desc={t('posx.recurring.mode.invoiceLink.desc')}
                            />
                            <SelectableCard
                                selected={mode === 'auto_charge'} disabled={!!editId}
                                onClick={() => setMode('auto_charge')}
                                title={`💳 ${t('posx.recurring.mode.autoCharge')}`}
                                desc={t('posx.recurring.mode.autoCharge.desc')}
                            />
                        </div>
                    </div>

                    {!mode && (
                        <p className="text-sm text-neutral-400 dark:text-neutral-500 py-2">{t('posx.recurring.form.selectModeHint') || 'Selecciona un modo arriba para continuar.'}</p>
                    )}

                    {mode && (<>
                    {/* Grupo: Cliente */}
                    <div>
                        <label className={LABEL}>{t('posx.recurring.form.client')}</label>
                        <ClientAutocomplete clients={clients.filter(c => !c.isDefault)} value={clientId} onChange={onSelectClient} placeholder={t('posx.recurring.form.select')} />
                    </div>
                    <div>
                        <label className={LABEL}>{t('posx.invoices.project_label')} <span className="text-neutral-400 text-xs font-normal">({t('cmp.onb.optional')})</span></label>
                        <ProjectSelectForClient clientId={clientId} value={projectId} currentLabel={editProjectName} onChange={(pid, pClient) => { if (!clientId && pClient) onSelectClient(pClient); setProjectId(pid); }} />
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">{t('posx.recurring.form.project_hint')}</p>
                    </div>

                    {/* Grupo: Productos / servicios del período (tipo factura) */}
                    <div className="space-y-2">
                        <label className={LABEL}>{t('posx.recurring.form.items') || 'Productos / servicios que se facturan cada período'}</label>
                        {lines.map((l, i) => {
                            const rate = normRate(lineTaxRate(l));
                            return (
                            <div key={i} className="flex gap-2 items-center">
                                <div className="relative flex-1">
                                    <input
                                        type="text"
                                        value={l.name}
                                        onChange={e => { setLine(i, { name: e.target.value, taxRate: undefined }); setOpenLine(i); }}
                                        onFocus={() => setOpenLine(i)}
                                        onBlur={() => setTimeout(() => setOpenLine(o => (o === i ? null : o)), 150)}
                                        placeholder={t('posx.recurring.form.item_ph') || 'Descripción o producto'}
                                        className={`${INPUT_SM_CLASSES} w-full`}
                                        autoComplete="off"
                                    />
                                    {openLine === i && l.name.trim() && (() => {
                                        const q = l.name.trim().toLowerCase();
                                        const matches = (products || []).filter(p => `${p.name} ${(p.skus || []).join(' ')}`.toLowerCase().includes(q)).slice(0, 30);
                                        if (matches.length === 0) return null;
                                        return (
                                            <ul className="absolute z-30 left-0 min-w-full w-[40rem] max-w-[calc(100vw-3rem)] mt-1 bg-white dark:bg-neutral-700 border border-neutral-200 dark:border-neutral-600 rounded-md shadow-lg max-h-80 overflow-y-auto">
                                                {matches.map(p => (
                                                    <li
                                                        key={p.id}
                                                        onMouseDown={() => { setLine(i, { name: p.name, unitPrice: String(p.unitPrice ?? ''), taxRate: prodRate(p) }); setOpenLine(null); }}
                                                        className="px-3 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-600 cursor-pointer text-sm flex justify-between items-start gap-3 border-b last:border-b-0 border-neutral-100 dark:border-neutral-600" title={p.name}
                                                    >
                                                        <span className="min-w-0 break-words leading-snug">{p.name}</span>
                                                        <span className="text-neutral-400 whitespace-nowrap">{money(p.unitPrice || 0)}</span>
                                                    </li>
                                                ))}
                                            </ul>
                                        );
                                    })()}
                                </div>
                                <input type="number" min="0" value={l.quantity} onChange={e => setLine(i, { quantity: e.target.value })} placeholder={t('posx.recurring.form.qty_ph') || 'Cant.'} className={`${INPUT_SM_CLASSES} w-16`} />
                                <div className="w-28"><MoneyInput value={l.unitPrice} onChange={v => setLine(i, { unitPrice: v })} placeholder="0.00" className={INPUT_SM_CLASSES} /></div>
                                <span className="w-16 text-center text-[11px] text-neutral-400" title={t('posx.recurring.form.ivu') || 'IVU'}>{rate > 0 ? `${(rate * 100).toFixed(rate * 100 % 1 ? 1 : 0)}%` : t('posx.recurring.form.exempt') || 'Exento'}</span>
                                <span className="w-24 text-right text-sm text-neutral-500">{money((Number(l.quantity) || 0) * (Number(l.unitPrice) || 0))}</span>
                                <button onClick={() => removeLine(i)} className="text-red-500 hover:text-red-700 px-1" title={t('posx.recurring.form.remove') || 'Quitar'}>✕</button>
                            </div>
                        );})}
                        <button onClick={addLine} className="text-sm text-primary hover:underline">+ {t('posx.recurring.form.add_item') || 'Agregar línea'}</button>

                        {/* Totales del período */}
                        <div className="flex justify-end">
                            <div className="w-full sm:w-64 text-sm space-y-0.5 border-t border-neutral-100 dark:border-neutral-700 pt-2 mt-1">
                                <div className="flex justify-between text-neutral-500"><span>{t('posx.recurring.form.subtotal') || 'Subtotal'}</span><span>{money(subtotal)}</span></div>
                                <div className="flex justify-between text-neutral-500"><span>{t('posx.recurring.form.ivu') || 'IVU'}</span><span>{money(taxTotal)}</span></div>
                                <div className="flex justify-between font-semibold text-neutral-800 dark:text-neutral-100 text-base"><span>{t('posx.recurring.form.total_period') || 'Total por período'}</span><span>{money(grandTotal)}</span></div>
                            </div>
                        </div>
                    </div>

                    {/* Grupo: Programación */}
                    <div className="border-t border-neutral-100 dark:border-neutral-700 pt-3">
                        <h4 className={SECTION}>{t('posx.recurring.section.schedule')}</h4>
                        <label className={LABEL}>{t('posx.recurring.form.frequency')}</label>
                        <div className="flex flex-wrap gap-2 mb-3">
                            {FREQS.map(f => (
                                <button
                                    key={f.val}
                                    type="button"
                                    onClick={() => setInterval(f.val)}
                                    className={`px-3 py-1.5 rounded-full text-sm font-medium border transition-colors ${interval === f.val ? 'bg-primary text-white border-primary' : 'border-neutral-300 dark:border-neutral-600 text-neutral-600 dark:text-neutral-300 hover:border-primary hover:text-primary'}`}
                                >
                                    {t(f.key)}
                                </button>
                            ))}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <div>
                                <label className={LABEL}>{t('posx.recurring.form.each')}</label>
                                <input type="number" min="1" value={intervalCount} onChange={e => setIntervalCount(e.target.value)} className={`${INPUT_SM_CLASSES} w-full`} />
                            </div>
                            {['monthly', 'quarterly', 'annual'].includes(interval) && (
                                <div>
                                    <label className={LABEL}>{t('posx.recurring.form.monthly_day')}</label>
                                    <select value={monthlyDay} onChange={e => setMonthlyDay(e.target.value)} className={`${INPUT_SM_CLASSES} w-full`}>
                                        <option value="">{t('posx.recurring.form.monthly_day_any')}</option>
                                        {Array.from({ length: 31 }, (_, i) => i + 1).map(d => <option key={d} value={String(d)}>{d}</option>)}
                                    </select>
                                </div>
                            )}
                            <div>
                                <label className={LABEL}>{t('posx.recurring.form.first_charge')}</label>
                                <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className={`${INPUT_SM_CLASSES} w-full`} />
                            </div>
                        </div>
                    </div>

                    {/* Grupo: Reintentos y terminación */}
                    <div className="border-t border-neutral-100 dark:border-neutral-700 pt-3">
                        <h4 className={SECTION}>{t('posx.recurring.section.retry_end')}</h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                                <label className={LABEL}>{t('posx.recurring.form.retry')}</label>
                                <select value={retryEnabled ? 'yes' : 'no'} onChange={e => setRetryEnabled(e.target.value === 'yes')} className={`${INPUT_SM_CLASSES} w-full`}>
                                    <option value="yes">{t('common.yes')}</option>
                                    <option value="no">{t('common.no')}</option>
                                </select>
                            </div>
                            {retryEnabled && (
                                <div>
                                    <label className={LABEL}>{t('posx.recurring.form.retry_number')}</label>
                                    <input type="number" min="1" max="20" value={maxRetries} onChange={e => setMaxRetries(e.target.value)} className={`${INPUT_SM_CLASSES} w-full`} />
                                    <p className="text-[11px] text-neutral-400 mt-0.5">{t('posx.recurring.form.retry_hint')}</p>
                                </div>
                            )}
                            <div>
                                <label className={LABEL}>{t('posx.recurring.form.exec_type')}</label>
                                <select value={execType} onChange={e => setExecType(e.target.value as any)} className={`${INPUT_SM_CLASSES} w-full`}>
                                    <option value="indefinite">{t('posx.recurring.form.exec_indefinite') || 'Indefinido (hasta cancelar)'}</option>
                                    <option value="until">{t('posx.recurring.form.exec_until')}</option>
                                    <option value="occurrences">{t('posx.recurring.form.exec_occurrences')}</option>
                                </select>
                            </div>
                            {execType === 'until' ? (
                                <div>
                                    <label className={LABEL}>{t('posx.recurring.form.until')}</label>
                                    <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} className={`${INPUT_SM_CLASSES} w-full`} />
                                    <p className="text-[11px] text-neutral-400 mt-0.5">{t('posx.recurring.form.until_hint')}</p>
                                </div>
                            ) : execType === 'occurrences' ? (
                                <div>
                                    <label className={LABEL}>{t('posx.recurring.form.occurrences')}</label>
                                    <input type="number" min="1" value={maxOccurrences} onChange={e => setMaxOccurrences(e.target.value)} placeholder="12" className={`${INPUT_SM_CLASSES} w-full`} />
                                    <p className="text-[11px] text-neutral-400 mt-0.5">{t('posx.recurring.form.occurrences_hint')}</p>
                                </div>
                            ) : (
                                <div className="flex items-end">
                                    <p className="text-[11px] text-neutral-400 mt-0.5">{t('posx.recurring.form.exec_indefinite_hint') || 'El plan sigue cobrando cada período hasta que lo pauses o canceles.'}</p>
                                </div>
                            )}
                        </div>
                    </div>

                    <div>
                        <label className={LABEL}>{t('posx.recurring.form.description')}</label>
                        <input type="text" value={description} onChange={e => setDescription(e.target.value)} placeholder={t('posx.recurring.form.description.ph')} className={`${INPUT_SM_CLASSES} w-full`} />
                    </div>

                    {mode === 'invoice_link' ? (
                        <div className="border-t border-neutral-100 dark:border-neutral-700 pt-3 space-y-3">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className={LABEL}>{t('posx.recurring.form.clientEmail')}</label>
                                    <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder={t('posx.recurring.form.clientEmail.ph')} className={`${INPUT_SM_CLASSES} w-full`} autoComplete="off" />
                                    <label className="flex items-center gap-2 text-sm text-neutral-600 dark:text-neutral-300 mt-2 cursor-pointer select-none">
                                        <input type="checkbox" checked={sendEmail} onChange={e => setSendEmail(e.target.checked)} className="h-4 w-4" />
                                        {t('posx.recurring.form.sendEmail') || 'Enviar la factura por correo al cliente'}
                                    </label>
                                    {!sendEmail && <p className="text-[11px] text-neutral-400 mt-0.5">{t('posx.recurring.form.sendEmail_off') || 'No se enviará correo; la factura queda con su link para compartirlo tú.'}</p>}
                                </div>
                                <div>
                                    <label className={LABEL}>{t('posx.recurring.form.grace')}</label>
                                    <input type="number" min={0} value={graceDays} onChange={e => setGraceDays(e.target.value)} placeholder="3" className={`${INPUT_SM_CLASSES} w-full`} />
                                    <p className="text-[11px] text-neutral-400 mt-1">{t('posx.recurring.form.grace.note.a')} <b>{t('posx.recurring.form.grace.note.unpaid')}</b>.</p>
                                </div>
                            </div>
                            <div>
                                <label className={LABEL}>{t('posx.recurring.form.linkMethods')}</label>
                                <div className="flex gap-4">
                                    <label className="flex items-center gap-2 text-sm">
                                        <input type="checkbox" checked={methods.includes('agilpay')} onChange={() => toggleMethod('agilpay')} className="h-4 w-4" />
                                        💳 {t('posx.recurring.form.agilpayCard')}
                                    </label>
                                    <label className="flex items-center gap-2 text-sm">
                                        <input type="checkbox" checked={methods.includes('ath')} onChange={() => toggleMethod('ath')} className="h-4 w-4" />
                                        📱 ATH Móvil
                                    </label>
                                </div>
                            </div>
                        </div>
                    ) : editId ? (
                        <div className="border-t border-neutral-100 dark:border-neutral-700 pt-3">
                            <p className="text-[12px] text-neutral-400">{t('posx.recurring.form.card_locked') || 'La tarjeta tokenizada no se cambia al editar. Para usar otra tarjeta, cancela este plan y crea uno nuevo.'}</p>
                        </div>
                    ) : (
                        <div className="border-t border-neutral-100 dark:border-neutral-700 pt-3 space-y-3">
                            {/* ¿Quién ingresa la tarjeta? */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <SelectableCard
                                    selected={!enrollByClient}
                                    onClick={() => setEnrollByClient(false)}
                                    title={`💳 ${t('posx.recurring.form.cardByMe') || 'Yo ingreso la tarjeta ahora'}`}
                                />
                                <SelectableCard
                                    selected={enrollByClient}
                                    onClick={() => setEnrollByClient(true)}
                                    title={`✉️ ${t('posx.recurring.form.cardByClient') || 'El cliente la ingresa por correo'}`}
                                />
                            </div>

                            {enrollByClient ? (
                                <div>
                                    <label className={LABEL}>{t('posx.recurring.form.clientEmail')}</label>
                                    <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder={t('posx.recurring.form.clientEmail.ph')} className={`${INPUT_SM_CLASSES} w-full`} autoComplete="off" />
                                    <label className="flex items-center gap-2 text-sm text-neutral-600 dark:text-neutral-300 mt-2 cursor-pointer select-none">
                                        <input type="checkbox" checked={sendEmail} onChange={e => setSendEmail(e.target.checked)} className="h-4 w-4" />
                                        {t('posx.recurring.form.sendReceipts') || 'Enviarle la factura por correo en cada cobro'}
                                    </label>
                                    <p className="text-[11px] text-neutral-400 mt-1">{t('posx.recurring.form.enroll_hint') || 'Se le enviará un enlace seguro para ingresar su tarjeta y aceptar los términos. El primer cobro se hace al enrolar.'}</p>
                                </div>
                            ) : (<>
                                <div>
                                    <label className={LABEL}>{t('posx.recurring.form.card')}</label>
                                    <input type="text" inputMode="numeric" value={card} onChange={e => onCard(e.target.value)} placeholder={t('posx.recurring.form.cardNumber.ph')} className={`${INPUT_SM_CLASSES} w-full mb-2`} autoComplete="off" />
                                    <div className="grid grid-cols-3 gap-2">
                                        <input type="text" inputMode="numeric" value={expiry} onChange={e => onExpiry(e.target.value)} placeholder={t('posx.recurring.form.expiry.ph')} className={INPUT_SM_CLASSES} autoComplete="off" />
                                        <input type="password" inputMode="numeric" value={cvv} onChange={e => setCvv(e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="CVV" className={INPUT_SM_CLASSES} autoComplete="off" />
                                        <input type="text" inputMode="numeric" value={zip} onChange={e => setZip(e.target.value.replace(/\D/g, '').slice(0, 5))} placeholder="Zip" className={INPUT_SM_CLASSES} autoComplete="off" />
                                    </div>
                                </div>
                                <label className="flex items-center gap-2 text-sm text-neutral-600 dark:text-neutral-300 cursor-pointer select-none">
                                    <input type="checkbox" checked={sendEmail} onChange={e => setSendEmail(e.target.checked)} className="h-4 w-4" />
                                    {t('posx.recurring.form.sendReceipts') || 'Enviarle la factura por correo en cada cobro'}
                                </label>
                            </>)}
                        </div>
                    )}

                    <div className="flex justify-end gap-2">
                        <button onClick={() => { setShowForm(false); resetForm(); }} className={BUTTON_SECONDARY_SM_CLASSES}>{t('posx.recurring.form.cancel')}</button>
                        <button onClick={create} disabled={saving} className={`${BUTTON_PRIMARY_SM_CLASSES} disabled:opacity-50`}>
                            {saving ? t('posx.recurring.form.processing') : editId ? (t('posx.recurring.form.save') || 'Guardar cambios') : mode === 'invoice_link' ? t('posx.recurring.form.submitInvoice') : (enrollByClient ? (t('posx.recurring.form.submitEnroll') || 'Crear y enviar enrolamiento') : t('posx.recurring.form.submitCharge'))}
                        </button>
                    </div>
                    </>)}
                </div>
            )}

            {!loading && items.length > 0 && (
                <div className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg p-3 mb-3 flex flex-wrap items-center gap-2">
                    <input type="text" value={search} onChange={e => setSearch(e.target.value)} placeholder={t('posx.recurring.search_ph')} className={`${INPUT_SM_CLASSES} flex-grow min-w-[200px]`} />
                    <select value={statusF} onChange={e => setStatusF(e.target.value as any)} className={INPUT_SM_CLASSES}>
                        <option value="all">{t('posx.recurring.filter.all_status')}</option>
                        <option value="active">{t('posx.recurring.status.active')}</option>
                        <option value="paused">{t('posx.recurring.status.paused')}</option>
                        <option value="cancelled">{t('posx.recurring.status.cancelled')}</option>
                    </select>
                    <select value={modeF} onChange={e => setModeF(e.target.value as any)} className={INPUT_SM_CLASSES}>
                        <option value="all">{t('posx.recurring.filter.all_modes')}</option>
                        <option value="invoice_link">{t('posx.recurring.mode.invoiceLink')}</option>
                        <option value="auto">{t('posx.recurring.badge.autoCharge')}</option>
                    </select>
                    <select value={payF} onChange={e => setPayF(e.target.value as any)} className={INPUT_SM_CLASSES}>
                        <option value="all">{t('posx.recurring.filter.all_pay')}</option>
                        <option value="paid">{t('posx.recurring.filter.paid')}</option>
                        <option value="unpaid">{t('posx.recurring.filter.unpaid')}</option>
                    </select>
                    {hasActiveFilters && <button onClick={() => { setStatusF('all'); setModeF('all'); setPayF('all'); }} className="text-sm text-neutral-500 hover:text-red-500 underline">{t('posx.recurring.filter.clear')}</button>}
                </div>
            )}

            {pendingRequests > 0 && (
                <button type="button" onClick={() => setOnlyRequests(v => !v)}
                    className={`w-full text-left mb-3 rounded-lg border p-3 text-sm flex items-center gap-2 ${onlyRequests ? 'border-red-400 bg-red-50 dark:bg-red-900/20' : 'border-red-200 dark:border-red-900/60 bg-red-50/60 dark:bg-red-900/10 hover:bg-red-50 dark:hover:bg-red-900/20'}`}>
                    <span className="font-semibold text-red-700 dark:text-red-300">{pendingRequests} cliente(s) pidieron cancelar su plan.</span>
                    <span className="text-red-600/80 dark:text-red-300/80">{onlyRequests ? 'Ver todos los planes' : 'Ver solicitudes'}</span>
                </button>
            )}
            {loading ? <LoadingSkeleton variant="list" rows={4} /> : items.length === 0 ? (
                <EmptyState title={t('posx.recurring.empty.title')} description={t('posx.recurring.empty.desc')} />
            ) : filtered.length === 0 ? (
                <EmptyState title={t('posx.recurring.no_results')} description={t('posx.recurring.no_results_desc')} />
            ) : (
                <div className="space-y-2">
                    <div className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg">
                        <PaginationFooter
                            position="top"
                            total={pg.total} page={pg.page} pageCount={pg.pageCount}
                            pageSize={pg.pageSize} from={pg.from} to={pg.to}
                            onPage={pg.setPage} onPageSize={pg.setPageSize}
                        />
                    </div>
                    {pg.paged.map(rp => {
                        const isInvoice = rp.mode === 'invoice_link';
                        const cur = rp.currentState;
                        return (
                        <div key={rp.id} className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg p-3">
                            <div className="flex items-center gap-3 flex-wrap">
                                <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_COLOR[rp.status]}`}>{t(STATUS_LABEL[rp.status])}</span>
                                <span className={`text-xs px-2 py-0.5 rounded-full ${isInvoice ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700'}`}>{isInvoice ? `📧 ${t('posx.recurring.mode.invoiceLink')}` : `💳 ${t('posx.recurring.badge.autoCharge')}`}</span>
                                <span className="font-semibold"><ClientNameLink clientId={rp.clientId} name={rp.clientName} /></span>
                                {rp.projectId && (
                                    <button type="button" onClick={() => navigate(`/pm/projects/${rp.projectId}?tab=details&sub=billing`)} className="text-xs px-2 py-0.5 rounded-full bg-primary/10 text-primary hover:underline max-w-[200px] truncate" title={rp.projectName || ''}>
                                        {t('posx.invoices.project_label')}: {rp.projectName || t('posx.invoices.project_linked')}
                                    </button>
                                )}
                                <span className="text-neutral-500">· {money(rp.amount)} {t(INTERVAL_LABEL[rp.interval])}</span>
                                {!isInvoice && rp.cardLast4 && <span className="text-xs text-neutral-400">·•••• {rp.cardLast4}</span>}
                                {isInvoice && cur && <span className={`text-xs px-2 py-0.5 rounded-full ${PAY_BADGE[cur] || 'bg-neutral-100 text-neutral-600'}`}>{PAY_LABEL[cur] ? t(PAY_LABEL[cur]) : cur}</span>}
                                <span className="text-xs text-neutral-400 ml-auto">{isInvoice ? t('posx.recurring.nextInvoice') : t('posx.recurring.nextCharge')}: {rp.status === 'cancelled' || rp.status === 'completed' ? '—' : new Date(rp.upcomingChargeDate || rp.nextChargeDate).toLocaleDateString()}</span>
                            </div>
                            <div className="flex items-center gap-2 mt-1 flex-wrap text-xs text-neutral-500">
                                {(() => { const lp = lastPaidDate(rp); return <span className="font-medium text-neutral-600 dark:text-neutral-300">{t('posx.recurring.last_paid')}: {lp ? new Date(lp).toLocaleDateString() : t('posx.recurring.no_payment')}</span>; })()}
                                {(rp.owedAmount ?? 0) > 0 && (
                                    <span className="font-semibold text-red-600 dark:text-red-400" title="Se le cobra todo junto cuando registre la tarjeta">
                                        · Saldo: −{money(rp.owedAmount || 0)} ({rp.owedPeriods} {rp.owedPeriods === 1 ? 'período vencido' : 'períodos vencidos'}, desde el {new Date(rp.nextChargeDate).toLocaleDateString()})
                                    </span>
                                )}
                                {rp.description && <span>· {rp.description}</span>}
                                {isInvoice && rp.clientEmail && <span>· ✉ {rp.clientEmail}</span>}
                                {isInvoice && <span>· Link: {(rp.linkMethods || 'agilpay,ath').split(',').map(m => m === 'ath' ? 'ATH Móvil' : 'AgilPay').join(' + ')}</span>}
                                {isInvoice && (rp.graceDays ?? 0) > 0 && <span>· {t('posx.recurring.graceLabel', { days: rp.graceDays ?? 0 })}</span>}
                            </div>
                            {rp.cancelRequestStatus === 'pending' && (
                                <div className="mt-2 rounded-md border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-900/20 p-2.5 text-sm">
                                    <div className="font-semibold text-red-700 dark:text-red-300">
                                        El cliente pidió cancelar este plan{rp.cancelRequestedAt ? ` el ${new Date(rp.cancelRequestedAt).toLocaleDateString()}` : ''}.
                                    </div>
                                    {rp.cancelRequestReason && <p className="text-red-700/90 dark:text-red-200/90 mt-0.5 whitespace-pre-wrap">Motivo: <span translate="no">{rp.cancelRequestReason}</span></p>}
                                    <div className="flex flex-wrap items-center gap-3 mt-1.5 text-xs">
                                        <span className="text-neutral-600 dark:text-neutral-300">Puede pausarlo, cancelarlo o desvincular la tarjeta con los botones de abajo.</span>
                                        <button onClick={() => decideRequest(rp.id, 'resolved')} className="text-green-700 dark:text-green-400 hover:underline font-medium">Marcar como atendida</button>
                                        <button onClick={() => decideRequest(rp.id, 'dismissed')} className="text-neutral-500 hover:underline">Descartar</button>
                                    </div>
                                </div>
                            )}
                            <div className="flex items-center gap-2 mt-2 flex-wrap">
                                {rp.status !== 'cancelled' && rp.status !== 'completed' && (isInvoice || !!rp.cardLast4) && <button onClick={() => chargeNow(rp)} disabled={charging} className="text-xs text-primary hover:underline disabled:opacity-50 disabled:cursor-wait">{isInvoice ? t('posx.recurring.action.sendInvoiceNow') : t('posx.recurring.action.chargeNow')}</button>}
                                {showDeleted ? (
                                    <button onClick={() => confirmRestore(rp.id)} className="text-xs text-green-600 hover:underline">{t('common.restore')}</button>
                                ) : (<>
                                {rp.status === 'pending_card' && rp.enrollToken && <button onClick={() => copyLink(rp.enrollToken!, true)} className="text-xs text-primary hover:underline">{t('posx.recurring.action.copyEnroll') || 'Copiar enlace de enrolamiento'}</button>}
                                {rp.status === 'pending_card' && rp.enrollToken && <button onClick={() => { setSendEnrollFor(rp); setSendEnrollEmail(rp.clientEmail || ''); }} className="text-xs text-primary hover:underline">Enviar por email</button>}
                                {rp.status !== 'cancelled' && <button onClick={() => openEdit(rp)} className="text-xs text-primary hover:underline">{t('common.edit') || 'Editar'}</button>}
                                {rp.status === 'active' && <button onClick={() => doAction(rp.id, 'pause')} className="text-xs text-amber-600 hover:underline">{t('posx.recurring.action.pause')}</button>}
                                {rp.status === 'paused' && <button onClick={() => doAction(rp.id, 'resume')} className="text-xs text-green-600 hover:underline">{t('posx.recurring.action.resume')}</button>}
                                {rp.status !== 'cancelled' && <button onClick={() => setToCancel(rp.id)} className="text-xs text-amber-600 hover:underline">{t('posx.recurring.action.cancel')}</button>}
                                {!isInvoice && rp.cardLast4 && <button onClick={() => setToUnlink(rp)} className="text-xs text-red-600 hover:underline">Desvincular tarjeta</button>}
                                {!isInvoice && !rp.cardLast4 && rp.cardUnlinkedAt && <span className="text-xs text-neutral-400">Tarjeta desvinculada el {new Date(rp.cardUnlinkedAt).toLocaleDateString()}</span>}
                                <button onClick={() => setToDelete(rp.id)} className="text-xs text-red-600 hover:underline">{t('common.delete')}</button>
                                </>)}
                                <button onClick={() => setExpanded(expanded === rp.id ? null : rp.id)} className="text-xs text-neutral-500 hover:underline ml-auto">{expanded === rp.id ? t('posx.recurring.action.hide') : t('posx.recurring.action.history')} ({rp.charges.length})</button>
                            </div>
                            {expanded === rp.id && (
                                <table className="min-w-full text-sm mt-2 border-t border-neutral-100 dark:border-neutral-700">
                                    <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700">
                                        {rp.charges.length === 0 ? <tr><td className="p-2 text-neutral-400">{t('posx.recurring.noMovements')}</td></tr> : rp.charges.map(c => {
                                            const st = payState(c);
                                            return (
                                            <tr key={c.id}>
                                                <td className="p-2 whitespace-nowrap">{new Date(c.date).toLocaleDateString()}</td>
                                                <td className="p-2">{money(c.amount)}</td>
                                                <td className={`p-2 font-medium ${PAY_COLOR[st] || 'text-neutral-500'}`}>{PAY_LABEL[st] ? t(PAY_LABEL[st]) : st}</td>
                                                <td className="p-2 text-neutral-500 text-xs">
                                                    {c.reference || c.message || ''}
                                                    {c.invoiceToken && (st === 'pending' || st === 'overdue' || st === 'partial') && (
                                                        <button onClick={() => copyLink(c.invoiceToken!)} className="ml-2 text-primary hover:underline">{t('posx.recurring.copyLink')}</button>
                                                    )}
                                                </td>
                                            </tr>
                                        );})}
                                    </tbody>
                                </table>
                            )}
                        </div>
                        );
                    })}
                    <PaginationFooter
                        total={pg.total} page={pg.page} pageCount={pg.pageCount}
                        pageSize={pg.pageSize} from={pg.from} to={pg.to}
                        onPage={pg.setPage} onPageSize={pg.setPageSize}
                    />
                </div>
            )}

            {/* Enviar el enlace de enrolamiento por correo (plantilla del negocio). */}
            <Modal isOpen={!!sendEnrollFor} onClose={() => setSendEnrollFor(null)} title="Enviar enlace de enrolamiento" size="sm">
                <div className="space-y-3">
                    <p className="text-sm text-neutral-600 dark:text-neutral-300">
                        Le llegará a <strong>{sendEnrollFor?.clientName || 'el cliente'}</strong> un correo con el botón <strong>"Autorizar pago recurrente"</strong>. Al abrirlo, el cliente ingresa su tarjeta y se hace el primer cobro de <strong>${formatNumber((sendEnrollFor?.amount ?? 0))}</strong>.
                    </p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                        Revisa que el correo sea el correcto antes de enviarlo.
                    </p>
                    <div>
                        <label className="block text-xs text-neutral-500 mb-1">Correo del cliente</label>
                        <input type="email" value={sendEnrollEmail} onChange={e => setSendEnrollEmail(e.target.value)}
                            onKeyDown={e => { if (e.key === 'Enter' && sendEnrollEmail.trim()) { e.preventDefault(); setConfirmSendEnroll(true); } }}
                            placeholder="cliente@correo.com" className={`${INPUT_SM_CLASSES} w-full`} autoFocus />
                    </div>
                    <div className="flex justify-end gap-2 pt-2">
                        <button type="button" onClick={() => setSendEnrollFor(null)} className={BUTTON_SECONDARY_SM_CLASSES}>{t('common.cancel')}</button>
                        <button type="button" onClick={() => setConfirmSendEnroll(true)} disabled={sendingEnroll || !sendEnrollEmail.trim()} className={`${BUTTON_PRIMARY_SM_CLASSES} disabled:opacity-50`}>{sendingEnroll ? 'Enviando…' : 'Enviar'}</button>
                    </div>
                </div>
            </Modal>
            <ConfirmationModal
                isOpen={confirmSendEnroll && !!sendEnrollFor}
                onClose={() => setConfirmSendEnroll(false)}
                onConfirm={submitSendEnroll}
                title="¿Enviar el correo?"
                message={`¿Seguro que quieres enviar el enlace para autorizar el pago recurrente a ${sendEnrollEmail.trim()}?`}
                confirmButtonText="Sí, enviar"
            />

            <ConfirmationModal
                isOpen={!!toUnlink}
                onClose={() => setToUnlink(null)}
                onConfirm={confirmUnlink}
                title="Desvincular tarjeta"
                message={toUnlink ? `Se quitará la tarjeta •••• ${toUnlink.cardLast4 || ''} de este plan y no se le volverá a cobrar. El plan queda en pausa. Esta acción no se puede deshacer: para volver a cobrar, el cliente tendrá que registrar una tarjeta nueva desde su enlace (botón Reanudar).` : ''}
                confirmButtonText="Sí, desvincular"
            />

            <ConfirmationModal
                isOpen={!!toCancel}
                onClose={() => setToCancel(null)}
                onConfirm={confirmCancel}
                title={t('posx.recurring.action.cancel')}
                confirmButtonText={t('posx.recurring.action.cancel')}
                message={t('posx.recurring.confirm.cancel')}
            />
            <RecurringEmailTemplateModal isOpen={showTemplate} onClose={() => setShowTemplate(false)} />
            <ConfirmationModal
                isOpen={!!chargeConfirm}
                onClose={() => { if (!charging) setChargeConfirm(null); }}
                onConfirm={runCharge}
                title={chargeConfirm?.rp.mode === 'invoice_link' ? t('posx.recurring.confirmCharge.invoiceTitle') : t('posx.recurring.confirmCharge.title')}
                confirmButtonText={charging
                    ? t('posx.recurring.confirmCharge.processing')
                    : chargeConfirm?.force ? t('posx.recurring.confirmCharge.chargeAgain')
                    : chargeConfirm?.rp.mode === 'invoice_link' ? t('posx.recurring.confirmCharge.invoiceConfirm') : t('posx.recurring.confirmCharge.confirm')}
                message={chargeConfirm ? (
                    <div className="space-y-2">
                        {chargeConfirm.warning && (
                            <p className="p-2.5 rounded-md bg-amber-50 dark:bg-amber-900/30 text-amber-800 dark:text-amber-200 text-sm font-medium">{chargeConfirm.warning}</p>
                        )}
                        <p>{chargeConfirm.rp.mode === 'invoice_link' ? t('posx.recurring.confirmCharge.invoiceMessage') : t('posx.recurring.confirmCharge.message')}</p>
                        <p className="text-sm text-neutral-600 dark:text-neutral-300">
                            <span translate="no">{chargeConfirm.rp.clientName || ''} ·<strong>${formatNumber(Number(chargeConfirm.rp.amount || 0))}</strong>{chargeConfirm.rp.mode !== 'invoice_link' && chargeConfirm.rp.cardLast4 ? ` · •••• ${chargeConfirm.rp.cardLast4}` : ''}</span>
                        </p>
                    </div>
                ) : ''}
            />
            <ConfirmationModal
                isOpen={!!toDelete}
                onClose={() => setToDelete(null)}
                onConfirm={confirmDelete}
                title={t('posx.recurring.delete_title')}
                confirmButtonText={t('common.delete')}
                message={t('posx.recurring.confirm.delete')}
            />
        </div>
    );
};
