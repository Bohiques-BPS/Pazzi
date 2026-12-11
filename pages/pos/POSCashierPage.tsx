import React, { useState, useEffect, useMemo, useCallback, useRef, lazy, Suspense } from 'react';
import { useNavigate } from 'react-router-dom';
import { useData } from '../../contexts/DataContext';
import { useAuth } from '../../contexts/AuthContext';
import { useGlobalSettings, useTranslation } from '../../contexts/GlobalSettingsContext'; // Imported useTranslation
import { Product, CartItem, Client, Branch, Caja, HeldCart, Estimate, LayawayStatus, User, UserRole, Employee, Project, EstimateStatus, Sale, ProductVariation } from '../../types';
import { getCajaDesign } from '../../utils/cajaDesigns';
import { getEffectiveUnitPrice } from '../../utils/pricing';
import { classTaxParts } from '../../utils/taxClasses';
import {
    XMarkIcon,
    TruckIcon,
    ArchiveBoxIcon,
    UserPlusIcon,
    EyeIcon,
    ClipboardDocumentListIcon,
    PrinterIcon,
    FloppyDiskIcon,
    UserIcon as UserKeyIcon,
    ExclamationTriangleIcon,
    KeyIcon,
    MagnifyingGlassIcon,
    TrashIconMini, BanknotesIcon, CreditCardIcon, AthMovilIcon,
    ChatBubbleLeftRightIcon,
    DocumentTextIcon, // A generic document icon
    BriefcaseIcon,
    PlusIcon,
    ArrowLeftOnRectangleIcon as ExitIcon,
    TagIcon,
    ArrowUturnLeftIcon,
    CameraIcon,
} from '../../components/icons';
import { ProductAutocomplete } from '../../components/ui/ProductAutocomplete';
import { ReceiptModal, buildReceiptHTML, printReceiptSmart, type ReceiptSale } from '../../components/pos/ReceiptModal';
import { DailyCloseModal } from '../../components/pos/DailyCloseModal';
import { CajaHistoryModal } from '../../components/pos/CajaHistoryModal';
import { ReprintModal, toReceiptSale } from '../../components/pos/ReprintModal';
import { CartLineModal } from '../../components/pos/CartLineModal';
import { ManualPriceModal } from '../../components/pos/ManualPriceModal';
import { GeneralItemModal } from '../../components/pos/GeneralItemModal';
import { PunchModal } from '../../components/pos/PunchModal';
import { productsService } from '../../services/products';
import { newBundleKey } from '../../utils/bundles';
import { BundleCartHeader, isBundleGroupStart } from '../../components/pos/BundleCartHeader';
import { formatNumber } from '../../utils/numberFormat';

// Precio manual: la caja pide el precio al agregar productos/variantes con "Pedir precio manual al vender".
// Poner en false para apagarlo en todas las cajas (se agregan con su precio base).
const MANUAL_PRICE_ENABLED = true;

// Lazy: ZXing solo se descarga al abrir la cámara (no infla el bundle inicial del POS).
const CameraScanModal = lazy(() =>
    import('../../components/ui/CameraScanModal').then(m => ({ default: m.CameraScanModal }))
);
import { ClientSearchModal } from '../../components/ClientSearchModal';
import { ClientFormModal } from '../pm/ClientFormModal';
import { HeldCartsModal } from '../../components/ui/HeldCartsModal';
import { ClientEstimatesModal } from '../../components/ui/ClientEstimatesModal';
import { ClientCreditPaymentModal } from '../../components/ui/ClientCreditPaymentModal';
import { ClientAccountModal } from '../../components/ui/ClientAccountModal';
import { DeliverySetupModal, deliveryDefaultsFromClient } from '../../components/pos/DeliverySetupModal';
import { ClientDeliveriesList } from '../../components/pos/ClientDeliveriesList';
import { deliveryAddress, type DeliveryInput } from '../../services/deliveries';
import { readDeliveryPricing } from '../../utils/deliveryPricing';
import { CreateLayawayModal } from '../../components/forms/CreateLayawayModal';
import { UserSwitchModal } from '../../components/ui/UserSwitchModal';
import { POSProjectFormModal } from './POSProjectFormModal';
import { BUTTON_SECONDARY_SM_CLASSES, inputFormStyle, POS_BUTTON_CYAN_CLASSES, BUTTON_PRIMARY_SM_CLASSES, DEFAULT_CLIENT_ID } from '../../constants';
import { PaymentModal, PaymentMethod } from '../../components/forms/PaymentModal';
import { ModernPaymentModal } from '../../components/forms/ModernPaymentModal';
import { ModernDiscountModal } from '../../components/forms/ModernDiscountModal';
import { ModernClientSearchModal } from '../../components/pos/modern/ModernClientSearchModal';
import { ModernHeldCartsModal } from '../../components/pos/modern/ModernHeldCartsModal';
import { ModernPayoutModal } from '../../components/pos/modern/ModernPayoutModal';
import { ModernPunchModal } from '../../components/pos/modern/ModernPunchModal';
import { Modal, ConfirmationModal } from '../../components/Modal';
import { EndShiftModal } from '../../components/ui/EndShiftModal';
import { PayoutModal } from '../../components/forms/PayoutModal';
import { DiscountAuthModal } from '../../components/forms/DiscountAuthModal';
import { ReturnModal } from '../../components/forms/ReturnModal';
import { thumbUrl } from '../../utils/imageThumb';
import { OpenCajaModal } from '../../components/forms/OpenCajaModal';
import { CajaFormModal } from '../../components/forms/CajaFormModal';
import logo from '../../assets/logo.png';
import { authService } from '../../services/auth';
import { projectsService, normalizeProjectFromApi } from '../../services/projects';
import { ApiError } from '../../services/api';
import { cajasService, type CajaSession } from '../../services/cajas';
import { DrawerOpenModal } from '../../components/pos/DrawerOpenModal';
import { posService } from '../../services/pos';
import { salesService } from '../../services/sales';
import { timeclockService } from '../../services/timeclock';
import { openCashDrawer, isCashDrawerEnabled, preconnectQz } from '../../services/cashDrawer';
import { isReceiptPrinterEnabled } from '../../services/receiptPrinter';
import { toast } from '../../hooks/useToast';
import { PasswordInput } from '../../components/ui/PasswordInput';
import { QuickSettingsButton } from '../../components/ui/QuickSettingsButton';
import { getDeviceId } from '../../utils/device';
import { clientDocName } from '../../utils/clientName';


// Helper component for the live clock in the header
const LiveClock = () => {
    const [time, setTime] = useState(new Date());
    const { settings } = useGlobalSettings();

    useEffect(() => {
        const timerId = setInterval(() => setTime(new Date()), 1000);
        return () => clearInterval(timerId);
    }, []);

    const formatDate = (date: Date) => {
        return new Intl.DateTimeFormat(settings.language === 'es' ? 'es-ES' : 'en-US', {
            weekday: 'short',
            month: 'short',
            day: 'numeric',
            timeZone: settings.timezone,
        }).format(date);
    };

    const formatTime = (date: Date) => {
        return date.toLocaleTimeString(settings.language === 'es' ? 'es-ES' : 'en-US', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: true,
            timeZone: settings.timezone,
        });
    };

    return (
        <div className="text-center text-white">
            <p className="text-[10px] sm:text-xs opacity-80 leading-tight">{formatDate(time)}</p>
            <p className="text-lg sm:text-2xl font-bold leading-tight">{formatTime(time)}</p>
        </div>
    );
};

const ActionButton: React.FC<{ icon: React.ReactNode; text: string; color: string; shortcut?: string; onClick?: () => void; disabled?: boolean; }> = ({ icon, text, color, shortcut, onClick, disabled = false }) => {
    const { t } = useTranslation();
    return (
    <button
        onClick={onClick}
        disabled={disabled}
        title={shortcut ? t('posx.cashier.shortcut', { key: shortcut }) : undefined}
        className={`relative flex-1 flex flex-col sm:flex-row items-center justify-center py-1.5 sm:py-2 px-1 sm:px-3 rounded-md text-white text-[10px] sm:text-sm font-semibold transition-colors ${color} ${disabled ? 'opacity-50 cursor-not-allowed' : 'hover:brightness-90'}`}
        style={{ minHeight: '40px' }}
    >
        {React.cloneElement(icon as React.ReactElement<{ className?: string }>, { className: "w-4 h-4 sm:w-5 sm:h-5 sm:mr-2 mb-0.5 sm:mb-0" })}
        <span className="whitespace-nowrap overflow-hidden text-ellipsis max-w-full">{text}</span>
        {shortcut && <span className="absolute top-0.5 right-0.5 sm:top-1 sm:right-1 border border-white/60 rounded px-1 py-0.5 text-[8px] sm:text-[10px] font-bold leading-none">{shortcut}</span>}
    </button>
    );
};

// Icono según el tipo de método de pago configurado.
const METHOD_ICON: Record<string, React.ReactNode> = {
    cash: <BanknotesIcon />, card: <CreditCardIcon />, ath_movil: <AthMovilIcon />, agilpay: <CreditCardIcon />,
    credit: <UserKeyIcon />, check: <DocumentTextIcon />, invoice: <ClipboardDocumentListIcon />, custom: <BanknotesIcon />,
};

const PaymentButton: React.FC<{ icon: React.ReactNode; text: string; color: string; shortcut?: string; onClick?: () => void; disabled?: boolean; }> = ({ icon, text, color, shortcut, onClick, disabled = false }) => {
    const { t } = useTranslation();
    return (
     <button
        onClick={onClick}
        disabled={disabled}
        title={shortcut ? t('posx.cashier.shortcut', { key: shortcut }) : undefined}
        style={{ backgroundColor: color }}
        className={`relative flex-1 flex flex-col sm:flex-row items-center justify-center p-2 sm:p-4 rounded-md text-white font-semibold transition-colors text-xs sm:text-xl ${disabled ? 'opacity-50 cursor-not-allowed' : 'hover:brightness-90'}`}
    >
        {icon && React.cloneElement(icon as React.ReactElement<{ className?: string }>, { className: "w-4 h-4 sm:w-5 sm:h-5 sm:mr-2 mb-0.5 sm:mb-0" })}
        <span>{text}</span>
        {shortcut && <span className="absolute right-1.5 sm:right-2.5 top-1/2 -translate-y-1/2 border border-white/70 rounded-md px-1 sm:px-2 py-0.5 text-[9px] sm:text-xs font-bold leading-none">{shortcut}</span>}
    </button>
    );
};

// Modal de autorización por PIN (antes pedía contraseña). onConfirm debe devolver true si el PIN
// es válido; si devuelve un string, se muestra como mensaje de error (p. ej. "configura tu PIN").
const POSActionAuthModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (value: string) => Promise<boolean | string>;
  title: string;
  message: string;
  inputLabel?: string;   // etiqueta del campo (por defecto "PIN")
  allowText?: boolean;   // true = acepta texto (contraseña o PIN); false = solo dígitos (PIN)
}> = ({ isOpen, onClose, onConfirm, title, message, inputLabel, allowText }) => {
    const [pin, setPin] = useState('');
    const [error, setError] = useState('');
    const [isChecking, setIsChecking] = useState(false);
    const { t } = useTranslation();

    useEffect(() => {
        if (isOpen) {
            setPin('');
            setError('');
            setIsChecking(false);
        }
    }, [isOpen]);

    const handleConfirm = async () => {
        setIsChecking(true);
        setError('');
        const result = await onConfirm(pin);
        if (result !== true) {
            setError(typeof result === 'string' && result ? result : (t('posx.cashier.wrong_pin') || 'PIN incorrecto'));
            setIsChecking(false);
        }
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} title={title} size="sm">
            <form onSubmit={(e) => { e.preventDefault(); handleConfirm(); }} className="space-y-4">
                <p className="text-sm text-neutral-600 dark:text-neutral-300">{message}</p>
                <div>
                    <label className="block text-sm font-medium">{inputLabel || t('posx.cashier.pin')}</label>
                    <PasswordInput
                        inputMode={allowText ? 'text' : 'numeric'}
                        autoComplete="off"
                        value={pin}
                        onChange={(e) => setPin(allowText ? e.target.value : e.target.value.replace(/\D/g, '').slice(0, 8))}
                        className={inputFormStyle}
                        required
                        autoFocus
                    />
                </div>
                {error && <p className="text-xs text-red-500">{error}</p>}
                <div className="flex justify-end space-x-2">
                    <button type="button" onClick={onClose} className={BUTTON_SECONDARY_SM_CLASSES}>{t('common.cancel')}</button>
                    <button type="submit" className={BUTTON_SECONDARY_SM_CLASSES} disabled={isChecking}>
                        {isChecking ? t('posx.cashier.verifying') : t('common.confirm')}
                    </button>
                </div>
            </form>
        </Modal>
    );
};

type ReturnItemPayload = CartItem & { customRefundAmount?: number; returnToStock: boolean };

// Main Component
/**
 * Lógica de la caja (estado, carrito, cobro, atajos, turnos, modales…), compartida por todos
 * los modelos de caja. Cada modelo (clásica, moderna) es solo una vista encima de este hook.
 */
export function useCashierController() {
    const navigate = useNavigate();
    const { t } = useTranslation(); // Hook translation
    // QZ Tray listo desde que se abre la caja (antes conectaba en la 1.ª venta y ese recibo se perdía).
    useEffect(() => { if (isCashDrawerEnabled() || isReceiptPrinterEnabled()) preconnectQz(); }, []);
    const { settings } = useGlobalSettings();
    const {
        products, getProductsWithStockForBranch, branches, cajas, clients, addSale,
        heldCarts, holdCurrentCart, recallCart, deleteHeldCart, estimates, addLayaway, setEstimates, addEstimate, sales, setSales, employees, getBranchById, cajasLoaded
    } = useData();
    const { currentUser, login, logout, toggleUserEmergencyOrderMode } = useAuth();
    const productSearchRef = useRef<HTMLInputElement>(null);
    // Cantidad pre-escrita: se teclea ANTES de elegir el producto y este entra con esa cantidad.
    // Por defecto 1 (nunca 0/vacío).
    const [quantityInput, setQuantityInput] = useState('1');
    const quantityInputRef = useRef<HTMLInputElement>(null);
    // Cantidad "en espera" para productos que abren un modal (variaciones / precio manual).
    const pendingQtyRef = useRef(1);
    const [showScanCamera, setShowScanCamera] = useState(false);
    // Factura generada tras finalizar la venta (muestra el ReceiptModal).
    const [lastReceipt, setLastReceipt] = useState<ReceiptSale | null>(null);
    // true cuando el recibo mostrado viene de una REIMPRESIÓN (fuerza el selector Recibo/Factura).
    const [reprintMode, setReprintMode] = useState(false);
    // Cambio a devolver tras una venta en efectivo: overlay grande que permanece hasta ESC.
    const [changeOverlay, setChangeOverlay] = useState<number | null>(null);
    // Modal de apertura de gaveta "Sin venta" (exige razón + PIN).
    const [showDrawerOpen, setShowDrawerOpen] = useState(false);
    // Error al registrar la venta (stock insuficiente, turno cerrado, etc.) → modal claro.
    const [saleError, setSaleError] = useState<{ message: string; code?: string; details?: any } | null>(null);
    // Intento de venta guardado para reintentar como sobreventa (cuando falla por stock).
    const [pendingSaleRetry, setPendingSaleRetry] = useState<{ payments: { method: string; amount: number; reference?: string }[]; changeDue?: number } | null>(null);
    // Menú "Opciones" del cliente activo (pagar cuenta, ver estado de cuenta).
    // Item del carrito en edición ("Modificar Línea"). Guardamos el id para reflejar cambios en vivo.
    const [editingLineId, setEditingLineId] = useState<string | null>(null);
    // Resumen de la última venta (total, recibido, cambio) visible con el carrito vacío.
    // Venta recién cobrada: la pantalla de pago se queda mostrando cobrado/cambio hasta Enter o ESC.
    const [paymentDone, setPaymentDone] = useState(false);
    const [finalizing, setFinalizing] = useState(false);
    const finalizingRef = useRef(false);
    const [lastSaleSummary, setLastSaleSummary] = useState<{ saleNumber: string; total: number; received: number; change: number; methods: string } | null>(null);
    // "Artículo general": Enter con el buscador vacío → línea libre con cantidad y precio.
    const [showGeneralItem, setShowGeneralItem] = useState(false);
    const [addingGeneral, setAddingGeneral] = useState(false);
    const generalItemRef = useRef<Product | null>(null);
    // Estimados cargados en el carrito: al cobrar quedan "Convertido" y enlazados a la venta.
    const [cartEstimateIds, setCartEstimateIds] = useState<string[]>([]);
    const pendingEstimateIdsRef = useRef<string[]>([]);
    // Cambio de precio de una línea pendiente de autorizar con PIN de gerente.
    const [pendingPrice, setPendingPrice] = useState<{ id: string; price: number } | null>(null);
    // Producto de precio manual esperando que el cajero ingrese el precio.
    const [manualPriceProduct, setManualPriceProduct] = useState<Product | null>(null);
    // Siempre apunta al handler vigente de atajos de pago F1..F6 (sin closures obsoletos).
    const paymentShortcutRef = useRef<(e: KeyboardEvent) => void>(() => {});

    // Cajero/operador REAL del turno (identificado por PIN). null = la cuenta que hizo login.
    // Las ventas se atribuyen a este operador (cashierName + userId) para el cuadre.
    const [operator, setOperator] = useState<{ userId: string | null; name: string; lastName: string } | null>(null);
    // Nombre y userId del cajero efectivo (operador por PIN, o la cuenta que hizo login).
    const operatorName = (operator
        ? `${operator.name} ${operator.lastName || ''}`
        : (currentUser ? `${currentUser.name} ${currentUser.lastName || ''}` : '')).trim();
    const operatorUserId = operator?.userId || currentUser?.id;

    // Shift and security states
    const [isPosAuthenticated, setIsPosAuthenticated] = useState(() => {
        try { return sessionStorage.getItem('pazzi_pos_fresh_login') === '1'; } catch { return false; }
    });
    useEffect(() => { try { sessionStorage.removeItem('pazzi_pos_fresh_login'); } catch { /* noop */ } }, []);
    // currentSession refleja la CajaSession real del BE para la caja seleccionada.
    const [currentSession, setCurrentSession] = useState<CajaSession | null>(null);
    // shiftState es derivado (mantenemos forma compatible con el resto del componente).
    const shiftState = useMemo(() => {
        if (!currentSession) return null;
        return {
            active: true,
            openingAmount: currentSession.openingFloat,
            startTime: currentSession.openedAt,
            payouts: (currentSession.movements || [])
                .filter(m => m.type === 'PAYOUT')
                .map(m => ({ amount: m.amount, reason: m.reason })),
        };
    }, [currentSession]);
    
    const [cart, setCart] = useState<CartItem[]>([]);
    // Venta "para entrega": datos de la entrega que se crea junto con la venta (Control de Entregas).
    const [deliveryDraft, setDeliveryDraft] = useState<DeliveryInput | null>(null);
    const [deliveryModalOpen, setDeliveryModalOpen] = useState(false);
    const deliveryAskedRef = useRef(false);
    // Cobro de entregas (Administración): el cargo entra al ticket como una línea "Entrega".
    const deliveryFeeItemRef = useRef<Product | null>(null);
    const deliveryPricing = useMemo(() => readDeliveryPricing((settings as any)?.deliveryPricing), [(settings as any)?.deliveryPricing]); // eslint-disable-line react-hooks/exhaustive-deps
    const isDeliveryFeeLine = (it: CartItem) => String(it.id).endsWith('::delivery');
    /** Marca/actualiza/quita la venta "para entrega" y su línea de cargo en el ticket. */
    const applyDeliveryDraft = async (data: DeliveryInput | null) => {
        setDeliveryDraft(data);
        const fee = data?.fee;
        if (!fee || !(fee.amount > 0)) { setCart(prev => prev.filter(it => !isDeliveryFeeLine(it))); return; }
        try {
            if (!deliveryFeeItemRef.current) deliveryFeeItemRef.current = await productsService.deliveryFeeItem();
            const p = deliveryFeeItemRef.current!;
            const rate = deliveryPricing.taxable && !(settings as any)?.taxExempt ? (Number((settings as any)?.defaultTaxRate) || 0.115) : 0;
            const line = { ...p, id: `${p.id}::delivery`, productId: p.id, name: p.name || 'Cargo de entrega', note: fee.label?.includes('·') ? `Zona: ${fee.label.split('·').slice(1).join('·').trim()}` : undefined, unitPrice: fee.amount, quantity: 1, ivaRate: rate, isManual: true, isDeliveryFee: true } as any as CartItem;
            setCart(prev => [...prev.filter(it => !isDeliveryFeeLine(it)), line]);
        } catch (err: any) {
            toast.error(err?.message || 'No se pudo agregar el cargo de entrega al ticket.');
        }
    };
    // Al agregar un producto marcado "Cargo de entrega", se piden los datos de la entrega (una vez por venta).
    useEffect(() => {
        if (deliveryDraft) return;
        // Línea de cargo automática sin entrega marcada (p. ej. ticket restaurado al recargar): se quita.
        if (cart.some(isDeliveryFeeLine)) { setCart(prev => prev.filter(it => !isDeliveryFeeLine(it))); return; }
        if (deliveryAskedRef.current) return;
        if (cart.some(it => (it as any).isDeliveryFee)) { deliveryAskedRef.current = true; setDeliveryModalOpen(true); }
    }, [cart, deliveryDraft]);
    const [selectedClient, setSelectedClient] = useState<Client | null>(null);
    // Cliente de mostrador por defecto: por bandera isDefault, por id conocido, o por nombre
    // "Público General" (el que crea el backend). Robusto ante datos que no traigan isDefault.
    const findDefaultClient = useCallback((list: Client[]): Client | undefined =>
        list.find(c => c.isDefault)
        || list.find(c => c.id === DEFAULT_CLIENT_ID)
        || list.find(c => `${c.name || ''} ${c.lastName || ''}`.trim().toLowerCase() === 'público general'),
    []);
    const [selectedBranchId, setSelectedBranchId] = useState<string>('');
    const [selectedCajaId, setSelectedCajaId] = useState<string>('');
    // Métodos de pago disponibles en ESTA caja: activos globalmente y no deshabilitados por su
    // sucursal ni por su caja (los overrides viven en settings.paymentMethodScopes).
    const enabledMethods = useMemo(() => {
        const scopes = settings.paymentMethodScopes || { branchDisabled: {}, cajaDisabled: {} };
        const bDisabled = scopes.branchDisabled?.[selectedBranchId] || [];
        const cDisabled = scopes.cajaDisabled?.[selectedCajaId] || [];
        // "Cuadre" (cierre de caja) NO es un método de pago: se hace desde la barra superior
        // y con F7. Lo excluimos de la barra de pagos de abajo aunque venga en la config guardada.
        const isCashUp = (m: any) =>
            m.id === 'cuadre' || m.type === 'cash_up' || m.type === 'daily_close' ||
            (m.name || '').trim().toLowerCase() === 'cuadre';
        // Caja 7: "Factura" no es un método de cobro útil en el cajero (cerraba la venta igual que
        // efectivo). Se excluye de la barra inferior por pedido del usuario, liberando el slot F6.
        const isInvoice = (m: any) =>
            m.id === 'invoice' || m.type === 'invoice' ||
            (m.name || '').trim().toLowerCase() === 'factura';
        return (settings.paymentMethods || []).filter(m =>
            m.enabled && !isCashUp(m) && !isInvoice(m) && !bDisabled.includes(m.id) && !cDisabled.includes(m.id)
        );
    }, [settings.paymentMethods, settings.paymentMethodScopes, selectedBranchId, selectedCajaId]);
    // True once useEffect([branches, cajas]) has run with loaded data.
    // Lets us distinguish "still fetching" from "loaded but no active caja found".
    const [cajaInitialized, setCajaInitialized] = useState(false);
    // Modal para crear una caja sin salir del flujo del POS (cuando no hay ninguna).
    const [showCreateCaja, setShowCreateCaja] = useState(false);
    const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
    const [posError, setPosError] = useState<string | null>(null);
    const [generalDiscount, setGeneralDiscount] = useState<{ type: 'percentage' | 'fixed'; value: number; reason?: string | null; authorizedBy?: string | null } | null>(null);

    
    // Modal states
    type ActiveModal = 'auth' | 'openShift' | 'deleteItemAuth' | 'endShift' | 'payout' | 'clientSearch' | 'createClient' | 'createProject' | 'heldCarts' | 'clientEstimates' | 'layaway' | 'userSwitch' | 'payment' | 'discountAuth' | 'return' | 'dailyClose' | 'cajaHistory' | 'punch' | 'reprint' | 'clientCredit' | 'clientAccount' | 'priceAuth' | 'emergencyAuth' | null;
    const [activeModal, setActiveModal] = useState<ActiveModal>(null);
    
    // Producto con variaciones pendiente de elegir (abre el selector de variación).
    const [variationProduct, setVariationProduct] = useState<Product | null>(null);
    const [initialPaymentMethod, setInitialPaymentMethod] = useState<PaymentMethod>('Efectivo');
    const [pendingCartItems, setPendingCartItems] = useState<CartItem[] | null>(null);
    const [showCartReplaceConfirm, setShowCartReplaceConfirm] = useState(false);
    const [pendingEstimateData, setPendingEstimateData] = useState<{ items: CartItem[], clientId?: string } | null>(null);
    const [showEstimateReplaceConfirm, setShowEstimateReplaceConfirm] = useState(false);
    const [discountTarget, setDiscountTarget] = useState<'general' | string | null>(null); // 'general' or product ID

    // Lista de cajeros para "Cambiar de Usuario": empleados con cuenta de acceso y permiso de POS,
    // excluyendo al usuario actual. Se mapean a la forma `User` que espera UserSwitchModal.
    const posUsers = useMemo<User[]>(() => {
        return employees
            .filter(e => e.email && e.email !== currentUser?.email)
            .filter(e => {
                const p = e.permissions;
                if (!p) return true; // sin info de permisos → no ocultar al empleado
                return !!(p['pos.access'] || p['pos.sell']);
            })
            .map(e => ({
                id: e.id,
                name: e.name,
                lastName: e.lastName,
                email: e.email,
                role: e.role as UserRole,
                profilePictureUrl: e.profilePictureUrl,
                permissions: e.permissions,
                pin: e.pin, // habilita el cambio de cajero por PIN
            } as unknown as User));
    }, [employees, currentUser?.email]);

    // Proyectos del cliente para el selector de la caja. Se cargan A DEMANDA (no desde el DataContext
    // global, que ya no trae proyectos en el POS) cuando se selecciona un cliente. Incluye los
    // proyectos de cobro (billingOnly) del cliente.
    const [clientProjects, setClientProjects] = useState<Project[]>([]);
    useEffect(() => {
        let cancelled = false;
        if (!selectedClient) { setClientProjects([]); return; }
        projectsService.getAll({ clientId: selectedClient.id })
            .then(list => { if (!cancelled) setClientProjects(Array.isArray(list) ? list.map(normalizeProjectFromApi) : []); })
            .catch(() => { if (!cancelled) setClientProjects([]); });
        return () => { cancelled = true; };
    }, [selectedClient]);

    const currentDiscountForModal = useMemo(() => {
        if (discountTarget === 'general') return generalDiscount;
        if (discountTarget) return cart.find(i => i.id === discountTarget)?.discount || null;
        return null;
    }, [discountTarget, generalDiscount, cart]);

    // Check auth on mount
    useEffect(() => {
      if (!isPosAuthenticated) {
        setActiveModal('auth');
      }
    }, [isPosAuthenticated]);

    // Cargar la sesión real de caja desde el BE cada vez que cambia la caja seleccionada.
    // Si no hay sesión abierta, abrimos el OpenCajaModal (excepto si el usuario no tiene permiso).
    const refreshCurrentSession = useCallback(async () => {
        if (!selectedCajaId) {
            setCurrentSession(null);
            return;
        }
        try {
            const { session } = await cajasService.getCurrentSession(selectedCajaId);
            setCurrentSession(session);
        } catch {
            setCurrentSession(null);
        }
    }, [selectedCajaId]);

    useEffect(() => {
        if (!isPosAuthenticated || !selectedCajaId) return;
        let cancelled = false;
        (async () => {
            try {
                const { session } = await cajasService.getCurrentSession(selectedCajaId);
                if (cancelled) return;
                setCurrentSession(session);
                if (!session) {
                    // No hay turno abierto → invitar a abrirlo si tiene permiso
                    setActiveModal('openShift');
                }
            } catch {
                if (!cancelled) setCurrentSession(null);
            }
        })();
        return () => { cancelled = true; };
    }, [isPosAuthenticated, selectedCajaId]);


    const handleInitialAuth = async (pin: string): Promise<boolean | string> => {
        if (!currentUser) return false;
        // Desbloqueo de la caja: acepta PIN O contraseña (lo que el usuario prefiera).
        const value = (pin || '').trim();
        if (!value) return false;
        // 1) Intentar como PIN.
        try {
            const { valid } = await authService.verifyPin(value);
            if (valid) { setIsPosAuthenticated(true); setActiveModal(null); return true; }
        } catch { /* sin PIN o PIN inválido → probamos contraseña */ }
        // 2) Intentar como contraseña.
        try {
            const { valid } = await authService.verifyPassword(value);
            if (valid) { setIsPosAuthenticated(true); setActiveModal(null); return true; }
        } catch { /* contraseña inválida */ }
        return false;
    };
    
    // El "abrir turno" real lo hace el OpenCajaModal contra el BE; esta función queda como
    // callback de éxito que refresca la sesión actual.
    const handleShiftOpened = (session: CajaSession) => {
        setCurrentSession(session);
        setActiveModal(null);
        toast.success(t('posx.cashier.shift_opened', { amount: formatNumber(session.openingFloat) }));
    };

    const handleSwitchUser = async (employee: User, pass: string): Promise<boolean> => {
        const result = await login(employee.email, pass);
        const success = !('error' in result);
        if (success) {
            // Reset POS auth y sesión para el nuevo usuario
            setIsPosAuthenticated(false);
            setCurrentSession(null);
        }
        return success;
    };

    // Cambio de CAJERO por PIN: identifica al operador (sin ponchar ni re-login) y le atribuye
    // las ventas del turno. No cambia la sesión de la caja ni la cuenta del equipo.
    const handleSwitchUserWithPin = async (employeeId: string, pin: string): Promise<boolean> => {
        try {
            const emp = posUsers.find(u => u.id === employeeId);
            const identifier = emp ? `${emp.name} ${emp.lastName || ''}`.trim() : undefined;
            const r = await timeclockService.identify(pin, identifier);
            if (!r.ok) return false;
            setOperator({ userId: r.userId, name: r.name, lastName: r.lastName });
            toast.success(t('posx.cashier.operator_set', { name: `${r.name} ${r.lastName || ''}`.trim() }));
            return true;
        } catch {
            return false;
        }
    };
    // Volver a operar como la cuenta que hizo login (quita el operador por PIN).
    const clearOperator = () => setOperator(null);

    useEffect(() => {
        // Skip while DataContext hasn't loaded yet (both arrays still empty on mount).
        // Si ya cargó y la tienda no tiene cajas (cuenta recién creada), se marca como
        // inicializado para mostrar "Crear caja" en vez de quedarse cargando para siempre.
        if (!branches.length && !cajas.length) {
            if (cajasLoaded) setCajaInitialized(true);
            return;
        }

        // Respeta la selección manual del usuario: si ya eligió caja, no la sobreescribimos.
        if (selectedCajaId && cajas.some(c => c.id === selectedCajaId)) { setCajaInitialized(true); return; }

        // 0) Preferir la última caja que este usuario eligió (si sigue activa).
        const storedId = currentUser ? localStorage.getItem(`pos_caja_${currentUser.id}`) : null;
        let caja = storedId ? cajas.find(c => c.id === storedId && c.isActive) : undefined;
        let branchId = caja?.branchId;

        // 1) Camino normal: primera sucursal activa + una caja activa suya.
        if (!caja) {
            const firstActiveBranch = branches.find(b => b.isActive);
            branchId = firstActiveBranch?.id;
            caja = branchId ? cajas.find(c => c.branchId === branchId && c.isActive) : undefined;
        }

        // 2) Fallback robusto: si la lista de sucursales NO incluye la sucursal de la caja
        //    (p.ej. la sucursal quedó con otro dueño/null por el aislamiento multi-tenant),
        //    tomamos la primera caja activa disponible y derivamos su branchId de la propia caja.
        if (!caja) {
            caja = cajas.find(c => c.isActive) || cajas[0];
            if (caja) branchId = caja.branchId;
        }

        if (branchId) setSelectedBranchId(branchId);
        if (caja) setSelectedCajaId(caja.id);

        // Mark as initialized: data was loaded; if selectedCajaId is still '' after this,
        // it means there is genuinely no active caja configured for this store.
        setCajaInitialized(true);
    }, [branches, cajas, selectedCajaId, currentUser, cajasLoaded]);

    // Selectores de sucursal/caja (solo se muestran cuando hay más de una opción).
    const selectableBranches = useMemo(
        () => branches.filter(b => b.isActive && cajas.some(c => c.branchId === b.id && c.isActive)),
        [branches, cajas]
    );
    const cajasInSelectedBranch = useMemo(
        () => cajas.filter(c => c.branchId === selectedBranchId && c.isActive),
        [cajas, selectedBranchId]
    );
    const chooseCaja = (id: string) => {
        if (!id || id === selectedCajaId) return;
        setSelectedCajaId(id);
        if (currentUser) localStorage.setItem(`pos_caja_${currentUser.id}`, id);
    };
    const chooseBranch = (id: string) => {
        if (!id) return;
        setSelectedBranchId(id);
        const first = cajas.find(c => c.branchId === id && c.isActive);
        if (first) chooseCaja(first.id);
    };

    // Atajos F1..Fn: abren el modal de pago con ese método habilitado (solo si NO hay otro modal
    // abierto, para no chocar con los F1..Fn internos del modal de pago).
    // F7 se reserva para el Cuadre Diario (no aparece durante una transacción/cobro).
    paymentShortcutRef.current = (e: KeyboardEvent) => {
        if (activeModal !== null || !isShiftActive) return;
        // "U": cambiar cliente (abre el buscador). Solo si NO estás escribiendo en un campo.
        if (e.key === 'u' || e.key === 'U') {
            const el = document.activeElement as HTMLElement | null;
            const typing = !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
            if (typing) return;
            e.preventDefault();
            setActiveModal('clientSearch');
            return;
        }
        if (e.key === 'F7') { e.preventDefault(); setActiveModal('dailyClose'); return; }
        if (e.key === 'F9') { e.preventDefault(); setActiveModal('punch'); return; } // Ponche de empleado
        const fk = /^F([1-9])$/.exec(e.key);
        if (!fk) return;
        const idx = Number(fk[1]) - 1;
        if (idx === 6 || idx === 8) return; // F7 (cuadre) y F9 (ponche) reservados
        const method = enabledMethods[idx];
        if (!method) return;
        e.preventDefault();
        handleOpenPaymentModal(method.name);
    };
    useEffect(() => {
        const handler = (e: KeyboardEvent) => paymentShortcutRef.current(e);
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, []);

    // Cuadre (botón o F7): abre la gaveta en cuanto se elige, para que el cajero cuente el dinero.
    useEffect(() => {
        if (activeModal !== 'dailyClose' || !isCashDrawerEnabled()) return;
        openCashDrawer().catch(err => toast.error(t('posx.cashier.drawer_error', { msg: err?.message || t('posx.cashier.drawer_open_failed') })));
    }, [activeModal]); // eslint-disable-line react-hooks/exhaustive-deps

    // El overlay del cambio se auto-cierra a los 5s; ESC o clic lo cierran de inmediato.
    useEffect(() => {
        if (changeOverlay === null) return;
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); setChangeOverlay(null); } };
        window.addEventListener('keydown', onKey, true);
        const timer = window.setTimeout(() => setChangeOverlay(null), 5000);
        return () => { window.removeEventListener('keydown', onKey, true); window.clearTimeout(timer); };
    }, [changeOverlay]);

    // Auto-foco en la búsqueda de productos: cada vez que se vuelve a la vista principal
    // (se cierra cualquier overlay: modal, recibo, cámara, variación, crear-caja), el cursor
    // queda listo para escanear/teclear sin tener que hacer clic.
    useEffect(() => {
        const overlayOpen = activeModal !== null || !!lastReceipt || !!variationProduct || showScanCamera || showCreateCaja;
        if (overlayOpen) return;
        const t = setTimeout(() => productSearchRef.current?.focus(), 60);
        return () => clearTimeout(t);
    }, [activeModal, lastReceipt, variationProduct, showScanCamera, showCreateCaja]);

    // Set default client if none selected
    useEffect(() => {
        if (!selectedClient && clients.length > 0) {
            const defaultClient = findDefaultClient(clients);
            if (defaultClient) {
                setSelectedClient(defaultClient);
            }
        }
    }, [selectedClient, clients]);

    // Load cart from localStorage on mount/caja change
    useEffect(() => {
        if (currentUser && selectedCajaId) {
            const savedCart = localStorage.getItem(`posCart_${currentUser.id}_${selectedCajaId}`);
            if (savedCart) {
                try {
                    const { cart: sCart, clientId: sClientId, projectId: sProjectId, discount: sDiscount } = JSON.parse(savedCart);
                    if (sCart) setCart(sCart);
                    if (sClientId) {
                        const client = clients.find(c => c.id === sClientId);
                        if (client) setSelectedClient(client);
                    }
                    if (sProjectId) setSelectedProjectId(sProjectId);
                    if (sDiscount) setGeneralDiscount(sDiscount);
                } catch (e) {
                    console.error("Error loading saved cart", e);
                }
            }
        }
    }, [currentUser, selectedCajaId, clients]);

    // Persist cart to localStorage on changes
    useEffect(() => {
        if (currentUser && selectedCajaId) {
            const cartData = {
                cart,
                clientId: selectedClient?.id,
                projectId: selectedProjectId,
                discount: generalDiscount
            };
            localStorage.setItem(`posCart_${currentUser.id}_${selectedCajaId}`, JSON.stringify(cartData));
        }
    }, [cart, selectedClient, selectedProjectId, generalDiscount, currentUser, selectedCajaId]);

    const { subtotal, globalDiscountAmount, tax, taxState, taxMunicipal, taxReduced, total } = useMemo(() => {
        let sub = 0;
        const selectedCaja = cajas.find(c => c.id === selectedCajaId);
        const applyIVU = selectedCaja?.applyIVU ?? true;

        // Calculate Subtotal based on Item Price (Item Price - Item Discount)
        cart.forEach(item => {
            let itemPrice = item.unitPrice;
            if (item.discount) {
                if (item.discount.type === 'percentage') {
                    itemPrice = itemPrice * (1 - item.discount.value / 100);
                } else { // fixed
                    itemPrice = Math.max(0, itemPrice - item.discount.value);
                }
            }
            sub += itemPrice * item.quantity;
        });

        // Calculate Global Discount Amount
        let discountAmt = 0;
        if (generalDiscount) {
            if (generalDiscount.type === 'percentage') {
                discountAmt = sub * (generalDiscount.value / 100);
            } else {
                discountAmt = Math.min(sub, generalDiscount.value);
            }
        }

        const netSubtotal = Math.max(0, sub - discountAmt);

        let tx = 0, txState = 0, txMunicipal = 0, txReduced = 0;
        // Desglose IVU (PR): Estatal + Municipal para productos normales; Reducido (bucket aparte)
        // para productos cuyo departamento o categoría está marcado como tasa reducida.
        const breakdown = !!settings.taxBreakdownEnabled;
        // Exención de IVU por cliente (ej. dueños de finca): pone estatal/municipal en 0.
        // Municipal también se exenta si hay una fecha de exención vigente.
        const cli: any = selectedClient;
        const exemptState = !!cli?.taxExemptState;
        const exemptMunicipal = !!cli?.taxExemptMunicipal
            || (cli?.municipalTaxExemptionUntil && new Date(cli.municipalTaxExemptionUntil).getTime() > Date.now());
        const stateRate = exemptState ? 0 : (Number(settings.taxStateRate) || 0);
        const municipalRate = exemptMunicipal ? 0 : (Number(settings.taxMunicipalRate) || 0);
        const reducedRate = exemptState ? 0 : (Number(settings.taxReducedRate) || 0);
        const clientFullyExempt = exemptState && exemptMunicipal;
         if (applyIVU) {
            cart.forEach(item => {
                // Tax is calculated on the discounted price
                let itemPrice = item.unitPrice;
                 if (item.discount) {
                    if (item.discount.type === 'percentage') {
                        itemPrice = itemPrice * (1 - item.discount.value / 100);
                    } else { // fixed
                        itemPrice = Math.max(0, itemPrice - item.discount.value);
                    }
                }

                let lineTotal = itemPrice * item.quantity;

                // Distribute global discount proportionally to calculate tax correctly per item
                let taxableAmount = lineTotal;
                if (sub > 0 && discountAmt > 0) {
                    const proportion = lineTotal / sub;
                    taxableAmount = lineTotal - (discountAmt * proportion);
                }

                if ((settings as any).taxExempt) return; // negocio exento de impuestos: nada suma IVU
                if (currentUser?.isEmergencyOrderActive && item.isEmergencyTaxExempt) return;

                // Tasa propia del producto como FRACCIÓN. Fuente: ivaRate (0.115). `ivuRate` (percent)
                // se mantiene como respaldo legacy. Si el producto es exento (tasa 0), NO cobra IVU en
                // ningún modo (antes se ignoraba: item.ivuRate no existía y caía al default de la tienda).
                let prodRateFrac = (item as any).ivaRate != null ? Number((item as any).ivaRate)
                    : (item.ivuRate != null ? Number(item.ivuRate) / 100 : null);
                // Salvaguarda: si algún producto legacy guardó la tasa como porcentaje (>1), la normalizamos.
                if (prodRateFrac != null && prodRateFrac > 1) prodRateFrac = prodRateFrac / 100;
                if (prodRateFrac === 0) return; // producto exento (No cobra IVU)

                if (breakdown) {
                    // Producto con clase de impuesto: Estatal/Municipal/Reducido según su clase.
                    const parts = classTaxParts(settings, item, exemptState, !!exemptMunicipal);
                    if (parts) {
                        txState += taxableAmount * parts.state;
                        txMunicipal += taxableAmount * parts.municipal;
                        txReduced += taxableAmount * parts.reduced;
                    } else if ((item as any).reducedTax) {
                        txReduced += taxableAmount * reducedRate;
                    } else {
                        txState += taxableAmount * stateRate;
                        txMunicipal += taxableAmount * municipalRate;
                    }
                } else {
                    // Modo clásico: cliente exento total → sin IVU; si no, la tasa del producto o el default.
                    if (clientFullyExempt) return;
                    const rateFrac = (prodRateFrac != null && Number.isFinite(prodRateFrac)) ? prodRateFrac : (Number(settings.defaultTaxRate) || 0);
                    tx += taxableAmount * rateFrac;
                }
            });
            if (breakdown) tx = txState + txMunicipal + txReduced;
        }

        // Todo en centavos: el IVU por línea suma fracciones de centavo y, sin redondear, la venta quedaba
        // con un residuo (p. ej. 12.25385) que aparecía como saldo pendiente al pagarla completa.
        const c = (n: number) => Math.round(n * 100) / 100;
        const [rState, rMunicipal, rReduced] = [c(txState), c(txMunicipal), c(txReduced)];
        const rTax = breakdown ? c(rState + rMunicipal + rReduced) : c(tx);
        return { subtotal: c(sub), globalDiscountAmount: c(discountAmt), tax: rTax, taxState: rState, taxMunicipal: rMunicipal, taxReduced: rReduced, total: c(c(netSubtotal) + rTax) };
    }, [cart, selectedClient, selectedCajaId, cajas, currentUser?.isEmergencyOrderActive, generalDiscount, (settings as any).taxExempt, settings.defaultTaxRate, settings.taxBreakdownEnabled, settings.taxStateRate, settings.taxMunicipalRate, settings.taxReducedRate, (settings as any).taxClasses]);

    // Agrega al carrito una línea ya resuelta (producto simple o una variación específica).
    // ── Recursos del proyecto → carrito ──
    // Al asociar la venta a un proyecto se cargan los productos del catálogo asignados en su pestaña
    // "Recursos" (automático si el carrito está vacío; si no, con el botón). Los recursos
    // personalizados no son productos del catálogo y no se pueden cobrar en el POS: se avisa.
    const autoLoadedProjectRef = useRef<string | null>(null);
    const [loadingProjectResources, setLoadingProjectResources] = useState(false);
    const selectedProject = selectedProjectId ? clientProjects.find(p => p.id === selectedProjectId) : undefined;
    const projectResourceCount = (selectedProject?.assignedProducts || []).filter(r => r.productId && r.quantity > 0).length;
    const loadProjectResources = async (projectId: string) => {
        const proj = clientProjects.find(p => p.id === projectId);
        if (!proj) return;
        const resources = (proj.assignedProducts || []).filter(r => r.productId && r.quantity > 0);
        const custom = (proj.customProducts || []).filter(c => c && c.name);
        if (!resources.length && !custom.length) return;
        setLoadingProjectResources(true);
        let added = 0; let failed = 0;
        try {
            for (const r of resources) {
                try {
                    const p = (products.find(x => x.id === r.productId) as Product | undefined) || await productsService.getByIdNormalized(r.productId);
                    if (!p || (p as any).isActive === false) { failed++; continue; }
                    addResolvedToCart({ ...p, unitPrice: getEffectiveUnitPrice(p), quantity: Math.max(1, Math.floor(r.quantity)) } as CartItem);
                    added++;
                } catch { failed++; }
            }
        } finally { setLoadingProjectResources(false); }
        if (added) toast.success(t('posx.cashier.project_resources_loaded', { count: added }));
        if (failed) toast.warning(t('posx.cashier.project_resources_failed', { count: failed }));
        if (custom.length) toast.warning(t('posx.cashier.project_custom_not_billable', { names: custom.map(c => c.name).join(', ') }));
    };
    const handleSelectProject = (projectId: string | null) => {
        setSelectedProjectId(projectId);
        if (!projectId || autoLoadedProjectRef.current === projectId) return;
        // Automático solo con el carrito vacío, para no duplicar ni mezclar con lo que ya se marcó.
        if (cart.length === 0) { autoLoadedProjectRef.current = projectId; loadProjectResources(projectId); }
    };

    // Agrega el "Artículo general" (producto de servicio de la tienda; se crea la primera vez). Cada
    // uno es una línea propia (id único) porque cada artículo general tiene su propio precio.
    const handleAddGeneralItem = async (quantity: number, unitPrice: number, note: string) => {
        setAddingGeneral(true);
        try {
            if (!generalItemRef.current) generalItemRef.current = await productsService.generalItem();
            const g = generalItemRef.current;
            addResolvedToCart({
                ...g, id: `${g.id}::gen-${Date.now()}`, productId: g.id, unitPrice, quantity,
                isManual: true, ...(note ? { note } : {}),
            } as CartItem);
            setShowGeneralItem(false);
        } catch (err: any) {
            toast.error(err?.message || 'No se pudo agregar el artículo general.');
        } finally {
            setAddingGeneral(false);
        }
    };

    const addResolvedToCart = (item: CartItem) => {
        const qty = Math.max(1, item.quantity || 1);
        setCart(prev => {
            const existing = prev.find(ci => ci.id === item.id);
            if (existing) {
                return prev.map(ci => ci.id === item.id ? { ...ci, quantity: ci.quantity + qty } : ci);
            }
            return [...prev, { ...item, quantity: qty }];
        });
        setQuantityInput('1'); // la próxima línea vuelve a cantidad 1 por defecto
        pendingQtyRef.current = 1;
        if (productSearchRef.current) productSearchRef.current.focus();
    };

    // ── Paquetes (bundles) ──
    // Un paquete se agrega como sus productos por separado (cada uno con su precio dentro del paquete y
    // descontando su propio inventario). Las líneas de una misma unidad comparten bundleKey; se guarda la
    // composición original para poder "volver a poner" lo que el cajero quitó.
    const bundleDefsRef = useRef<Map<string, CartItem[]>>(new Map());
    const addBundleToCart = async (bundle: Product, q: number) => {
        const comps = (bundle.bundleItems || []).filter(c => c && c.productId && c.quantity > 0);
        if (!comps.length) { toast.error('Este paquete no tiene productos.'); return; }
        const key = newBundleKey();
        try {
            const prods = await Promise.all(comps.map(c =>
                (products.find(x => x.id === c.productId) as Product | undefined) || productsService.getByIdNormalized(c.productId).catch(() => null)));
            const lines: CartItem[] = [];
            comps.forEach((c, i) => {
                const p: any = prods[i];
                if (!p) return;
                const v = c.variationId ? (p.variations || []).find((x: any) => x.id === c.variationId) : null;
                lines.push({
                    ...p,
                    id: `${p.id}${v ? `::${v.id}` : ''}::${key}`,
                    productId: p.id,
                    name: v ? `${p.name} — ${v.name}` : p.name,
                    ...(v ? { variationId: v.id, variationName: v.name, skus: v.sku ? [v.sku] : p.skus } : {}),
                    unitPrice: Number(c.unitPrice) || 0,
                    quantity: c.quantity * q,
                    bundleId: bundle.id,
                    bundleName: bundle.name,
                    bundleKey: key,
                } as CartItem);
            });
            if (!lines.length) { toast.error('No se pudieron cargar los productos del paquete.'); return; }
            if (lines.length < comps.length) toast.warning('Algunos productos del paquete ya no existen y no se agregaron.');
            bundleDefsRef.current.set(key, lines);
            setCart(prev => [...prev, ...lines]);
        } catch {
            toast.error('No se pudo cargar el paquete.');
        } finally {
            setQuantityInput('1');
            pendingQtyRef.current = 1;
            if (productSearchRef.current) productSearchRef.current.focus();
        }
    };
    // Productos del paquete que el cajero quitó (se pueden volver a poner).
    const bundleMissingCount = (key: string) => {
        const defs = bundleDefsRef.current.get(key);
        return defs ? defs.filter(d => !cart.some(ci => ci.id === d.id)).length : 0;
    };
    const restoreBundle = (key: string) => {
        const defs = bundleDefsRef.current.get(key);
        if (!defs) return;
        setCart(prev => {
            const missing = defs.filter(d => !prev.some(ci => ci.id === d.id));
            if (!missing.length) return prev;
            let last = -1;
            prev.forEach((ci, i) => { if (ci.bundleKey === key) last = i; });
            if (last < 0) return [...prev, ...missing];
            return [...prev.slice(0, last + 1), ...missing, ...prev.slice(last + 1)];
        });
    };
    // Quitar el paquete completo pasa por el mismo control (PIN) que quitar una línea.
    const requestRemoveBundle = (key: string) => {
        const first = cart.find(ci => ci.bundleKey === key);
        if (!first) return;
        handleRequestItemDelete({ ...first, id: `bundle:${key}`, name: `Paquete ${first.bundleName || ''}`.trim() } as CartItem);
    };

    const addProductToCart = (product: Product, qty: number = 1) => {
        setPosError(null);
        const q = Math.max(1, Math.floor(qty) || 1);
        if (product.isBundle) { addBundleToCart(product, q); return; }
        pendingQtyRef.current = q; // se usa cuando el producto abre un modal (variación / precio manual)
        // Si el producto tiene variaciones, primero se elige cuál (cada una con su precio/SKU).
        if (product.hasVariations && Array.isArray(product.variations) && product.variations.length > 0) {
            setVariationProduct(product);
            return;
        }
        // Precio manual (servicios / "Solo Precio"): pedir el precio antes de agregar.
        // Solo productos con "Pedir precio manual al vender" marcado; el resto se agrega con su precio.
        if (MANUAL_PRICE_ENABLED && (product as any).manualPrice) {
            setManualPriceProduct(product);
            return;
        }
        // Si el producto está en oferta vigente, se cobra el precio especial.
        const eff = getEffectiveUnitPrice(product);
        addResolvedToCart({ ...product, unitPrice: eff, quantity: q });
    };

    // El cajero confirmó el precio manual → agrega la línea (producto o variante ya resuelta)
    // con ese precio y comentario.
    const handleAddManualPrice = (unitPrice: number, note: string) => {
        const p = manualPriceProduct;
        if (!p) return;
        addResolvedToCart({ ...p, unitPrice, quantity: pendingQtyRef.current, isManual: true, ...(note ? { note } : {}) } as CartItem);
        setManualPriceProduct(null);
    };

    // El usuario eligió una variación: se agrega como línea propia (id compuesto), conservando
    // el productId base para el descuento de inventario y el registro de la venta.
    const handleSelectVariation = (variation: ProductVariation) => {
        const p = variationProduct;
        if (!p) return;
        const resolved = {
            ...p,
            id: `${p.id}::${variation.id}`,
            productId: p.id,
            name: `${p.name} — ${variation.name}`,
            unitPrice: variation.unitPrice,
            skus: variation.sku ? [variation.sku] : p.skus,
            variationId: variation.id,
            variationName: variation.name,
            quantity: pendingQtyRef.current,
        } as CartItem;
        setVariationProduct(null);
        // Precio manual por variante (si la variante no lo define, hereda el del producto).
        const wantsManual = variation.manualPrice != null ? variation.manualPrice : (p as any).manualPrice;
        if (MANUAL_PRICE_ENABLED && wantsManual) { setManualPriceProduct(resolved as any); return; }
        addResolvedToCart(resolved);
    };

    // El usuario eligió el PRODUCTO BASE (sin variación): se agrega con su precio base.
    const handleSelectBase = () => {
        const p = variationProduct;
        if (!p) return;
        addResolvedToCart({ ...p, quantity: pendingQtyRef.current });
        setVariationProduct(null);
    };

    // Búsqueda de productos contra el servidor: siempre datos frescos (incluye productos
    // recién creados) y busca por nombre, código de barras, SKU, categoría, etc.
    const searchProductsRemote = useCallback(async (term: string): Promise<Product[]> => {
        try {
            // slim=true → respuesta liviana. 10 resultados ordenados por relevancia (la lista muestra
            // unos 5 a la vez): con miles de productos, traer 100 hacía lenta cada búsqueda.
            const data = await productsService.getAll({ search: term, limit: 10, slim: true });
            if (!Array.isArray(data)) return [];
            return data.map((p: any) => {
                const stockByBranch = Array.isArray(p.stockByBranch)
                    ? p.stockByBranch.map((sb: any) => ({ branchId: sb.branchId, quantity: sb.quantity }))
                    : [];
                const stockEntry = stockByBranch.find((sb: any) => sb.branchId === selectedBranchId);
                const totalStock = stockByBranch.reduce((sum: number, sb: any) => sum + sb.quantity, 0);
                return {
                    ...p,
                    category: typeof p.category === 'object' && p.category ? p.category.name : p.category,
                    skus: Array.isArray(p.skus) ? p.skus.map((s: any) => typeof s === 'string' ? s : s.sku) : [],
                    stockByBranch,
                    stockAtBranch: stockEntry ? stockEntry.quantity : 0,
                    totalStockAcrossAllBranches: totalStock,
                } as Product;
            });
        } catch (e) {
            console.error('Error al buscar productos en la caja:', e);
            return [];
        }
    }, [selectedBranchId]);

    // Código detectado por la cámara: busca el producto exacto y lo agrega al carrito.
    const handleCameraScan = useCallback(async (rawCode: string) => {
        setShowScanCamera(false);
        const code = rawCode.trim();
        if (!code) return;
        const results = await searchProductsRemote(code);
        const exact = results.find(p =>
            p.barcode13Digits === code ||
            p.barcode2 === code ||
            p.supplierProductCode === code ||
            p.chainCode === code ||
            (p.skus && p.skus.includes(code))
        );
        const product = exact || (results.length === 1 ? results[0] : null);
        if (product) {
            addProductToCart(product);
            toast.success(t('posx.cashier.product_added', { name: product.name }));
        } else if (results.length > 1) {
            toast.error(t('posx.cashier.code_multiple_matches', { code }));
        } else {
            toast.error(t('posx.cashier.code_not_found', { code }));
        }
    }, [searchProductsRemote]);

    // Cambiar la cantidad NUNCA elimina la línea: se limita a mínimo 1. Quitar un producto del
    // carrito se hace con el botón de basura (con o sin PIN según el negocio). Así, poner 0 no borra el artículo.
    const updateQuantity = (productId: string, quantity: number) => {
        setPosError(null);
        const q = Math.max(1, Math.floor(Number(quantity)) || 1);
        setCart(prev => prev.map(item => item.id === productId ? { ...item, quantity: q } : item));
    };

    // Elimina la línea del carrito.
    const removeCartItem = (productId: string) => {
        setPosError(null);
        if (productId.startsWith('bundle:')) {
            const key = productId.slice('bundle:'.length);
            setCart(prev => prev.filter(item => item.bundleKey !== key));
            return;
        }
        setCart(prev => prev.filter(item => item.id !== productId));
    };

    // Comentario por línea ("Modificar Línea").
    const updateItemNote = (id: string, note: string) => {
        setCart(prev => prev.map(item => item.id === id ? { ...item, note: note || undefined } : item));
    };
    
    // Quitar un producto de la venta. Si el negocio lo exige (Administración › Caja Registradora),
    // se pide el PIN del gerente; si no, se quita directo.
    const [itemToDelete, setItemToDelete] = useState<CartItem | null>(null);
    const handleRequestItemDelete = (item: CartItem) => {
        if (settings.posItemDeleteRequiresPin === false) { removeCartItem(item.id); return; }
        setItemToDelete(item);
        setActiveModal('deleteItemAuth');
    };
    // Modo Emergencia (exención de IVU): encenderlo o apagarlo pide el PIN del gerente en las dos cajas.
    const handleConfirmEmergencyToggle = async (pin: string): Promise<boolean | string> => {
        try {
            await authService.verifySupervisorPin(pin);
        } catch (err) {
            return err instanceof ApiError ? err.message : false;
        }
        const wasOn = !!currentUser?.isEmergencyOrderActive;
        const ok = await toggleUserEmergencyOrderMode(currentUser?.id || '');
        if (!ok) return 'No se pudo cambiar el Modo Emergencia.';
        setActiveModal(null);
        toast.success(wasOn ? 'Modo Emergencia desactivado.' : 'Modo Emergencia activado.');
        return true;
    };

    const handleConfirmItemDelete = async (pin: string): Promise<boolean | string> => {
        if (!itemToDelete) return false;
        try {
            await authService.verifySupervisorPin(pin);
            removeCartItem(itemToDelete.id);
            setActiveModal(null);
            setItemToDelete(null);
            return true;
        } catch (err) {
            return err instanceof ApiError ? err.message : false;
        }
    };

    // Cambiar el precio de una línea. Si el negocio lo exige (Administración › Caja Registradora),
    // se pide el PIN del gerente; si no, se aplica directo. Siempre se guarda el precio original
    // y quién lo cambió/autorizó (se ve en "Modificar línea").
    const priceChangeNeedsPin = settings.posPriceChangeRequiresPin !== false;
    const handleRequestPriceChange = (id: string, price: number) => {
        if (!priceChangeNeedsPin) {
            setCart(prev => prev.map(item => item.id === id ? {
                ...item,
                unitPrice: price,
                priceOverride: { originalPrice: item.priceOverride?.originalPrice ?? item.unitPrice, authorizedBy: operatorName || 'Cajero' },
            } : item));
            toast.success(`Precio cambiado a $${formatNumber(price)}`);
            return;
        }
        setPendingPrice({ id, price });
        setActiveModal('priceAuth');
    };
    const handleConfirmPriceChange = async (pin: string): Promise<boolean | string> => {
        if (!pendingPrice) return false;
        try {
            const { manager } = await authService.verifySupervisorPin(pin);
            const who = `${manager?.name || ''} ${manager?.lastName || ''}`.trim() || 'Gerente';
            setCart(prev => prev.map(item => item.id === pendingPrice.id ? {
                ...item,
                unitPrice: pendingPrice.price,
                priceOverride: { originalPrice: item.priceOverride?.originalPrice ?? item.unitPrice, authorizedBy: who },
            } : item));
            toast.success(`Precio cambiado a $${formatNumber(pendingPrice.price)} (autorizó ${who})`);
            setPendingPrice(null);
            setActiveModal(null);
            return true;
        } catch (err) {
            return err instanceof ApiError ? err.message : false;
        }
    };

    const handleOpenDiscountModal = (target: 'general' | string) => {
        setDiscountTarget(target);
        setActiveModal('discountAuth');
    };

    const handleApplyDiscount = (discount: { type: 'percentage' | 'fixed'; value: number; reason?: string | null; authorizedBy?: string | null }) => {
        if (discountTarget === 'general') {
            setGeneralDiscount(discount);
        } else if (discountTarget) {
            setCart(prevCart => prevCart.map(item => 
                item.id === discountTarget ? { ...item, discount } : item
            ));
        }
        setDiscountTarget(null);
    };

    const clearCart = () => {
        setCart([]);
        setCartEstimateIds([]);
        setDeliveryDraft(null);
        deliveryAskedRef.current = false;
        const defaultClient = findDefaultClient(clients);
        setSelectedClient(defaultClient || null);
        setSelectedProjectId(null);
        setGeneralDiscount(null);
        if (productSearchRef.current) {
            productSearchRef.current.focus();
        }
        setPosError(null);
        
        // Clear persisted cart
        if (currentUser && selectedCajaId) {
            localStorage.removeItem(`posCart_${currentUser.id}_${selectedCajaId}`);
        }
    };

    const handleOpenPaymentModal = (method: PaymentMethod) => {
        setPosError(null);
        if (cart.length === 0) {
            setPosError(t('posx.cashier.err_empty_cart_payment'));
            return;
        }
        if (!selectedClient) {
            setPosError(t('posx.cashier.err_no_client_payment'));
            return;
        }
        // El cliente "Público General" no puede comprar a crédito (hay que poder cobrarle después).
        const isGeneral = !!selectedClient.isDefault || selectedClient.id === DEFAULT_CLIENT_ID;
        const methodObj = enabledMethods.find(mm => mm.name === method);
        const isCreditMethod = methodObj?.type === 'credit' || /crédito|credito/i.test(method);
        if (isGeneral && isCreditMethod) {
            setPosError(t('posx.cashier.credit_requires_client') || 'El cliente "Público General" no puede realizar transacciones a crédito. Selecciona o crea un cliente identificado.');
            return;
        }
        // Gral 4: bloquear ANTES de procesar si esta venta a crédito excede el límite del cliente
        // (antes solo lo rechazaba el BE al final). total = total del carrito; saldo y límite vienen
        // del cliente cargado (outstandingBalance/creditLimit); el BE revalida como respaldo.
        if (isCreditMethod) {
            const over = creditLimitExceeded(total);
            if (over) { setPosError(over); return; }
        }
        setInitialPaymentMethod(method);
        setPaymentDone(false);
        setActiveModal('payment');
    };

    // Devuelve un mensaje si cargar `creditCharge` a crédito dejaría al cliente sobre su límite; si no, ''.
    const creditLimitExceeded = (creditCharge: number): string => {
        const cli: any = selectedClient;
        const limit = Number(cli?.creditLimit) || 0;
        if (!cli || limit <= 0 || creditCharge <= 0) return '';
        const balance = Number(cli?.outstandingBalance) || 0;
        if (balance + creditCharge > limit + 0.01) {
            const available = Math.max(0, limit - balance);
            return t('posx.cashier.credit_limit_exceeded', {
                limit: formatNumber(limit), balance: formatNumber(balance), available: formatNumber(available), charge: formatNumber(creditCharge),
            }) || `Esta venta a crédito excede el límite del cliente. Límite: $${formatNumber(limit)}, saldo: $${formatNumber(balance)}, disponible: $${formatNumber(available)}.`;
        }
        return '';
    };

    const handleFinalizeSale = async (payments: { method: string; amount: number; reference?: string }[], changeDue?: number, allowOversell = false) => {
         if (cart.length === 0 || !currentUser || !selectedCajaId || !selectedBranchId) {
            toast.error(t('posx.cashier.err_cannot_complete_sale'));
            return;
        }
        // Resguardo: Público General no puede pagar a crédito (el BE también lo valida).
        const isGeneralFinal = !selectedClient || !!selectedClient.isDefault || selectedClient.id === DEFAULT_CLIENT_ID;
        if (isGeneralFinal && payments.some(p => /crédito|credito/i.test(p.method))) {
            toast.error(t('posx.cashier.credit_requires_client') || 'El cliente "Público General" no puede realizar transacciones a crédito.');
            return;
        }
        // Gral 4 (respaldo): bloquear si la porción a crédito excede el límite del cliente.
        const creditCharge = payments.filter(p => /crédito|credito/i.test(p.method)).reduce((s, p) => s + p.amount, 0);
        const creditOver = creditLimitExceeded(creditCharge);
        if (creditOver) { toast.error(creditOver); return; }

        const paymentMethodString = payments.length > 1
            ? 'Múltiple'
            : payments[0]?.method || 'Desconocido';

        // Identify if current Caja is External
        const currentCaja = cajas.find(c => c.id === selectedCajaId);
        const isExternalSale = currentCaja?.isExternal || false;

        // Snapshot de la venta para la factura (antes de vaciar el carrito).
        const receiptSnapshot: Omit<ReceiptSale, 'saleNumber'> = {
            date: new Date().toISOString(),
            items: cart.map(it => ({ name: it.name, quantity: it.quantity, unitPrice: it.unitPrice, note: it.note, unit: (it as any).saleUnit || undefined, description: (it as any).description || undefined })),
            subtotal, tax, discount: globalDiscountAmount, total,
            ...(settings.taxBreakdownEnabled ? { taxState, taxMunicipal, taxReduced } : {}),
            // En el RECIBO, la línea de efectivo muestra lo que el cliente ENTREGÓ (aplicado + cambio),
            // no solo lo aplicado. El cambio se resta abajo. (No afecta el pago real registrado al cuadre.)
            payments: (() => {
                let restanteCambio = changeDue || 0;
                return payments.map(p => {
                    if (restanteCambio > 0.001 && /efectivo|cash/i.test(p.method)) {
                        const conEntregado = { method: p.method, amount: p.amount + restanteCambio, reference: p.reference };
                        restanteCambio = 0;
                        return conEntregado;
                    }
                    return { method: p.method, amount: p.amount, reference: p.reference };
                });
            })(),
            changeDue: changeDue || 0,
            clientName: selectedClient ? clientDocName(selectedClient) : undefined,
            cashierName: operatorName,
        };

        // La pantalla de pago NO se cierra: al registrar la venta muestra lo cobrado y el cambio.
        if (finalizingRef.current) return; // evita doble registro (Enter repetido)
        finalizingRef.current = true;
        setFinalizing(true);

        let created: any;
        try {
            created = await addSale({
                items: cart,
                totalAmount: total,
                subtotal,
                taxAmount: tax,
                ...(settings.taxBreakdownEnabled ? { taxState, taxMunicipal, taxReduced } : {}),
                discountAmount: globalDiscountAmount,
                // Motivo y autorizador del descuento general (solo los envía la caja moderna).
                ...(generalDiscount?.reason ? { discountReason: generalDiscount.reason } : {}),
                ...(generalDiscount?.authorizedBy ? { discountAuthorizedBy: generalDiscount.authorizedBy } : {}),
                paymentMethod: paymentMethodString,
                paymentStatus: payments.some(p => p.method === 'Crédito C.') ? 'Pendiente de Pago' : 'Pagado',
                payments,
                clientId: selectedClient?.id,
                projectId: selectedProjectId || undefined,
                cajaId: selectedCajaId,
                employeeId: operatorUserId || currentUser.id,
                cashierName: operatorName,
                operatorUserId: operatorUserId,
                isExternal: isExternalSale,
                allowOversell,
                relatedEstimateIds: cartEstimateIds,
                changeDue: changeDue || 0,
                ...(deliveryDraft ? { delivery: deliveryDraft } : {}),
            } as any, selectedBranchId);
        } catch (err: any) {
            finalizingRef.current = false;
            setFinalizing(false);
            setActiveModal(null);
            // La venta NO se guardó: mostramos un modal claro y conservamos el carrito para reintentar.
            // Guardamos el intento (pagos/vuelto) por si el usuario confirma vender sin stock (sobreventa).
            setPendingSaleRetry({ payments, changeDue });
            setSaleError({ message: err?.message || 'No se pudo registrar la venta.', code: err?.code, details: err?.details });
            return;
        }
        finalizingRef.current = false;
        setFinalizing(false);

        // Abrir la gaveta si está habilitada y la venta involucra efectivo (o hay vuelto).
        const involvesCash = payments.some(p => /efectivo|cash/i.test(p.method)) || (changeDue || 0) > 0;
        if (isCashDrawerEnabled() && involvesCash) {
            openCashDrawer().catch(err => toast.error(t('posx.cashier.drawer_error', { msg: err?.message || t('posx.cashier.drawer_open_failed') })));
        }

        // Venta para entrega: confirmar que quedó en Control de Entregas (o avisar si no se pudo).
        if (deliveryDraft) {
            const dlv = (created as any)?.delivery;
            if (dlv) toast.success(`Entrega #${dlv.number ?? ''} registrada en Entregas.`);
            else toast.error('La venta se guardó, pero no se creó la entrega (¿solo servicios o cargos de entrega?). Puedes crearla desde el Historial de Ventas.');
        }

        // Mostrar la factura con el folio secuencial del negocio (Factura #N).
        const folio = (created as any)?.saleNumber;
        const saleNumber = folio ? String(folio) : `V-${Date.now().toString().slice(-6)}`;
        setLastReceipt({ ...receiptSnapshot, saleNumber });
        // Total y cambio quedan EN PANTALLA (carrito vacío) hasta empezar la próxima venta.
        setLastSaleSummary({
            saleNumber, total: receiptSnapshot.total,
            received: receiptSnapshot.payments.reduce((a, p) => a + p.amount, 0),
            change: changeDue || 0,
            methods: [...new Set(payments.map(p => p.method))].join(' + '),
        });
        setPaymentDone(true);
        setActiveModal('payment'); // (al reintentar una sobreventa el modal ya estaba cerrado)

        // (Sin overlay grande de cambio: el cambio ya se ve en el modal de pago "Cambio a Devolver"
        //  y en el recibo. Antes salía a pantalla completa; el cliente pidió quitarlo.)

        // Los estimados cobrados pasan a "Convertido" también en pantalla (el BE ya los marcó).
        if (cartEstimateIds.length) {
            const ids = new Set(cartEstimateIds);
            setEstimates(prev => prev.map(e => ids.has(e.id) ? { ...e, status: EstimateStatus.CONVERTIDO } : e));
        }
        clearCart();
    };

    // Apertura manual de la gaveta ("Sin venta"): exige razón + PIN (se registra en el turno).
    const handleOpenDrawer = () => {
        setShowDrawerOpen(true);
    };

    // Confirmación del modal: registra el movimiento DRAWER_OPEN (razón + quién) y abre la gaveta.
    const handleConfirmDrawerOpen = async (reason: string) => {
        if (selectedCajaId) {
            try {
                await cajasService.recordCashMovement(selectedCajaId, { type: 'DRAWER_OPEN', amount: 0, reason });
            } catch (err: any) {
                // Si no se pudo registrar (p.ej. sin turno abierto), avisamos y NO abrimos la gaveta.
                toast.error(err?.message || t('posx.drawer.err_record'));
                return;
            }
        }
        openCashDrawer()
            .then(() => toast.success(t('posx.cashier.drawer_opened')))
            .catch(err => toast.error(t('posx.cashier.drawer_error', { msg: err?.message || t('posx.cashier.drawer_open_failed') })));
    };

    const handleRecallCart = (cartId: string) => {
        const recalledCart = recallCart(cartId);
        if (recalledCart) {
            setCart(recalledCart.items);
            if (recalledCart.clientId) {
                const client = clients.find(c => c.id === recalledCart.clientId);
                if (client) {
                    setSelectedClient(client);
                } else {
                    // If client not found, fallback to default or null
                    const defaultClient = findDefaultClient(clients);
                    setSelectedClient(defaultClient || null);
                }
            } else {
                // If no clientId in recalled cart, reset to default
                const defaultClient = findDefaultClient(clients);
                setSelectedClient(defaultClient || null);
            }
            setPosError(null);
        }
        setActiveModal(null);
    };

    const handleLoadEstimatesToCart = (items: CartItem[], estimateIds: string[]) => {
        if (cart.length > 0) {
            setPendingCartItems(items);
            pendingEstimateIdsRef.current = estimateIds;
            setShowCartReplaceConfirm(true);
            return;
        }
        setCart(items);
        setCartEstimateIds(estimateIds);
        setPosError(null);
        setActiveModal(null);
    };

    const confirmCartReplace = () => {
        if (pendingCartItems) {
            setCart(pendingCartItems);
            setCartEstimateIds(pendingEstimateIdsRef.current);
            setPosError(null);
            setActiveModal(null);
        }
        setPendingCartItems(null);
        setShowCartReplaceConfirm(false);
    };

    const confirmEstimateReplace = () => {
        if (pendingEstimateData) {
            setCart(pendingEstimateData.items);
            setCartEstimateIds(pendingEstimateIdsRef.current);
            if (pendingEstimateData.clientId) {
                const client = clients.find(c => c.id === pendingEstimateData!.clientId);
                if (client) setSelectedClient(client);
            }
            toast.success(t('posx.cashier.estimate_loaded', { count: pendingEstimateData.items.length }));
        }
        setPendingEstimateData(null);
        setShowEstimateReplaceConfirm(false);
    };

    // Precarga de estimado desde sessionStorage (set por EstimatesListPage "Convertir a venta")
    useEffect(() => {
        if (!isPosAuthenticated || !currentSession) return;
        const stored = sessionStorage.getItem('pazzi_estimate_to_convert');
        if (!stored) return;
        try {
            const parsed = JSON.parse(stored);
            const items: CartItem[] = (parsed.items || []).map((it: any) => ({
                id: it.productId || it.id,
                productId: it.productId || it.id,
                name: it.product?.name || it.name || 'Producto',
                quantity: it.quantity,
                unitPrice: it.unitPrice,
            }));
            sessionStorage.removeItem('pazzi_estimate_to_convert');
            const ids = parsed.estimateId ? [String(parsed.estimateId)] : [];
            if (cart.length > 0) {
                pendingEstimateIdsRef.current = ids;
                setPendingEstimateData({ items, clientId: parsed.clientId });
                setShowEstimateReplaceConfirm(true);
                return;
            }
            setCart(items);
            setCartEstimateIds(ids);
            if (parsed.clientId) {
                const client = clients.find(c => c.id === parsed.clientId);
                if (client) setSelectedClient(client);
            }
            toast.success(t('posx.cashier.estimate_loaded', { count: items.length }));
        } catch {
            sessionStorage.removeItem('pazzi_estimate_to_convert');
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isPosAuthenticated, currentSession]);

    const handleCreateEstimateFromCart = (manualName?: string, manualAddress?: string, manualPhone?: string) => {
        if (!currentUser || !selectedClient || cart.length === 0 || !selectedBranchId) {
            toast.error(t('posx.cashier.err_estimate_missing_data'));
            return;
        }

        // Público General: guardamos nombre/teléfono/dirección de la persona en las notas (el estimado
        // no tiene cliente real). Así se ve a quién es el estimado en la lista y el PDF.
        const trimmedName = (manualName || '').trim();
        const parts: string[] = [];
        if (trimmedName) parts.push(`Estimado para: ${trimmedName}`);
        if ((manualPhone || '').trim()) parts.push(`Tel: ${manualPhone!.trim()}`);
        if ((manualAddress || '').trim()) parts.push(`Dirección: ${manualAddress!.trim()}`);
        parts.push('Generado desde Punto de Venta (POS).');
        const notes = parts.join('. ');

        const newEstimateData: Omit<Estimate, 'id'> = {
            date: new Date().toISOString(),
            clientId: selectedClient.id,
            items: cart,
            totalAmount: total,
            status: EstimateStatus.BORRADOR,
            notes,
            employeeId: currentUser.id,
            branchId: selectedBranchId
        };

        addEstimate(newEstimateData);

        toast.success(t('posx.cashier.estimate_created', { name: trimmedName || selectedClient.name }));
        clearCart();
        setActiveModal(null);
    };
    
    // El payout real se registra en el BE desde PayoutModal (M4-8).
    // Esta función solo refresca la sesión actual para que shiftReportData se actualice.
    const handleAddPayout = (_amount: number, _reason: string) => {
        refreshCurrentSession();
    };

    const shiftReportData = useMemo(() => {
        if (!shiftState) return { totalSales: 0, cashSales: 0, cardSales: 0, otherSales: 0, startingCash: 0, payouts: 0, cashRefunds: 0, expectedCash: 0 };

        const shiftSales = sales.filter(s => new Date(s.date) >= new Date(shiftState.startTime!));
        // Caja 3: separar DEVOLUCIONES de las ventas. Las devoluciones se guardan como Sale con
        // isReturn=true, método 'Efectivo' y monto POSITIVO; si se contaran como ventas, inflarían
        // el efectivo (se SUMABA la devolución en vez de restarla). Las ventas reales no incluyen
        // devoluciones, y el efectivo esperado resta los reembolsos en efectivo.
        const realSales = shiftSales.filter(s => !(s as any).isReturn);
        const returns = shiftSales.filter(s => (s as any).isReturn);

        const totalSales = realSales.reduce((sum, s) => sum + s.totalAmount, 0);
        const cashSales = realSales.filter(s => s.paymentMethod === 'Efectivo').reduce((sum, s) => sum + s.totalAmount, 0);
        const cardSales = realSales.filter(s => s.paymentMethod === 'Tarjeta').reduce((sum, s) => sum + s.totalAmount, 0);
        const otherSales = totalSales - cashSales - cardSales;
        const cashRefunds = returns.filter(s => s.paymentMethod === 'Efectivo').reduce((sum, s) => sum + Math.abs(s.totalAmount), 0);
        const payouts = shiftState.payouts.reduce((sum, p) => sum + p.amount, 0);
        const expectedCash = shiftState.openingAmount + cashSales - payouts - cashRefunds;

        return { totalSales, cashSales, cardSales, otherSales, startingCash: shiftState.openingAmount, payouts, cashRefunds, expectedCash };
    }, [shiftState, sales]);

    const handleEndShift = () => {
        // Here you would typically archive the shift report
        console.log("Shift Ended. Report:", shiftReportData);
        // El cierre real ya lo hizo el BE vía EndShiftModal → cajasService.closeSession.
        setCurrentSession(null);
        setActiveModal(null); // Close any active modals
    
        if (currentUser?.role === UserRole.MANAGER) {
            navigate('/');
        } else if (currentUser?.role === UserRole.EMPLOYEE) {
            logout(); // AuthProvider will handle redirecting to /login
        } else {
            // Fallback for any other case, though unlikely in POS
            logout();
        }
    };
    
    const handleProcessReturnFromModal = async (
        originalSaleId: string,
        itemsToReturn: ReturnItemPayload[],
        reason: string,
        _supervisorPin: string,
        refundMethod: string,
        refunds?: { method: string; amount: number }[],
    ) => {
        // La autorización del supervisor se hace ahora dentro del propio ReturnModal
        // (o un POSActionAuthModal previo). Aquí sólo procesamos la devolución contra el BE.
        try {
            const result = await posService.processReturn(originalSaleId, {
                items: itemsToReturn.map(it => ({
                    productId: (it as any).productId || it.id,
                    quantity: it.quantity,
                    customRefundAmount: it.customRefundAmount,
                    returnToStock: it.returnToStock,
                })),
                reason,
                // Caja 4: método de reembolso elegido según el pago original (ya no fijo a 'Efectivo').
                refundMethod: refunds?.length === 1 ? refunds[0].method : (refundMethod || 'Efectivo'),
                ...(refunds && refunds.length > 1 ? { refunds } : {}),
                // La devolución cuenta en el cuadre de ESTA caja (no en la de la venta original).
                cajaId: selectedCajaId || null,
            });
            toast.success(result.message || t('posx.cashier.return_processed', { amount: formatNumber(result.refundAmount) }));
            // Resultado del reembolso automático por AgilPay, si aplicó.
            if (result.agilpayRefund) {
                if (result.agilpayRefund.ok) toast.success(`AgilPay: ${result.agilpayRefund.message}`);
                else toast.warning(`AgilPay: ${result.agilpayRefund.message}`);
            }
            setActiveModal(null);
            // Cómo se devolvió el dinero (uno o varios métodos).
            const refundList: { method: string; amount: number }[] = (result as any).refunds?.length
                ? (result as any).refunds
                : [{ method: refundMethod || 'Efectivo', amount: result.refundAmount }];
            const isCashRefund = (m: string) => /efectivo|cash/i.test(m || '');
            // Parte en efectivo → abrir la gaveta para sacar el dinero (igual que al cobrar una venta).
            if (isCashDrawerEnabled() && refundList.some(r => isCashRefund(r.method) && r.amount > 0)) {
                openCashDrawer().catch(err => toast.error(t('posx.cashier.drawer_error', { msg: err?.message || t('posx.cashier.drawer_open_failed') })));
            }
            // Recibo de la devolución (antes no se generaba): misma pantalla de recibo de una venta.
            if (result.sale) {
                const orig = sales.find(s => s.id === originalSaleId);
                const rs = toReceiptSale({ ...result.sale, client: orig ? (orig as any).client : undefined });
                const origNum = (result.sale as any).originalSaleNumber ?? (orig as any)?.saleNumber;
                const returnReceipt: ReceiptSale = {
                    ...rs,
                    payments: refundList,
                    changeDue: 0,
                    clientName: rs.clientName || (orig ? undefined : (selectedClient ? `${selectedClient.name} ${selectedClient.lastName || ''}`.trim() : undefined)),
                    cashierName: operatorName || rs.cashierName,
                    docLabel: 'DEVOLUCIÓN',
                    returnInfo: { originalNumber: origNum != null ? String(origNum) : undefined, originalDate: (orig as any)?.date, reason },
                };
                setLastReceipt(returnReceipt);
                // Devolución a tarjeta (u otro método que no es efectivo): se imprime además una copia
                // marcada para el cuadre, para guardarla junto al comprobante del terminal de tarjetas.
                // Va después del recibo del cliente para que salgan en ese orden.
                if (settings.receiptConfig && refundList.some(r => !isCashRefund(r.method) && r.amount > 0)) {
                    const copy: ReceiptSale = { ...returnReceipt, docLabel: 'DEVOLUCIÓN - COPIA PARA EL CUADRE' };
                    const cfg = settings.receiptConfig;
                    window.setTimeout(() => {
                        try { printReceiptSmart('', copy, cfg); }
                        catch (e) { console.error('No se pudo imprimir la copia para el cuadre:', e); }
                    }, 1500);
                }
            }
            // Refrescar ventas para que el estado/saldo de la venta original y la nota de devolución
            // se reflejen sin recargar la página.
            try { setSales(await salesService.getAll({ limit: 200 } as any)); } catch { /* el próximo refresh lo corrige */ }
        } catch (err: any) {
            toast.error(err?.message || t('posx.cashier.err_return_processing'));
        }
    };


    const isShiftActive = isPosAuthenticated && shiftState?.active;
    // Turno abierto demasiado tiempo (> 24 h): rompe el cuadre diario. Avisamos y ofrecemos cerrarlo.
    const shiftHoursOpen = useMemo(() => {
        if (!shiftState?.startTime) return 0;
        return (Date.now() - new Date(shiftState.startTime).getTime()) / 3600000;
    }, [shiftState]);
    const shiftTooLong = isShiftActive && shiftHoursOpen >= 24;
    
    const currentCajaName = cajas.find(c => c.id === selectedCajaId)?.name || '0008';
    const isCurrentCajaExternal = cajas.find(c => c.id === selectedCajaId)?.isExternal;
    // Color del diseño asignado a la caja activa (acento del header). Externa mantiene el ámbar.
    const currentCajaColor = getCajaDesign(cajas.find(c => c.id === selectedCajaId)?.design).color;
    const isCurrentCajaApplyIVU = cajas.find(c => c.id === selectedCajaId)?.applyIVU ?? true;

    const actionButtons = [
        { text: t('pos.clear_cart'), icon: <XMarkIcon />, color: 'bg-[#C62828]', onClick: clearCart },
        { text: t('pos.hold_cart'), icon: <ArchiveBoxIcon />, color: 'bg-[#F9A825]', onClick: () => setActiveModal('heldCarts') },
        { text: t('pos.client'), icon: <UserPlusIcon />, color: 'bg-[#EF6C00]', onClick: () => setActiveModal('clientSearch') },
        { text: t('pos.payout'), icon: <BanknotesIcon/>, color: 'bg-[#8E24AA]', onClick: () => setActiveModal('payout')},
        { text: t('pos.return'), icon: <ArrowUturnLeftIcon />, color: POS_BUTTON_CYAN_CLASSES, onClick: () => setActiveModal('return') },
        { text: t('pos.estimate'), icon: <ClipboardDocumentListIcon />, color: 'bg-[#00897B]', onClick: () => selectedClient && setActiveModal('clientEstimates'), disabled: !selectedClient },
        { text: t('pos.layaway'), icon: <ArchiveBoxIcon />, color: 'bg-[#00ACC1]', onClick: () => setActiveModal('layaway'), disabled: cart.length === 0 || !selectedClient },
        // Venta para entrega (Control de Entregas).
        // Con carrito: marcar la venta para entrega. Sin carrito: ver las entregas del cliente.
        { text: deliveryDraft ? 'Entrega ✓' : 'Entrega', icon: <TruckIcon />, color: 'bg-[#6D4C41]', onClick: () => setDeliveryModalOpen(true) },
        // "Gaveta" (Sin venta) solo si está configurada la gaveta por QZ Tray en este dispositivo.
        ...(isCashDrawerEnabled() ? [{ text: t('posx.cashier.drawer'), icon: <BanknotesIcon />, color: 'bg-[#5D4037]', onClick: handleOpenDrawer }] : []),
        { text: t('posx.cashier.cash_up'), icon: <DocumentTextIcon />, color: 'bg-[#00695C]', shortcut: 'F7', onClick: () => setActiveModal('dailyClose') },
        { text: t('pos.reprint'), icon: <PrinterIcon />, color: 'bg-[#546E7A]', onClick: () => setActiveModal('reprint') },
        { text: t('pos.user'), icon: <UserKeyIcon />, color: 'bg-[#3949AB]', onClick: () => setActiveModal('userSwitch') },
    ];
    
    return {
        navigate,
        t,
        settings,
        products,
        getProductsWithStockForBranch,
        branches,
        cajas,
        clients,
        addSale,
        heldCarts,
        holdCurrentCart,
        recallCart,
        deleteHeldCart,
        estimates,
        addLayaway,
        setEstimates,
        addEstimate,
        sales,
        setSales,
        employees,
        getBranchById,
        cajasLoaded,
        currentUser,
        login,
        logout,
        toggleUserEmergencyOrderMode,
        productSearchRef,
        quantityInput,
        setQuantityInput,
        quantityInputRef,
        pendingQtyRef,
        showScanCamera,
        setShowScanCamera,
        lastReceipt,
        setLastReceipt,
        reprintMode,
        setReprintMode,
        changeOverlay,
        setChangeOverlay,
        showDrawerOpen,
        setShowDrawerOpen,
        saleError,
        setSaleError,
        pendingSaleRetry,
        setPendingSaleRetry,
        editingLineId,
        setEditingLineId,
        paymentDone,
        setPaymentDone,
        finalizing,
        setFinalizing,
        finalizingRef,
        lastSaleSummary,
        setLastSaleSummary,
        showGeneralItem,
        setShowGeneralItem,
        addingGeneral,
        setAddingGeneral,
        generalItemRef,
        cartEstimateIds,
        setCartEstimateIds,
        pendingEstimateIdsRef,
        pendingPrice,
        setPendingPrice,
        manualPriceProduct,
        setManualPriceProduct,
        paymentShortcutRef,
        operator,
        setOperator,
        operatorName,
        operatorUserId,
        isPosAuthenticated,
        setIsPosAuthenticated,
        currentSession,
        setCurrentSession,
        shiftState,
        cart,
        setCart,
        deliveryDraft,
        setDeliveryDraft,
        deliveryModalOpen,
        setDeliveryModalOpen,
        deliveryAskedRef,
        selectedClient,
        setSelectedClient,
        findDefaultClient,
        selectedBranchId,
        setSelectedBranchId,
        selectedCajaId,
        setSelectedCajaId,
        enabledMethods,
        cajaInitialized,
        setCajaInitialized,
        showCreateCaja,
        setShowCreateCaja,
        selectedProjectId,
        setSelectedProjectId,
        posError,
        setPosError,
        generalDiscount,
        setGeneralDiscount,
        activeModal,
        setActiveModal,
        variationProduct,
        setVariationProduct,
        initialPaymentMethod,
        setInitialPaymentMethod,
        pendingCartItems,
        setPendingCartItems,
        showCartReplaceConfirm,
        setShowCartReplaceConfirm,
        pendingEstimateData,
        setPendingEstimateData,
        showEstimateReplaceConfirm,
        setShowEstimateReplaceConfirm,
        discountTarget,
        setDiscountTarget,
        posUsers,
        clientProjects,
        setClientProjects,
        currentDiscountForModal,
        refreshCurrentSession,
        handleInitialAuth,
        handleShiftOpened,
        handleSwitchUser,
        handleSwitchUserWithPin,
        clearOperator,
        selectableBranches,
        cajasInSelectedBranch,
        chooseCaja,
        chooseBranch,
        subtotal,
        globalDiscountAmount,
        tax,
        taxState,
        taxMunicipal,
        taxReduced,
        total,
        autoLoadedProjectRef,
        loadingProjectResources,
        setLoadingProjectResources,
        selectedProject,
        projectResourceCount,
        loadProjectResources,
        handleSelectProject,
        handleAddGeneralItem,
        addResolvedToCart,
        addProductToCart,
        handleAddManualPrice,
        handleSelectVariation,
        handleSelectBase,
        searchProductsRemote,
        handleCameraScan,
        updateQuantity,
        removeCartItem,
        bundleMissingCount,
        restoreBundle,
        requestRemoveBundle,
        updateItemNote,
        itemToDelete,
        setItemToDelete,
        handleRequestItemDelete,
        handleConfirmItemDelete,
        handleConfirmEmergencyToggle,
        priceChangeNeedsPin,
        handleRequestPriceChange,
        handleConfirmPriceChange,
        handleOpenDiscountModal,
        handleApplyDiscount,
        clearCart,
        handleOpenPaymentModal,
        creditLimitExceeded,
        handleFinalizeSale,
        handleOpenDrawer,
        handleConfirmDrawerOpen,
        handleRecallCart,
        handleLoadEstimatesToCart,
        confirmCartReplace,
        confirmEstimateReplace,
        handleCreateEstimateFromCart,
        handleAddPayout,
        shiftReportData,
        handleEndShift,
        handleProcessReturnFromModal,
        isShiftActive,
        shiftHoursOpen,
        shiftTooLong,
        currentCajaName,
        isCurrentCajaExternal,
        currentCajaColor,
        isCurrentCajaApplyIVU,
        actionButtons,
        applyDeliveryDraft,
        deliveryPricing,
        isDeliveryFeeLine,
    };
}

export type CashierController = ReturnType<typeof useCashierController>;

/** Pantallas previas a la caja (acceso, sin caja, abrir turno). Devuelve null si la caja está lista. */
export function renderCashierGate(c: CashierController): React.ReactElement | null {
    const {
        navigate,
        t,
        settings,
        products,
        getProductsWithStockForBranch,
        branches,
        cajas,
        clients,
        addSale,
        heldCarts,
        holdCurrentCart,
        recallCart,
        deleteHeldCart,
        estimates,
        addLayaway,
        setEstimates,
        addEstimate,
        sales,
        setSales,
        employees,
        getBranchById,
        cajasLoaded,
        currentUser,
        login,
        logout,
        toggleUserEmergencyOrderMode,
        productSearchRef,
        quantityInput,
        setQuantityInput,
        quantityInputRef,
        pendingQtyRef,
        showScanCamera,
        setShowScanCamera,
        lastReceipt,
        setLastReceipt,
        reprintMode,
        setReprintMode,
        changeOverlay,
        setChangeOverlay,
        showDrawerOpen,
        setShowDrawerOpen,
        saleError,
        setSaleError,
        pendingSaleRetry,
        setPendingSaleRetry,
        editingLineId,
        setEditingLineId,
        paymentDone,
        setPaymentDone,
        finalizing,
        setFinalizing,
        finalizingRef,
        lastSaleSummary,
        setLastSaleSummary,
        showGeneralItem,
        setShowGeneralItem,
        addingGeneral,
        setAddingGeneral,
        generalItemRef,
        cartEstimateIds,
        setCartEstimateIds,
        pendingEstimateIdsRef,
        pendingPrice,
        setPendingPrice,
        manualPriceProduct,
        setManualPriceProduct,
        paymentShortcutRef,
        operator,
        setOperator,
        operatorName,
        operatorUserId,
        isPosAuthenticated,
        setIsPosAuthenticated,
        currentSession,
        setCurrentSession,
        shiftState,
        cart,
        setCart,
        deliveryDraft,
        setDeliveryDraft,
        deliveryModalOpen,
        setDeliveryModalOpen,
        deliveryAskedRef,
        selectedClient,
        setSelectedClient,
        findDefaultClient,
        selectedBranchId,
        setSelectedBranchId,
        selectedCajaId,
        setSelectedCajaId,
        enabledMethods,
        cajaInitialized,
        setCajaInitialized,
        showCreateCaja,
        setShowCreateCaja,
        selectedProjectId,
        setSelectedProjectId,
        posError,
        setPosError,
        generalDiscount,
        setGeneralDiscount,
        activeModal,
        setActiveModal,
        variationProduct,
        setVariationProduct,
        initialPaymentMethod,
        setInitialPaymentMethod,
        pendingCartItems,
        setPendingCartItems,
        showCartReplaceConfirm,
        setShowCartReplaceConfirm,
        pendingEstimateData,
        setPendingEstimateData,
        showEstimateReplaceConfirm,
        setShowEstimateReplaceConfirm,
        discountTarget,
        setDiscountTarget,
        posUsers,
        clientProjects,
        setClientProjects,
        currentDiscountForModal,
        refreshCurrentSession,
        handleInitialAuth,
        handleShiftOpened,
        handleSwitchUser,
        handleSwitchUserWithPin,
        clearOperator,
        selectableBranches,
        cajasInSelectedBranch,
        chooseCaja,
        chooseBranch,
        subtotal,
        globalDiscountAmount,
        tax,
        taxState,
        taxMunicipal,
        taxReduced,
        total,
        autoLoadedProjectRef,
        loadingProjectResources,
        setLoadingProjectResources,
        selectedProject,
        projectResourceCount,
        loadProjectResources,
        handleSelectProject,
        handleAddGeneralItem,
        addResolvedToCart,
        addProductToCart,
        handleAddManualPrice,
        handleSelectVariation,
        handleSelectBase,
        searchProductsRemote,
        handleCameraScan,
        updateQuantity,
        removeCartItem,
        bundleMissingCount,
        restoreBundle,
        requestRemoveBundle,
        updateItemNote,
        itemToDelete,
        setItemToDelete,
        handleRequestItemDelete,
        handleConfirmItemDelete,
        priceChangeNeedsPin,
        handleRequestPriceChange,
        handleConfirmPriceChange,
        handleOpenDiscountModal,
        handleApplyDiscount,
        clearCart,
        handleOpenPaymentModal,
        creditLimitExceeded,
        handleFinalizeSale,
        handleOpenDrawer,
        handleConfirmDrawerOpen,
        handleRecallCart,
        handleLoadEstimatesToCart,
        confirmCartReplace,
        confirmEstimateReplace,
        handleCreateEstimateFromCart,
        handleAddPayout,
        shiftReportData,
        handleEndShift,
        handleProcessReturnFromModal,
        isShiftActive,
        shiftHoursOpen,
        shiftTooLong,
        currentCajaName,
        isCurrentCajaExternal,
        currentCajaColor,
        isCurrentCajaApplyIVU,
        actionButtons,
    } = c;
    if (!isPosAuthenticated) {
      return <POSActionAuthModal isOpen={true} onClose={() => navigate('/pos/cajas')} onConfirm={handleInitialAuth} title={t('posx.cashier.register_access')} message={t('posx.cashier.register_access_msg')} inputLabel={t('posx.cashier.password_or_pin')} allowText />;
    }
    
    if (!shiftState?.active) {
        if (!selectedCajaId) {
            // Data has loaded but no active caja was found for this store
            if (cajaInitialized) {
                return (
                    <>
                    <div className="flex flex-col items-center justify-center h-screen bg-gray-100 dark:bg-neutral-900 gap-4 p-6 text-center">
                        <ExclamationTriangleIcon className="w-14 h-14 text-amber-500" />
                        <h2 className="text-xl font-semibold text-neutral-700 dark:text-neutral-200">{t('posx.cashier.no_register_title')}</h2>
                        <p className="text-neutral-500 dark:text-neutral-400 text-sm max-w-md">
                            {t('posx.cashier.no_register_body')}
                        </p>
                        <div className="flex flex-wrap justify-center gap-3 mt-2">
                            <button onClick={() => setShowCreateCaja(true)} className={`${BUTTON_PRIMARY_SM_CLASSES} flex items-center gap-1`}>
                                <KeyIcon className="w-4 h-4" /> {t('posx.cashier.create_register_now')}
                            </button>
                            <button onClick={() => navigate('/')} className={BUTTON_SECONDARY_SM_CLASSES}>
                                {t('posx.cashier.back_home')}
                            </button>
                        </div>
                    </div>
                    {showCreateCaja && (
                        <CajaFormModal
                            isOpen={showCreateCaja}
                            cajaToEdit={null}
                            onClose={() => {
                                // Al crear, CajaFormModal actualiza la lista de cajas del contexto.
                                // El useEffect de auto-selección elige la nueva caja y el flujo
                                // continúa solo hacia "abrir turno" (OpenCajaModal). Nunca sales del POS.
                                setShowCreateCaja(false);
                            }}
                        />
                    )}
                    </>
                );
            }
            // Still fetching branches/cajas from backend
            return (
                <div className="flex items-center justify-center h-screen bg-gray-100 dark:bg-neutral-900">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mr-3 flex-shrink-0"></div>
                    <p className="text-neutral-500 dark:text-neutral-400 text-sm">{t('posx.cashier.loading_pos')}</p>
                </div>
            );
        }
        const currentCajaForOpen = cajas.find(c => c.id === selectedCajaId);
        // Guard: if caja disappeared from state (race condition during refetch), show spinner
        if (!currentCajaForOpen) {
            return (
                <div className="flex items-center justify-center h-screen bg-gray-100 dark:bg-neutral-900">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mr-3 flex-shrink-0"></div>
                    <p className="text-neutral-500 dark:text-neutral-400 text-sm">{t('posx.cashier.loading_register')}</p>
                </div>
            );
        }
        return (
            <OpenCajaModal
                isOpen={true}
                onClose={() => navigate('/pos/cajas')}
                caja={{ id: currentCajaForOpen.id, name: currentCajaForOpen.name }}
                onOpened={handleShiftOpened}
                cajas={cajasInSelectedBranch.map(c => {
                    const devs: { deviceId: string; deviceName: string }[] = (c as any).devices || [];
                    return { id: c.id, name: c.name, terminalNames: devs.map(d => d.deviceName), allowedHere: devs.some(d => d.deviceId === getDeviceId()) };
                })}
                onSelectCaja={chooseCaja}
            />
        );
    }
    
    return null;
}

/** Todos los modales de la caja (pago, cliente, espera, cuadre, devolución…), comunes a todos los modelos. */
export const CashierModals: React.FC<{ c: CashierController; variant?: 'classic' | 'modern' }> = ({ c, variant = 'classic' }) => {
    const {
        navigate,
        t,
        settings,
        products,
        getProductsWithStockForBranch,
        branches,
        cajas,
        clients,
        addSale,
        heldCarts,
        holdCurrentCart,
        recallCart,
        deleteHeldCart,
        estimates,
        addLayaway,
        setEstimates,
        addEstimate,
        sales,
        setSales,
        employees,
        getBranchById,
        cajasLoaded,
        currentUser,
        login,
        logout,
        toggleUserEmergencyOrderMode,
        productSearchRef,
        quantityInput,
        setQuantityInput,
        quantityInputRef,
        pendingQtyRef,
        showScanCamera,
        setShowScanCamera,
        lastReceipt,
        setLastReceipt,
        reprintMode,
        setReprintMode,
        changeOverlay,
        setChangeOverlay,
        showDrawerOpen,
        setShowDrawerOpen,
        saleError,
        setSaleError,
        pendingSaleRetry,
        setPendingSaleRetry,
        editingLineId,
        setEditingLineId,
        paymentDone,
        setPaymentDone,
        finalizing,
        setFinalizing,
        finalizingRef,
        lastSaleSummary,
        setLastSaleSummary,
        showGeneralItem,
        setShowGeneralItem,
        addingGeneral,
        setAddingGeneral,
        generalItemRef,
        cartEstimateIds,
        setCartEstimateIds,
        pendingEstimateIdsRef,
        pendingPrice,
        setPendingPrice,
        manualPriceProduct,
        setManualPriceProduct,
        paymentShortcutRef,
        operator,
        setOperator,
        operatorName,
        operatorUserId,
        isPosAuthenticated,
        setIsPosAuthenticated,
        currentSession,
        setCurrentSession,
        shiftState,
        cart,
        setCart,
        deliveryDraft,
        setDeliveryDraft,
        deliveryModalOpen,
        setDeliveryModalOpen,
        deliveryAskedRef,
        selectedClient,
        setSelectedClient,
        findDefaultClient,
        selectedBranchId,
        setSelectedBranchId,
        selectedCajaId,
        setSelectedCajaId,
        enabledMethods,
        cajaInitialized,
        setCajaInitialized,
        showCreateCaja,
        setShowCreateCaja,
        selectedProjectId,
        setSelectedProjectId,
        posError,
        setPosError,
        generalDiscount,
        setGeneralDiscount,
        activeModal,
        setActiveModal,
        variationProduct,
        setVariationProduct,
        initialPaymentMethod,
        setInitialPaymentMethod,
        pendingCartItems,
        setPendingCartItems,
        showCartReplaceConfirm,
        setShowCartReplaceConfirm,
        pendingEstimateData,
        setPendingEstimateData,
        showEstimateReplaceConfirm,
        setShowEstimateReplaceConfirm,
        discountTarget,
        setDiscountTarget,
        posUsers,
        clientProjects,
        setClientProjects,
        currentDiscountForModal,
        refreshCurrentSession,
        handleInitialAuth,
        handleShiftOpened,
        handleSwitchUser,
        handleSwitchUserWithPin,
        clearOperator,
        selectableBranches,
        cajasInSelectedBranch,
        chooseCaja,
        chooseBranch,
        subtotal,
        globalDiscountAmount,
        tax,
        taxState,
        taxMunicipal,
        taxReduced,
        total,
        autoLoadedProjectRef,
        loadingProjectResources,
        setLoadingProjectResources,
        selectedProject,
        projectResourceCount,
        loadProjectResources,
        handleSelectProject,
        handleAddGeneralItem,
        addResolvedToCart,
        addProductToCart,
        handleAddManualPrice,
        handleSelectVariation,
        handleSelectBase,
        searchProductsRemote,
        handleCameraScan,
        updateQuantity,
        removeCartItem,
        bundleMissingCount,
        restoreBundle,
        requestRemoveBundle,
        updateItemNote,
        itemToDelete,
        setItemToDelete,
        handleRequestItemDelete,
        handleConfirmItemDelete,
        priceChangeNeedsPin,
        handleRequestPriceChange,
        handleConfirmPriceChange,
        handleOpenDiscountModal,
        handleApplyDiscount,
        clearCart,
        handleOpenPaymentModal,
        creditLimitExceeded,
        handleFinalizeSale,
        handleOpenDrawer,
        handleConfirmDrawerOpen,
        handleRecallCart,
        handleLoadEstimatesToCart,
        confirmCartReplace,
        confirmEstimateReplace,
        handleCreateEstimateFromCart,
        handleAddPayout,
        shiftReportData,
        handleEndShift,
        handleProcessReturnFromModal,
        isShiftActive,
        shiftHoursOpen,
        shiftTooLong,
        currentCajaName,
        isCurrentCajaExternal,
        currentCajaColor,
        isCurrentCajaApplyIVU,
        actionButtons,
    } = c;
    return (
        <>
            {/* MODALS */}
            {variant === 'modern' ? (
            <ModernClientSearchModal isOpen={activeModal === 'clientSearch'} onClose={() => setActiveModal(null)} clients={clients}
                recentClientIds={(() => { const seen: string[] = []; for (const sl of [...(sales || [])].sort((a: any, b: any) => new Date(b.date).getTime() - new Date(a.date).getTime())) { const id = (sl as any).clientId; if (id && !seen.includes(id)) seen.push(id); if (seen.length >= 30) break; } return seen; })()}
                onClientSelect={(client) => { setSelectedClient(client); setActiveModal(null); setSelectedProjectId(null); setPosError(null); }}
                onOpenCreateClient={() => setActiveModal('createClient')} cajaId={selectedCajaId || null} />
            ) : (
            <ClientSearchModal isOpen={activeModal === 'clientSearch'} onClose={() => setActiveModal(null)} clients={clients} onClientSelect={(client) => { setSelectedClient(client); setActiveModal(null); setSelectedProjectId(null); setPosError(null); }} onOpenCreateClient={() => setActiveModal('createClient')} fromPos cajaId={selectedCajaId || null} />
            )}
            <ClientFormModal isOpen={activeModal === 'createClient'} onClose={(client) => {setActiveModal(null); if(client) setSelectedClient(client);}} client={null} />
            <POSProjectFormModal isOpen={activeModal === 'createProject'} onClose={() => setActiveModal(null)} clientId={selectedClient?.id || ''} onProjectCreated={(newProject) => { setClientProjects(prev => [newProject, ...prev]); setSelectedProjectId(newProject.id); setActiveModal(null); }} />
            {variant === 'modern' ? (
            <ModernHeldCartsModal
                isOpen={activeModal === 'heldCarts'}
                onClose={() => setActiveModal(null)}
                heldCarts={heldCarts}
                currentItems={cart.reduce((a, it) => a + it.quantity, 0)}
                currentTotal={total}
                isGeneralClient={!selectedClient || !!selectedClient.isDefault || selectedClient.id === DEFAULT_CLIENT_ID}
                onHoldCart={(alias) => {
                    if (cart.length === 0) return false;
                    const name = alias?.trim() || t('posx.cashier.sale_for', { name: selectedClient?.name || t('posx.cashier.walk_in') });
                    holdCurrentCart(cart, name, selectedClient?.id);
                    clearCart();
                    return true;
                }}
                onRecallCart={handleRecallCart}
                onDeleteHeldCart={deleteHeldCart}
            />
            ) : (
            <HeldCartsModal
                isOpen={activeModal === 'heldCarts'}
                onClose={() => setActiveModal(null)}
                isGeneralClient={!selectedClient || !!selectedClient.isDefault || selectedClient.id === DEFAULT_CLIENT_ID}
                onHoldCart={(alias) => {
                    if (cart.length > 0) {
                        const name = alias?.trim() || t('posx.cashier.sale_for', { name: selectedClient?.name || t('posx.cashier.walk_in') });
                        holdCurrentCart(cart, name, selectedClient?.id);
                        clearCart();
                        return true;
                    }
                    return false;
                }}
                onRecallCart={handleRecallCart}
                onDeleteHeldCart={deleteHeldCart}
                heldCarts={heldCarts}
            />
            )}
            <ClientEstimatesModal isOpen={activeModal === 'clientEstimates'} onClose={() => setActiveModal(null)} client={selectedClient} onLoadItems={handleLoadEstimatesToCart} onCreateFromCart={handleCreateEstimateFromCart} isCartEmpty={cart.length === 0} isGeneralClient={!!selectedClient?.isDefault || selectedClient?.id === DEFAULT_CLIENT_ID} />
            {selectedClient && (
                <ClientCreditPaymentModal
                    isOpen={activeModal === 'clientCredit'}
                    onClose={() => setActiveModal(null)}
                    clientId={selectedClient.id}
                    clientName={clientDocName(selectedClient)}
                    onPaid={() => { setActiveModal(null); }}
                />
            )}
            <ClientAccountModal isOpen={activeModal === 'clientAccount'} onClose={() => setActiveModal(null)} client={selectedClient} fromPos />
            <DeliverySetupModal
                isOpen={deliveryModalOpen}
                onClose={() => setDeliveryModalOpen(false)}
                initial={deliveryDraft || deliveryDefaultsFromClient(selectedClient)}
                title={cart.length ? 'Venta para entrega' : 'Entregas'}
                saveLabel={deliveryDraft ? 'Guardar' : 'Marcar para entrega'}
                allowCreate={cart.length > 0}
                // Si ya hay un producto propio marcado "Cargo de entrega" en el ticket, no se cobra otro cargo.
                pricing={cart.some(it => (it as any).isDeliveryFee && !c.isDeliveryFeeLine(it)) ? null : c.deliveryPricing}
                orderSubtotal={cart.filter(it => !c.isDeliveryFeeLine(it)).reduce((a, it) => a + it.unitPrice * it.quantity, 0)}
                extraTab={{
                    label: 'Entregas',
                    content: <ClientDeliveriesList allClients clientId={selectedClient?.id} clientLabel={selectedClient ? (selectedClient.isDefault ? 'Público General' : clientDocName(selectedClient)) : undefined} />,
                }}
                onSave={data => { c.applyDeliveryDraft(data); setDeliveryModalOpen(false); }}
                onRemove={deliveryDraft ? () => { c.applyDeliveryDraft(null); setDeliveryModalOpen(false); } : undefined}
            />
            <CreateLayawayModal isOpen={activeModal === 'layaway'} onClose={() => setActiveModal(null)} cart={cart} total={total} selectedClient={selectedClient} onOpenClientSearch={() => setActiveModal('clientSearch')} onCreateLayaway={(payment, notes) => { if (!currentUser) return; addLayaway({ items: cart, totalAmount: total, clientId: selectedClient!.id, status: LayawayStatus.ACTIVO, branchId: selectedBranchId, employeeId: currentUser.id, notes }, payment); clearCart(); setActiveModal(null); }} />
            <UserSwitchModal isOpen={activeModal === 'userSwitch'} onClose={() => setActiveModal(null)} employees={posUsers} onSwitchUser={handleSwitchUser} onSwitchUserWithPin={handleSwitchUserWithPin} />
            {variant === 'modern' ? (
            <ModernPaymentModal
                isOpen={activeModal === 'payment'}
                onClose={() => { setActiveModal(null); setPaymentDone(false); }}
                completed={paymentDone ? lastSaleSummary : null}
                processing={finalizing}
                totalAmount={total}
                subtotalAmount={subtotal}
                taxAmount={tax}
                athItems={cart.map(it => ({ name: it.name, quantity: it.quantity, price: it.unitPrice }))}
                customerName={selectedClient ? `${selectedClient.name} ${selectedClient.lastName || ''}`.trim() : undefined}
                customerEmail={selectedClient?.email || undefined}
                customerLabel={!selectedClient || selectedClient.isDefault || selectedClient.id === DEFAULT_CLIENT_ID ? 'Visitante' : clientDocName(selectedClient)}
                itemsCount={cart.reduce((a, it) => a + it.quantity, 0)}
                isGeneralClient={!selectedClient || !!selectedClient.isDefault || selectedClient.id === DEFAULT_CLIENT_ID}
                credit={selectedClient ? { limit: Number((selectedClient as any).creditLimit) || 0, balance: Number((selectedClient as any).outstandingBalance) || 0, terms: (selectedClient as any).paymentTerms || null } : undefined}
                initialMethod={initialPaymentMethod}
                methods={enabledMethods.map(m => ({ name: m.name, type: m.type, requiresReference: m.requiresReference, referenceLabel: m.referenceLabel, config: m.config }))}
                onFinalizeSale={handleFinalizeSale}
            />
            ) : (
            <PaymentModal
                isOpen={activeModal === 'payment'}
                onClose={() => { setActiveModal(null); setPaymentDone(false); }}
                completed={paymentDone ? lastSaleSummary : null}
                processing={finalizing}
                totalAmount={total}
                subtotalAmount={subtotal}
                taxAmount={tax}
                athItems={cart.map(it => ({ name: it.name, quantity: it.quantity, price: it.unitPrice }))}
                customerName={selectedClient ? `${selectedClient.name} ${selectedClient.lastName || ''}`.trim() : undefined}
                customerEmail={selectedClient?.email || undefined}
                initialMethod={initialPaymentMethod}
                methods={enabledMethods.map(m => ({ name: m.name, type: m.type, requiresReference: m.requiresReference, referenceLabel: m.referenceLabel, config: m.config }))}
                onFinalizeSale={handleFinalizeSale}
            />
            )}
            <ReceiptModal isOpen={!!lastReceipt} onClose={() => { setLastReceipt(null); setReprintMode(false); }} sale={lastReceipt} config={settings.receiptConfig} forceChoose={reprintMode} />

            <DrawerOpenModal isOpen={showDrawerOpen} onClose={() => setShowDrawerOpen(false)} onConfirm={handleConfirmDrawerOpen} />

            {/* Overlay del CAMBIO: número enorme, permanece hasta ESC (como el POS clásico). */}
            {changeOverlay !== null && (
                <div
                    className="fixed inset-0 z-[70] flex flex-col items-center justify-center bg-black/70 cursor-pointer"
                    onClick={() => setChangeOverlay(null)}
                    role="dialog"
                    aria-label={t('posx.cashier.change_overlay_title')}
                >
                    <p className="text-3xl sm:text-5xl font-semibold text-white/90 mb-4">{t('posx.cashier.change_overlay_title')}</p>
                    <p className="text-[24vw] sm:text-[16rem] leading-none font-extrabold text-green-400 tabular-nums drop-shadow-lg">${formatNumber(changeOverlay)}</p>
                    <p className="mt-8 text-xl sm:text-2xl text-white/80">{t('posx.cashier.change_overlay_dismiss')}</p>
                </div>
            )}

            {/* Venta rechazada por el backend (stock/turno/etc.): aviso claro y persistente. */}
            <Modal isOpen={!!saleError} onClose={() => setSaleError(null)} title={t('posx.cashier.sale_failed_title')} size="lg">
                <div className="space-y-4">
                    <div className="flex items-start gap-3">
                        <ExclamationTriangleIcon className="w-9 h-9 text-red-500 flex-shrink-0" />
                        <div className="flex-1 min-w-0">
                            <p className="text-base font-medium text-neutral-800 dark:text-neutral-100">{saleError?.message}</p>
                            {saleError?.code === 'INSUFFICIENT_STOCK' && (
                                <>
                                    {Array.isArray(saleError.details) && saleError.details.length > 0 && (
                                        <ul className="mt-2 text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-md p-2 space-y-0.5">
                                            {saleError.details.map((d: any, i: number) => (
                                                <li key={i} className="flex items-start justify-between gap-3">
                                                    <span className="min-w-0 break-words">{d.productName || d.productId}</span>
                                                    <span className="flex-shrink-0 whitespace-nowrap tabular-nums">pedido {d.requested} · disp. {d.available}</span>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                    <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">{t('posx.cashier.oversell_prompt')}</p>
                                </>
                            )}
                            {saleError?.code === 'CAJA_NOT_OPEN' && (
                                <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">{t('posx.cashier.caja_not_open_hint_1')}<strong>{t('posx.cashier.shift_of_register')}</strong>{t('posx.cashier.caja_not_open_hint_2')}</p>
                            )}
                        </div>
                    </div>
                    <p className="text-xs text-neutral-400">{t('posx.cashier.cart_kept_retry')}</p>
                    <div className="flex justify-end gap-2">
                        {saleError?.code === 'INSUFFICIENT_STOCK' && pendingSaleRetry && (
                            <button
                                onClick={() => {
                                    const retry = pendingSaleRetry;
                                    setSaleError(null);
                                    setPendingSaleRetry(null);
                                    // Reintenta la MISMA venta permitiendo stock negativo (sobreventa confirmada).
                                    if (retry) handleFinalizeSale(retry.payments, retry.changeDue, true);
                                }}
                                className="px-4 py-2 rounded-md text-sm font-semibold bg-amber-500 hover:bg-amber-600 text-white"
                            >
                                {t('posx.cashier.sell_anyway')}
                            </button>
                        )}
                        <button onClick={() => { setSaleError(null); setPendingSaleRetry(null); }} className={BUTTON_SECONDARY_SM_CLASSES}>{t('common.cancel')}</button>
                    </div>
                </div>
            </Modal>
            {currentUser && (
                <ReprintModal
                    isOpen={activeModal === 'reprint'}
                    onClose={() => setActiveModal(null)}
                    employeeId={currentUser.id}
                    onSelectReceipt={(rs) => { setActiveModal(null); setReprintMode(true); setLastReceipt(rs); }}
                />
            )}

            {/* Modificar Línea: cantidad, comentario, descuento, eliminar. */}
            <CartLineModal
                item={editingLineId ? cart.find(c => c.id === editingLineId) || null : null}
                onClose={() => setEditingLineId(null)}
                onQuantity={updateQuantity}
                onNote={updateItemNote}
                onDiscount={handleOpenDiscountModal}
                onDelete={(item) => { setEditingLineId(null); handleRequestItemDelete(item); }}
                onPriceChange={handleRequestPriceChange}
                priceNeedsPin={priceChangeNeedsPin}
            />

            {/* Precio manual: pide el precio al agregar un producto de servicio / "Solo Precio". */}
            <ManualPriceModal
                product={manualPriceProduct}
                onClose={() => setManualPriceProduct(null)}
                onConfirm={handleAddManualPrice}
            />

            {/* Artículo general: Enter con el buscador vacío. */}
            <GeneralItemModal
                isOpen={showGeneralItem}
                onClose={() => { setShowGeneralItem(false); productSearchRef.current?.focus(); }}
                onConfirm={handleAddGeneralItem}
                loading={addingGeneral}
            />

            {selectedCajaId && (
                <DailyCloseModal isOpen={activeModal === 'dailyClose'} onClose={() => setActiveModal(null)} cajaId={selectedCajaId} cajaName={currentCajaName} currentCashierName={operatorName} onClosed={() => handleEndShift()} onOpenHistory={() => setActiveModal('cajaHistory')} modern={variant === 'modern'} />
            )}

            {selectedCajaId && (
                <CajaHistoryModal isOpen={activeModal === 'cajaHistory'} onClose={() => setActiveModal(null)} cajaId={selectedCajaId} cajaName={currentCajaName} />
            )}

            {variant === 'modern'
                ? <ModernPunchModal isOpen={activeModal === 'punch'} onClose={() => setActiveModal(null)} />
                : <PunchModal isOpen={activeModal === 'punch'} onClose={() => setActiveModal(null)} />}

            {/* Selector de variación (productos con variaciones) */}
            <Modal isOpen={!!variationProduct} onClose={() => setVariationProduct(null)} title={t('posx.cashier.choose_variation_title', { name: variationProduct?.name || '' })} size="md">
                <div className="space-y-3">
                    <p className="text-sm text-neutral-500 dark:text-neutral-400">{t('posx.cashier.choose_base_or_variation')}</p>

                    {/* Producto base (sin variación) */}
                    <button
                        onClick={handleSelectBase}
                        className="w-full flex items-center justify-between p-3 border-2 border-primary/40 bg-primary/5 rounded-md hover:bg-primary/10 hover:border-primary text-left transition-colors"
                    >
                        <span className="font-semibold text-neutral-800 dark:text-neutral-100">
                            {variationProduct?.name}
                            <span className="text-xs font-normal text-neutral-500 ml-1">{t('posx.cashier.base_product')}</span>
                        </span>
                        <span className="font-semibold text-primary">${formatNumber((Number(variationProduct?.unitPrice) || 0))}</span>
                    </button>

                    {(variationProduct?.variations?.length ?? 0) > 0 && (
                        <div className="flex items-center gap-2 text-xs text-neutral-400">
                            <span className="flex-1 border-t border-neutral-200 dark:border-neutral-700" />
                            {t('posx.cashier.variations')}
                            <span className="flex-1 border-t border-neutral-200 dark:border-neutral-700" />
                        </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[55vh] overflow-y-auto">
                        {(variationProduct?.variations || []).map(v => (
                            <button
                                key={v.id}
                                onClick={() => handleSelectVariation(v)}
                                className="flex items-center justify-between p-3 border border-neutral-300 dark:border-neutral-600 rounded-md hover:bg-primary/5 hover:border-primary text-left transition-colors"
                            >
                                <span className="font-medium text-neutral-800 dark:text-neutral-100">
                                    {v.name}{v.sku ? <span className="text-xs text-neutral-400 ml-1">({v.sku})</span> : null}
                                </span>
                                <span className="font-semibold text-primary">${formatNumber((Number(v.unitPrice) || 0))}</span>
                            </button>
                        ))}
                    </div>
                </div>
            </Modal>
            {showScanCamera && (
                <Suspense fallback={null}>
                    <CameraScanModal isOpen={showScanCamera} onClose={() => setShowScanCamera(false)} onDetected={handleCameraScan} title={t('posx.cashier.scan_product')} />
                </Suspense>
            )}
            <POSActionAuthModal
                isOpen={activeModal === 'emergencyAuth'}
                onClose={() => setActiveModal(null)}
                onConfirm={c.handleConfirmEmergencyToggle}
                title={currentUser?.isEmergencyOrderActive ? 'Apagar Modo Emergencia' : 'Activar Modo Emergencia'}
                message={currentUser?.isEmergencyOrderActive ? 'Para apagar el Modo Emergencia (exención de IVU) se necesita el PIN del gerente.' : 'Para activar el Modo Emergencia (exención de IVU) se necesita el PIN del gerente.'}
            />
            <POSActionAuthModal isOpen={activeModal === 'deleteItemAuth'} onClose={() => { setActiveModal(null); setItemToDelete(null); }} onConfirm={handleConfirmItemDelete} title={t('posx.cashier.confirm_delete')} message={t('posx.cashier.confirm_delete_msg')} />
            <POSActionAuthModal
                isOpen={activeModal === 'priceAuth'}
                onClose={() => { setActiveModal(null); setPendingPrice(null); }}
                onConfirm={handleConfirmPriceChange}
                title="Autorizar cambio de precio"
                message={pendingPrice ? `Para cambiar el precio a $${formatNumber(pendingPrice.price)} se necesita el PIN del gerente.` : ''}
            />
            {selectedCajaId && (
                <EndShiftModal
                    isOpen={activeModal === 'endShift'}
                    onClose={() => setActiveModal(null)}
                    cajaId={selectedCajaId}
                    onClosed={() => handleEndShift()}
                />
            )}
            {selectedCajaId && (
                variant === 'modern' ? (
                <ModernPayoutModal
                    isOpen={activeModal === 'payout'}
                    onClose={() => setActiveModal(null)}
                    cajaId={selectedCajaId}
                    cashInDrawer={shiftReportData.expectedCash}
                    recordedBy={(operator ? operatorName : `${currentUser?.name || ''} ${(currentUser as any)?.lastName || ''}`.trim()) || 'Cajero'}
                    onRecorded={(mov) => handleAddPayout(mov.amount, mov.reason)}
                />
                ) : (
                <PayoutModal
                    isOpen={activeModal === 'payout'}
                    onClose={() => setActiveModal(null)}
                    cajaId={selectedCajaId}
                    currentCashInDrawer={shiftReportData.expectedCash}
                    onRecorded={(mov) => handleAddPayout(mov.amount, mov.reason)}
                />
                )
            )}
            {variant === 'modern' ? (() => {
                const line = discountTarget && discountTarget !== 'general' ? cart.find(it => it.id === discountTarget) : undefined;
                const isGen = !selectedClient || !!selectedClient.isDefault || selectedClient.id === DEFAULT_CLIENT_ID;
                const n = cart.reduce((a, it) => a + it.quantity, 0);
                return (
                    <ModernDiscountModal
                        isOpen={activeModal === 'discountAuth'}
                        onClose={() => setActiveModal(null)}
                        mode={line ? 'line' : 'order'}
                        label={line ? line.name : `${isGen ? 'Visitante' : clientDocName(selectedClient!)} · ${n} artículo${n === 1 ? '' : 's'}`}
                        base={line ? line.unitPrice : subtotal}
                        quantity={line?.quantity}
                        orderTotal={total + globalDiscountAmount * (subtotal > 0 ? total / Math.max(0.01, subtotal - globalDiscountAmount) : 1)}
                        current={line ? (line.discount || null) : generalDiscount}
                        onApply={handleApplyDiscount}
                        onRemove={() => {
                            if (line) setCart(prev => prev.map(it => it.id === line.id ? { ...it, discount: undefined } : it));
                            else setGeneralDiscount(null);
                            setDiscountTarget(null);
                        }}
                    />
                );
            })() : (
            <DiscountAuthModal
                isOpen={activeModal === 'discountAuth'}
                onClose={() => setActiveModal(null)}
                onApply={handleApplyDiscount}
                currentDiscount={currentDiscountForModal}
                baseAmount={discountTarget === 'general' ? subtotal : cart.find(c => c.id === discountTarget)?.unitPrice}
            />
            )}
            <ReturnModal isOpen={activeModal === 'return'} onClose={() => setActiveModal(null)} onProcessReturn={handleProcessReturnFromModal} methods={enabledMethods.map(m => m.name)} modern={variant === 'modern'} cajaId={selectedCajaId || null} receiptPrefix={(settings as any)?.receiptConfig?.receiptPrefix || ''} />
            <ConfirmationModal
                isOpen={showCartReplaceConfirm}
                onClose={() => { setPendingCartItems(null); setShowCartReplaceConfirm(false); }}
                onConfirm={confirmCartReplace}
                title={t('posx.cashier.replace_cart_title')}
                message={t('posx.cashier.replace_cart_estimates_msg')}
                confirmButtonText={t('posx.cashier.yes_replace')}
            />
            <ConfirmationModal
                isOpen={showEstimateReplaceConfirm}
                onClose={() => { setPendingEstimateData(null); setShowEstimateReplaceConfirm(false); }}
                onConfirm={confirmEstimateReplace}
                title={t('posx.cashier.replace_cart_title')}
                message={t('posx.cashier.replace_cart_estimate_items_msg')}
                confirmButtonText={t('posx.cashier.yes_replace')}
            />
        </>
    );
};

/** Caja clásica (el modelo de siempre). */
export const POSCashierPage: React.FC = () => {
    const c = useCashierController();
    const {
        navigate,
        t,
        settings,
        products,
        getProductsWithStockForBranch,
        branches,
        cajas,
        clients,
        addSale,
        heldCarts,
        holdCurrentCart,
        recallCart,
        deleteHeldCart,
        estimates,
        addLayaway,
        setEstimates,
        addEstimate,
        sales,
        setSales,
        employees,
        getBranchById,
        cajasLoaded,
        currentUser,
        login,
        logout,
        toggleUserEmergencyOrderMode,
        productSearchRef,
        quantityInput,
        setQuantityInput,
        quantityInputRef,
        pendingQtyRef,
        showScanCamera,
        setShowScanCamera,
        lastReceipt,
        setLastReceipt,
        reprintMode,
        setReprintMode,
        changeOverlay,
        setChangeOverlay,
        showDrawerOpen,
        setShowDrawerOpen,
        saleError,
        setSaleError,
        pendingSaleRetry,
        setPendingSaleRetry,
        editingLineId,
        setEditingLineId,
        paymentDone,
        setPaymentDone,
        finalizing,
        setFinalizing,
        finalizingRef,
        lastSaleSummary,
        setLastSaleSummary,
        showGeneralItem,
        setShowGeneralItem,
        addingGeneral,
        setAddingGeneral,
        generalItemRef,
        cartEstimateIds,
        setCartEstimateIds,
        pendingEstimateIdsRef,
        pendingPrice,
        setPendingPrice,
        manualPriceProduct,
        setManualPriceProduct,
        paymentShortcutRef,
        operator,
        setOperator,
        operatorName,
        operatorUserId,
        isPosAuthenticated,
        setIsPosAuthenticated,
        currentSession,
        setCurrentSession,
        shiftState,
        cart,
        setCart,
        deliveryDraft,
        setDeliveryDraft,
        deliveryModalOpen,
        setDeliveryModalOpen,
        deliveryAskedRef,
        selectedClient,
        setSelectedClient,
        findDefaultClient,
        selectedBranchId,
        setSelectedBranchId,
        selectedCajaId,
        setSelectedCajaId,
        enabledMethods,
        cajaInitialized,
        setCajaInitialized,
        showCreateCaja,
        setShowCreateCaja,
        selectedProjectId,
        setSelectedProjectId,
        posError,
        setPosError,
        generalDiscount,
        setGeneralDiscount,
        activeModal,
        setActiveModal,
        variationProduct,
        setVariationProduct,
        initialPaymentMethod,
        setInitialPaymentMethod,
        pendingCartItems,
        setPendingCartItems,
        showCartReplaceConfirm,
        setShowCartReplaceConfirm,
        pendingEstimateData,
        setPendingEstimateData,
        showEstimateReplaceConfirm,
        setShowEstimateReplaceConfirm,
        discountTarget,
        setDiscountTarget,
        posUsers,
        clientProjects,
        setClientProjects,
        currentDiscountForModal,
        refreshCurrentSession,
        handleInitialAuth,
        handleShiftOpened,
        handleSwitchUser,
        handleSwitchUserWithPin,
        clearOperator,
        selectableBranches,
        cajasInSelectedBranch,
        chooseCaja,
        chooseBranch,
        subtotal,
        globalDiscountAmount,
        tax,
        taxState,
        taxMunicipal,
        taxReduced,
        total,
        autoLoadedProjectRef,
        loadingProjectResources,
        setLoadingProjectResources,
        selectedProject,
        projectResourceCount,
        loadProjectResources,
        handleSelectProject,
        handleAddGeneralItem,
        addResolvedToCart,
        addProductToCart,
        handleAddManualPrice,
        handleSelectVariation,
        handleSelectBase,
        searchProductsRemote,
        handleCameraScan,
        updateQuantity,
        removeCartItem,
        bundleMissingCount,
        restoreBundle,
        requestRemoveBundle,
        updateItemNote,
        itemToDelete,
        setItemToDelete,
        handleRequestItemDelete,
        handleConfirmItemDelete,
        priceChangeNeedsPin,
        handleRequestPriceChange,
        handleConfirmPriceChange,
        handleOpenDiscountModal,
        handleApplyDiscount,
        clearCart,
        handleOpenPaymentModal,
        creditLimitExceeded,
        handleFinalizeSale,
        handleOpenDrawer,
        handleConfirmDrawerOpen,
        handleRecallCart,
        handleLoadEstimatesToCart,
        confirmCartReplace,
        confirmEstimateReplace,
        handleCreateEstimateFromCart,
        handleAddPayout,
        shiftReportData,
        handleEndShift,
        handleProcessReturnFromModal,
        isShiftActive,
        shiftHoursOpen,
        shiftTooLong,
        currentCajaName,
        isCurrentCajaExternal,
        currentCajaColor,
        isCurrentCajaApplyIVU,
        actionButtons,
    } = c;

    // Pantallas previas (acceso / abrir turno), comunes a todos los modelos de caja.
    const gate = renderCashierGate(c);
    if (gate) return gate;

    return (
        <div className="flex flex-col h-screen bg-gray-100 dark:bg-neutral-900 font-sans">
            <header className="flex items-center justify-between px-2 sm:px-4 py-1 flex-shrink-0 shadow-md" style={{ backgroundColor: isCurrentCajaExternal ? '#D97706' : currentCajaColor }}>
                <div className="flex items-center space-x-2 sm:space-x-3">
                    <KeyIcon className="w-6 h-6 sm:w-8 sm:h-8 text-white opacity-75" />
                    <div className="max-w-[140px] sm:max-w-none">
                        <h1 className="text-sm sm:text-lg font-bold text-white leading-tight truncate">{t('pos.title')} ({currentCajaName})</h1>
                        <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                            {selectableBranches.length > 1 ? (
                                <select value={selectedBranchId} onChange={e => chooseBranch(e.target.value)} title={t('posx.cashier.branch') || 'Sucursal'}
                                    className="bg-white/15 text-white text-[10px] sm:text-xs rounded px-1.5 py-0.5 border border-white/30 focus:outline-none max-w-[120px] cursor-pointer">
                                    {selectableBranches.map(b => <option key={b.id} value={b.id} className="text-neutral-800">{b.name}</option>)}
                                </select>
                            ) : (
                                <span className="text-[10px] sm:text-sm text-white/90 truncate">{getBranchById?.(selectedBranchId)?.name || t('posx.cashier.central_branch')}</span>
                            )}
                            {cajasInSelectedBranch.length > 1 && (
                                <select value={selectedCajaId} onChange={e => chooseCaja(e.target.value)} title={t('posx.cashier.register') || 'Caja'}
                                    className="bg-white/15 text-white text-[10px] sm:text-xs rounded px-1.5 py-0.5 border border-white/30 focus:outline-none max-w-[120px] cursor-pointer">
                                    {cajasInSelectedBranch.map(c => <option key={c.id} value={c.id} className="text-neutral-800">{c.name}</option>)}
                                </select>
                            )}
                            {isCurrentCajaExternal && <span className="px-1 py-0.5 bg-black/20 rounded text-[8px] font-bold border border-white/30 text-white">{t('posx.cashier.external_badge')}</span>}
                        </div>
                    </div>
                </div>

                <div className="flex items-center space-x-2 sm:space-x-6">
                    <div className="hidden xs:block">
                        <LiveClock />
                    </div>

                    {/* Ponche de empleado: a la izquierda del bloque del usuario, junto al divisor. */}
                    <button
                        onClick={() => setActiveModal('punch')}
                        title={t('posx.cashier.employee_punch_f9')}
                        className="bg-[#455A64] hover:bg-[#37474F] text-white font-bold py-1 px-1.5 sm:py-2 sm:px-4 rounded-md flex items-center space-x-1 sm:space-x-2 text-[9px] sm:text-sm shadow-sm transition-all active:scale-95"
                    >
                        <UserKeyIcon className="w-3.5 h-3.5 sm:w-5 sm:h-5" />
                        <span className="hidden sm:inline">{t('posx.cashier.punch')}</span>
                        <span className="border border-white/60 rounded px-1 py-0.5 text-[8px] sm:text-[10px] font-bold leading-none">F9</span>
                    </button>

                    {/* Configuración rápida: tema (claro/oscuro) e idioma. */}
                    <QuickSettingsButton buttonClassName="bg-[#455A64] hover:bg-[#37474F] text-white p-1.5 sm:p-2 rounded-md shadow-sm transition-all active:scale-95 flex items-center" />

                    <div className="flex items-center space-x-2 sm:space-x-3 border-l border-white/20 pl-2 sm:pl-6">
                        <div className="text-right hidden lg:block">
                            <p className="text-[10px] uppercase tracking-wider text-white/70 font-bold leading-none mb-1">{t('posx.cashier.cashier')}</p>
                            <p className="text-sm font-bold text-white leading-tight">{operator ? operatorName : currentUser?.name}</p>
                            {operator && (
                                <button onClick={clearOperator} className="text-[9px] text-white/60 hover:text-white underline leading-none">{t('posx.cashier.operator_clear')}</button>
                            )}
                        </div>
                        <div className="relative">
                            <img 
                                src={currentUser?.profilePictureUrl || `https://ui-avatars.com/api/?name=${currentUser?.name}+${currentUser?.lastName}&background=0D9488&color=fff`} 
                                alt="User" 
                                className="w-8 h-8 sm:w-10 sm:h-10 rounded-full border-2 border-white/50 object-cover shadow-sm"
                                referrerPolicy="no-referrer"
                            />
                            <div className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-green-500 border-2 border-[#00897B] rounded-full"></div>
                        </div>
                    </div>

                    {(() => {
                        const on = !!currentUser?.isEmergencyOrderActive;
                        const isMgr = currentUser?.role === UserRole.MANAGER;
                        return (
                            <button
                                onClick={isMgr ? () => setActiveModal('emergencyAuth') : undefined}
                                disabled={!isMgr}
                                title={isMgr ? 'Activar/desactivar Modo Emergencia (exención de IVU)' : `Modo Emergencia ${on ? 'ACTIVO' : 'apagado'} (lo cambia el gerente)`}
                                className={`${on ? 'bg-red-600 hover:bg-red-700 animate-pulse' : 'bg-[#F9A825] hover:bg-amber-600'} text-white font-bold py-1 px-1.5 sm:py-2 sm:px-4 rounded-md flex items-center space-x-1 sm:space-x-2 text-[9px] sm:text-sm shadow-sm transition-all active:scale-95 ${!isMgr ? 'cursor-default' : ''}`}
                            >
                                <ExclamationTriangleIcon className="w-3.5 h-3.5 sm:w-5 sm:h-5" />
                                <span className="hidden sm:inline">{t('pos.emergency_mode')}: {on ? 'ON' : 'OFF'}</span>
                                <span className="sm:hidden">{on ? 'ON' : 'OFF'}</span>
                            </button>
                        );
                    })()}

                    {/* Salir / Cerrar turno: a la derecha del Modo Emergencia. */}
                    <button
                        onClick={currentUser?.role === UserRole.MANAGER ? () => navigate('/') : () => setActiveModal('endShift')}
                        title={currentUser?.role === UserRole.MANAGER ? t('posx.cashier.exit') : t('posx.cashier.close_shift')}
                        className="bg-[#B71C1C] hover:bg-red-800 text-white font-bold py-1 px-1.5 sm:py-2 sm:px-4 rounded-md flex items-center space-x-1 sm:space-x-2 text-[9px] sm:text-sm shadow-sm transition-all active:scale-95"
                    >
                        <ExitIcon className="w-3.5 h-3.5 sm:w-5 sm:h-5" />
                        <span className="hidden sm:inline">{currentUser?.role === UserRole.MANAGER ? t('posx.cashier.exit') : t('pos.close_shift')}</span>
                    </button>
                </div>
            </header>

            <nav className="bg-gray-200 dark:bg-neutral-700 p-1 sm:p-1.5 grid grid-cols-5 sm:flex sm:items-stretch gap-1 sm:gap-1.5 flex-shrink-0 shadow-sm w-full">
                {actionButtons.map(btn => <ActionButton key={btn.text} {...btn} />)}
            </nav>

            {shiftTooLong && (
                <div className="bg-amber-100 dark:bg-amber-900/30 border-y border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200 px-3 py-2 flex items-center justify-between gap-3 text-sm flex-shrink-0">
                    <span>⚠️ Este turno lleva <strong>{Math.floor(shiftHoursOpen / 24) >= 1 ? `${Math.floor(shiftHoursOpen / 24)} día(s)` : `${Math.floor(shiftHoursOpen)} h`}</strong> abierto. Ciérralo para cuadrar la caja y no mezclar ventas de días distintos.</span>
                    <button onClick={() => setActiveModal('dailyClose')} className="flex-shrink-0 bg-amber-600 hover:bg-amber-700 text-white font-semibold py-1.5 px-3 rounded-md text-xs whitespace-nowrap">Cerrar turno (F7)</button>
                </div>
            )}

            <main className="flex-grow p-3 overflow-hidden">
                <div className="bg-white dark:bg-neutral-800 h-full rounded-lg shadow-lg flex flex-col text-neutral-800 dark:text-neutral-100">
                    <div className="p-3 border-b dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/50">
                        {!selectedClient ? (
                             <div className="flex items-center justify-center">
                                <button onClick={() => setActiveModal('clientSearch')} className="flex items-center justify-center w-full py-2 px-4 border-2 border-primary bg-primary/5 rounded-md text-primary hover:bg-primary/10 transition-colors text-lg font-medium">
                                    <UserPlusIcon className="w-6 h-6 mr-2" /> {t('pos.client_search')}
                                </button>
                            </div>
                        ) : (
                            <div>
                                <div className="flex justify-between items-start">
                                    <div>
                                        <p className="font-bold text-xl text-primary">{selectedClient.name} {selectedClient.lastName}</p>
                                        <p className="text-base text-neutral-500">{selectedClient.email} | {selectedClient.phone}</p>
                                        {selectedClient.companyName && <p className="text-base text-neutral-500">{selectedClient.companyName}</p>}
                                        {(settings.loyaltyPointsPerDollar ?? 0) > 0 && (
                                            <p className="text-sm font-semibold text-amber-600 dark:text-amber-400 mt-0.5">
                                                ⭐ {selectedClient.loyaltyPoints ?? 0} {t('posx.cashier.points')}{selectedClient.loyaltyLevel ? ` · ${selectedClient.loyaltyLevel}` : ''}
                                            </p>
                                        )}
                                    </div>
                                    <div className="flex space-x-2 flex-shrink-0">
                                        {/* Caja 6: el menú "Opciones de cliente" (Pagar cuenta / Ver estado de cuenta)
                                            se quitó del cajero por pedido del usuario. Esas acciones siguen disponibles
                                            desde la cuenta del cliente en el módulo de Clientes. */}
                                        <button onClick={() => setActiveModal('clientSearch')} title={t('posx.cashier.shortcut', { key: 'U' })} className="inline-flex items-center gap-2 text-base font-semibold py-2.5 px-5 rounded-lg shadow-sm bg-blue-100 text-blue-800 hover:bg-blue-200 dark:bg-blue-900/50 dark:text-blue-300 dark:hover:bg-blue-900 border border-blue-300/60 dark:border-blue-700">{t('posx.cashier.change')} <span className="border border-blue-400/60 rounded px-1.5 text-xs font-bold leading-none">U</span></button>
                                        <button onClick={() => { setSelectedClient(null); setSelectedProjectId(null); setPosError(null); }} className="text-base font-semibold py-2.5 px-5 rounded-lg shadow-sm bg-red-100 text-red-800 hover:bg-red-200 dark:bg-red-900/50 dark:text-red-300 dark:hover:bg-red-900 border border-red-300/60 dark:border-red-700">{t('posx.cashier.remove')}</button>
                                    </div>
                                </div>
                                <div className="mt-2">
                                    <label className="flex items-center text-xs sm:text-sm font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                                        <BriefcaseIcon className="w-3 h-3 sm:w-4 sm:h-4 mr-1.5" /> {t('posx.cashier.associate_project')}
                                    </label>
                                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                                        <select value={selectedProjectId || ''} onChange={(e) => handleSelectProject(e.target.value || null)} className="flex-grow text-sm sm:text-base px-3 py-1.5 sm:py-2 border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-700 rounded-md shadow-sm focus:ring-primary focus:border-primary">
                                            <option value="">{t('posx.cashier.general_sale_no_project')}</option>
                                            {clientProjects.map(proj => (<option key={proj.id} value={proj.id}>{proj.name}</option>))}
                                        </select>
                                        {selectedProjectId && projectResourceCount > 0 && (
                                            <button type="button" disabled={loadingProjectResources} onClick={() => { autoLoadedProjectRef.current = selectedProjectId; loadProjectResources(selectedProjectId); }} className={`${BUTTON_SECONDARY_SM_CLASSES} flex-shrink-0 disabled:opacity-60`} title={t('posx.cashier.load_project_resources_title')}>
                                                {t('posx.cashier.load_project_resources', { count: projectResourceCount })}
                                            </button>
                                        )}
                                        <button type="button" onClick={() => setActiveModal('createProject')} className="flex items-center justify-center flex-shrink-0 bg-green-600 hover:bg-green-700 text-white font-semibold text-xs sm:text-base py-1.5 sm:py-2 px-3 sm:px-3.5 rounded-md shadow-sm transition-colors duration-150 focus:outline-none focus:ring-1 focus:ring-green-400 dark:focus:ring-offset-neutral-800" title={t('posx.cashier.new_project_title')}>
                                            <PlusIcon className="w-3 h-3 sm:w-4 sm:h-4 mr-1.5"/> {t('pos.new_project')}
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                    <div className="p-3 border-b dark:border-neutral-700">
                        <div className="flex items-center gap-2">
                            <input
                                ref={quantityInputRef}
                                type="number"
                                min="1"
                                inputMode="numeric"
                                value={quantityInput}
                                onChange={(e) => { const v = e.target.value.replace(/[^\d]/g, ''); setQuantityInput(v === '0' ? '1' : v); }}
                                onFocus={(e) => e.currentTarget.select()}
                                onBlur={() => { if (!quantityInput || quantityInput === '0') setQuantityInput('1'); }}
                                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'ArrowRight') { e.preventDefault(); productSearchRef.current?.focus(); } }}
                                disabled={!isShiftActive}
                                title={t('posx.cashier.qty_hint')}
                                aria-label={t('posx.cashier.qty_hint')}
                                className="flex-shrink-0 w-16 sm:w-20 h-12 text-center text-lg font-bold border border-neutral-400 dark:border-neutral-600 rounded-md bg-white dark:bg-neutral-700 text-neutral-900 dark:text-white focus:ring-blue-500 focus:border-blue-500 disabled:opacity-40"
                            />
                            <div className="flex-grow min-w-0">
                                <ProductAutocomplete
                                    onProductSelect={(p) => addProductToCart(p, Math.max(1, parseInt(quantityInput, 10) || 1))}
                                    inputRef={productSearchRef}
                                    onRemoteSearch={searchProductsRemote}
                                    onEmptyArrowLeft={() => quantityInputRef.current?.focus()}
                                    onEmptyEnter={() => { if (isShiftActive && !activeModal) setShowGeneralItem(true); }}
                                    disabled={!isShiftActive}
                                    autoFocus
                                    placeholder={t('posx.cashier.product_search_placeholder')}
                                />
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowScanCamera(true)}
                                disabled={!isShiftActive}
                                title={t('posx.cashier.scan_with_camera')}
                                aria-label={t('posx.cashier.scan_with_camera')}
                                className="flex-shrink-0 h-12 w-11 flex items-center justify-center rounded-md border border-neutral-300 dark:border-neutral-600 text-neutral-500 dark:text-neutral-400 hover:text-primary hover:border-primary disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                                <CameraIcon className="w-5 h-5" />
                            </button>
                        </div>
                    </div>
                    <div className="flex-grow overflow-y-auto">
                        {cart.length === 0 ? (
                            <div className="flex flex-col items-center justify-center h-full gap-4 p-4">
                                <p className="text-neutral-400 dark:text-neutral-500">{t('pos.empty_cart')}</p>
                            </div>
                        ) : (
                            <div className="divide-y divide-gray-200 dark:divide-neutral-700">
                                {cart.map((item, idx) => (
                                    <React.Fragment key={item.id}>
                                    {isBundleGroupStart(cart, idx) && (
                                        <BundleCartHeader cart={cart} bundleKey={item.bundleKey!} missing={bundleMissingCount(item.bundleKey!)}
                                            onRestore={() => restoreBundle(item.bundleKey!)} onRemove={() => requestRemoveBundle(item.bundleKey!)} />
                                    )}
                                    <div className={`flex flex-col sm:grid sm:grid-cols-12 items-start sm:items-center p-2 sm:p-3 gap-2 sm:gap-3 ${item.bundleKey ? 'border-l-4 border-violet-200 dark:border-violet-800' : ''}`}>
                                        <div
                                            className="flex w-full sm:col-span-6 items-center gap-3 cursor-pointer"
                                            onClick={() => setEditingLineId(item.id)}
                                            role="button"
                                            title={t('posx.cashier.edit_line')}
                                        >
                                            <div className="flex-shrink-0">
                                                <img
                                                    src={thumbUrl(item.imageUrl || logo, 64)} loading="lazy" decoding="async"
                                                    alt={item.name}
                                                    className="w-12 h-12 sm:w-16 sm:h-16 object-cover rounded-md shadow-sm"
                                                />
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <p className="font-semibold leading-tight text-sm sm:text-base truncate">{item.name}</p>
                                                <p className="text-[10px] sm:text-xs text-neutral-500 dark:text-neutral-400 truncate">{t('posx.cashier.ref')}: {item.skus?.[0] || 'N/A'}</p>
                                                {item.note && <p className="text-[10px] sm:text-xs text-primary italic truncate">📝 {item.note}</p>}
                                                
                                                <div className="flex items-center flex-wrap gap-1.5 mt-0.5">
                                                    {item.discount ? (
                                                        <>
                                                            <span className="text-xs text-gray-400 line-through">${formatNumber(item.unitPrice)}</span>
                                                            <span className="text-sm sm:text-base font-bold text-neutral-800 dark:text-neutral-100">
                                                                ${formatNumber(item.discount.type === 'percentage' 
                                                                    ? item.unitPrice * (1 - item.discount.value / 100) 
                                                                    : item.unitPrice - item.discount.value)}
                                                            </span>
                                                            <span className="text-[10px] font-bold px-1 py-0.5 rounded bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300 border border-green-200 dark:border-green-700 whitespace-nowrap">
                                                                -{item.discount.type === 'percentage' ? `${item.discount.value}%` : `$${formatNumber(item.discount.value)}`}
                                                            </span>
                                                        </>
                                                    ) : (
                                                        <span className="text-xs sm:text-base text-neutral-500">${formatNumber(item.unitPrice)} /{(item as any).saleUnit || 'u'}{item.priceOverride && <span className="ml-1 text-[10px] font-semibold text-amber-600 dark:text-amber-400" title={`Precio original $${formatNumber(item.priceOverride.originalPrice)} · autorizó ${item.priceOverride.authorizedBy}`}>· precio cambiado</span>}</span>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                        
                                        <div className="flex w-full sm:col-span-6 items-center justify-between sm:justify-end gap-3">
                                            <div className="flex items-center">
                                                <input
                                                    type="number"
                                                    min={1}
                                                    value={item.quantity}
                                                    onChange={e => updateQuantity(item.id, parseInt(e.target.value) || 1)}
                                                    onFocus={e => e.currentTarget.select()}
                                                    className="w-16 sm:w-20 text-center text-base sm:text-xl font-semibold bg-gray-100 dark:bg-neutral-900 rounded-lg border border-gray-300 dark:border-neutral-600 p-1 sm:p-2 focus:ring-primary focus:border-primary"
                                                    aria-label={t('posx.cashier.quantity_for', { name: item.name })}
                                                />
                                            </div>
                                            <div className="text-right font-semibold text-base sm:text-lg min-w-[80px]">
                                                ${formatNumber(( (item.discount 
                                                    ? (item.discount.type === 'percentage' ? item.unitPrice * (1 - item.discount.value/100) : item.unitPrice - item.discount.value) 
                                                    : item.unitPrice) * item.quantity))}
                                            </div>
                                            <div className="flex items-center justify-end gap-x-0.5 sm:gap-x-1">
                                                <button 
                                                    onClick={() => handleOpenDiscountModal(item.id)} 
                                                    className="p-1.5 sm:p-2 rounded-full text-blue-500 hover:text-blue-700 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors" 
                                                    title={t('posx.cashier.apply_edit_discount')}
                                                >
                                                    <TagIcon className="w-5 h-5 sm:w-6 sm:h-6" />
                                                </button>
                                                <button 
                                                    onClick={() => handleRequestItemDelete(item)} 
                                                    className="p-1.5 sm:p-2 rounded-full text-red-500 hover:text-red-700 hover:bg-red-100 dark:hover:bg-red-900/50 transition-colors" 
                                                    title={t('posx.cashier.remove_product')}
                                                >
                                                    <TrashIconMini className="w-5 h-5 sm:w-6 sm:h-6" />
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                    </React.Fragment>
                                ))}
                            </div>
                        )}
                    </div>
                    <div className="p-4 border-t dark:border-neutral-700 mt-auto text-right space-y-1">
                        <div className="flex justify-between items-center pb-2">
                            <button 
                                onClick={() => handleOpenDiscountModal('general')} 
                                className={`flex items-center px-3 py-1.5 rounded-md transition-colors ${generalDiscount 
                                    ? 'bg-orange-100 text-orange-800 hover:bg-orange-200 border border-orange-200' 
                                    : 'text-blue-600 hover:bg-blue-50'}`}
                            >
                                <TagIcon className="w-4 h-4 mr-2" />
                                {generalDiscount ? (
                                    <span className="font-semibold">
                                        {t('posx.cashier.general_discount_active')}: {generalDiscount.type === 'percentage' ? `${generalDiscount.value}%` : `$${generalDiscount.value}`}
                                        <span className="ml-2 text-xs opacity-75">{t('posx.cashier.click_to_edit')}</span>
                                    </span>
                                ) : (
                                    t('posx.cashier.apply_general_discount')
                                )}
                            </button>
                            <div className="flex justify-end items-center gap-2 sm:gap-4 text-sm sm:text-lg">
                                <span className="text-neutral-500">{t('pos.subtotal')}:</span>
                                <span className="font-medium w-24 sm:w-32">${formatNumber(subtotal)}</span>
                            </div>
                        </div>
                        
                        {globalDiscountAmount > 0 && (
                            <div className="flex justify-end items-center gap-2 sm:gap-4 text-sm sm:text-lg text-red-600 dark:text-red-400">
                                <span>{t('posx.cashier.global_discount')}:</span>
                                <span className="font-medium w-24 sm:w-32">-${formatNumber(globalDiscountAmount)}</span>
                            </div>
                        )}

                        {settings.taxBreakdownEnabled ? (
                            <>
                                {taxState > 0 && (
                                    <div className="flex justify-end items-center gap-2 sm:gap-4 text-sm sm:text-lg">
                                        <span className="text-neutral-500">{t('posx.cashier.sut_state')}:</span>
                                        <span className="font-medium w-24 sm:w-32">${formatNumber(taxState)}</span>
                                    </div>
                                )}
                                {taxMunicipal > 0 && (
                                    <div className="flex justify-end items-center gap-2 sm:gap-4 text-sm sm:text-lg">
                                        <span className="text-neutral-500">{t('posx.cashier.sut_municipal')}:</span>
                                        <span className="font-medium w-24 sm:w-32">${formatNumber(taxMunicipal)}</span>
                                    </div>
                                )}
                                {taxReduced > 0 && (
                                    <div className="flex justify-end items-center gap-2 sm:gap-4 text-sm sm:text-lg">
                                        <span className="text-neutral-500">{t('posx.cashier.sut_reduced')}:</span>
                                        <span className="font-medium w-24 sm:w-32">${formatNumber(taxReduced)}</span>
                                    </div>
                                )}
                                {/* Si no se cobró IVU (caja sin IVU o todo exento), mostrarlo igual en $0.00. */}
                                {taxState <= 0 && taxMunicipal <= 0 && taxReduced <= 0 && (
                                    <div className="flex justify-end items-center gap-2 sm:gap-4 text-sm sm:text-lg">
                                        <span className="text-neutral-500">{t('pos.tax')}: {!isCurrentCajaApplyIVU && <span className="text-xs text-amber-600 dark:text-amber-400">(Exento)</span>}</span>
                                        <span className="font-medium w-24 sm:w-32">$0.00</span>
                                    </div>
                                )}
                            </>
                        ) : (
                            <div className="flex justify-end items-center gap-2 sm:gap-4 text-sm sm:text-lg">
                                <span className="text-neutral-500">{t('pos.tax')}: {tax <= 0 && !isCurrentCajaApplyIVU && <span className="text-xs text-amber-600 dark:text-amber-400">(Exento)</span>}</span>
                                <span className="font-medium w-24 sm:w-32">${formatNumber(tax)}</span>
                            </div>
                        )}
                        <div className="flex justify-end items-center gap-2 sm:gap-4 text-lg sm:text-2xl font-bold pt-2 border-t dark:border-neutral-600">
                            <span className="text-[#00897B]">{t('pos.total')}:</span>
                            <span className="w-24 sm:w-32 text-[#00897B]">${formatNumber(total)}</span>
                        </div>
                    </div>
                </div>
            </main>
            {deliveryDraft && cart.length > 0 && (
                <div className="flex-shrink-0 flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5 bg-teal-50 dark:bg-teal-900/30 border-t border-teal-200 dark:border-teal-800 text-sm text-teal-800 dark:text-teal-200">
                    <TruckIcon className="w-4 h-4" />
                    <span className="font-semibold">Venta para entrega</span>
                    <span>{deliveryDraft.scheduledDate ? new Date(`${deliveryDraft.scheduledDate}T12:00:00Z`).toLocaleDateString('es', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : 'Sin fecha'}{deliveryDraft.timeWindow ? ` · ${deliveryDraft.timeWindow}` : ''}</span>
                    <span className="truncate max-w-[40ch]">{deliveryAddress(deliveryDraft as any)}</span>
                    <button type="button" onClick={() => setDeliveryModalOpen(true)} className="underline">Editar</button>
                    <button type="button" onClick={() => c.applyDeliveryDraft(null)} className="underline text-red-700 dark:text-red-300">Quitar</button>
                </div>
            )}
            <footer className="bg-gray-100 dark:bg-neutral-900 p-1 sm:p-1.5 flex-shrink-0 relative">
                 {posError && (<div className="absolute bottom-full left-0 right-0 p-2 bg-red-100 dark:bg-red-800/30 text-red-700 dark:text-red-400 text-center text-xs sm:text-sm font-medium" role="alert">{posError}</div>)}
                <div className="grid grid-cols-3 sm:flex sm:items-center gap-1 sm:gap-1.5 w-full">
                    {enabledMethods.map((m, i) => (
                        <PaymentButton
                            key={m.id}
                            text={m.name}
                            shortcut={(i === 6 || i === 8 || i >= 9) ? undefined : `F${i + 1}`}
                            icon={METHOD_ICON[m.type] || METHOD_ICON.custom}
                            color={m.color}
                            onClick={() => handleOpenPaymentModal(m.name)}
                        />
                    ))}
                </div>
            </footer>
            
            <CashierModals c={c} />
        </div>
    );
};