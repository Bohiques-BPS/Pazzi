import { api } from './api';
import type { EmployeePermissions, UserStatus } from '../types';

export interface EmployeePayload {
  name: string;
  lastName: string;
  email: string;
  employeeNumber?: number | null;
  role: string;
  hireDate?: string | null;
  address?: string | null;
  phone?: string | null;
  department?: string | null;
  salary?: number | null;
  bankName?: string | null;
  bankAccountNumber?: string | null;
  socialSecurityNumber?: string | null;
  profilePictureUrl?: string | null;
  pin?: string | null;
  emergencyContactName?: string | null;
  emergencyContactRelationship?: string | null;
  emergencyContactPhone?: string | null;
  /** Si true, crea un User vinculado y dispara invitación por email. */
  enableLogin?: boolean;
  /** Permisos a otorgar al User vinculado (ignored si enableLogin=false). */
  permissions?: EmployeePermissions;
  /** Acceso suspendido solo en este negocio. */
  accessDisabled?: boolean;
}

export interface EmployeeRecord extends EmployeePayload {
  id: string;
  userId?: string | null;
  user?: {
    id: string;
    email: string;
    status: UserStatus;
    lastLoginAt?: string | null;
    permissions?: { permissions: EmployeePermissions };
  } | null;
  createdAt: string;
  updatedAt: string;
}

export type TransferScope = 'leads' | 'tasks' | 'projects' | 'managers' | 'visits' | 'salesTeams' | 'deliveries';
export interface TransferCounts { leads: number; tasks: number; checklists: number; projects: number; managers: number; visits: number; salesTeams: number; deliveries: number }

export const employeesService = {
  getAll: () => api.get<EmployeeRecord[]>('/employees'),
  getById: (id: string) => api.get<EmployeeRecord>(`/employees/${id}`),
  create: (data: EmployeePayload) => api.post<EmployeeRecord>('/employees', data),
  update: (id: string, data: Partial<EmployeePayload>) => api.put<EmployeeRecord>(`/employees/${id}`, data),
  delete: (id: string) => api.delete<{ message: string }>(`/employees/${id}`),
  assignNumbers: () => api.post<{ assigned: number }>('/employees/assign-numbers'),
  /** Conteo de lo que se transferiría de un colaborador (solo lo pendiente por defecto). */
  transferPreview: (fromUserId: string, onlyOpen = true) =>
    api.get<{ onlyOpen: boolean; counts: TransferCounts }>(`/employees/transfer-work/preview?fromUserId=${encodeURIComponent(fromUserId)}&onlyOpen=${onlyOpen ? 1 : 0}`),
  /** Pasa leads, tareas, proyectos, visitas… de una persona a otra. */
  transferWork: (body: { fromUserId: string; toUserId: string; scopes: TransferScope[]; onlyOpen: boolean; removeSource: boolean }) =>
    api.post<{ ok: boolean; result: Partial<Record<TransferScope | 'checklists', number>> }>('/employees/transfer-work', body),
};
