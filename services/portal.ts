import { api } from './api';
import type { ClientStatement } from './clients';
import type { InvoicePdfBusiness } from '../utils/invoiceClientPdf';

/** Negocio del que la persona es cliente. */
export interface PortalBusiness {
  storeOwnerId: string;
  name: string;
  logoUrl: string;
  projectsEnabled: boolean;
  sections?: { projects: boolean; documents: boolean; estimates: boolean; purchases: boolean; account: boolean };
  estimateApproval?: boolean;
  welcomeMessage?: string;
}

export interface PortalMe {
  user: { name: string; lastName: string; email: string; portalEmailNotices?: boolean } | null;
  /** false = debe confirmar su correo antes de ver sus datos. */
  emailVerified?: boolean;
  /** Vista previa del personal (solo lectura). */
  preview?: boolean;
  businesses: PortalBusiness[];
  clients: { id: string; storeOwnerId: string; name: string }[];
}

/** Factura o venta a crédito del cliente. */
export interface PortalDocument {
  key: string;
  type: 'invoice' | 'sale';
  id: string;
  number: number | null;
  label: string;
  date: string;
  dueDate: string | null;
  description: string;
  total: number;
  paid: number;
  balance: number;
  daysOverdue: number;
  /** Enlace de pago en línea (/pay/:token); solo facturas. */
  payToken: string | null;
  storeOwnerId: string;
  businessName: string;
}

export interface PortalPayment {
  date: string;
  amount: number;
  method: string | null;
  reference: string | null;
  doc: string;
  storeOwnerId: string;
  businessName: string;
}

export interface PortalAccount {
  today: string;
  businesses: PortalBusiness[];
  summary: {
    balance: number;
    openCount: number;
    overdueCount: number;
    overdueAmount: number;
    nextDue: { label: string; dueDate: string; balance: number; businessName: string; payToken: string | null } | null;
    activeProjects: number;
    /** Cotizaciones enviadas esperando su respuesta. */
    pendingEstimates?: number;
  };
  documents: PortalDocument[];
  payments: PortalPayment[];
}

export interface PortalLine { name: string; variationName?: string | null; bundleName?: string | null; quantity: number; unitPrice: number; discount?: number; lineTotal: number }
export interface PortalPaymentRow { date: string; amount: number; method: string }

export interface PortalPurchase {
  id: string; label: string; date: string; total: number; isReturn: boolean; paymentStatus: string; paymentMethod: string;
  credit: boolean; dueDate: string | null; balance: number; itemsCount: number; deliveryStatus: string | null;
  storeOwnerId: string; businessName: string;
}
export interface PortalPurchaseDetail {
  id: string; label: string; date: string; isReturn: boolean; originalSaleNumber: number | null; branchName: string;
  paymentStatus: string; paymentMethod: string; credit: boolean; dueDate: string | null;
  items: PortalLine[]; subtotal: number; discount: number; tax: number; total: number; paid: number; balance: number;
  payments: PortalPaymentRow[];
  delivery: { number: number | null; status: string; scheduledDate: string | null; timeWindow: string | null; trackingToken: string } | null;
  business: InvoicePdfBusiness | null;
}
export interface PortalLayaway {
  id: string; label: string; date: string; status: string; branchName: string; total: number; paid: number; balance: number; pct: number;
  items: PortalLine[]; payments: PortalPaymentRow[]; storeOwnerId: string; businessName: string;
}
export interface PortalDelivery {
  id: string; label: string; saleId: string | null; saleLabel: string | null; status: string; scheduledDate: string | null; timeWindow: string | null;
  address: string; deliveredAt: string | null; createdAt: string; trackingToken: string;
  items: { name: string; quantity: number; delivered: number }[]; storeOwnerId: string; businessName: string;
}
export interface PortalOrder {
  id: string; label: string; date: string; status: string; paymentMethod: string; total: number; address: string;
  items: PortalLine[]; storeOwnerId: string; businessName: string;
}

export interface PortalWallet {
  storeOwnerId: string; businessName: string; storeCredit: number;
  loyalty: { enabled: boolean; points: number; level: string | null; pointsPerDollar: number };
}
export interface PortalRecurringPlan {
  id: string; description: string; amount: number; every: string; mode: 'auto_charge' | 'invoice_link' | string; status: string;
  nextChargeDate: string | null; endDate: string | null; occurrences: { done: number; max: number } | null;
  cardLast4: string | null; enrollToken: string | null; canRequestCancel: boolean; cancelRequestedAt: string | null;
  charges: { date: string; amount: number; status: string; payToken: string | null; balance: number | null }[];
  storeOwnerId: string; businessName: string;
}

export interface PortalEstimateSummary {
  id: string; label: string; date: string; expiryDate: string | null; status: string; total: number; itemsCount: number;
  canDecide: boolean; decidedAt: string | null; storeOwnerId: string; businessName: string;
}

export interface PortalEstimateDetail {
  id: string; label: string; date: string; expiryDate: string | null; status: string;
  canDecide: boolean; decidedAt: string | null; decisionNote: string | null; notes: string | null;
  items: { name: string; variationName: string | null; note: string | null; bundleName: string | null; quantity: number; unitPrice: number; discount: number; lineTotal: number }[];
  subtotal: number; tax: number; total: number;
  client: { name: string; email: string };
  business: (InvoicePdfBusiness & { termsMode?: string; termsUrl?: string | null; termsText?: string | null }) | null;
}

export interface PortalProgress { done: number; total: number; pct: number | null }

export interface PortalProjectSummary {
  id: string; name: string; status: string; description: string; imageUrl: string | null;
  workStartDate: string | null; workEndDate: string | null;
  storeOwnerId: string; businessName: string;
  progress: PortalProgress;
  nextVisit: { date: string; startTime: string; title: string } | null;
}

export interface PortalTask {
  id: string; title: string; description: string; status: string; done: boolean;
  dueDate: string | null; section: string | null; updatedAt: string;
  attachments: { url: string; name: string }[];
}

export interface PortalProjectDetail {
  project: Omit<PortalProjectSummary, 'progress' | 'nextVisit'>;
  columns: string[];
  doneColumn: string;
  progress: PortalProgress;
  tasks: PortalTask[];
  visits: { id: string; title: string; date: string; startTime: string; endTime: string; status: string }[];
  meetings: { id: string; title: string; date: string; startTime: string; durationHours: number; meetLink: string | null; notes: string | null }[];
  invoices: { id: string; label: string; description: string | null; date: string; dueDate: string | null; total: number; paid: number; balance: number; payToken: string }[];
}

export interface PortalAgendaItem {
  kind: 'visit' | 'meeting'; id: string; title: string; date: string; startTime: string; endTime: string | null;
  status: string | null; meetLink: string | null; projectId: string | null; projectName: string; businessName: string;
}

export interface PortalDocument2 {
  id: string; kind: 'file' | 'link'; name: string; url: string; mimeType: string | null; size: number | null;
  createdAt: string; storeOwnerId: string; businessName: string;
}

const qs = (o: Record<string, string | null | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : '';
};

export const portalService = {
  me: () => api.get<PortalMe>('/portal/me'),
  account: (store?: string | null) => api.get<PortalAccount>(`/portal/account${qs({ store: store || null })}`),
  statement: (store: string, from?: string | null, to?: string | null) =>
    api.get<ClientStatement & { business: InvoicePdfBusiness }>(`/portal/statement${qs({ store, from, to })}`),
  projects: (store?: string | null) => api.get<PortalProjectSummary[]>(`/portal/projects${qs({ store: store || null })}`),
  project: (id: string) => api.get<PortalProjectDetail>(`/portal/projects/${encodeURIComponent(id)}`),
  agenda: (store?: string | null) => api.get<PortalAgendaItem[]>(`/portal/agenda${qs({ store: store || null })}`),
  sendVerifyEmail: () => api.post<{ ok: boolean; alreadyVerified?: boolean }>('/portal/verify-email', {}),
  estimates: (store?: string | null) => api.get<PortalEstimateSummary[]>(`/portal/estimates${qs({ store: store || null })}`),
  estimate: (id: string) => api.get<PortalEstimateDetail>(`/portal/estimates/${encodeURIComponent(id)}`),
  decideEstimate: (id: string, decision: 'accept' | 'reject', note?: string) =>
    api.post<{ ok: boolean; status: string }>(`/portal/estimates/${encodeURIComponent(id)}/decision`, { decision, note }),
  purchases: (store?: string | null) => api.get<PortalPurchase[]>(`/portal/purchases${qs({ store: store || null })}`),
  purchase: (id: string) => api.get<PortalPurchaseDetail>(`/portal/purchases/${encodeURIComponent(id)}`),
  layaways: (store?: string | null) => api.get<PortalLayaway[]>(`/portal/layaways${qs({ store: store || null })}`),
  deliveries: (store?: string | null) => api.get<PortalDelivery[]>(`/portal/deliveries${qs({ store: store || null })}`),
  orders: (store?: string | null) => api.get<PortalOrder[]>(`/portal/orders${qs({ store: store || null })}`),
  wallet: (store?: string | null) => api.get<PortalWallet[]>(`/portal/wallet${qs({ store: store || null })}`),
  recurring: (store?: string | null) => api.get<PortalRecurringPlan[]>(`/portal/recurring${qs({ store: store || null })}`),
  requestRecurringCancel: (id: string, reason?: string) => api.post<{ ok: boolean }>(`/portal/recurring/${encodeURIComponent(id)}/cancel-request`, { reason }),
  updateProfile: (data: { name?: string; lastName?: string; portalEmailNotices?: boolean }) => api.put<{ name: string; lastName: string; email: string; portalEmailNotices: boolean }>('/portal/profile', data),
  documents: (store?: string | null) => api.get<PortalDocument2[]>(`/portal/documents${qs({ store: store || null })}`),
};

/** Enlace de la página de pago / detalle de una factura. */
export const payUrl = (token: string) => `/pay/${encodeURIComponent(token)}`;
