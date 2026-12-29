
import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { useSortableRows, usePagination, SortableTh, PaginationFooter, useColumnChooser, ColumnChooserButton } from '../../components/ui/tableTools';
import { ClientNameLink } from '../../components/ui/EntityNameLink';
import { useData } from '../../contexts/DataContext';
import { useECommerceSettings } from '../../contexts/ECommerceSettingsContext';
import { Sale, Client, SalePayment } from '../../types';
import { PrinterIcon, BanknotesIcon, EditIcon, TrashIconMini, EnvelopeIcon, DocumentArrowUpIcon, DocumentArrowDownIcon, PhotoIcon, ChevronDownIcon, ChevronRightIcon, XMarkIcon } from '../../components/icons';
import { ClientStatementModal } from '../../components/ui/ClientStatementModal';
import { Modal, ConfirmationModal } from '../../components/Modal';
import { ReceivableEditModal } from './ReceivableEditModal';
import { inputFormStyle, BUTTON_PRIMARY_SM_CLASSES, BUTTON_SECONDARY_SM_CLASSES, INPUT_SM_CLASSES } from '../../constants';
import { useTranslation } from '../../contexts/GlobalSettingsContext';
import { RichTextEditor } from '../../components/ui/RichTextEditor';
import { ClientSearchModal } from '../../components/ClientSearchModal';
import { ClientCreditPaymentModal } from '../../components/ui/ClientCreditPaymentModal';
import { printPaymentReceipt } from '../../utils/printPaymentReceipt';
import { ReceiptModal, type ReceiptSale } from '../../components/pos/ReceiptModal';
import { useGlobalSettings } from '../../contexts/GlobalSettingsContext';
import { API_URL, ApiError } from '../../services/api';
import { salesService } from '../../services/sales';
import { invoicesService, type Invoice } from '../../services/invoices';
import { printInvoicePaymentReceipt } from '../../utils/printInvoicePaymentReceipt';
import { toast } from 'react-hot-toast';
import { clientDocName } from '../../utils/clientName';
import { formatNumber } from '../../utils/numberFormat';
import { shrinkImage, fileTooBig } from '../../utils/imageFile';

/** Comprobante de abono a crédito (para imprimir via ReceiptModal). */
function buildAbonoReceipt(clientName: string, total: number, method: string, reference: string | undefined, cashierName?: string): ReceiptSale {
    return {
        saleNumber: 'ABONO',
        date: new Date().toISOString(),
        items: [{ name: 'Abono a cuenta de crédito', quantity: 1, unitPrice: total, note: `Método: ${method}${reference ? ` · Ref: ${reference}` : ''}` }],
        subtotal: total, tax: 0, discount: 0, total,
        payments: [{ method, amount: total, reference }],
        clientName, cashierName,
    };
}

/** Reconstruye el recibo de una venta (para reimprimir su factura). */
function saleToReceipt(sale: any): ReceiptSale {
    const payments = Array.isArray(sale.payments) && sale.payments.length
        ? sale.payments.map((p: any) => ({ method: p.paymentMethodUsed, amount: p.amountPaid, reference: p.notes || undefined }))
        : [{ method: sale.paymentMethod || 'Pago', amount: sale.totalAmount }];
    return {
        saleNumber: sale.saleNumber != null ? String(sale.saleNumber) : String(sale.id).slice(0, 8),
        date: sale.date,
        items: (sale.items || []).map((it: any) => ({ name: it.name || it.product?.name || 'Artículo', quantity: it.quantity, unitPrice: it.unitPrice, note: it.note, unit: it.unit || it.product?.saleUnit || undefined, description: it.description || it.product?.description || undefined })),
        subtotal: sale.subtotal ?? (sale.totalAmount - (sale.taxAmount || 0)),
        tax: sale.taxAmount ?? 0,
        discount: sale.discountAmount ?? 0,
        total: sale.totalAmount,
        payments,
        clientName: sale.client ? clientDocName(sale.client) : undefined,
    };
}

// ... (Keep RecordPaymentModal and PaymentReminderModal as they are) ...
interface RecordPaymentModalProps {
    isOpen: boolean;
    onClose: () => void;
    sale: (Sale & { balance: number }) | null;
    /** Email del cliente de la venta (si lo tiene): habilita "enviar recibo por correo". */
    clientEmail?: string | null;
    onConfirm: (saleId: string, amount: number, method: string, notes: string, attachment?: string, sendEmail?: boolean) => void;
}

const RecordPaymentModal: React.FC<RecordPaymentModalProps> = ({ isOpen, onClose, sale, clientEmail, onConfirm }) => {
    const { t } = useTranslation();
    const [amount, setAmount] = useState('');
    const [method, setMethod] = useState('Efectivo');
    const [notes, setNotes] = useState('');
    const [attachment, setAttachment] = useState<string | undefined>(undefined);
    const [attachmentName, setAttachmentName] = useState<string | undefined>(undefined);
    const [sendEmail, setSendEmail] = useState(false);
    const fileInputRef = React.useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (sale && isOpen) {
            setAmount(sale.balance.toFixed(2));
            setMethod('Efectivo');
            setNotes('');
            setAttachment(undefined);
            setAttachmentName(undefined);
            setSendEmail(!!clientEmail); // por defecto enviar si el cliente tiene correo
        }
    }, [sale, isOpen, clientEmail]);

    if (!isOpen || !sale) return null;

    const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const picked = event.target.files?.[0];
        if (picked) {
            // El comprobante viaja dentro del pago (base64): fotos reducidas y máximo 3 MB.
            const tooBig = () => toast.error('El comprobante no puede pasar de 3 MB.');
            if (fileTooBig(picked, 3)) { tooBig(); return; }
            const file = await shrinkImage(picked);
            if (file.size > 3 * 1024 * 1024) { tooBig(); return; }
            const reader = new FileReader();
            reader.onloadend = () => {
                setAttachment(reader.result as string);
                setAttachmentName(file.name);
            };
            reader.readAsDataURL(file);
        }
    };

    const handleConfirm = () => {
        const paymentAmount = parseFloat(amount);
        if (isNaN(paymentAmount) || paymentAmount <= 0 || paymentAmount > sale.balance + 0.001) {
            toast.error(t('posx.receivable.invalid_amount', { balance: formatNumber(sale.balance) }));
            return;
        }
        onConfirm(sale.id, paymentAmount, method, notes, attachment, sendEmail);
        onClose();
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} title={t('pos.receivable.payment_modal.title', { id: sale.id.substring(0,8) })}>
            <div className="space-y-4">
                <p>{t('pos.receivable.payment_modal.balance')}: <span className="font-bold text-red-500">${formatNumber(sale.balance)}</span></p>
                <div>
                    <label className="block text-sm">{t('pos.receivable.payment_modal.amount')}</label>
                    <input type="number" value={amount} onChange={e => setAmount(e.target.value)} className={inputFormStyle} max={sale.balance.toFixed(2)} step="0.01" autoFocus />
                </div>
                <div>
                    <label className="block text-sm">{t('pos.receivable.payment_modal.method')}</label>
                    <select value={method} onChange={e => setMethod(e.target.value)} className={inputFormStyle}>
                        <option>Efectivo</option><option>Tarjeta</option><option>ATH Móvil</option><option>Cheque</option><option>Transferencia</option>
                    </select>
                </div>
                <div>
                    <label className="block text-sm">{t('pos.receivable.payment_modal.reference')}</label>
                    <input type="text" value={notes} onChange={e => setNotes(e.target.value)} className={inputFormStyle} placeholder={t('posx.receivable.reference_placeholder')} />
                </div>
                <div>
                    <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('pos.receivable.payment_modal.attachment')}</label>
                    <div className="mt-1 flex items-center space-x-2">
                        <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className={BUTTON_SECONDARY_SM_CLASSES}
                        >
                            <DocumentArrowUpIcon className="w-4 h-4 mr-2" />
                            {t('common.search')}...
                        </button>
                        <input
                            ref={fileInputRef}
                            type="file"
                            onChange={handleFileChange}
                            className="hidden"
                            accept="image/*,.pdf"
                        />
                        {attachmentName && (
                            <div className="flex items-center space-x-2 text-sm text-neutral-600 dark:text-neutral-300">
                                <PhotoIcon className="w-4 h-4 text-green-500"/>
                                <span className="truncate max-w-xs">{attachmentName}</span>
                                <button type="button" onClick={() => {setAttachment(undefined); setAttachmentName(undefined); if(fileInputRef.current) fileInputRef.current.value = '';}} className="text-red-500 text-xs">X</button>
                            </div>
                        )}
                    </div>
                </div>
                <label className={`flex items-center gap-2 text-sm ${clientEmail ? 'text-neutral-700 dark:text-neutral-300 cursor-pointer' : 'text-neutral-400 dark:text-neutral-600 cursor-not-allowed'}`}>
                    <input type="checkbox" checked={sendEmail} disabled={!clientEmail} onChange={e => setSendEmail(e.target.checked)} className="h-4 w-4" />
                    {clientEmail
                        ? t('posx.receivable.email_receipt', { email: clientEmail }) || `Enviar recibo por correo a ${clientEmail}`
                        : t('posx.receivable.email_receipt_no_email') || 'El cliente no tiene correo para enviarle el recibo'}
                </label>
                <div className="flex justify-end space-x-2 pt-4">
                    <button type="button" onClick={onClose} className={BUTTON_SECONDARY_SM_CLASSES}>{t('common.cancel')}</button>
                    <button type="button" onClick={handleConfirm} className={BUTTON_PRIMARY_SM_CLASSES}>{t('pos.receivable.payment_modal.register')}</button>
                </div>
            </div>
        </Modal>
    );
};

interface PaymentReminderModalProps {
    isOpen: boolean;
    onClose: () => void;
    sale: (Sale & { balance: number }) | null;
    clientName: string;
    onSend: (message: string) => void;
}

const PaymentReminderModal: React.FC<PaymentReminderModalProps> = ({ isOpen, onClose, sale, clientName, onSend }) => {
    const { t } = useTranslation();
    const [message, setMessage] = useState('');

    useEffect(() => {
        if (sale && isOpen) {
            // Generate default message
            const defaultMessage = t('posx.receivable.reminder_default_message', {
                clientName,
                balance: formatNumber(sale.balance),
                saleId: sale.id.slice(-6).toUpperCase(),
                date: new Date(sale.date).toLocaleDateString(),
            });
            setMessage(defaultMessage);
        }
    }, [sale, clientName, isOpen]);

    const handleSend = () => {
        onSend(message);
        onClose();
    };

    if (!isOpen || !sale) return null;

    return (
        <Modal isOpen={isOpen} onClose={onClose} title={t('posx.receivable.reminder_modal_title')} size="lg">
            <div className="space-y-4">
                <div className="bg-blue-50 dark:bg-blue-900/20 p-3 rounded-md border border-blue-100 dark:border-blue-800">
                    <p className="text-sm text-neutral-700 dark:text-neutral-200">
                        <strong>{t('posx.receivable.reminder_client')}:</strong> {clientName}<br/>
                        <strong>{t('posx.receivable.reminder_sale')}:</strong> #{sale.id.slice(-6).toUpperCase()}<br/>
                        <strong>{t('posx.receivable.reminder_balance')}:</strong> ${formatNumber(sale.balance)}
                    </p>
                </div>

                <div>
                    <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-2">{t('posx.receivable.reminder_message_label')}</label>
                    <RichTextEditor
                        value={message}
                        onChange={setMessage}
                        placeholder={t('posx.receivable.reminder_message_placeholder')}
                    />
                </div>

                <div className="flex justify-end space-x-3 pt-4 border-t dark:border-neutral-700">
                    <button onClick={onClose} className={BUTTON_SECONDARY_SM_CLASSES}>{t('common.cancel')}</button>
                    <button onClick={handleSend} className={BUTTON_PRIMARY_SM_CLASSES}>
                        <EnvelopeIcon className="w-4 h-4 mr-2" />
                        {t('posx.receivable.reminder_send_btn')}
                    </button>
                </div>
            </div>
        </Modal>
    );
};


export const AccountsReceivablePage: React.FC = () => {
    const { t } = useTranslation();
    const { sales, getClientById, clients, setSales, salePayments, addNotification } = useData();
    const { getDefaultSettings } = useECommerceSettings();

    const [paymentModalSale, setPaymentModalSale] = useState<(Sale & { balance: number }) | null>(null);
    const { settings } = useGlobalSettings();
    // Abono multi-factura: elegir cliente → repartir el pago entre sus facturas.
    const [showCreditSearch, setShowCreditSearch] = useState(false);
    const [creditClient, setCreditClient] = useState<Client | null>(null);
    // Recibo a imprimir (comprobante de abono o reimpresión de factura).
    const [receiptToPrint, setReceiptToPrint] = useState<ReceiptSale | null>(null);
    const reloadSales = async () => {
        try {
            const res = await fetch(`${API_URL}/sales?limit=200`, { headers: { 'Authorization': `Bearer ${localStorage.getItem('pazzi_token')}` } });
            const data = await res.json();
            if (Array.isArray(data)) setSales(data);
        } catch { /* noop */ }
    };
    // Facturas (módulo Facturas) con saldo pendiente: se unifican aquí junto a las ventas a crédito.
    const [invoices, setInvoices] = useState<Invoice[]>([]);
    const reloadInvoices = async () => {
        try { const data = await invoicesService.list(); if (Array.isArray(data)) setInvoices(data); } catch { /* noop */ }
    };
    // Refresca los saldos al abrir la página (evita ver montos viejos si se abonó desde otra
    // pantalla, p. ej. el estado de cuenta del cliente en el POS, que no toca el caché global).
    useEffect(() => { reloadSales(); reloadInvoices(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
    const [showEditModal, setShowEditModal] = useState(false);
    const [saleToEdit, setSaleToEdit] = useState<Sale | null>(null);
    const [showVoidConfirmModal, setShowVoidConfirmModal] = useState(false);
    const [saleToVoid, setSaleToVoid] = useState<Sale | null>(null);
    
    // Filters
    const [statusFilter, setStatusFilter] = useState<'Pendientes' | 'Pagadas' | 'Todas'>('Pendientes');
    const [dueFilter, setDueFilter] = useState<'all' | 'overdue' | 'today' | '7days' | '30days' | 'plus30'>('all');
    const [clientFilterId, setClientFilterId] = useState<string | null>(null);
    
    // Autocomplete Logic for Clients
    const [clientSearchInput, setClientSearchInput] = useState('');
    const [isClientDropdownOpen, setIsClientDropdownOpen] = useState(false);
    const clientInputRef = useRef<HTMLInputElement>(null);
    
    // Filtered Client suggestions for dropdown
    const clientSuggestions = useMemo(() => {
        if (!clientSearchInput) return clients.slice(0,10);
        const lower = clientSearchInput.toLowerCase();
        return clients.filter(c => c.name.toLowerCase().includes(lower) || c.lastName.toLowerCase().includes(lower) || (c.companyName || '').toLowerCase().includes(lower)).slice(0, 10);
    }, [clients, clientSearchInput]);

    const handleSelectClient = (client: Client) => {
        setClientFilterId(client.id);
        setClientSearchInput(`${client.name} ${client.lastName}`);
        setIsClientDropdownOpen(false);
    };

    const clearClientFilter = () => {
        setClientFilterId(null);
        setClientSearchInput('');
    };

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (clientInputRef.current && !clientInputRef.current.contains(event.target as Node)) {
                setIsClientDropdownOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);


    const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());

    // ── Estado de cuenta ──
    // Documentos marcados: clave 'i:<facturaId>' / 's:<ventaId>' → cliente del documento.
    const [markedDocs, setMarkedDocs] = useState<Record<string, string>>({});
    const [statementFor, setStatementFor] = useState<{ clientId: string; docs?: string[] } | null>(null);
    const docKey = (row: any) => `${row.isInvoice ? 'i' : 's'}:${row.id}`;
    const toggleMarked = (row: any) => setMarkedDocs(prev => {
        const k = docKey(row);
        const next = { ...prev };
        if (next[k]) delete next[k]; else next[k] = row.clientId;
        return next;
    });
    const markedKeys = Object.keys(markedDocs);
    const openStatement = () => {
        if (markedKeys.length) {
            const ids = [...new Set(Object.values(markedDocs))];
            if (ids.length > 1) { toast.error('Marca documentos de un solo cliente para su estado de cuenta.'); return; }
            setStatementFor({ clientId: ids[0], docs: markedKeys });
            return;
        }
        if (clientFilterId) { setStatementFor({ clientId: clientFilterId }); return; }
        toast.error('Filtra por un cliente o marca sus facturas para sacar el estado de cuenta.');
    };
    const statementClient = statementFor ? getClientById(statementFor.clientId) : undefined;

    const toggleRowExpansion = (saleId: string) => {
        setExpandedRows(prev => {
            const newSet = new Set(prev);
            if (newSet.has(saleId)) {
                newSet.delete(saleId);
            } else {
                newSet.add(saleId);
            }
            return newSet;
        });
    };

    const receivableData = useMemo(() => {
        let creditSales = sales.filter(s => 
            (s.paymentMethod === 'Crédito C.' || (s.payments && s.payments.some(p => p.method === 'Crédito C.'))) && 
            s.paymentStatus !== 'Anulado' && 
            !s.isReturn
        );
        
        // Apply logic. El saldo se deriva de los pagos REALES de la venta (sale.payments, que vienen
        // del backend). Antes se usaba `salePayments` (estado local que nunca se llenaba) y por eso el
        // "Monto Pagado" siempre salía $0.
        let filteredSales = creditSales.map(sale => {
            const paymentsForSale = ((sale as any).payments && Array.isArray((sale as any).payments))
                ? (sale as any).payments
                : salePayments.filter(p => p.saleId === sale.id);
            const totalPaid = paymentsForSale.reduce((sum: number, p: any) => sum + (Number(p.amountPaid) || 0), 0);
            const balance = sale.totalAmount - totalPaid;
            const isPaid = balance < 0.01;
            return { ...sale, totalPaid, balance, effectiveStatus: isPaid ? 'Pagado' : 'Pendiente de Pago' };
        });

        // 1. Filter by Status
        if (statusFilter === 'Pendientes') {
            filteredSales = filteredSales.filter(s => s.effectiveStatus === 'Pendiente de Pago');
        } else if (statusFilter === 'Pagadas') {
            filteredSales = filteredSales.filter(s => s.effectiveStatus === 'Pagado');
        }

        // 2. Filter by Client (Using Autocomplete ID)
        if (clientFilterId) {
            filteredSales = filteredSales.filter(s => s.clientId === clientFilterId);
        }

        // 3. Filter by Due Date
        if (dueFilter !== 'all') {
            const today = new Date();
            today.setHours(0, 0, 0, 0);
            
            filteredSales = filteredSales.filter(s => {
                if (!s.dueDate) return false; // Exclude if no due date set
                const due = new Date(s.dueDate + 'T00:00:00');
                due.setHours(0, 0, 0, 0);
                
                const diffTime = due.getTime() - today.getTime();
                const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

                switch (dueFilter) {
                    case 'overdue': return diffDays < 0;
                    case 'today': return diffDays === 0;
                    case '7days': return diffDays >= 0 && diffDays <= 7;
                    case '30days': return diffDays >= 0 && diffDays <= 30;
                    case 'plus30': return diffDays > 30;
                    default: return true;
                }
            });
        }

        // Facturas con saldo (módulo Facturas) unificadas como filas de CxC. Solo pendientes/parciales:
        // las pagadas viven en el módulo Facturas. Se marcan con isInvoice para enrutar sus acciones.
        let invoiceRows: any[] = [];
        if (statusFilter !== 'Pagadas' && dueFilter === 'all') {
            invoiceRows = invoices
                .filter(inv => !inv.deletedAt && (inv.status === 'pending' || inv.status === 'partial'))
                .map(inv => {
                    const totalPaid = inv.amountPaid ?? (inv.payments || []).reduce((s, p) => s + (p.amount || 0), 0);
                    const balance = Math.max(0, (inv.total || 0) - totalPaid);
                    return {
                        id: inv.id, isInvoice: true as const, invoiceRef: inv, invoiceNumber: inv.number ?? null,
                        date: inv.createdAt, dueDate: inv.dueDate ? String(inv.dueDate).slice(0, 10) : undefined,
                        clientId: inv.clientId || '', clientName: inv.clientName || '', clientEmail: inv.clientEmail || null,
                        totalAmount: inv.total || 0, totalPaid, balance,
                        effectiveStatus: 'Pendiente de Pago', payments: [] as any[],
                    };
                })
                .filter(r => r.balance > 0.01)
                .filter(r => !clientFilterId || r.clientId === clientFilterId);
        }

        return [...filteredSales, ...invoiceRows].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    }, [sales, salePayments, invoices, statusFilter, clientFilterId, dueFilter]);

    // Orden por columna + paginación (conserva el acordeón de historial de pagos).
    const getReceivableSortValue = useCallback((sale: (typeof receivableData)[number], key: string): any => {
        switch (key) {
            case 'id': return sale.id;
            case 'date': return sale.date;
            case 'dueDate': return sale.dueDate || '';
            case 'client': return getClientById(sale.clientId || '')?.name || '';
            case 'total': return sale.totalAmount;
            case 'paid': return sale.totalPaid;
            case 'balance': return sale.balance;
            case 'status': return sale.effectiveStatus;
            default: return '';
        }
    }, [getClientById]);
    const { sorted: sortedReceivables, sort: receivableSort, toggle: toggleReceivableSort } = useSortableRows(receivableData, getReceivableSortValue);
    const salesPage = usePagination(sortedReceivables, 25);
    const colChooser = useColumnChooser('accounts-receivable', [
        { id: 'id', label: t('pos.receivable.col.id') },
        { id: 'date', label: t('pos.receivable.col.date') },
        { id: 'dueDate', label: t('pos.receivable.col.due_date') },
        { id: 'client', label: t('pos.receivable.col.client') },
        { id: 'total', label: t('pos.receivable.col.total') },
        { id: 'paid', label: t('pos.receivable.col.paid') },
        { id: 'balance', label: t('pos.receivable.col.balance') },
        { id: 'status', label: t('pos.receivable.col.status') },
    ]);
    const spanCols = 2 + colChooser.visibleCount; // expandir + acciones + columnas visibles

    const [saleForReminder, setSaleForReminder] = useState<(typeof receivableData)[0] | null>(null);

    const handleConfirmPayment = async (saleId: string, amount: number, method: string, notes: string, attachment?: string, sendEmail?: boolean) => {
        // Si la fila es una factura (módulo Facturas), el abono va por su propio servicio.
        const row: any = receivableData.find(r => r.id === saleId);
        if (row?.isInvoice) {
            try {
                const updated: any = await invoicesService.markPaid(saleId, { amount, method, reference: notes.trim() || undefined });
                toast.success('Abono registrado.');
                if (updated?.emailSent) toast.success(`Recibo enviado a ${updated.emailTo}`);
                else if (!updated?.emailTo) toast('El cliente no tiene correo; no se envió el recibo.', { icon: '⚠️' });
                else toast('El abono se registró, pero no se pudo enviar el recibo por correo.', { icon: '⚠️' });
                await reloadInvoices();
                // Recibo del abono recién registrado (último de la lista), generado en el navegador.
                const pays = [...(updated.payments || [])].sort((a, b) => new Date(a.paidAt || 0).getTime() - new Date(b.paidAt || 0).getTime());
                const last = pays[pays.length - 1];
                const paidTotal = updated.amountPaid ?? pays.reduce((s, p) => s + (p.amount || 0), 0);
                if (last) {
                    printInvoicePaymentReceipt(
                        { invoiceNumber: updated.number, clientName: updated.clientName, payment: last, total: updated.total || 0, paidTotal, index: pays.length },
                        { businessName: (settings as any)?.receiptConfig?.businessName, address: (settings as any)?.receiptConfig?.address, phone: (settings as any)?.receiptConfig?.phone },
                    );
                }
            } catch (err) {
                toast.error(err instanceof ApiError ? err.message : 'No se pudo registrar el abono de la factura.');
            }
            return;
        }
        try {
            // Persistir el abono en el backend (antes solo se guardaba en memoria y se perdía al recargar).
            await salesService.addPayment(saleId, {
                amountPaid: amount,
                paymentMethodUsed: method,
                notes: `Abono a CxC. ${notes}`.trim(),
                ...(attachment ? { attachment } : {}),
            } as any);
            // Refrescar la venta desde el servidor para que el saldo/estado se actualicen en pantalla.
            try {
                const updated = await salesService.getById(saleId);
                setSales(prev => prev.map(s => s.id === saleId ? { ...s, ...updated } : s));
            } catch { /* si falla el refresh, el polling/recarga lo corrige */ }
            toast.success('Abono registrado.');
            // Comprobante de abono (respeta el formato Recibo/Factura elegido).
            const s = sales.find(x => x.id === saleId);
            const cName = s?.clientId ? (getClientById(s.clientId)?.name || '') : '';
            setReceiptToPrint(buildAbonoReceipt(cName || 'Cliente', amount, method, notes || undefined));
            // Enviar el recibo del abono por correo al cliente (best-effort; no bloquea el abono).
            if (sendEmail) {
                try {
                    const res = await salesService.sendReceipt(saleId, { amountPaid: amount, method, reference: notes || undefined });
                    toast.success(t('posx.receivable.receipt_sent', { email: res.to }) || `Recibo enviado a ${res.to}`);
                } catch (e) {
                    toast.error(e instanceof ApiError ? e.message : 'El abono se registró, pero no se pudo enviar el recibo por correo.');
                }
            }
        } catch (err) {
            toast.error(err instanceof ApiError ? err.message : 'No se pudo registrar el abono.');
        }
    };

    const handleEditReceivable = (sale: Sale) => { setSaleToEdit(sale); setShowEditModal(true); };
    const handleVoidReceivable = (sale: Sale) => { setSaleToVoid(sale); setShowVoidConfirmModal(true); };
    
    const confirmVoidReceivable = () => {
        if (saleToVoid) {
            setSales(prevSales => prevSales.map(s => s.id === saleToVoid.id ? { ...s, paymentStatus: 'Anulado' } : s));
        }
        setShowVoidConfirmModal(false);
        setSaleToVoid(null);
    };

    const requestSendReminder = (sale: (typeof receivableData)[0]) => {
        const client = sale.clientId ? getClientById(sale.clientId) : null;
        if (!client || !client.email) {
            toast.error(t('posx.receivable.no_email'));
            return;
        }
        setSaleForReminder(sale);
    };

    const handleConfirmSendReminder = async (customMessage: string) => {
        if (!saleForReminder) return;
        const sale = saleForReminder;
        const client = getClientById(sale.clientId);
        setSaleForReminder(null);
        try {
            const res = await salesService.sendReminder(sale.id, customMessage);
            toast.success(t('posx.receivable.reminder_sent_message', { name: client?.name || res.to }));
            addNotification({
                title: t('posx.receivable.reminder_sent_title'),
                message: t('posx.receivable.reminder_sent_message', { name: client?.name || '' }),
                type: 'generic',
                link: '/pos/accounts-receivable'
            });
        } catch (err) {
            toast.error(err instanceof ApiError ? err.message : t('posx.receivable.no_email'));
        }
    };
    
    return (
        <div>
            <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center mb-6 gap-4">
                <div className="flex items-center gap-3">
                    <h1 className="text-2xl font-semibold text-neutral-700 dark:text-neutral-200">{t('pos.receivable.title')}</h1>
                    <button onClick={() => setShowCreditSearch(true)} className={`${BUTTON_PRIMARY_SM_CLASSES} flex-shrink-0`}>💳 {t('posx.receivable.payments_credits')}</button>
                </div>
                <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
                    <div className="flex flex-col sm:flex-row gap-2 w-full lg:w-auto">
                        <select id="arStatusFilter" value={statusFilter} onChange={e => setStatusFilter(e.target.value as any)} className={INPUT_SM_CLASSES}>
                            <option value="Pendientes">{t('pos.receivable.filter.pending')}</option>
                            <option value="Pagadas">{t('pos.receivable.filter.paid')}</option>
                            <option value="Todas">{t('pos.receivable.filter.all')}</option>
                        </select>

                        {/* Client Autocomplete Filter */}
                        <div className="relative" ref={clientInputRef}>
                            <div className="relative">
                                <input 
                                    type="text"
                                    placeholder={t('posx.receivable.filter_by_client')}
                                    value={clientSearchInput}
                                    onChange={(e) => { setClientSearchInput(e.target.value); if(e.target.value === '') setClientFilterId(null); }}
                                    onFocus={() => setIsClientDropdownOpen(true)}
                                    className={`${INPUT_SM_CLASSES} pr-8 w-full sm:w-64`}
                                />
                                {clientSearchInput && (
                                    <button 
                                        onClick={clearClientFilter}
                                        className="absolute right-2 top-1/2 transform -translate-y-1/2 text-neutral-400 hover:text-neutral-600"
                                    >
                                        <XMarkIcon className="w-4 h-4" />
                                    </button>
                                )}
                            </div>
                            {isClientDropdownOpen && (
                                <ul className="absolute z-50 w-full mt-1 bg-white dark:bg-neutral-700 border border-neutral-300 dark:border-neutral-600 rounded-md shadow-lg max-h-60 overflow-y-auto">
                                    <li 
                                        onClick={() => { clearClientFilter(); setIsClientDropdownOpen(false); }}
                                        className="px-3 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-600 cursor-pointer text-sm"
                                    >
                                        {t('posx.receivable.all_clients')}
                                    </li>
                                    {clientSuggestions.map(c => (
                                        <li 
                                            key={c.id}
                                            onClick={() => handleSelectClient(c)}
                                            className="px-3 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-600 cursor-pointer text-sm"
                                        >
                                            {c.name} {c.lastName}
                                        </li>
                                    ))}
                                    {clientSuggestions.length === 0 && (
                                        <li className="px-3 py-2 text-neutral-500 text-sm">{t('posx.receivable.no_clients_found')}</li>
                                    )}
                                </ul>
                            )}
                        </div>

                        <select value={dueFilter} onChange={e => setDueFilter(e.target.value as any)} className={INPUT_SM_CLASSES}>
                            <option value="all">{t('posx.receivable.due.all')}</option>
                            <option value="overdue">{t('posx.receivable.due.overdue')}</option>
                            <option value="today">{t('posx.receivable.due.today')}</option>
                            <option value="7days">{t('posx.receivable.due.7days')}</option>
                            <option value="30days">{t('posx.receivable.due.30days')}</option>
                            <option value="plus30">{t('posx.receivable.due.plus30')}</option>
                        </select>
                        <ColumnChooserButton chooser={colChooser} />
                        <button type="button" onClick={openStatement}
                            title={markedKeys.length ? 'Estado de cuenta de los documentos marcados' : 'Estado de cuenta del cliente filtrado'}
                            className={`${BUTTON_SECONDARY_SM_CLASSES} flex items-center gap-1.5 !text-sm whitespace-nowrap`}>
                            <DocumentArrowDownIcon className="w-4 h-4" />
                            Estado de cuenta{markedKeys.length ? ` (${markedKeys.length})` : ''}
                        </button>
                        {markedKeys.length > 0 && (
                            <button type="button" onClick={() => setMarkedDocs({})} className="text-xs text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-200 underline whitespace-nowrap">Desmarcar</button>
                        )}
                    </div>
                </div>
            </div>
            <ClientStatementModal
                isOpen={!!statementFor}
                onClose={() => setStatementFor(null)}
                clientId={statementFor?.clientId || null}
                clientName={statementClient ? clientDocName(statementClient) : undefined}
                preselected={statementFor?.docs}
            />
            <div className="overflow-x-auto bg-white dark:bg-neutral-800 shadow-md rounded-lg">
                <PaginationFooter
                    position="top"
                    total={salesPage.total} page={salesPage.page} pageCount={salesPage.pageCount}
                    pageSize={salesPage.pageSize} from={salesPage.from} to={salesPage.to}
                    onPage={salesPage.setPage} onPageSize={salesPage.setPageSize}
                />
                <table className="min-w-full divide-y divide-neutral-200 dark:divide-neutral-700">
                    <thead className="bg-neutral-50 dark:bg-neutral-900">
                        <tr>
                            <th scope="col" className="w-16 px-4 py-2"></th>
                            {colChooser.visible('id') && <SortableTh label={t('pos.receivable.col.id')} colKey="id" sort={receivableSort} onSort={toggleReceivableSort} />}
                            {colChooser.visible('date') && <SortableTh label={t('pos.receivable.col.date')} colKey="date" sort={receivableSort} onSort={toggleReceivableSort} />}
                            {colChooser.visible('dueDate') && <SortableTh label={t('pos.receivable.col.due_date')} colKey="dueDate" sort={receivableSort} onSort={toggleReceivableSort} />}
                            {colChooser.visible('client') && <SortableTh label={t('pos.receivable.col.client')} colKey="client" sort={receivableSort} onSort={toggleReceivableSort} />}
                            {colChooser.visible('total') && <SortableTh label={t('pos.receivable.col.total')} colKey="total" sort={receivableSort} onSort={toggleReceivableSort} />}
                            {colChooser.visible('paid') && <SortableTh label={t('pos.receivable.col.paid')} colKey="paid" sort={receivableSort} onSort={toggleReceivableSort} />}
                            {colChooser.visible('balance') && <SortableTh label={t('pos.receivable.col.balance')} colKey="balance" sort={receivableSort} onSort={toggleReceivableSort} />}
                            {colChooser.visible('status') && <SortableTh label={t('pos.receivable.col.status')} colKey="status" sort={receivableSort} onSort={toggleReceivableSort} />}
                            <th scope="col" className="px-4 py-2 text-left text-sm font-medium text-neutral-500 dark:text-neutral-300 uppercase tracking-wider">{t('common.actions')}</th>
                        </tr>
                    </thead>
                    <tbody className="bg-white dark:bg-neutral-800 divide-y divide-neutral-200 dark:divide-neutral-700">
                        {salesPage.paged.length > 0 ? salesPage.paged.map((sale) => {
                            const isExpanded = expandedRows.has(sale.id);
                            const paymentsForSale = salePayments.filter(p => p.saleId === sale.id);
                            const vencimiento = () => {
                                if (!sale.dueDate) return <td className="px-4 py-2 whitespace-nowrap text-base text-neutral-700 dark:text-neutral-200">N/A</td>;
                                const today = new Date(); today.setHours(0,0,0,0);
                                const dueDate = new Date(sale.dueDate + 'T00:00:00');
                                const dayDiff = Math.ceil((dueDate.getTime() - today.getTime()) / (1000 * 3600 * 24));
                                let colorClass = dayDiff < 0 ? 'text-red-600 dark:text-red-400 font-bold' : dayDiff <= 7 ? 'text-yellow-600 dark:text-yellow-400 font-semibold' : 'text-green-600 dark:text-green-400';
                                return <td className="px-4 py-2 whitespace-nowrap text-base"><span className={colorClass}>{new Date(sale.dueDate + 'T00:00:00').toLocaleDateString()}</span></td>;
                            };

                            return (
                                <React.Fragment key={sale.id}>
                                    <tr className="hover:bg-neutral-50 dark:hover:bg-neutral-700">
                                        <td className="px-4 py-2">
                                          <div className="flex items-center gap-1">
                                            {sale.clientId ? (
                                                <input type="checkbox" checked={!!markedDocs[docKey(sale)]} onChange={() => toggleMarked(sale)}
                                                    className="h-4 w-4 rounded text-primary" title="Marcar para el estado de cuenta" aria-label="Marcar para el estado de cuenta" />
                                            ) : <span className="w-4" />}
                                            {paymentsForSale.length > 0 && (
                                                <button onClick={() => toggleRowExpansion(sale.id)} className="p-1 rounded-full hover:bg-neutral-200 dark:hover:bg-neutral-600" aria-expanded={isExpanded}>
                                                    {isExpanded ? <ChevronDownIcon className="w-4 h-4" /> : <ChevronRightIcon className="w-4 h-4" />}
                                                </button>
                                            )}
                                          </div>
                                        </td>
                                        {colChooser.visible('id') && <td className="px-4 py-2 whitespace-nowrap text-base text-neutral-700 dark:text-neutral-200">
                                            {(sale as any).isInvoice
                                                ? <span className="inline-flex items-center gap-1.5"><span className="text-[10px] px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300 font-medium">Factura</span>{(sale as any).invoiceNumber != null ? `#${(sale as any).invoiceNumber}` : sale.id.substring(0, 8).toUpperCase()}</span>
                                                : sale.id.substring(0, 8).toUpperCase()}
                                        </td>}
                                        {colChooser.visible('date') && <td className="px-4 py-2 whitespace-nowrap text-base text-neutral-700 dark:text-neutral-200">{new Date(sale.date).toLocaleDateString()}</td>}
                                        {colChooser.visible('dueDate') && vencimiento()}
                                        {colChooser.visible('client') && <td className="px-4 py-2 whitespace-nowrap text-base text-neutral-700 dark:text-neutral-200">{sale.clientId && getClientById(sale.clientId) ? <ClientNameLink clientId={sale.clientId} name={clientDocName(getClientById(sale.clientId)) || t('posx.receivable.walk_in')} /> : ((sale as any).clientName || getClientById(sale.clientId || '')?.name || t('posx.receivable.walk_in'))}</td>}
                                        {colChooser.visible('total') && <td className="px-4 py-2 whitespace-nowrap text-base text-neutral-700 dark:text-neutral-200">${formatNumber(sale.totalAmount)}</td>}
                                        {colChooser.visible('paid') && <td className="px-4 py-2 whitespace-nowrap text-base text-neutral-700 dark:text-neutral-200">${formatNumber(sale.totalPaid)}</td>}
                                        {colChooser.visible('balance') && <td className="px-4 py-2 whitespace-nowrap text-base"><span className="font-semibold text-red-600 dark:text-red-400">${formatNumber(sale.balance)}</span></td>}
                                        {colChooser.visible('status') && <td className="px-4 py-2 whitespace-nowrap text-base text-neutral-700 dark:text-neutral-200">{sale.effectiveStatus}</td>}
                                        <td className="px-4 py-2 whitespace-nowrap text-base font-medium">
                                             <div className="flex space-x-1">
                                                {!(sale as any).isInvoice && <>
                                                    <button onClick={() => requestSendReminder(sale)} className="text-orange-500 p-1" title={t('pos.receivable.action.reminder')}><EnvelopeIcon className="w-4 h-4"/></button>
                                                    <button onClick={() => handleEditReceivable(sale)} className="text-blue-600 p-1" title={t('pos.receivable.action.edit')}><EditIcon className="w-4 h-4"/></button>
                                                    <button onClick={() => setReceiptToPrint(saleToReceipt(sale))} className="text-blue-600 p-1" title={t('posx.receivable.reprint_invoice')}><PrinterIcon className="w-4 h-4"/></button>
                                                </>}
                                                <button onClick={() => setPaymentModalSale(sale)} className="text-green-600 p-1" title={t('pos.receivable.action.payment')} disabled={sale.balance <= 0}><BanknotesIcon className="w-4 h-4"/></button>
                                                {sale.clientId && <button onClick={() => setStatementFor({ clientId: sale.clientId! })} className="text-rose-600 p-1" title="Estado de cuenta del cliente"><DocumentArrowDownIcon className="w-4 h-4"/></button>}
                                                {!(sale as any).isInvoice && <button onClick={() => handleVoidReceivable(sale)} className="text-red-600 p-1" title={t('pos.receivable.action.void')}><TrashIconMini className="w-4 h-4"/></button>}
                                            </div>
                                        </td>
                                    </tr>
                                    {isExpanded && paymentsForSale.length > 0 && (
                                        <tr className="bg-neutral-50 dark:bg-neutral-900/50">
                                            <td colSpan={spanCols} className="p-3">
                                                <h4 className="text-sm font-semibold mb-2 text-neutral-600 dark:text-neutral-300">{t('posx.receivable.payment_history')}</h4>
                                                <table className="min-w-full bg-white dark:bg-neutral-800 rounded-md">
                                                    <thead className="bg-neutral-100 dark:bg-neutral-900 text-xs uppercase">
                                                        <tr>
                                                            <th className="px-3 py-1.5 text-left">{t('posx.receivable.hist.date')}</th>
                                                            <th className="px-3 py-1.5 text-right">{t('posx.receivable.hist.amount')}</th>
                                                            <th className="px-3 py-1.5 text-left">{t('posx.receivable.hist.method')}</th>
                                                            <th className="px-3 py-1.5 text-left">{t('posx.receivable.hist.reference')}</th>
                                                            <th className="px-3 py-1.5 text-center">{t('posx.receivable.hist.attachment')}</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {paymentsForSale.map(payment => (
                                                            <tr key={payment.id} className="border-t dark:border-neutral-700 text-sm">
                                                                <td className="px-3 py-1.5">{new Date(payment.paymentDate).toLocaleDateString()}</td>
                                                                <td className="px-3 py-1.5 text-right font-medium">${formatNumber(payment.amountPaid)}</td>
                                                                <td className="px-3 py-1.5">{payment.paymentMethodUsed}</td>
                                                                <td className="px-3 py-1.5">{payment.notes}</td>
                                                                <td className="px-3 py-1.5 text-center">
                                                                    {payment.attachment ? (
                                                                        <a href={payment.attachment} target="_blank" rel="noopener noreferrer" className="inline-block text-blue-500 hover:text-blue-600" title={t('posx.receivable.view_attachment')}>
                                                                            <PhotoIcon className="w-5 h-5" />
                                                                        </a>
                                                                    ) : t('posx.receivable.no')}
                                                                </td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </td>
                                        </tr>
                                    )}
                                </React.Fragment>
                            );
                        }) : (
                            <tr>
                                <td colSpan={spanCols} className="px-4 py-8 text-center text-neutral-500 dark:text-neutral-400">
                                    {t('posx.receivable.empty')}
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
                <PaginationFooter
                    total={salesPage.total} page={salesPage.page} pageCount={salesPage.pageCount}
                    pageSize={salesPage.pageSize} from={salesPage.from} to={salesPage.to}
                    onPage={salesPage.setPage} onPageSize={salesPage.setPageSize}
                />
            </div>

            <RecordPaymentModal isOpen={!!paymentModalSale} onClose={() => setPaymentModalSale(null)} sale={paymentModalSale} clientEmail={paymentModalSale?.clientId ? getClientById(paymentModalSale.clientId)?.email : null} onConfirm={handleConfirmPayment} />

            {/* Abono multi-factura: elegir cliente (con balance) → repartir el pago. */}
            <ClientSearchModal
                isOpen={showCreditSearch}
                onClose={() => setShowCreditSearch(false)}
                clients={clients}
                onClientSelect={(c) => { setShowCreditSearch(false); setCreditClient(c); }}
                onOpenCreateClient={() => setShowCreditSearch(false)}
                fromPos
            />
            <ClientCreditPaymentModal
                isOpen={!!creditClient}
                onClose={() => setCreditClient(null)}
                clientId={creditClient?.id || ''}
                clientName={creditClient ? clientDocName(creditClient) : undefined}
                onPaid={(info) => {
                    const name = creditClient ? `${creditClient.name} ${creditClient.lastName || ''}`.trim() : 'Cliente';
                    // El abono puede haber tocado ventas Y facturas: hay que refrescar las dos listas.
                    reloadSales();
                    reloadInvoices();
                    // Recibo de pago con folio + balance (inmutable). Si no vino, cae al comprobante simple.
                    if (info.receipt) {
                        printPaymentReceipt(info.receipt, { businessName: (settings as any)?.receiptConfig?.businessName, address: (settings as any)?.receiptConfig?.address, phone: (settings as any)?.receiptConfig?.phone });
                    } else {
                        setReceiptToPrint(buildAbonoReceipt(name, info.total, info.method, info.reference));
                    }
                }}
            />

            {/* Impresión de comprobante de abono / reimpresión de factura (respeta el formato Recibo/Factura). */}
            <ReceiptModal isOpen={!!receiptToPrint} onClose={() => setReceiptToPrint(null)} sale={receiptToPrint} config={settings.receiptConfig} />
            <ReceivableEditModal isOpen={showEditModal} onClose={() => setShowEditModal(false)} saleToEdit={saleToEdit} />
            {saleToVoid && <ConfirmationModal isOpen={showVoidConfirmModal} onClose={() => setShowVoidConfirmModal(false)} onConfirm={confirmVoidReceivable} title={t('pos.receivable.confirm_void.title')} message={t('pos.receivable.confirm_void.message', { id: `VTA-${saleToVoid.id.slice(-6)}` })} confirmButtonText={t('pos.receivable.confirm_void.btn')} />}
            
            <PaymentReminderModal
                isOpen={!!saleForReminder}
                onClose={() => setSaleForReminder(null)}
                sale={saleForReminder}
                clientName={saleForReminder ? (getClientById(saleForReminder.clientId)?.name || '') : ''}
                onSend={handleConfirmSendReminder}
            />
        </div>
    );
};
