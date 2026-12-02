import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Client, ClientFormData } from '../../types';
import { useData } from '../../contexts/DataContext';
import { DataTable, TableColumn } from '../../components/DataTable';
import { ClientFormModal } from './ClientFormModal';
import { ConfirmationModal } from '../../components/Modal';
import { PlusIcon, EditIcon, DeleteIcon, EyeIcon, ClipboardDocumentListIcon, BanknotesIcon, DocumentTextIcon, DocumentArrowDownIcon, PaperAirplaneIcon, LockClosedIcon, UserCircleIcon } from '../../components/icons';
import { openPortalPreview } from '../../utils/portalPreview';
import { Modal } from '../../components/Modal';
import { ClientStatementModal } from '../../components/ui/ClientStatementModal';
import { BUTTON_PRIMARY_SM_CLASSES, BUTTON_SECONDARY_SM_CLASSES } from '../../constants';
import { ImportModal, type ImportFieldDef } from '../../components/ui/ImportModal';
import { firstName as wpFirstName, lastName as wpLastName } from '../../utils/wpImport';

// Alias/transformaciones incluyen columnas de WordPress/WooCommerce (user_email, billing_*, etc.).
const CLIENT_IMPORT_FIELDS: ImportFieldDef[] = [
    { key: 'name', label: 'Nombre', required: true, aliases: ['nombre', 'name', 'first_name', 'billing_first_name', 'display_name', 'cliente'], transform: wpFirstName },
    { key: 'lastName', label: 'Apellido', aliases: ['apellido', 'last_name', 'billing_last_name', 'lastname'], transform: wpLastName },
    { key: 'email', label: 'Email', aliases: ['email', 'correo', 'user_email', 'billing_email', 'e-mail'] },
    { key: 'phone', label: 'Teléfono', aliases: ['telefono', 'phone', 'billing_phone', 'tel', 'celular'] },
    { key: 'companyName', label: 'Empresa', aliases: ['empresa', 'company', 'billing_company', 'compania'] },
    { key: 'address', label: 'Dirección', aliases: ['direccion', 'address', 'billing_address_1', 'billing_address'] },
    { key: 'city', label: 'Ciudad', aliases: ['ciudad', 'city', 'billing_city'] },
    { key: 'country', label: 'País', aliases: ['pais', 'country', 'billing_country'] },
    { key: 'zip', label: 'Código postal', aliases: ['zip', 'codigo postal', 'postcode', 'billing_postcode', 'cp'] },
    { key: 'taxId', label: 'ID fiscal / RNC', aliases: ['taxid', 'rnc', 'nif', 'cif', 'tax id'] },
];
import { ClientAccountModal } from '../../components/ui/ClientAccountModal';
import { ClientDetailViewModal } from '../../components/ui/ClientDetailViewModal';
import { ClientPOSReportModal } from '../../components/ui/ClientPOSReportModal';
import { ClientInvoiceModal } from '../../components/ui/ClientInvoiceModal';
import { useTranslation } from '../../contexts/GlobalSettingsContext';
import { clientsService } from '../../services/clients';
import { ApiError } from '../../services/api';
import { toast } from '../../hooks/useToast';
import { deleteWithUndo } from '../../utils/deleteWithUndo';
import { PermissionGate } from '../../components/PermissionGate';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { clientDocName } from '../../utils/clientName';

// Estado del acceso al portal de clientes (columna "Portal").
const PORTAL_LABEL: Record<string, { label: string; cls: string }> = {
    none: { label: 'Sin acceso', cls: 'bg-neutral-100 text-neutral-500 dark:bg-neutral-700 dark:text-neutral-300' },
    invited: { label: 'Invitado', cls: 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300' },
    active: { label: 'Activo', cls: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300' },
    blocked: { label: 'Acceso quitado', cls: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300' },
    disabled: { label: 'Cuenta desactivada', cls: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300' },
};

export const ClientsListPage: React.FC = () => {
    const { t } = useTranslation();
    const { clients, setClients } = useData();
    const [showFormModal, setShowFormModal] = useState(false);
    const [showImportModal, setShowImportModal] = useState(false);
    const [editingClient, setEditingClient] = useState<Client | null>(null);
    const [isLoading, setIsLoading] = useState(false);

    const [showDeleteConfirmModal, setShowDeleteConfirmModal] = useState(false);
    const [itemToDeleteId, setItemToDeleteId] = useState<string | null>(null);

    const [clientForAccount, setClientForAccount] = useState<Client | null>(null);
    const [clientForStatement, setClientForStatement] = useState<Client | null>(null);
    // Invitación al portal de clientes (crear acceso / reenviar).
    const [clientToInvite, setClientToInvite] = useState<Client | null>(null);
    const [inviteLink, setInviteLink] = useState<{ name: string; to: string; link: string; reason?: string | null } | null>(null);
    const confirmInvite = async () => {
        const c = clientToInvite;
        setClientToInvite(null);
        if (!c) return;
        try {
            const r = await clientsService.invitePortal(c.id);
            if (r.alreadyActive) {
                // Ya tenía cuenta (p. ej. es cliente de otro negocio): se le avisó que entre con su contraseña.
                if (r.emailSent) toast.success(`${clientDocName(c)} ya tenía cuenta del portal: se le avisó a ${r.to} que entre con su misma contraseña.`);
                else toast.error(`${clientDocName(c)} ya tiene cuenta del portal, pero no se pudo enviar el aviso${r.emailError ? ` (${r.emailError})` : ''}.`);
            } else if (r.emailSent) toast.success(`Invitación al portal enviada a ${r.to}`);
            else if (r.activationLink) setInviteLink({ name: clientDocName(c), to: r.to, link: r.activationLink, reason: r.emailError });
        } catch (e) {
            toast.error(e instanceof ApiError ? e.message : 'No se pudo enviar la invitación.');
        }
        loadPortalStatus();
    };
    // Acceso al portal por cliente (para la columna y el botón de quitar acceso).
    const [portalStatus, setPortalStatus] = useState<Record<string, string>>({});
    const loadPortalStatus = useCallback(() => {
        clientsService.portalAccess().then(setPortalStatus).catch(() => { /* la lista funciona sin esto */ });
    }, []);
    useEffect(() => { loadPortalStatus(); }, [loadPortalStatus]);
    const [clientToRevoke, setClientToRevoke] = useState<Client | null>(null);
    const confirmRevoke = async () => {
        const c = clientToRevoke;
        setClientToRevoke(null);
        if (!c) return;
        try {
            await clientsService.revokePortal(c.id);
            toast.success(`Se le quitó el acceso al portal a ${clientDocName(c)}.`);
            loadPortalStatus();
        } catch (e) {
            toast.error(e instanceof ApiError ? e.message : 'No se pudo quitar el acceso.');
        }
    };
    const [clientForDetail, setClientForDetail] = useState<Client | null>(null);
    const [clientForPOSReport, setClientForPOSReport] = useState<Client | null>(null);
    const [clientForInvoice, setClientForInvoice] = useState<Client | null>(null);

    const loadClients = useCallback(async () => {
        setIsLoading(true);
        try {
            const data = await clientsService.getAll();
            setClients(data as Client[]);
        } catch (err) {
            if (err instanceof ApiError) toast.error(err.message);
        } finally {
            setIsLoading(false);
        }
    }, [setClients]);

    useEffect(() => { loadClients(); }, [loadClients]);

    const openModalForCreate = (initialData?: Partial<ClientFormData>) => {
        setEditingClient(null);
        if (initialData) {
            setEditingClient({
                id: '',
                ...initialData,
                address: initialData.address || '',
                billingAddress: initialData.billingAddress || '',
                clientType: initialData.clientType || 'Particular',
                companyName: initialData.companyName || '',
                taxId: initialData.taxId || '',
                contactPersonName: initialData.contactPersonName || '',
                preferredCommunication: initialData.preferredCommunication || 'Email',
                clientNotes: initialData.clientNotes || '',
                industry: initialData.industry || '',
                acquisitionSource: initialData.acquisitionSource || '',
            } as Client);
        }
        setShowFormModal(true);
    };

    const openModalForEdit = (client: Client) => {
        setEditingClient(client);
        setShowFormModal(true);
    };

    // Abrir la edición de un cliente cuando llega ?edit=<id> (al hacer click en su nombre en otra tabla).
    const [searchParams, setSearchParams] = useSearchParams();
    useEffect(() => {
        const editId = searchParams.get('edit');
        if (!editId) return;
        const c = clients.find(cl => cl.id === editId);
        if (c) { setEditingClient(c); setShowFormModal(true); }
        // Limpiar el parámetro para no reabrir al cerrar.
        searchParams.delete('edit');
        setSearchParams(searchParams, { replace: true });
    }, [searchParams, clients]); // eslint-disable-line
    // Apertura directa del formulario de creación desde "+ Nuevo" del navbar (?new=1).
    useEffect(() => {
        if (searchParams.get('new') !== '1') return;
        openModalForCreate();
        searchParams.delete('new');
        setSearchParams(searchParams, { replace: true });
    }, [searchParams]); // eslint-disable-line

    const requestDelete = (clientId: string) => {
        setItemToDeleteId(clientId);
        setShowDeleteConfirmModal(true);
    };

    const confirmDelete = () => {
        if (!itemToDeleteId) { setShowDeleteConfirmModal(false); return; }
        const id = itemToDeleteId;
        const item = clients.find(c => c.id === id);
        setItemToDeleteId(null);
        setShowDeleteConfirmModal(false);
        deleteWithUndo({
            label: t('entity.client'),
            optimisticRemove: () => setClients(prev => prev.filter(c => c.id !== id)),
            restore: () => setClients(prev => (item && !prev.some(c => c.id === id)) ? [item, ...prev] : prev),
            apiDelete: () => clientsService.delete(id),
            errorMessage: t('pmx.client.delete_error'),
        });
    };

    const columns: TableColumn<Client>[] = [
        {
            header: t('common.name'),
            // Estas columnas renderizan JSX; sin filterValue/sortValue el buscador no ve su texto.
            filterValue: (client) => client.name,
            sortValue: (client) => client.name,
            accessor: (client) => (
                <div className="flex items-center min-w-[120px]">
                    <span className="truncate sm:whitespace-normal">{client.name}</span>
                    {client.isLoss && (
                        <span className="ml-2 px-2 py-0.5 text-xs font-bold bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300 rounded-full border border-red-200 dark:border-red-800">
                            {t('pmx.client.loss_badge')}
                        </span>
                    )}
                </div>
            ),
        },
        { header: t('client.field.lastname'), accessor: 'lastName' },
        { header: t('common.email'), accessor: 'email', noWrap: false },
        { header: t('common.phone'), accessor: 'phone' },
        { header: t('client.field.type'), filterValue: (client) => client.clientType || '', sortValue: (client) => client.clientType || '', accessor: (client) => client.clientType || 'N/A' },
        { header: t('client.field.company'), filterValue: (client) => client.companyName || '', sortValue: (client) => client.companyName || '', accessor: (client) => client.companyName || 'N/A', noWrap: false },
        {
            header: 'Portal',
            filterValue: (client) => PORTAL_LABEL[portalStatus[client.id] || 'none'].label,
            sortValue: (client) => PORTAL_LABEL[portalStatus[client.id] || 'none'].label,
            accessor: (client) => {
                const st = PORTAL_LABEL[portalStatus[client.id] || 'none'];
                return <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${st.cls}`}>{st.label}</span>;
            },
        },
    ];

    return (
        <div>
            <div className="flex justify-between items-center mb-6 flex-wrap gap-2">
                <h1 className="text-3xl font-semibold text-neutral-700 dark:text-neutral-200">{t('client.list.title')}</h1>
                <div className="flex items-center gap-2">
                    <PermissionGate require="clients.create">
                        <button onClick={() => setShowImportModal(true)} className={`${BUTTON_SECONDARY_SM_CLASSES} flex items-center`}>{t('pmx.common.import')}</button>
                        <button onClick={() => openModalForCreate()} className={`${BUTTON_PRIMARY_SM_CLASSES} flex items-center`}>
                            <PlusIcon /> {t('client.list.create')}
                        </button>
                    </PermissionGate>
                </div>
            </div>

            {showImportModal && (
                <ImportModal
                    isOpen={showImportModal}
                    onClose={() => setShowImportModal(false)}
                    title={t('pmx.client.import_title')}
                    fields={CLIENT_IMPORT_FIELDS}
                    onImport={(rows) => clientsService.bulkImport(rows)}
                    onDone={loadClients}
                />
            )}

            {isLoading && <LoadingSkeleton variant="table" rows={6} />}

            {!isLoading && clients.length === 0 && (
                <EmptyState
                    title={t('pmx.client.empty_title')}
                    description={t('pmx.client.empty_desc')}
                    cta={
                        <PermissionGate require="clients.create">
                            <button onClick={() => openModalForCreate()} className={BUTTON_PRIMARY_SM_CLASSES}>
                                {t('pmx.client.create_first')}
                            </button>
                        </PermissionGate>
                    }
                />
            )}

            {!isLoading && clients.length > 0 && (
                <DataTable<Client> onRowClick={openModalForEdit}
                    data={clients}
                    columns={columns}
                    actions={(client) => (
                        <div className="flex items-center gap-0.5">
                            <PermissionGate require="clients.view">
                                <button
                                    onClick={() => setClientForDetail(client)}
                                    className="text-teal-600 dark:text-teal-400 p-1 hover:text-teal-800"
                                    title={t('pmx.client.view_details')}
                                    aria-label={t('pmx.client.details_of', { name: client.name })}
                                >
                                    <EyeIcon className="w-5 h-5" />
                                </button>
                            </PermissionGate>
                            <PermissionGate require="clients.viewAccount">
                                <button
                                    onClick={() => setClientForAccount(client)}
                                    className="text-purple-600 dark:text-purple-400 p-1 hover:text-purple-800"
                                    title={t('pmx.client.account_360')}
                                    aria-label={t('pmx.client.account_of', { name: client.name })}
                                >
                                    <BanknotesIcon className="w-5 h-5" />
                                </button>
                            </PermissionGate>
                            <PermissionGate require="clients.viewAccount">
                                <button
                                    onClick={() => setClientForStatement(client)}
                                    className="text-rose-600 dark:text-rose-400 p-1 hover:text-rose-800"
                                    title="Estado de cuenta (PDF)"
                                    aria-label={`Estado de cuenta en PDF de ${client.name}`}
                                >
                                    <DocumentArrowDownIcon className="w-5 h-5" />
                                </button>
                            </PermissionGate>
                            <PermissionGate require="clients.viewAccount">
                                <button
                                    onClick={() => setClientForPOSReport(client)}
                                    className="text-emerald-600 dark:text-emerald-400 p-1 hover:text-emerald-800"
                                    title={t('pmx.client.pos_report')}
                                    aria-label={t('pmx.client.pos_report_of', { name: client.name })}
                                >
                                    <ClipboardDocumentListIcon className="w-5 h-5" />
                                </button>
                            </PermissionGate>
                            <PermissionGate require="clients.viewAccount">
                                <button
                                    onClick={() => setClientForInvoice(client)}
                                    className="text-indigo-600 dark:text-indigo-400 p-1 hover:text-indigo-800"
                                    title={t('pmx.client.generate_invoice')}
                                    aria-label={t('pmx.client.generate_invoice_to', { name: client.name })}
                                >
                                    <DocumentTextIcon className="w-5 h-5" />
                                </button>
                            </PermissionGate>
                            <PermissionGate require="clients.edit">
                                <button
                                    onClick={() => {
                                        if (!client.email) { toast.error('El cliente no tiene correo. Agrégalo en su ficha para invitarlo al portal.'); return; }
                                        setClientToInvite(client);
                                    }}
                                    className="text-sky-600 dark:text-sky-400 p-1 hover:text-sky-800"
                                    title="Invitar / reenviar acceso al portal de clientes"
                                    aria-label={`Invitar al portal a ${client.name}`}
                                >
                                    <PaperAirplaneIcon className="w-5 h-5" />
                                </button>
                            </PermissionGate>
                            {(portalStatus[client.id] === 'active' || portalStatus[client.id] === 'invited') && (
                                <button
                                    onClick={() => openPortalPreview(client.id)}
                                    className="text-amber-600 dark:text-amber-400 p-1 hover:text-amber-800"
                                    title="Ver el portal como este cliente (solo lectura)"
                                    aria-label={`Ver el portal como ${client.name}`}
                                >
                                    <UserCircleIcon className="w-5 h-5" />
                                </button>
                            )}
                            {(portalStatus[client.id] === 'active' || portalStatus[client.id] === 'invited') && (
                            <PermissionGate require="clients.edit">
                                <button
                                    onClick={() => setClientToRevoke(client)}
                                    className="text-neutral-500 dark:text-neutral-400 p-1 hover:text-red-600"
                                    title="Quitar acceso al portal de clientes"
                                    aria-label={`Quitar acceso al portal a ${client.name}`}
                                >
                                    <LockClosedIcon className="w-5 h-5" />
                                </button>
                            </PermissionGate>
                            )}
                            <PermissionGate require="clients.edit">
                                <button
                                    onClick={() => openModalForEdit(client)}
                                    className="text-blue-600 dark:text-blue-400 p-1 hover:text-blue-800"
                                    title={t('common.edit')}
                                    aria-label={t('pmx.client.edit_name', { name: `${client.name} ${client.lastName}` })}
                                >
                                    <EditIcon className="w-5 h-5" />
                                </button>
                            </PermissionGate>
                            <PermissionGate require="clients.delete">
                                <button
                                    onClick={() => requestDelete(client.id)}
                                    className="text-red-600 dark:text-red-400 p-1 hover:text-red-800"
                                    title={t('common.delete')}
                                    aria-label={t('pmx.client.delete_name', { name: `${client.name} ${client.lastName}` })}
                                >
                                    <DeleteIcon className="w-5 h-5" />
                                </button>
                            </PermissionGate>
                        </div>
                    )}
                />
            )}

            <ClientFormModal
                isOpen={showFormModal}
                onClose={() => { setShowFormModal(false); loadClients(); }}
                client={editingClient}
                onViewAccount={(c) => { setShowFormModal(false); setTimeout(() => setClientForAccount(c), 60); }}
            />
            <ClientAccountModal
                isOpen={!!clientForAccount}
                onClose={() => setClientForAccount(null)}
                client={clientForAccount}
            />
            <ClientStatementModal
                isOpen={!!clientForStatement}
                onClose={() => setClientForStatement(null)}
                clientId={clientForStatement?.id || null}
                clientName={clientForStatement ? clientDocName(clientForStatement) : undefined}
            />
            <ClientDetailViewModal
                isOpen={!!clientForDetail}
                onClose={() => setClientForDetail(null)}
                client={clientForDetail}
            />
            <ClientPOSReportModal
                isOpen={!!clientForPOSReport}
                onClose={() => setClientForPOSReport(null)}
                clientId={clientForPOSReport?.id || ''}
                clientName={clientForPOSReport ? clientDocName(clientForPOSReport) : undefined}
            />
            <ClientInvoiceModal
                isOpen={!!clientForInvoice}
                onClose={() => setClientForInvoice(null)}
                client={clientForInvoice}
            />

            <ConfirmationModal
                isOpen={!!clientToInvite}
                onClose={() => setClientToInvite(null)}
                onConfirm={confirmInvite}
                title="Invitar al portal de clientes"
                message={clientToInvite ? <>Se enviará a <strong>{clientToInvite.email}</strong> un enlace para crear su contraseña y entrar al portal, donde verá sus proyectos, facturas y pagos. Si ya se le había invitado, se le envía un enlace nuevo (los anteriores siguen sirviendo).</> : ''}
                confirmButtonText="Enviar invitación"
                cancelButtonText={t('common.cancel')}
            />
            <ConfirmationModal
                isOpen={!!clientToRevoke}
                onClose={() => setClientToRevoke(null)}
                onConfirm={confirmRevoke}
                title="Quitar acceso al portal"
                message={clientToRevoke ? <>{clientDocName(clientToRevoke)} ya no verá en su portal nada de este negocio. No se borra nada, y si es cliente de otros negocios seguirá viendo lo de ellos. Para devolverle el acceso, vuelve a invitarlo con el avión de papel.</> : ''}
                confirmButtonText="Quitar acceso"
                cancelButtonText={t('common.cancel')}
            />
            <Modal isOpen={!!inviteLink} onClose={() => setInviteLink(null)} title="Enlace de acceso al portal" size="lg">
                {inviteLink && (
                    <div className="space-y-3 text-sm">
                        <p>No se pudo enviar el correo a <strong>{inviteLink.to}</strong>{inviteLink.reason ? ` (${inviteLink.reason})` : ''}. Puedes compartirle este enlace a {inviteLink.name} por otro medio:</p>
                        <div className="flex gap-2">
                            <input readOnly value={inviteLink.link} onFocus={e => e.currentTarget.select()} className="flex-1 h-9 px-2.5 text-sm rounded-md border border-neutral-300 dark:border-neutral-600 bg-neutral-50 dark:bg-neutral-900" />
                            <button type="button" onClick={() => { navigator.clipboard?.writeText(inviteLink.link).then(() => toast.success('Enlace copiado')); }} className={BUTTON_PRIMARY_SM_CLASSES}>Copiar</button>
                        </div>
                    </div>
                )}
            </Modal>
            <ConfirmationModal
                isOpen={showDeleteConfirmModal}
                onClose={() => { setShowDeleteConfirmModal(false); setItemToDeleteId(null); }}
                onConfirm={confirmDelete}
                title={t('pmx.client.confirm_delete_title')}
                message={t('pmx.client.confirm_delete_msg')}
                confirmButtonText={t('pmx.common.yes_delete')}
                cancelButtonText={t('common.cancel')}
            />
        </div>
    );
};
