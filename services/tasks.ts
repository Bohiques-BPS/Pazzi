import { api } from './api';

// OJO: deben coincidir EXACTO con el enum TaskStatus de types.ts (así los filtra el tablero).
export type TaskStatus = 'Tareas por realizar' | 'En progreso' | 'Para aprobar' | 'Hecho';

export interface TaskAttachment {
  url: string;
  name?: string;
}

export interface TaskPayload {
  title: string;
  description?: string;
  /** Imágenes adjuntas a la tarea. */
  attachments?: TaskAttachment[];
  projectId?: string;
  status?: TaskStatus;
  section?: string | null;
  assignedEmployeeIds?: string[];
  order?: number;
  archived?: boolean;
  dueDate?: string | null;
  priority?: 'low' | 'medium' | 'high' | 'urgent' | null;
  /** Recordatorio programado (ISO) o null para desactivarlo. */
  remindAt?: string | null;
  /** Subtarea: id de la tarea padre. */
  parentTaskId?: string | null;
  /** Horario opcional (ISO); ambos null lo quitan. */
  startAt?: string | null;
  endAt?: string | null;
  /** Al guardar, correr en cadena las tareas siguientes que chocan (el usuario lo aceptó). */
  shiftConflicts?: boolean;
  /** Visible en el portal del cliente. */
  visibleToClient?: boolean;
  /** Repetición; null la quita. */
  recurrence?: import('../utils/taskRecurrence').TaskRecurrence | null;
}

/** Si al guardar se creó la siguiente repetición de la tarea, se avisa a la app para mostrarla. */
export const TASK_SPAWNED_EVENT = 'pazzi:task-spawned';
function announceSpawned<T>(r: T): T {
  const sp = (r as any)?.spawnedTask;
  if (sp && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(TASK_SPAWNED_EVENT, { detail: normalizeTaskFromApi(sp) }));
  }
  return r;
}

/** Choques de horario de una tarea (ver /tasks/schedule-check). Fechas en ISO. */
export interface ScheduleClash { kind: 'task' | 'visit' | 'meeting'; id: string; title: string; projectName: string | null; start: string; end: string; userNames: string[] }
export interface ScheduleMove { taskId: string; title: string; projectName: string | null; from: { start: string; end: string }; to: { start: string; end: string } }
export interface ScheduleCheckResult { conflicts: ScheduleClash[]; moves: ScheduleMove[]; blocked: ScheduleClash[] }

export interface TaskCommentRecord {
  id: string;
  taskId: string;
  senderId: string;
  text: string;
  timestamp: string;
  senderName?: string;
  imageUrl?: string | null;
  /** Última edición del texto por su autor (se muestra "editado"). */
  editedAt?: string | null;
}

export interface ChecklistItem {
  id: string;
  taskId: string;
  text: string;
  checked: boolean;
  order: number;
  assignedUserId?: string | null;
}

/** Sugerencia de la IA sobre cómo resolver una tarea. */
export interface TaskSolution {
  approach: string;
  steps: string[];
  tips?: string[];
}

export interface TaskRecord {
  id: string;
  title: string;
  description?: string | null;
  projectId?: string | null;
  status: TaskStatus;
  assignedEmployeeIds: string[];
  order?: number;
  archived: boolean;
  comments?: TaskCommentRecord[];
  attachments?: TaskAttachment[];
  approvalStatus?: 'pending' | 'approved' | 'rejected' | null;
  approvalRequestedByUserId?: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Normaliza una tarea del backend: deriva `assignedEmployeeIds` desde la relación `employees`
 * (TaskEmployee.userId). El backend NO devuelve `assignedEmployeeIds`; sin esto, el tablero y el
 * editor no muestran a nadie asignado.
 */
export function normalizeTaskFromApi<T extends Record<string, any>>(t: T): T {
  const employees = (t as any).employees;
  return {
    ...t,
    assignedEmployeeIds: Array.isArray(employees)
      ? employees.map((e: any) => e.userId)
      : (Array.isArray((t as any).assignedEmployeeIds) ? (t as any).assignedEmployeeIds : []),
  };
}

export const tasksService = {
  getAll: (filters?: { projectId?: string; status?: TaskStatus; archived?: boolean }) => {
    const q: any = { ...(filters || {}) };
    if (q.archived === true) q.archived = 'true'; else if (q.archived === false) delete q.archived;
    return api.get<any[]>('/tasks', q).then(rows => rows.map(normalizeTaskFromApi)) as Promise<TaskRecord[]>;
  },

  /** Tareas asignadas al usuario conectado (todos los proyectos), ordenadas por vencimiento. */
  getMine: (opts?: { includeDone?: boolean }) =>
    api.get<any[]>('/tasks/mine', opts?.includeDone ? { includeDone: '1' } : undefined),

  /** Una tarea completa, con su descripción entera (la lista de "Mis tareas" trae solo un resumen). */
  getById: (id: string) => api.get<any>(`/tasks/${id}`),

  create: (data: TaskPayload) => api.post<any>('/tasks', data).then(normalizeTaskFromApi) as Promise<TaskRecord>,

  /** Revisa choques de horario antes de guardar (no guarda nada). */
  scheduleCheck: (data: { taskId?: string; title?: string; startAt: string; endAt: string; userIds: string[] }) =>
    api.post<ScheduleCheckResult>('/tasks/schedule-check', data),

  /** Crea varias tareas en una sola llamada (ej. las sugeridas por la IA). */
  createBulk: (data: { projectId: string; tasks: TaskPayload[] }) =>
    api.post<{ created: number; tasks: TaskRecord[] }>('/tasks/bulk', data),

  /** Archiva (o restaura con archived=false) varias tareas del proyecto, p. ej. una columna completa. */
  archiveBulk: (data: { projectId: string; taskIds: string[]; archived?: boolean }) =>
    api.post<{ count: number; ids: string[]; archived: boolean }>('/tasks/archive-bulk', data),

  update: (id: string, data: Partial<TaskPayload>) =>
    api.put<any>(`/tasks/${id}`, data).then(announceSpawned).then(normalizeTaskFromApi) as Promise<TaskRecord>,

  /** `mentions` = userIds etiquetados con @ (el servidor los valida y les envía notificación). */
  addComment: (id: string, text: string, imageUrl?: string | null, mentions?: string[]) =>
    api.post<TaskCommentRecord>(`/tasks/${id}/comments`, { text, ...(imageUrl ? { imageUrl } : {}), ...(mentions && mentions.length ? { mentions } : {}) }),

  /** Personas que se pueden etiquetar en los comentarios: colaboradores del proyecto + gerente. */
  mentionable: (id: string) =>
    api.get<{ userId: string; name: string; role: string }[]>(`/tasks/${id}/mentionable`),

  /** El autor corrige el texto de su comentario. */
  updateComment: (id: string, commentId: string, text: string, mentions?: string[]) =>
    api.put<TaskCommentRecord & { notified?: number }>(`/tasks/${id}/comments/${commentId}`, { text, ...(mentions && mentions.length ? { mentions } : {}) }),

  /** Duplica la tarea (y opcionalmente colaboradores, checklist sin marcar y subtareas). */
  duplicate: (id: string, opts: { title?: string; dueDate?: string | null; status?: string; includeAssignees?: boolean; includeChecklist?: boolean; includeSubtasks?: boolean }) =>
    api.post<{ task: any; subtasks: any[] }>(`/tasks/${id}/duplicate`, opts)
      .then(r => ({ task: normalizeTaskFromApi(r.task) as TaskRecord, subtasks: r.subtasks.map(normalizeTaskFromApi) as TaskRecord[] })),

  getComments: (id: string) =>
    api.get<TaskCommentRecord[]>(`/tasks/${id}/comments`),

  delete: (id: string) =>
    api.delete<{ message: string }>(`/tasks/${id}`),

  /** Sugerencia de la IA sobre cómo resolver la tarea (enfoque + pasos + consejos). */
  suggestSolution: (id: string) =>
    api.post<TaskSolution>(`/tasks/${id}/ai-suggest`, {}),

  /** Notifica a los encargados del proyecto que la tarea necesita aprobación. */
  requestApproval: (id: string) =>
    api.post<{ notified: number }>(`/tasks/${id}/request-approval`, {}),

  /** Aprueba o rechaza una tarea pendiente; notifica al solicitante. */
  respondApproval: (id: string, decision: 'approved' | 'rejected', note?: string) =>
    api.post<any>(`/tasks/${id}/approval-decision`, { decision, ...(note ? { note } : {}) }).then(announceSpawned).then(normalizeTaskFromApi) as Promise<TaskRecord>,

  addChecklistItem: (taskId: string, text: string, assignedUserId?: string | null) =>
    api.post<ChecklistItem>(`/tasks/${taskId}/checklist`, assignedUserId ? { text, assignedUserId } : { text }),

  updateChecklistItem: (taskId: string, itemId: string, data: Partial<Pick<ChecklistItem, 'text' | 'checked' | 'assignedUserId'>>) =>
    api.put<ChecklistItem>(`/tasks/${taskId}/checklist/${itemId}`, data),

  deleteChecklistItem: (taskId: string, itemId: string) =>
    api.delete<{ message: string }>(`/tasks/${taskId}/checklist/${itemId}`),
};
