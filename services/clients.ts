import type { CrmFile, CrmFileInput } from '../components/ui/CrmFilesPanel';
import { api } from './api';

export interface ClientRecord {
  id: string;
  name: string;
  lastName?: string;
  email?: string;
  phone?: string;
  address?: string;
  clientType?: string;
  companyName?: string;
  taxId?: string;
  creditLimit?: number;
  paymentTerms?: string;
  priceLevel?: string;
  isLoss?: boolean;
  isActive?: boolean;
  createdAt?: string;
  updatedAt?: string;
  /** Computados por el backend cuando se pide includeCredit/withBalance/withLayaway. */
  outstandingBalance?: number;
  activeLayaways?: number;
}

export interface ClientSaleRecent {
  id: string;
  date: string;
  totalAmount: number;
  paymentMethod: string;
  paymentStatus: string;
  isReturn: boolean;
  projectId?: string | null;
  items: Array<{
    id: string;
    productId: string;
    quantity: number;
    unitPrice: number;
    product?: { id: string; name: string };
  }>;
  caja?: { id: string; name: string };
  branch?: { id: string; name: string };
  payments: Array<{
    id: string;
    amountPaid: number;
    paymentDate: string;
    paymentMethodUsed: string;
  }>;
}

export interface ClientEstimateRecent {
  id: string;
  date: string;
  totalAmount: number;
  status: string;
  items: Array<{
    id: string;
    productId: string;
    quantity: number;
    unitPrice: number;
    product?: { id: string; name: string };
  }>;
}

export interface ClientLayawayRecent {
  id: string;
  date: string;
  totalAmount: number;
  status: string;
  items: Array<{
    id: string;
    productId: string;
    quantity: number;
    unitPrice: number;
    product?: { id: string; name: string };
  }>;
  payments: Array<{ id: string; amountPaid: number; paymentDate: string }>;
}

export interface ClientProjectRecent {
  id: string;
  name: string;
  status: string;
  createdAt: string;
}

export interface ClientReceivable {
  saleId: string;
  saleDate: string;
  totalAmount: number;
  paid: number;
  balance: number;
  dueDate: string | null;
  daysOverdue: number;
  paymentStatus: string;
  projectId?: string | null;
}

export interface ClientTopProduct {
  productId: string;
  name: string;
  unitPrice: number;
  totalQuantity: number;
}

export interface ClientSummary {
  client: ClientRecord;
  summary: {
    totalRevenue: number;
    totalSalesCount: number;
    totalProjects: number;
    totalEstimates: number;
    totalLayaways: number;
    totalPaid: number;
    totalBalance: number;
    accountsReceivableCount: number;
    accountsReceivableTotal: number;
    periodDays: number;
  };
  recentSales: ClientSaleRecent[];
  recentEstimates: ClientEstimateRecent[];
  recentLayaways: ClientLayawayRecent[];
  projects: ClientProjectRecent[];
  accountsReceivable: ClientReceivable[];
  topProducts: ClientTopProduct[];
}

/** Una línea del recibo de abono. `saleId` es el id del documento, sea venta o factura;
 *  `kind`/`invoiceNumber` solo vienen en los recibos nuevos (los viejos son todos de venta). */
export interface PaymentReceiptAllocation { saleId: string; saleNumber: number | null; amount: number; balanceAfter: number; kind?: 'sale' | 'invoice'; invoiceNumber?: number | null; }
export interface PaymentReceipt {
  id: string;
  receiptNumber: number;
  clientId: string;
  clientName?: string | null;
  date: string;
  method: string;
  reference?: string | null;
  totalPaid: number;
  /** Parte del pago que quedó como saldo a favor (incluida en totalPaid). */
  accountCredit?: number | null;
  balanceAfter: number;
  cashierName?: string | null;
  allocations: PaymentReceiptAllocation[];
}

/** Estado de cuenta (GET /clients/:id/statement). */
export interface StatementPayment { date: string; amount: number; method: string | null; reference: string | null }
export interface StatementDocument {
  key: string; type: 'sale' | 'invoice'; id: string; number: number | null; label: string;
  date: string; dueDate: string | null; description: string;
  total: number; paid: number; balance: number; daysOverdue: number; payments: StatementPayment[];
}
export interface StatementMovement {
  date: string; kind: 'charge' | 'payment'; doc: string; description: string; amount: number;
  method?: string | null; reference?: string | null; balance: number;
}
export interface ClientStatement {
  mode: 'general' | 'selected';
  generatedAt: string; today: string; from: string | null; to: string | null; timezone: string;
  client: { id: string; name: string; lastName: string; displayName: string | null; companyName: string | null; email: string | null; phone: string | null; address: string | null; creditLimit: number | null };
  openingBalance: number; closingBalance: number;
  movements: StatementMovement[]; documents: StatementDocument[];
  aging: { current: number; d1_30: number; d31_60: number; d61_90: number; d90p: number };
  totals: { charged: number; paid: number; balance: number; accountBalance: number };
}

export const clientsService = {
  getAll: (filters?: { search?: string; clientType?: string; isActive?: boolean; withBalance?: boolean; withLayaway?: boolean; includeCredit?: boolean }) =>
    api.get<ClientRecord[]>('/clients', filters as any),

  getById: (id: string) => api.get<ClientRecord>(`/clients/${id}`),

  getSummary: (id: string, params?: { period?: number }) =>
    api.get<ClientSummary>(`/clients/${id}/summary`, params as any),

  /** Asigna el límite de crédito del cliente. Exige PIN de supervisor (gerente). */
  setCreditLimit: (id: string, creditLimit: number, pin: string) =>
    api.put<{ id: string; creditLimit: number }>(`/clients/${id}/credit-limit`, { creditLimit, pin }),

  /** Estado de cuenta: general (con período) o de documentos elegidos (docs = ['i:<id>', 's:<id>']). */
  getStatement: (id: string, params: { from?: string; to?: string; docs?: string[] } = {}) =>
    api.get<ClientStatement>(`/clients/${id}/statement`, {
      ...(params.from ? { from: params.from } : {}), ...(params.to ? { to: params.to } : {}),
      ...(params.docs && params.docs.length ? { docs: params.docs.join(',') } : {}),
    } as any),

  /** Envía el estado de cuenta (PDF generado en el navegador) al correo del cliente u otro. */
  emailStatement: (id: string, body: { to?: string | null; pdfBase64: string; filename?: string; balance?: number; periodLabel?: string; message?: string | null }) =>
    api.post<{ ok: boolean; to: string; delivered: boolean }>(`/clients/${id}/statement/email`, body),

  /** Invita (o vuelve a invitar) al cliente a su portal: crea su acceso y le envía el enlace para crear la contraseña. */
  invitePortal: (id: string) =>
    api.post<{ ok: boolean; created: boolean; alreadyActive?: boolean; staff?: boolean; to: string; emailSent: boolean; emailError?: string | null; activationLink: string | null }>(`/clients/${id}/portal-invite`, {}),

  /** Estado del acceso al portal por cliente: none (sin entrada) | invited | active | blocked | disabled. */
  portalAccess: () => api.get<Record<string, 'invited' | 'active' | 'blocked' | 'disabled'>>('/clients/portal-access'),

  /** Quita el acceso al portal SOLO para este negocio (no borra nada; se devuelve volviendo a invitar). */
  revokePortal: (id: string) => api.post<{ ok: boolean }>(`/clients/${id}/portal-revoke`, {}),

  /** Qué secciones ve el cliente en el portal de este negocio. */
  portalConfig: () => api.get<PortalConfig>('/clients/portal-config'),
  savePortalConfig: (cfg: PortalConfig) => api.put<PortalConfig>('/clients/portal-config', cfg),
  /** Clientes con cuenta del portal (estado y último ingreso). */
  portalAccesses: () => api.get<{ rows: PortalAccessRow[]; clientsWithEmail: number }>('/clients/portal-accesses'),

  /** Histórico de recibos de pago (abonos) del cliente. */
  getPaymentReceipts: (id: string) =>
    api.get<PaymentReceipt[]>(`/clients/${id}/payment-receipts`),

  create: (data: Partial<ClientRecord>) => api.post<ClientRecord>('/clients', data),

  bulkImport: (items: any[]) =>
    api.post<{ created: number; updated?: number; failedCount: number; failed: { row: number; error: string }[] }>('/clients/import', { items }),

  // Archivos y enlaces (propuestas, contratos, PDF, Drive…)
  listFiles: (id: string) => api.get<CrmFile[]>(`/clients/${id}/files`),
  addFile: (id: string, data: CrmFileInput) => api.post<CrmFile>(`/clients/${id}/files`, data),
  shareFile: (id: string, fileId: string, shared: boolean) => api.put<CrmFile>(`/clients/${id}/files/${fileId}/share`, { shared }),
  deleteFile: (id: string, fileId: string) => api.delete<{ ok: boolean }>(`/clients/${id}/files/${fileId}`),

  update: (id: string, data: Partial<ClientRecord>) =>
    api.put<ClientRecord>(`/clients/${id}`, data),

  delete: (id: string) => api.delete<{ message: string }>(`/clients/${id}`),
};

export interface PortalConfig {
  sections: { projects: boolean; documents: boolean; estimates: boolean; purchases: boolean; account: boolean };
  estimateApproval: boolean;
  welcomeMessage: string;
}
export interface PortalAccessRow {
  clientId: string;
  name: string;
  email: string;
  status: 'active' | 'invited' | 'blocked' | 'disabled';
  lastLoginAt: string | null;
  since: string;
}
