import { api } from './api';
import type { AgilPayCardData } from '../components/pos/AgilPayCardForm';

export interface InvoiceItemInput {
    name: string;
    quantity: number;
    /** Unidad de medida (kg, lb…); vacío = por pieza. */
    unit?: string | null;
    unitPrice: number;
    /** Descripción opcional de la línea (se muestra debajo del nombre si está activado en Config. Factura). */
    description?: string | null;
    /** Tasa de IVU por línea (fracción). 0 = producto exento. Omitido = tasa por defecto del negocio. */
    taxRate?: number | null;
    /** Descuento de la línea: porcentaje o monto. */
    discount?: number | null;
    discountType?: 'percent' | 'amount' | null;
}

export interface Invoice {
    id: string;
    number?: number | null;
    clientId?: string | null;
    clientName?: string | null;
    clientEmail?: string | null;
    createdByUserId?: string | null;
    cashierName?: string | null;
    type?: string | null;
    /** Proyecto al que pertenece la factura (opcional) y su nombre (enriquecido por el BE en la lista). */
    projectId?: string | null;
    projectName?: string | null;
    projectKey?: string | null;
    /** Aviso no bloqueante del BE (ej. el cliente de la factura no coincide con el del proyecto). */
    warning?: string;
    publicToken: string;
    items: InvoiceItemInput[];
    /** Base después de descuentos (subtotal + tax = total). */
    subtotal: number;
    tax: number;
    total: number;
    /** Descuento a toda la factura y total descontado (líneas + factura). */
    discountType?: 'percent' | 'amount' | null;
    discountValue?: number | null;
    discountAmount?: number | null;
    amountPaid?: number;
    description?: string | null;
    dueDate?: string | null;
    /** Último recordatorio de factura vencida enviado al cliente. */
    reminderSentAt?: string | null;
    status: 'pending' | 'partial' | 'paid' | 'cancelled';
    paidMethod?: string | null;
    paidReference?: string | null;
    paidAt?: string | null;
    deletedAt?: string | null;
    allowPartial?: boolean;
    createdAt: string;
    /** Última vez que se envió por correo (a pagar). */
    sentAt?: string | null;
    /** Abonos individuales registrados en la factura. */
    payments?: InvoicePaymentRecord[];
}

/** Un abono registrado (con id, para poder editarlo o eliminarlo). */
export interface InvoicePaymentRecord {
    id: string;
    amount: number;
    method?: string | null;
    reference?: string | null;
    paidAt?: string | null;
    /** manual = registrado en la app; online = pagado por el cliente desde el enlace. */
    channel?: 'manual' | 'online' | null;
    payerName?: string | null;
    payerPhone?: string | null;
    payerEmail?: string | null;
    cardLast4?: string | null;
    recordedByName?: string | null;
}

export interface CreateInvoiceInput {
    clientId?: string | null;
    email?: string;      // correo del cliente para enviar la factura
    send?: boolean;      // enviar el correo al crear
    items: InvoiceItemInput[];
    taxRate?: number;
    description?: string;
    allowedMethods?: string; // "agilpay,ath" (null/omitido = ambos)
    allowPartial?: boolean;  // false = solo pago completo (sin abonos)
    type?: string | null;    // tipo de factura (etiqueta libre)
    designOverride?: Record<string, any> | null; // personalización de diseño solo para esta factura
    initialPayments?: { method?: string | null; amount: number; reference?: string | null; paidAt?: string | null }[]; // abonos ya realizados
    createdAt?: string | null; // fecha de la factura, si no es hoy (solo hacia atras)
    dueDate?: string | null;   // vencimiento de la factura (opcional; puede ser futura)
    projectId?: string | null; // proyecto al que pertenece la factura (opcional)
    discountType?: 'percent' | 'amount' | null; // descuento a toda la factura
    discountValue?: number | null;
}

export interface UpdateInvoiceInput {
    createdAt?: string | null; // fecha de la factura (solo hacia atras)
    clientId?: string | null;
    email?: string | null;
    items?: InvoiceItemInput[];
    taxRate?: number;
    description?: string | null;
    allowedMethods?: string | null;
    allowPartial?: boolean;
    type?: string | null;
    dueDate?: string | null;   // vencimiento (puede ser futura; '' o null lo limpia)
    projectId?: string | null; // vincular/desvincular proyecto (null lo quita)
    discountType?: 'percent' | 'amount' | null;
    discountValue?: number | null;
}

/** Términos y condiciones del negocio (Configuración de facturas): enlace o texto. */
export interface BusinessTerms {
    termsMode?: 'none' | 'link' | 'text';
    termsUrl?: string | null;
    termsText?: string | null;
}

export interface PublicInvoiceBusiness extends BusinessTerms {
    /** Diseño de la factura (Config. Factura + personalización de esta factura). */
    design?: { showLineDescription?: boolean; [k: string]: any } | null;
    businessName: string;
    rnc: string;
    address: string;
    phone: string;
    email: string;
    logoUrl: string;
}

export interface InvoicePaymentRow {
    amount: number;
    method?: string | null;
    reference?: string | null;
    paidAt?: string | null;
}

export interface PublicInvoice {
    /** Factura de un plan recurrente: el cliente puede pedir cancelar el plan. */
    recurringPlan?: { description?: string | null; canRequestCancel: boolean; cancelRequest: { status: 'pending'; requestedAt: string } | null } | null;
    id: string;
    number?: number | null;
    clientName?: string | null;
    items: InvoiceItemInput[];
    subtotal: number;
    tax: number;
    total: number;
    taxBreakdownEnabled?: boolean;
    taxStateRate?: number | null;
    taxMunicipalRate?: number | null;
    amountPaid: number;
    balance: number;
    payments: InvoicePaymentRow[];
    description?: string | null;
    status: 'pending' | 'partial' | 'paid' | 'cancelled';
    paidMethod?: string | null;
    paidReference?: string | null;
    paidAt?: string | null;
    createdAt: string;
    business: PublicInvoiceBusiness;
    agilpayEnabled: boolean;
    allowedMethods?: string | null; // "agilpay,ath" (null = ambos)
    allowPartial?: boolean;         // false = solo pago completo (sin abonos)
    athEnabled?: boolean;           // ATH Móvil con verificación automática disponible
    athPublicToken?: string | null; // token PÚBLICO para el botón (nunca el privado)
    athEnv?: string;                // 'production' | 'sandbox'
}

export const invoicesService = {
    // ── Auth (POS) ──
    list: (deleted?: boolean) => api.get<Invoice[]>(`/invoices${deleted ? '?deleted=1' : ''}`),
    /** Facturas de un proyecto (pestaña Facturación del proyecto). */
    listByProject: (projectId: string) => api.get<Invoice[]>('/invoices', { projectId }),
    /** Facturas de un cliente (abono multi-factura desde Cuentas por Cobrar). */
    listByClient: (clientId: string) => api.get<Invoice[]>('/invoices', { clientId }),
    create: (data: CreateInvoiceInput) => api.post<Invoice>('/invoices', data),
    update: (id: string, data: UpdateInvoiceInput) => api.put<Invoice>(`/invoices/${id}`, data),
    /** El correo tal como lo recibiría el cliente (no envía nada). */
    emailPreview: (body: { total: number; number?: number | null }) =>
        api.post<{ subject: string; html: string; text: string; from?: string | null }>('/invoices/email-preview', body),
    remove: (id: string) => api.delete<{ deleted: boolean; soft?: boolean; id: string }>(`/invoices/${id}`),
    restore: (id: string) => api.post<{ restored: boolean; id: string }>(`/invoices/${id}/restore`),
    markPaid: (id: string, body: { reference?: string; method?: string; amount?: number; paidAt?: string }) =>
        api.post<Invoice>(`/invoices/${id}/mark-paid`, body),
    updatePayment: (id: string, paymentId: string, body: { amount?: number; method?: string | null; reference?: string | null; paidAt?: string | null }) =>
        api.put<Invoice>(`/invoices/${id}/payments/${paymentId}`, body),
    deletePayment: (id: string, paymentId: string) =>
        api.delete<Invoice>(`/invoices/${id}/payments/${paymentId}`),
    send: (id: string, email?: string) =>
        api.post<{ sent: boolean; to: string }>(`/invoices/${id}/send`, email ? { email } : {}),
    /** Recordatorio por correo de facturas vencidas con saldo (todas, o las indicadas). Solo enlace, sin PDF. */
    remindOverdue: (body: { ids?: string[]; force?: boolean } = {}) =>
        api.post<{ sent: number; failed: string[]; noEmail: string[]; recent: string[]; failReason?: string }>('/invoices/remind-overdue', body),

    // ── Público (sin auth, por publicToken) ──
    getPublic: (token: string) => api.get<PublicInvoice>(`/public/invoices/${token}`),
    /** Desde una factura del plan: el cliente pide cancelar el plan recurrente. */
    requestPlanCancel: (token: string, reason: string) => api.post<{ ok: boolean }>(`/public/invoices/${token}/cancel-plan`, { reason }),
    payPublicAgilPay: (token: string, card: AgilPayCardData, amount?: number) =>
        api.post<{ success: boolean; reference: string; amountPaid: number; balance: number; fullyPaid: boolean }>(
            `/public/invoices/${token}/pay-agilpay`, { ...card, ...(amount != null ? { amount } : {}) }),
    /** ATH Móvil (flujo con teléfono) — paso 1: crea el pago y dispara el push. */
    athCreate: (token: string, phoneNumber: string, amount?: number) =>
        api.post<{ ok: boolean; ecommerceId: string; authToken?: string | null; baselinePaid?: number }>(
            `/public/invoices/${token}/ath/create`, { phoneNumber, ...(amount != null ? { amount } : {}) }),
    /** ATH Móvil — paso 2 (polling): consulta estado, autoriza y registra cuando completa. */
    athStatus: (token: string, ecommerceId: string, authToken?: string | null, baselinePaid?: number) =>
        api.post<{ status: 'pending' | 'completed' | 'cancelled'; athStatus?: string; reference?: string; amountPaid?: number; balance?: number; fullyPaid?: boolean }>(
            `/public/invoices/${token}/ath/status`, { ecommerceId, authToken, ...(baselinePaid != null ? { baselinePaid } : {}) }),
};
