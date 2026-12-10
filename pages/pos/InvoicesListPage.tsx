import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { shortRef } from '../../utils/shortRef';
import { useSearchParams, useNavigate, useParams, useLocation } from 'react-router-dom';
import { useData } from '../../contexts/DataContext';
import { useAuth } from '../../contexts/AuthContext';
import { ProductFormModal } from '../pm/ProductFormModal';
import { DataTable, type TableColumn } from '../../components/DataTable';
import { invoicesService, type Invoice, type InvoiceItemInput, type InvoicePaymentRecord } from '../../services/invoices';
import { authService } from '../../services/auth';
import { ApiError } from '../../services/api';
import { toast } from '../../hooks/useToast';
import { BUTTON_PRIMARY_SM_CLASSES, BUTTON_SECONDARY_SM_CLASSES, BUTTON_CLOSE_SM_CLASSES, INPUT_SM_CLASSES, ADMIN_USER_ID } from '../../constants';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { Modal, ConfirmationModal } from '../../components/Modal';
import { InputModal } from '../../components/InputModal';
import { RowActionsMenu } from '../../components/ui/RowActionsMenu';
import { ShareModal, PaymentsModal, PayModal, INVOICE_STATUS as STATUS, PAY_METHODS, hoyISO, fechaAIso, isoAFecha, money, invoicePdfBusinessFromSettings, useInvoiceEmailSender, copyInvoiceLink } from '../../components/pos/InvoiceModals';
import { ProjectSelectForClient } from '../../components/pos/ProjectSelectForClient';
import { buildInvoiceTaxContext, productTaxRate as prodRate, normalizeTaxRate as normRate } from '../../utils/invoiceTax';
import { InvoiceTypeSelect } from '../../components/pos/InvoiceTypeSelect';
import { MoneyInput } from '../../components/ui/MoneyInput';
import { InvoiceDesignPreview } from '../../components/pos/InvoiceDesignPreview';
import { ClientNameLink, EmployeeNameLink } from '../../components/ui/EntityNameLink';
import { useTranslation, useGlobalSettings } from '../../contexts/GlobalSettingsContext';
import { splitTax } from '../../utils/taxBreakdown';
import { enabledUnits } from '../../utils/units';
import { invoicePdfBlobUrl, downloadInvoicePdf, openInvoicePdf, type InvoicePdfBusiness } from '../../utils/invoiceClientPdf';
import { clientDocName } from '../../utils/clientName';
import { ClientStatementModal } from '../../components/ui/ClientStatementModal';
import { computeInvoiceTotals, lineDiscount, type DiscountType } from '../../utils/invoiceTotals';
import { InvoicePeriodBar, InvoicesSummaryCards, periodRange, type InvoicePeriod } from '../../components/pos/InvoicesSummary';

/** Descuento escrito: % entre 0 y 100; monto entre 0 y `max` (lo que vale la línea o la factura). */
const clampDisc = (raw: string, type: DiscountType | undefined, max: number): string => {
    if (raw === '' || raw == null) return '';
    const n = Number(raw);
    if (!isFinite(n) || n < 0) return '0';
    const cap = type === 'amount' ? Math.max(0, max) : 100;
    return n > cap ? String(Math.round(cap * 100) / 100) : raw;
};
type DraftItem = { name: string; quantity: string; unit?: string; unitPrice: string; description?: string; taxRate?: number; discount?: string; discountType?: DiscountType };
const emptyItem = (): DraftItem => ({ name: '', quantity: '1', unitPrice: '' });
/** Convierte la descripción del producto (puede traer HTML del editor) a texto plano para la factura. */
const plainDesc = (html?: string | null) => String(html || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

/** Campos del formulario de factura: un poco más grandes que los compactos. */
const FIELD = `${INPUT_SM_CLASSES} !h-11 !px-3 !text-base`;
/** Igual pero sin tocar el padding izquierdo (MoneyInput deja espacio para el "$"). */
const FIELD_MONEY = `${INPUT_SM_CLASSES} !h-11 !text-base`;

/** Título de cada paso del formulario de factura (sin tarjeta). */
const StepTitle: React.FC<{ n: number; title: string }> = ({ n, title }) => (
    <h4 className="flex items-center gap-2 text-base font-semibold text-neutral-800 dark:text-neutral-100">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-primary text-xs font-bold">{n}</span>
        {title}
    </h4>
);

/**
 * Facturas. `mode`: 'list' (lista), 'new' (crear) o 'edit' (editar, /pos/invoices/:id/edit).
 * Crear y editar son pantallas propias con "Volver"; la lista ya no muestra el formulario.
 */
export const InvoicesListPage: React.FC<{ mode?: 'list' | 'new' | 'edit' }> = ({ mode = 'list' }) => {
    const isEditor = mode !== 'list';
    const { id: routeInvoiceId } = useParams();
    const location = useLocation();
    const { t } = useTranslation();
    const { settings, updateSettings } = useGlobalSettings();
    const { clients, products } = useData();
    const { currentUser } = useAuth();
    const [openLine, setOpenLine] = useState<number | null>(null);
    // Crear producto desde la factura: modal + flujo de "productos inventados".
    const [productModal, setProductModal] = useState<{ open: boolean; initialName: string }>({ open: false, initialName: '' });
    const [confirmProduct, setConfirmProduct] = useState<string | null>(null);
    const inventedQueueRef = useRef<string[]>([]);
    const pendingParsedRef = useRef<InvoiceItemInput[] | null>(null);
    // El ConfirmationModal llama onClose TANTO al confirmar como al cancelar; este flag
    // evita que "confirmar" dispare el flujo de cancelación (toast de error).
    const confirmingProductRef = useRef(false);
    const [items, setItems] = useState<Invoice[]>([]);
    const [loading, setLoading] = useState(false);
    // Filtros de la lista de facturas.
    const [search, setSearch] = useState('');
    const [statusF, setStatusF] = useState<'all' | 'pending' | 'partial' | 'paid' | 'cancelled'>('all');
    // Período del encabezado (filtra resumen y tabla). Se recuerda en este equipo.
    const [period, setPeriodState] = useState<InvoicePeriod>(() => {
        const v = localStorage.getItem('invoices.period') as InvoicePeriod | null;
        return v && ['month', 'prevMonth', 'quarter', 'year', 'all', 'custom'].includes(v) ? v : 'month';
    });
    const [dateFrom, setDateFrom] = useState(() => periodRange(period).from);
    const [dateTo, setDateTo] = useState(() => periodRange(period).to);
    const setPeriod = (p: InvoicePeriod) => {
        setPeriodState(p); localStorage.setItem('invoices.period', p);
        if (p !== 'custom') { const rg = periodRange(p); setDateFrom(rg.from); setDateTo(rg.to); }
    };
    const [minAmount, setMinAmount] = useState('');
    const [maxAmount, setMaxAmount] = useState('');
    const [onlyBalance, setOnlyBalance] = useState(false);
    const [showFilters, setShowFilters] = useState(false);
    const [showDeleted, setShowDeleted] = useState(false);
    const [showForm, setShowForm] = useState(false);
    // Oculta el formulario sin perder lo escrito (ni guardar ni cancelar).
    const [formHidden, setFormHidden] = useState(false);
    const [share, setShare] = useState<Invoice | null>(null);
    const [viewPayments, setViewPayments] = useState<Invoice | null>(null);
    const [payFor, setPayFor] = useState<Invoice | null>(null);
    const [invSearchParams, setInvSearchParams] = useSearchParams();
    // Edición de un abono existente (en el form de edición de factura).
    const [editingPayId, setEditingPayId] = useState<string | null>(null);
    const [payDraft, setPayDraft] = useState<{ amount: string; method: string; reference: string; date: string }>({ amount: '', method: '', reference: '', date: '' });
    // Gate por PIN de supervisor para acciones sensibles (editar factura / editar o borrar abono).
    const [pinAction, setPinAction] = useState<null | 'invoice' | 'payEdit' | 'payDelete'>(null);
    const [pinValue, setPinValue] = useState('');
    const [pinBusy, setPinBusy] = useState(false);
    const [pinErr, setPinErr] = useState('');
    const [pinNoSetup, setPinNoSetup] = useState(false); // el gerente no tiene PIN configurado
    const navigate = useNavigate();
    const [pinParsed, setPinParsed] = useState<InvoiceItemInput[] | null>(null);
    const [pinPayTarget, setPinPayTarget] = useState<InvoicePaymentRecord | null>(null);
    // Preview del PDF: ahora se genera en el navegador (jsPDF), sin depender del backend
    // (el endpoint del servidor daba 502 por el límite de RAM de Render).
    const [pdfInvoice, setPdfInvoice] = useState<Invoice | null>(null);
    // Estado de cuenta: facturas marcadas en la tabla, o el del cliente de una fila.
    const [markedInvoiceIds, setMarkedInvoiceIds] = useState<string[]>([]);
    const [statementFor, setStatementFor] = useState<{ clientId: string; clientName?: string; docs?: string[] } | null>(null);
    const [pdfUrl, setPdfUrl] = useState<string>('');
    const emailSender = useInvoiceEmailSender();
    const [toDelete, setToDelete] = useState<Invoice | null>(null);
    const [deleting, setDeleting] = useState(false);

    // Form
    const [clientId, setClientId] = useState('');
    const [clientQuery, setClientQuery] = useState('');
    const [clientOpen, setClientOpen] = useState(false);
    const [email, setEmail] = useState('');
    const [sendOnCreate, setSendOnCreate] = useState(true);
    const [allowPartial, setAllowPartial] = useState(true);
    const [description, setDescription] = useState('');
    const [invType, setInvType] = useState('');
    // "Avanzado": personalización del diseño/textos SOLO para esta factura.
    const [advOpen, setAdvOpen] = useState(false);
    const [design, setDesign] = useState<Record<string, any>>({});
    // Abonos ya realizados al crear la factura (efectivo u otro método).
    const [abonos, setAbonos] = useState<{ method: string; amount: string; reference: string; date: string }[]>([]);
    const addAbono = () => setAbonos(a => [...a, { method: PAY_METHODS[2], amount: '', reference: '', date: hoyISO() }]);
    const setAbono = (i: number, patch: Partial<{ method: string; amount: string; reference: string; date: string }>) => setAbonos(a => a.map((x, idx) => idx === i ? { ...x, ...patch } : x));
    const removeAbono = (i: number) => setAbonos(a => a.filter((_, idx) => idx !== i));
    const abonosTotal = abonos.reduce((s, a) => s + (Number(a.amount) || 0), 0);
    const gDesign: any = (settings as any)?.receiptConfig?.invoiceDesign || {};
    const setD = (k: string, v: any) => setDesign(d => { const n = { ...d }; if (v === '' || v == null) delete n[k]; else n[k] = v; return n; });
    const setLbl = (k: string, v: string) => setDesign(d => { const labels = { ...(d.labels || {}) }; if (!v) delete labels[k]; else labels[k] = v; const n = { ...d }; if (Object.keys(labels).length) n.labels = labels; else delete n.labels; return n; });
    const [editId, setEditId] = useState<string | null>(null);
    // Fecha de la factura: hoy por defecto; se puede poner una anterior si se registra tarde.
    const [invDate, setInvDate] = useState(hoyISO());
    // Vencimiento de la factura (opcional; vacío = sin vencimiento). Puede ser futura.
    const [dueDate, setDueDate] = useState('');
    // Proyecto al que pertenece la factura (opcional; proyectos del cliente elegido).
    const [projectId, setProjectId] = useState('');
    const [lines, setLines] = useState<DraftItem[]>([emptyItem()]);
    // Descuento a toda la factura (además de los de cada línea).
    const [invDiscType, setInvDiscType] = useState<DiscountType>('percent');
    const [invDiscValue, setInvDiscValue] = useState('');
    // Vista previa: la factura o el correo que recibe el cliente.
    const [previewTab, setPreviewTab] = useState<'invoice' | 'email'>('invoice');
    const [emailPrev, setEmailPrev] = useState<{ subject: string; html: string } | null>(null);
    const [emailPrevLoading, setEmailPrevLoading] = useState(false);
    // Filtros extra
    const [cashierF, setCashierF] = useState('all');
    const [typeF, setTypeF] = useState('all');
    const [projectF, setProjectF] = useState('all');
    const [saving, setSaving] = useState(false);

    // Al elegir cliente, autocompleta su correo (si tiene).
    const onSelectClient = (id: string) => {
        // Al cambiar de cliente se quita el proyecto (los proyectos son del cliente).
        if (id !== clientId) setProjectId('');
        setClientId(id);
        const c = clients.find(x => x.id === id);
        if (c?.email) setEmail(c.email);
    };

    const load = useCallback(async () => {
        setLoading(true);
        try { setItems(await invoicesService.list(showDeleted)); }
        catch (err) { if (err instanceof ApiError) toast.error(err.message); }
        finally { setLoading(false); }
    }, [showDeleted]);
    useEffect(() => { load(); }, [load]);

    const restore = async (inv: Invoice) => {
        try { await invoicesService.restore(inv.id); toast.success(t('posx.invoices.restored_ok')); load(); }
        catch (err) { toast.error(err instanceof ApiError ? err.message : t('posx.invoices.err_restore')); }
    };

    const resetForm = () => { setClientId(''); setClientQuery(''); setEmail(''); setSendOnCreate(true); setAllowPartial(true); setDescription(''); setInvType(''); setEditId(null); setLines([emptyItem()]); setDesign({}); setAdvOpen(false); setAbonos([]); setInvDate(hoyISO()); setDueDate(''); setProjectId(''); setFormHidden(false); setInvDiscType('percent'); setInvDiscValue(''); };
    // Apertura directa del formulario de creación desde "+ Nuevo" del navbar (?new=1).
    useEffect(() => {
        if (invSearchParams.get('new') !== '1') return;
        navigate('/pos/invoices/new', { replace: true });
    }, [invSearchParams]); // eslint-disable-line

    // Abrir el detalle de pagos de una factura desde una notificación (?invoice=<id> o ?invoiceNo=<n>).
    useEffect(() => {
        const invId = invSearchParams.get('invoice');
        const invNo = invSearchParams.get('invoiceNo');
        if ((!invId && !invNo) || items.length === 0) return;
        const inv = invId ? items.find(i => i.id === invId) : items.find(i => String(i.number) === String(invNo));
        if (inv) setViewPayments(inv);
        invSearchParams.delete('invoice'); invSearchParams.delete('invoiceNo');
        setInvSearchParams(invSearchParams, { replace: true });
    }, [invSearchParams, items]); // eslint-disable-line

    // Abrir el formulario en modo EDICIÓN, precargado con la factura (solo pendientes/parciales).
    const openEdit = (inv: Invoice) => navigate(`/pos/invoices/${inv.id}/edit`);
    const loadIntoForm = (inv: Invoice) => {
        setEditId(inv.id);
        setClientId(inv.clientId || '');
        setClientQuery(inv.clientName || '');
        setEmail(inv.clientEmail || '');
        setDescription(inv.description || '');
        setInvType(inv.type || '');
        setAllowPartial(inv.allowPartial !== false);
        setInvDate(isoAFecha(inv.createdAt));
        setDueDate(inv.dueDate ? isoAFecha(inv.dueDate) : '');
        setProjectId(inv.projectId || '');
        setLines((inv.items || []).map(it => ({ name: it.name, quantity: String(it.quantity), unit: (it as any).unit || undefined, unitPrice: String(it.unitPrice), description: (it as any).description ?? undefined, taxRate: (it as any).taxRate ?? undefined, discount: it.discount ? String(it.discount) : undefined, discountType: (it.discountType as DiscountType) || undefined })));
        setInvDiscType((inv.discountType as DiscountType) || 'percent');
        setInvDiscValue(inv.discountValue ? String(inv.discountValue) : '');
        setSendOnCreate(false);
        setFormHidden(false);
    };
    // Pantalla de editar: cuando carga la lista, precarga la factura (o vuelve si no existe / no se puede editar).
    useEffect(() => {
        if (mode !== 'edit' || !routeInvoiceId || loading || editId === routeInvoiceId) return;
        if (!items.length) return;
        const inv = items.find(i => i.id === routeInvoiceId);
        if (!inv) { toast.error('No se encontró la factura.'); navigate('/pos/invoices', { replace: true }); return; }
        loadIntoForm(inv);
    }, [mode, routeInvoiceId, items, loading]); // eslint-disable-line
    // Duplicar: /pos/invoices/new?duplicate=<id> abre una factura NUEVA con los mismos datos y la fecha de HOY.
    // El vencimiento conserva el mismo plazo (p. ej. 30 días); sin abonos ni número (se asigna al guardar).
    const duplicateId = mode === 'new' ? invSearchParams.get('duplicate') : null;
    const [duplicatedFrom, setDuplicatedFrom] = useState<Invoice | null>(null);
    useEffect(() => {
        if (!duplicateId || loading || !items.length || duplicatedFrom?.id === duplicateId) return;
        const inv = items.find(i => i.id === duplicateId);
        if (!inv) { toast.error('No se encontró la factura a duplicar.'); return; }
        loadIntoForm(inv);
        setEditId(null);
        const today = hoyISO();
        setInvDate(today);
        if (inv.dueDate) {
            const days = Math.round((new Date(`${isoAFecha(inv.dueDate)}T12:00:00`).getTime() - new Date(`${isoAFecha(inv.createdAt)}T12:00:00`).getTime()) / 86400000);
            const d = new Date(`${today}T12:00:00`); d.setDate(d.getDate() + Math.max(0, days));
            setDueDate(isoAFecha(d.toISOString()));
        } else setDueDate('');
        setAbonos([]);
        setSendOnCreate(true);
        setDuplicatedFrom(inv);
    }, [duplicateId, items, loading]); // eslint-disable-line
    const duplicateInvoice = (inv: Invoice) => navigate(`/pos/invoices/new?duplicate=${inv.id}`);

    // ── Recordatorio de facturas vencidas ──
    const isOverdue = (inv: Invoice) => (inv.status === 'pending' || inv.status === 'partial') && !!inv.dueDate
        && isoAFecha(inv.dueDate) < hoyISO() && (inv.total - (inv.amountPaid || 0)) > 0.004;
    const overdueInvoices = useMemo(() => items.filter(i => !i.deletedAt && isOverdue(i)), [items]); // eslint-disable-line
    const [remindFor, setRemindFor] = useState<Invoice[] | null>(null);
    const [reminding, setReminding] = useState(false);
    const confirmRemind = async () => {
        if (!remindFor || reminding) return;
        setReminding(true);
        try {
            const r = await invoicesService.remindOverdue({ ids: remindFor.map(i => i.id), force: remindFor.length === 1 });
            const parts: string[] = [];
            if (r.sent) parts.push(r.sent === 1 ? 'Se envió 1 recordatorio.' : `Se enviaron ${r.sent} recordatorios.`);
            if (r.noEmail.length) parts.push(`Sin correo del cliente: ${r.noEmail.join(', ')}.`);
            if (r.recent.length) parts.push(`Ya se recordaron hoy: ${r.recent.join(', ')}.`);
            if (r.failed.length) parts.push(`No salieron: ${r.failed.join(', ')}${r.failReason ? ` (${r.failReason})` : ''}.`);
            const msg = parts.join(' ') || 'No había facturas vencidas para recordar.';
            if (r.sent && !r.failed.length) toast.success(msg); else if (r.sent) toast.warning(msg); else toast.error(msg);
            setRemindFor(null);
            load();
        } catch (err) {
            toast.error(err instanceof ApiError ? err.message : 'No se pudieron enviar los recordatorios.');
        } finally { setReminding(false); }
    };

    // Al volver de crear una factura: abrir su link/QR.
    useEffect(() => {
        const st: any = location.state;
        if (mode === 'list' && st?.shareInvoice) {
            setShare(st.shareInvoice);
            navigate(location.pathname, { replace: true, state: null });
        }
    }, [location.state]); // eslint-disable-line
    const setLine = (i: number, patch: Partial<DraftItem>) => setLines(ls => ls.map((l, idx) => idx === i ? { ...l, ...patch } : l));
    const addLine = () => setLines(ls => [...ls, emptyItem()]);
    // Si hay varias líneas, elimina la línea; si es la única, la limpia (deja el form vacío).
    const removeLine = (i: number) => setLines(ls => ls.length > 1 ? ls.filter((_, idx) => idx !== i) : [emptyItem()]);


    // Nombres de productos existentes (normalizados) para detectar líneas "inventadas".
    const productNameSet = useMemo(
        () => new Set((products || []).map(p => p.name.trim().toLowerCase())),
        [products]
    );
    // IVU por línea (lógica compartida en utils/invoiceTax): desglose Estatal/Municipal, productos
    // exentos y exención de IVU por CLIENTE (al elegir el cliente, pone estatal/municipal en 0).
    const invClient: any = clients.find(c => c.id === clientId);
    const { lineTaxRate, bd, stateR, municipalR, usesLocation } = useMemo(
        () => buildInvoiceTaxContext(settings, invClient, products),
        [settings, invClient, products]
    );

    // ── Preview en vivo del diseño de la factura ──
    const previewMergedDesign = { ...gDesign, ...design, labels: { ...(gDesign.labels || {}), ...(design.labels || {}) } };
    const previewRC: any = (settings as any).receiptConfig || {};
    const previewBusiness = { name: previewRC.businessName, logoUrl: previewRC.logoUrl, rnc: previewRC.rnc, address: previewRC.address, phone: previewRC.phone };
    const previewItems = lines.map(l => ({ name: l.name, quantity: Number(l.quantity) || 0, unit: l.unit || undefined, unitPrice: Number(l.unitPrice) || 0, description: l.description || '', discount: Number(l.discount) || 0, discountType: l.discountType || 'percent' as DiscountType }));
    // Totales con descuentos (misma cuenta que el servidor).
    const tot = useMemo(() => computeInvoiceTotals(
        lines.map(l => ({ quantity: Number(l.quantity) || 0, unitPrice: Number(l.unitPrice) || 0, taxRate: normRate(lineTaxRate(l)) || 0, discount: Number(l.discount) || 0, discountType: l.discountType || 'percent' })),
        0,
        Number(invDiscValue) > 0 ? { type: invDiscType, value: Number(invDiscValue) } : null,
    ), [lines, lineTaxRate, invDiscType, invDiscValue]);
    const draftTotal = tot.linesSubtotal;
    const previewTax = tot.tax;
    const previewClientName = invClient ? clientDocName(invClient) : (clientQuery.trim() || undefined); // alias del cliente si lo tiene

    useEffect(() => {
        if (!isEditor || previewTab !== 'email') return;
        let alive = true;
        const h = setTimeout(async () => {
            setEmailPrevLoading(true);
            try {
                const r = await invoicesService.emailPreview({ total: tot.total, number: editId ? items.find(i => i.id === editId)?.number ?? null : null });
                if (alive) setEmailPrev({ subject: r.subject, html: r.html });
            } catch { if (alive) setEmailPrev(null); }
            finally { if (alive) setEmailPrevLoading(false); }
        }, 500);
        return () => { alive = false; clearTimeout(h); };
    }, [isEditor, previewTab, tot.total, editId]); // eslint-disable-line

    // ── Plantillas personalizadas guardadas (en receiptConfig.invoiceTemplates) ──
    const savedTemplates: { id: string; name: string; design: any }[] = (settings as any)?.receiptConfig?.invoiceTemplates || [];
    const [tplNameOpen, setTplNameOpen] = useState(false);
    const persistTemplates = (list: any[]) => updateSettings({ receiptConfig: { ...(settings as any).receiptConfig, invoiceTemplates: list } } as any);
    const applyTemplate = (id: string) => { const tpl = savedTemplates.find(x => x.id === id); if (tpl) setDesign({ ...(tpl.design || {}), labels: { ...(tpl.design?.labels || {}) } }); };
    const saveTemplate = (name: string) => {
        const id = `tpl_${Date.now().toString(36)}`;
        persistTemplates([...savedTemplates, { id, name: name.trim(), design: { ...previewMergedDesign } }]);
        toast.success(t('posx.invoices.tpl_saved') || 'Plantilla guardada.');
        setTplNameOpen(false);
    };
    const deleteTemplate = (id: string) => persistTemplates(savedTemplates.filter(x => x.id !== id));
    const saveAsDefault = () => {
        updateSettings({ receiptConfig: { ...(settings as any).receiptConfig, invoiceDesign: { ...previewMergedDesign } } } as any);
        toast.success(t('posx.invoices.tpl_default_saved') || 'Diseño guardado como predeterminado del negocio.');
    };

    const create = async () => {
        const parsed: InvoiceItemInput[] = [];
        for (const l of lines) {
            const q = Number(l.quantity), p = Number(l.unitPrice);
            if (!l.name.trim()) return toast.error(t('posx.invoices.err_line_desc'));
            if (!(q > 0)) return toast.error(t('posx.invoices.err_qty'));
            if (!(p >= 0)) return toast.error(t('posx.invoices.err_price'));
            // La tasa se envía como FRACCIÓN (0.115). Si viene como % (ej. 11.5), se normaliza.
            const rawRate = lineTaxRate(l);
            const rate = rawRate == null ? null : (rawRate > 1 ? rawRate / 100 : rawRate);
            const dv = Math.max(0, Number(l.discount) || 0);
            if (l.discountType !== 'amount' && dv > 100) return toast.error('El descuento de una línea no puede pasar de 100%.');
            parsed.push({ name: l.name.trim(), quantity: q, ...(l.unit ? { unit: l.unit } : {}), unitPrice: p, ...(l.description?.trim() ? { description: l.description.trim() } : {}), ...(rate != null ? { taxRate: rate } : {}), ...(dv > 0 ? { discount: dv, discountType: l.discountType || 'percent' } : {}) });
        }
        if (parsed.length === 0) return toast.error(t('posx.invoices.err_no_items'));

        // Productos "inventados": líneas cuyo nombre no coincide con ningún producto existente.
        const invented: string[] = [];
        for (const it of parsed) {
            const key = it.name.toLowerCase();
            if (!productNameSet.has(key) && !invented.some(n => n.toLowerCase() === key)) invented.push(it.name);
        }
        if (invented.length > 0) {
            // Guardamos la factura pendiente y pedimos crear cada producto inventado, uno por uno.
            pendingParsedRef.current = parsed;
            inventedQueueRef.current = invented;
            setConfirmProduct(invented[0]);
            return;
        }
        await submitInvoice(parsed);
    };

    // Editar una factura existente es dato sensible → pedir PIN de supervisor antes de guardar.
    // Crear una factura nueva NO requiere PIN.
    const submitInvoice = async (parsed: InvoiceItemInput[]) => {
        if (editId) {
            setPinParsed(parsed);
            setPinValue(''); setPinErr(''); setPinAction('invoice');
            return;
        }
        await doSubmitInvoice(parsed);
    };

    // Envío real de la factura (crear/editar), una vez validados los productos (y con PIN si es edición).
    const doSubmitInvoice = async (parsed: InvoiceItemInput[]) => {
        setSaving(true);
        try {
            if (editId) {
                // Edición de una factura existente (no pagada).
                await invoicesService.update(editId, {
                    clientId: clientId || null,
                    email: email.trim() || null,
                    items: parsed,
                    description: description || null,
                    allowPartial,
                    type: invType.trim() || null,
                    createdAt: editingInvoice && invDate !== isoAFecha(editingInvoice.createdAt) ? fechaAIso(invDate) : undefined,
                    dueDate: dueDate || null,
                    projectId: projectId || null,
                    discountType: Number(invDiscValue) > 0 ? invDiscType : null,
                    discountValue: Number(invDiscValue) > 0 ? Number(invDiscValue) : null,
                }).then(r => { if (r?.warning) toast.warning(r.warning); });
                toast.success(t('posx.invoices.updated'));
                resetForm(); navigate('/pos/invoices');
            } else {
                const created = await invoicesService.create({
                    clientId: clientId || undefined,
                    email: email.trim() || undefined,
                    send: sendOnCreate && !!email.trim(),
                    items: parsed,
                    description: description || undefined,
                    allowPartial,
                    type: invType.trim() || null,
                    designOverride: Object.keys(design).length ? design : undefined,
                    createdAt: invDate !== hoyISO() ? fechaAIso(invDate) : undefined,
                    dueDate: dueDate || undefined,
                    initialPayments: abonos.map(a => ({ method: a.method, amount: Number(a.amount) || 0, reference: a.reference.trim() || undefined, paidAt: a.date && a.date !== hoyISO() ? fechaAIso(a.date) : undefined })).filter(a => a.amount > 0),
                    projectId: projectId || undefined,
                    ...(Number(invDiscValue) > 0 ? { discountType: invDiscType, discountValue: Number(invDiscValue) } : {}),
                });
                if (created?.warning) toast.warning(created.warning);
                toast.success(sendOnCreate && email.trim() ? t('posx.invoices.created_sent', { email: email.trim() }) : t('posx.invoices.created'));
                resetForm();
                navigate('/pos/invoices', { state: { shareInvoice: created } }); // la lista abre el link/QR
            }
        } catch (err) {
            toast.error(err instanceof ApiError ? err.message : t('posx.invoices.err_create'));
        } finally { setSaving(false); }
    };

    // ── Flujo de "productos inventados" ────────────────────────────────
    // El usuario aceptó crear el producto de la línea actual → abrir el modal precargado.
    const onConfirmCreateProduct = () => {
        const name = confirmProduct;
        confirmingProductRef.current = true; // marcamos que este cierre viene de "confirmar"
        setConfirmProduct(null);
        if (name) setProductModal({ open: true, initialName: name });
    };
    // onClose del ConfirmationModal: se dispara al confirmar Y al cancelar. Si venimos de
    // confirmar, no hacemos nada; si es una cancelación real, no se puede crear la factura.
    const onCloseConfirmProduct = () => {
        if (confirmingProductRef.current) { confirmingProductRef.current = false; return; }
        setConfirmProduct(null);
        inventedQueueRef.current = [];
        pendingParsedRef.current = null;
        toast.error(t('posx.invoices.err_invalid_product'));
    };
    // Producto creado en el modal → avanzar la cola; si no quedan inventados, enviar la factura.
    const onProductCreated = (created: { name?: string; unitPrice?: number; ivuRate?: number; ivaRate?: number }) => {
        const createdName = (created?.name || '').trim();
        // Tasa de IVU del producto recién creado (0 = exento). El BE la usa por línea.
        const createdRate = created?.ivuRate != null ? created.ivuRate : created?.ivaRate;
        const key = createdName.toLowerCase();
        if (createdName) {
            // Fijar precio (si faltaba) y la tasa en la línea correspondiente.
            setLines(ls => ls.map(l => {
                if (l.name.trim().toLowerCase() !== key) return l;
                const patch: Partial<DraftItem> = { taxRate: createdRate };
                if (created?.unitPrice != null && !(Number(l.unitPrice) > 0)) patch.unitPrice = String(created.unitPrice);
                return { ...l, ...patch };
            }));
            if (pendingParsedRef.current) {
                pendingParsedRef.current = pendingParsedRef.current.map(it => {
                    if (it.name.toLowerCase() !== key) return it;
                    const next: typeof it = { ...it, ...(createdRate != null ? { taxRate: createdRate } : {}) };
                    if (created?.unitPrice != null && !(it.unitPrice > 0)) next.unitPrice = created.unitPrice;
                    return next;
                });
            }
        }
        // Quitar de la cola el nombre recién creado (por si acaso, todos los que ahora existen).
        const queue = inventedQueueRef.current.filter(n =>
            n.trim().toLowerCase() !== createdName.toLowerCase()
        );
        inventedQueueRef.current = queue;
        if (queue.length > 0) {
            setConfirmProduct(queue[0]);
        } else {
            const parsed = pendingParsedRef.current;
            pendingParsedRef.current = null;
            if (parsed) submitInvoice(parsed);
        }
    };

    // Envío por correo (con fallback: pide el correo si el cliente no tiene). Compartido con Proyectos.
    const sendByEmail = emailSender.send;

    // Abre el modal de abono (reemplaza los prompts nativos).
    const markPaid = (inv: Invoice) => setPayFor(inv);

    // Datos del negocio para el encabezado del PDF (del recibo configurado).
    const pdfBiz: InvoicePdfBusiness = useMemo(() => invoicePdfBusinessFromSettings(settings), [settings]);

    // URL blob para la vista previa del PDF (generado en el navegador). Se revoca al cambiar/cerrar.
    useEffect(() => {
        if (!pdfInvoice) { setPdfUrl(''); return; }
        let url = '';
        let cancelled = false;
        invoicePdfBlobUrl(pdfInvoice, pdfBiz)
            .then(u => { if (cancelled) { try { URL.revokeObjectURL(u); } catch { /* noop */ } return; } url = u; setPdfUrl(u); })
            .catch(() => { if (!cancelled) { setPdfUrl(''); toast.error('No se pudo generar el PDF.'); } });
        return () => { cancelled = true; if (url) { try { URL.revokeObjectURL(url); } catch { /* noop */ } } };
    }, [pdfInvoice, pdfBiz]);

    // Factura en edición (para mostrar/editar sus abonos). Se recalcula tras cada load().
    const editingInvoice = editId ? items.find(i => i.id === editId) || null : null;

    const startEditPay = (p: InvoicePaymentRecord) => {
        setEditingPayId(p.id);
        setPayDraft({ amount: String(p.amount), method: p.method || '', reference: p.reference || '', date: isoAFecha(p.paidAt) });
    };
    // Guardar edición de abono → pide PIN antes.
    const saveEditPay = () => {
        if (!editId || !editingPayId) return;
        if (!(Number(payDraft.amount) > 0)) { toast.error(t('posx.invoices.err_amount')); return; }
        setPinValue(''); setPinErr(''); setPinAction('payEdit');
    };
    const doSaveEditPay = async () => {
        if (!editId || !editingPayId) return;
        try {
            await invoicesService.updatePayment(editId, editingPayId, { amount: Number(payDraft.amount), method: payDraft.method || null, reference: payDraft.reference.trim() || null, paidAt: payDraft.date && payDraft.date !== isoAFecha(editingInvoice?.payments?.find(p => p.id === editingPayId)?.paidAt) ? fechaAIso(payDraft.date) : undefined });
            setEditingPayId(null);
            await load();
            toast.success(t('posx.invoices.payment_updated'));
        } catch (err) { toast.error(err instanceof ApiError ? err.message : t('posx.invoices.err_payment')); }
    };
    // Eliminar abono → pide PIN antes.
    const requestDeletePay = (p: InvoicePaymentRecord) => {
        setPinPayTarget(p); setPinValue(''); setPinErr(''); setPinAction('payDelete');
    };
    const doDeletePay = async (p: InvoicePaymentRecord) => {
        if (!editId) return;
        try {
            await invoicesService.deletePayment(editId, p.id);
            await load();
            toast.success(t('posx.invoices.payment_deleted'));
        } catch (err) { toast.error(err instanceof ApiError ? err.message : t('posx.invoices.err_payment')); }
    };

    // Verifica el PIN de supervisor y ejecuta la acción sensible pendiente.
    const submitPin = async () => {
        if (!pinValue.trim()) { setPinErr(t('cmpx.discount.err_pin')); return; }
        setPinBusy(true); setPinErr(''); setPinNoSetup(false);
        try {
            await authService.verifySupervisorPin(pinValue.trim());
            const action = pinAction;
            const parsed = pinParsed;
            const payTarget = pinPayTarget;
            setPinAction(null); setPinValue(''); setPinParsed(null); setPinPayTarget(null);
            if (action === 'invoice' && parsed) await doSubmitInvoice(parsed);
            else if (action === 'payEdit') await doSaveEditPay();
            else if (action === 'payDelete' && payTarget) await doDeletePay(payTarget);
        } catch (err) {
            const noSetup = err instanceof ApiError && (err as any).code === 'NO_SUPERVISOR_PIN';
            setPinNoSetup(noSetup);
            setPinErr(err instanceof ApiError ? err.message : t('cmpx.return.err_pin_incorrect'));
        } finally { setPinBusy(false); }
    };

    // Elimina la factura tras confirmar en el modal.
    const confirmDelete = async () => {
        if (!toDelete) return;
        setDeleting(true);
        try {
            await invoicesService.remove(toDelete.id);
            toast.success(t('posx.invoices.deleted_ok'));
            setToDelete(null);
            load();
        } catch (err) { toast.error(err instanceof ApiError ? err.message : t('posx.invoices.err_delete')); }
        finally { setDeleting(false); }
    };

    const copyLink = (inv: Invoice) => copyInvoiceLink(inv, t);

    // Filtrado (cliente/número/descripción, estado, rango de fechas, rango de montos, solo con saldo).
    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        const min = parseFloat(minAmount); const max = parseFloat(maxAmount);
        // Al ver eliminadas no hay barra de período: no se filtra por fecha.
        const from = !showDeleted && dateFrom ? new Date(dateFrom + 'T00:00:00').getTime() : null;
        const to = !showDeleted && dateTo ? new Date(dateTo + 'T23:59:59').getTime() : null;
        return items.filter(inv => {
            if (statusF !== 'all' && inv.status !== statusF) return false;
            if (cashierF !== 'all' && (inv.cashierName || '') !== cashierF) return false;
            if (typeF !== 'all' && (inv.type || '') !== typeF) return false;
            if (projectF === 'none' && inv.projectId) return false;
            if (projectF !== 'all' && projectF !== 'none' && inv.projectId !== projectF) return false;
            const bal = (inv.total || 0) - (inv.amountPaid || 0);
            if (onlyBalance && bal <= 0.001) return false;
            if (!isNaN(min) && (inv.total || 0) < min) return false;
            if (!isNaN(max) && (inv.total || 0) > max) return false;
            const ts = new Date(inv.createdAt).getTime();
            if (from && ts < from) return false;
            if (to && ts > to) return false;
            if (q) {
                const hay = `${inv.number ?? ''} ${inv.clientName ?? ''} ${inv.clientEmail ?? ''} ${inv.description ?? ''} ${inv.type ?? ''} ${inv.cashierName ?? ''} ${inv.projectName ?? ''} ${inv.projectKey ?? ''}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        }).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }, [items, search, statusF, cashierF, typeF, projectF, dateFrom, dateTo, minAmount, maxAmount, onlyBalance, showDeleted]);
    // Las fechas las maneja el período del encabezado (no cuentan como "más filtros").
    const hasActiveFilters = !!(statusF !== 'all' || cashierF !== 'all' || typeF !== 'all' || projectF !== 'all' || minAmount || maxAmount || onlyBalance);
    const clearFilters = () => { setStatusF('all'); setCashierF('all'); setTypeF('all'); setProjectF('all'); setMinAmount(''); setMaxAmount(''); setOnlyBalance(false); };
    const activeItems = useMemo(() => items.filter(i => !i.deletedAt), [items]);
    const cashierOptions = useMemo(() => [...new Set(items.map(i => i.cashierName).filter(Boolean))] as string[], [items]);
    const typeOptions = useMemo(() => [...new Set(items.map(i => i.type).filter(Boolean))] as string[], [items]);
    // Proyectos presentes en las facturas cargadas (para el filtro).
    const projectOptions = useMemo(() => {
        const m = new Map<string, string>();
        for (const i of items) if (i.projectId) m.set(i.projectId, `${i.projectKey ? `[${String(i.projectKey).toUpperCase()}] ` : ''}${i.projectName || i.projectId}`);
        return [...m.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
    }, [items]);

    const columns: TableColumn<Invoice>[] = useMemo(() => [
        {
            header: t('common.status'), sortValue: inv => inv.status, filterType: 'none',
            accessor: (inv) => { const s = STATUS[inv.status] || STATUS.pending; return <span className={`text-xs px-2 py-0.5 rounded-full whitespace-nowrap ${s.cls}`}>{s.label}</span>; },
        },
        { header: '#', sortValue: inv => inv.number ?? 0, accessor: (inv) => <span className="font-semibold">{inv.number ? `#${inv.number}` : '—'}</span> },
        { header: t('common.name'), sortValue: inv => inv.clientName || '', accessor: (inv) => inv.clientName ? <ClientNameLink clientId={inv.clientId} name={inv.clientName} /> : <span className="text-neutral-400">—</span> },
        { header: t('common.email'), sortValue: inv => inv.clientEmail || '', accessor: (inv) => inv.clientEmail || <span className="text-neutral-400">—</span> },
        { header: t('posx.invoices.cashier_label'), sortValue: inv => inv.cashierName || '', accessor: (inv) => inv.cashierName ? <EmployeeNameLink userId={inv.createdByUserId} name={inv.cashierName} /> : <span className="text-neutral-400">—</span> },
        {
            header: t('posx.invoices.project_label'), sortValue: inv => inv.projectName || '',
            accessor: (inv) => inv.projectId
                ? <button type="button" onClick={(e) => { e.stopPropagation(); navigate(`/pm/projects/${inv.projectId}?tab=details&sub=billing`); }} className="text-xs px-2 py-0.5 rounded-full bg-primary/10 text-primary hover:underline max-w-[180px] truncate" title={inv.projectName || ''}>{inv.projectKey ? <span className="font-semibold">{String(inv.projectKey).toUpperCase()} · </span> : null}{inv.projectName || t('posx.invoices.project_linked')}</button>
                : <span className="text-neutral-400">—</span>,
        },
        { header: t('posx.invoices.type_label'), sortValue: inv => inv.type || '', accessor: (inv) => inv.type ? <span className="text-xs px-2 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-700 text-neutral-500 dark:text-neutral-200">{inv.type}</span> : <span className="text-neutral-400">—</span> },
        { header: t('common.total'), sortValue: inv => inv.total, className: 'text-right', accessor: (inv) => <span className="font-medium tabular-nums">{money(inv.total)}</span> },
        {
            header: t('posx.invoices.paid_label'), sortValue: inv => inv.amountPaid || 0, className: 'text-right',
            accessor: (inv) => { const paid = inv.amountPaid || 0; return <span className={`tabular-nums ${paid > 0.001 ? 'text-green-600 dark:text-green-400 font-semibold' : 'text-neutral-400'}`}>{money(paid)}</span>; },
        },
        {
            header: t('pos.receivable.col.balance'), sortValue: inv => (inv.total || 0) - (inv.amountPaid || 0), className: 'text-right',
            accessor: (inv) => { const bal = (inv.total || 0) - (inv.amountPaid || 0); return <span className={`tabular-nums ${bal > 0.001 ? 'text-red-600 dark:text-red-400 font-semibold' : 'text-neutral-400'}`}>{money(Math.max(0, bal))}</span>; },
        },
        { header: t('common.date'), sortValue: inv => inv.createdAt, accessor: (inv) => <span className="text-sm text-neutral-600 dark:text-neutral-300 whitespace-nowrap">{new Date(inv.createdAt).toLocaleDateString()}</span> },
    ] as TableColumn<Invoice>[], [t, items, navigate]);

    // Una factura es editable si está pendiente/parcial; las PAGADAS solo si el negocio activó el
    // permiso en Administración (allowEditPaidInvoices). Las canceladas nunca.
    const canEdit = (inv: Invoice) =>
        inv.status === 'pending' || inv.status === 'partial' ||
        (inv.status === 'paid' && !!settings.allowEditPaidInvoices);

    const onRowClick = (inv: Invoice) => {
        if (canEdit(inv)) openEdit(inv);
        else setShare(inv); // canceladas (o pagadas sin permiso): mostrar link/QR (no editables)
    };

    return (
        <div>
            {isEditor ? (
                <div className="mb-4">
                    <button type="button" onClick={() => navigate('/pos/invoices')} className="inline-flex items-center gap-1 text-sm text-neutral-500 dark:text-neutral-400 hover:text-primary mb-1">
                        <span aria-hidden>←</span> Volver a facturas
                    </button>
                    <h1 className="text-2xl font-semibold text-neutral-700 dark:text-neutral-200">
                        {mode === 'edit' ? t('posx.invoices.edit_invoice') : t('posx.invoices.new_invoice')}
                        {mode === 'edit' && editingInvoice?.number != null && <span> #{editingInvoice.number}</span>}
                    </h1>
                    {duplicatedFrom && (
                        <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
                            Copia de la factura{duplicatedFrom.number != null ? ` #${duplicatedFrom.number}` : ''}{duplicatedFrom.clientName ? ` (${duplicatedFrom.clientName})` : ''}, con fecha de hoy. Revisa los datos antes de crearla.
                        </p>
                    )}
                </div>
            ) : (<>
            <div className="flex justify-between items-center mb-2">
                <h1 className="text-2xl font-semibold text-neutral-700 dark:text-neutral-200">{t('posx.invoices.title')}</h1>
                <div className="flex items-center gap-2">
                    {/* Reportes de facturas (facturado, cobrado, por cobrar; por cliente/proyecto/estado…) */}
                    {!showDeleted && overdueInvoices.length > 0 && (
                        <button onClick={() => setRemindFor(overdueInvoices)} className={`${BUTTON_SECONDARY_SM_CLASSES} text-red-600 dark:text-red-400`} title="Enviar un correo de recordatorio a los clientes con facturas vencidas">
                            Recordar vencidas ({overdueInvoices.length})
                        </button>
                    )}
                    <button onClick={() => navigate('/pos/reports?section=invoices')} className={BUTTON_SECONDARY_SM_CLASSES}>Reportes</button>
                    <button onClick={() => setShowDeleted(s => !s)} className={`${BUTTON_SECONDARY_SM_CLASSES} ${showDeleted ? 'ring-1 ring-primary text-primary' : ''}`}>{showDeleted ? t('common.show_active') : t('common.show_deleted')}</button>
                    {!showDeleted && <button onClick={() => navigate('/pos/invoices/new')} className={BUTTON_PRIMARY_SM_CLASSES}>{t('posx.invoices.new_invoice_btn')}</button>}
                </div>
            </div>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-4">{t('posx.invoices.intro')}</p>
            </>)}

            {isEditor && (
                <div className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg p-4 mb-4 space-y-3">
                    {mode === 'edit' && editId !== routeInvoiceId ? <LoadingSkeleton variant="list" rows={6} /> : !formHidden && (<>
                    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(440px,42%)] gap-6 items-start">
                    {/* ── Formulario por pasos (sin tarjetas, mismo estilo) ── */}
                    <div className="space-y-6 min-w-0">
                    <section className="space-y-3">
                        <StepTitle n={1} title="Cliente" />
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-w-3xl">
                        <div>
                            <label className="block text-sm text-neutral-600 dark:text-neutral-300 mb-1">{t('posx.invoices.client_optional')}</label>
                            <div className="relative">
                                <input
                                    type="text"
                                    value={clientQuery}
                                    onChange={e => { setClientQuery(e.target.value); setClientOpen(true); if (!e.target.value.trim()) setClientId(''); }}
                                    onFocus={() => setClientOpen(true)}
                                    onBlur={() => setTimeout(() => setClientOpen(false), 150)}
                                    placeholder={t('posx.invoices.no_client')}
                                    className={`${FIELD} w-full`}
                                    autoComplete="off"
                                />
                                {clientOpen && (
                                    <ul className="absolute z-30 w-full mt-1 bg-white dark:bg-neutral-700 border border-neutral-200 dark:border-neutral-600 rounded-md shadow-lg max-h-56 overflow-y-auto">
                                        <li onMouseDown={() => { onSelectClient(''); setClientQuery(''); setClientOpen(false); }} className="px-3 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-600 cursor-pointer text-sm text-neutral-500">{t('posx.invoices.no_client')}</li>
                                        {clients.filter(c => !c.isDefault && `${c.name} ${c.lastName} ${c.companyName || ''} ${c.email || ''}`.toLowerCase().includes(clientQuery.trim().toLowerCase())).slice(0, 50).map(c => (
                                            <li key={c.id} onMouseDown={() => { onSelectClient(c.id); setClientQuery(`${c.name} ${c.lastName || ''}`.trim()); setClientOpen(false); }} className="px-3 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-600 cursor-pointer text-sm">
                                                {c.name} {c.lastName} {c.email ? <span className="text-neutral-400">· {c.email}</span> : ''}
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                        </div>
                        <div>
                            <label className="block text-sm text-neutral-600 dark:text-neutral-300 mb-1">{t('posx.invoices.client_email_label')}</label>
                            <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="cliente@correo.com" className={`${FIELD} w-full`} />
                        </div>
                        </div>
                    </section>

                    <section className="space-y-3 border-t border-neutral-100 dark:border-neutral-700 pt-5">
                        <StepTitle n={2} title="Detalles" />
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-3xl">
                        <div>
                            <label className="block text-sm text-neutral-600 dark:text-neutral-300 mb-1">{t('posx.invoices.invoice_date')}</label>
                            <input type="date" value={invDate} max={hoyISO()} onChange={e => setInvDate(e.target.value)} className={`${FIELD} w-full`} title={t('posx.invoices.invoice_date_hint')} />
                        </div>
                        <div>
                            <label className="block text-sm text-neutral-600 dark:text-neutral-300 mb-1">Vencimiento <span className="text-neutral-400">(opcional)</span></label>
                            <input type="date" value={dueDate} min={invDate} onChange={e => setDueDate(e.target.value)} className={`${FIELD} w-full`} title="Fecha de vencimiento de la factura" />
                        </div>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-w-3xl">
                        <div>
                            <label className="block text-sm text-neutral-600 dark:text-neutral-300 mb-1">{t('posx.invoices.type_label')}</label>
                            <InvoiceTypeSelect value={invType} onChange={setInvType} />
                        </div>
                        <div>
                            <label className="block text-sm text-neutral-600 dark:text-neutral-300 mb-1">{t('posx.invoices.project_label')} <span className="text-neutral-400">{t('cmp.onb.optional')}</span></label>
                            <ProjectSelectForClient clientId={clientId} value={projectId} currentLabel={editingInvoice?.projectName} onChange={(pid, pClient) => {
                                // Sin cliente: el proyecto trae su cliente (se completa el nombre y el correo).
                                if (!clientId && pClient) {
                                    onSelectClient(pClient);
                                    const c = clients.find(x => x.id === pClient);
                                    if (c) setClientQuery(`${c.name} ${c.lastName || ''}`.trim());
                                }
                                setProjectId(pid);
                            }} />
                        </div>
                        </div>
                        <div className="max-w-3xl">
                        <div>
                            <label className="block text-sm text-neutral-600 dark:text-neutral-300 mb-1">{t('posx.invoices.desc_note_label')}</label>
                            <input type="text" value={description} onChange={e => setDescription(e.target.value)} placeholder={t('posx.invoices.desc_placeholder')} className={`${FIELD} w-full`} />
                        </div>
                        </div>
                    </section>

                    <section className="space-y-3 border-t border-neutral-100 dark:border-neutral-700 pt-5">
                        <StepTitle n={3} title="Artículos y servicios" />
                    <div className="space-y-2">
                                                {lines.map((l, i) => (
                            <div key={i} className="flex flex-col gap-1 border-b border-neutral-100 dark:border-neutral-700/60 pb-2">
                              <div className="flex gap-2 items-center">
                                <div className="relative flex-1">
                                    <input
                                        type="text"
                                        value={l.name}
                                        onChange={e => { setLine(i, { name: e.target.value, taxRate: undefined }); setOpenLine(i); }}
                                        onFocus={() => setOpenLine(i)}
                                        onBlur={() => setTimeout(() => setOpenLine(o => (o === i ? null : o)), 150)}
                                        placeholder={t('posx.invoices.item_desc_placeholder')}
                                        className={`${FIELD} w-full`}
                                        autoComplete="off"
                                    />
                                    {openLine === i && l.name.trim() && (() => {
                                        const q = l.name.trim().toLowerCase();
                                        const matches = (products || []).filter(p =>
                                            `${p.name} ${(p.skus || []).join(' ')}`.toLowerCase().includes(q)
                                        ).slice(0, 30);
                                        if (matches.length === 0) return null;
                                        return (
                                            <ul className="absolute z-30 left-0 min-w-full w-[40rem] max-w-[calc(100vw-3rem)] mt-1 bg-white dark:bg-neutral-700 border border-neutral-200 dark:border-neutral-600 rounded-md shadow-lg max-h-80 overflow-y-auto">
                                                {matches.map(p => (
                                                    <li
                                                        key={p.id}
                                                        onMouseDown={() => { setLine(i, { name: p.name, unit: (p as any).saleUnit || undefined, unitPrice: String(p.unitPrice ?? ''), taxRate: prodRate(p), ...((!l.description || !l.description.trim()) && plainDesc((p as any).description) ? { description: plainDesc((p as any).description) } : {}) }); setOpenLine(null); }}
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
                                <input type="number" value={l.quantity} onChange={e => setLine(i, { quantity: e.target.value })} placeholder={t('posx.invoices.qty_placeholder')} className={`${FIELD} w-20 flex-shrink-0`} />
                                <select value={l.unit || ''} onChange={e => setLine(i, { unit: e.target.value || undefined })} title="Unidad" aria-label="Unidad" className={`${FIELD} w-16 flex-shrink-0 !px-1`}>
                                    <option value="">u</option>
                                    {[...new Set([...enabledUnits(settings), ...(l.unit ? [l.unit] : [])])].map(u => <option key={u} value={u}>{u}</option>)}
                                </select>
                                <div className="w-32 flex-shrink-0"><MoneyInput value={l.unitPrice} onChange={v => setLine(i, { unitPrice: v })} placeholder={t('posx.invoices.price_placeholder')} className={FIELD_MONEY} /></div>
                                {/* Descuento de la línea: % o $ */}
                                <div className="flex flex-shrink-0 w-28" title="Descuento de esta línea">
                                    <input type="number" min={0} max={l.discountType === 'amount' ? undefined : 100} value={l.discount || ''} onChange={e => setLine(i, { discount: clampDisc(e.target.value, l.discountType, (Number(l.quantity) || 0) * (Number(l.unitPrice) || 0)) })} placeholder="Desc." className={`${FIELD} w-full !rounded-r-none`} />
                                    <button type="button" onClick={() => { const nt: DiscountType = l.discountType === 'amount' ? 'percent' : 'amount'; setLine(i, { discountType: nt, discount: clampDisc(l.discount || '', nt, (Number(l.quantity) || 0) * (Number(l.unitPrice) || 0)) }); }}
                                        className="h-11 w-10 flex-shrink-0 rounded-r-md border border-l-0 border-neutral-300 dark:border-neutral-600 bg-neutral-50 dark:bg-neutral-900 text-sm font-semibold text-primary"
                                        title="Cambiar entre porcentaje y monto">{l.discountType === 'amount' ? '$' : '%'}</button>
                                </div>
                                {/* Total de la línea (con su descuento): no se encoge. */}
                                <span className="min-w-[6rem] flex-shrink-0 whitespace-nowrap text-right text-sm text-neutral-500 tabular-nums">
                                    {(() => { const it = { quantity: Number(l.quantity) || 0, unitPrice: Number(l.unitPrice) || 0, discount: Number(l.discount) || 0, discountType: l.discountType || 'percent' as DiscountType }; const ld = lineDiscount(it); return (<>{ld > 0 && <span className="block text-[11px] text-neutral-400 line-through">{money(it.quantity * it.unitPrice)}</span>}{money(it.quantity * it.unitPrice - ld)}</>); })()}
                                </span>
                                <button onClick={() => removeLine(i)} className="flex-shrink-0 text-red-500 hover:text-red-700 px-1" title={t('posx.invoices.remove')}>✕</button>
                              </div>
                              {/* Descripción opcional por línea (sale debajo del nombre si está activado en Config. Factura). */}
                              <input type="text" value={l.description || ''} onChange={e => setLine(i, { description: e.target.value })} placeholder={t('cmpx.invoice.item_line_description_ph')} className={`${FIELD} w-full !text-xs`} />
                            </div>
                        ))}
                        <div className="flex items-center gap-4">
                            <button onClick={addLine} className="text-sm text-primary hover:underline">{t('posx.invoices.add_item')}</button>
                            <button
                                type="button"
                                onClick={() => setProductModal({ open: true, initialName: '' })}
                                className="text-sm text-primary hover:underline"
                            >
                                + {t('posx.invoices.create_product')}
                            </button>
                        </div>
                    </div>
                        <div className="max-w-sm ml-auto">
                    <div className="border-t border-neutral-100 dark:border-neutral-700 pt-3 space-y-1">
                        <div className="flex items-center justify-between text-sm">
                            <span className="text-neutral-500 dark:text-neutral-400">{t('posx.invoices.subtotal')}</span>
                            <span className="text-neutral-700 dark:text-neutral-200 tabular-nums">{money(draftTotal)}</span>
                        </div>
                        {/* Descuento a toda la factura */}
                        <div className="flex items-center justify-between gap-2 text-sm">
                            <span className="text-neutral-500 dark:text-neutral-400">Descuento</span>
                            <div className="flex items-center gap-2">
                                <div className="flex">
                                    <input type="number" min={0} max={invDiscType === 'amount' ? undefined : 100} value={invDiscValue} onChange={e => setInvDiscValue(clampDisc(e.target.value, invDiscType, tot.linesSubtotal))} placeholder="0" className={`${INPUT_SM_CLASSES} w-20 text-right !rounded-r-none`} />
                                    <button type="button" onClick={() => { const nt: DiscountType = invDiscType === 'amount' ? 'percent' : 'amount'; setInvDiscType(nt); setInvDiscValue(v => clampDisc(v, nt, tot.linesSubtotal)); }}
                                        className="h-9 w-9 rounded-r-md border border-l-0 border-neutral-300 dark:border-neutral-600 bg-neutral-50 dark:bg-neutral-900 text-sm font-semibold text-primary"
                                        title="Cambiar entre porcentaje y monto">{invDiscType === 'amount' ? '$' : '%'}</button>
                                </div>
                                <span className="text-green-600 dark:text-green-400 tabular-nums min-w-[4.5rem] text-right">{tot.invoiceDiscount > 0 ? `−${money(tot.invoiceDiscount)}` : money(0)}</span>
                            </div>
                        </div>
                        {(() => {
                            // Desglose IVU Estatal / Municipal cuando está activado el breakdown.
                            // Con tasas por ubicación (fuera de PR) no se reparte en Estatal/Municipal.
                            const sp = bd && !usesLocation(lines) ? splitTax(previewTax, stateR, municipalR) : null;
                            if (sp && sp.municipal > 0) {
                                return (
                                    <>
                                        <div className="flex items-center justify-between text-sm">
                                            <span className="text-neutral-500 dark:text-neutral-400">{t('posx.cashier.sut_state')}</span>
                                            <span className="text-neutral-700 dark:text-neutral-200 tabular-nums">{money(sp.state)}</span>
                                        </div>
                                        <div className="flex items-center justify-between text-sm">
                                            <span className="text-neutral-500 dark:text-neutral-400">{t('posx.cashier.sut_municipal')}</span>
                                            <span className="text-neutral-700 dark:text-neutral-200 tabular-nums">{money(sp.municipal)}</span>
                                        </div>
                                    </>
                                );
                            }
                            return (
                                <div className="flex items-center justify-between text-sm">
                                    <span className="text-neutral-500 dark:text-neutral-400">{t('posx.invoices.tax_ivu')}{settings.taxExempt && <span className="ml-1 text-xs text-amber-700 dark:text-amber-400">(negocio exento)</span>}</span>
                                    <span className="text-neutral-700 dark:text-neutral-200 tabular-nums">{money(previewTax)}</span>
                                </div>
                            );
                        })()}
                        <div className="flex items-center justify-between pt-1 border-t border-neutral-100 dark:border-neutral-700">
                            <span className="text-sm font-semibold text-neutral-700 dark:text-neutral-200">{t('posx.invoices.total')}</span>
                            <span className="text-lg font-bold text-neutral-800 dark:text-neutral-100 tabular-nums">{money(tot.total)}</span>
                        </div>
                    </div>
                    {!editId && abonosTotal > 0 && (
                        <div className="flex items-center justify-between text-sm">
                            <span className="text-green-600 dark:text-green-400">{t('posx.invoices.abonos_paid')}</span>
                            <span className="font-medium text-green-600 dark:text-green-400">−{money(abonosTotal)}</span>
                        </div>
                    )}
                        </div>
                    </section>

                    <section className="space-y-3 border-t border-neutral-100 dark:border-neutral-700 pt-5">
                        <StepTitle n={4} title="Cobro" />
                        <div className="space-y-2">
                            {/* Al editar: solo informativo (marcado si ya se envió); guardar los cambios no reenvía el correo. */}
                            {editId ? (
                            <label className="flex items-center gap-2 text-sm text-neutral-500 dark:text-neutral-400 cursor-not-allowed">
                                <input type="checkbox" checked={!!editingInvoice?.sentAt} disabled readOnly className="h-4 w-4" />
                                {t('posx.invoices.send_on_create')}
                                <span className="text-xs">{editingInvoice?.sentAt ? '(ya se envió; no se volverá a enviar al guardar)' : '(no se envió; para enviarla usa «Enviar por correo» en la lista)'}</span>
                            </label>
                            ) : (
                            <label className="flex items-center gap-2 text-sm text-neutral-700 dark:text-neutral-200">
                                <input type="checkbox" checked={sendOnCreate} onChange={e => setSendOnCreate(e.target.checked)} className="h-4 w-4" />
                                {t('posx.invoices.send_on_create')}
                            </label>
                            )}
                            <label className="flex items-center gap-2 text-sm text-neutral-700 dark:text-neutral-200">
                                <input type="checkbox" checked={allowPartial} onChange={e => setAllowPartial(e.target.checked)} className="h-4 w-4" />
                                {t('posx.invoices.allow_partial')}
                            </label>
                        </div>
                    {/* Abonos ya realizados (opcional): la persona ya pagó parte/total al crear la factura */}
                    {!editId && (
                        <div className="space-y-2">
                            <div className="flex items-center justify-between">
                                <span className="text-sm font-medium text-neutral-700 dark:text-neutral-200">{t('posx.invoices.abonos_title')}</span>
                                {abonosTotal > 0 && <span className="text-xs text-green-600 dark:text-green-400">{t('posx.invoices.abonos_paid')}: {money(abonosTotal)}</span>}
                            </div>
                            {abonos.map((a, i) => (
                                <div key={i} className="flex gap-2 items-start">
                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 flex-1">
                                        <select value={a.method} onChange={e => setAbono(i, { method: e.target.value })} className={`${FIELD} w-full`}>
                                            {PAY_METHODS.map(m => <option key={m} value={m}>{m}</option>)}
                                        </select>
                                        <MoneyInput value={a.amount} onChange={v => setAbono(i, { amount: v })} placeholder={t('posx.invoices.amount_placeholder')} className={`${FIELD_MONEY} w-full`} />
                                        <input type="date" value={a.date} max={hoyISO()} onChange={e => setAbono(i, { date: e.target.value })} className={`${FIELD} w-full`} title={t('posx.invoices.abonos_date')} />
                                        <input type="text" value={a.reference} onChange={e => setAbono(i, { reference: e.target.value })} placeholder={t('posx.invoices.abonos_ref')} className={`${FIELD} w-full`} />
                                    </div>
                                    <button onClick={() => removeAbono(i)} className="text-red-500 hover:text-red-700 px-1 mt-1.5 flex-shrink-0" title={t('posx.invoices.remove')}>✕</button>
                                </div>
                            ))}
                            <button onClick={addAbono} className="text-sm text-primary hover:underline">{t('posx.invoices.abonos_add')}</button>
                        </div>
                    )}
                    {/* Pagos realizados (modo edición): ver, editar y eliminar los abonos ya registrados. */}
                    {editId && editingInvoice && (
                        <div className="space-y-2">
                            <div className="flex items-center justify-between">
                                <span className="text-sm font-medium text-neutral-700 dark:text-neutral-200">{t('posx.invoices.payments_made') || 'Pagos realizados'}</span>
                                <span className="text-xs text-neutral-500 dark:text-neutral-400">
                                    {t('posx.invoices.paid_label')}: <span className="text-green-600 dark:text-green-400 font-semibold">{money(editingInvoice.amountPaid || 0)}</span>
                                    {' · '}{t('pos.receivable.col.balance')}: <span className="text-red-600 dark:text-red-400 font-semibold">{money(Math.max(0, (editingInvoice.total || 0) - (editingInvoice.amountPaid || 0)))}</span>
                                </span>
                            </div>
                            {(!editingInvoice.payments || editingInvoice.payments.length === 0) ? (
                                <p className="text-xs text-neutral-400 dark:text-neutral-500">{t('posx.invoices.no_payments') || 'Sin abonos registrados.'}</p>
                            ) : (
                                <div className="space-y-1.5">
                                    {editingInvoice.payments.map(p => (
                                        editingPayId === p.id ? (
                                            <div key={p.id} className="bg-neutral-50 dark:bg-neutral-900/40 p-2 rounded space-y-2">
                                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                                                    <select value={payDraft.method} onChange={e => setPayDraft(d => ({ ...d, method: e.target.value }))} className={`${INPUT_SM_CLASSES} w-full`}>
                                                        {PAY_METHODS.map(m => <option key={m} value={m}>{m}</option>)}
                                                    </select>
                                                    <MoneyInput value={payDraft.amount} onChange={v => setPayDraft(d => ({ ...d, amount: v }))} placeholder={t('posx.invoices.amount_placeholder')} className={`${INPUT_SM_CLASSES} w-full`} />
                                                    <input type="date" value={payDraft.date} max={hoyISO()} onChange={e => setPayDraft(d => ({ ...d, date: e.target.value }))} className={`${INPUT_SM_CLASSES} w-full`} />
                                                    <input type="text" value={payDraft.reference} onChange={e => setPayDraft(d => ({ ...d, reference: e.target.value }))} placeholder={t('posx.invoices.abonos_ref')} className={`${INPUT_SM_CLASSES} w-full`} />
                                                </div>
                                                <div className="flex justify-end gap-3">
                                                    <button onClick={() => setEditingPayId(null)} className="text-sm text-neutral-500 hover:underline px-1">{t('common.cancel')}</button>
                                                    <button onClick={saveEditPay} className="text-sm text-primary font-medium hover:underline px-1">{t('common.save')}</button>
                                                </div>
                                            </div>
                                        ) : (
                                            <div key={p.id} className="flex gap-2 items-center text-sm">
                                                <span className="font-semibold text-green-600 dark:text-green-400 tabular-nums w-24 text-right">{money(p.amount)}</span>
                                                <span className="text-neutral-500 dark:text-neutral-400 w-32 truncate">{p.method || '—'}</span>
                                                <span className="text-neutral-400 dark:text-neutral-500 flex-1 truncate" title={p.reference || ''}>{shortRef(p.reference)}</span>
                                                <span className="text-xs text-neutral-400 dark:text-neutral-500">{p.paidAt ? new Date(p.paidAt).toLocaleDateString() : ''}</span>
                                                <button onClick={() => startEditPay(p)} className="text-blue-600 dark:text-blue-400 hover:underline px-1">{t('common.edit')}</button>
                                                <button onClick={() => requestDeletePay(p)} className="text-red-500 hover:text-red-700 px-1" title={t('posx.invoices.remove')}>✕</button>
                                            </div>
                                        )
                                    ))}
                                </div>
                            )}
                            <button onClick={() => editingInvoice && markPaid(editingInvoice)} className="text-sm text-primary hover:underline">{t('posx.invoices.abonos_add') || '+ Registrar abono'}</button>
                        </div>
                    )}
                    </section>

                    {!editId && (
                    <section className="space-y-3 border-t border-neutral-100 dark:border-neutral-700 pt-5">
                        <StepTitle n={5} title="Diseño (opcional)" />
                    {/* AVANZADO: personalizar el diseño/textos de ESTA factura (sobre el diseño global) */}
                    {!editId && (
                        <div className="border border-dashed border-neutral-300 dark:border-neutral-600 rounded-lg">
                            <button type="button" onClick={() => setAdvOpen(o => !o)} className="w-full flex items-center justify-between px-3 py-2 text-sm font-medium text-neutral-700 dark:text-neutral-200">
                                <span>⚙️ {t('posx.invoices.advanced')}{Object.keys(design).length > 0 && <span className="ml-2 text-xs text-primary">• {t('posx.invoices.advanced_active')}</span>}</span>
                                <span className="text-neutral-400">{advOpen ? '▲' : '▼'}</span>
                            </button>
                            {advOpen && (
                                <div className="px-3 pb-3 pt-1 space-y-3 border-t border-neutral-100 dark:border-neutral-700">
                                    <p className="text-xs text-neutral-500 dark:text-neutral-400">{t('posx.invoices.advanced_hint')}</p>

                                    {/* Plantillas personalizadas guardadas */}
                                    <div className="flex flex-wrap items-end gap-2 bg-primary/5 border border-primary/20 rounded-lg p-2">
                                        <div className="flex-1 min-w-[180px]">
                                            <label className="block text-[11px] text-neutral-500 mb-1">{t('posx.invoices.tpl_saved_label') || 'Plantillas guardadas'}</label>
                                            <div className="flex items-center gap-1">
                                                <select
                                                    value=""
                                                    onChange={e => { if (e.target.value) applyTemplate(e.target.value); }}
                                                    className={`${INPUT_SM_CLASSES} w-full`}
                                                >
                                                    <option value="">{savedTemplates.length ? (t('posx.invoices.tpl_apply') || 'Aplicar una plantilla…') : (t('posx.invoices.tpl_none') || 'Aún no hay plantillas')}</option>
                                                    {savedTemplates.map(tpl => <option key={tpl.id} value={tpl.id}>{tpl.name}</option>)}
                                                </select>
                                            </div>
                                            {savedTemplates.length > 0 && (
                                                <div className="flex flex-wrap gap-1 mt-1">
                                                    {savedTemplates.map(tpl => (
                                                        <span key={tpl.id} className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-white dark:bg-neutral-700 border border-neutral-200 dark:border-neutral-600">
                                                            {tpl.name}
                                                            <button type="button" onClick={() => deleteTemplate(tpl.id)} className="text-red-400 hover:text-red-600" title={t('common.delete') || 'Eliminar'}>×</button>
                                                        </span>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                        <button type="button" onClick={() => setTplNameOpen(true)} className={`${BUTTON_SECONDARY_SM_CLASSES} whitespace-nowrap`}>
                                            💾 {t('posx.invoices.tpl_save') || 'Guardar como plantilla'}
                                        </button>
                                        <button type="button" onClick={saveAsDefault} className={`${BUTTON_SECONDARY_SM_CLASSES} whitespace-nowrap`} title={t('posx.invoices.tpl_default_hint') || 'Usar este diseño por defecto en todas las facturas nuevas'}>
                                            ⭐ {t('posx.invoices.tpl_default') || 'Guardar como predeterminado'}
                                        </button>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div>
                                            <label className="block text-xs text-neutral-500 mb-1">{t('posx.invoices.adv_title')}</label>
                                            <input type="text" value={design.title ?? ''} onChange={e => setD('title', e.target.value)} placeholder={gDesign.title || 'FACTURA'} className={`${INPUT_SM_CLASSES} w-full`} />
                                        </div>
                                        <div>
                                            <label className="block text-xs text-neutral-500 mb-1">{t('posx.invoices.adv_footer')}</label>
                                            <input type="text" value={design.footerText ?? ''} onChange={e => setD('footerText', e.target.value)} placeholder={gDesign.footerText || '¡Gracias por su preferencia!'} className={`${INPUT_SM_CLASSES} w-full`} />
                                        </div>
                                        <div>
                                            <label className="block text-xs text-neutral-500 mb-1">{t('posx.invoices.adv_template')}</label>
                                            <select value={design.template ?? ''} onChange={e => setD('template', e.target.value)} className={`${INPUT_SM_CLASSES} w-full`}>
                                                <option value="">{t('posx.invoices.adv_default')} ({gDesign.template || 'modern'})</option>
                                                <option value="modern">Moderno</option>
                                                <option value="banner">Banner</option>
                                                <option value="classic">Clásico</option>
                                            </select>
                                        </div>
                                        <div>
                                            <label className="block text-xs text-neutral-500 mb-1">Tamaño del logo: <span className="font-semibold">{design.logoScale ?? gDesign.logoScale ?? 100}%</span></label>
                                            <input type="range" min={50} max={250} step={10} value={design.logoScale ?? gDesign.logoScale ?? 100} onChange={e => setD('logoScale', Number(e.target.value))} className="w-full accent-primary" />
                                        </div>
                                        <div className="flex gap-3">
                                            <div>
                                                <label className="block text-xs text-neutral-500 mb-1">{t('posx.invoices.adv_header_color')}</label>
                                                <input type="color" value={design.headerColor ?? gDesign.headerColor ?? '#4CAF50'} onChange={e => setD('headerColor', e.target.value)} className="h-9 w-14 rounded border border-neutral-300 dark:border-neutral-600" />
                                            </div>
                                            <div>
                                                <label className="block text-xs text-neutral-500 mb-1">{t('posx.invoices.adv_accent_color')}</label>
                                                <input type="color" value={design.accentColor ?? gDesign.accentColor ?? '#7E57C2'} onChange={e => setD('accentColor', e.target.value)} className="h-9 w-14 rounded border border-neutral-300 dark:border-neutral-600" />
                                            </div>
                                        </div>
                                    </div>
                                    {/* Textos editables de ESTA factura */}
                                    <details>
                                        <summary className="text-xs font-medium cursor-pointer text-primary">✏️ {t('posx.invoices.adv_texts')}</summary>
                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-2">
                                            {([
                                                ['clientHeading', 'Datos del Cliente'], ['colProduct', 'Producto'], ['colQty', 'Cant'],
                                                ['colPrice', 'Precio Unit.'], ['colTotal', 'Total'], ['subtotal', 'Subtotal'],
                                                ['tax', 'IVU'], ['total', 'Total'], ['paymentMethod', 'Método de pago'],
                                            ] as [string, string][]).map(([k, def]) => (
                                                <div key={k}>
                                                    <label className="block text-[11px] text-neutral-400 mb-0.5">{def}</label>
                                                    <input type="text" value={design.labels?.[k] ?? ''} onChange={e => setLbl(k, e.target.value)} placeholder={gDesign.labels?.[k] || def} className={`${INPUT_SM_CLASSES} w-full`} />
                                                </div>
                                            ))}
                                        </div>
                                    </details>
                                    {Object.keys(design).length > 0 && (
                                        <button type="button" onClick={() => setDesign({})} className="text-xs text-red-500 hover:underline">{t('posx.invoices.adv_reset')}</button>
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                    </section>
                    )}

                    <div className="flex justify-end gap-2">
                        {editId && editingInvoice && (
                            <>
                                <button type="button" onClick={() => editingInvoice && setPdfInvoice(editingInvoice)} className={BUTTON_SECONDARY_SM_CLASSES}>
                                    {t('posx.invoices.view_pdf')}
                                </button>
                                <button type="button" onClick={() => editingInvoice && downloadInvoicePdf(editingInvoice, pdfBiz)} className={BUTTON_SECONDARY_SM_CLASSES}>
                                    {t('posx.invoices.download_pdf')}
                                </button>
                            </>
                        )}
                        <button onClick={() => { resetForm(); navigate('/pos/invoices'); }} className={BUTTON_SECONDARY_SM_CLASSES}>{t('common.cancel')}</button>
                        <button onClick={create} disabled={saving} className={`${BUTTON_PRIMARY_SM_CLASSES} disabled:opacity-50`}>{saving ? t('posx.invoices.creating') : editId ? t('posx.invoices.save_changes') : t('posx.invoices.create_invoice')}</button>
                    </div>
                    </div>

                    {/* ── Vista previa: a la derecha, acompaña el scroll del formulario ── */}
                    <aside className="xl:sticky xl:top-4 self-start">
                        <div className="flex items-center gap-1 mb-2">
                            {([['invoice', 'Factura'], ['email', 'Correo']] as const).map(([k, label]) => (
                                <button key={k} type="button" onClick={() => setPreviewTab(k)}
                                    className={`px-3 py-1 rounded-full text-xs font-semibold border transition ${previewTab === k ? 'bg-primary text-white border-primary' : 'bg-white dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700 hover:border-primary'}`}>
                                    {label}
                                </button>
                            ))}
                        </div>
                        {previewTab === 'email' ? (
                            <div className="rounded-lg border border-neutral-200 dark:border-neutral-700 overflow-hidden bg-white">
                                <div className="px-3 py-2 border-b border-neutral-200 text-xs text-neutral-600 space-y-0.5 bg-neutral-50">
                                    <div><span className="text-neutral-400">Para:</span> {email.trim() || <span className="italic text-neutral-400">sin correo (agrega uno en el paso 1)</span>}</div>
                                    <div><span className="text-neutral-400">Asunto:</span> <span className="font-medium text-neutral-800">{emailPrev?.subject || '…'}</span></div>
                                    <div className="text-neutral-400">Adjunto: factura en PDF</div>
                                </div>
                                {emailPrev
                                    ? <iframe title="Vista previa del correo" srcDoc={emailPrev.html} sandbox="" className={`w-full h-[480px] border-0 ${emailPrevLoading ? 'opacity-60' : ''}`} />
                                    : <div className="h-40 flex items-center justify-center text-sm text-neutral-400">{emailPrevLoading ? 'Cargando…' : 'No se pudo cargar la vista previa.'}</div>}
                            </div>
                        ) : (
                        <div className="flex justify-center bg-neutral-100 dark:bg-neutral-900/40 rounded-lg p-4">
                                <InvoiceDesignPreview
                                    design={previewMergedDesign}
                                    business={previewBusiness}
                                    clientName={previewClientName}
                                    notes={description}
                                    items={previewItems}
                                    subtotal={draftTotal}
                                    discount={tot.invoiceDiscount}
                                    tax={previewTax}
                                    total={tot.total}
                                    amountPaid={abonosTotal}
                                />
                        </div>
                        )}
                    </aside>
                    </div>
                    </>)}
                </div>
            )}

            {!isEditor && (<>
            {/* Encabezado: período + resumen del estado de la facturación */}
            {!showDeleted && (<>
                <InvoicePeriodBar period={period} onPeriod={setPeriod} from={dateFrom} to={dateTo}
                    onFrom={v => { setDateFrom(v); if (period !== 'custom') { setPeriodState('custom'); localStorage.setItem('invoices.period', 'custom'); } }}
                    onTo={v => { setDateTo(v); if (period !== 'custom') { setPeriodState('custom'); localStorage.setItem('invoices.period', 'custom'); } }} />
                {!loading && activeItems.length > 0 && (
                    <InvoicesSummaryCards items={activeItems} from={dateFrom} to={dateTo}
                        onPick={w => { if (w === 'all') { setStatusF('all'); setOnlyBalance(false); } else if (w === 'paid') { setOnlyBalance(false); setStatusF('paid'); } else { setStatusF('all'); setOnlyBalance(true); } }} />
                )}
            </>)}
            {/* Barra de filtros */}
            {!loading && items.length > 0 && (
                <div className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg p-3 mb-3 space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                        <input
                            type="text"
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                            placeholder={t('posx.invoices.search_ph')}
                            className={`${INPUT_SM_CLASSES} flex-grow min-w-[200px]`}
                        />
                        <select value={statusF} onChange={e => setStatusF(e.target.value as any)} className={INPUT_SM_CLASSES}>
                            <option value="all">{t('posx.invoices.filter.all_status')}</option>
                            <option value="pending">{STATUS.pending.label}</option>
                            <option value="partial">{STATUS.partial.label}</option>
                            <option value="paid">{STATUS.paid.label}</option>
                            <option value="cancelled">{STATUS.cancelled.label}</option>
                        </select>
                        <button type="button" onClick={() => setShowFilters(s => !s)} className={`${BUTTON_SECONDARY_SM_CLASSES} ${(showFilters || hasActiveFilters) ? 'ring-1 ring-primary text-primary' : ''}`}>
                            {t('posx.invoices.filter.more')}{hasActiveFilters ? ' •' : ''}
                        </button>
                        {hasActiveFilters && <button type="button" onClick={clearFilters} className="text-sm text-neutral-500 hover:text-red-500 underline">{t('posx.invoices.filter.clear')}</button>}
                        {markedInvoiceIds.length > 0 && !showDeleted && (
                            <div className="ml-auto flex items-center gap-2">
                                <button type="button" onClick={() => {
                                    const marked = items.filter(i => markedInvoiceIds.includes(i.id));
                                    const ids = [...new Set(marked.map(i => i.clientId || ''))];
                                    if (ids.some(x => !x)) { toast.error('Hay facturas marcadas sin cliente; el estado de cuenta es por cliente.'); return; }
                                    if (ids.length > 1) { toast.error('Marca facturas de un solo cliente para su estado de cuenta.'); return; }
                                    setStatementFor({ clientId: ids[0], clientName: marked[0]?.clientName || undefined, docs: marked.map(i => `i:${i.id}`) });
                                }} className={`${BUTTON_SECONDARY_SM_CLASSES} !text-sm whitespace-nowrap`}>
                                    Estado de cuenta ({markedInvoiceIds.length})
                                </button>
                                <button type="button" onClick={() => setMarkedInvoiceIds([])} className="text-xs text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-200 underline">Desmarcar</button>
                            </div>
                        )}
                    </div>
                    {showFilters && (
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 pt-1 border-t border-neutral-100 dark:border-neutral-700">
                            <div><label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">{t('posx.invoices.filter.cashier')}</label>
                                <select value={cashierF} onChange={e => setCashierF(e.target.value)} className={`${INPUT_SM_CLASSES} w-full`}>
                                    <option value="all">{t('posx.invoices.filter.all_cashiers')}</option>
                                    {cashierOptions.map(c => <option key={c} value={c}>{c}</option>)}
                                </select>
                            </div>
                            <div><label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">{t('posx.invoices.type_label')}</label>
                                <select value={typeF} onChange={e => setTypeF(e.target.value)} className={`${INPUT_SM_CLASSES} w-full`}>
                                    <option value="all">{t('posx.invoices.filter.all_types')}</option>
                                    {typeOptions.map(tp => <option key={tp} value={tp}>{tp}</option>)}
                                </select>
                            </div>
                            <div><label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">{t('posx.invoices.project_label')}</label>
                                <select value={projectF} onChange={e => setProjectF(e.target.value)} className={`${INPUT_SM_CLASSES} w-full`}>
                                    <option value="all">{t('posx.invoices.filter.all_projects')}</option>
                                    <option value="none">{t('posx.invoices.filter.no_project')}</option>
                                    {projectOptions.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                                </select>
                            </div>
                            <div><label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">{t('posx.invoices.filter.min')}</label><input type="number" value={minAmount} onChange={e => setMinAmount(e.target.value)} placeholder="0" className={`${INPUT_SM_CLASSES} w-full`} /></div>
                            <div><label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">{t('posx.invoices.filter.max')}</label><input type="number" value={maxAmount} onChange={e => setMaxAmount(e.target.value)} placeholder="∞" className={`${INPUT_SM_CLASSES} w-full`} /></div>
                            <label className="flex items-end gap-2 text-sm text-neutral-700 dark:text-neutral-200 pb-1"><input type="checkbox" checked={onlyBalance} onChange={e => setOnlyBalance(e.target.checked)} className="h-4 w-4" />{t('posx.invoices.filter.only_balance')}</label>
                        </div>
                    )}
                </div>
            )}

            {loading ? <LoadingSkeleton variant="list" rows={4} /> : items.length === 0 ? (
                <EmptyState title={t('posx.invoices.empty_title')} description={t('posx.invoices.empty_desc')} />
            ) : (
                <DataTable<Invoice>
                    data={filtered}
                    columns={columns}
                    tableId="invoices"
                    onRowClick={showDeleted ? undefined : onRowClick}
                    searchable={false}
                    filterable={false}
                    initialPageSize={25}
                    {...(showDeleted ? {} : { selectedIds: markedInvoiceIds, onSelectionChange: setMarkedInvoiceIds })}
                    actions={(inv) => (
                        showDeleted ? (
                            <button onClick={() => restore(inv)} className="text-xs text-green-600 hover:underline whitespace-nowrap">{t('common.restore')}</button>
                        ) : (
                            <RowActionsMenu items={[
                                { label: 'Ver pagos', onClick: () => setViewPayments(inv), className: 'text-green-600 dark:text-green-400' },
                                { label: 'Ver PDF', onClick: () => setPdfInvoice(inv), className: 'text-primary' },
                                { label: t('posx.invoices.view_link_qr'), onClick: () => setShare(inv), className: 'text-primary' },
                                { label: t('posx.invoices.copy_link'), onClick: () => copyLink(inv) },
                                { label: t('posx.invoices.send_email'), onClick: () => sendByEmail(inv), className: 'text-blue-600 dark:text-blue-400' },
                                { label: 'Estado de cuenta del cliente', onClick: () => inv.clientId && setStatementFor({ clientId: inv.clientId, clientName: inv.clientName || undefined }), hidden: !inv.clientId },
                                { label: t('common.edit'), onClick: () => openEdit(inv), className: 'text-amber-600 dark:text-amber-400', hidden: !canEdit(inv) },
                                { label: 'Duplicar', onClick: () => duplicateInvoice(inv) },
                                { label: 'Enviar recordatorio', onClick: () => setRemindFor([inv]), className: 'text-red-600 dark:text-red-400', hidden: !isOverdue(inv) },
                                { label: t('posx.invoices.register_payment'), onClick: () => markPaid(inv), className: 'text-green-600 dark:text-green-400', hidden: !(inv.status === 'pending' || inv.status === 'partial') },
                                { label: t('common.delete'), onClick: () => setToDelete(inv), className: 'text-red-600 dark:text-red-400' },
                            ]} />
                        )
                    )}
                />
            )}
            </>)}

            <ClientStatementModal
                isOpen={!!statementFor}
                onClose={() => setStatementFor(null)}
                clientId={statementFor?.clientId || null}
                clientName={statementFor?.clientName}
                preselected={statementFor?.docs}
            />
            <ShareModal invoice={share} onClose={() => setShare(null)} />
            <PaymentsModal invoice={viewPayments} onClose={() => setViewPayments(null)} onAddPayment={() => { const inv = viewPayments; setViewPayments(null); if (inv) setPayFor(inv); }} />
            <PayModal invoice={payFor} onClose={() => setPayFor(null)} onDone={load} />

            {/* Preview del PDF de la factura, generado en el navegador (sin depender del backend). */}
            <Modal isOpen={!!pdfInvoice} onClose={() => setPdfInvoice(null)} title={t('posx.invoices.pdf_preview_title')} size="4xl">
                <div className="space-y-2">
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">{t('posx.invoices.pdf_preview_hint')}</p>
                    {pdfUrl && (
                        <iframe
                            title="PDF"
                            src={pdfUrl}
                            className="w-full h-[70vh] rounded-md border border-neutral-200 dark:border-neutral-700 bg-white"
                        />
                    )}
                    <div className="flex justify-end gap-2 pt-1">
                        <button onClick={() => { if (pdfUrl) window.open(pdfUrl, '_blank', 'noopener'); else if (pdfInvoice) openInvoicePdf(pdfInvoice, pdfBiz); }} className={BUTTON_SECONDARY_SM_CLASSES}>{t('posx.invoices.open_new_tab')}</button>
                        <button onClick={() => pdfInvoice && downloadInvoicePdf(pdfInvoice, pdfBiz)} className={BUTTON_SECONDARY_SM_CLASSES}>{t('posx.invoices.download_pdf')}</button>
                        <button onClick={() => setPdfInvoice(null)} className={BUTTON_CLOSE_SM_CLASSES}>{t('common.close')}</button>
                    </div>
                </div>
            </Modal>

            {/* PIN de supervisor para acciones sensibles (editar factura / editar o borrar abono) */}
            <Modal isOpen={!!pinAction} onClose={() => { setPinAction(null); setPinValue(''); setPinErr(''); }} title={t('posx.invoices.pin_title')} size="sm">
                <div className="space-y-3">
                    <p className="text-sm text-neutral-600 dark:text-neutral-300">
                        {pinAction === 'payDelete'
                            ? t('posx.invoices.pin_delete_pay')
                            : pinAction === 'payEdit'
                                ? t('posx.invoices.pin_edit_pay')
                                : t('posx.invoices.pin_edit_invoice')}
                    </p>
                    <div>
                        <label className="block text-sm font-medium mb-1">{t('cmpx.common.supervisor_pin')}</label>
                        <input
                            type="password" inputMode="numeric" autoFocus
                            value={pinValue}
                            onChange={e => { setPinValue(e.target.value); setPinErr(''); }}
                            onKeyDown={e => { if (e.key === 'Enter') submitPin(); }}
                            className={INPUT_SM_CLASSES + ' w-full'}
                            placeholder="••••"
                        />
                        {pinErr && !pinNoSetup && <p className="mt-1 text-xs text-red-500">{pinErr}</p>}
                        {pinNoSetup && (
                            <div className="mt-2 text-xs text-red-500">
                                <p>{t('posx.invoices.pin_not_set') || 'El gerente no tiene un PIN de supervisor configurado.'}</p>
                                <button
                                    type="button"
                                    onClick={() => { setPinAction(null); setPinValue(''); setPinErr(''); setPinNoSetup(false); navigate('/profile#seguridad'); }}
                                    className={`${BUTTON_PRIMARY_SM_CLASSES} mt-2 inline-flex items-center gap-1`}
                                >
                                    {t('posx.invoices.pin_configure') || 'Configurar PIN ahora'} →
                                </button>
                            </div>
                        )}
                        {!pinNoSetup && <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">{t('cmpx.return.pin_hint')}</p>}
                    </div>
                    <div className="flex justify-end gap-2 pt-1">
                        <button onClick={() => { setPinAction(null); setPinValue(''); setPinErr(''); }} className={BUTTON_SECONDARY_SM_CLASSES}>{t('common.cancel')}</button>
                        <button onClick={submitPin} disabled={pinBusy} className={`${BUTTON_PRIMARY_SM_CLASSES} disabled:opacity-50`}>{pinBusy ? t('posx.invoices.verifying') : t('posx.invoices.authorize')}</button>
                    </div>
                </div>
            </Modal>
            {emailSender.modal}
            <InputModal
                isOpen={tplNameOpen}
                title={t('posx.invoices.tpl_save') || 'Guardar como plantilla'}
                label={t('posx.invoices.tpl_name_label') || 'Nombre de la plantilla:'}
                placeholder={t('posx.invoices.tpl_name_ph') || 'Ej. Factura elegante'}
                confirmText={t('common.save') || 'Guardar'}
                cancelText={t('common.cancel') || 'Cancelar'}
                onConfirm={saveTemplate}
                onClose={() => setTplNameOpen(false)}
            />
            <ConfirmationModal
                isOpen={!!remindFor}
                onClose={() => { if (!reminding) setRemindFor(null); }}
                onConfirm={confirmRemind}
                title={remindFor && remindFor.length === 1 ? 'Enviar recordatorio' : 'Recordar facturas vencidas'}
                confirmButtonText={reminding ? 'Enviando…' : 'Enviar'}
                message={remindFor ? (
                    <div className="space-y-2 text-sm">
                        {remindFor.length === 1 ? (
                            <p>Se enviará un correo a {remindFor[0].clientName || 'el cliente'}{remindFor[0].clientEmail ? ` (${remindFor[0].clientEmail})` : ''} recordándole que la factura {remindFor[0].number != null ? `#${remindFor[0].number}` : ''} venció, con el saldo de {money(remindFor[0].total - (remindFor[0].amountPaid || 0))} y el enlace para pagarla.</p>
                        ) : (
                            <p>Se enviará un correo a cada cliente con su factura vencida, el saldo y el enlace para pagarla: <b>{remindFor.length}</b> factura(s) por {money(remindFor.reduce((s, i) => s + (i.total - (i.amountPaid || 0)), 0))} en total.</p>
                        )}
                        {remindFor.some(i => i.reminderSentAt) && (
                            <p className="text-neutral-500 dark:text-neutral-400">
                                {remindFor.length === 1
                                    ? `Último recordatorio: ${new Date(remindFor[0].reminderSentAt as string).toLocaleString()}.`
                                    : 'Las que ya se recordaron en las últimas 20 horas no se vuelven a enviar.'}
                            </p>
                        )}
                        <p className="text-neutral-500 dark:text-neutral-400">El correo lleva el enlace de pago, sin el PDF adjunto.</p>
                    </div>
                ) : ''}
            />
            <ConfirmationModal
                isOpen={!!toDelete}
                onClose={() => { if (!deleting) setToDelete(null); }}
                onConfirm={confirmDelete}
                title={t('posx.invoices.delete_title')}
                confirmButtonText={t('common.delete')}
                message={
                    <div className="space-y-2">
                        <p>{t('posx.invoices.delete_confirm', { num: toDelete?.number ? `#${toDelete.number}` : '', total: money(toDelete?.total || 0) })}</p>
                        {(toDelete?.amountPaid || 0) > 0 ? (
                            <p className="text-sm text-amber-600 dark:text-amber-400">{t('posx.invoices.delete_soft_note', { paid: money(toDelete?.amountPaid || 0) })}</p>
                        ) : (
                            <p className="text-sm text-neutral-500">{t('posx.invoices.delete_irreversible')}</p>
                        )}
                    </div>
                }
            />

            {/* ¿Crear producto inventado? (uno por cada línea sin producto válido) */}
            <ConfirmationModal
                isOpen={!!confirmProduct}
                onClose={onCloseConfirmProduct}
                onConfirm={onConfirmCreateProduct}
                title={t('posx.invoices.create_product_title')}
                confirmButtonText={t('posx.invoices.create_product')}
                message={<p>{t('posx.invoices.create_product_confirm', { name: confirmProduct || '' })}</p>}
            />

            {/* Modal de creación de producto (precargado con el nombre inventado) */}
            <ProductFormModal
                isOpen={productModal.open}
                onClose={() => setProductModal({ open: false, initialName: '' })}
                productToEdit={null}
                storeOwnerIdForNewProduct={currentUser?.id || ADMIN_USER_ID}
                initialName={productModal.initialName}
                onCreated={onProductCreated}
            />
        </div>
    );
};

/** Pantallas propias para crear y editar una factura (con "Volver a facturas"). */
export const InvoiceNewPage: React.FC = () => <InvoicesListPage mode="new" />;
export const InvoiceEditPage: React.FC = () => <InvoicesListPage mode="edit" />;
