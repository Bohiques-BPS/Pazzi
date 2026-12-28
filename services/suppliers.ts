import { api } from './api';

export interface SupplierPayload {
  name: string;
  email: string;
  phone?: string | null;
  address?: string | null;
  contactName?: string | null;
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
  accountNumber?: string | null;
  taxId?: string | null;
  paymentTerms?: string | null;
  productTypes?: string | null;
  isDistributor?: boolean;
  isActive?: boolean;
  notes?: string | null;
  legacyBalance?: number | null;
  legacyPurchasesYTD?: number | null;
  legacyLastPurchase?: string | null;
}

export interface SupplierRecord extends SupplierPayload {
  id: string;
  createdAt: string;
}

export const suppliersService = {
  getAll: () => api.get<SupplierRecord[]>('/suppliers'),
  getById: (id: string) => api.get<SupplierRecord>(`/suppliers/${id}`),
  create: (data: SupplierPayload) => api.post<SupplierRecord>('/suppliers', data),
  update: (id: string, data: Partial<SupplierPayload>) => api.put<SupplierRecord>(`/suppliers/${id}`, data),
  delete: (id: string) => api.delete<{ message: string }>(`/suppliers/${id}`),

  /** Importación masiva desde Excel/CSV. Upsert por `legacyCode` (el "Numero" del sistema anterior). */
  bulkImport: (items: any[]) =>
    api.post<{ created: number; updated?: number; failedCount: number; failed: { row: number; error: string }[] }>('/suppliers/import', { items }),
};
