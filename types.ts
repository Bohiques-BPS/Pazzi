
import React from 'react';

export enum UserRole {
  SUPER_ADMIN = 'SUPER_ADMIN', // Super-administrador de la plataforma (gestiona administradores)
  MANAGER = 'MANAGER',
  EMPLOYEE = 'EMPLOYEE',
  CLIENT_ECOMMERCE = 'CLIENT_ECOMMERCE', // Shopper
  CLIENT_PROJECT = 'CLIENT_PROJECT', // Project client
}

export enum UserStatus {
  INVITED = 'INVITED',
  ACTIVE = 'ACTIVE',
  DISABLED = 'DISABLED',
}

export enum Theme {
  LIGHT = 'light',
  DARK = 'dark',
}

/** Configuración de la factura/recibo del POS (el admin decide qué mostrar). */
export interface ReceiptConfig {
    businessName: string;
    rnc: string;            // RNC / registro del comercio
    address: string;
    phone: string;
    email: string;
    logoUrl: string;        // URL o data URL del logo
    businessDescription?: string; // descripción de la empresa (onboarding)
    onboardedAt?: string;   // ISO: cuándo se completó/omitió el onboarding de la empresa
    headerNote: string;     // mensaje arriba de la factura
    footerNote: string;     // términos legales / pie
    showLogo: boolean;
    showRnc: boolean;
    showAddress: boolean;
    showPhone: boolean;
    showEmail: boolean;
    showClient: boolean;
    showCashier: boolean;
    showTaxBreakdown: boolean;
    showFooter: boolean;
    autoPrint: boolean;     // imprimir automáticamente al finalizar
    paperSize: '80mm' | 'letter';
    // ── Diseño del recibo/factura ──────────────────────────────────────────────
    design?: 'modern' | 'classic'; // 'modern' = diseño actual; 'classic' = estilo térmico ferretería
    receiptPrefix?: string;        // prefijo del nº de recibo (ej. "C" → "C373459")
    showBarcode?: boolean;         // mostrar código de barras (Code128) del nº de recibo al final
    reprintLabel?: string;         // etiqueta al reimprimir (ej. "DUPLICADO - REPRINT - COPY")
    returnPolicyText?: string;     // ej. "30 días para cambios y/o devoluciones"
    thankYouText?: string;         // ej. "*** Gracias por su patrocinio ***"
    paymentTermsText?: string;     // ej. "*** Término para pago 30 días ***"
    // ── Términos y condiciones del NEGOCIO (los que acepta el cliente al pagar / autorizar un cobro recurrente) ──
    termsMode?: 'none' | 'link' | 'text'; // 'link' = enlace a su página; 'text' = texto que se muestra en Pazzi
    termsUrl?: string;             // si termsMode = 'link'
    termsText?: string;            // si termsMode = 'text'
}

export const DEFAULT_RECEIPT_CONFIG: ReceiptConfig = {
    businessName: '',
    rnc: '',
    address: '',
    phone: '',
    email: '',
    logoUrl: '',
    headerNote: '',
    footerNote: 'Gracias por su compra.',
    showLogo: true,
    showRnc: true,
    showAddress: true,
    showPhone: true,
    showEmail: false,
    showClient: true,
    showCashier: true,
    showTaxBreakdown: true,
    showFooter: true,
    autoPrint: false,
    paperSize: '80mm',
    design: 'modern',
    receiptPrefix: 'C',
    showBarcode: true,
    reprintLabel: 'DUPLICADO - REPRINT - COPY',
    returnPolicyText: '30 días para cambios y/o devoluciones',
    thankYouText: '*** Gracias por su patrocinio ***',
    paymentTermsText: '*** Término para pago 30 días ***',
};

/** Un método de pago configurable que aparece en la caja (estilo pasarelas de WooCommerce). */
export type PaymentMethodType = 'cash' | 'card' | 'ath_movil' | 'agilpay' | 'credit' | 'check' | 'invoice' | 'custom';
export interface PaymentMethodConfig {
    id: string;              // slug estable
    name: string;            // etiqueta mostrada (también el string `method` que se guarda en la venta)
    enabled: boolean;        // si aparece en la caja
    color: string;           // color del botón (hex)
    type: PaymentMethodType; // dispara lógica especial (crédito → pendiente, etc.)
    requiresReference: boolean;   // pide un dato (Nº cheque, confirmación ATH…)
    referenceLabel: string;       // etiqueta del dato requerido
    config?: Record<string, string>; // keys/credenciales (ej. tokens ATH Móvil)
    builtin: boolean;        // integrado (no se puede eliminar; se activa/desactiva/reordena)
}

export const DEFAULT_PAYMENT_METHODS: PaymentMethodConfig[] = [
    { id: 'efectivo', name: 'Efectivo', enabled: true, color: '#1E88E5', type: 'cash', requiresReference: false, referenceLabel: '', builtin: true },
    { id: 'tarjeta', name: 'Tarjeta', enabled: true, color: '#1E88E5', type: 'card', requiresReference: false, referenceLabel: '', builtin: true },
    { id: 'ath', name: 'ATH Móvil', enabled: true, color: '#D81B60', type: 'ath_movil', requiresReference: false, referenceLabel: 'Nº de confirmación', config: { publicToken: '', privateToken: '', environment: 'production' }, builtin: true },
    { id: 'agilpay', name: 'AgilPay', enabled: false, color: '#2E7D32', type: 'agilpay', requiresReference: false, referenceLabel: 'Nº de transacción AgilPay', config: { merchantKey: '', clientId: '', clientSecret: '', environment: 'sandbox' }, builtin: true },
    { id: 'credito', name: 'Crédito C.', enabled: true, color: '#039BE5', type: 'credit', requiresReference: false, referenceLabel: '', builtin: true },
    { id: 'cheque', name: 'Cheque', enabled: true, color: '#00897B', type: 'check', requiresReference: true, referenceLabel: 'Nº de cheque', builtin: true },
    { id: 'factura', name: 'Factura', enabled: true, color: '#7CB342', type: 'invoice', requiresReference: false, referenceLabel: '', builtin: true },
];

/** Deshabilitación de métodos de pago por alcance. Los ids listados quedan apagados en ese
 *  alcance. Un método apagado globalmente (paymentMethods[].enabled=false) queda apagado en todas
 *  partes, sin importar estos overrides. */
export interface PaymentMethodScopes {
    branchDisabled: Record<string, string[]>; // branchId -> ids de métodos deshabilitados
    cajaDisabled: Record<string, string[]>;   // cajaId   -> ids de métodos deshabilitados
}

export const DEFAULT_PAYMENT_METHOD_SCOPES: PaymentMethodScopes = { branchDisabled: {}, cajaDisabled: {} };

export interface GlobalSettings {
    timezone: string;
    numberFormat: 'comma_decimal' | 'dot_decimal' | 'space_comma' | 'apostrophe_dot'; // ver utils/numberFormat.ts
    /** Formato de fecha de toda la web (DD/MM/YYYY, MM/DD/YYYY, YYYY-MM-DD, …). Lo elige el gerente. */
    dateFormat?: string;
    /** Formato de hora de toda la web: '12h' (am/pm) o '24h' (militar), sin importar el idioma del navegador. */
    timeFormat?: '12h' | '24h';
    /** Unidades de medida del negocio (ver utils/units.ts). */
    measurementSystem?: 'imperial' | 'metric' | 'both';
    /** Unidades habilitadas (incluye propias); null = las del sistema. */
    measurementUnits?: string[] | null;
    language: 'es' | 'en';
    fontSize: 'sm' | 'md' | 'lg';
    defaultTaxRate: number; // Universal IVU
    /** El negocio NO cobra impuestos: IVU 0 en caja, facturas, recurrentes y estimados. */
    taxExempt?: boolean;
    /** Pedir las propinas del turno (efectivo / tarjeta) al ponchar la salida. */
    tipsOnClockOut?: boolean;
    /** Tasas de impuesto por ubicación por clase (utils/taxRates.ts). */
    taxRates?: import('./utils/taxRates').TaxRateRow[] | null;
    receiptConfig: ReceiptConfig;
    paymentMethods: PaymentMethodConfig[];
    paymentMethodScopes: PaymentMethodScopes;
    /** Catálogo de tipos de factura editable por el negocio (para el select en el form de factura). */
    invoiceTypes?: string[];
    /**
     * Interruptor maestro de módulos por negocio (aplica al MANAGER y a todos sus empleados).
     * Clave = valor del enum AppModule. Un módulo se considera ACTIVO salvo que su clave
     * esté explícitamente en `false`. Solo los módulos de TOGGLEABLE_MODULES son apagables.
     */
    enabledModules?: Record<string, boolean>;
    /** Lo que permite el plan contratado (solo lectura; lo manda el backend). modules null = todos. */
    planEntitlements?: { hasPlan: boolean; planName: string | null; modules: string[] | null; limits: Record<string, number> };
    /** Puntos de lealtad que gana el cliente por cada $1 de venta (0 = desactivado). */
    loyaltyPointsPerDollar?: number;
    /** Desglose de IVU (PR): Estatal / Municipal / Reducido en el recibo. */
    taxBreakdownEnabled?: boolean;
    taxStateRate?: number;      // estatal (ej. 0.105)
    taxMunicipalRate?: number;  // municipal (ej. 0.01)
    taxReducedRate?: number;    // reducida (ej. 0.06)
    /** Clases de impuesto (Estándar / Reducida / Cero / propias). El BE siempre manda la lista completa. */
    taxClasses?: TaxClass[];
    /** Asistente del Centro de configuración: { "<pestaña>.<sección>": "done" | "skipped" }. */
    setupProgress?: Record<string, 'done' | 'skipped'>;
    /** Permite editar facturas ya pagadas desde el módulo Facturas (default false). */
    allowEditPaidInvoices?: boolean;
    /** Caja: cambiar el precio de una línea pide PIN de gerente (default true). */
    posPriceChangeRequiresPin?: boolean;
    /** Modelo de caja del negocio: 'classic' (la de siempre) o 'modern'. */
    posCashierModel?: 'classic' | 'modern';
    /** Cobro de entregas en la caja (ver utils/deliveryPricing). */
    deliveryPricing?: any;
    /** Caja: quitar un producto de la venta pide PIN de gerente (default true). */
    posItemDeleteRequiresPin?: boolean;
    /** Recordatorios automáticos de cobro (clientes con crédito vencido). */
    creditReminderEnabled?: boolean;
    creditReminderDaysAfterDue?: number; // días de gracia tras el vencimiento
    creditReminderRepeatDays?: number;   // reenviar cada N días
}

export interface AlertSettings {
  // Key is the alert type, value is its configuration
  [alertType: string]: {
    enabled: boolean;
    threshold?: number; // For value-based alerts
    email: string;
  };
}

export interface User {
  id: string;
  /** Colaborador en varios negocios: negocios donde trabaja y el activo (solo si son 2 o más). */
  stores?: { id: string; name: string; logoUrl: string }[];
  activeStoreId?: string;
  email: string;
  name: string;
  lastName: string;
  role: UserRole;
  status?: UserStatus;
  isEmergencyOrderActive: boolean;
  /** Mapa de permisos granulares: { 'products.view': true, ... }. MANAGER recibe todos true. */
  permissions?: EmployeePermissions;
  profilePictureUrl?: string;
  alertSettings?: AlertSettings;
  pin?: string;
  lastLoginAt?: string;
}

export interface Branch {
    id: string;
    name: string;
    address: string;
    phone: string;
    isActive: boolean;
}

export interface Caja {
    id: string;
    name: string;
    branchId: string;
    /** Diseño/tema de color de la caja (id de preset en utils/cajaDesigns). */
    design?: string | null;
    isActive: boolean;
    /** Etiqueta UI (PR usa "IVU"). En el BE el campo se llama `applyIVA`. Mantenemos ambos opcionales por compatibilidad. */
    applyIVU: boolean;
    applyIVA?: boolean;
    isExternal?: boolean;
    /** Terminales (PC) autorizadas para abrir turno; vacío = abre en cualquier PC. */
    devices?: CajaDevice[];
    currentSession?: {
        id: string;
        openedByUser?: { id: string; name: string; lastName: string };
        openedAt: string;
    } | null;
}

/** Terminal (PC) autorizada para una caja. */
export interface CajaDevice {
    deviceId: string;
    deviceName: string;
    /** true = amarrada con llave de firma (no copiable). */
    secured: boolean;
}

export interface ProductVariation {
    id: string;
    name: string;
    unitPrice: number;
    sku?: string;
    /** Si true, el POS pide precio manual al agregar esta variante. */
    manualPrice?: boolean;
}

export interface ProductPriceLevel {
    id: string;
    levelName: string;
    price: number;
}

export interface CustomSpecification {
    name: string;
    value: string;
}

export interface Product {
    id: string;
    name: string;
    unitPrice: number;
    stockByBranch: { branchId: string; quantity: number }[];
    description?: string;
    imageUrl?: string;
    skus: string[];
    category?: string;
    categoryId?: string;
    ivuRate?: number;
    storeOwnerId: string;
    isEmergencyTaxExempt: boolean;
    /** Clase de impuesto: null = tasa propia (viejo) | 'auto' = según categoría/depto | id de la clase. */
    taxClassId?: string | null;
    /** Clase efectiva (propia o heredada), calculada por el BE. null = tasa propia. */
    effectiveTaxClassId?: string | null;
    /** Precio especial / oferta. Si está vigente, se usa en lugar de unitPrice. */
    salePrice?: number | null;
    /** Inicio de la oferta (opcional). Vacío = desde ya. */
    saleStartDate?: string | null;
    /** Fin de la oferta (opcional). Vacío = sin fecha de finalización (indefinida). */
    saleEndDate?: string | null;
    material?: string;
    quality?: string;
    width?: number;
    length?: number;
    height?: number;
    weight?: number;
    isService?: boolean;
    /** Se puede vender aunque no haya stock (servicios o productos sin inventario). */
    allowNoStock?: boolean;
    /** Cargo de entrega: al venderlo en la caja, la venta se marca "para entrega". */
    isDeliveryFee?: boolean;
    compatibility?: string;
    supplierId?: string;
    hasVariations?: boolean;
    variations?: ProductVariation[];
    /** Paquete (bundle): al venderlo se agregan sus productos como líneas separadas. */
    isBundle?: boolean;
    bundleItems?: BundleItem[] | null;
    barcode2?: string;
    isActive?: boolean;
    barcode13Digits?: string;
    chainCode?: string;
    manufacturer?: string;
    costPrice?: number;
    profit?: number;
    supplierProductCode?: string;
    departmentId?: string;
    family?: string;
    physicalLocation?: string;
    displayOnScreen?: boolean;
    requiresSerialNumber?: boolean;
    creationDate?: string;
    useKitchenPrinter?: boolean;
    useBarcodePrinter?: boolean;
    availableStock?: number; // This might be a computed property in some contexts
    hasPriceLevels?: boolean;
    priceLevels?: ProductPriceLevel[];
    customSpecifications?: CustomSpecification[]; // New field

    // ── Campos avanzados / importación (todos opcionales) ──
    supplier2Name?: string;
    priceLevel1?: number; priceLevel2?: number; priceLevel3?: number;
    handlingCost?: number; supplierCost?: number; lastCost?: number;
    taxValue?: number; specialTax?: number;
    reorderMin?: number; reorderMax?: number; leadTimeDays?: number;
    orderMethod?: string; suggestedOrder?: number; suggestedPurchase?: number;
    suggestedOrderCost?: number; suggestedOrderUnit?: number;
    unitsPerReceipt?: number; unitsPerSale?: number; conversionFactor?: number; weightType?: string;
    /** Unidad de venta (kg, lb, m, ft… o propia); vacío = por pieza. */
    saleUnit?: string | null;
    model?: string; yearFrom?: number; yearTo?: number; isOriginal?: boolean; substitute?: string; serie?: string;
    cityTaxable?: boolean; stateTaxable?: boolean; isFood?: boolean;
    isWic?: boolean; isSss?: boolean; isCoop?: boolean; isAlcohol?: boolean; isTobacco?: boolean; isSpecial?: boolean;
    commissionType?: string; commissionValue?: number;
    fifoCount?: boolean; isPerpetual?: boolean; printLabel?: boolean; manualPrice?: boolean;
    reducedTax?: boolean; // heredado del depto/categoría: usa la tasa de IVU reducida (computado por el BE)
    allowDiscount?: boolean; isEcommerce?: boolean; isRaffle?: boolean;
    priceFlag?: string; companyId?: string; spareNum?: number; spareText?: string; productComment?: string;
    receivedQty?: number; orderedQty?: number; soldQty?: number; purchasedQty?: number; reservedQty?: number;
    lastSaleDate?: string; lastReceiptDate?: string; minAlertDate?: string;
}

export interface ProductStockInfo extends Product {
    stockAtBranch: number;
    totalStockAcrossAllBranches: number;
}


export interface Category {
    id: string;
    name: string;
    description?: string;
    imageUrl?: string;
    departmentId?: string | null;               // departamento al que pertenece (jerarquía)
    department?: { id: string; name: string } | null;
    storeOwnerId: string;
    reducedTax?: boolean;                        // sus productos usan la tasa de IVU reducida
    taxClassId?: string | null;                  // clase de impuesto por defecto de sus productos
    _count?: { products: number };
}

export interface Department {
    id: string;
    name: string;
    storeOwnerId: string;
    reducedTax?: boolean;                        // sus productos usan la tasa de IVU reducida
    taxClassId?: string | null;                  // clase de impuesto por defecto de sus productos
    _count?: { products: number };
}

/** Clase de impuesto (IVU). Tasas en fracción (0.105 = 10.5%). */
export interface TaxClass {
    id: string;
    name: string;
    stateRate: number;
    municipalRate: number;
    /** En el recibo con desglose, la parte estatal sale como "IVU Reducido". */
    reduced?: boolean;
    /** Estándar / Reducida / Cero: no se pueden quitar. */
    builtin?: boolean;
}

export interface Client {
    id: string;
    name: string;
    lastName: string;
    displayName?: string; // alias para documentos (factura/recibo): si se llena, se usa en vez de Nombre+Apellido
    email: string;
    email2?: string; // segundo correo (opcional)
    phone?: string;
    address?: string;
    clientType: 'Particular' | 'Empresa';
    isContractor?: boolean; // Contratista (vs cliente final); define cómo se dividen las facturas de sus proyectos
    acquisitionSource?: string;
    isActive: boolean;
    isDefault?: boolean; // Cliente "Público General" de mostrador (venta al público)
    creditLimit?: number;
    paymentTerms?: string;
    category?: string;
    loyaltyLevel?: string;
    companyName?: string;
    taxId?: string;
    contactPersonName?: string;
    industry?: string;
    preferredCommunication?: 'Email' | 'Teléfono' | 'WhatsApp' | 'Otro';
    city?: string;
    country?: string;
    zip?: string;
    phone2?: string;
    /** Número de WhatsApp si es distinto al teléfono de llamadas. */
    whatsapp?: string;
    fax?: string;
    socialSecurity?: string;
    dateOfBirth?: string;
    clientNotes?: string;
    stateTaxRate?: number;
    municipalTaxRate?: number;
    municipalTaxExemptionUntil?: string;
    /** Exención de IVU por cliente (ej. dueños de finca). */
    taxExemptState?: boolean;
    taxExemptMunicipal?: boolean;
    billingAddress?: string;
    billingStreet?: string;
    billingCity?: string;
    billingState?: string;
    billingZip?: string;
    billingCountry?: string;
    showBalance?: boolean;
    salesperson?: string;
    priceLevel?: string;
    businessType?: string;
    zone?: string;
    balance?: number;
    /** Traído del sistema anterior por la importación masiva. `legacyCode` es la llave que evita
     *  duplicar al volver a correr el archivo; balance y última compra son solo informativos
     *  (Cuentas por Cobrar se calcula desde las ventas y facturas de Pazzi). */
    legacyCode?: string | null;
    legacyBalance?: number | null;
    legacyLastPurchase?: string | null;
    specialInvoiceMessageEnabled?: boolean;
    chargeType?: 'discountOnPrice' | 'markupOnCost';
    chargeValueType?: 'percentage' | 'fixed';
    chargeValue?: number;
    chargeCode?: string;
    images?: string[];
    /** Redes sociales y enlaces de interés del cliente. */
    socialLinks?: { label: string; url: string }[];
    loyaltyPoints?: number;
    shippingAddress?: string;
    shippingStreet?: string;
    shippingCity?: string;
    shippingState?: string;
    shippingZip?: string;
    shippingCountry?: string;
    shippingContactName?: string;
    shippingContactPhone?: string;
    preferredCarrier?: string;
    projectIds?: string[];
    createdDate?: string;
    isLoss?: boolean; // New: Marks client as a loss/bad debt
}

/**
 * Mapa flexible de permisos granulares. Las keys vienen del catálogo del backend
 * (GET /api/permissions/catalog). MANAGER recibe automáticamente todos en true.
 *
 * Ejemplos de keys: 'products.view', 'pos.sell', 'caja.open', 'employees.manage'.
 */
export type EmployeePermissions = Record<string, boolean>;

/** Una entrada del catálogo expuesto por el backend. */
export interface PermissionDef {
    key: string;
    label: string;
    description?: string;
}

export interface PermissionCategory {
    key: string;
    label: string;
    permissions: PermissionDef[];
}

export interface Employee {
    id: string;
    employeeNumber?: number | null;
    name: string;
    lastName: string;
    email: string;
    role: string;
    hireDate?: string;
    address?: string;
    phone?: string;
    emergencyContactName?: string;
    emergencyContactRelationship?: string;
    emergencyContactPhone?: string;
    department?: string;
    salary?: number;
    bankName?: string;
    bankAccountNumber?: string;
    socialSecurityNumber?: string;
    profilePictureUrl?: string;
    permissions?: EmployeePermissions;
    pin?: string;
}

export enum ProjectStatus {
    PENDING = 'Pendiente',
    ACTIVE = 'Activo',
    PAUSED = 'En Pausa',
    COMPLETED = 'Completado',
}

export type ProjectWorkMode = 'daysOnly' | 'daysAndTimes' | 'dateRange';

export interface WorkDayTimeRange {
    date: string;
    startTime: string;
    endTime: string;
    assignedEmployeeIds?: string[];
}

export interface ProjectResource {
    productId: string;
    quantity: number;
}

export interface CustomProjectResource {
    id: string; // for key prop in UI
    name: string;
    quantity: number;
    unitPrice?: number;
}

export enum ProjectPriority {
    LOW = 1,
    MEDIUM = 2,
    HIGH = 3,
}

export interface Project {
    id: string;
    name: string;
    clientId: string;
    status: ProjectStatus;
    description?: string;
    assignedProducts: ProjectResource[];
    customProducts?: CustomProjectResource[];
    assignedEmployeeIds: string[];
    visitDate?: string;
    visitTime?: string;
    workMode: ProjectWorkMode;
    workDays: string[];
    workDayTimeRanges: WorkDayTimeRange[];
    workStartDate?: string;
    workEndDate?: string;
    // New fields
    purchaseOrder?: string;
    projectKey?: string;
    /** Enlace a la carpeta de Drive del proyecto. */
    driveUrl?: string | null;
    imageUrl?: string | null;   // imagen/portada del proyecto (se muestra en listas y chat)
    priority?: ProjectPriority;
    // Secciones/áreas del tablero de tareas (persisten aunque estén vacías)
    sections?: string[];
    // Encargado(s) del proyecto (User.id): reciben la notificación de aprobación. Opcional.
    managerUserIds?: string[];
    // Columnas personalizadas del tablero (estados). Vacío = las 4 por defecto.
    taskColumns?: string[];
    // true = proyecto "solo factura" (creado en caja); no aparece en el módulo de Gestión.
    billingOnly?: boolean;
    // For invoicing
    invoiceGenerated?: boolean;
    invoiceNumber?: string;
    invoiceDate?: string;
    invoiceAmount?: number;
    paymentDueDate?: string;
}

/** Producto dentro de un paquete. unitPrice = precio de ese producto dentro del paquete. */
export interface BundleItem {
    productId: string;
    variationId?: string | null;
    quantity: number;
    unitPrice: number;
    name?: string;
    variationName?: string | null;
    /** Solo en el editor (no se guarda): precio normal y variaciones disponibles. */
    regularPrice?: number;
    variations?: { id: string; name: string; unitPrice: number }[];
}

export type CartItem = Product & {
    quantity: number;
    discount?: {
        type: 'percentage' | 'fixed';
        value: number;
        /** Motivo (opcional) y quién lo autorizó — caja moderna. */
        reason?: string | null;
        authorizedBy?: string | null;
    };
    /** Comentario/nota por línea (sale en el recibo). */
    note?: string;
    /** Línea de precio manual (servicio/artículo ad-hoc, no del catálogo directamente). */
    isManual?: boolean;
    /** Id del producto base (para variaciones o líneas manuales que apuntan a un producto genérico). */
    productId?: string;
    variationId?: string;
    variationName?: string;
    /** Precio cambiado en la caja con PIN de gerente: precio original y quién lo autorizó. */
    priceOverride?: { originalPrice: number; authorizedBy: string };
    /** Línea que vino de un paquete: id/nombre del paquete y clave de la unidad del paquete. */
    bundleId?: string;
    bundleName?: string;
    bundleKey?: string;
};

export interface Sale {
    id: string;
    date: string;
    totalAmount: number;
    items: CartItem[];
    paymentMethod: string;
    cajaId: string;
    employeeId: string;
    branchId: string;
    paymentStatus: 'Pagado' | 'Pendiente de Pago' | 'Anulado' | 'Devolución Parcial' | 'Devolución Completa';
    deletedAt?: string | null;
    clientId?: string;
    projectId?: string; // Link to project
    dueDate?: string; // For receivables
    receivableNotes?: string; // For receivables
    relatedEstimateIds?: string[]; // To track which estimates were converted
    isReturn?: boolean;
    originalSaleId?: string;
    isExternal?: boolean; // New: Indicates if this sale was made on an external register
    payments?: { method: string; amount: number }[]; // Added for multiple payments
}

export enum EstimateStatus {
    BORRADOR = 'Borrador',
    ENVIADO = 'Enviado',
    ACEPTADO = 'Aceptado',
    RECHAZADO = 'Rechazado',
    EXPIRADO = 'Expirado',
    COMBINADO = 'Combinado',
    /** Cobrado en el POS: queda guardado y enlazado a la venta (no se puede volver a convertir). */
    CONVERTIDO = 'Convertido',
}

export interface Estimate {
    id: string;
    date: string;
    clientId: string;
    items: CartItem[];
    totalAmount: number;
    status: EstimateStatus;
    notes?: string;
    employeeId: string;
    branchId: string;
    expiryDate?: string;
    /** Respuesta del cliente desde su portal. */
    clientDecisionAt?: string | null;
    clientDecisionNote?: string | null;
}

export enum InventoryLogType {
    SALE_POS = 'Venta POS',
    SALE_ECOMMERCE = 'Venta Online',
    SUPPLIER_RECEPTION = 'Recepción Proveedor',
    RETURN = 'Devolución',
    ADJUSTMENT_MANUAL = 'Ajuste Manual',
    TRANSFER_OUT = 'Transferencia Salida',
    TRANSFER_IN = 'Transferencia Entrada',
}

export interface InventoryLog {
    id: string;
    productId: string;
    branchId: string;
    date: string;
    type: InventoryLogType;
    quantityChange: number;
    stockBefore: number;
    stockAfter: number;
    referenceId?: string;
    employeeId: string;
    notes?: string;
    product?: { id: string; name: string };
    branch?: { id: string; name: string };
    employee?: { id: string; name: string; lastName: string };
}

export interface Order {
    id: string;
    date: string;
    clientName: string;
    clientEmail: string;
    shippingAddress: string;
    totalAmount: number;
    items: CartItem[];
    status: 'Pendiente' | 'Enviado' | 'Completado' | 'Cancelado';
    storeOwnerId: string;
    paymentMethod: string;
    city?: string;
    postalCode?: string;
}

export enum VisitStatus {
    PROGRAMADO = 'Programado',
    COMPLETADO = 'Completado',
    REAGENDADO = 'Reagendado',
    CANCELADO = 'Cancelado',
}

export interface Visit {
    id: string;
    projectId?: string;
    title: string;
    date: string;
    startTime: string;
    endTime: string;
    assignedEmployeeIds: string[];
    status: VisitStatus;
    notes?: string;
}

export interface ChatMessage {
    id: string;
    projectId: string;
    senderId: string;
    senderName: string;
    timestamp: string;
    text: string;
    attachmentUrl?: string | null;
    attachmentType?: 'image' | 'video' | 'file' | null;
    attachmentName?: string | null;
    /** Foto del remitente (o logo del negocio si es el gerente); null = iniciales. */
    senderAvatarUrl?: string | null;
}

export type ECommerceTemplate = 'Moderno' | 'Catalogo' | 'Clasico' | 'Minimalista' | 'Marketplace' | 'Boutique' | 'Ofertas' | 'Mayorista' | 'Autopartes';

export interface ECommerceSettings {
    storeName: string;
    logoUrl: string;
    template: ECommerceTemplate;
    primaryColor: string;
    // Tema / branding
    secondaryColor?: string;
    accentColor?: string;
    bannerUrl?: string | null;
    tagline?: string | null;
    description?: string | null;
    // Contacto / redes
    contactEmail?: string | null;
    contactPhone?: string | null;
    whatsapp?: string | null;
    address?: string | null;
    facebook?: string | null;
    instagram?: string | null;
    // Comercial
    currency?: string;
    isActive?: boolean;
    // Envío
    shippingEnabled?: boolean;
    shippingCost?: number;
    freeShippingThreshold?: number | null;
    shippingNote?: string | null;
    // Pagos: lista separada por comas — "cash,card,transfer,whatsapp,ath"
    paymentMethods?: string;
    // Elementos visibles de la tienda pública (default: todos activos).
    showLogin?: boolean;       // enlace "Ingresar"
    showRegister?: boolean;    // enlace "Registrarse"
    showCart?: boolean;        // botón/carrito de compra (off = catálogo sin compra)
    showSearch?: boolean;      // buscador
    // Llamado a la acción del banner (hero).
    bannerCtaText?: string | null;
    bannerCtaLink?: string | null;
}

export interface Supplier {
    id: string;
    name: string;
    contactName?: string;
    email: string;
    phone?: string;
    address?: string;
    storeOwnerId?: string;
    /** Código del proveedor en el sistema anterior ("Numero"). Llave de la importación masiva. */
    legacyCode?: string | null;
    contactName2?: string | null;
    phone2?: string | null;
    fax?: string | null;
    city?: string | null;
    state?: string | null;
    zip?: string | null;
    country?: string | null;
    /** Nuestro número de cuenta con el proveedor. */
    accountNumber?: string | null;
    taxId?: string | null;
    paymentTerms?: string | null;
    /** Rubros que surte (ej. "ELECTRICIDAD Y PLOMERIA"). */
    productTypes?: string | null;
    isDistributor?: boolean;
    isActive?: boolean;
    notes?: string | null;
    /** Histórico del sistema anterior: informativo, no alimenta Cuentas por Pagar. */
    legacyBalance?: number | null;
    legacyPurchasesYTD?: number | null;
    legacyLastPurchase?: string | null;
}

export enum SupplierOrderStatus {
    BORRADOR = 'Borrador',
    PEDIDO = 'Pedido',
    ENVIADO = 'Enviado',
    RECIBIDO_PARCIALMENTE = 'Recibido Parcialmente',
    RECIBIDO_COMPLETO = 'Recibido Completo',
    CANCELADO = 'Cancelado',
}

/** Estado legado que el backend aún puede devolver en órdenes viejas (se muestra como "Recibido Parcialmente"). */
export type SupplierOrderLegacyStatus = 'Recibido Parcial';

export interface SupplierOrderItem {
    /** id de la línea (lo asigna el backend; necesario para la recepción parcial). */
    id?: string;
    productId: string;
    quantityOrdered: number;
    unitCost: number;
    /** Cuánto de esta línea ya entró al inventario (recepción parcial). */
    quantityReceived?: number;
    product?: { id: string; name: string };
}

/** Nota de pago tal como la devuelve el backend (objeto, NO string JSON). */
export interface SupplierPaymentNote {
    id: string;
    note: string;
    createdAt: string;
}

export type SupplierPaymentStatus = 'No Pagado' | 'Pago Parcial' | 'Pagado Completo';

export interface SupplierOrder {
    id: string;
    supplierId: string;
    /** ISO completo desde el backend (usar .slice(0, 10) para el día). */
    orderDate: string;
    expectedDeliveryDate?: string | null;
    items: SupplierOrderItem[];
    status: SupplierOrderStatus | SupplierOrderLegacyStatus;
    totalCost: number;
    storeOwnerId: string;
    amountPaid: number;
    paymentStatus: SupplierPaymentStatus;
    paymentNotes?: SupplierPaymentNote[];
    supplier?: Supplier;
    createdAt?: string;
    updatedAt?: string;
}

export type NotificationType = 'new_order' | 'chat_message' | 'low_stock' | 'generic';

export interface Notification {
    id: string;
    title: string;
    message: string;
    timestamp: string;
    read: boolean;
    link?: string;
    type: NotificationType;
    icon?: React.ComponentType<any>;
}


export enum AppModule {
    CAJA = 'Caja Registradora',
    TIENDA = 'Tienda',
    PROJECT_MANAGEMENT = 'Gestión de Proyectos',
    POS = 'Punto de Venta',
    ECOMMERCE = 'E-commerce',
    LEADS = 'Leads',
    ADMINISTRACION = 'Administración',
    PLATAFORMA = 'Plataforma',
    PROJECT_CLIENT_DASHBOARD = 'Portal Cliente',
}

// --- CRM / Leads ---
export interface PipelineStage { id: string; storeOwnerId?: string; pipelineId: string; name: string; order: number; type: 'open' | 'won' | 'lost'; color?: string | null; probability?: number | null; }
export interface Pipeline { id: string; name: string; isDefault: boolean; order: number; archived?: boolean; stages: PipelineStage[]; }
export interface LeadSource { id: string; name: string; active?: boolean; }
export interface LeadTag { id: string; name: string; color?: string | null; }
export type LeadCustomFieldType = 'text' | 'number' | 'date' | 'select' | 'checkbox' | 'url';
export interface LeadCustomField { id: string; label: string; type: LeadCustomFieldType; options?: string[] | null; required?: boolean; order: number; }
export interface LeadSettings {
    storeOwnerId: string;
    formEnabled: boolean;
    formToken?: string | null;
    formPipelineId?: string | null;
    formStageId?: string | null;
    formAssigneeId?: string | null;
    formTitle?: string | null;
    formSuccessMessage?: string | null;
    coldDays: number;
    ecommerceToLead: boolean;
    whatsappToLead: boolean;
    lostReasons: string[];
    defaultTeamId?: string | null;
}
export type LeadTrigger = 'lead_created' | 'stage_changed' | 'lead_won' | 'lead_lost' | 'lead_assigned' | 'no_activity';
export interface LeadRuleConditions { pipelineId?: string | null; stageId?: string | null; sourceId?: string | null; tagId?: string | null; minValue?: number | null; maxValue?: number | null; days?: number | null; }
export type LeadRuleAction =
    | { type: 'assign'; userId: string }
    | { type: 'round_robin'; teamId: string }
    | { type: 'add_tag'; tagId: string }
    | { type: 'remove_tag'; tagId: string }
    | { type: 'move_stage'; stageId: string }
    | { type: 'create_activity'; activityType: string; body?: string; dueInHours?: number }
    | { type: 'notify'; target: 'assignee' | 'managers' | 'user'; userId?: string; message: string }
    | { type: 'send_email'; templateId: string }
    | { type: 'send_whatsapp'; templateId: string }
    /** secret: lo genera el BE al guardar la regla; firma cada envío (X-Pazzi-Signature). Reglas antiguas pueden no tenerlo. */
    | { type: 'webhook'; url: string; secret?: string };
export interface LeadRule { id: string; name: string; active: boolean; trigger: LeadTrigger; conditions?: LeadRuleConditions | null; actions: LeadRuleAction[]; order: number; runCount: number; lastRunAt?: string | null; }
export interface LeadRuleRun { id: string; ruleId: string; leadId: string; leadName?: string; trigger: string; ok: boolean; detail?: string | null; at: string; }
export interface LeadTemplate { id: string; channel: 'email' | 'whatsapp'; name: string; subject?: string | null; body: string; }
export interface SalesTeam { id: string; name: string; memberUserIds: string[]; mode: 'round_robin' | 'balanced'; active: boolean; }
export interface LeadWebhook { id: string; url: string; events: string[]; secret: string; active: boolean; lastStatus?: number | null; lastError?: string | null; lastAt?: string | null; }
export interface LeadApiKey { id: string; name: string; prefix: string; lastUsedAt?: string | null; revokedAt?: string | null; createdAt: string; key?: string; }
export type GoalMetric = 'won_count' | 'won_value' | 'activities' | 'new_leads';
export interface SalesGoal { id: string; userId: string; period: string; metric: GoalMetric; target: number; }
export interface GoalProgressRow { userId: string; name: string; goals: { metric: GoalMetric; target: number; actual: number; pct: number }[]; }
export interface LeadActivity { id: string; leadId: string; type: 'call' | 'email' | 'whatsapp' | 'meeting' | 'note' | 'task'; title?: string | null; body?: string | null; dueAt?: string | null; done: boolean; doneAt?: string | null; attachments?: { url: string; name?: string }[] | null; createdByName?: string | null; createdAt: string; }
export interface LeadNote { id: string; leadId: string; text: string; imageUrl?: string | null; authorName?: string | null; createdAt: string; }
export interface LeadStageHistory { id: string; leadId: string; fromStageId?: string | null; toStageId: string; byUserId?: string | null; at: string; }
/** Producto/partida de un lead (oportunidad). productId = producto del catálogo. */
export interface LeadItem { id?: string; productId: string; name?: string; quantity: number; unitPrice: number; discountType?: 'percentage' | 'fixed' | null; discountValue?: number | null; }
/** Posible duplicado de un lead (mismo correo, teléfono o nombre+empresa). */
export interface LeadDuplicate { id: string; name: string; lastName?: string | null; companyName?: string | null; email?: string | null; phone?: string | null; whatsapp?: string | null; status: 'open' | 'won' | 'lost'; stageId: string; assignedUserId?: string | null; createdAt: string; reason: 'email' | 'phone' | 'name'; }
/** Actividad pendiente en la agenda del vendedor, con el lead al que pertenece. */
export interface LeadAgendaItem extends LeadActivity { lead: { id: string; name: string; lastName?: string | null; companyName?: string | null; stageId: string; assignedUserId?: string | null; phone?: string | null; whatsapp?: string | null; email?: string | null } }
export interface LeadAgenda { timezone: string; overdue: LeadAgendaItem[]; today: LeadAgendaItem[]; week: LeadAgendaItem[]; upcoming: LeadAgendaItem[] }
export interface Lead {
    id: string;
    name: string;
    lastName?: string | null;
    companyName?: string | null;
    email?: string | null;
    email2?: string | null; // segundo correo (opcional)
    phone?: string | null;
    phone2?: string | null; // segundo teléfono (opcional)
    whatsapp?: string | null;
    /** Redes sociales y enlaces de referencia (como en Clientes). */
    socialLinks?: { label: string; url: string }[] | null;
    pipelineId: string;
    stageId: string;
    status: 'open' | 'won' | 'lost';
    lostReason?: string | null;
    value?: number | null;
    currency?: string | null;
    probability?: number | null;
    assignedUserId?: string | null;
    sourceId?: string | null;
    notes?: string | null;
    nextActionAt?: string | null;
    lastActivityAt?: string | null;
    convertedClientId?: string | null;
    /** Cliente existente al que pertenece la oportunidad (lead creado desde la ficha del cliente). */
    clientId?: string | null;
    /** Papelera: fecha en que se envió (null = activo). Se purga a los 30 días. */
    archivedAt?: string | null;
    /** Última cotización creada desde el lead. */
    lastEstimateId?: string | null;
    expectedCloseAt?: string | null;
    customFields?: Record<string, any> | null;
    tagIds?: string[];
    wonAt?: string | null;
    lostAt?: string | null;
    order: number;
    createdAt: string;
    updatedAt?: string;
    activities?: LeadActivity[];
    leadNotes?: LeadNote[];
    history?: LeadStageHistory[];
}


// --- Form Data Types ---
export type CategoryFormData = Pick<Category, 'name'> & { description?: string; imageUrl?: string; departmentId?: string | null };
export type DepartmentFormData = Pick<Department, 'name'>;

export type ProductFormData = Omit<Product, 'id' | 'stockByBranch'> & {
  initialBranchId?: string;
  initialStock?: number;
};

export type ClientFormData = Omit<Client, 'id' | 'createdDate'>;

export interface EmployeeFormData extends Omit<Employee, 'id'> {
    password?: string;
    confirmPassword?: string;
    pin?: string;
    confirmPin?: string;
}

export type ProjectFormData = Omit<Project, 'id' | 'invoiceGenerated' | 'invoiceNumber' | 'invoiceDate' | 'invoiceAmount' | 'paymentDueDate'>;

export type VisitFormData = Omit<Visit, 'id'>;

export type SupplierFormData = Omit<Supplier, 'id' | 'storeOwnerId'>;

export type SupplierOrderFormData = Omit<SupplierOrder, 'id' | 'totalCost' | 'storeOwnerId' | 'amountPaid' | 'paymentStatus' | 'paymentNotes'>;

export type BranchFormData = Omit<Branch, 'id'>;

export type CajaFormData = Omit<Caja, 'id'>;

export type EstimateFormData = Omit<Estimate, 'id' | 'date' | 'totalAmount' | 'employeeId' | 'branchId'>;

export interface HeldCart {
    id: string;
    name: string;
    items: CartItem[];
    totalAmount: number;
    date: string;
    clientId?: string;
}

export interface SalePayment {
    id: string;
    saleId?: string; // For regular sales
    layawayId?: string; // For layaway payments
    paymentDate: string;
    amountPaid: number;
    paymentMethodUsed: string;
    notes?: string;
    attachment?: string; // Data URL of the attachment
}

export enum LayawayStatus {
    ACTIVO = 'Activo',
    COMPLETADO = 'Completado',
    CANCELADO = 'Cancelado',
}

export interface Layaway {
    id: string;
    date: string;
    clientId: string;
    items: CartItem[];
    totalAmount: number;
    status: LayawayStatus;
    notes?: string;
    branchId: string;
    employeeId: string;
}

// --- Task Management Types ---
export enum TaskStatus {
    TODO = 'Tareas por realizar',
    IN_PROGRESS = 'En progreso',
    FOR_APPROVAL = 'Para aprobar',
    DONE = 'Hecho'
}

export interface Task {
    id: string;
    projectId: string;
    title: string;
    description?: string;
    status: TaskStatus;
    section?: string | null;   // área/sección del proyecto (ej. Diseño, Programación)
    archived: boolean;
    order: number; // For sorting within a column
    assignedEmployeeIds?: string[];
    dueDate?: string | null;   // ISO date string (YYYY-MM-DD)
    startAt?: string | null;   // horario opcional: inicio (ISO)
    endAt?: string | null;     // horario opcional: fin (ISO)
    priority?: 'low' | 'medium' | 'high' | 'urgent' | null;
    remindAt?: string | null;  // ISO datetime del recordatorio (campana + correo)
    parentTaskId?: string | null; // subtarea: id de la tarea padre (árbol de tareas)
    attachments?: { url: string; name?: string }[]; // imágenes adjuntas
    approvalStatus?: 'pending' | 'approved' | 'rejected' | null;
    approvalRequestedByUserId?: string | null;
    /** Se muestra en el portal del cliente (avance del proyecto). */
    visibleToClient?: boolean;
    /** Repetición (diario / semanal / mensual / anual). Ver utils/taskRecurrence.ts. */
    recurrence?: import('./utils/taskRecurrence').TaskRecurrence | null;
    recurrenceNextId?: string | null;
}

export interface TaskComment {
    id: string;
    taskId: string;
    senderId: string;
    senderName: string;
    timestamp: string;
    text: string;
}
