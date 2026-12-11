
import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useParams, useSearchParams, useNavigate, Link } from 'react-router-dom';
import { useData } from '../../contexts/DataContext';
import { canAccessProjects, employeeEffectivePermissions } from '../../utils/employeePermissions';
import { Project, ProjectFormData, UserRole, ProjectStatus, ChatMessage as ChatMessageType, Client, Employee, ProjectWorkMode, WorkDayTimeRange, Product as ProductType, ProjectResource, ProjectPriority, CustomProjectResource } from '../../types';
import { ProjectTaskBoard } from '../../components/tasks/ProjectTaskBoard';
import { ProjectMeetingsTab } from '../../components/pm/ProjectMeetingsTab';
import { ProjectHistoryTab } from '../../components/pm/ProjectHistoryTab';
import { ArrowUturnLeftIcon, PaperAirplaneIcon, UserGroupIcon, ChatBubbleLeftRightIcon, VideoCameraIcon, PhoneIcon, TrashIconMini, CalendarDaysIcon, ClockIcon, PlusIcon, DocumentArrowDownIcon, DocumentArrowUpIcon, ChevronDownIcon, EyeIcon } from '../../components/icons';
import { inputFormStyle, BUTTON_SECONDARY_SM_CLASSES, BUTTON_PRIMARY_SM_CLASSES, PROJECT_STATUS_OPTIONS } from '../../constants';
import { RichTextEditor } from '../../components/ui/RichTextEditor';
import { MicButton } from '../../components/ui/MicButton';
import { PaperClipIcon } from '../../components/icons';
import { useAuth } from '../../contexts/AuthContext';
import { usePermissions } from '../../hooks/usePermissions';
import { ChatMessageItem } from './ChatMessageItem';
import { CallModal } from '../../components/CallModal';
import { ConfirmationModal } from '../../components/Modal';
import { ClientDetailViewModal } from '../../components/ui/ClientDetailViewModal';
import { ClientAutocomplete } from '../../components/ui/ClientAutocomplete';
import { MoneyInput } from '../../components/ui/MoneyInput';
import { ClientFormModal } from './ClientFormModal';
import { useTranslation } from '../../contexts/GlobalSettingsContext'; // Added import
import { toast } from 'react-hot-toast';
import { projectsService, normalizeProjectFromApi } from '../../services/projects';
import { chatService, type ChatMessageRecord } from '../../services/chat';
import { whatsappService } from '../../services/whatsapp';
import { getSocket, joinProjectRoom } from '../../services/socket';
import { markProjectChatRead, registerOpenChat } from '../../hooks/useChatUnread';
import { ApiError, API_URL } from '../../services/api';
import { ProjectInvoicesTab } from '../../components/pm/ProjectInvoicesTab';
import { ClientProjectsPanel } from '../../components/pm/ClientProjectsPanel';
import { ProjectJoinRequestsPanel } from '../../components/pm/ProjectJoinRequestsPanel';
import { formatNumber } from '../../utils/numberFormat';
import { TimeSelect } from '../../components/ui/TimePicker';
import { shrinkImage, fileTooBig, IMAGE_MAX_SIDE } from '../../utils/imageFile';


type ActiveTab = 'details' | 'chat' | 'tasks' | 'seguimiento' | 'historico';

/** Lista de días de trabajo como tarjetas (mes + número, día de la semana), ordenadas por fecha. */
const WorkDayList: React.FC<{ items: { key: string; date: string; detail?: string; onRemove: () => void }[] }> = ({ items }) => {
    if (!items.length) return null;
    const today = new Date().toISOString().split('T')[0];
    const sorted = [...items].sort((a, b) => a.date.localeCompare(b.date));
    return (
        <div className="mt-3">
            <p className="mb-2 text-xs font-medium text-neutral-500 dark:text-neutral-400">
                {items.length === 1 ? '1 día programado' : `${items.length} días programados`}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-64 overflow-y-auto pr-1">
                {sorted.map(it => {
                    const d = new Date(it.date + 'T00:00:00');
                    const past = it.date < today;
                    const weekday = d.toLocaleDateString('es-ES', { weekday: 'long' });
                    return (
                        <div key={it.key} className={`group flex items-center gap-3 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 py-2 ${past ? 'opacity-60' : ''}`}>
                            <div className="flex w-11 flex-shrink-0 flex-col items-center rounded-md bg-primary/10 py-1 text-primary">
                                <span className="text-[10px] font-semibold uppercase leading-none">{d.toLocaleDateString('es-ES', { month: 'short' }).replace('.', '')}</span>
                                <span className="text-lg font-bold leading-tight">{d.getDate()}</span>
                            </div>
                            <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-medium capitalize text-neutral-800 dark:text-neutral-100">{weekday}</p>
                                <p className="truncate text-xs text-neutral-500 dark:text-neutral-400">{it.detail || d.getFullYear()}{past ? ' · pasado' : ''}</p>
                            </div>
                            <button type="button" onClick={it.onRemove} title="Quitar día" aria-label={`Quitar ${it.date}`} className="flex-shrink-0 rounded-md p-1.5 text-neutral-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/30 dark:hover:text-red-400">
                                <TrashIconMini />
                            </button>
                        </div>
                    );
                })}
            </div>
        </div>
    );
};

export const ProjectDetailPage: React.FC = () => {
    const { t } = useTranslation();
    const { projectId } = useParams<{ projectId: string }>();
    const [searchParams, setSearchParams] = useSearchParams();
    const navigate = useNavigate();
    const { getProjectById, projects, projectsLoading, setProjects } = useData();
    const { can } = usePermissions();
    // El Histórico solo lo ve el MANAGER (can()===true) o quien tenga el permiso de ver histórico.
    const canViewHistory = can('projects.viewHistory');

    const [project, setProject] = useState<Project | null | 'new'>(null);
    const [activeTab, setActiveTab] = useState<ActiveTab>( (searchParams.get('tab') as ActiveTab) || 'details');

    useEffect(() => {
        if (projectId === 'new') {
            setProject('new');
        } else if (projectId) {
            const foundProject = getProjectById(projectId);
            setProject(foundProject || null);
        }
    }, [projectId, getProjectById, projects]);

    // Respaldo: si el proyecto no está en la lista cacheada (p. ej. te acaban de aprobar la solicitud
    // para unirte y la lista se cargó antes), se pide al servidor una vez y se agrega al contexto.
    const [fetchingProject, setFetchingProject] = useState(false);
    const triedFetchRef = useRef<string | null>(null);
    useEffect(() => {
        if (!projectId || projectId === 'new' || projectsLoading) return;
        if (getProjectById(projectId) || triedFetchRef.current === projectId) return;
        triedFetchRef.current = projectId;
        setFetchingProject(true);
        projectsService.getById(projectId)
            .then(raw => {
                const n = normalizeProjectFromApi(raw);
                setProjects(prev => prev.some(p => p.id === n.id) ? prev : [...prev, n]);
            })
            .catch(() => { /* sin acceso o no existe: se muestra "no encontrado" */ })
            .finally(() => setFetchingProject(false));
    }, [projectId, projectsLoading, getProjectById, setProjects]);

    // Tras aprobar una solicitud de unión: refresca el proyecto (miembros) desde el servidor.
    const refreshProjectMembers = useCallback(async () => {
        if (!projectId || projectId === 'new') return;
        try {
            const n = normalizeProjectFromApi(await projectsService.getById(projectId));
            setProjects(prev => prev.map(p => p.id === n.id ? { ...p, ...n } : p));
        } catch { /* noop */ }
    }, [projectId, setProjects]);

    // Si llega a ?tab=historico sin permiso (URL directa), cae a Detalles.
    useEffect(() => {
        if (activeTab === 'historico' && !canViewHistory) setActiveTab('details');
    }, [activeTab, canViewHistory]);

    const handleTabChange = (tab: ActiveTab) => {
        setActiveTab(tab);
        setSearchParams({ tab });
    };

    const handleProjectCreated = (newProject: Project) => {
        navigate(`/pm/projects/${newProject.id}?tab=details`, { replace: true });
    };

    if (project === null && projectId !== 'new') {
        if (fetchingProject || projectsLoading) {
            return <div className="text-center p-8 text-neutral-500 dark:text-neutral-400">{t('common.loading')}</div>;
        }
        return (
            <div className="text-center p-8">
                <h2 className="text-xl font-semibold text-neutral-700 dark:text-neutral-200">{t('pm2x.project.not_found')}</h2>
                <p className="text-neutral-500 dark:text-neutral-400 mt-2">{t('pm2x.project.not_found_desc')}</p>
                <Link to="/pm/projects" className="mt-4 inline-block text-primary hover:underline">{t('pm2x.project.back_to_list')}</Link>
            </div>
        );
    }
    
    const isNewProject = project === 'new';
    const projectData = isNewProject ? null : project as Project;

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between">
                <div>
                    <Link to="/pm/projects" className="text-sm text-neutral-500 dark:text-neutral-400 hover:underline flex items-center">
                        <ArrowUturnLeftIcon className="w-4 h-4 mr-1" />
                        {t('pm2x.project.back_to_projects')}
                    </Link>
                    {isNewProject ? (
                        <h1 className="text-2xl font-semibold text-neutral-800 dark:text-neutral-100">{t('pm2x.project.create_new')}</h1>
                    ) : (
                        // Nombre del proyecto como selector: permite saltar a otro proyecto sin volver a la lista.
                        <select
                            value={projectData?.id || ''}
                            onChange={e => { const id = e.target.value; if (id && id !== projectData?.id) navigate(`/pm/projects/${id}?tab=${activeTab}`); }}
                            title="Cambiar de proyecto"
                            className="text-2xl font-semibold text-neutral-800 dark:text-neutral-100 bg-transparent border-0 border-b-2 border-transparent hover:border-neutral-300 focus:border-primary focus:outline-none cursor-pointer max-w-full truncate -ml-1 pr-6"
                        >
                            {projects.filter(p => !(p as any).billingOnly).sort((a, b) => a.name.localeCompare(b.name)).map(p => (
                                <option key={p.id} value={p.id} className="text-base font-normal bg-white text-neutral-800 dark:bg-neutral-800 dark:text-neutral-100">{p.name}</option>
                            ))}
                        </select>
                    )}
                </div>
            </div>

            {/* Solicitudes pendientes para unirse (solo visible para quien puede decidir). */}
            {!isNewProject && projectData && (
                <ProjectJoinRequestsPanel
                    project={projectData}
                    onApproved={refreshProjectMembers}
                    focus={searchParams.get('joinRequests') === '1'}
                />
            )}

            {/* La barra de pestañas externa (Detalles/Chat/Tareas/…) solo aplica a un proyecto
                existente. En uno NUEVO solo habría "Detalles", que duplicaría la pestaña interna
                del formulario (Detalles/Programación/Recursos), así que se oculta. */}
            {!isNewProject && (
            <div className="flex border-b border-neutral-200 dark:border-neutral-700">
                <button onClick={() => handleTabChange('details')} className={`px-4 py-2 text-base font-medium ${activeTab === 'details' ? 'border-b-2 border-primary text-primary' : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200'}`}>
                    {t('project.tab.details')}
                </button>
                {!isNewProject && (
                    <>
                        <button onClick={() => handleTabChange('chat')} className={`px-4 py-2 text-base font-medium ${activeTab === 'chat' ? 'border-b-2 border-primary text-primary' : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200'}`}>
                            {t('pm2x.project.tab_chat')}
                        </button>
                        <button onClick={() => handleTabChange('tasks')} className={`px-4 py-2 text-base font-medium ${activeTab === 'tasks' ? 'border-b-2 border-primary text-primary' : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200'}`}>
                            {t('pm2x.project.tab_tasks')}
                        </button>
                        <button onClick={() => handleTabChange('seguimiento')} className={`px-4 py-2 text-base font-medium ${activeTab === 'seguimiento' ? 'border-b-2 border-primary text-primary' : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200'}`}>
                            {t('pm2x.project.tab_seguimiento')}
                        </button>
                        {canViewHistory && (
                            <button onClick={() => handleTabChange('historico')} className={`px-4 py-2 text-base font-medium ${activeTab === 'historico' ? 'border-b-2 border-primary text-primary' : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200'}`}>
                                {t('pm2x.project.tab_historico')}
                            </button>
                        )}
                    </>
                )}
            </div>
            )}

            <div className="bg-white dark:bg-neutral-800 p-4 rounded-b-lg shadow-sm">
                {activeTab === 'details' && (
                    <ProjectForm 
                        project={projectData}
                        onSuccess={isNewProject ? handleProjectCreated : () => {}}
                    />
                )}
                {!isNewProject && projectData && activeTab === 'chat' && (
                    <ProjectChatView project={projectData} />
                )}
                 {!isNewProject && projectData && activeTab === 'tasks' && (
                    <ProjectTaskBoard projectId={projectData.id} />
                )}
                 {!isNewProject && projectData && activeTab === 'seguimiento' && (
                    <ProjectMeetingsTab projectId={projectData.id} />
                )}
                 {!isNewProject && projectData && activeTab === 'historico' && canViewHistory && (
                    <ProjectHistoryTab projectId={projectData.id} />
                )}
            </div>
        </div>
    );
};

// --- Form Component (migrated from ProjectFormModal) ---
type ActiveDetailsTab = 'Detalles' | 'Programación' | 'Recursos' | 'Facturación';
// Fecha LOCAL en formato YYYY-MM-DD (no UTC). Con toISOString() a las 21:29 UTC-4
// se obtenía el día siguiente; esto respeta la zona horaria del usuario.
const localDateStr = (): string => {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const defaultWorkDayTime: WorkDayTimeRange = { date: localDateStr(), startTime: '09:00', endTime: '17:00' };
const defaultToday = localDateStr();

const ProjectForm: React.FC<{ project: Project | null, onSuccess: (newProject: Project) => void }> = ({ project, onSuccess }) => {
    const { t } = useTranslation(); // Use translation hook
    const { addProject, setProjects, clients, products: allProductsHookData, employees: allEmployeesHook, getEmployeeById, projects, generateInvoiceForProject, getClientById } = useData();
    const { currentUser } = useAuth();
    const { can } = usePermissions();
    const navigate = useNavigate();

    const selectFormStyle = inputFormStyle + " appearance-none pr-8";
    const disabledInputStyle = inputFormStyle + " !text-sm bg-neutral-100 dark:bg-neutral-700 cursor-default";

    // Catálogo del proyecto = productos del tenant (DataContext ya los trae scopados por tienda).
    // Antes se filtraba por storeOwnerId === ADMIN_USER_ID (resto del modo dummy), lo que dejaba
    // el select vacío para cualquier tienda real.
    const projectRelevantProducts = useMemo(() => allProductsHookData, [allProductsHookData]);

    const getInitialFormData = (): ProjectFormData => ({
        name: '', clientId: '', status: ProjectStatus.PENDING, description: '', assignedProducts: [], customProducts: [], assignedEmployeeIds: [],
        visitDate: '', visitTime: '', workMode: 'daysOnly' as ProjectWorkMode, workDays: [], workDayTimeRanges: [], workStartDate: '', workEndDate: '',
        purchaseOrder: '', projectKey: '', driveUrl: '', priority: ProjectPriority.LOW, managerUserIds: [],
    });
    
    const [formData, setFormData] = useState<ProjectFormData>(getInitialFormData());
    const [submitting, setSubmitting] = useState(false);
    // Imagen/portada del proyecto: archivo pendiente de subir (se sube en el submit vía /upload).
    const [imageFile, setImageFile] = useState<File | null>(null);
    const [customProduct, setCustomProduct] = useState({ name: '', quantity: 1, unitPrice: 0 });
    const [currentProduct, setCurrentProduct] = useState<string>('');
    const [currentQuantity, setCurrentQuantity] = useState<number>(1);
    // ?sub=billing abre directo la sub-pestaña Facturación (enlaces desde Facturas / Pagos recurrentes).
    const [detailSearchParams] = useSearchParams();
    const [activeDetailsTab, setActiveDetailsTab] = useState<ActiveDetailsTab>(project && detailSearchParams.get('sub') === 'billing' ? 'Facturación' : 'Detalles');
    const [currentSingleWorkDay, setCurrentSingleWorkDay] = useState<string>(defaultToday);
    const [currentWorkDayRange, setCurrentWorkDayRange] = useState<WorkDayTimeRange>({...defaultWorkDayTime});
    const [conflictDetails, setConflictDetails] = useState<{ conflictingProjects: { project: Project; employee: Employee }[]; date: string; actionToConfirm: () => void; } | null>(null);
    const [isConflictModalOpen, setIsConflictModalOpen] = useState(false);
    const [isClientDetailModalOpen, setIsClientDetailModalOpen] = useState(false);
    // Modal anidado para crear un cliente sin salir del formulario de proyecto.
    const [showCreateClient, setShowCreateClient] = useState(false);

    const isEmployeeView = currentUser?.role === UserRole.EMPLOYEE;
    // Puede editar si es MANAGER o si el empleado tiene el permiso correspondiente
    // (projects.edit para editar, projects.create para uno nuevo). NO se bloquea por ser empleado.
    const canEditDetails = project ? can('projects.edit') : can('projects.create');
    // Asignar al gerente (como recurso) y elegir encargados: gerente o permiso 'projects.assignManagers'.
    const canAssignLeads = currentUser?.role === UserRole.MANAGER || can('projects.assignManagers');
    // El gerente (dueño) no está en la lista de empleados: se pide aparte.
    const [storeOwner, setStoreOwner] = useState<{ userId: string; name?: string; lastName?: string } | null>(null);
    useEffect(() => {
        if (!currentUser) return;
        if (currentUser.role === UserRole.MANAGER) {
            setStoreOwner({ userId: currentUser.id, name: currentUser.name, lastName: currentUser.lastName });
            return;
        }
        let alive = true;
        fetch(`${API_URL}/employees/owner`, { headers: { Authorization: `Bearer ${localStorage.getItem('pazzi_token')}` } })
            .then(r => r.ok ? r.json() : null).then(o => { if (alive && o?.userId) setStoreOwner(o); }).catch(() => {});
        return () => { alive = false; };
    }, [currentUser]);
    const ownerLabel = storeOwner ? `${storeOwner.name || 'Gerente'} ${storeOwner.lastName || ''}`.trim() + ' (Gerente)' : '';

    const selectedClientDetails = useMemo(() => getClientById(formData.clientId), [formData.clientId, getClientById]);

    useEffect(() => {
        if (project) {
            setFormData({
                name: project.name, clientId: project.clientId, status: project.status, description: project.description || '', assignedProducts: project.assignedProducts || [], customProducts: project.customProducts || [], assignedEmployeeIds: project.assignedEmployeeIds || [],
                visitDate: project.visitDate || '', visitTime: project.visitTime || '', workMode: project.workMode || 'daysOnly', workDays: project.workDays || [], workDayTimeRanges: project.workDayTimeRanges || [],
                workStartDate: project.workStartDate || '', workEndDate: project.workEndDate || '',
                purchaseOrder: project.purchaseOrder || '', projectKey: project.projectKey || '', driveUrl: (project as any).driveUrl || '', priority: project.priority || ProjectPriority.LOW,
                imageUrl: project.imageUrl ?? null, sections: project.sections || [], managerUserIds: project.managerUserIds || [],
            });
        } else {
             setFormData(getInitialFormData());
        }
        
        if (projectRelevantProducts.length > 0) { setCurrentProduct(projectRelevantProducts[0].id); }
        setCurrentQuantity(1);
        setCurrentSingleWorkDay(defaultToday);
        setCurrentWorkDayRange({...defaultWorkDayTime});
    // Solo reseteamos al cambiar de proyecto. NO dependemos de `clients` ni de
    // `projectRelevantProducts`: si el usuario crea un cliente inline, la lista cambia
    // pero el formulario NO debe reiniciarse (perdería el progreso).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [project]);
    
    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
        if (!canEditDetails) return;
        const { name, value } = e.target;
        setFormData(prev => ({...prev, [name]: name === 'priority' ? parseInt(value, 10) : value}));
    };
    
    const isDateInProjectSchedule = (dateStr: string, p: Project): boolean => {
        const checkDate = new Date(dateStr + 'T00:00:00');
        switch(p.workMode) {
            case 'daysOnly': return p.workDays?.includes(dateStr) ?? false;
            case 'daysAndTimes': return p.workDayTimeRanges?.some(r => r.date === dateStr) ?? false;
            case 'dateRange': if (p.workStartDate && p.workEndDate) { const start = new Date(p.workStartDate + 'T00:00:00'); const end = new Date(p.workEndDate + 'T00:00:00'); return checkDate >= start && checkDate <= end; } return false;
            default: return false;
        }
    };
    
    const findConflicts = (employeeIds: string[], dateStr: string): { project: Project; employee: Employee }[] => {
        const conflictingAssignments: { project: Project; employee: Employee }[] = [];
        const otherProjects = projects.filter(p => p.id !== project?.id);
        for (const empId of employeeIds) {
            const employee = getEmployeeById(empId);
            if (!employee) continue;
            for (const otherProject of otherProjects) { if ((otherProject.assignedEmployeeIds ?? []).includes(empId) && isDateInProjectSchedule(dateStr, otherProject)) { conflictingAssignments.push({ project: otherProject, employee }); } }
        }
        return conflictingAssignments;
    };
    
    const checkForConflictsAndExecute = (action: () => void, employeeIds: string[], dates: string[]) => {
        if (!canEditDetails) { action(); return; }
        const allConflicts = dates.flatMap(date => findConflicts(employeeIds, date));
        if (allConflicts.length > 0) { setConflictDetails({ conflictingProjects: allConflicts, date: dates[0], actionToConfirm: action }); setIsConflictModalOpen(true); } 
        else { action(); }
    };
    
    const handleProductAdd = () => { if (!canEditDetails) return; if (currentProduct && currentQuantity > 0) { const existingIdx = formData.assignedProducts.findIndex(p => p.productId === currentProduct); if (existingIdx > -1) { const updated = [...formData.assignedProducts]; updated[existingIdx].quantity += currentQuantity; setFormData(p => ({...p, assignedProducts: updated})); } else { setFormData(p => ({...p, assignedProducts: [...p.assignedProducts, {productId: currentProduct, quantity: currentQuantity}]})); } } };
    const handleProductRemove = (productId: string) => { if (!canEditDetails) return; setFormData(p => ({...p, assignedProducts: p.assignedProducts.filter(item => item.productId !== productId)})); };
    const handleEmployeeToggle = (empId: string) => { if (!canEditDetails) return; const isAssigned = formData.assignedEmployeeIds.includes(empId); const action = () => { setFormData(p => ({...p, assignedEmployeeIds: isAssigned ? p.assignedEmployeeIds.filter(id => id !== empId) : [...p.assignedEmployeeIds, empId]})); }; const dates = [...new Set([...(formData.workDays || []), ...(formData.workDayTimeRanges?.map(r => r.date) || [])])]; if (!isAssigned && dates.length > 0) { checkForConflictsAndExecute(action, [empId], dates); } else { action(); } };
    const handleWorkModeChange = (mode: ProjectWorkMode) => { if (!canEditDetails) return; setFormData(prev => ({ ...prev, workMode: mode, workDays: mode === 'daysOnly' ? prev.workDays : [], workDayTimeRanges: mode === 'daysAndTimes' ? prev.workDayTimeRanges : [], workStartDate: mode === 'dateRange' ? (prev.workStartDate || defaultToday) : '', workEndDate: mode === 'dateRange' ? (prev.workEndDate || defaultToday) : '', })); };
    const handleSingleWorkDayChange = (e: React.ChangeEvent<HTMLInputElement>) => { setCurrentSingleWorkDay(e.target.value); };
    // Opciones de "encargado del proyecto": SOLO empleados con permiso 'projects.viewAll'
    // (ver TODOS los proyectos) + el gerente (dueño). Ellos reciben las aprobaciones.
    const managerOptions = useMemo(() => {
        const opts: { uid: string; label: string }[] = [];
        allEmployeesHook
            .filter(emp => (emp as any).userId && employeeEffectivePermissions(emp)['projects.viewAll'] === true)
            .forEach(emp => {
                opts.push({ uid: (emp as any).userId as string, label: `${emp.name} ${emp.lastName || ''}`.trim() });
            });
        if (storeOwner && !opts.some(o => o.uid === storeOwner.userId)) {
            opts.unshift({ uid: storeOwner.userId, label: ownerLabel });
        }
        return opts;
    }, [allEmployeesHook, storeOwner, ownerLabel]);

    const handleManagerToggle = (uid: string) => {
        if (!canEditDetails || !canAssignLeads) return;
        setFormData(p => {
            const cur = p.managerUserIds || [];
            return { ...p, managerUserIds: cur.includes(uid) ? cur.filter(id => id !== uid) : [...cur, uid] };
        });
    };

    const handleAddSingleWorkDay = () => { if (!canEditDetails || !currentSingleWorkDay) return; const action = () => { if (!formData.workDays.includes(currentSingleWorkDay)) { setFormData(prev => ({ ...prev, workDays: [...prev.workDays, currentSingleWorkDay].sort() })); } }; checkForConflictsAndExecute(action, formData.assignedEmployeeIds, [currentSingleWorkDay]); };
    const handleRemoveSingleWorkDay = (dateToRemove: string) => { if (!canEditDetails) return; setFormData(prev => ({ ...prev, workDays: prev.workDays.filter(d => d !== dateToRemove) })); };
    const handleWorkDayRangeChange = (e: React.ChangeEvent<HTMLInputElement>) => { const { name, value } = e.target; setCurrentWorkDayRange(prev => ({...prev, [name]: value })); };
    const handleAddWorkDayTimeRange = () => { if (!canEditDetails || !currentWorkDayRange.date || !currentWorkDayRange.startTime || !currentWorkDayRange.endTime) { toast.error(t('pm2x.project.range_fields_required')); return; } if (currentWorkDayRange.endTime <= currentWorkDayRange.startTime) { toast.error(t('pm2x.visit.form.end_after_start')); return; } const action = () => { setFormData(prev => ({ ...prev, workDayTimeRanges: [...prev.workDayTimeRanges, currentWorkDayRange].sort((a,b) => { if (a.date < b.date) return -1; if (a.date > b.date) return 1; return a.startTime.localeCompare(b.startTime); }) })); setCurrentWorkDayRange({...defaultWorkDayTime, date: defaultToday}); }; checkForConflictsAndExecute(action, formData.assignedEmployeeIds, [currentWorkDayRange.date]); };
    const handleRemoveWorkDayTimeRange = (indexToRemove: number) => { if (!canEditDetails) return; setFormData(prev => ({ ...prev, workDayTimeRanges: prev.workDayTimeRanges.filter((_, index) => index !== indexToRemove) })); };

    const handleAddCustomProduct = () => { if (!canEditDetails || !customProduct.name.trim() || customProduct.quantity <= 0) { toast.error(t('pm2x.project.name_qty_required')); return; } const newCustom: CustomProjectResource = { id: `custom-${Date.now()}`, ...customProduct }; setFormData(prev => ({ ...prev, customProducts: [...(prev.customProducts || []), newCustom] })); setCustomProduct({ name: '', quantity: 1, unitPrice: 0 }); };
    const handleRemoveCustomProduct = (id: string) => { if (!canEditDetails) return; setFormData(prev => ({ ...prev, customProducts: prev.customProducts?.filter(p => p.id !== id) })); };

    // Imagen del proyecto: vista previa inmediata (data URL) y archivo para subir en el submit.
    const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        if (fileTooBig(file, 5)) { toast.error('La imagen es muy grande (máx. 5 MB).'); return; }
        setImageFile(file);
        const reader = new FileReader();
        reader.onloadend = () => setFormData(prev => ({ ...prev, imageUrl: reader.result as string }));
        reader.readAsDataURL(file);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!formData.name.trim()) {
            toast.error(t('pm2x.project.name_required'));
            return;
        }
        if (!formData.clientId) {
            toast.error(t('pm2x.project.client_required'));
            return;
        }
        if (formData.workMode === 'dateRange' && formData.workStartDate && formData.workEndDate && formData.workStartDate > formData.workEndDate) {
            toast.error(t('pm2x.project.start_before_end'));
            return;
        }
        setSubmitting(true);
        try {
            // Si hay una imagen nueva seleccionada, se sube primero y se usa la URL resultante.
            let payload: ProjectFormData = formData;
            if (imageFile) {
                try {
                    const up = new FormData();
                    up.append('file', await shrinkImage(imageFile, IMAGE_MAX_SIDE.small));
                    const res = await fetch(`${API_URL}/upload`, {
                        method: 'POST',
                        headers: { Authorization: `Bearer ${localStorage.getItem('pazzi_token')}` },
                        body: up,
                    });
                    if (res.ok) { const j = await res.json(); payload = { ...formData, imageUrl: j.url }; }
                    else throw new Error('upload failed');
                } catch {
                    toast.error('No se pudo subir la imagen; se guardó el resto del proyecto.');
                    // Evita persistir un data URL enorme si la subida falla.
                    payload = { ...formData, imageUrl: project ? (project as any).imageUrl ?? null : null };
                }
            }
            if (project) {
                const saved = await projectsService.update(project.id, payload);
                const normalized = normalizeProjectFromApi(saved);
                setProjects(prev => prev.map(p => p.id === project.id ? normalized : p));
                setImageFile(null);
                toast.success(t('pm2x.project.updated'));
                onSuccess(normalized);
            } else {
                const saved = await projectsService.create(payload);
                const normalized = normalizeProjectFromApi(saved);
                setProjects(prev => [...prev, normalized]);
                setImageFile(null);
                toast.success(t('pm2x.project.created'));
                // No se crean facturas automáticamente: solo se indica dónde facturar el proyecto.
                if ((normalized.assignedProducts?.length || 0) + (normalized.customProducts?.length || 0) > 0) {
                    toast(t('pm2x.projinv.created_hint'), { duration: 6000 });
                }
                onSuccess(normalized);
            }
        } catch (err: any) {
            toast.error(err?.message || t('pm2x.project.save_error'));
        } finally {
            setSubmitting(false);
        }
    };
    
    const detailTabs: ActiveDetailsTab[] = ['Detalles', 'Programación', 'Recursos'];
    const translatedTabs = {
        'Detalles': t('project.tab.details'),
        'Programación': t('project.tab.schedule'),
        'Recursos': t('project.tab.resources'),
        'Facturación': t('project.tab.invoicing')
    };

    if (project) detailTabs.push('Facturación');

    return (
        <>
        <form onSubmit={handleSubmit}>
             <div className="flex border-b border-neutral-200 dark:border-neutral-700 mb-3 -mx-4 px-4">
                {detailTabs.map(tab => (
                    <button key={tab} type="button" onClick={() => setActiveDetailsTab(tab)} className={`px-3 py-2 text-sm font-medium ${activeDetailsTab === tab ? 'border-b-2 border-primary text-primary' : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200'}`}>
                        {translatedTabs[tab]}
                    </button>
                ))}
            </div>
            <div className="max-h-[65vh] overflow-y-auto pr-2 space-y-4">
                 <fieldset className={activeDetailsTab === 'Detalles' ? 'space-y-4' : 'hidden'} disabled={!canEditDetails}>
                    {/* Imagen / portada del proyecto (se muestra en las listas y en el chat). */}
                    <div>
                        <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">Imagen del proyecto</label>
                        <div className="flex items-center gap-3">
                            <div className="w-16 h-16 rounded-lg overflow-hidden bg-neutral-100 dark:bg-neutral-700 border border-neutral-200 dark:border-neutral-600 flex items-center justify-center flex-shrink-0">
                                {formData.imageUrl
                                    ? <img src={formData.imageUrl} alt="Proyecto" className="w-full h-full object-contain bg-white dark:bg-neutral-900" />
                                    : <span className="text-2xl">🗂️</span>}
                            </div>
                            {canEditDetails && (
                                <div className="flex items-center gap-2">
                                    <label className={`${BUTTON_SECONDARY_SM_CLASSES} cursor-pointer`}>
                                        {formData.imageUrl ? 'Cambiar imagen' : 'Subir imagen'}
                                        <input type="file" accept="image/*" className="hidden" onChange={handleImageChange} />
                                    </label>
                                    {formData.imageUrl && (
                                        <button type="button" onClick={() => { setImageFile(null); setFormData(prev => ({ ...prev, imageUrl: null })); }} className="text-xs text-red-500 hover:underline">Quitar</button>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div>
                            <label htmlFor="projectName" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">{t('project.field.name')}</label>
                            <input type="text" name="name" id="projectName" value={formData.name} onChange={handleChange} className={inputFormStyle} required/>
                        </div>
                        <div>
                            <label htmlFor="clientId" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">{t('project.field.client')}</label>
                            <div className="flex items-center gap-2">
                                <div className="relative flex-grow">
                                    <ClientAutocomplete
                                        clients={clients}
                                        value={formData.clientId || ''}
                                        onChange={(id) => handleChange({ target: { name: 'clientId', value: id } } as any)}
                                        disabled={!canEditDetails}
                                        className={inputFormStyle}
                                    />
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setShowCreateClient(true)}
                                    disabled={!canEditDetails}
                                    className="flex-shrink-0 h-12 w-12 flex items-center justify-center rounded-md bg-primary/10 text-primary hover:bg-primary/20 border border-primary/30 disabled:opacity-50 disabled:cursor-not-allowed"
                                    title={t('pm2x.project.create_client')}
                                    aria-label={t('pm2x.project.create_client')}
                                >
                                    <PlusIcon className="w-5 h-5" />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setIsClientDetailModalOpen(true)}
                                    disabled={!selectedClientDetails || !canEditDetails}
                                    className="flex-shrink-0 h-12 w-12 flex items-center justify-center rounded-md bg-neutral-100 dark:bg-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-600 disabled:opacity-50 disabled:cursor-not-allowed"
                                    aria-label={t('pm2x.project.view_client')}
                                >
                                    <EyeIcon className="w-5 h-5" />
                                </button>
                            </div>
                        </div>
                    </div>
                    
                    {selectedClientDetails && (
                        <div className="mt-2">
                             <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">{t('pm2x.project.selected_client')}</label>
                            <div className="p-3 border rounded-md bg-neutral-50 dark:bg-neutral-700/50 space-y-3">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div>
                                        <label className="text-xs font-medium text-neutral-500 dark:text-neutral-400">{t('common.email')}</label>
                                        <input type="text" value={selectedClientDetails.email || ''} className={disabledInputStyle} readOnly tabIndex={-1} />
                                    </div>
                                    <div>
                                        <label className="text-xs font-medium text-neutral-500 dark:text-neutral-400">{t('common.phone')}</label>
                                        <input type="text" value={selectedClientDetails.phone || ''} className={disabledInputStyle} readOnly tabIndex={-1} />
                                    </div>
                                </div>
                                <div>
                                    <label htmlFor="project-client-address" className="text-xs font-medium text-neutral-500 dark:text-neutral-400">{t('common.address')}</label>
                                    <input id="project-client-address" type="text" value={selectedClientDetails.address || ''} className={disabledInputStyle} readOnly tabIndex={-1} aria-label={t('common.address')} />
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div>
                                        <label className="text-xs font-medium text-neutral-500 dark:text-neutral-400">{t('pm2x.project.client_type')}</label>
                                        <input type="text" value={selectedClientDetails.clientType || ''} className={disabledInputStyle} readOnly tabIndex={-1} />
                                    </div>
                                    {selectedClientDetails.companyName && (
                                        <div>
                                            <label className="text-xs font-medium text-neutral-500 dark:text-neutral-400">{t('pm2x.project.company')}</label>
                                            <input type="text" value={selectedClientDetails.companyName} className={disabledInputStyle} readOnly tabIndex={-1} />
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Al CREAR: proyectos existentes del cliente (evitar duplicados / solicitar unirse). */}
                    {!project && selectedClientDetails && (
                        <ClientProjectsPanel clientId={selectedClientDetails.id} />
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div>
                            <label htmlFor="projectStatus" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">{t('project.field.status')}</label>
                            <div className="relative">
                                <select name="status" id="projectStatus" value={formData.status} onChange={handleChange} className={selectFormStyle} required>
                                    {PROJECT_STATUS_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
                                </select>
                                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-neutral-700 dark:text-neutral-200">
                                    <ChevronDownIcon className="w-4 h-4" />
                                </div>
                            </div>
                        </div>
                        {canEditDetails && (
                            <div>
                                <label htmlFor="priority" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">{t('pm2x.project.priority')}</label>
                                <div className="relative">
                                    <select name="priority" id="priority" value={formData.priority || 1} onChange={handleChange} className={selectFormStyle}>
                                        <option value={ProjectPriority.LOW}>{t('pm2x.project.priority_low')}</option>
                                        <option value={ProjectPriority.MEDIUM}>{t('pm2x.project.priority_medium')}</option>
                                        <option value={ProjectPriority.HIGH}>{t('pm2x.project.priority_high')}</option>
                                    </select>
                                     <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-neutral-700 dark:text-neutral-200">
                                        <ChevronDownIcon className="w-4 h-4" />
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                     <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div>
                            <label htmlFor="purchaseOrder" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">{t('pm2x.project.po_number')}</label>
                            <input type="text" name="purchaseOrder" id="purchaseOrder" value={formData.purchaseOrder || ''} onChange={handleChange} className={inputFormStyle} />
                        </div>
                        <div>
                            <label htmlFor="projectKey" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">{t('pm2x.project.project_key')}</label>
                            <input type="text" name="projectKey" id="projectKey" list="project-key-options" maxLength={12} value={formData.projectKey || ''} onChange={(e) => handleChange({ ...e, target: { ...e.target, name: 'projectKey', value: e.target.value.toUpperCase() } } as any)} placeholder="Ej. PW, PUB, PROG" className={inputFormStyle} />
                            <datalist id="project-key-options">
                                {Array.from(new Set(projects.map(p => (p.projectKey || '').trim().toUpperCase()).filter(Boolean))).sort().map(k => <option key={k} value={k} />)}
                            </datalist>
                            <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1">Se muestra como etiqueta del proyecto (no hace falta escribirlo en el nombre) y sirve para filtrar y agrupar.</p>
                        </div>
                    </div>
                    {/* Carpeta de Drive del proyecto */}
                    <div>
                        <label htmlFor="driveUrl" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">Carpeta de Drive</label>
                        <div className="flex gap-2">
                            <input type="url" name="driveUrl" id="driveUrl" value={(formData as any).driveUrl || ''} onChange={handleChange} placeholder="https://drive.google.com/drive/folders/…" className={`${inputFormStyle} flex-1`} />
                            {(() => {
                                const v = String((formData as any).driveUrl || '').trim();
                                if (!v) return null;
                                const href = /^https?:\/\//i.test(v) ? v : `https://${v}`;
                                return <a href={href} target="_blank" rel="noopener noreferrer" className={`${BUTTON_SECONDARY_SM_CLASSES} flex-shrink-0 flex items-center`}>Abrir</a>;
                            })()}
                        </div>
                        <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1">Enlace a la carpeta compartida del proyecto (archivos, propuestas, contratos).</p>
                    </div>
                    <div>
                        <label htmlFor="projectDescription" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">{t('project.field.description')}</label>
                        <RichTextEditor 
                            value={formData.description} 
                            onChange={(value) => setFormData(prev => ({...prev, description: value}))} 
                            placeholder={t('pm2x.project.desc_placeholder')}
                        />
                    </div>
                 </fieldset>
                 
                 {/* Programación Tab */}
                 <fieldset className={activeDetailsTab === 'Programación' ? 'space-y-4' : 'hidden'} disabled={!canEditDetails}>
                     <div>
                        <h4 className="text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-2">{t('project.schedule.initial_visit')}</h4>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div>
                                <label htmlFor="visitDate" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">{t('project.schedule.visit_date')}</label>
                                <input type="date" name="visitDate" id="visitDate" value={formData.visitDate || ''} onChange={handleChange} className={inputFormStyle}/>
                            </div>
                            <div>
                                <label htmlFor="visitTime" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">{t('project.schedule.visit_time')}</label>
                                <TimeSelect id="visitTime" value={formData.visitTime || ''} onChange={v => handleChange({ target: { name: 'visitTime', value: v } } as any)} />
                            </div>
                        </div>
                    </div>
                    <div className="pt-4 border-t dark:border-neutral-700">
                        <h4 className="text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-2">{t('project.schedule.work_type')}</h4>
                        <div className="flex space-x-4 mb-3">
                            <label className="flex items-center text-xs text-neutral-700 dark:text-neutral-300"><input type="radio" name="workMode" value="daysOnly" checked={formData.workMode === 'daysOnly'} onChange={() => handleWorkModeChange('daysOnly')} className="form-radio mr-1"/> {t('project.schedule.mode.days_only')}</label>
                            <label className="flex items-center text-xs text-neutral-700 dark:text-neutral-300"><input type="radio" name="workMode" value="daysAndTimes" checked={formData.workMode === 'daysAndTimes'} onChange={() => handleWorkModeChange('daysAndTimes')} className="form-radio mr-1"/> {t('project.schedule.mode.days_times')}</label>
                            <label className="flex items-center text-xs text-neutral-700 dark:text-neutral-300"><input type="radio" name="workMode" value="dateRange" checked={formData.workMode === 'dateRange'} onChange={() => handleWorkModeChange('dateRange')} className="form-radio mr-1"/> {t('project.schedule.mode.range')}</label>
                        </div>
                        {formData.workMode === 'daysOnly' && (
                            <div className="space-y-2">
                                <div className="flex items-end gap-2">
                                    <div className="flex-grow">
                                        <label htmlFor="singleWorkDay" className="block text-xs font-medium">{t('project.schedule.add_work_day')}</label>
                                        <input type="date" id="singleWorkDay" value={currentSingleWorkDay} onChange={handleSingleWorkDayChange} className={inputFormStyle} />
                                    </div>
                                    <button type="button" onClick={handleAddSingleWorkDay} className={BUTTON_SECONDARY_SM_CLASSES}>{t('common.add')}</button>
                                </div>
                                <WorkDayList items={formData.workDays.map(day => ({ key: day, date: day, onRemove: () => handleRemoveSingleWorkDay(day) }))} />
                            </div>
                        )}
                        {formData.workMode === 'daysAndTimes' && <div className="space-y-2"><div className="grid grid-cols-1 md:grid-cols-4 gap-2 items-end"><div className="md:col-span-2"><label htmlFor="rangeDate" className="block text-xs font-medium">{t('project.schedule.date')}</label><input type="date" name="date" id="rangeDate" value={currentWorkDayRange.date} onChange={handleWorkDayRangeChange} className={inputFormStyle} /></div><div><label htmlFor="rangeStartTime" className="block text-xs font-medium">{t('project.schedule.start_time')}</label><TimeSelect id="rangeStartTime" value={currentWorkDayRange.startTime} onChange={v => handleWorkDayRangeChange({ target: { name: 'startTime', value: v } } as any)} /></div><div><label htmlFor="rangeEndTime" className="block text-xs font-medium">{t('project.schedule.end_time')}</label><TimeSelect id="rangeEndTime" value={currentWorkDayRange.endTime} onChange={v => handleWorkDayRangeChange({ target: { name: 'endTime', value: v } } as any)} /></div></div><button type="button" onClick={handleAddWorkDayTimeRange} className={`${BUTTON_SECONDARY_SM_CLASSES} w-full`}><PlusIcon className="w-4 h-4 mr-1" />{t('project.schedule.add_range')}</button><WorkDayList items={formData.workDayTimeRanges.map((range, index) => ({ key: `${range.date}-${index}`, date: range.date, detail: `${range.startTime} – ${range.endTime}`, onRemove: () => handleRemoveWorkDayTimeRange(index) }))} /></div>}
                        {formData.workMode === 'dateRange' && <div className="grid grid-cols-1 md:grid-cols-2 gap-3"><div><label htmlFor="workStartDate" className="block text-xs font-medium">{t('project.schedule.range_start')}</label><input type="date" name="workStartDate" id="workStartDate" value={formData.workStartDate || ''} onChange={handleChange} className={inputFormStyle} /></div><div><label htmlFor="workEndDate" className="block text-xs font-medium">{t('project.schedule.range_end')}</label><input type="date" name="workEndDate" id="workEndDate" value={formData.workEndDate || ''} onChange={handleChange} className={inputFormStyle} /></div></div>}
                    </div>
                 </fieldset>
                        
                 {/* Recursos Tab */}
                 <fieldset className={activeDetailsTab === 'Recursos' ? 'space-y-4' : 'hidden'} disabled={!canEditDetails}>
                    <div className="mb-3">
                        <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">{t('project.resources.assign_catalog')}</label>
                        <div className="flex items-center gap-2 mb-1">
                             <div className="relative flex-grow">
                                <select value={currentProduct} onChange={e => setCurrentProduct(e.target.value)} disabled={projectRelevantProducts.length === 0} className={selectFormStyle + " !text-xs"}>
                                    {projectRelevantProducts.length === 0
                                        ? <option value="">{t('project.resources.empty_catalog')}</option>
                                        : projectRelevantProducts.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                                </select>
                                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-neutral-700 dark:text-neutral-200"><ChevronDownIcon className="w-4 h-4" /></div>
                            </div>
                            <input type="number" value={currentQuantity} onChange={e => setCurrentQuantity(Math.max(1, parseInt(e.target.value) || 1))} className={inputFormStyle + " w-20 !text-xs"} min="1"/>
                            <button type="button" onClick={handleProductAdd} disabled={!currentProduct || projectRelevantProducts.length === 0} className={BUTTON_SECONDARY_SM_CLASSES + " !text-xs disabled:opacity-50 disabled:cursor-not-allowed"}>{t('common.add')}</button>
                        </div>
                        {formData.assignedProducts.length > 0 && (
                            <ul className="list-disc list-inside space-y-0.5 max-h-20 overflow-y-auto bg-neutral-50 dark:bg-neutral-700/50 p-1.5 rounded text-xs scrollbar-thin">{formData.assignedProducts.map(ap => { const product = projectRelevantProducts.find(p => p.id === ap.productId); return (<li key={ap.productId} className="flex justify-between items-center"><span>{product?.name || t('pm2x.project.unknown_product')} (x{ap.quantity})</span><button type="button" onClick={() => handleProductRemove(ap.productId)} className="text-red-500 hover:text-red-700 p-0.5" aria-label={t('pm2x.common.remove_name', { name: product?.name ?? '' })}><TrashIconMini/></button></li>); })}</ul>
                        )}
                    </div>
                    
                    <fieldset className="border p-3 rounded dark:border-neutral-600">
                        <legend className="text-xs font-medium px-1">{t('project.resources.add_custom_title')}</legend>
                        <div className="grid grid-cols-1 md:grid-cols-4 gap-2 items-end">
                            <div className="md:col-span-2"><label className="block text-xs">{t('project.resources.custom_name')}</label><input type="text" value={customProduct.name} onChange={e => setCustomProduct(p => ({...p, name: e.target.value}))} className={inputFormStyle + " !text-xs"}/></div>
                            <div><label className="block text-xs">{t('project.resources.quantity')}</label><input type="number" value={customProduct.quantity} onChange={e => setCustomProduct(p => ({...p, quantity: parseInt(e.target.value) || 1}))} className={inputFormStyle + " !text-xs"} min="1"/></div>
                            <div><label className="block text-xs">{t('project.resources.unit_price_opt')}</label><MoneyInput value={customProduct.unitPrice} onChange={v => setCustomProduct(p => ({...p, unitPrice: parseFloat(v) || 0}))} className={inputFormStyle + " !text-xs"} placeholder={t('pos.price') || 'Precio'} /></div>
                        </div>
                        <div className="mt-2 flex justify-end"><button type="button" onClick={handleAddCustomProduct} className={BUTTON_SECONDARY_SM_CLASSES + " !text-xs"}>{t('project.resources.add_custom_btn')}</button></div>
                        {formData.customProducts && formData.customProducts.length > 0 && (
                             <ul className="list-disc list-inside mt-2 space-y-0.5 max-h-20 overflow-y-auto text-xs">{formData.customProducts.map(cp => (<li key={cp.id} className="flex justify-between items-center"><span>{cp.name} (x{cp.quantity}) {cp.unitPrice ? `@ $${formatNumber(cp.unitPrice)}` : ''}</span><button type="button" onClick={() => handleRemoveCustomProduct(cp.id)} className="text-red-500 hover:text-red-700 p-0.5" aria-label={t('pm2x.common.remove_name', { name: cp.name })}><TrashIconMini/></button></li>))}</ul>
                        )}
                    </fieldset>

                    <div>
                        <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">{t('project.resources.assign_employees')}</label>
                        <div className="grid grid-cols-2 md:grid-cols-3 gap-2 max-h-24 overflow-y-auto bg-neutral-50 dark:bg-neutral-700/50 p-1.5 rounded scrollbar-thin">{storeOwner && (canAssignLeads || formData.assignedEmployeeIds.includes(storeOwner.userId)) && !allEmployeesHook.some(emp => (emp as any).userId === storeOwner.userId) && (
                            <label className={`flex items-center space-x-2 text-xs p-1 bg-white dark:bg-neutral-700 rounded ${canAssignLeads ? 'cursor-pointer' : 'opacity-60 cursor-not-allowed'}`} title={canAssignLeads ? undefined : 'Necesitas el permiso "Asignar al gerente y a los encargados del proyecto".'}>
                                <input type="checkbox" checked={formData.assignedEmployeeIds.includes(storeOwner.userId)} disabled={!canAssignLeads} onChange={() => handleEmployeeToggle(storeOwner.userId)} className="form-checkbox text-primary focus:ring-primary dark:bg-neutral-600 dark:border-neutral-500" />
                                <span>{ownerLabel}</span>
                            </label>
                        )}{allEmployeesHook.filter(emp => (emp as any).userId && canAccessProjects(emp)).map(emp => { const uid = (emp as any).userId as string; return (<label key={emp.id} className="flex items-center space-x-2 text-xs p-1 bg-white dark:bg-neutral-700 rounded cursor-pointer"><input type="checkbox" checked={formData.assignedEmployeeIds.includes(uid)} onChange={() => handleEmployeeToggle(uid)} className="form-checkbox text-primary focus:ring-primary dark:bg-neutral-600 dark:border-neutral-500" /><span>{emp.name} {emp.lastName}</span></label>); })}</div>
                    </div>

                    {/* Encargado(s) del proyecto: reciben la notificación cuando una tarea "necesita aprobación". */}
                    <div>
                        <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">Encargado(s) del proyecto <span className="font-normal text-neutral-400">(opcional · reciben las aprobaciones · solo con permiso "ver todos los proyectos" y el gerente)</span></label>
                        <div className="grid grid-cols-2 md:grid-cols-3 gap-2 max-h-24 overflow-y-auto bg-neutral-50 dark:bg-neutral-700/50 p-1.5 rounded scrollbar-thin">
                            {managerOptions.length === 0
                                ? <span className="text-xs text-neutral-400 col-span-full">No hay colaboradores con permiso de "ver todos los proyectos".</span>
                                : managerOptions.map(opt => (
                                    <label key={opt.uid} className={`flex items-center space-x-2 text-xs p-1 bg-white dark:bg-neutral-700 rounded ${canAssignLeads ? 'cursor-pointer' : 'opacity-60 cursor-not-allowed'}`}>
                                        <input type="checkbox" checked={(formData.managerUserIds || []).includes(opt.uid)} disabled={!canAssignLeads} onChange={() => handleManagerToggle(opt.uid)} className="form-checkbox text-primary focus:ring-primary dark:bg-neutral-600 dark:border-neutral-500" />
                                        <span>{opt.label}</span>
                                    </label>
                                ))}
                        </div>
                        {!canAssignLeads && <p className="text-[11px] text-neutral-400 mt-1">Para cambiar los encargados o asignar al gerente necesitas el permiso "Asignar al gerente y a los encargados del proyecto".</p>}
                    </div>
                 </fieldset>
                 {project && <fieldset className={activeDetailsTab === 'Facturación' ? 'space-y-4' : 'hidden'}>
                    {activeDetailsTab === 'Facturación' && <ProjectInvoicesTab project={project} />}
                 </fieldset>}
            </div>
            {canEditDetails && (
                <div className="flex justify-end space-x-2 pt-4 border-t border-neutral-200 dark:border-neutral-700 mt-4">
                    <button type="button" onClick={() => navigate('/pm/projects')} className={BUTTON_SECONDARY_SM_CLASSES} disabled={submitting}>{t('common.cancel')}</button>
                    <button type="submit" className={BUTTON_PRIMARY_SM_CLASSES} disabled={submitting}>{submitting ? t('common.saving') : (project ? t('pm2x.common.save_changes') : t('project.form.create'))}</button>
                </div>
            )}
        </form>
        <ClientDetailViewModal
            isOpen={isClientDetailModalOpen}
            onClose={() => setIsClientDetailModalOpen(false)}
            client={selectedClientDetails}
        />
        {showCreateClient && (
            <ClientFormModal
                isOpen={showCreateClient}
                client={null}
                onClose={(newClient) => {
                    // ClientFormModal ya actualizó el contexto y devuelve el cliente creado.
                    // Lo seleccionamos y volvemos al formulario intacto (sin perder progreso).
                    if (newClient) {
                        setFormData(prev => ({ ...prev, clientId: newClient.id }));
                        toast.success(t('pm2x.project.client_created', { name: `${newClient.name} ${newClient.lastName}` }));
                    }
                    setShowCreateClient(false);
                }}
            />
        )}
        </>
    );
};


// --- Chat Component (migrated from ProjectFormModal) ---
// Con socket en tiempo real, el polling es solo un respaldo lento (por si el socket se cae).
const CHAT_POLLING_MS = 20000;

const ProjectChatView: React.FC<{ project: Project }> = ({ project }) => {
    const { t } = useTranslation();
    const { currentUser } = useAuth();
    const { can } = usePermissions();

    const [newMessage, setNewMessage] = useState('');
    const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
    const [sending, setSending] = useState(false);
    const [uploading, setUploading] = useState(false);
    // WhatsApp: envío OPT-IN (solo si la tienda tiene WhatsApp activo).
    const [waEnabled, setWaEnabled] = useState(false);
    const [sendToWa, setSendToWa] = useState(false);
    const chatFileInputRef = useRef<HTMLInputElement | null>(null);
    const [isCallModalOpen, setIsCallModalOpen] = useState(false);
    const [callType, setCallType] = useState<'video' | 'audio'>('video');
    const [callParticipants, setCallParticipants] = useState<string[]>([]);
    const messagesEndRef = useRef<HTMLDivElement | null>(null);

    // Carga + polling desde el backend (compartido entre todos los usuarios del proyecto).
    const fetchMessages = useCallback(async () => {
        try {
            const msgs = await chatService.getMessages(project.id);
            setMessages(msgs);
        } catch (err) {
            if (err instanceof ApiError) console.error('chat fetch:', err.message);
        }
    }, [project.id]);

    // Añade un mensaje evitando duplicados (por id) — el emisor ya lo agregó localmente y también
    // llega por socket; el polling de respaldo puede traerlo de nuevo.
    const appendMessage = useCallback((msg: ChatMessageRecord) => {
        setMessages(prev => prev.some(m => m.id === msg.id) ? prev : [...prev, msg]);
    }, []);

    useEffect(() => {
        fetchMessages();
        const interval = setInterval(fetchMessages, CHAT_POLLING_MS);
        return () => clearInterval(interval);
    }, [fetchMessages]);

    // Tiempo real: unirse a la sala del proyecto y escuchar mensajes nuevos por socket.
    useEffect(() => {
        markProjectChatRead(project.id); // ver el chat del proyecto lo marca como leído
        const unregister = registerOpenChat(project.id); // sin avisos "sin leer" de este chat mientras está abierto
        const leave = joinProjectRoom(project.id);
        const socket = getSocket();
        const onMessage = (msg: ChatMessageRecord) => { if (msg?.projectId === project.id) { appendMessage(msg); markProjectChatRead(project.id); } };
        socket.on('chat:message', onMessage);
        return () => { socket.off('chat:message', onMessage); leave?.(); unregister(); };
    }, [project.id, appendMessage]);

    useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

    // ¿La tienda tiene WhatsApp activo? (para mostrar el toggle de envío).
    useEffect(() => {
        let alive = true;
        whatsappService.getEnabled().then(r => { if (alive) setWaEnabled(!!r.enabled); }).catch(() => {});
        return () => { alive = false; };
    }, []);

    /** Avisa al usuario si pidió enviar por WhatsApp pero no se pudo. */
    const notifyWaResult = (message: ChatMessageRecord) => {
        const w = message.whatsapp;
        if (!w || !w.requested) return;
        if (w.sent) { toast.success('También enviado por WhatsApp.'); return; }
        const reasons: Record<string, string> = {
            not_configured: 'WhatsApp no está configurado.',
            no_thread: 'No se envió por WhatsApp: el cliente no ha escrito por WhatsApp aún.',
            outside_window: 'No se envió por WhatsApp: pasaron más de 24h desde el último mensaje del cliente (se requiere plantilla).',
            error: 'No se pudo enviar por WhatsApp.',
        };
        toast.error(reasons[w.reason || 'error'] || 'No se pudo enviar por WhatsApp.');
    };

    const handleSendMessage = async () => {
        if (!newMessage.trim() || !currentUser || sending) return;
        const text = newMessage.trim();
        setSending(true);
        try {
            const saved = await chatService.sendMessage({
                projectId: project.id,
                text,
                senderName: `${currentUser.name} ${currentUser.lastName || ''}`.trim() || currentUser.email,
                sendWhatsapp: sendToWa && can('projects.sendWhatsapp'),
            });
            appendMessage(saved);
            notifyWaResult(saved);
            setNewMessage('');
        } catch (err) {
            toast.error(err instanceof ApiError ? err.message : (t('pm2x.chat.send_error') || 'No se pudo enviar el mensaje.'));
        } finally {
            setSending(false);
        }
    };
    const handleInitiateCall = (type: 'video' | 'audio') => { setCallType(type); setIsCallModalOpen(true); };

    // Adjuntar imagen/video: sube a Cloudinary (/upload) y envía el mensaje con el adjunto.
    const handleAttachFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file || !currentUser) return;
        const isImage = file.type.startsWith('image/');
        const isVideo = file.type.startsWith('video/');
        const maxMb = isVideo ? 50 : 10;
        if (fileTooBig(file, maxMb)) { toast.error(`El archivo es muy grande (máx. ${maxMb} MB).`); return; }
        setUploading(true);
        try {
            const fd = new FormData();
            fd.append('file', await shrinkImage(file));
            const res = await fetch(`${API_URL}/upload`, { method: 'POST', headers: { Authorization: `Bearer ${localStorage.getItem('pazzi_token')}` }, body: fd });
            if (!res.ok) throw new Error('No se pudo subir el archivo.');
            const { url } = await res.json();
            const saved = await chatService.sendMessage({
                projectId: project.id,
                text: newMessage.trim(),
                senderName: `${currentUser.name} ${currentUser.lastName || ''}`.trim() || currentUser.email,
                attachmentUrl: url,
                attachmentType: isImage ? 'image' : isVideo ? 'video' : 'file',
                attachmentName: file.name,
                sendWhatsapp: sendToWa && can('projects.sendWhatsapp'),
            });
            appendMessage(saved);
            notifyWaResult(saved);
            setNewMessage('');
        } catch (err) {
            toast.error(err instanceof ApiError ? err.message : (err instanceof Error ? err.message : 'No se pudo enviar el adjunto.'));
        } finally {
            setUploading(false);
        }
    };

    if (!currentUser) return null;

    return (
        <div className="flex-1 flex flex-col h-[65vh]">
            <div className="flex-1 p-3 space-y-4 overflow-y-auto bg-neutral-50 dark:bg-neutral-800/30 scrollbar-thin">
                {messages.length > 0 ? messages.map(msg => (
                    <ChatMessageItem key={msg.id} message={msg as any} isCurrentUser={currentUser.id === msg.senderId} />
                )) : <p className="text-center text-sm text-neutral-400 pt-10">{t('pm2x.project.no_messages')}</p>}
                <div ref={messagesEndRef} />
            </div>
            <div className="p-3 border-t bg-white dark:bg-neutral-800">
                <input ref={chatFileInputRef} type="file" accept="image/*,video/*" className="hidden" onChange={handleAttachFile} />
                {waEnabled && can('projects.sendWhatsapp') && (
                    <label className="flex items-center gap-2 mb-2 text-xs text-neutral-600 dark:text-neutral-300 cursor-pointer select-none">
                        <input type="checkbox" checked={sendToWa} onChange={e => setSendToWa(e.target.checked)} className="h-4 w-4 rounded accent-green-600" />
                        <span>📲 Enviar también por WhatsApp al cliente</span>
                        {sendToWa && <span className="text-[11px] text-green-600 dark:text-green-400">(irá al chat y a WhatsApp)</span>}
                    </label>
                )}
                {/* Barra de mensaje estilo WhatsApp: clip + campo + micrófono en una píldora, enviar aparte. */}
                <form onSubmit={(e) => { e.preventDefault(); handleSendMessage(); }} className="flex items-end gap-2">
                    <div className="flex-1 flex items-end gap-0.5 bg-neutral-100 dark:bg-neutral-700 rounded-3xl px-2 py-1">
                        <button
                            type="button"
                            onClick={() => chatFileInputRef.current?.click()}
                            disabled={uploading || sending}
                            title="Adjuntar imagen o video"
                            aria-label="Adjuntar imagen o video"
                            className="p-2 rounded-full text-neutral-500 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-600 flex-shrink-0 disabled:opacity-50"
                        >
                            {uploading ? <span className="text-xs">Subiendo…</span> : <PaperClipIcon className="w-5 h-5" />}
                        </button>
                        <textarea
                            value={newMessage}
                            onChange={(e) => setNewMessage(e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSendMessage(); } }}
                            placeholder={t('pm2x.chat.message_placeholder')}
                            rows={1}
                            className="flex-1 bg-transparent border-0 focus:ring-0 focus:outline-none resize-none max-h-32 py-2 px-1 text-sm text-neutral-800 dark:text-neutral-100 placeholder:text-neutral-400"
                        />
                        <MicButton value={newMessage} onChange={setNewMessage} className="!border-0 !rounded-full !px-2" title="Dictar el mensaje" />
                    </div>
                    <button
                        type="submit"
                        disabled={!newMessage.trim() || sending}
                        aria-label={t('pm2x.chat.send') || 'Enviar'}
                        className="flex-shrink-0 w-11 h-11 rounded-full bg-primary hover:bg-primary/90 text-white flex items-center justify-center disabled:opacity-50"
                    >
                        <PaperAirplaneIcon className="w-5 h-5" />
                    </button>
                </form>
            </div>
            <CallModal isOpen={isCallModalOpen} onClose={() => setIsCallModalOpen(false)} callType={callType} participants={callParticipants} />
        </div>
    );
};
