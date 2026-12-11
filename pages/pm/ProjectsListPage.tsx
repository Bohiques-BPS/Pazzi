
import React, { useState, useMemo, useEffect } from 'react';
import { ProjectKeyChip, normalizeProjectKey } from '../../components/ui/ProjectKeyChip';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Project, ProjectStatus } from '../../types';
import { useData } from '../../contexts/DataContext';
import { ConfirmationModal, Modal } from '../../components/Modal';
import { ProjectCard } from '../../components/cards/ProjectCard';
import { PlusIcon, Squares2X2Icon, ListBulletIcon, EditIcon, DeleteIcon, BriefcaseIcon, ClipboardDocumentListIcon, ChartBarIcon, UserGroupIcon, MagnifyingGlassIcon } from '../../components/icons';
import { DataTable, TableColumn } from '../../components/DataTable';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { BUTTON_PRIMARY_SM_CLASSES, BUTTON_SECONDARY_SM_CLASSES, PROJECT_STATUS_OPTIONS } from '../../constants';
import { ClientNameLink, EmployeeNameLink } from '../../components/ui/EntityNameLink';
import { useTranslation } from '../../contexts/GlobalSettingsContext';
import { toast } from 'react-hot-toast';
import { projectsService } from '../../services/projects';
import { AiTaskAssistant } from '../../components/ai/AiTaskAssistant';
import { usePermissions } from '../../hooks/usePermissions';
import { formatNumber } from '../../utils/numberFormat';
import { thumbUrl } from '../../utils/imageThumb';

export const ProjectsListPage: React.FC = () => {
    const { t } = useTranslation();
    const { can } = usePermissions();
    const { projects: _allProjects, projectsLoading, setProjects, employees: allEmployees, tasks, generateInvoiceForProject, getClientById } = useData();
    // Gestión NO muestra los proyectos "solo factura" (creados en caja para agrupar ventas).
    const projects = useMemo(() => _allProjects.filter(p => !p.billingOnly), [_allProjects]);
    const navigate = useNavigate();

    const [showDeleteConfirmModal, setShowDeleteConfirmModal] = useState(false);
    const [itemToDeleteId, setItemToDeleteId] = useState<string | null>(null);

    const [searchParams] = useSearchParams();
    const estadoParam = (searchParams.get('estado') || '').toLowerCase();
    const estadoInitial: ProjectStatus | 'Todos' = estadoParam === 'activo' ? ProjectStatus.ACTIVE
        : estadoParam === 'completado' ? ProjectStatus.COMPLETED
        : 'Todos';
    const [statusFilter, setStatusFilter] = useState<ProjectStatus | 'Todos'>(estadoInitial);
    const [searchQuery, setSearchQuery] = useState('');
    // Filtro por colaborador: '' = todos, '__none__' = sin colaborador, si no el userId/id del empleado.
    const [collabFilter, setCollabFilter] = useState('');
    // Filtro por prefijo/clave del proyecto ('' = todos, '__none__' = sin prefijo).
    const [keyFilter, setKeyFilter] = useState('');
    const [viewMode, setViewMode] = useState<'card' | 'table'>('card');
    // Densidad de la cuadrícula en pantallas grandes (4 por defecto; el usuario puede elegir 5). Por dispositivo.
    const [gridCols, setGridCols] = useState<4 | 5>(() => { try { return localStorage.getItem('pazzi_pm_cols') === '5' ? 5 : 4; } catch { return 4; } });
    const chooseCols = (n: 4 | 5) => { setGridCols(n); try { localStorage.setItem('pazzi_pm_cols', String(n)); } catch { /* noop */ } };

    // Resultado de la conexión con Google Calendar (el callback OAuth redirige aquí con ?google=ok|error).
    // Antes fallaba en silencio y parecía "sin conectar" sin explicar por qué.
    useEffect(() => {
        const p = new URLSearchParams(window.location.search);
        const g = p.get('google');
        if (!g) return;
        if (g === 'ok') toast.success('Google Calendar conectado correctamente.');
        else toast.error(`No se pudo conectar Google Calendar: ${p.get('msg') || 'error'}`, { duration: 8000 });
        p.delete('google'); p.delete('msg');
        const qs = p.toString();
        window.history.replaceState({}, '', window.location.pathname + (qs ? `?${qs}` : ''));
    }, []);
    const [showTasksModal, setShowTasksModal] = useState(false);
    const [showCollabModal, setShowCollabModal] = useState(false);



    const handleViewProject = (project: Project, initialTab: 'details' | 'chat' | 'tasks' = 'details') => {
        navigate(`/pm/projects/${project.id}?tab=${initialTab}`);
    };

    const requestDelete = (projectId: string) => {
        setItemToDeleteId(projectId);
        setShowDeleteConfirmModal(true);
    };

    const confirmDelete = async () => {
        if (!itemToDeleteId) { setShowDeleteConfirmModal(false); return; }
        const id = itemToDeleteId;
        setItemToDeleteId(null);
        setShowDeleteConfirmModal(false);
        // Borrado IRREVERSIBLE (sin undo): ya se confirmó escribiendo el nombre/"eliminar".
        try {
            await projectsService.delete(id);
            setProjects(prev => prev.filter(p => p.id !== id));
            toast.success(t('pm2x.project.deleted'));
        } catch (e: any) {
            toast.error(e?.message || t('pm2x.project.delete_error'));
        }
    };

    const handleGenerateInvoice = async (project: Project) => {
        const success = await generateInvoiceForProject(project.id);
        if (success) {
            toast.success(t('pm2x.project.invoice_generated', { name: project.name }));
        } else {
            toast.error(t('pm2x.project.invoice_error', { name: project.name }));
        }
    };

    const handleViewInvoice = (project: Project) => {
        // In a real app, this would generate and open a PDF. Here, we'll just show an alert.
        toast(t('pm2x.project.invoice_toast', { num: project.invoiceNumber ?? '', date: project.invoiceDate ?? '', amount: formatNumber(project.invoiceAmount) ?? '' }), { icon: '🧾', duration: 5000 });
    };

    // assignedEmployeeIds guarda User.id; un empleado se identifica por su userId (o id si no tiene cuenta).
    const empKey = (e: any): string => e.userId || e.id;
    const isAssigned = (project: Project, e: any) =>
        project.assignedEmployeeIds.includes(e.userId) || project.assignedEmployeeIds.includes(e.id);

    // Opciones del filtro: solo colaboradores que tienen al menos un proyecto, por nombre.
    const collabOptions = useMemo(() => allEmployees
        .filter(e => projects.some(p => isAssigned(p, e)))
        .map(e => ({ key: empKey(e), label: `${e.name} ${e.lastName || ''}`.trim(), emp: e }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [allEmployees, projects]);

    const selectedCollab = useMemo(() => collabOptions.find(o => o.key === collabFilter)?.emp, [collabOptions, collabFilter]);

    // Alcance de los filtros de abajo SIN el estado (colaborador, prefijo, búsqueda): las tarjetas de
    // arriba se calculan sobre esto (si no, "Completados" daría 0 al filtrar por "Activo").
    const scopeProjects = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        const collab = selectedCollab;
        return projects
            .filter(project => {
                if (!keyFilter) return true;
                const k = normalizeProjectKey(project.projectKey);
                return keyFilter === '__none__' ? !k : k === keyFilter;
            })
            .filter(project => {
                if (!collabFilter) return true;
                if (collabFilter === '__none__') return (project.assignedEmployeeIds ?? []).length === 0;
                return collab ? isAssigned(project, collab) : true;
            })
            .filter(project => {
                if (!q) return true;
                const client = getClientById(project.clientId);
                const clientName = client ? `${client.name || ''} ${client.lastName || ''} ${client.companyName || ''}`.toLowerCase() : '';
                return (project.name || '').toLowerCase().includes(q) || clientName.includes(q) || normalizeProjectKey(project.projectKey).toLowerCase() === q;
            });
    }, [projects, searchQuery, getClientById, collabFilter, selectedCollab, keyFilter]);

    const filteredProjects = useMemo(() => scopeProjects
        .filter(project => (statusFilter === 'Todos' || project.status === statusFilter))
        .sort((a, b) => {
            const dateA = a.visitDate || a.workStartDate || '0';
            const dateB = b.visitDate || b.workStartDate || '0';
            return new Date(dateB).getTime() - new Date(dateA).getTime();
        }), [scopeProjects, statusFilter]);

    // Tareas pendientes de los proyectos filtrados (sin archivar ni completadas). Con filtro de
    // colaborador, solo las asignadas a esa persona (por User.id o Employee.id).
    const pendingTaskRows = useMemo(() => {
        const projName = new Map(scopeProjects.map(p => [p.id, p.name]));
        const ids = selectedCollab ? new Set([(selectedCollab as any).userId, selectedCollab.id].filter(Boolean)) : null;
        return tasks
            .filter(tk => projName.has(tk.projectId) && !tk.archived && tk.status !== 'Hecho')
            .filter(tk => !ids || (tk.assignedEmployeeIds || []).some(id => ids.has(id)))
            .map(tk => ({ ...tk, projectName: projName.get(tk.projectId) || '—' }));
    }, [tasks, scopeProjects, selectedCollab]);

    // Colaboradores de los proyectos filtrados (sin filtros = todos los empleados).
    const scopeEmployees = useMemo(() => {
        if (!collabFilter && !keyFilter && !searchQuery.trim()) return allEmployees;
        return allEmployees.filter(e => scopeProjects.some(p => isAssigned(p, e)));
    }, [allEmployees, scopeProjects, collabFilter, keyFilter, searchQuery]); // eslint-disable-line react-hooks/exhaustive-deps

    // KPIs de la cabecera: siguen a los filtros de colaborador, prefijo y búsqueda.
    const kpis = useMemo(() => ({
        active: scopeProjects.filter(p => p.status === ProjectStatus.ACTIVE).length,
        completed: scopeProjects.filter(p => p.status === ProjectStatus.COMPLETED).length,
        pendingTasks: pendingTaskRows.length,
        collaborators: scopeEmployees.length,
    }), [scopeProjects, pendingTaskRows, scopeEmployees]);
    const hasScopeFilter = !!(collabFilter || keyFilter || searchQuery.trim());

    // Prefijos en uso (para el filtro), con cuántos proyectos tiene cada uno.
    const keyOptions = useMemo(() => {
        const counts = new Map<string, number>();
        for (const p of projects) { const k = normalizeProjectKey(p.projectKey); if (k) counts.set(k, (counts.get(k) || 0) + 1); }
        return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    }, [projects]);
    
    const tableColumns: TableColumn<Project>[] = useMemo(() => [
        {
            header: '',
            accessor: (project) => project.imageUrl
                ? <img src={thumbUrl(project.imageUrl, 48)} loading="lazy" decoding="async" alt="" className="w-12 h-8 rounded object-contain bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 flex-shrink-0" />
                : <span className="w-9 h-8 rounded bg-neutral-100 dark:bg-neutral-700 flex items-center justify-center text-sm flex-shrink-0">🗂️</span>,
        },
        { header: t('project.field.name'), sortValue: (project) => project.name, accessor: (project) => (
            <span className="inline-flex items-center gap-2 min-w-0"><ProjectKeyChip value={project.projectKey} /><span className="truncate">{project.name}</span></span>
        ) },
        {
            header: t('project.field.client'),
            sortValue: (project) => { const c = getClientById(project.clientId); return c ? `${c.name} ${c.lastName}` : ''; },
            accessor: (project) => {
                const client = getClientById(project.clientId);
                if (!client) return 'N/A';
                return <ClientNameLink clientId={project.clientId} name={`${client.name} ${client.lastName}`} />;
            }
        },
        { 
            header: t('project.field.status'), 
            accessor: (project) => {
                const statusColors: Record<ProjectStatus, string> = {
                    [ProjectStatus.ACTIVE]: 'bg-blue-100 text-blue-700 dark:bg-blue-700 dark:text-blue-100',
                    [ProjectStatus.COMPLETED]: 'bg-green-100 text-green-700 dark:bg-green-700 dark:text-green-100',
                    [ProjectStatus.PAUSED]: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-600 dark:text-yellow-100',
                    [ProjectStatus.PENDING]: 'bg-orange-100 text-orange-700 dark:bg-orange-600 dark:text-orange-100',
                };
                return (
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusColors[project.status]}`}>
                        {project.status}
                    </span>
                );
            } 
        },
        { 
            header: t('project.field.next_visit'), 
            accessor: (project) => project.visitDate ? new Date(project.visitDate + 'T00:00:00').toLocaleDateString() : 'N/P'
        },
        { 
            header: t('project.field.team'), 
            accessor: (project) => {
                const assigned = project.assignedEmployeeIds
                    .map(empId => allEmployees.find(e => (e as any).userId === empId || e.id === empId))
                    .filter(emp => emp !== undefined);
                if (assigned.length === 0) return 'N/A';
                return (
                    <span className="inline-flex flex-wrap gap-x-1">
                        {assigned.slice(0, 2).map((e, i) => (
                            <React.Fragment key={e!.id}>
                                <EmployeeNameLink employeeId={e!.id} name={e!.name} />{i < Math.min(assigned.length, 2) - 1 ? ',' : ''}
                            </React.Fragment>
                        ))}
                        {assigned.length > 2 ? ` ${t('pm2x.common.and_more', { n: assigned.length - 2 })}` : ''}
                    </span>
                );
            }
        },
    ], [getClientById, allEmployees, t]);


    return (
        <div>
            {/* Cabecera */}
            <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center mb-6 gap-3">
                <div>
                    <h1 className="text-3xl font-bold text-neutral-800 dark:text-neutral-100">{t('project.list.title')}</h1>
                    <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">
                        {hasScopeFilter || statusFilter !== 'Todos' ? `${filteredProjects.length} de ${projects.length}` : projects.length} {t('project.list.count_suffix')} · {t('project.list.updated_today')}
                    </p>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0 self-start sm:self-auto">
                    {can('reports.viewProjects') && (
                        <button onClick={() => navigate('/pm/reports')} className={`${BUTTON_SECONDARY_SM_CLASSES} flex items-center gap-1`}>
                            <ChartBarIcon className="w-5 h-5" /> Reportes
                        </button>
                    )}
                    <button
                        onClick={() => navigate('/pm/projects/new')}
                        className={`${BUTTON_PRIMARY_SM_CLASSES} flex items-center`}
                    >
                        <PlusIcon className="w-5 h-5"/> {t('project.list.create')}
                    </button>
                </div>
            </div>

            {/* KPIs */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
                {[
                    { icon: BriefcaseIcon, label: t('project.kpi.active'), value: kpis.active, onClick: () => setStatusFilter(ProjectStatus.ACTIVE) },
                    { icon: ClipboardDocumentListIcon, label: t('project.kpi.pending_tasks'), value: kpis.pendingTasks, onClick: () => setShowTasksModal(true) },
                    { icon: ChartBarIcon, label: t('project.kpi.completed'), value: kpis.completed, onClick: () => setStatusFilter(ProjectStatus.COMPLETED) },
                    { icon: UserGroupIcon, label: t('project.kpi.collaborators'), value: kpis.collaborators, onClick: () => setShowCollabModal(true) },
                ].map((k, i) => {
                    const Icon = k.icon;
                    return (
                        <button key={i} type="button" onClick={k.onClick} className="text-left bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 p-6 shadow-sm hover:shadow-md hover:border-primary/50 hover:-translate-y-0.5 transition-all">
                            <div className="flex items-center gap-2 text-neutral-500 dark:text-neutral-400 text-sm">
                                <Icon className="w-4 h-4 flex-shrink-0" />
                                <span className="truncate">{k.label}</span>
                            </div>
                            <div className="text-3xl font-bold text-neutral-800 dark:text-neutral-100 mt-1">{projectsLoading && _allProjects.length === 0 ? '—' : k.value}</div>
                        </button>
                    );
                })}
            </div>

            {/* Buscador por nombre de proyecto (o cliente) + filtro por colaborador */}
            <div className="mb-4 flex flex-col sm:flex-row gap-3">
                <div className="relative w-full max-w-md">
                    <MagnifyingGlassIcon className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" />
                    <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder={t('project.list.search_placeholder')}
                        className="w-full pl-10 pr-9 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-100 placeholder-neutral-400 dark:placeholder-neutral-500 focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary"
                    />
                    {searchQuery && (
                        <button
                            type="button"
                            onClick={() => setSearchQuery('')}
                            className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center rounded-full text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-700"
                            aria-label={t('common.clear') || 'Limpiar'}
                        >
                            ✕
                        </button>
                    )}
                </div>
                <div className="relative w-full sm:w-64">
                    <UserGroupIcon className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" />
                    <select
                        value={collabFilter}
                        onChange={(e) => setCollabFilter(e.target.value)}
                        aria-label="Filtrar por colaborador"
                        className={`w-full pl-10 pr-8 py-2 rounded-lg border bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary ${collabFilter ? 'border-primary' : 'border-neutral-300 dark:border-neutral-600'}`}
                    >
                        <option value="">Todos los colaboradores</option>
                        <option value="__none__">Sin colaborador asignado</option>
                        {collabOptions.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}
                    </select>
                </div>
                {keyOptions.length > 0 && (
                    <div className="relative w-full sm:w-48">
                        <select
                            value={keyFilter}
                            onChange={(e) => setKeyFilter(e.target.value)}
                            aria-label="Filtrar por prefijo"
                            className={`w-full px-3 py-2 rounded-lg border bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary ${keyFilter ? 'border-primary' : 'border-neutral-300 dark:border-neutral-600'}`}
                        >
                            <option value="">Todos los prefijos</option>
                            {keyOptions.map(([k, n]) => <option key={k} value={k}>{k} ({n})</option>)}
                            <option value="__none__">Sin prefijo</option>
                        </select>
                    </div>
                )}
            </div>

            {/* Filtros (pestañas) + vista */}
            <div className="flex items-center justify-between gap-3 mb-5 flex-wrap">
                <div className="flex items-center gap-1 flex-wrap">
                    {(['Todos', ...PROJECT_STATUS_OPTIONS] as (ProjectStatus | 'Todos')[]).map(s => {
                        const activeTab = statusFilter === s;
                        return (
                            <button
                                key={s}
                                onClick={() => setStatusFilter(s)}
                                className={`px-3.5 py-1.5 text-sm font-medium rounded-full transition-colors ${activeTab ? 'bg-primary text-white shadow-sm' : 'text-neutral-500 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-700'}`}
                            >
                                {s === 'Todos' ? t('pm2x.project.all_statuses') : s}
                            </button>
                        );
                    })}
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                    {/* Densidad (solo en tarjetas y pantallas grandes): 4 o 5 por fila. */}
                    {viewMode === 'card' && (
                        <div className="hidden xl:flex items-center bg-neutral-100 dark:bg-neutral-700 p-0.5 rounded-md" title="Tarjetas por fila (pantallas grandes)">
                            {([4, 5] as const).map(n => (
                                <button key={n} onClick={() => chooseCols(n)} className={`px-2.5 py-1 text-sm font-semibold rounded-md ${gridCols === n ? 'bg-primary text-white shadow' : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-600'}`} aria-label={`${n} por fila`}>{n}</button>
                            ))}
                        </div>
                    )}
                    <div className="flex items-center bg-neutral-100 dark:bg-neutral-700 p-0.5 rounded-md">
                        <button onClick={() => setViewMode('card')} className={`p-1.5 rounded-md ${viewMode === 'card' ? 'bg-primary text-white shadow' : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-600'}`} aria-label={t('pm2x.project.card_view')}><Squares2X2Icon className="w-5 h-5"/></button>
                        <button onClick={() => setViewMode('table')} className={`p-1.5 rounded-md ${viewMode === 'table' ? 'bg-primary text-white shadow' : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-600'}`} aria-label={t('pm2x.project.table_view')}><ListBulletIcon className="w-5 h-5"/></button>
                    </div>
                </div>
            </div>

            {projectsLoading && _allProjects.length === 0 ? (
                <LoadingSkeleton variant="cards" count={gridCols} className={`${gridCols === 5 ? 'xl:grid-cols-5' : 'xl:grid-cols-4'}`} />
            ) : viewMode === 'card' ? (
                <>
                    {filteredProjects.length > 0 ? (
                        <div className={`grid gap-5 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 ${gridCols === 5 ? 'xl:grid-cols-5' : 'xl:grid-cols-4'}`}>
                            {filteredProjects.map(project => (
                                <ProjectCard
                                    key={project.id}
                                    project={project}
                                    onViewProject={handleViewProject}
                                    onRequestDelete={requestDelete}
                                    onViewQuotation={() => toast(t('pm2x.project.quotation_not_impl'), { icon: '📄' })}
                                    onGenerateInvoice={handleGenerateInvoice}
                                    onViewInvoice={handleViewInvoice}
                                    allEmployees={allEmployees}
                                />
                            ))}
                        </div>
                    ) : (
                        <div className="text-center py-16 bg-white dark:bg-neutral-800 rounded-lg shadow-sm">
                            <h3 className="text-lg font-semibold text-neutral-700 dark:text-neutral-200">{t('pm2x.project.none_found')}</h3>
                            <p className="text-neutral-500 dark:text-neutral-400 mt-2">{t('pm2x.project.adjust_filters')}</p>
                        </div>
                    )}
                </>
            ) : (
                <DataTable<Project> onRowClick={handleViewProject}
                    data={filteredProjects}
                    columns={tableColumns}
                    actions={(project) => (
                        <div className="flex space-x-1">
                            <button onClick={() => handleViewProject(project)} className="text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 p-1" aria-label={t('pm2x.project.view_edit_aria', { name: project.name })}><EditIcon className="w-5 h-5" /></button>
                            <button onClick={() => requestDelete(project.id)} className="text-red-600 dark:text-red-400 hover:text-red-800 dark:hover:text-red-300 p-1" aria-label={t('pm2x.common.delete_name', { name: project.name })}><DeleteIcon className="w-5 h-5" /></button>
                        </div>
                    )}
                />
            )}


            <ConfirmationModal
                isOpen={showDeleteConfirmModal}
                onClose={() => setShowDeleteConfirmModal(false)}
                onConfirm={confirmDelete}
                title={t('pm2x.project.confirm_delete_title')}
                message={(() => {
                    const name = projects.find(p => p.id === itemToDeleteId)?.name || '';
                    return t('pm2x.project.confirm_delete_irreversible', { name });
                })()}
                confirmPhrase={projects.find(p => p.id === itemToDeleteId)?.name || undefined}
                confirmButtonText={t('pm2x.common.yes_delete')}
            />

            {/* Tareas pendientes: tabla en la misma vista (antes navegaba al dashboard). */}
            <Modal isOpen={showTasksModal} onClose={() => setShowTasksModal(false)} title={`${t('project.kpi.pending_tasks')} (${pendingTaskRows.length})`} size="3xl">
                {pendingTaskRows.length === 0 ? (
                    <p className="text-center text-neutral-500 dark:text-neutral-400 py-8">{'Sin tareas pendientes.'}</p>
                ) : (
                    <div className="overflow-x-auto rounded-lg border border-neutral-200 dark:border-neutral-700 max-h-[60vh]">
                        <table className="min-w-full text-sm">
                            <thead className="bg-neutral-50 dark:bg-neutral-900/50 border-b border-neutral-200 dark:border-neutral-700 sticky top-0">
                                <tr>
                                    <th className="px-3 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">{'Tarea'}</th>
                                    <th className="px-3 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">{'Proyecto'}</th>
                                    <th className="px-3 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">{'Estado'}</th>
                                    <th className="px-3 py-2.5"></th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700/60 text-neutral-700 dark:text-neutral-200">
                                {pendingTaskRows.map(tk => (
                                    <tr key={tk.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-700/30">
                                        <td className="px-3 py-2">{tk.title}</td>
                                        <td className="px-3 py-2">{(tk as any).projectName}</td>
                                        <td className="px-3 py-2"><span className="text-xs px-2 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-700">{tk.status}</span></td>
                                        <td className="px-3 py-2 text-right">
                                            <button onClick={() => { setShowTasksModal(false); navigate(`/pm/projects/${tk.projectId}?tab=tasks`); }} className="text-primary hover:underline text-xs">{'Abrir'}</button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </Modal>

            {/* Colaboradores: tabla en la misma vista (antes iba al módulo Tienda). */}
            <Modal isOpen={showCollabModal} onClose={() => setShowCollabModal(false)} title={`${t('project.kpi.collaborators')} (${scopeEmployees.length})`} size="3xl">
                {scopeEmployees.length === 0 ? (
                    <p className="text-center text-neutral-500 dark:text-neutral-400 py-8">{'Sin colaboradores.'}</p>
                ) : (
                    <div className="overflow-x-auto rounded-lg border border-neutral-200 dark:border-neutral-700 max-h-[60vh]">
                        <table className="min-w-full text-sm">
                            <thead className="bg-neutral-50 dark:bg-neutral-900/50 border-b border-neutral-200 dark:border-neutral-700 sticky top-0">
                                <tr>
                                    <th className="px-3 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">{'Nombre'}</th>
                                    <th className="px-3 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">{'Email'}</th>
                                    <th className="px-3 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">{'Rol'}</th>
                                    <th className="px-3 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">{'Departamento'}</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700/60 text-neutral-700 dark:text-neutral-200">
                                {scopeEmployees.map((e: any) => (
                                    <tr key={e.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-700/30">
                                        <td className="px-3 py-2">{`${e.name || ''} ${e.lastName || ''}`.trim() || '—'}</td>
                                        <td className="px-3 py-2">{e.email || '—'}</td>
                                        <td className="px-3 py-2">{e.roleName || e.position || e.role || '—'}</td>
                                        <td className="px-3 py-2">{e.department || e.departmentName || '—'}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </Modal>

            {/* Asistente IA de tareas (global): crear/mover/eliminar por voz o texto, con confirmación. */}
            {can('tasks.manage') && <AiTaskAssistant onApplied={() => window.location.reload()} />}
        </div>
    );
};
