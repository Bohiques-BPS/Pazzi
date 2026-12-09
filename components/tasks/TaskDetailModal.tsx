import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Modal, ConfirmationModal } from '../Modal';
import { Task } from '../../types';
import { useData } from '../../contexts/DataContext';
import { useAuth } from '../../contexts/AuthContext';
import { usePermissions } from '../../hooks/usePermissions';
import { inputFormStyle, BUTTON_PRIMARY_SM_CLASSES, BUTTON_SECONDARY_SM_CLASSES } from '../../constants';
import { ArchiveBoxIcon, PaperAirplaneIcon, ExclamationTriangleIcon, DeleteIcon } from '../icons';
import { RichTextEditor } from '../ui/RichTextEditor';
import { linkifyText } from '../../utils/linkify';
import { TextAutocomplete } from '../ui/TextAutocomplete';
import { MicButton } from '../ui/MicButton';
import { projectsService } from '../../services/projects';
import { tasksService, normalizeTaskFromApi, type TaskCommentRecord, type ChecklistItem, type TaskSolution, type TaskAttachment } from '../../services/tasks';
import { uploadImage } from '../../services/upload';
import { ApiError } from '../../services/api';
import { toast } from '../../hooks/useToast';
import { useTranslation } from '../../contexts/GlobalSettingsContext';
import { deleteWithUndo } from '../../utils/deleteWithUndo';
import { TaskScheduleFields, useScheduleGuard, applyScheduleMoves, isoToLocalDT, resolveSchedule } from './TaskSchedule';
import { TaskRecurrenceFields } from './TaskRecurrenceFields';
import type { TaskRecurrence } from '../../utils/taskRecurrence';
import { withProjectMembers } from '../../utils/projectMembers';
import { TaskCreateModal, type TaskPrefill } from './TaskCreateModal';

interface TaskDetailModalProps {
    task: Task;
    onClose: () => void;
    onSave: (taskId: string, updates: Partial<Omit<Task, 'id'>>) => void;
    onArchive: (taskId: string) => void;
    onDelete?: (taskId: string) => void;
    /** Devuelve la tarea a la lista si se pulsa "Deshacer" tras eliminarla (o si el borrado falla). */
    onRestore?: (task: Task) => void;
    /** Abrir otra tarea (subtarea) en el mismo modal. */
    onOpenTask?: (task: Task) => void;
    /** Secciones existentes del proyecto para autocompletar el campo Sección. */
    sections?: string[];
    /** Comentario a resaltar y mostrar al abrir (p. ej. desde una notificación de mención). */
    highlightCommentId?: string | null;
}

type MentionPerson = { userId: string; name: string; role: string };
const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const DuplicateIcon: React.FC = () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 mr-1" aria-hidden="true">
        <rect x="9" y="9" width="12" height="12" rx="2" />
        <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
    </svg>
);

const PRIORITY_OPTIONS: { value: Task['priority']; labelKey: string; cls: string }[] = [
    { value: null,     labelKey: 'cmpx.task.prio.none',   cls: '' },
    { value: 'low',    labelKey: 'cmpx.task.prio.low',    cls: 'text-blue-600' },
    { value: 'medium', labelKey: 'cmpx.task.prio.medium', cls: 'text-yellow-600' },
    { value: 'high',   labelKey: 'cmpx.task.prio.high',   cls: 'text-orange-600' },
    { value: 'urgent', labelKey: 'cmpx.task.prio.urgent', cls: 'text-red-600' },
];

export const TaskDetailModal: React.FC<TaskDetailModalProps> = ({ task, onClose, onSave, onArchive, onDelete, onRestore, onOpenTask, sections = [], highlightCommentId}) => {
    const { t } = useTranslation();
    const { currentUser } = useAuth();
    const { can } = usePermissions();
    const { getAllEmployees, projects, clients, tasks: allTasks, setTasks } = useData();

    // Encabezado: a qué proyecto (y cliente) pertenece la tarea, y de qué tarea es subtarea.
    // Útil al llegar desde una notificación o desde "Mis tareas", donde no se ve el proyecto.
    const taskProjectId: string | undefined = (task as any).projectId;
    const [fetchedProject, setFetchedProject] = useState<{ name: string; clientName?: string } | null>(null);
    const headerProject = useMemo(() => {
        const p: any = projects.find(x => x.id === taskProjectId);
        const fromTask: any = (task as any).project;
        const name = p?.name || fromTask?.name || fetchedProject?.name || '';
        const clientName = (p?.clientId && (clients.find(c => c.id === p.clientId) as any)?.name) || fromTask?.client?.name || p?.client?.name || fetchedProject?.clientName || '';
        return { name, clientName };
    }, [projects, clients, task, taskProjectId, fetchedProject]);
    useEffect(() => {
        if (!taskProjectId || headerProject.name) return;
        let alive = true;
        projectsService.getById(taskProjectId)
            .then((p: any) => { if (alive && p?.name) setFetchedProject({ name: p.name, clientName: p.client?.name }); })
            .catch(() => { /* sin acceso o sin conexión: el encabezado queda sin proyecto */ });
        return () => { alive = false; };
    }, [taskProjectId, headerProject.name]);
    const parentId: string | undefined = (task as any).parentTaskId || undefined;
    const [fetchedParent, setFetchedParent] = useState<any>(null);
    const parentTask: any = parentId ? (allTasks.find(x => x.id === parentId) || (fetchedParent?.id === parentId ? fetchedParent : null)) : null;
    useEffect(() => {
        if (!parentId || allTasks.some(x => x.id === parentId)) return;
        let alive = true;
        tasksService.getById(parentId)
            .then(t => { if (alive && t?.id) setFetchedParent(normalizeTaskFromApi(t)); })
            .catch(() => { /* sin acceso: solo se omite "Subtarea de" */ });
        return () => { alive = false; };
    }, [parentId, allTasks]);
    const [title, setTitle] = useState(task.title);
    const [description, setDescription] = useState(task.description || '');
    const [assignedIds, setAssignedIds] = useState<string[]>(task.assignedEmployeeIds || []);
    const [dueDate, setDueDate] = useState<string>(task.dueDate ? task.dueDate.split('T')[0] : '');
    const [schedStart, setSchedStart] = useState<string>(isoToLocalDT(task.startAt));
    const [schedEnd, setSchedEnd] = useState<string>(isoToLocalDT(task.endAt));
    const { guard, modal: scheduleModal } = useScheduleGuard();
    const [priority, setPriority] = useState<Task['priority']>(task.priority ?? null);
    // Recordatorio (campana + correo a los asignados).
    const isoToLocalInput = (iso?: string | null) => {
        if (!iso) return '';
        const d = new Date(iso);
        if (isNaN(d.getTime())) return '';
        const p = (n: number) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
    };
    const [reminderOn, setReminderOn] = useState<boolean>(!!task.remindAt);
    const [recurrence, setRecurrence] = useState<TaskRecurrence | null>(((task as any).recurrence as TaskRecurrence) || null);
    const [remindAt, setRemindAt] = useState<string>(isoToLocalInput(task.remindAt));
    const [section, setSection] = useState<string>(task.section || '');
    const [newComment, setNewComment] = useState('');
    const [comments, setComments] = useState<TaskCommentRecord[]>(((task as any).comments as TaskCommentRecord[]) || []);
    // Edición de un comentario propio (corregir errores).
    const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
    const [editCommentText, setEditCommentText] = useState('');
    const [savingComment, setSavingComment] = useState(false);
    // Personas etiquetadas mientras se edita un comentario (userId → nombre).
    const [editPickedMentions, setEditPickedMentions] = useState<Record<string, string>>({});
    const editCommentRef = useRef<HTMLTextAreaElement>(null);
    const saveCommentEdit = async (commentId: string) => {
        const text = editCommentText.trim();
        setSavingComment(true);
        try {
            // Solo las menciones elegidas que siguen escritas en el texto.
            const mentions = Object.entries(editPickedMentions).filter(([, name]) => text.includes(`@${name}`)).map(([id]) => id);
            const updated = await tasksService.updateComment(task.id, commentId, text, mentions);
            setComments(prev => prev.map(c => c.id === commentId ? { ...c, text: updated.text, editedAt: updated.editedAt } : c));
            setEditingCommentId(null);
            setEditPickedMentions({});
            setMention(null);
            const n = (updated as any).notified || 0;
            if (n) toast.success(n === 1 ? 'Se notificó a la persona mencionada.' : `Se notificó a ${n} personas mencionadas.`);
        } catch (err: any) {
            toast.error(err?.message || 'No se pudo editar el comentario.');
        } finally { setSavingComment(false); }
    };
    const [commentImage, setCommentImage] = useState<string | null>(null);
    const [uploadingCommentImg, setUploadingCommentImg] = useState(false);
    const commentFileRef = React.useRef<HTMLInputElement>(null);
    const [submitting, setSubmitting] = useState(false);
    const [sendingComment, setSendingComment] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [showArchiveConfirm, setShowArchiveConfirm] = useState(false);
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    // Duplicar (p. ej. el calendario de RRSS de cada mes): título, fecha, columna y qué copiar.
    // Duplicar: abre el formulario completo de "Añadir tarea" lleno con esta tarea (lo que se ve ahora).
    const [dupPrefill, setDupPrefill] = useState<TaskPrefill | null>(null);
    const [checklists, setChecklists] = useState<ChecklistItem[]>(((task as any).checklists as ChecklistItem[]) || []);
    const [newCheckItem, setNewCheckItem] = useState('');
    // IA: "¿cómo resuelvo esta tarea?"
    const [aiLoading, setAiLoading] = useState(false);
    const [aiSolution, setAiSolution] = useState<TaskSolution | null>(null);
    const [aiSelected, setAiSelected] = useState<Set<string>>(new Set());
    const [aiAdding, setAiAdding] = useState(false);
    const [requestingApproval, setRequestingApproval] = useState(false);
    const [zoomImage, setZoomImage] = useState<string | null>(null);
    const [approvalStatus, setApprovalStatus] = useState<'pending' | 'approved' | 'rejected' | null>((task as any).approvalStatus ?? null);
    const [respondingApproval, setRespondingApproval] = useState(false);
    const [visibleToClient, setVisibleToClient] = useState<boolean>(!!(task as any).visibleToClient);
    const [savingVisible, setSavingVisible] = useState(false);
    // Se guarda al instante (no depende de "Guardar cambios").
    const toggleVisibleToClient = async (next: boolean) => {
        setSavingVisible(true);
        setVisibleToClient(next);
        try {
            await tasksService.update(task.id, { visibleToClient: next });
            setTasks(prev => prev.map(tk => tk.id === task.id ? ({ ...tk, visibleToClient: next } as any) : tk));
            toast.success(next ? 'El cliente verá esta tarea en su portal.' : 'La tarea ya no se muestra en el portal del cliente.');
        } catch (err) {
            setVisibleToClient(!next);
            toast.error(err instanceof ApiError ? err.message : 'No se pudo actualizar la visibilidad.');
        } finally {
            setSavingVisible(false);
        }
    };
    // Quién puede aprobar/rechazar: gerentes o quien gestione tareas/edite proyectos.
    const canApprove = can('tasks.manage') || can('projects.edit');
    const projectColumns: string[] = useMemo(() => {
        const cols = (projects.find(p => p.id === (task as any).projectId) as any)?.taskColumns as string[] | undefined;
        return cols && cols.length ? cols : ['Tareas por realizar', 'En progreso', 'Para aprobar', 'Hecho'];
    }, [projects, task]);
    const openDuplicate = () => setDupPrefill({
        title: `${title} (copia)`, description, priority, dueDate, section,
        assignedIds, images: attachments, subtasks: subtasks.map(x => x.title), checklist: checklists.map(c => c.text),
    });
    const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
    const [addingSubtask, setAddingSubtask] = useState(false);
    const [subtaskToDelete, setSubtaskToDelete] = useState<Task | null>(null);
    const [attachments, setAttachments] = useState<TaskAttachment[]>(((task as any).attachments as TaskAttachment[]) || []);
    const [uploadingImg, setUploadingImg] = useState(false);
    const attachInputRef = useRef<HTMLInputElement>(null); // la zona punteada también abre el selector
    const [dragOver, setDragOver] = useState(false); // arrastrar imágenes sobre la zona

    // Solo se pueden asignar tareas a personas ASIGNADAS al proyecto. La asignación del proyecto
    // guarda User.id; los empleados enlazan con userId (o su propio id según el flujo), así que
    // matcheamos por ambos. Si el proyecto no tuviera asignados, caemos a todos (para no bloquear).
    const allEmployees = useMemo(() => {
        const project = projects.find(p => p.id === (task as any).projectId);
        // Proyecto desconocido (no cargado): no bloqueamos. Proyecto encontrado: SOLO sus asignados
        // (match por userId, id de empleado, o user.id anidado), aunque sean 0.
        const base = !project
            ? [...getAllEmployees()]
            : withProjectMembers(getAllEmployees().filter((e: any) => {
                const assigned = new Set((project.assignedEmployeeIds || []).map(String));
                return assigned.has(String(e.userId)) || assigned.has(String(e.id)) || assigned.has(String(e.user?.id));
            }), project); // + miembros sin ficha de empleado (p. ej. el gerente)
        // Incluir al USUARIO CONECTADO aunque no sea "colaborador" (p.ej. el gerente), para que pueda
        // asignarse/verse. Se agrega solo si no está ya en el pool.
        if (currentUser && !base.some((e: any) => String(e.id) === currentUser.id || String(e.userId) === currentUser.id)) {
            base.push({ id: currentUser.id, userId: currentUser.id, name: currentUser.name, lastName: (currentUser as any).lastName, profilePictureUrl: (currentUser as any).profilePictureUrl } as any);
        }
        return base;
    }, [getAllEmployees, projects, task, currentUser]);

    // Subtareas (hijas de esta tarea) desde el DataContext.
    const subtasks = useMemo(
        () => allTasks.filter(x => (x as any).parentTaskId === task.id && !x.archived),
        [allTasks, task.id],
    );
    const subtaskDone = subtasks.filter(s => s.status === 'Hecho').length;

    // Candidatos a responsable de ítem del checklist: asignados a la tarea (o el equipo del proyecto).
    const assigneeOptions = useMemo(() => {
        const pool = assignedIds.length
            ? allEmployees.filter((e: any) => assignedIds.includes(e.userId) || assignedIds.includes(e.id))
            : allEmployees;
        return pool.map((e: any) => ({ uid: (e.userId || e.id) as string, name: `${e.name} ${e.lastName || ''}`.trim() }));
    }, [allEmployees, assignedIds]);
    const assigneeName = (uid?: string | null) => uid ? (assigneeOptions.find(o => o.uid === uid)?.name || 'Responsable') : '';

    useEffect(() => {
        // Primero lo que venga en el objeto (muestra algo al instante)…
        setComments(((task as any).comments as TaskCommentRecord[]) || []);
        // …y luego recarga los comentarios REALES del servidor. Para subtareas (y tras reabrir),
        // el objeto en memoria puede no traer los comentarios, aunque sí están guardados en la DB.
        let alive = true;
        tasksService.getComments(task.id)
            .then(list => { if (alive && Array.isArray(list)) setComments(list); })
            .catch(() => { /* sin conexión: se conserva lo que ya había */ });
        return () => { alive = false; };
    }, [task]);

    // ── Menciones (@) en comentarios ──
    const [mentionable, setMentionable] = useState<MentionPerson[]>([]);
    useEffect(() => {
        let alive = true;
        tasksService.mentionable(task.id)
            .then(list => { if (alive && Array.isArray(list)) setMentionable(list); })
            .catch(() => { /* sin menciones: el comentario funciona igual */ });
        return () => { alive = false; };
    }, [task.id]);
    const commentInputRef = useRef<HTMLInputElement>(null);
    // Consulta activa tras "@": posición del @ y texto escrito después (hasta el cursor).
    const [mention, setMention] = useState<{ start: number; query: string; target: 'new' | 'edit' } | null>(null);
    const [mentionIndex, setMentionIndex] = useState(0);
    // Personas elegidas en este comentario (userId → nombre) para enviarlas al servidor.
    const [pickedMentions, setPickedMentions] = useState<Record<string, string>>({});
    const mentionMatches = useMemo(() => {
        if (!mention) return [] as MentionPerson[];
        const q = mention.query.trim().toLowerCase();
        return mentionable.filter(p => !q || p.name.toLowerCase().split(/\s+/).some(w => w.startsWith(q)) || p.name.toLowerCase().startsWith(q)).slice(0, 8);
    }, [mention, mentionable]);

    const updateMentionQuery = (value: string, caret: number, target: 'new' | 'edit' = 'new') => {
        const before = value.slice(0, caret);
        const at = before.lastIndexOf('@');
        if (at < 0 || (at > 0 && !/\s/.test(before[at - 1]))) { setMention(null); return; }
        const query = before.slice(at + 1);
        // Hasta dos palabras (nombre y apellido); sin saltos de línea.
        if (query.length > 40 || /\n/.test(query) || query.split(' ').length > 3) { setMention(null); return; }
        setMention({ start: at, query, target });
        setMentionIndex(0);
    };

    const pickMention = (p: MentionPerson) => {
        if (!mention) return;
        const isEdit = mention.target === 'edit';
        const input = isEdit ? editCommentRef.current : commentInputRef.current;
        const current = isEdit ? editCommentText : newComment;
        const caret = input?.selectionStart ?? current.length;
        const insert = `@${p.name} `;
        const next = current.slice(0, mention.start) + insert + current.slice(caret);
        if (isEdit) {
            setEditCommentText(next);
            setEditPickedMentions(prev => ({ ...prev, [p.userId]: p.name }));
        } else {
            setNewComment(next);
            setPickedMentions(prev => ({ ...prev, [p.userId]: p.name }));
        }
        setMention(null);
        const pos = mention.start + insert.length;
        requestAnimationFrame(() => { input?.focus(); input?.setSelectionRange(pos, pos); });
    };

    // Lista de personas para etiquetar (se muestra sobre el cuadro donde se escribe el "@").
    const renderMentionList = (target: 'new' | 'edit') => (mention && mention.target === target && mentionMatches.length > 0) ? (
        <ul className="absolute bottom-full left-0 mb-1 z-30 w-72 max-h-56 overflow-y-auto rounded-lg border border-neutral-200 dark:border-neutral-600 bg-white dark:bg-neutral-800 shadow-lg py-1">
            {mentionMatches.map((p, i) => (
                <li key={p.userId}>
                    <button
                        type="button"
                        onMouseDown={(e) => { e.preventDefault(); pickMention(p); }}
                        onMouseEnter={() => setMentionIndex(i)}
                        className={`w-full text-left px-3 py-1.5 flex items-center justify-between gap-2 text-sm ${i === mentionIndex ? 'bg-primary/10 text-primary' : 'text-neutral-700 dark:text-neutral-200'}`}
                    >
                        <span className="truncate">@{p.name}</span>
                        <span className="flex-shrink-0 text-[11px] text-neutral-400">{p.role}</span>
                    </button>
                </li>
            ))}
        </ul>
    ) : null;
    // Teclas del selector de menciones; devuelve true si la tecla se usó para el selector.
    const handleMentionKeys = (e: React.KeyboardEvent): boolean => {
        if (!(mention && mentionMatches.length > 0)) return false;
        if (e.key === 'ArrowDown') { e.preventDefault(); setMentionIndex(i => (i + 1) % mentionMatches.length); return true; }
        if (e.key === 'ArrowUp') { e.preventDefault(); setMentionIndex(i => (i - 1 + mentionMatches.length) % mentionMatches.length); return true; }
        if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pickMention(mentionMatches[mentionIndex] || mentionMatches[0]); return true; }
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setMention(null); return true; }
        return false;
    };

    // Nombres a resaltar en los comentarios (etiquetables + el usuario actual, que también puede ser mencionado).
    const mentionNames = useMemo(() => {
        const names = new Set(mentionable.map(p => p.name));
        if (currentUser) names.add(`${currentUser.name || ''} ${(currentUser as any).lastName || ''}`.trim());
        return Array.from(names).filter(Boolean).sort((a, b) => b.length - a.length);
    }, [mentionable, currentUser]);
    const renderCommentText = (text: string) => {
        if (!mentionNames.length) return linkifyText(text);
        const re = new RegExp(`(@(?:${mentionNames.map(escapeRegExp).join('|')}))`, 'g');
        return text.split(re).map((part, i) => (part.startsWith('@') && mentionNames.includes(part.slice(1)))
            ? <span key={i} className="font-semibold text-primary bg-primary/10 rounded px-0.5">{part}</span>
            : <React.Fragment key={i}>{linkifyText(part)}</React.Fragment>);
    };

    // Ir al comentario indicado (desde una notificación) y resaltarlo un momento.
    const [flashCommentId, setFlashCommentId] = useState<string | null>(null);
    const scrolledToRef = useRef<string | null>(null);
    useEffect(() => {
        if (!highlightCommentId || scrolledToRef.current === highlightCommentId) return;
        if (!comments.some(c => c.id === highlightCommentId)) return;
        scrolledToRef.current = highlightCommentId;
        requestAnimationFrame(() => {
            document.getElementById(`task-comment-${highlightCommentId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            setFlashCommentId(highlightCommentId);
            setTimeout(() => setFlashCommentId(null), 3000);
        });
    }, [highlightCommentId, comments]);

    // Mantener el checklist sincronizado en el estado global (DataContext) para que el badge
    // de la tarjeta y el tablero reflejen altas/bajas/toggles sin tener que recargar la página.
    useEffect(() => {
        setTasks(prev => prev.map(tk => tk.id === task.id ? ({ ...tk, checklists } as any) : tk));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [checklists]);

    // ¿Hay cambios sin guardar? (para preguntar antes de cerrar con clic fuera / Esc / X).
    // La descripción se compara como TEXTO: el editor puede reformatear el HTML al cargar.
    const plain = (html: string) => (html || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
    const isDirty = useMemo(() => {
        const sameIds = (a: string[], b: string[]) => [...a].sort().join('|') === [...b].sort().join('|');
        return title !== task.title
            || plain(description) !== plain(task.description || '')
            || !sameIds(assignedIds, task.assignedEmployeeIds || [])
            || dueDate !== (task.dueDate ? task.dueDate.split('T')[0] : '')
            || schedStart !== isoToLocalDT(task.startAt) || schedEnd !== isoToLocalDT(task.endAt)
            || (priority ?? null) !== (task.priority ?? null)
            || section.trim() !== (task.section || '')
            || reminderOn !== !!task.remindAt
            || (reminderOn && remindAt !== isoToLocalInput(task.remindAt))
            || JSON.stringify(recurrence || null) !== JSON.stringify((task as any).recurrence || null)
            || JSON.stringify(attachments.map(a => a.url)) !== JSON.stringify((((task as any).attachments as TaskAttachment[]) || []).map(a => a.url))
            // Texto escrito y aún no enviado (comentario, ítem de checklist, subtarea).
            || !!newComment.trim() || !!commentImage || !!newCheckItem.trim() || !!newSubtaskTitle.trim();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [title, description, assignedIds, dueDate, schedStart, schedEnd, priority, section, reminderOn, remindAt, recurrence, attachments, newComment, commentImage, newCheckItem, newSubtaskTitle, task]);

    const handleSave = async () => {
        if (!title.trim()) {
            setError(t('cmpx.task.title_required'));
            return;
        }
        // Recordatorio: si está activo requiere fecha/hora; si no, se envía null (desactivar).
        if (reminderOn && !remindAt) {
            setError('Elige la fecha y hora del recordatorio o desactívalo.');
            return;
        }
        const remindAtIso = reminderOn && remindAt ? new Date(remindAt).toISOString() : null;
        const { startAt, endAt } = resolveSchedule(schedStart, schedEnd); // horario opcional: a medias no bloquea
        if (startAt && endAt && endAt <= startAt) { setError('La hora de fin debe ser después de la de inicio.'); return; }
        // Solo se revisa el horario si cambió (o cambiaron los asignados de una tarea con horario).
        const sameIds = [...assignedIds].sort().join('|') === [...(task.assignedEmployeeIds || [])].sort().join('|');
        const scheduleTouched = schedStart !== isoToLocalDT(task.startAt) || schedEnd !== isoToLocalDT(task.endAt) || (!!startAt && !sameIds);
        setSubmitting(true);
        setError(null);
        try {
            const decision = scheduleTouched ? await guard({ taskId: task.id, title, startAt, endAt, userIds: assignedIds }) : 'keep';
            if (!decision) { setSubmitting(false); return; }
            const saved: any = await tasksService.update(task.id, {
                ...(scheduleTouched ? { startAt, endAt, shiftConflicts: decision === 'shift' } : {}),
                title,
                description,
                assignedEmployeeIds: assignedIds,
                dueDate: dueDate || null,
                priority: priority || null,
                section: section.trim() || null,
                remindAt: remindAtIso,
                attachments,
                recurrence,
            });
            onSave(task.id, { title, description, assignedEmployeeIds: assignedIds, dueDate: dueDate || null, priority: priority || null, section: section.trim() || null, remindAt: remindAtIso, attachments, startAt, endAt, recurrence } as any);
            applyScheduleMoves(setTasks, saved?.scheduleMoves);
            toast.success(t('cmpx.task.updated_ok'));
            onClose();
        } catch (err) {
            setError(err instanceof ApiError ? err.message : t('cmpx.task.save_error'));
        } finally {
            setSubmitting(false);
        }
    };

    const handleEmployeeToggle = (empId: string) => {
        setAssignedIds(prev =>
            prev.includes(empId) ? prev.filter(id => id !== empId) : [...prev, empId]
        );
    };

    const handleRequestApproval = async () => {
        setRequestingApproval(true);
        try {
            const res = await tasksService.requestApproval(task.id);
            setApprovalStatus('pending');
            setTasks(prev => prev.map(tk => tk.id === task.id ? ({ ...tk, approvalStatus: 'pending' } as any) : tk));
            toast.success(res.notified > 0 ? `Se notificó a ${res.notified} encargado(s) que la tarea necesita aprobación.` : 'Solicitud de aprobación enviada.');
        } catch (err) {
            toast.error(err instanceof ApiError ? err.message : 'No se pudo solicitar la aprobación.');
        } finally {
            setRequestingApproval(false);
        }
    };

    const handleRespondApproval = async (decision: 'approved' | 'rejected') => {
        setRespondingApproval(true);
        try {
            const updated = await tasksService.respondApproval(task.id, decision);
            // Refleja el nuevo estado/columna en el estado global.
            setTasks(prev => prev.map(tk => tk.id === task.id
                ? ({ ...tk, approvalStatus: decision, status: (updated as any).status ?? tk.status } as any)
                : tk));
            toast.success(decision === 'approved' ? 'Tarea aprobada. Se notificó al solicitante.' : 'Tarea rechazada. Se notificó al solicitante.');
            onClose();
        } catch (err) {
            toast.error(err instanceof ApiError ? err.message : 'No se pudo registrar la decisión.');
        } finally {
            setRespondingApproval(false);
        }
    };

    const handleArchive = async () => {
        setShowArchiveConfirm(true);
    };

    const confirmArchive = async () => {
        setShowArchiveConfirm(false);
        try {
            await tasksService.update(task.id, { archived: true });
            onArchive(task.id);
            toast.success(t('cmpx.task.archived_ok'));
            onClose();
        } catch (err) {
            toast.error(err instanceof ApiError ? err.message : t('cmpx.task.archive_error'));
        }
    };

    const confirmDelete = async () => {
        setShowDeleteConfirm(false);
        // Con "Deshacer": la tarea sale de la lista ya, pero se borra de verdad a los 6 segundos.
        if (onDelete && onRestore) {
            deleteWithUndo({
                label: 'Tarea', message: `Tarea "${task.title}" eliminada`, seconds: 6,
                optimisticRemove: () => onDelete(task.id),
                restore: () => onRestore(task),
                apiDelete: () => tasksService.delete(task.id),
                errorMessage: t('cmpx.task.delete_error'),
            });
            onClose();
            return;
        }
        try {
            await tasksService.delete(task.id);
            if (onDelete) onDelete(task.id);
            toast.success(t('cmpx.task.deleted_ok'));
            onClose();
        } catch (err) {
            toast.error(err instanceof ApiError ? err.message : t('cmpx.task.delete_error'));
        }
    };

    const handleImageFiles = async (files: File[]) => {
        const images = files.filter(f => f.type.startsWith('image/'));
        if (!images.length) return;
        setUploadingImg(true);
        try {
            for (const file of images) {
                if (file.size > 5 * 1024 * 1024) { toast.error(`"${file.name || 'imagen'}" supera 5 MB.`); continue; }
                const url = await uploadImage(file);
                setAttachments(prev => [...prev, { url, name: file.name || 'imagen' }]);
            }
        } catch {
            toast.error('No se pudo subir la imagen.');
        } finally {
            setUploadingImg(false);
        }
    };

    const handleAttachPaste = (e: React.ClipboardEvent) => {
        const files = Array.from(e.clipboardData?.files || []).filter(f => f.type.startsWith('image/'));
        if (files.length) { e.preventDefault(); handleImageFiles(files); }
    };

    const handleCommentImageFiles = async (files: File[]) => {
        const image = files.filter(f => f.type.startsWith('image/'))[0];
        if (!image) return;
        if (image.size > 5 * 1024 * 1024) { toast.error('La imagen supera 5 MB.'); return; }
        setUploadingCommentImg(true);
        try {
            const url = await uploadImage(image);
            setCommentImage(url);
        } catch {
            toast.error('No se pudo subir la imagen.');
        } finally {
            setUploadingCommentImg(false);
        }
    };

    const handleCommentPaste = (e: React.ClipboardEvent) => {
        const files = Array.from(e.clipboardData?.files || []).filter(f => f.type.startsWith('image/'));
        if (files.length) { e.preventDefault(); handleCommentImageFiles(files); }
    };

    const handleAddComment = async () => {
        const text = newComment.trim();
        if ((!text && !commentImage) || !currentUser) return;
        setSendingComment(true);
        try {
            // Solo las menciones que siguen escritas en el texto (pudieron borrarse después de elegirlas).
            const mentions = Object.entries(pickedMentions).filter(([, name]) => text.includes(`@${name}`)).map(([id]) => id);
            const comment = await tasksService.addComment(task.id, text, commentImage, mentions);
            setComments(prev => [...prev, comment]);
            setNewComment('');
            setCommentImage(null);
            setPickedMentions({});
            setMention(null);
            if (mentions.length) toast.success(mentions.length === 1 ? 'Se notificó a la persona mencionada.' : `Se notificó a ${mentions.length} personas mencionadas.`);
        } catch (err) {
            // Los 4xx comunes y 5xx ya los muestra el handler global (useApiErrorToasts).
            // Aquí solo cubrimos validación (400/422) para no duplicar el toast.
            if (err instanceof ApiError && (err.status === 400 || err.status === 422)) {
                toast.error(err.message);
            } else if (!(err instanceof ApiError)) {
                toast.error(t('cmpx.task.comment_error'));
            }
        } finally {
            setSendingComment(false);
        }
    };

    const handleAddCheckItem = async () => {
        const text = newCheckItem.trim();
        if (!text) return;
        // Optimista: limpiar el input de inmediato (sin deshabilitarlo) para no perder el foco
        // ni los caracteres que se sigan escribiendo mientras responde el servidor.
        setNewCheckItem('');
        const tempId = `tmp-${Date.now()}`;
        setChecklists(prev => [...prev, { id: tempId, text, checked: false } as any]);
        try {
            const item = await tasksService.addChecklistItem(task.id, text);
            setChecklists(prev => prev.map(c => c.id === tempId ? item : c));
        } catch {
            setChecklists(prev => prev.filter(c => c.id !== tempId));
            toast.error(t('cmpx.task.check_add_error'));
        }
    };

    const handleAskAi = async () => {
        setAiLoading(true);
        setAiSolution(null);
        setAiSelected(new Set());
        try {
            const sol = await tasksService.suggestSolution(task.id);
            setAiSolution(sol);
            // Preselecciona los pasos que no estén ya en el checklist.
            const existing = new Set(checklists.map(c => c.text.trim().toLowerCase()));
            setAiSelected(new Set((sol.steps || []).filter(s => !existing.has(s.trim().toLowerCase()))));
        } catch (err) {
            const msg = err instanceof ApiError
                ? ((err as any).code === 'gemini_not_configured'
                    ? 'La IA no está configurada en el servidor (falta GEMINI_API_KEY).'
                    : err.message)
                : 'No se pudo obtener la sugerencia de la IA.';
            toast.error(msg);
        } finally {
            setAiLoading(false);
        }
    };

    const toggleAiStep = (step: string) => {
        setAiSelected(prev => {
            const next = new Set(prev);
            if (next.has(step)) next.delete(step); else next.add(step);
            return next;
        });
    };

    const handleAddAiSteps = async () => {
        if (!aiSolution) return;
        const existing = new Set(checklists.map(c => c.text.trim().toLowerCase()));
        const toAdd = aiSolution.steps.filter(s => aiSelected.has(s) && !existing.has(s.trim().toLowerCase()));
        if (!toAdd.length) { toast.error('Selecciona al menos un paso nuevo.'); return; }
        setAiAdding(true);
        try {
            for (const step of toAdd) {
                const item = await tasksService.addChecklistItem(task.id, step);
                setChecklists(prev => [...prev, item]);
            }
            toast.success(`${toAdd.length} paso(s) añadido(s) al checklist.`);
            setAiSolution(null);
            setAiSelected(new Set());
        } catch {
            toast.error('No se pudieron añadir algunos pasos.');
        } finally {
            setAiAdding(false);
        }
    };

    const handleAssignChecklist = async (item: ChecklistItem, uid: string) => {
        const val = uid || null;
        setChecklists(prev => prev.map(c => c.id === item.id ? { ...c, assignedUserId: val } : c));
        try { await tasksService.updateChecklistItem(task.id, item.id, { assignedUserId: val }); }
        catch { setChecklists(prev => prev.map(c => c.id === item.id ? { ...c, assignedUserId: item.assignedUserId } : c)); toast.error(t('cmpx.task.check_add_error')); }
    };

    const handleAddSubtask = async () => {
        const title = newSubtaskTitle.trim();
        if (!title) return;
        setAddingSubtask(true);
        try {
            const created = await tasksService.create({ projectId: (task as any).projectId, title, parentTaskId: task.id, status: 'Tareas por realizar' as any });
            setTasks(prev => [...prev, { ...created, assignedEmployeeIds: (created as any).assignedEmployeeIds || [] } as any]);
            setNewSubtaskTitle('');
        } catch { toast.error('No se pudo crear la subtarea.'); }
        finally { setAddingSubtask(false); }
    };

    const confirmDeleteSubtask = async () => {
        const sub = subtaskToDelete;
        setSubtaskToDelete(null);
        if (!sub) return;
        const prevTasks = allTasks;
        setTasks(prev => prev.filter(t => t.id !== sub.id));
        try { await tasksService.delete(sub.id); }
        catch { setTasks(prevTasks); toast.error('No se pudo eliminar la subtarea.'); }
    };

    const handleToggleSubtask = async (sub: Task) => {
        const next = sub.status === 'Hecho' ? 'Tareas por realizar' : 'Hecho';
        setTasks(prev => prev.map(t => t.id === sub.id ? { ...t, status: next as any } : t));
        try { await tasksService.update(sub.id, { status: next as any }); }
        catch { setTasks(prev => prev.map(t => t.id === sub.id ? { ...t, status: sub.status } : t)); toast.error('No se pudo actualizar la subtarea.'); }
    };

    const handleToggleCheck = async (item: ChecklistItem) => {
        const updated = { ...item, checked: !item.checked };
        setChecklists(prev => prev.map(c => c.id === item.id ? updated : c));
        try { await tasksService.updateChecklistItem(task.id, item.id, { checked: updated.checked }); }
        catch { setChecklists(prev => prev.map(c => c.id === item.id ? item : c)); }
    };

    const handleDeleteCheckItem = async (itemId: string) => {
        setChecklists(prev => prev.filter(c => c.id !== itemId));
        try { await tasksService.deleteChecklistItem(task.id, itemId); }
        catch { toast.error(t('cmpx.task.check_delete_error')); }
    };

    const checkProgress = checklists.length > 0
        ? Math.round((checklists.filter(c => c.checked).length / checklists.length) * 100)
        : 0;

    const sortedComments = useMemo(
        () => [...comments].sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()),
        [comments]
    );

    // Barra de acciones en el pie FIJO del modal: Guardar siempre visible, sin hacer scroll.
    const detailFooter = (
        <div className="flex justify-between items-center gap-2 flex-wrap">
            <div className="flex gap-2 flex-wrap">
                {/* Aprobación: solicitar, aprobar/rechazar (encargados), o estado final. */}
                {approvalStatus === 'pending' ? (
                    canApprove ? (
                        <>
                            <button onClick={() => handleRespondApproval('approved')} disabled={respondingApproval} className={`${BUTTON_SECONDARY_SM_CLASSES} text-green-700 dark:text-green-300 hover:bg-green-50 dark:hover:bg-green-900/30 flex items-center disabled:opacity-50`}>
                                ✅ {respondingApproval ? '…' : 'Aprobar'}
                            </button>
                            <button onClick={() => handleRespondApproval('rejected')} disabled={respondingApproval} className={`${BUTTON_SECONDARY_SM_CLASSES} text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/40 flex items-center disabled:opacity-50`}>
                                ❌ {respondingApproval ? '…' : 'Rechazar'}
                            </button>
                        </>
                    ) : (
                        <span className="inline-flex items-center text-sm font-medium text-amber-600 dark:text-amber-400 px-2 py-1">⏳ Pendiente de aprobación</span>
                    )
                ) : approvalStatus === 'approved' ? (
                    <span className="inline-flex items-center text-sm font-medium text-green-700 dark:text-green-300 px-2 py-1">✅ Aprobada</span>
                ) : approvalStatus === 'rejected' ? (
                    <button onClick={handleRequestApproval} disabled={requestingApproval} className={`${BUTTON_SECONDARY_SM_CLASSES} text-primary hover:bg-primary/10 flex items-center disabled:opacity-50`} title="Volver a solicitar aprobación">
                        ❌ Rechazada · {requestingApproval ? 'Enviando…' : 'Reenviar'}
                    </button>
                ) : (
                    <button onClick={handleRequestApproval} disabled={requestingApproval} className={`${BUTTON_SECONDARY_SM_CLASSES} text-primary hover:bg-primary/10 flex items-center disabled:opacity-50`} title="Notifica a los encargados del proyecto que esta tarea necesita aprobación">
                        🔔 {requestingApproval ? 'Enviando…' : 'Solicitar aprobación'}
                    </button>
                )}
                {canApprove && (
                    <button onClick={openDuplicate} className={`${BUTTON_SECONDARY_SM_CLASSES} flex items-center`} title="Crear una copia de esta tarea">
                        <DuplicateIcon /> Duplicar
                    </button>
                )}
                <button onClick={handleArchive} className={`${BUTTON_SECONDARY_SM_CLASSES} text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-900/30 flex items-center`}>
                    <ArchiveBoxIcon className="w-4 h-4 mr-1" /> {t('cmpx.task.archive')}
                </button>
                {onDelete && (
                    <button onClick={() => setShowDeleteConfirm(true)} className={`${BUTTON_SECONDARY_SM_CLASSES} text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/50 flex items-center`}>
                        <DeleteIcon className="w-4 h-4 mr-1" /> {t('common.delete')}
                    </button>
                )}
            </div>
            <div className="space-x-2">
                <button onClick={onClose} className={BUTTON_SECONDARY_SM_CLASSES} disabled={submitting}>{t('common.cancel')}</button>
                <button onClick={handleSave} className={BUTTON_PRIMARY_SM_CLASSES} disabled={submitting}>
                    {submitting ? t('common.saving') : t('cmpx.task.save_changes')}
                </button>
            </div>
        </div>
    );

    return (
        <>
        <Modal
            isOpen={true}
            onClose={onClose}
            title={t('cmpx.task.details_title')}
            size="2xl"
            isDirty={isDirty && !submitting}
            footer={detailFooter}
            subtitle={headerProject.name ? (
                <span translate="no">
                    Proyecto:{' '}
                    <Link to={`/pm/projects/${taskProjectId}?tab=tasks`} className="font-medium text-primary hover:underline" title="Ir al proyecto">{headerProject.name}</Link>
                    {headerProject.clientName && <span> · {headerProject.clientName}</span>}
                    {parentTask && (
                        <span> · Subtarea de{' '}
                            {onOpenTask
                                ? <button type="button" onClick={() => onOpenTask(parentTask)} className="font-medium text-primary hover:underline">{parentTask.title}</button>
                                : <span className="font-medium">{parentTask.title}</span>}
                        </span>
                    )}
                </span>
            ) : undefined}
        >
            <div className="space-y-4">
                {error && (
                    <div className="p-3 rounded-md bg-red-50 border border-red-200 flex items-center text-red-700 text-sm">
                        <ExclamationTriangleIcon className="w-5 h-5 mr-2 flex-shrink-0" />
                        {error}
                    </div>
                )}

                <div>
                    <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('cmpx.task.title_label')}</label>
                    <div className="flex items-center gap-2">
                        <input
                            type="text"
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            className={inputFormStyle + ' flex-1'}
                        />
                        <MicButton
                            value={title}
                            onChange={setTitle}
                            title="Dictar el título"
                        />
                    </div>
                </div>

                {/* Priority + Due date in a row */}
                <div className="grid grid-cols-2 gap-3">
                    <div>
                        <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('cmpx.task.priority_label')}</label>
                        <select
                            value={priority ?? ''}
                            onChange={e => setPriority((e.target.value || null) as Task['priority'])}
                            className={inputFormStyle}
                        >
                            {PRIORITY_OPTIONS.map(opt => (
                                <option key={opt.value ?? 'none'} value={opt.value ?? ''}>{t(opt.labelKey)}</option>
                            ))}
                        </select>
                    </div>
                    <div className="min-w-0">
                        <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('cmpx.task.due_date')}</label>
                        <input
                            type="date"
                            value={dueDate}
                            onChange={e => setDueDate(e.target.value)}
                            className={inputFormStyle}
                        />
                    </div>
                </div>

                {/* Horario: se revisa que no choque con lo que ya tienen los asignados. */}
                <TaskScheduleFields start={schedStart} end={schedEnd} onChange={(s, e) => {
                    setSchedStart(s); setSchedEnd(e);
                    if (s && !dueDate) setDueDate(s.slice(0, 10));
                }} />
                {scheduleModal}

                {/* Sección / área del proyecto (ej. Diseño, Programación) */}
                <div>
                    <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('cmpx.task.section_label')}</label>
                    <TextAutocomplete
                        value={section}
                        onChange={setSection}
                        options={sections}
                        placeholder={t('cmpx.task.section_none')}
                        className={inputFormStyle}
                        listLabel={t('cmpx.task.section_existing') || 'Secciones existentes'}
                        createLabel={t('cmpx.task.section_create') || 'Crear «{q}»'}
                    />
                </div>

                {/* Portal del cliente: solo tareas principales de un proyecto. */}
                {(task as any).projectId && !(task as any).parentTaskId && (
                    <label className="flex items-start gap-2 rounded-md border border-neutral-200 dark:border-neutral-700 p-3 text-sm cursor-pointer">
                        <input type="checkbox" className="mt-0.5" checked={visibleToClient} disabled={savingVisible} onChange={e => toggleVisibleToClient(e.target.checked)} />
                        <span>
                            <span className="font-medium text-neutral-700 dark:text-neutral-200">Visible para el cliente en su portal</span>
                            <span className="block text-xs text-neutral-500 dark:text-neutral-400">Verá el título, la descripción, las fotos y el avance. Nunca los comentarios internos.</span>
                        </span>
                    </label>
                )}

                <TaskRecurrenceFields value={recurrence} onChange={setRecurrence} dueDate={dueDate} onNeedDate={setDueDate} />

                {/* Recordatorio: avisa a los asignados (campana + correo) en la fecha/hora elegida. */}
                <div className="rounded-md border border-neutral-200 dark:border-neutral-700 p-3">
                    <label className="flex items-center gap-2 text-sm font-medium text-neutral-700 dark:text-neutral-200 cursor-pointer">
                        <input
                            type="checkbox"
                            checked={reminderOn}
                            onChange={e => {
                                const on = e.target.checked;
                                setReminderOn(on);
                                if (on && !remindAt) {
                                    const base = dueDate
                                        ? new Date(dueDate + 'T09:00:00')
                                        : (() => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); return d; })();
                                    setRemindAt(isoToLocalInput(base.toISOString()));
                                }
                            }}
                            className="h-4 w-4"
                        />
                        🔔 Recordarme esta tarea
                    </label>
                    {reminderOn && (
                        <div className="mt-2">
                            <input
                                type="datetime-local"
                                value={remindAt}
                                onChange={e => setRemindAt(e.target.value)}
                                className={inputFormStyle}
                            />
                            <p className="text-xs text-neutral-500 mt-1">
                                Se enviará un aviso (campana y correo) a los responsables de la tarea en ese momento. Si no hay responsables, se te enviará a ti.
                            </p>
                        </div>
                    )}
                </div>

                <div>
                    <div className="flex items-center justify-between">
                        <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('cmpx.task.description_label')}</label>
                        <MicButton
                            onText={(text) => setDescription(prev => {
                                const base = (prev || '').trim();
                                // Añade el texto dictado al final del contenido existente.
                                return base ? `${base} ${text}` : text;
                            })}
                            title="Dictar la descripción"
                        />
                    </div>
                    <RichTextEditor
                        value={description}
                        onChange={setDescription}
                        placeholder={t('cmpx.task.description_ph')}
                    />
                </div>

                {/* Imágenes adjuntas (pegar con Ctrl+V o seleccionar) */}
                <div onPaste={handleAttachPaste} onDragOver={e => { if (e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); setDragOver(true); } }} onDragLeave={() => setDragOver(false)} onDrop={e => { e.preventDefault(); setDragOver(false); const files = Array.from(e.dataTransfer?.files || []).filter(f => f.type.startsWith('image/')); if (files.length) handleImageFiles(files); }}>
                    <div className="flex items-center justify-between">
                        <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">🖼️ Imágenes</label>
                        <label className="inline-flex items-center gap-1 text-xs text-primary hover:underline cursor-pointer" title="Pega una imagen (Ctrl+V) o selecciónala">
                            <input ref={attachInputRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { handleImageFiles(Array.from(e.target.files || [])); e.currentTarget.value = ''; }} />
                            {uploadingImg ? 'Subiendo…' : '+ Adjuntar'}
                        </label>
                    </div>
                    {attachments.length > 0 ? (
                        <div className="flex flex-wrap gap-2 mt-2">
                            {attachments.map((img, i) => (
                                <div key={i} className="relative group">
                                    <button type="button" onClick={() => setZoomImage(img.url)} title={img.name || 'imagen'} className="block">
                                        <img src={img.url} alt={img.name || 'imagen'} className="w-20 h-20 object-cover rounded border border-neutral-300 dark:border-neutral-600 cursor-zoom-in" />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setAttachments(prev => prev.filter((_, j) => j !== i))}
                                        className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-red-500 text-white text-xs flex items-center justify-center shadow"
                                        aria-label="Quitar imagen"
                                    >✕</button>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <button type="button" disabled={uploadingImg} onClick={() => attachInputRef.current?.click()} className={`mt-1 w-full border border-dashed rounded-md px-3 py-3 text-center text-xs transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary/40 ${dragOver ? 'border-primary bg-primary/10 text-primary' : 'border-neutral-300 dark:border-neutral-600 text-neutral-400 dark:text-neutral-500 hover:border-primary hover:text-primary'}`}>
                            {uploadingImg ? 'Subiendo…' : 'Haz clic para elegir una imagen, arrástrala aquí o pégala (Ctrl+V).'}
                        </button>
                    )}
                </div>

                <fieldset className="border dark:border-neutral-600 p-3 rounded">
                    <legend className="text-base font-medium px-1 text-neutral-700 dark:text-neutral-300">{t('cmpx.task.assign_collaborators')}</legend>
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-2 max-h-32 overflow-y-auto mt-2">
                        {allEmployees.map(emp => (
                            <label key={emp.id} className="flex items-center space-x-2 p-1.5 bg-neutral-100 dark:bg-neutral-700 rounded cursor-pointer hover:bg-neutral-200 dark:hover:bg-neutral-600">
                                <input
                                    type="checkbox"
                                    checked={assignedIds.includes(emp.id)}
                                    onChange={() => handleEmployeeToggle(emp.id)}
                                    className="form-checkbox h-4 w-4 text-primary focus:ring-primary"
                                />
                                <span className="text-base text-neutral-700 dark:text-neutral-200">{emp.name} {emp.lastName}</span>
                            </label>
                        ))}
                    </div>
                </fieldset>

                {/* Subtareas (árbol de tareas) */}
                <div className="border-t dark:border-neutral-700 pt-4">
                    <h4 className="text-sm font-semibold text-neutral-700 dark:text-neutral-200 mb-2">
                        ↳ Subtareas
                        {subtasks.length > 0 && <span className="ml-2 text-xs font-normal text-neutral-500">{subtaskDone}/{subtasks.length}</span>}
                    </h4>
                    {subtasks.length > 0 && (
                        <ul className="space-y-1 mb-2">
                            {subtasks.map(sub => (
                                <li key={sub.id} className="flex items-center gap-2 group p-1 rounded hover:bg-neutral-50 dark:hover:bg-neutral-700/50">
                                    <input
                                        type="checkbox"
                                        checked={sub.status === 'Hecho'}
                                        onChange={() => handleToggleSubtask(sub)}
                                        className="h-4 w-4 text-primary rounded border-neutral-300 dark:border-neutral-600 focus:ring-primary flex-shrink-0"
                                        title="Marcar subtarea como hecha"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => onOpenTask?.(sub)}
                                        disabled={!onOpenTask}
                                        className={`flex-1 text-left text-sm ${sub.status === 'Hecho' ? 'line-through text-neutral-400' : 'text-neutral-700 dark:text-neutral-200'} ${onOpenTask ? 'hover:text-primary' : ''}`}
                                    >
                                        {sub.title}
                                    </button>
                                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-700 text-neutral-500">{sub.status}</span>
                                    <button
                                        type="button"
                                        onClick={() => setSubtaskToDelete(sub)}
                                        className="opacity-0 group-hover:opacity-100 text-neutral-400 hover:text-red-500 transition-opacity p-0.5 flex-shrink-0"
                                        aria-label={`Eliminar subtarea ${sub.title}`}
                                        title="Eliminar subtarea"
                                    >
                                        ✕
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                    <div className="flex gap-2">
                        <input
                            type="text"
                            value={newSubtaskTitle}
                            onChange={e => setNewSubtaskTitle(e.target.value)}
                            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleAddSubtask(); } }}
                            placeholder="Añadir subtarea…"
                            className={inputFormStyle + ' flex-1 !py-1.5 text-sm'}
                            disabled={addingSubtask}
                        />
                        <button type="button" onClick={handleAddSubtask} disabled={addingSubtask || !newSubtaskTitle.trim()} className={BUTTON_SECONDARY_SM_CLASSES}>
                            {t('common.add')}
                        </button>
                    </div>
                </div>

                {/* Checklist */}
                <div className="border-t dark:border-neutral-700 pt-4">
                    <div className="flex items-center justify-between mb-2">
                        <h4 className="text-sm font-semibold text-neutral-700 dark:text-neutral-200">
                            ☑️ {t('cmpx.task.checklist')}
                            {checklists.length > 0 && (
                                <span className="ml-2 text-xs font-normal text-neutral-500">
                                    {checklists.filter(c => c.checked).length}/{checklists.length}
                                </span>
                            )}
                        </h4>
                        <button
                            type="button"
                            onClick={handleAskAi}
                            disabled={aiLoading}
                            title="La IA te sugiere cómo resolver esta tarea y arma el checklist"
                            className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-md bg-primary/10 text-primary hover:bg-primary/20 disabled:opacity-50"
                        >
                            {aiLoading ? '✨ Pensando…' : '🤖 ¿Cómo resuelvo esta tarea?'}
                        </button>
                    </div>

                    {/* Sugerencia de la IA */}
                    {aiSolution && (
                        <div className="mb-3 rounded-lg border border-primary/30 bg-primary/5 dark:bg-primary/10 p-3">
                            <div className="flex items-start justify-between gap-2">
                                <p className="text-sm text-neutral-700 dark:text-neutral-200"><span className="font-semibold">Enfoque:</span> {aiSolution.approach}</p>
                                <button type="button" onClick={() => setAiSolution(null)} className="text-neutral-400 hover:text-neutral-600 text-sm flex-shrink-0" aria-label="Cerrar sugerencia">✕</button>
                            </div>

                            {aiSolution.steps.length > 0 && (
                                <div className="mt-2">
                                    <p className="text-xs font-semibold text-neutral-500 mb-1">Pasos sugeridos (marca los que quieras añadir al checklist):</p>
                                    <ul className="space-y-1">
                                        {aiSolution.steps.map((step, i) => (
                                            <li key={i} className="flex items-start gap-2 text-sm">
                                                <input
                                                    type="checkbox"
                                                    checked={aiSelected.has(step)}
                                                    onChange={() => toggleAiStep(step)}
                                                    className="mt-0.5 h-4 w-4 text-primary rounded border-neutral-300 dark:border-neutral-600 focus:ring-primary flex-shrink-0"
                                                />
                                                <span className="text-neutral-700 dark:text-neutral-200">{step}</span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            )}

                            {aiSolution.tips && aiSolution.tips.length > 0 && (
                                <div className="mt-2">
                                    <p className="text-xs font-semibold text-neutral-500 mb-1">💡 Consejos:</p>
                                    <ul className="list-disc pl-5 space-y-0.5 text-xs text-neutral-600 dark:text-neutral-300">
                                        {aiSolution.tips.map((tip, i) => <li key={i}>{tip}</li>)}
                                    </ul>
                                </div>
                            )}

                            {aiSolution.steps.length > 0 && (
                                <div className="mt-3 flex items-center gap-2">
                                    <button type="button" onClick={handleAddAiSteps} disabled={aiAdding || aiSelected.size === 0} className={BUTTON_PRIMARY_SM_CLASSES}>
                                        {aiAdding ? t('common.saving') : `Añadir ${aiSelected.size || ''} al checklist`}
                                    </button>
                                    <button type="button" onClick={handleAskAi} disabled={aiLoading} className={BUTTON_SECONDARY_SM_CLASSES}>
                                        🔄 Regenerar
                                    </button>
                                </div>
                            )}
                        </div>
                    )}
                    {checklists.length > 0 && (
                        <>
                            <div className="w-full h-1.5 bg-neutral-200 dark:bg-neutral-600 rounded-full mb-2 overflow-hidden">
                                <div
                                    className="h-full bg-green-500 rounded-full transition-all duration-300"
                                    style={{ width: `${checkProgress}%` }}
                                />
                            </div>
                            <ul className="space-y-1 mb-2">
                                {checklists.map(item => (
                                    <li key={item.id} className="flex items-center gap-2 group p-1 rounded hover:bg-neutral-50 dark:hover:bg-neutral-700/50">
                                        <input
                                            type="checkbox"
                                            checked={item.checked}
                                            onChange={() => handleToggleCheck(item)}
                                            className="h-4 w-4 text-primary rounded border-neutral-300 dark:border-neutral-600 dark:bg-neutral-900 focus:ring-primary flex-shrink-0"
                                        />
                                        <span className={`flex-1 text-sm ${item.checked ? 'line-through text-neutral-400' : 'text-neutral-700 dark:text-neutral-200'}`}>
                                            {item.text}
                                        </span>
                                        {/* Responsable del ítem */}
                                        <select
                                            value={item.assignedUserId || ''}
                                            onChange={e => handleAssignChecklist(item, e.target.value)}
                                            title={item.assignedUserId ? `Responsable: ${assigneeName(item.assignedUserId)}` : 'Asignar responsable'}
                                            className="text-xs min-w-[140px] max-w-[190px] rounded border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-700 py-0.5 px-1 text-neutral-600 dark:text-neutral-200"
                                        >
                                            <option value="">Sin responsable</option>
                                            {assigneeOptions.map(o => <option key={o.uid} value={o.uid}>{o.name}</option>)}
                                            {/* Si el responsable actual ya no está en la lista, mostrarlo igual. */}
                                            {item.assignedUserId && !assigneeOptions.some(o => o.uid === item.assignedUserId) && (
                                                <option value={item.assignedUserId}>{assigneeName(item.assignedUserId)}</option>
                                            )}
                                        </select>
                                        <button
                                            type="button"
                                            onClick={() => handleDeleteCheckItem(item.id)}
                                            className="opacity-0 group-hover:opacity-100 text-neutral-400 hover:text-red-500 transition-opacity p-0.5"
                                            aria-label={t('cmpx.task.check_delete_aria')}
                                        >
                                            ✕
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        </>
                    )}
                    <div className="flex gap-2">
                        <input
                            type="text"
                            value={newCheckItem}
                            onChange={e => setNewCheckItem(e.target.value)}
                            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleAddCheckItem(); } }}
                            placeholder={t('cmpx.task.check_add_ph')}
                            className={inputFormStyle + ' flex-1 !py-1.5 text-sm'}
                        />
                        <button
                            type="button"
                            onClick={handleAddCheckItem}
                            disabled={!newCheckItem.trim()}
                            className={BUTTON_SECONDARY_SM_CLASSES}
                        >
                            {t('common.add')}
                        </button>
                    </div>
                </div>

                <div className="border-t dark:border-neutral-700 pt-4">
                    <h4 className="text-base font-semibold mb-2">{t('cmpx.task.comments', { count: sortedComments.length })}</h4>
                    <div className="space-y-3 max-h-48 overflow-y-auto pr-2 bg-neutral-50 dark:bg-neutral-700/50 p-2 rounded-md">
                        {sortedComments.length > 0 ? sortedComments.map(comment => (
                            <div key={comment.id} id={`task-comment-${comment.id}`} className={`text-base rounded-md transition-shadow ${flashCommentId === comment.id ? 'ring-2 ring-primary ring-offset-2 dark:ring-offset-neutral-800' : ''}`}>
                                <div className="flex justify-between items-baseline gap-2">
                                    <span className="font-semibold text-primary/80 dark:text-accent/80">{comment.senderName || t('cmpx.common.user')}</span>
                                    <span className="flex items-baseline gap-2 text-xs text-neutral-400">
                                        {comment.editedAt && <span className="italic" title={`Editado ${new Date(comment.editedAt).toLocaleString()}`}>(editado)</span>}
                                        {new Date(comment.timestamp).toLocaleString()}
                                        {/* Solo el autor puede corregir su comentario. */}
                                        {currentUser && comment.senderId === currentUser.id && editingCommentId !== comment.id && (
                                            <button type="button" onClick={() => { setEditingCommentId(comment.id); setEditCommentText(comment.text || ''); setEditPickedMentions({}); setMention(null); }} className="font-medium text-primary hover:underline">Editar</button>
                                        )}
                                    </span>
                                </div>
                                {editingCommentId === comment.id ? (
                                    <div className="space-y-1.5">
                                        <div className="relative">
                                        {renderMentionList('edit')}
                                        <textarea
                                            ref={editCommentRef}
                                            value={editCommentText}
                                            onChange={e => { setEditCommentText(e.target.value); updateMentionQuery(e.target.value, e.target.selectionStart ?? e.target.value.length, 'edit'); }}
                                            onBlur={() => setTimeout(() => setMention(m => (m?.target === 'edit' ? null : m)), 150)}
                                            placeholder={mentionable.length ? 'Usa @ para etiquetar' : undefined}
                                            onKeyDown={e => {
                                                if (handleMentionKeys(e)) return;
                                                if (e.key === 'Escape') { e.preventDefault(); setEditingCommentId(null); }
                                                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); saveCommentEdit(comment.id); }
                                            }}
                                            rows={3}
                                            autoFocus
                                            className="w-full text-sm p-2 rounded border border-primary/50 bg-white dark:bg-neutral-800 text-neutral-800 dark:text-neutral-100"
                                        />
                                        </div>
                                        <div className="flex justify-end gap-2">
                                            <button type="button" onClick={() => setEditingCommentId(null)} className={BUTTON_SECONDARY_SM_CLASSES}>{t('common.cancel')}</button>
                                            <button type="button" onClick={() => saveCommentEdit(comment.id)} disabled={savingComment || (!editCommentText.trim() && !comment.imageUrl)} className={`${BUTTON_PRIMARY_SM_CLASSES} disabled:opacity-50`}>{savingComment ? 'Guardando…' : 'Guardar'}</button>
                                        </div>
                                    </div>
                                ) : comment.text && <p className="text-neutral-700 dark:text-neutral-200 bg-white dark:bg-neutral-600/50 p-1.5 rounded whitespace-pre-wrap">{renderCommentText(comment.text)}</p>}
                                {comment.imageUrl && (
                                    <button type="button" onClick={() => setZoomImage(comment.imageUrl!)} className="inline-block mt-1">
                                        <img src={comment.imageUrl} alt="imagen" className="max-h-40 rounded border border-neutral-200 dark:border-neutral-600 cursor-zoom-in" />
                                    </button>
                                )}
                            </div>
                        )) : <p className="text-sm text-center text-neutral-500">{t('cmpx.task.no_comments')}</p>}
                    </div>

                    {/* Previsualización de la imagen adjunta al comentario */}
                    {commentImage && (
                        <div className="mt-3 relative inline-block">
                            <img src={commentImage} alt="adjunto" className="h-20 rounded border border-neutral-300 dark:border-neutral-600" />
                            <button
                                type="button"
                                onClick={() => setCommentImage(null)}
                                className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-red-500 text-white text-xs flex items-center justify-center shadow"
                                aria-label="Quitar imagen"
                            >✕</button>
                        </div>
                    )}
                    <div className="relative flex items-stretch gap-2 mt-3">
                        {/* Lista de personas para etiquetar al escribir "@" */}
                        {renderMentionList('new')}
                        <input
                            ref={commentInputRef}
                            type="text"
                            value={newComment}
                            onChange={e => { setNewComment(e.target.value); updateMentionQuery(e.target.value, e.target.selectionStart ?? e.target.value.length); }}
                            onKeyDown={(e) => {
                                if (handleMentionKeys(e)) return;
                                if (e.key === 'Enter') { e.preventDefault(); handleAddComment(); }
                            }}
                            onBlur={() => setTimeout(() => setMention(null), 150)}
                            onPaste={handleCommentPaste}
                            placeholder={mentionable.length ? 'Escribe un comentario… usa @ para etiquetar' : t('cmpx.task.comment_ph')}
                            className={inputFormStyle + " flex-grow"}
                            disabled={sendingComment}
                        />
                        <input ref={commentFileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { handleCommentImageFiles(Array.from(e.target.files || [])); e.currentTarget.value = ''; }} />
                        <button
                            type="button"
                            onClick={() => commentFileRef.current?.click()}
                            disabled={uploadingCommentImg || sendingComment}
                            title="Adjuntar o pegar una imagen"
                            className="flex-shrink-0 px-3 rounded-md border border-neutral-300 dark:border-neutral-600 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700 flex items-center justify-center disabled:opacity-50"
                        >
                            {uploadingCommentImg ? '…' : '🖼️'}
                        </button>
                        <button
                            type="button"
                            onClick={handleAddComment}
                            disabled={sendingComment || (!newComment.trim() && !commentImage)}
                            className="flex-shrink-0 px-4 rounded-md bg-primary text-white hover:bg-primary/90 flex items-center justify-center disabled:opacity-50"
                            aria-label="Enviar comentario"
                        >
                            <PaperAirplaneIcon className="w-4 h-4" />
                        </button>
                    </div>
                </div>

            </div>
        </Modal>
        <ConfirmationModal
            isOpen={showArchiveConfirm}
            onClose={() => setShowArchiveConfirm(false)}
            onConfirm={confirmArchive}
            title={t('cmpx.task.archive_confirm_title')}
            message={t('cmpx.task.archive_confirm_msg')}
            confirmButtonText={t('cmpx.task.archive')}
        />
        <TaskCreateModal
            status={dupPrefill ? projectColumns[0] : null}
            columns={projectColumns}
            prefill={dupPrefill}
            projectId={(task as any).projectId}
            sections={sections}
            assignSelf={false}
            onToggleAssignSelf={() => {}}
            onClose={() => setDupPrefill(null)}
            onCreated={(created) => {
                setTasks(prev => [...prev, ...(created as any[])]);
                toast.success(created.length > 1 ? `Tarea duplicada con ${created.length - 1} subtarea(s).` : 'Tarea duplicada.');
                // Abre la copia para seguir ajustándola.
                if (onOpenTask) onOpenTask(created[0] as any);
            }}
        />
        <ConfirmationModal
            isOpen={showDeleteConfirm}
            onClose={() => setShowDeleteConfirm(false)}
            onConfirm={confirmDelete}
            title={t('cmpx.task.delete_confirm_title')}
            message={t('cmpx.task.delete_confirm_msg')}
            confirmButtonText={t('pmx.common.yes_delete')}
        />
        <ConfirmationModal
            isOpen={!!subtaskToDelete}
            onClose={() => setSubtaskToDelete(null)}
            onConfirm={confirmDeleteSubtask}
            title="Eliminar subtarea"
            message={subtaskToDelete ? `¿Eliminar la subtarea "${subtaskToDelete.title}"? Esta acción no se puede deshacer.` : ''}
            confirmButtonText={t('pmx.common.yes_delete')}
        />
        {/* Visor de imagen (zoom en la misma página, sin abrir otra pestaña) */}
        {zoomImage && (
            <div
                className="fixed inset-0 z-[100] bg-black/80 flex items-center justify-center p-4 cursor-zoom-out"
                onClick={() => setZoomImage(null)}
                role="dialog"
                aria-label="Imagen ampliada"
            >
                <img src={zoomImage} alt="imagen ampliada" className="max-w-full max-h-full object-contain rounded shadow-2xl" onClick={(e) => e.stopPropagation()} />
                <button
                    type="button"
                    onClick={() => setZoomImage(null)}
                    className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/90 text-neutral-800 text-xl flex items-center justify-center shadow hover:bg-white"
                    aria-label="Cerrar"
                >✕</button>
            </div>
        )}
        </>
    );
};
