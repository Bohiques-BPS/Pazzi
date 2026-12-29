import { api } from './api';

export interface SaleFilters {
  branchId?: string;
  cajaId?: string;
  clientId?: string;
  projectId?: string;
  employeeId?: string;
  startDate?: string;
  endDate?: string;
  paymentStatus?: string;
  isReturn?: boolean;
}

export const salesService = {
  getAll: (filters?: SaleFilters) =>
    api.get<any[]>('/sales', filters as any),

  getById: (id: string) =>
    api.get<any>(`/sales/${id}`),

  create: (data: any) =>
    api.post<any>('/sales', data),

  addPayment: (saleId: string, data: { amountPaid: number; paymentMethodUsed: string; notes?: string }) =>
    api.post<any>(`/sales/${saleId}/payment`, data),

  /** Abono a múltiples facturas de un cliente (allocation). Devuelve el recibo generado. */
  /** Abono repartido entre varios documentos del cliente: ventas a crédito (`allocations`) y/o
   *  facturas del módulo Facturas (`invoiceAllocations`). En Cuentas por Cobrar salen juntas. */
  bulkPayment: (data: { clientId: string; method: string; reference?: string; note?: string; cashierName?: string; allocations: { saleId: string; amount: number }[]; invoiceAllocations?: { invoiceId: string; amount: number }[]; accountCredit?: number; cajaId?: string | null }) =>
    api.post<{ ok: boolean; total: number; count: number; receipt?: any; accountCredit?: number }>('/sales/bulk-payment', data),

  /** Recibos de pago (abonos) de la tienda, para reimprimir. */
  paymentReceipts: (limit?: number) =>
    api.get<any[]>(`/sales/payment-receipts${limit ? `?limit=${limit}` : ''}`),

  /** Envía por correo un recordatorio de pago de una venta a crédito. */
  sendReminder: (saleId: string, message?: string) =>
    api.post<{ sent: boolean; to: string }>(`/sales/${saleId}/send-reminder`, message ? { message } : {}),

  /** Envía por correo al cliente el recibo de un abono recién registrado. */
  sendReceipt: (saleId: string, data: { amountPaid: number; method: string; reference?: string }) =>
    api.post<{ sent: boolean; to: string }>(`/sales/${saleId}/send-receipt`, data),

  voidSale: (saleId: string) =>
    api.post<any>(`/sales/${saleId}/void`),
  remove: (saleId: string) =>
    api.delete<{ deleted: boolean; soft?: boolean; id: string }>(`/sales/${saleId}`),
  restore: (saleId: string) =>
    api.post<{ restored: boolean; id: string }>(`/sales/${saleId}/restore`),
  listDeleted: () =>
    api.get<any[]>(`/sales?deleted=1`),

  getReport: (filters?: { branchId?: string; startDate?: string; endDate?: string }) =>
    api.get<any>('/sales/report', filters as any),
};
