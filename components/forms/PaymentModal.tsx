import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Modal } from '../Modal';
import { BUTTON_PRIMARY_CLASSES, BUTTON_SECONDARY_CLASSES } from '../../constants';
import { AthMovilButton } from '../pos/AthMovilButton';
import { AgilPayCardForm } from '../pos/AgilPayCardForm';
import { invoicesService, type Invoice, type PublicInvoice } from '../../services/invoices';
import { parseAmount, round2, computeBalance, evaluatePayment, coversBalance } from './paymentMath';
import { getPrintFormat, setPrintFormat, type PrintFormat } from '../../services/receiptPrinter';
import { toast } from 'react-hot-toast';
import { useTranslation } from '../../contexts/GlobalSettingsContext';
import { formatNumber } from '../../utils/numberFormat';

const publicLink = (token: string) => `${window.location.origin}/pay/${token}`;

// Métodos dinámicos: string libre (viene de la config de Métodos de Pago).
export type PaymentMethod = string;

/** Opción de método de pago que recibe el modal (derivada de la config del negocio). */
export interface PaymentMethodOption {
  name: string;
  type: string;               // cash | card | ath_movil | credit | check | invoice | custom
  requiresReference: boolean; // pide un dato (Nº cheque, confirmación ATH…)
  referenceLabel: string;
  config?: Record<string, string>; // keys (ej. tokens ATH Móvil)
}

interface Payment {
  method: string;
  amount: number;
  /** Referencia opcional (ej. número de cheque / confirmación ATH). */
  reference?: string;
}

interface PaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  totalAmount: number;
  subtotalAmount?: number;
  taxAmount?: number;
  athItems?: { name: string; quantity: number; price: number }[];
  customerName?: string;
  customerEmail?: string;
  initialMethod: string;
  /** Métodos habilitados (en orden); el índice define el atajo F1, F2, … */
  methods: PaymentMethodOption[];
  onFinalizeSale: (paymentMethods: Payment[], changeDue?: number) => void;
  /** Venta ya registrada: la pantalla se queda mostrando cobrado y cambio (Enter o ESC sale). */
  completed?: { saleNumber: string; total: number; received: number; change: number; methods: string } | null;
  /** La venta se está registrando en el servidor (evita doble Enter). */
  processing?: boolean;
}

// Denominaciones rápidas de efectivo (billetes comunes).
// Denominaciones de billetes (como el POS de referencia). Al tocarlas se SUMAN al efectivo
// recibido, para que el cajero cuente el dinero que entrega el cliente.
const CASH_DENOMINATIONS = [100, 50, 20, 10, 5, 1];

export const PaymentModal: React.FC<PaymentModalProps> = ({ isOpen, onClose, totalAmount, subtotalAmount, taxAmount, athItems, customerName, customerEmail, initialMethod, methods, onFinalizeSale, completed, processing }) => {
    const { t } = useTranslation();
    const [payments, setPayments] = useState<Payment[]>([]);
    const [selectedMethod, setSelectedMethod] = useState<string>(initialMethod);
    const [amountInput, setAmountInput] = useState('');
    const [referenceInput, setReferenceInput] = useState(''); // dato requerido (cheque/ATH/etc.)
    // Vuelto a devolver: el efectivo entregado por encima del saldo. Es solo informativo
    // (NO se registra como pago; el cajón solo retiene el monto de la venta).
    const [changeDue, setChangeDue] = useState(0);
    // ATH Móvil por QR/link: se genera una factura pública con el monto exacto del saldo.
    const [athInvoice, setAthInvoice] = useState<Invoice | null>(null);
    // Formato a imprimir al finalizar (recibo térmico vs factura carta). Sticky por dispositivo.
    const [printFormat, setPrintFormatState] = useState<PrintFormat>(getPrintFormat());
    const changeFormat = (f: PrintFormat) => { setPrintFormat(f); setPrintFormatState(f); };
    const [athQr, setAthQr] = useState('');
    const [athGenerating, setAthGenerating] = useState(false);
    // Sondeo del pago ATH por QR: cuando el cliente paga en el link, lo registramos solo (sin teclear).
    const [athPaidMsg, setAthPaidMsg] = useState<string | null>(null);
    const athHandledRef = useRef(false);
    const athDetectRef = useRef<(pub: PublicInvoice) => void>(() => {});
    const amountInputRef = useRef<HTMLInputElement>(null);
    // Siempre apunta a la acción actual de Enter (evita closures obsoletos en el listener global).
    const onEnterRef = useRef<() => void>(() => {});
    // F12: finaliza SOLO si la venta ya está totalmente pagada (atajo de "cobro terminado").
    const finalizeIfPaidRef = useRef<() => void>(() => {});
    const completedRef = useRef(completed);
    completedRef.current = completed;
    const processingRef = useRef(!!processing);
    processingRef.current = !!processing;
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;

    const totalPaid = useMemo(() => payments.reduce((sum, p) => sum + p.amount, 0), [payments]);
    // El saldo se redondea a centavos: el total con IVU puede tener >2 decimales (ej. 120.38655),
    // y la pantalla muestra 120.39. Sin redondear, pagar "120.39" se rechazaba por "superar el saldo".
    const balance = computeBalance(totalAmount, totalPaid);
    const isFullyPaid = balance <= 0.001; // Using a small epsilon for float comparison
    const selectedConfig = useMemo(() => methods.find(m => m.name === selectedMethod), [methods, selectedMethod]);
    const isCash = selectedConfig?.type === 'cash';
    // ATH Móvil: el Nº de confirmación es SIEMPRE opcional (aunque una config vieja diga
    // requiresReference), para no bloquear la venta. Se muestra pero no se exige.
    const isAth = selectedConfig?.type === 'ath_movil';
    const needsRef = !!selectedConfig?.requiresReference && !isAth;
    const showRefField = needsRef || isAth;
    const refLabel = selectedConfig?.referenceLabel || t('cmpx.payment.reference_default');

    // Valores EN VIVO: incluyen el efectivo que se está tecleando (aún sin "Agregar Pago") Y el
    // cambio ya calculado de un pago aplicado (changeDue). Así el "Cambio a Devolver" no se pone
    // en 0 al Agregar Pago cuando el cliente pagó de más (el excedente se recorta al saldo y el
    // cambio se guarda aparte).
    const typedCash = isCash ? (parseAmount(amountInput) || 0) : 0;
    const liveChange = round2(changeDue + Math.max(0, typedCash - balance));
    const liveReceived = round2(totalPaid + changeDue + typedCash);
    const livePending = Math.max(0, round2(balance - typedCash));
    // Métodos que se pueden confirmar con un solo Enter (sin referencia ni pasarela externa).
    const isDirectMethod = !needsRef && selectedConfig?.type !== 'agilpay' && selectedConfig?.type !== 'ath_movil';

    const focusAmount = () => {
        setTimeout(() => {
            amountInputRef.current?.focus();
            amountInputRef.current?.select();
        }, 0);
    };

    useEffect(() => {
        if (isOpen) {
            setPayments([]);
            setSelectedMethod(initialMethod);
            setChangeDue(0);
            setReferenceInput('');
            setAthInvoice(null);
            setAthQr('');
            setAthPaidMsg(null);
            athHandledRef.current = false;
        }
    }, [isOpen, initialMethod]);

    // Sondeo automático: mientras haya un QR/link ATH activo y saldo pendiente, consulta la factura
    // pública cada 4s; al detectar el pago, lo registra en la venta automáticamente.
    useEffect(() => {
        if (!isOpen || !athInvoice) return;
        athHandledRef.current = false;
        const token = athInvoice.publicToken;
        let stop = false;
        const tick = async () => {
            if (stop || athHandledRef.current) return;
            try {
                const pub = await invoicesService.getPublic(token);
                if (pub.amountPaid > 0 || pub.status === 'paid' || pub.status === 'partial') athDetectRef.current(pub);
            } catch { /* reintenta en el próximo tick */ }
        };
        const id = window.setInterval(tick, 4000);
        tick();
        return () => { stop = true; window.clearInterval(id); };
    }, [isOpen, athInvoice?.publicToken]);

    useEffect(() => {
        if (!isOpen) return;
        // Efectivo: arranca VACÍO (el cajero teclea el efectivo recibido; el placeholder muestra 0.00).
        // Otros métodos: prellenar con el saldo exacto (un Enter finaliza de una).
        setAmountInput(isCash ? '' : (balance > 0 ? balance.toFixed(2) : ''));
    }, [balance, isOpen, isCash]);

    // Mantiene el foco en el monto al abrir y al cambiar de método (agiliza el tecleo).
    useEffect(() => {
        if (isOpen) focusAmount();
    }, [isOpen, selectedMethod]);

    // Atajos de teclado: F1..F5 seleccionan método; Enter agrega el pago o finaliza la venta.
    // F12 finaliza la venta SOLO cuando ya está totalmente pagada.
    useEffect(() => {
        if (!isOpen) return;
        const handler = (e: KeyboardEvent) => {
            // Venta terminada: Enter sale (ESC lo maneja el Modal). Si hay otro modal encima
            // (p. ej. elegir cómo imprimir), no se toca.
            if (completedRef.current) {
                if (e.key === 'Enter' && Number(document.body.dataset.modalCount || '0') <= 1) {
                    e.preventDefault();
                    onCloseRef.current();
                }
                return;
            }
            if (processingRef.current) {
                if (e.key === 'Enter' || e.key === 'F12') e.preventDefault();
                return;
            }
            const fk = /^F([1-9])$/.exec(e.key);
            if (fk) {
                const idx = Number(fk[1]) - 1;
                if (idx < methods.length) {
                    e.preventDefault();
                    setSelectedMethod(methods[idx].name);
                    focusAmount();
                }
                return;
            }
            if (e.key === 'Enter') {
                e.preventDefault();
                onEnterRef.current();
                return;
            }
            if (e.key === 'F12') {
                e.preventDefault();
                finalizeIfPaidRef.current();
            }
        };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [isOpen]);

    const handleAddPayment = () => {
        const res = evaluatePayment({ amountInput, balance, isCash, needsRef, hasReference: !!referenceInput.trim() });
        if (!res.ok) {
            if (res.error === 'invalid') toast.error(t('cmpx.payment.err_invalid'));
            else if (res.error === 'exceeds') toast.error(t('cmpx.payment.err_exceeds'));
            else toast.error(t('cmpx.payment.err_ref', { label: refLabel }));
            return;
        }
        setPayments(prev => [...prev, {
            method: selectedMethod,
            amount: res.applied,
            // Guarda la referencia si el cajero la escribió (obligatoria u opcional, ej. ATH).
            ...(referenceInput.trim() ? { reference: referenceInput.trim() } : {}),
        }]);
        setChangeDue(res.change);
        setReferenceInput('');
    };

    // Éxito de un cobro por gateway (ATH Móvil / AgilPay): registra el pago del saldo con la referencia.
    const handleGatewaySuccess = (ref: string) => {
        setReferenceInput(ref);
        const remaining = parseFloat(balance.toFixed(2));
        if (remaining > 0) {
            setPayments(prev => [...prev, { method: selectedMethod, amount: remaining, reference: ref }]);
        }
        toast.success(t('cmpx.payment.payment_received'));
    };

    // Genera un link/QR de pago ATH Móvil para el saldo actual (factura pública con monto exacto).
    const generateAthQr = async () => {
        const amount = parseFloat(balance.toFixed(2));
        if (amount <= 0) { toast.error(t('cmpx.payment.no_balance')); return; }
        setAthGenerating(true);
        setAthPaidMsg(null);
        athHandledRef.current = false;
        try {
            const inv = await invoicesService.create({
                items: [{ name: 'Pago en caja', quantity: 1, unitPrice: amount }],
                taxRate: 0, // el monto ya es el total del saldo; no recalcular impuesto
                description: 'Cobro por ATH Móvil (caja)',
                allowedMethods: 'ath', // el link de caja es solo para ATH Móvil
            });
            const QR = await import('qrcode');
            const url = await QR.toDataURL(publicLink(inv.publicToken), { width: 220, margin: 1 });
            setAthInvoice(inv);
            setAthQr(url);
        } catch {
            toast.error(t('cmpx.payment.err_gen_link'));
        } finally {
            setAthGenerating(false);
        }
    };

    const copyAthLink = async () => {
        if (!athInvoice) return;
        try { await navigator.clipboard.writeText(publicLink(athInvoice.publicToken)); toast.success(t('cmpx.payment.link_copied')); }
        catch { toast.error(t('cmpx.payment.err_copy')); }
    };

    const handleRemovePayment = (index: number) => {
        setPayments(prev => prev.filter((_, i) => i !== index));
        setChangeDue(0);
    };

    const handleFinalize = () => {
        if (!isFullyPaid) {
            // As a fallback, if the remaining amount is small, add it automatically with the selected method.
            const remaining = parseFloat(balance.toFixed(2));
            if (remaining > 0) {
                 onFinalizeSale([...payments, { method: selectedMethod, amount: remaining }], changeDue);
            } else {
                 onFinalizeSale(payments, changeDue);
            }
        } else {
            onFinalizeSale(payments, changeDue);
        }
    };

    // Enter con un método directo (efectivo/tarjeta/crédito/factura) que ya cubre el saldo:
    // aplica el pago y finaliza la venta en un solo paso (muestra el cambio en el recibo).
    const tryQuickFinalize = (): boolean => {
        if (isFullyPaid || !isDirectMethod) return false;
        if (!coversBalance(amountInput, balance)) return false; // no cubre el saldo aún
        const amount = round2(parseAmount(amountInput));
        const applied = Math.min(amount, balance);
        const change = Math.max(0, amount - balance);
        onFinalizeSale([...payments, { method: selectedMethod, amount: applied }], change);
        return true;
    };

    // Enter: si un método directo cubre el saldo → aplica y finaliza de una;
    // si ya está pagado → finaliza; si no → agrega el pago.
    onEnterRef.current = () => {
        if (isFullyPaid) {
            handleFinalize();
        } else if (!tryQuickFinalize()) {
            handleAddPayment();
        }
    };
    // F12: finaliza solo cuando ya no queda saldo (cobro completado).
    finalizeIfPaidRef.current = () => {
        if (isFullyPaid) handleFinalize();
        else toast.error(t('cmpx.payment.err_balance_left'));
    };
    // Pago ATH detectado por el sondeo → registra el abono automáticamente (una sola vez).
    athDetectRef.current = (pub) => {
        if (athHandledRef.current) return;
        const paid = Math.min(round2(pub.amountPaid || 0), round2(balance));
        if (paid <= 0.001) return;
        athHandledRef.current = true;
        const ref = pub.paidReference || pub.payments?.[pub.payments.length - 1]?.reference || 'ATH Móvil';
        setPayments(prev => [...prev, { method: selectedMethod, amount: paid, reference: ref || undefined }]);
        setAthPaidMsg(t('cmpx.payment.ath_received_msg'));
        toast.success(t('cmpx.payment.ath_received_toast'));
    };

    // Venta terminada: misma pantalla de pago con lo cobrado y el cambio; Enter o ESC para salir.
    if (completed) {
        return (
            <Modal
                isOpen={isOpen}
                onClose={onClose}
                title={t('cmpx.payment.title')}
                size="screen"
                footer={
                    <div className="flex justify-end">
                        <button type="button" onClick={onClose} className={`${BUTTON_PRIMARY_CLASSES} bg-green-600 hover:bg-green-700 !text-2xl !px-10 !py-4`}>
                            {t('cmpx.payment.new_sale')} <span className="ml-2 text-sm opacity-80">(Enter / Esc)</span>
                        </button>
                    </div>
                }
            >
                <div className="space-y-5">
                    <div className="flex items-center justify-between gap-3 flex-wrap bg-green-50 dark:bg-green-900/30 border-2 border-green-300 dark:border-green-700 rounded-xl px-6 py-4">
                        <span className="text-3xl font-extrabold text-green-700 dark:text-green-300">✓ {t('cmpx.payment.sale_done')}</span>
                        <span className="text-xl font-semibold text-neutral-600 dark:text-neutral-300">{t('cmpx.payment.sale_number', { n: completed.saleNumber })} · {completed.methods}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="flex items-center justify-between gap-4 bg-primary/10 dark:bg-primary/20 border-2 border-primary/30 rounded-xl px-6 py-5">
                            <span className="text-2xl sm:text-3xl font-semibold text-primary dark:text-accent">{t('cmpx.payment.total_to_charge')}</span>
                            <span className="text-5xl sm:text-6xl font-extrabold text-primary dark:text-accent tabular-nums leading-none">${formatNumber(completed.total)}</span>
                        </div>
                        <div className="flex items-center justify-between gap-4 bg-primary/10 dark:bg-primary/20 border-2 border-primary/30 rounded-xl px-6 py-5">
                            <span className="text-2xl sm:text-3xl font-semibold text-primary dark:text-accent">{t('cmpx.payment.total_received')}</span>
                            <span className="text-5xl sm:text-6xl font-extrabold text-primary dark:text-accent tabular-nums leading-none">${formatNumber(completed.received)}</span>
                        </div>
                        <div className="col-span-2 flex items-center justify-between gap-4 bg-green-50 dark:bg-green-900/30 border-2 border-green-200 dark:border-green-800 rounded-xl px-6 py-8">
                            <span className="text-3xl sm:text-4xl font-semibold text-green-700 dark:text-green-300">{t('cmpx.payment.change_due')}</span>
                            <span className="text-7xl sm:text-8xl font-extrabold text-green-600 dark:text-green-400 tabular-nums leading-none">${formatNumber(completed.change)}</span>
                        </div>
                    </div>
                </div>
            </Modal>
        );
    }

    // Pie fijo del modal: qué imprimir + Cancelar / Finalizar siempre abajo (header · body · footer).
    const footerContent = (
            <div className="flex justify-between items-center gap-3 flex-wrap">
                {/* Qué imprimir al finalizar (como el POS clásico) */}
                <div className="flex items-center gap-4 text-base">
                    <span className="font-medium text-neutral-600 dark:text-neutral-300">{t('cmpx.payment.print_label')}</span>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                        <input type="radio" name="printFormat" checked={printFormat === 'recibo'} onChange={() => changeFormat('recibo')} className="h-4 w-4" />
                        {t('cmpx.payment.receipt')}
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                        <input type="radio" name="printFormat" checked={printFormat === 'factura'} onChange={() => changeFormat('factura')} className="h-4 w-4" />
                        {t('cmpx.payment.invoice')}
                    </label>
                </div>
                <div className="flex items-stretch space-x-3">
                    <button type="button" onClick={onClose} className={`${BUTTON_SECONDARY_CLASSES} !text-lg !px-8`}>
                        {t('common.cancel')}
                    </button>
                    <button
                        type="button"
                        onClick={() => { if (!tryQuickFinalize()) handleFinalize(); }}
                        className={`${BUTTON_PRIMARY_CLASSES} bg-green-600 hover:bg-green-700 disabled:bg-gray-400 !text-2xl !px-10 !py-4`}
                        // Habilitado cuando ya está pagado, O cuando el monto escrito (método directo) cubre
                        // el saldo: así no hay que pulsar "Agregar Pago" primero (USO-13).
                        disabled={!!processing || (balance > 0.001 && !(isDirectMethod && coversBalance(amountInput, balance)))}
                    >
                        {processing ? t('cmpx.payment.processing') : <>{t('cmpx.payment.finalize')} <span className="ml-2 text-sm opacity-80">(Enter / F12)</span></>}
                    </button>
                </div>
            </div>
    );

    return (
        <Modal isOpen={isOpen} onClose={onClose} title={t('cmpx.payment.title')} size="screen" footer={footerContent}>
            <div className="space-y-5">
                {/* 1) Selección de método — arriba, 100% ancho */}
                <div>
                    <h3 className="text-lg font-semibold text-neutral-700 dark:text-neutral-200 mb-2">{t('cmpx.payment.select_method_amount')}</h3>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                        {methods.map((m, i) => (
                            <button
                                key={m.name}
                                type="button"
                                onClick={() => { setSelectedMethod(m.name); focusAmount(); }}
                                title={t('cmpx.payment.shortcut', { n: i + 1 })}
                                className={`relative p-4 border rounded-lg text-lg font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-offset-1 dark:focus:ring-offset-neutral-800 ${
                                    selectedMethod === m.name
                                        ? 'border-teal-500 ring-2 ring-teal-300 dark:ring-teal-600 bg-teal-50 dark:bg-teal-900/50'
                                        : 'border-neutral-300 dark:border-neutral-600 hover:bg-neutral-100 dark:hover:bg-neutral-700'
                                }`}
                            >
                                {i < 9 && <span className="absolute top-1 left-1.5 text-xs font-bold text-neutral-400 dark:text-neutral-500">F{i + 1}</span>}
                                {m.name}
                            </button>
                        ))}
                    </div>
                </div>

                {/* 2) Contenido del método — al medio, 100% ancho */}
                <div className="space-y-4">
                    <div className="space-y-1">
                        <label htmlFor="paymentAmount" className="text-lg font-semibold">
                            {t('cmpx.payment.amount_for', { method: selectedMethod })}
                        </label>
                        <div className="flex items-center gap-2">
                            <input
                                id="paymentAmount"
                                ref={amountInputRef}
                                type="text"
                                inputMode="decimal"
                                value={amountInput}
                                onChange={(e) => setAmountInput(e.target.value)}
                                placeholder="0.00"
                                className="w-full text-5xl font-bold px-5 py-5 border-teal-400 border-2 rounded-md focus:ring-teal-500 focus:border-teal-500 dark:bg-neutral-700 placeholder:text-neutral-300 dark:placeholder:text-neutral-500 tabular-nums"
                                autoComplete="off"
                            />
                            <button
                                type="button"
                                onClick={handleAddPayment}
                                className="self-stretch px-6 whitespace-nowrap bg-neutral-200 dark:bg-neutral-600 rounded-md text-lg font-semibold hover:bg-neutral-300 dark:hover:bg-neutral-500 disabled:opacity-50"
                                disabled={isFullyPaid}
                            >
                                {t('cmpx.payment.add_payment')}
                            </button>
                        </div>

                        {/* ATH Móvil en vivo (si hay token configurado): botón oficial de pago. */}
                        {selectedConfig?.type === 'ath_movil' && selectedConfig?.config?.publicToken && !isFullyPaid && (
                            <div className="pt-2">
                                <AthMovilButton
                                    publicToken={selectedConfig.config.publicToken}
                                    environment={selectedConfig.config.environment || 'production'}
                                    total={parseFloat(balance.toFixed(2))}
                                    subtotal={subtotalAmount}
                                    tax={taxAmount}
                                    items={athItems}
                                    onSuccess={handleGatewaySuccess}
                                    onFail={(m) => toast.error(m)}
                                />
                                <p className="text-xs text-neutral-400">{t('cmpx.payment.confirm_manual')}</p>
                            </div>
                        )}

                        {/* ATH Móvil por QR/link: el cliente escanea, paga y el cajero confirma manualmente. */}
                        {selectedConfig?.type === 'ath_movil' && !isFullyPaid && (
                            <div className="pt-2 border border-neutral-200 dark:border-neutral-600 rounded-md p-3 space-y-2">
                                {!athInvoice ? (
                                    <button
                                        type="button"
                                        onClick={generateAthQr}
                                        disabled={athGenerating || balance <= 0}
                                        className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-semibold py-2 rounded-md"
                                    >
                                        {athGenerating ? t('cmpx.payment.generating') : t('cmpx.payment.generate_qr', { amount: formatNumber(Math.max(0, balance)) })}
                                    </button>
                                ) : athPaidMsg ? (
                                    <p className="text-center text-sm font-semibold text-green-700 dark:text-green-300 py-3">{athPaidMsg}</p>
                                ) : (
                                    <div className="text-center space-y-2">
                                        <p className="text-xs text-neutral-500">{t('cmpx.payment.qr_instr_pre')} <b>{t('cmpx.payment.qr_instr_auto')}</b> {t('cmpx.payment.qr_instr_post')}</p>
                                        {athQr && <img src={athQr} alt={t('cmpx.payment.qr_alt')} className="mx-auto rounded-md border border-neutral-200 dark:border-neutral-700" />}
                                        <p className="flex items-center justify-center gap-2 text-xs text-indigo-600 dark:text-indigo-400">
                                            <span className="inline-block h-2 w-2 rounded-full bg-indigo-500 animate-pulse" /> {t('cmpx.payment.waiting')}
                                        </p>
                                        <div className="flex gap-2">
                                            <input readOnly value={publicLink(athInvoice.publicToken)} onFocus={e => e.currentTarget.select()} className="w-full text-xs px-2 py-1.5 border border-neutral-300 dark:border-neutral-600 rounded-md dark:bg-neutral-700" />
                                            <button type="button" onClick={copyAthLink} className="px-3 py-1.5 text-xs font-semibold bg-neutral-200 dark:bg-neutral-600 rounded-md hover:bg-neutral-300 dark:hover:bg-neutral-500">{t('cmpx.payment.copy')}</button>
                                        </div>
                                        <a href={publicLink(athInvoice.publicToken)} target="_blank" rel="noreferrer" className="inline-block text-xs text-teal-600 dark:text-teal-400 hover:underline">{t('cmpx.payment.open_client_view')}</a>
                                        <p className="text-[11px] text-neutral-400">{t('cmpx.payment.no_auto_confirm')}</p>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* AgilPay (Dynamics Payments): cobro real con tarjeta si está configurado. */}
                        {selectedConfig?.type === 'agilpay' && selectedConfig?.config?.merchantKey && selectedConfig?.config?.clientId && !isFullyPaid && (
                            <AgilPayCardForm
                                amount={parseFloat(balance.toFixed(2))}
                                tax={taxAmount}
                                customerName={customerName}
                                customerEmail={customerEmail}
                                onSuccess={handleGatewaySuccess}
                            />
                        )}

                        {/* Métodos con referencia (cheque obligatorio; ATH Móvil opcional, etc.) */}
                        {showRefField && (
                            <div className="pt-2">
                                <label htmlFor="paymentReference" className="block text-sm font-medium mb-1">{refLabel}{!needsRef ? ` ${t('cmpx.common.optional_paren')}` : ''}</label>
                                <input
                                    id="paymentReference"
                                    type="text"
                                    value={referenceInput}
                                    onChange={(e) => setReferenceInput(e.target.value)}
                                    placeholder={refLabel}
                                    autoComplete="off"
                                    className="w-full text-base px-3 py-1.5 border border-neutral-300 dark:border-neutral-600 rounded-md focus:ring-teal-500 focus:border-teal-500 dark:bg-neutral-700"
                                />
                            </div>
                        )}

                        {/* Efectivo: billetes que SE SUMAN (contar el recibido) + Exacto/Limpiar + vuelto en vivo */}
                        {isCash && (
                            <div className="pt-2 space-y-2">
                                <div className="flex flex-wrap gap-1.5">
                                    <button
                                        type="button"
                                        onClick={() => setAmountInput(balance > 0 ? balance.toFixed(2) : '0.00')}
                                        className="px-4 py-2 text-base font-semibold rounded-md border border-teal-400 text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-900/40"
                                    >
                                        {t('cmpx.payment.exact')}
                                    </button>
                                    {CASH_DENOMINATIONS.map(amt => (
                                        <button
                                            key={amt}
                                            type="button"
                                            onClick={() => setAmountInput(prev => round2((parseAmount(prev) || 0) + amt).toFixed(2))}
                                            className="px-4 py-2 text-base font-semibold rounded-md border border-neutral-300 dark:border-neutral-600 hover:bg-neutral-100 dark:hover:bg-neutral-700"
                                        >
                                            +${amt}
                                        </button>
                                    ))}
                                    <button
                                        type="button"
                                        onClick={() => setAmountInput('0.00')}
                                        className="px-4 py-2 text-base font-semibold rounded-md border border-red-300 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30"
                                    >
                                        {t('cmpx.payment.clear')}
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* 3) Totales grandes estilo POS en rejilla 2×2 — etiqueta grande a la izquierda,
                        número enorme a la derecha (justify-between), bien alineados. Las 4 cajas a la vez. */}
                    <div className="grid grid-cols-2 gap-3">
                        <div className="flex items-center justify-between gap-4 bg-primary/10 dark:bg-primary/20 border-2 border-primary/30 rounded-xl px-6 py-5">
                            <span className="text-2xl sm:text-3xl font-semibold text-primary dark:text-accent">{t('cmpx.payment.total_to_charge')}</span>
                            <span className="text-5xl sm:text-6xl font-extrabold text-primary dark:text-accent tabular-nums leading-none">${formatNumber(totalAmount)}</span>
                        </div>
                        <div className="flex items-center justify-between gap-4 bg-primary/10 dark:bg-primary/20 border-2 border-primary/30 rounded-xl px-6 py-5">
                            <span className="text-2xl sm:text-3xl font-semibold text-primary dark:text-accent">{t('cmpx.payment.total_received')}</span>
                            <span className="text-5xl sm:text-6xl font-extrabold text-primary dark:text-accent tabular-nums leading-none">${formatNumber(liveReceived)}</span>
                        </div>
                        <div className="flex items-center justify-between gap-4 bg-red-50 dark:bg-red-900/30 border-2 border-red-200 dark:border-red-800 rounded-xl px-6 py-5">
                            <span className="text-2xl sm:text-3xl font-semibold text-red-700 dark:text-red-300">{t('cmpx.payment.pending_balance')}</span>
                            <span className="text-5xl sm:text-6xl font-extrabold text-red-600 dark:text-red-400 tabular-nums leading-none">${formatNumber(livePending)}</span>
                        </div>
                        <div className="flex items-center justify-between gap-4 bg-green-50 dark:bg-green-900/30 border-2 border-green-200 dark:border-green-800 rounded-xl px-6 py-5">
                            <span className="text-2xl sm:text-3xl font-semibold text-green-700 dark:text-green-300">{t('cmpx.payment.change_due')}</span>
                            <span className="text-5xl sm:text-6xl font-extrabold text-green-600 dark:text-green-400 tabular-nums leading-none">${formatNumber(liveChange)}</span>
                        </div>
                    </div>

                    {/* Pagos aplicados (detalle) */}
                    <div>
                        <h3 className="text-xl font-semibold text-neutral-600 dark:text-neutral-300 mb-2">{t('cmpx.payment.applied_payments')}</h3>
                        {payments.length === 0 ? (
                            <p className="text-lg text-neutral-500 dark:text-neutral-400">{t('cmpx.payment.no_payments')}</p>
                        ) : (
                            <div className="grid grid-cols-2 gap-3 max-h-56 overflow-y-auto pr-1">
                                {payments.map((p, i) => (
                                    <div key={i} className="flex items-center justify-between gap-3 bg-neutral-100 dark:bg-neutral-700 rounded-xl px-5 py-4">
                                        <span className="text-lg sm:text-xl font-medium text-neutral-700 dark:text-neutral-200 truncate">{p.method}{p.reference ? ` (${p.reference})` : ''}</span>
                                        <div className="flex items-center gap-3 flex-shrink-0">
                                            <span className="text-2xl sm:text-3xl font-extrabold tabular-nums text-neutral-800 dark:text-neutral-100">${formatNumber(p.amount)}</span>
                                            <button onClick={() => handleRemovePayment(i)} className="text-red-500 hover:text-red-700 text-3xl leading-none" aria-label="Quitar pago">&times;</button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            </div>

        </Modal>
    );
};