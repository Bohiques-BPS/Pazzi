import { api } from './api';
import type { ClientStatement } from './clients';
import type { InvoicePdfBusiness } from '../utils/invoiceClientPdf';

/** Negocio del que la persona es cliente. */
export interface PortalBusiness {
  storeOwnerId: string;
  name: string;
  logoUrl: string;
  projectsEnabled: boolean;
}

export interface PortalMe {
  user: { name: string; lastName: string; email: string } | null;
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
  };
  documents: PortalDocument[];
  payments: PortalPayment[];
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
};

/** Enlace de la página de pago / detalle de una factura. */
export const payUrl = (token: string) => `/pay/${encodeURIComponent(token)}`;
