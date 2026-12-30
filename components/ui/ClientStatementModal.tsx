import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from '../Modal';
import { clientsService, type ClientStatement, type StatementDocument } from '../../services/clients';
import { ApiError } from '../../services/api';
import { useGlobalSettings } from '../../contexts/GlobalSettingsContext';
import { invoicePdfBusinessFromSettings } from '../pos/InvoiceModals';
import { statementPdfBlobUrl, downloadStatementPdf, statementPdfBase64, statementPeriodLabel } from '../../utils/clientStatementPdf';
import { toast } from '../../hooks/useToast';
import { BUTTON_PRIMARY_SM_CLASSES, BUTTON_SECONDARY_SM_CLASSES, INPUT_SM_CLASSES } from '../../constants';
import { PrinterIcon, EnvelopeIcon, BanknotesIcon } from '../icons';
import { ClientCreditPaymentModal } from './ClientCreditPaymentModal';
import { printPaymentReceipt } from '../../utils/printPaymentReceipt';
import { formatDate } from '../../utils/dateFormat';
import { formatNumber } from '../../utils/numberFormat';

type Mode = 'general' | 'selected';
type Preset = 'all' | 'month' | 'lastMonth' | '3m' | 'year' | 'custom';

const money = (n: number) => `$${formatNumber((Number(n) || 0))}`;
const pad = (n: number) => String(n).padStart(2, '0');
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fmt = (d: string | null) => (d ? formatDate(d) : '—');

function presetRange(p: Preset): { from?: string; to?: string } {
    const now = new Date();
    const y = now.getFullYear(), m = now.getMonth();
    switch (p) {
        case 'month': return { from: dayKey(new Date(y, m, 1)), to: dayKey(now) };
        case 'lastMonth': return { from: dayKey(new Date(y, m - 1, 1)), to: dayKey(new Date(y, m, 0)) };
        case '3m': return { from: dayKey(new Date(y, m - 2, 1)), to: dayKey(now) };
        case 'year': return { from: dayKey(new Date(y, 0, 1)), to: dayKey(now) };
        default: return {};
    }
}

const PRESETS: { id: Preset; label: string }[] = [
    { id: 'all', label: 'Todo' }, { id: 'month', label: 'Este mes' }, { id: 'lastMonth', label: 'Mes pasado' },
    { id: '3m', label: 'Últimos 3 meses' }, { id: 'year', label: 'Este año' }, { id: 'custom', label: 'Rango' },
];

interface Props {
    isOpen: boolean;
    onClose: () => void;
    clientId: string | null;
    clientName?: string;
    /** Documentos ya marcados ('i:<facturaId>' / 's:<ventaId>'). Si vienen, abre en "Documentos seleccionados". */
    preselected?: string[];
}

/**
 * Estado de cuenta del cliente: general (por período, con saldo anterior, movimientos y antigüedad)
 * o de los documentos que se marquen. Se previsualiza como PDF y se descarga o imprime.
 */
export const ClientStatementModal: React.FC<Props> = ({ isOpen, onClose, clientId, clientName, preselected }) => {
    const { settings } = useGlobalSettings();
    const biz = useMemo(() => invoicePdfBusinessFromSettings(settings), [settings]);

    const [mode, setMode] = useState<Mode>('general');
    const [preset, setPreset] = useState<Preset>('all');
    const [customFrom, setCustomFrom] = useState('');
    const [customTo, setCustomTo] = useState('');
    const [allDocs, setAllDocs] = useState<StatementDocument[] | null>(null);
    const [selected, setSelected] = useState<Set<string>>(new Set());
    const [onlyOpen, setOnlyOpen] = useState(true);
    const [statement, setStatement] = useState<ClientStatement | null>(null);
    const [pdfUrl, setPdfUrl] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const iframeRef = useRef<HTMLIFrameElement>(null);
    const reqRef = useRef(0);
    // Abonar sin salir del estado de cuenta. reloadKey vuelve a pedir el estado y la lista de
    // documentos después de cobrar, para que el saldo de la vista previa baje al momento.
    const [payOpen, setPayOpen] = useState(false);
    const [reloadKey, setReloadKey] = useState(0);

    // Al abrir: modo según lo que llegó marcado y la lista de documentos del cliente.
    useEffect(() => {
        if (!isOpen || !clientId) return;
        const pre = (preselected || []).filter(Boolean);
        setMode(pre.length ? 'selected' : 'general');
        setSelected(new Set(pre));
        setPreset('all'); setCustomFrom(''); setCustomTo(''); setOnlyOpen(true);
        setAllDocs(null); setStatement(null); setError(null);
        clientsService.getStatement(clientId)
            .then(st => setAllDocs(st.documents.slice().reverse()))
            .catch(() => setAllDocs([]));
    }, [isOpen, clientId]); // eslint-disable-line react-hooks/exhaustive-deps

    // Después de un abono: refresca la lista de documentos sin tocar lo que el usuario marcó.
    useEffect(() => {
        if (!isOpen || !clientId || reloadKey === 0) return;
        clientsService.getStatement(clientId)
            .then(st => setAllDocs(st.documents.slice().reverse()))
            .catch(() => { /* la vista previa de abajo ya avisa si falla */ });
    }, [reloadKey]); // eslint-disable-line react-hooks/exhaustive-deps

    const range = preset === 'custom' ? { from: customFrom || undefined, to: customTo || undefined } : presetRange(preset);
    const selectedKeys = useMemo(() => [...selected].sort(), [selected]);

    // Genera el estado de cuenta (con una pausa corta al cambiar filtros o marcar documentos).
    useEffect(() => {
        if (!isOpen || !clientId) return;
        if (mode === 'selected' && selectedKeys.length === 0) { setStatement(null); setError(null); return; }
        const id = ++reqRef.current;
        setLoading(true); setError(null);
        const t = setTimeout(async () => {
            try {
                const st = await clientsService.getStatement(clientId, mode === 'selected' ? { docs: selectedKeys } : range);
                if (id === reqRef.current) setStatement(st);
            } catch (e) {
                if (id === reqRef.current) { setStatement(null); setError(e instanceof ApiError ? e.message : 'No se pudo generar el estado de cuenta.'); }
            } finally {
                if (id === reqRef.current) setLoading(false);
            }
        }, 300);
        return () => clearTimeout(t);
    }, [isOpen, clientId, mode, selectedKeys.join(','), range.from, range.to, reloadKey]); // eslint-disable-line react-hooks/exhaustive-deps

    // PDF de la vista previa.
    useEffect(() => {
        if (!statement) { setPdfUrl(null); return; }
        let url: string | null = null;
        let cancelled = false;
        statementPdfBlobUrl(statement, biz).then(u => { if (cancelled) URL.revokeObjectURL(u); else { url = u; setPdfUrl(u); } });
        return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
    }, [statement, biz]);

    const visibleDocs = (allDocs || []).filter(d => !onlyOpen || d.balance > 0.009 || selected.has(d.key));
    const toggle = (k: string) => setSelected(prev => { const n = new Set(prev); if (n.has(k)) n.delete(k); else n.add(k); return n; });
    const allVisibleChecked = visibleDocs.length > 0 && visibleDocs.every(d => selected.has(d.key));
    const toggleAll = () => setSelected(prev => {
        const n = new Set(prev);
        if (allVisibleChecked) visibleDocs.forEach(d => n.delete(d.key)); else visibleDocs.forEach(d => n.add(d.key));
        return n;
    });

    const print = () => {
        const w = iframeRef.current?.contentWindow;
        if (w) { w.focus(); w.print(); } else if (pdfUrl) window.open(pdfUrl, '_blank', 'noopener');
    };

    const due = statement ? (statement.mode === 'selected' ? statement.totals.balance : statement.totals.accountBalance) : 0;

    // ── Enviar por correo ──
    const [emailOpen, setEmailOpen] = useState(false);
    const [emailTo, setEmailTo] = useState('');
    const [emailMsg, setEmailMsg] = useState('');
    const [sending, setSending] = useState(false);
    useEffect(() => { if (!isOpen) { setEmailOpen(false); setEmailMsg(''); setEmailTo(''); setPayOpen(false); setReloadKey(0); } }, [isOpen]);
    const openEmail = () => {
        if (!emailTo) setEmailTo(statement?.client.email || '');
        setEmailOpen(o => !o);
    };
    const sendEmail = async () => {
        if (!statement || !clientId) return;
        const to = emailTo.trim();
        if (!/.+@.+\..+/.test(to)) { toast.error('Escribe un correo válido.'); return; }
        setSending(true);
        try {
            const { base64, filename } = await statementPdfBase64(statement, biz);
            const r = await clientsService.emailStatement(clientId, {
                to, pdfBase64: base64, filename, balance: due,
                periodLabel: statementPeriodLabel(statement).toLowerCase(), message: emailMsg.trim() || null,
            });
            if (r.delivered) toast.success(`Estado de cuenta enviado a ${r.to}`);
            else toast.warning('El correo no está configurado en este servidor: no se envió de verdad.');
            setEmailOpen(false);
        } catch (e) {
            toast.error(e instanceof ApiError ? e.message : 'No se pudo enviar el estado de cuenta.');
        } finally {
            setSending(false);
        }
    };

    return (
      <>
        <Modal isOpen={isOpen} onClose={onClose} title={`Estado de cuenta${clientName ? ` — ${clientName}` : ''}`} size="7xl">
            <div className="grid grid-cols-1 lg:grid-cols-[340px_minmax(0,1fr)] gap-4 min-h-[70vh]">
                {/* Opciones */}
                <div className="flex flex-col gap-4 min-h-0">
                    <div className="grid grid-cols-2 rounded-lg border border-neutral-200 dark:border-neutral-700 p-1 bg-neutral-50 dark:bg-neutral-900">
                        {([['general', 'Estado general'], ['selected', 'Facturas seleccionadas']] as [Mode, string][]).map(([m, label]) => (
                            <button key={m} type="button" onClick={() => setMode(m)}
                                className={`py-2 text-sm font-medium rounded-md transition-colors ${mode === m ? 'bg-white dark:bg-neutral-700 shadow-sm text-primary' : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200'}`}>
                                {label}
                            </button>
                        ))}
                    </div>

                    {mode === 'general' ? (
                        <div className="space-y-3">
                            <div>
                                <div className="text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1.5">Período</div>
                                <div className="flex flex-wrap gap-1.5">
                                    {PRESETS.map(p => (
                                        <button key={p.id} type="button" onClick={() => setPreset(p.id)}
                                            className={`px-3 py-1.5 text-sm rounded-full border transition-colors ${preset === p.id ? 'bg-primary text-white border-primary' : 'border-neutral-300 dark:border-neutral-600 text-neutral-600 dark:text-neutral-300 hover:border-primary'}`}>
                                            {p.label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            {preset === 'custom' && (
                                <div className="grid grid-cols-2 gap-2">
                                    <label className="text-xs text-neutral-500 dark:text-neutral-400">Desde
                                        <input type="date" value={customFrom} onChange={e => setCustomFrom(e.target.value)} className={`${INPUT_SM_CLASSES} w-full mt-1`} />
                                    </label>
                                    <label className="text-xs text-neutral-500 dark:text-neutral-400">Hasta
                                        <input type="date" value={customTo} onChange={e => setCustomTo(e.target.value)} className={`${INPUT_SM_CLASSES} w-full mt-1`} />
                                    </label>
                                </div>
                            )}
                            <p className="text-xs text-neutral-500 dark:text-neutral-400">
                                Incluye el saldo anterior al período, los cargos y abonos con el saldo corrido, las facturas pendientes y la antigüedad del saldo.
                            </p>
                        </div>
                    ) : (
                        <div className="flex flex-col min-h-0 flex-1">
                            <div className="flex items-center justify-between gap-2 mb-2">
                                <label className="flex items-center gap-2 text-sm cursor-pointer">
                                    <input type="checkbox" checked={allVisibleChecked} onChange={toggleAll} className="h-4 w-4 rounded text-primary" />
                                    Marcar todas
                                </label>
                                <label className="flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400 cursor-pointer">
                                    <input type="checkbox" checked={onlyOpen} onChange={e => setOnlyOpen(e.target.checked)} className="h-3.5 w-3.5 rounded" />
                                    Solo con saldo
                                </label>
                            </div>
                            <div className="flex-1 min-h-[200px] max-h-[52vh] overflow-y-auto rounded-md border border-neutral-200 dark:border-neutral-700 divide-y divide-neutral-100 dark:divide-neutral-700/60">
                                {allDocs === null && <div className="p-4 text-sm text-neutral-500">Cargando documentos…</div>}
                                {allDocs !== null && visibleDocs.length === 0 && <div className="p-4 text-sm text-neutral-500">{onlyOpen ? 'El cliente no tiene documentos con saldo.' : 'El cliente no tiene facturas ni ventas a crédito.'}</div>}
                                {visibleDocs.map(d => (
                                    <label key={d.key} className="flex items-start gap-2.5 px-3 py-2 cursor-pointer hover:bg-neutral-50 dark:hover:bg-neutral-700/40">
                                        <input type="checkbox" checked={selected.has(d.key)} onChange={() => toggle(d.key)} className="h-4 w-4 mt-0.5 rounded text-primary" />
                                        <span className="flex-1 min-w-0">
                                            <span className="flex items-baseline justify-between gap-2">
                                                <span className="text-sm font-medium truncate">{d.label}</span>
                                                <span className={`text-sm font-semibold tabular-nums ${d.balance > 0.009 ? 'text-red-600 dark:text-red-400' : 'text-green-600 dark:text-green-400'}`}>{d.balance > 0.009 ? money(d.balance) : 'Pagada'}</span>
                                            </span>
                                            <span className="block text-xs text-neutral-500 dark:text-neutral-400 truncate">
                                                {fmt(d.date)} · Total {money(d.total)}{d.daysOverdue > 0 ? ` · ${d.daysOverdue} d vencida` : ''}
                                            </span>
                                        </span>
                                    </label>
                                ))}
                            </div>
                            <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-2">{selected.size} {selected.size === 1 ? 'documento marcado' : 'documentos marcados'}</div>
                        </div>
                    )}

                    {statement && (
                        <div className="rounded-md border border-neutral-200 dark:border-neutral-700 p-3 bg-neutral-50 dark:bg-neutral-900">
                            <div className="text-[11px] uppercase tracking-wide text-neutral-500 dark:text-neutral-400">{statement.mode === 'selected' ? 'Saldo de los documentos' : 'Saldo total adeudado'}</div>
                            <div className={`text-2xl font-bold tabular-nums ${due > 0.009 ? 'text-red-600 dark:text-red-400' : 'text-green-600 dark:text-green-400'}`}>{money(due)}</div>
                        </div>
                    )}

                    <div className="mt-auto grid grid-cols-2 gap-2">
                        <button type="button" disabled={!statement || loading} onClick={() => statement && downloadStatementPdf(statement, biz)} className={`${BUTTON_PRIMARY_SM_CLASSES} col-span-2 disabled:opacity-50`}>
                            Descargar PDF
                        </button>
                        <button type="button" disabled={!pdfUrl || loading} onClick={print} className={`${BUTTON_SECONDARY_SM_CLASSES} flex items-center justify-center gap-1.5 disabled:opacity-50`}>
                            <PrinterIcon className="w-4 h-4" /> Imprimir
                        </button>
                        <button type="button" disabled={!statement || loading} onClick={openEmail} title="Enviar por correo"
                            className={`${BUTTON_SECONDARY_SM_CLASSES} flex items-center justify-center gap-1.5 disabled:opacity-50 ${emailOpen ? 'ring-1 ring-primary text-primary' : ''}`}>
                            <EnvelopeIcon className="w-4 h-4" /> Correo
                        </button>
                        {/* Abonar a lo que el estado de cuenta acaba de mostrar, sin tener que ir a
                            Cuentas por Cobrar: el mismo modal de pagos cubre ventas a crédito y facturas. */}
                        <button type="button" disabled={!clientId || loading || due <= 0.009} onClick={() => setPayOpen(true)}
                            title={due <= 0.009 ? 'El cliente no tiene saldo pendiente' : 'Registrar un abono'}
                            className={`${BUTTON_SECONDARY_SM_CLASSES} col-span-2 flex items-center justify-center gap-1.5 disabled:opacity-50`}>
                            <BanknotesIcon className="w-4 h-4" /> Abonar
                        </button>
                    </div>
                    {emailOpen && statement && (
                        <div className="rounded-md border border-neutral-200 dark:border-neutral-700 p-3 space-y-2 bg-neutral-50 dark:bg-neutral-900">
                            <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300">Enviar a
                                <input type="email" value={emailTo} onChange={e => setEmailTo(e.target.value)} placeholder="correo@cliente.com"
                                    className={`${INPUT_SM_CLASSES} w-full mt-1`} autoFocus />
                            </label>
                            <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300">Mensaje (opcional)
                                <textarea value={emailMsg} onChange={e => setEmailMsg(e.target.value)} rows={3} maxLength={2000}
                                    placeholder="Ej.: Le recordamos que tiene facturas vencidas…"
                                    className={`${INPUT_SM_CLASSES} !h-auto w-full mt-1 resize-none`} />
                            </label>
                            <p className="text-[11px] text-neutral-500 dark:text-neutral-400">Se envía este mismo PDF adjunto. Si el cliente responde, le llega al correo del negocio.</p>
                            <div className="flex justify-end gap-2">
                                <button type="button" onClick={() => setEmailOpen(false)} className="text-sm text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-200 px-2">Cancelar</button>
                                <button type="button" disabled={sending} onClick={sendEmail} className={`${BUTTON_PRIMARY_SM_CLASSES} !text-sm disabled:opacity-50`}>
                                    {sending ? 'Enviando…' : 'Enviar'}
                                </button>
                            </div>
                        </div>
                    )}
                </div>

                {/* Vista previa */}
                <div className="relative rounded-md border border-neutral-200 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-900 min-h-[60vh] overflow-hidden">
                    {pdfUrl && <iframe ref={iframeRef} src={pdfUrl} title="Estado de cuenta" className="w-full h-full min-h-[70vh]" />}
                    {!pdfUrl && (
                        <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-neutral-500 dark:text-neutral-400">
                            {error ? <span className="text-red-600 dark:text-red-400">{error}</span>
                                : mode === 'selected' && selected.size === 0 ? 'Marca las facturas que quieres incluir en el estado de cuenta.'
                                : 'Generando estado de cuenta…'}
                        </div>
                    )}
                    {loading && pdfUrl && <div className="absolute top-2 right-2 text-xs px-2 py-1 rounded bg-white/90 dark:bg-neutral-800/90 text-neutral-500 shadow">Actualizando…</div>}
                </div>
            </div>
        </Modal>

        {/* El mismo modal de abonos de Cuentas por Cobrar. Sin cajaId: desde aquí no se está
            cobrando en una caja abierta, así que el abono no entra al cuadre (igual que antes
            pasaba con los pagos de facturas). */}
        {payOpen && clientId && (
            <ClientCreditPaymentModal
                isOpen={payOpen}
                onClose={() => setPayOpen(false)}
                clientId={clientId}
                clientName={clientName}
                onPaid={(info) => {
                    setPayOpen(false);
                    setReloadKey(k => k + 1);
                    toast.success(`Abono de ${money(info.total)} registrado.`);
                    if (info.receipt) {
                        printPaymentReceipt(info.receipt, {
                            businessName: (settings as any)?.receiptConfig?.businessName,
                            address: (settings as any)?.receiptConfig?.address,
                            phone: (settings as any)?.receiptConfig?.phone,
                        });
                    }
                }}
            />
        )}
      </>
    );
};

export default ClientStatementModal;
