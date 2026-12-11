import React, { useState, useEffect, useMemo } from 'react';
import { imageFileError, uploadErrorMessage, shrinkImage, IMAGE_MAX_SIDE } from '../../utils/imageFile';
import { toast } from 'react-hot-toast';
import { Employee, EmployeeFormData, UserStatus, PermissionCategory, EmployeePermissions } from '../../types';
import { useData } from '../../contexts/DataContext';
import { Modal, ConfirmationModal } from '../../components/Modal';
import { EMPLOYEE_ROLES, inputFormStyle, BUTTON_SECONDARY_SM_CLASSES, BUTTON_CLOSE_SM_CLASSES, BUTTON_PRIMARY_SM_CLASSES } from '../../constants';
import { LockClosedIcon, KeyIcon, CameraIcon, TrashIconMini, ExclamationTriangleIcon, EditIcon } from '../../components/icons';
import { RichTextEditor } from '../../components/ui/RichTextEditor';
import { useTranslation } from '../../contexts/GlobalSettingsContext';
import { permLabel, permCategoryLabel } from '../../utils/permissionLabels';
import { employeesService, type EmployeeRecord } from '../../services/employees';
import { permissionsService } from '../../services/permissions';
import { authService } from '../../services/auth';
import { API_URL, ApiError } from '../../services/api';
import { employeePositionsService, employeeDepartmentsService, type LookupItem } from '../../services/employeeMeta';
import { PlusIcon } from '../../components/icons';
import { rolesService, type Role } from '../../services/roles';
import { RoleFormModal } from './RoleFormModal';
import { SelectWithCreate } from '../../components/ui/SelectWithCreate';
import { PhoneInput } from '../../components/ui/PhoneInput';
import { SensitiveInput } from '../../components/ui/SensitiveInput';

interface EmployeeFormModalProps {
    isOpen: boolean;
    onClose: () => void;
    employee: Employee | null;
    /** Se invoca al crear un colaborador con acceso: devuelve el enlace de activación (respaldo). */
    onActivationLink?: (info: { name: string; link: string; emailSent?: boolean }) => void;
}

interface EmployeeFormState extends EmployeeFormData {
    enableLogin?: boolean;
}

const fieldToTabMap: Record<string, string> = {
    name: 'Personal',
    lastName: 'Personal',
    phone: 'Personal',
    email: 'Acceso y Empleo',
    pin: 'Acceso y Empleo',
    confirmPin: 'Acceso y Empleo',
    role: 'Acceso y Empleo',
    salary: 'Acceso y Empleo',
};

// ── ManageLookupModal — crear, RENOMBRAR y eliminar puestos o departamentos ──────
interface ManageLookupModalProps {
    isOpen: boolean;
    title: string;
    placeholder: string;
    items: LookupItem[];
    onClose: () => void;
    onCreate: (name: string) => Promise<void>;
    onRename: (id: string, name: string) => Promise<void>;
    onDelete: (id: string) => Promise<void>;
}

const ManageLookupModal: React.FC<ManageLookupModalProps> = ({ isOpen, title, placeholder, items, onClose, onCreate, onRename, onDelete }) => {
    const { t } = useTranslation();
    const [name, setName] = useState('');
    const [saving, setSaving] = useState(false);
    const [edits, setEdits] = useState<Record<string, string>>({});
    const [busyId, setBusyId] = useState<string | null>(null);
    if (!isOpen) return null;

    const handleCreate = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!name.trim()) return;
        setSaving(true);
        try { await onCreate(name.trim()); setName(''); }
        catch { toast.error(t('pm2x.quickcreate.save_error')); }
        finally { setSaving(false); }
    };

    const handleRename = async (id: string, original: string) => {
        const next = (edits[id] ?? original).trim();
        if (!next || next === original) return;
        setBusyId(id);
        try { await onRename(id, next); setEdits(prev => { const n = { ...prev }; delete n[id]; return n; }); }
        catch { toast.error(t('pm2x.quickcreate.save_error')); }
        finally { setBusyId(null); }
    };

    const handleDelete = async (id: string) => {
        setBusyId(id);
        try { await onDelete(id); }
        catch { toast.error(t('pm2x.quickcreate.delete_error')); }
        finally { setBusyId(null); }
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} title={title} size="md">
            <div className="space-y-4">
                {/* Lista existente: renombrar / eliminar */}
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                    {items.length === 0 ? (
                        <p className="text-sm text-neutral-500 dark:text-neutral-400">{t('pm2x.quickcreate.empty')}</p>
                    ) : items.map(it => {
                        const val = edits[it.id] ?? it.name;
                        const changed = val.trim() !== it.name && val.trim() !== '';
                        return (
                            <div key={it.id} className="flex items-center gap-2">
                                <input
                                    type="text"
                                    value={val}
                                    onChange={e => setEdits(prev => ({ ...prev, [it.id]: e.target.value }))}
                                    onKeyDown={e => { if (e.key === 'Enter') handleRename(it.id, it.name); }}
                                    className={`${inputFormStyle} flex-1`}
                                    disabled={busyId === it.id}
                                />
                                {changed && (
                                    <button type="button" onClick={() => handleRename(it.id, it.name)} disabled={busyId === it.id} className="p-2 text-primary hover:bg-primary/10 rounded-md" title={t('common.save')}>
                                        <svg className="w-5 h-5" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" /></svg>
                                    </button>
                                )}
                                <button type="button" onClick={() => handleDelete(it.id)} disabled={busyId === it.id} className="p-2 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-md" title={t('common.delete')}>
                                    <TrashIconMini className="w-5 h-5" />
                                </button>
                            </div>
                        );
                    })}
                </div>

                {/* Crear nuevo */}
                <form onSubmit={handleCreate} className="flex items-center gap-2 border-t dark:border-neutral-700 pt-3">
                    <input type="text" value={name} onChange={e => setName(e.target.value)} placeholder={placeholder} className={`${inputFormStyle} flex-1`} />
                    <button type="submit" className={BUTTON_PRIMARY_SM_CLASSES} disabled={saving || !name.trim()}>
                        {saving ? t('common.saving') : t('common.create')}
                    </button>
                </form>

                <div className="flex justify-end">
                    <button type="button" onClick={onClose} className={BUTTON_CLOSE_SM_CLASSES}>{t('common.close') || t('common.cancel')}</button>
                </div>
            </div>
        </Modal>
    );
};

export const EmployeeFormModal: React.FC<EmployeeFormModalProps> = ({ isOpen, onClose, employee, onActivationLink }) => {
    const { t } = useTranslation();
    const { setEmployees } = useData();

    const [activeTab, setActiveTab] = useState('Personal');
    const [catalog, setCatalog] = useState<PermissionCategory[]>([]);
    const [catalogLoading, setCatalogLoading] = useState(false);
    const [linkedUser, setLinkedUser] = useState<EmployeeRecord['user']>(null);
    const [resending, setResending] = useState(false);
    // Tras guardar con email cambiado, preguntamos si reenviar el correo de activación.
    const [askResend, setAskResend] = useState(false);

    const tabs = [
        { id: 'Personal', label: t('employee.tab.personal') || 'Personal' },
        { id: 'Acceso y Empleo', label: t('employee.tab.access') || 'Acceso y Empleo' },
        { id: 'Acceso y Permisos', label: t('pm2x.employee.tab.permissions_access') },
        { id: 'Información Adicional', label: t('employee.tab.info') || 'Información Adicional' },
    ];

    const initialFormState: EmployeeFormState = {
        name: '',
        lastName: '',
        email: '',
        employeeNumber: undefined,
        role: EMPLOYEE_ROLES[0],
        address: '',
        phone: '',
        emergencyContactName: '',
        emergencyContactRelationship: '',
        emergencyContactPhone: '',
        hireDate: new Date().toISOString().split('T')[0],
        department: '',
        salary: 0,
        bankName: '',
        bankAccountNumber: '',
        socialSecurityNumber: '',
        profilePictureUrl: '',
        pin: '',
        confirmPin: '',
        permissions: {},
        enableLogin: false,
    };

    const [formData, setFormData] = useState<EmployeeFormState>(initialFormState);
    // Sueldo como string mientras se edita (permite escribir el punto decimal sin que se borre).
    const [salaryInput, setSalaryInput] = useState('');
    const [imageFile, setImageFile] = useState<File | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
    const [positions, setPositions] = useState<LookupItem[]>([]);
    const [empDepartments, setEmpDepartments] = useState<LookupItem[]>([]);
    const [showPositionModal, setShowPositionModal] = useState(false);
    const [showDeptModal, setShowDeptModal] = useState(false);
    // Edición inline del puesto/departamento seleccionado (renombrar) + confirmación de borrado.
    const [editPos, setEditPos] = useState(false);
    const [editPosVal, setEditPosVal] = useState('');
    const [editDept, setEditDept] = useState(false);
    const [editDeptVal, setEditDeptVal] = useState('');
    const [lookupToDelete, setLookupToDelete] = useState<{ kind: 'pos' | 'dept'; id: string; name: string } | null>(null);
    // Rol de permisos (centralizado). Los permisos vienen 100% del rol.
    const [roles, setRoles] = useState<Role[]>([]);
    const [permissionRoleId, setPermissionRoleId] = useState<string>('');
    // Acceso suspendido solo en este negocio (la cuenta sigue activa en otros).
    const [accessDisabled, setAccessDisabled] = useState(false);
    const [showRoleModal, setShowRoleModal] = useState(false);

    // Cargar catálogo de permisos cuando se abre el modal
    useEffect(() => {
        if (!isOpen) return;
        let cancelled = false;
        setCatalogLoading(true);
        permissionsService.getCatalog()
            .then(res => { if (!cancelled) setCatalog(res.categories); })
            .catch(() => { if (!cancelled) toast.error(t('pm2x.employee.catalog_error')); })
            .finally(() => { if (!cancelled) setCatalogLoading(false); });
        employeePositionsService.getAll().then(data => { if (!cancelled) setPositions(data); }).catch(() => {});
        employeeDepartmentsService.getAll().then(data => { if (!cancelled) setEmpDepartments(data); }).catch(() => {});
        rolesService.getAll().then(data => { if (!cancelled) setRoles(data); }).catch(() => {});
        return () => { cancelled = true; };
    }, [isOpen]);

    // Inicializar el form al abrir
    useEffect(() => {
        if (!isOpen) return;
        if (employee) {
            const empAny = employee as unknown as EmployeeRecord;
            const linked = empAny.user ?? null;
            setLinkedUser(linked);
            setPermissionRoleId((linked as any)?.permissionRoleId || '');
            setAccessDisabled(!!(empAny as any).accessDisabled);
            setFormData({
                name: employee.name,
                lastName: employee.lastName,
                email: employee.email,
                employeeNumber: employee.employeeNumber ?? undefined,
                role: employee.role,
                address: employee.address || '',
                phone: employee.phone || '',
                emergencyContactName: employee.emergencyContactName || '',
                emergencyContactRelationship: employee.emergencyContactRelationship || '',
                emergencyContactPhone: employee.emergencyContactPhone || '',
                hireDate: employee.hireDate || new Date().toISOString().split('T')[0],
                department: employee.department || '',
                salary: employee.salary || 0,
                bankName: employee.bankName || '',
                bankAccountNumber: employee.bankAccountNumber || '',
                socialSecurityNumber: employee.socialSecurityNumber || '',
                profilePictureUrl: employee.profilePictureUrl || '',
                pin: employee.pin || '',
                confirmPin: employee.pin || '',
                permissions: linked?.permissions?.permissions || {},
                enableLogin: !!linked,
            });
            setSalaryInput(employee.salary ? String(employee.salary) : '');
        } else {
            setLinkedUser(null);
            setPermissionRoleId('');
            setFormData(initialFormState);
            setSalaryInput('');
        }
        setActiveTab('Personal');
        setImageFile(null);
        setFieldErrors({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [employee, isOpen]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
        const { name, value, type } = e.target;
        setFormData(prev => ({
            ...prev,
            [name]: type === 'number' ? (parseFloat(value) || 0) : value,
        }));
    };

    const handleEnableLoginToggle = (checked: boolean) => {
        setFormData(prev => ({ ...prev, enableLogin: checked }));
    };

    const handlePermissionToggle = (key: string, checked: boolean) => {
        setFormData(prev => ({
            ...prev,
            permissions: { ...(prev.permissions || {}), [key]: checked },
        }));
    };

    const toggleCategoryAll = (category: PermissionCategory, target: boolean) => {
        setFormData(prev => {
            const next = { ...(prev.permissions || {}) };
            for (const p of category.permissions) next[p.key] = target;
            return { ...prev, permissions: next };
        });
    };

    const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        const bad = file ? imageFileError(file) : null;
        if (bad) { toast.error(bad); return; }
        if (file) {
            setImageFile(file);
            const reader = new FileReader();
            reader.onloadend = () => setFormData(prev => ({ ...prev, profilePictureUrl: reader.result as string }));
            reader.readAsDataURL(file);
        }
    };

    const handleResendInvitation = async () => {
        if (!employee) return;
        setResending(true);
        try {
            const res = await authService.resendInvitation(employee.id);
            toast.success(t('pm2x.employee.invite_resent', { date: new Date(res.expiresAt).toLocaleString() }));
        } catch (err) {
            const msg = err instanceof ApiError ? err.message : t('pm2x.employee.resend_error');
            toast.error(msg);
        } finally {
            setResending(false);
        }
    };

    const validateForm = (): Record<string, string> => {
        const errors: Record<string, string> = {};
        if (!formData.name.trim()) errors.name = t('pm2x.employee.err.name_required');
        if (!formData.lastName.trim()) errors.lastName = t('pm2x.employee.err.lastname_required');
        if (!formData.email.trim()) errors.email = t('pm2x.employee.err.email_required');
        else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) errors.email = t('pm2x.employee.err.email_invalid');

        if (formData.pin || formData.confirmPin) {
            if (!/^\d{4}$/.test(formData.pin || '')) errors.pin = t('pm2x.employee.err.pin_4digits');
            if (formData.pin !== formData.confirmPin) errors.confirmPin = t('pm2x.employee.err.pin_mismatch');
        }

        if (salaryInput.trim() && !Number.isFinite(parseFloat(salaryInput.replace(',', '.')))) errors.salary = t('pm2x.employee.err.invalid_amount');

        return errors;
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const localErrors = validateForm();
        setFieldErrors(localErrors);

        if (Object.keys(localErrors).length > 0) {
            const firstErrorField = Object.keys(localErrors)[0];
            const targetTab = fieldToTabMap[firstErrorField];
            if (targetTab) setActiveTab(targetTab);
            return;
        }

        setIsSubmitting(true);
        try {
            let finalImageUrl = formData.profilePictureUrl;
            if (imageFile) {
                const token = localStorage.getItem('pazzi_token');
                const uploadFormData = new FormData();
                uploadFormData.append('file', await shrinkImage(imageFile, IMAGE_MAX_SIDE.small));
                const uploadResponse = await fetch(`${API_URL}/upload`, {
                    method: 'POST',
                    headers: { Authorization: `Bearer ${token}` },
                    body: uploadFormData,
                });
                if (!uploadResponse.ok) {
                    const msg = await uploadErrorMessage(uploadResponse);
                    setImageFile(null);
                    setFormData(prev => ({ ...prev, profilePictureUrl: (employee as any)?.profilePictureUrl || '' }));
                    toast.error(msg);
                    return;
                }
                const uploadResult = await uploadResponse.json();
                finalImageUrl = uploadResult.url;
            }

            const { confirmPin, enableLogin, permissions, salary, ...rest } = formData;
            // Los permisos vienen del ROL (centralizado). Mandamos su snapshot como legacy.
            const rolePerms = roles.find(r => r.id === permissionRoleId)?.permissions || {};
            const salaryNum = parseFloat(salaryInput.replace(',', '.'));
            const payload = {
                ...rest,
                profilePictureUrl: finalImageUrl,
                salary: Number.isFinite(salaryNum) && salaryNum > 0 ? salaryNum : null,
                // Enviar enableLogin al crear, o al habilitar acceso por primera vez a un empleado sin cuenta.
                ...(linkedUser ? {} : { enableLogin: !!enableLogin }),
                // Si hay user vinculado o estamos creando con login → mandar rol + snapshot de permisos
                ...(enableLogin || linkedUser ? { permissionRoleId: permissionRoleId || null, permissions: rolePerms } : {}),
                ...(linkedUser ? { accessDisabled } : {}),
            };

            const saved = employee
                ? await employeesService.update(employee.id, payload)
                : await employeesService.create(payload);

            setEmployees(prev => employee
                ? prev.map(emp => emp.id === employee.id ? (saved as unknown as Employee) : emp)
                : [...prev, saved as unknown as Employee]);

            // ¿Cambió el email de un empleado con cuenta de acceso? → preguntar si reenviar.
            const emailChanged = !!employee && !!linkedUser && employee.email !== formData.email.trim();

            const activationLink = (saved as any)?.activationLink as string | undefined;
            const emailSent = (saved as any)?.emailSent as boolean | undefined;
            // Se acaba de habilitar el acceso (al crear, o al editar un empleado que no tenía cuenta).
            if ((saved as any)?.linkedExistingAccount) {
                // Ya tenía cuenta (colaborador de otro negocio): solo se le agregó este negocio.
                toast.success(t('pm2x.employee.linked_existing'));
            } else if (!linkedUser && enableLogin) {
                const base = employee ? t('pm2x.employee.access_enabled') : t('pm2x.employee.created');
                toast.success(emailSent
                    ? `${base}${t('pm2x.employee.invite_email_sent_suffix')}`
                    : `${base}${t('pm2x.employee.invite_share_suffix')}`);
                if (activationLink) {
                    onActivationLink?.({ name: `${formData.name} ${formData.lastName}`.trim(), link: activationLink, emailSent });
                }
            } else {
                toast.success(employee ? t('pm2x.employee.updated') : t('pm2x.employee.created'));
            }

            if (emailChanged) {
                // No cerramos aún: mostramos la confirmación de reenvío.
                setAskResend(true);
            } else {
                onClose();
            }
        } catch (error) {
            if (error instanceof ApiError) {
                if (error.status === 400 && Array.isArray(error.errors)) {
                    const backendErrors: Record<string, string> = {};
                    error.errors.forEach((err: any) => {
                        const path = err.field || err.path?.[0];
                        if (path) backendErrors[path] = err.message;
                    });
                    setFieldErrors(backendErrors);
                    toast.error(t('pm2x.employee.check_errors'));
                } else {
                    toast.error(error.message);
                }
            } else {
                toast.error(t('pm2x.employee.connection_error'));
            }
        } finally {
            setIsSubmitting(false);
        }
    };

    const tabsWithErrors = useMemo(() => {
        const tabSet = new Set<string>();
        Object.keys(fieldErrors).forEach(field => {
            const tabName = fieldToTabMap[field];
            if (tabName) tabSet.add(tabName);
        });
        return tabSet;
    }, [fieldErrors]);

    const permsCount = useMemo(() => {
        const perms = formData.permissions as EmployeePermissions || {};
        return Object.values(perms).filter(Boolean).length;
    }, [formData.permissions]);

    // ── Editar/eliminar el puesto/departamento SELECCIONADO (inline, sin abrir el modal de gestión) ──
    const selectedPos = positions.find(p => p.name === formData.role) || null;
    const selectedDept = empDepartments.find(d => d.name === formData.department) || null;

    const saveEditPos = async () => {
        const name = editPosVal.trim();
        if (!selectedPos || !name) { setEditPos(false); return; }
        try {
            const updated = await employeePositionsService.update(selectedPos.id, name);
            setPositions(prev => prev.map(p => p.id === selectedPos.id ? updated : p).sort((a, b) => a.name.localeCompare(b.name)));
            setFormData(prev => ({ ...prev, role: updated.name }));
            setEditPos(false);
        } catch (err) { toast.error(err instanceof ApiError ? err.message : t('pm2x.employee.connection_error')); }
    };
    const saveEditDept = async () => {
        const name = editDeptVal.trim();
        if (!selectedDept || !name) { setEditDept(false); return; }
        try {
            const updated = await employeeDepartmentsService.update(selectedDept.id, name);
            setEmpDepartments(prev => prev.map(d => d.id === selectedDept.id ? updated : d).sort((a, b) => a.name.localeCompare(b.name)));
            setFormData(prev => ({ ...prev, department: updated.name }));
            setEditDept(false);
        } catch (err) { toast.error(err instanceof ApiError ? err.message : t('pm2x.employee.connection_error')); }
    };
    const confirmDeleteLookup = async () => {
        if (!lookupToDelete) return;
        try {
            if (lookupToDelete.kind === 'pos') {
                await employeePositionsService.delete(lookupToDelete.id);
                setPositions(prev => prev.filter(p => p.id !== lookupToDelete.id));
                setFormData(prev => prev.role === lookupToDelete.name ? { ...prev, role: '' } : prev);
            } else {
                await employeeDepartmentsService.delete(lookupToDelete.id);
                setEmpDepartments(prev => prev.filter(d => d.id !== lookupToDelete.id));
                setFormData(prev => prev.department === lookupToDelete.name ? { ...prev, department: '' } : prev);
            }
            setLookupToDelete(null);
        } catch (err) { toast.error(err instanceof ApiError ? err.message : t('pm2x.employee.connection_error')); }
    };

    return (
        <>
        <Modal isOpen={isOpen} onClose={onClose} title={employee ? (t('employee.form.edit') || 'Editar empleado') : (t('employee.form.create') || 'Nuevo empleado')} size="2xl">
            <form onSubmit={handleSubmit}>
                <div className="flex border-b border-neutral-200 dark:border-neutral-700 mb-4 -mx-4 px-4 overflow-x-auto">
                    {tabs.map(tab => {
                        const hasError = tabsWithErrors.has(tab.id);
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setActiveTab(tab.id)}
                                className={`px-3 py-2 text-sm font-medium border-b-2 transition-colors duration-200 whitespace-nowrap ${
                                    activeTab === tab.id
                                        ? 'border-primary text-primary'
                                        : hasError
                                            ? 'border-red-500 text-red-600'
                                            : 'border-transparent text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200'
                                }`}
                            >
                                {tab.label}
                                {hasError && <span className="ml-1 text-red-500 font-bold">*</span>}
                            </button>
                        );
                    })}
                </div>

                <div className="space-y-4 max-h-[65vh] overflow-y-auto pr-2 px-1">
                    {Object.keys(fieldErrors).length > 0 && (
                        <div className="p-3 mb-2 rounded-md bg-red-50 border border-red-200 flex items-center text-red-700 text-xs">
                            <ExclamationTriangleIcon className="w-4 h-4 mr-2 flex-shrink-0" />
                            {t('pm2x.employee.fix_errors')}
                        </div>
                    )}

                    {/* Personal Tab */}
                    <div className={activeTab === 'Personal' ? 'space-y-4' : 'hidden'}>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-sm font-medium">{t('employee.field.name') || 'Nombre'}</label>
                                <input type="text" name="name" value={formData.name} onChange={handleChange} className={`${inputFormStyle} ${fieldErrors.name ? 'border-red-500 focus:ring-red-500' : ''}`} />
                                {fieldErrors.name && <p className="mt-1 text-xs text-red-500">{fieldErrors.name}</p>}
                            </div>
                            <div>
                                <label className="block text-sm font-medium">{t('employee.field.lastname') || 'Apellido'}</label>
                                <input type="text" name="lastName" value={formData.lastName} onChange={handleChange} className={`${inputFormStyle} ${fieldErrors.lastName ? 'border-red-500 focus:ring-red-500' : ''}`} />
                                {fieldErrors.lastName && <p className="mt-1 text-xs text-red-500">{fieldErrors.lastName}</p>}
                            </div>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-sm font-medium">{t('employee.field.phone') || 'Teléfono'}</label>
                                <PhoneInput name="phone" value={formData.phone || ''} onChange={(val) => handleChange({ target: { name: 'phone', value: val, type: 'tel' } } as any)} className="w-full" />
                            </div>
                        </div>
                        <div>
                            <label className="block text-sm font-medium">{t('employee.field.address') || 'Dirección'}</label>
                            <RichTextEditor value={formData.address || ''} onChange={(value) => setFormData(prev => ({ ...prev, address: value }))} placeholder={t('pm2x.employee.address_placeholder')} />
                        </div>
                        <div>
                            <label className="block text-sm font-medium">{t('employee.field.photo')}</label>
                            <div className="mt-1 flex items-center space-x-4">
                                {formData.profilePictureUrl ? (
                                    <div className="relative w-24 h-24 border rounded-full overflow-hidden bg-neutral-100 dark:bg-neutral-800 shadow-inner">
                                        <img src={formData.profilePictureUrl} alt={t('pm2x.common.preview')} className="w-full h-full object-cover" />
                                        <button type="button" onClick={() => { setFormData(prev => ({ ...prev, profilePictureUrl: '' })); setImageFile(null); }} className="absolute top-0 right-0 bg-red-500 text-white p-1 rounded-full hover:bg-red-600">
                                            <TrashIconMini className="w-3 h-3" />
                                        </button>
                                    </div>
                                ) : (
                                    <label htmlFor="employee-image-input" className="w-24 h-24 border-2 border-dashed border-neutral-300 dark:border-neutral-600 rounded-full flex items-center justify-center bg-neutral-50 dark:bg-neutral-800 cursor-pointer hover:border-primary hover:bg-primary/5 transition-colors" title={t('pm2x.employee.choose_image_title')}>
                                        <CameraIcon className="w-8 h-8 text-neutral-400" />
                                    </label>
                                )}
                                <label className={BUTTON_SECONDARY_SM_CLASSES + ' cursor-pointer'}>
                                    {t('common.choose_file')}
                                    <input id="employee-image-input" type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
                                </label>
                            </div>
                        </div>
                    </div>

                    {/* Acceso y Empleo Tab */}
                    <div className={activeTab === 'Acceso y Empleo' ? 'space-y-4' : 'hidden'}>
                        <div>
                            <label className="block text-sm font-medium">{t('pm2x.employee.email_user')}</label>
                            <input type="email" name="email" value={formData.email} onChange={handleChange} className={`${inputFormStyle} ${fieldErrors.email ? 'border-red-500 focus:ring-red-500' : ''}`} />
                            {fieldErrors.email && <p className="mt-1 text-xs text-red-500">{fieldErrors.email}</p>}
                            {!!employee && linkedUser && <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">{t('pm2x.employee.email_change_note')}</p>}
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t pt-4 dark:border-neutral-600">
                            <div>
                                <label className="block text-sm font-medium flex items-center"><KeyIcon className="w-3 h-3 mr-1" />{t('pm2x.employee.pin_pos')}</label>
                                <input type="password" name="pin" value={formData.pin || ''} onChange={handleChange} className={`${inputFormStyle} ${fieldErrors.pin ? 'border-red-500 focus:ring-red-500' : ''}`} placeholder="****" maxLength={4} />
                                {fieldErrors.pin && <p className="mt-1 text-xs text-red-500">{fieldErrors.pin}</p>}
                            </div>
                            <div>
                                <label className="block text-sm font-medium flex items-center"><KeyIcon className="w-3 h-3 mr-1" />{t('pm2x.employee.confirm_pin')}</label>
                                <input type="password" name="confirmPin" value={formData.confirmPin || ''} onChange={handleChange} className={`${inputFormStyle} ${fieldErrors.confirmPin ? 'border-red-500 focus:ring-red-500' : ''}`} placeholder="****" maxLength={4} />
                                {fieldErrors.confirmPin && <p className="mt-1 text-xs text-red-500">{fieldErrors.confirmPin}</p>}
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-sm font-medium">{t('pm2x.employee.position')}</label>
                                {editPos ? (
                                    <div className="flex gap-2">
                                        <input value={editPosVal} onChange={e => setEditPosVal(e.target.value)} className={inputFormStyle + ' flex-1'} autoFocus
                                            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); saveEditPos(); } if (e.key === 'Escape') setEditPos(false); }} />
                                        <button type="button" onClick={saveEditPos} className="px-3 rounded-md bg-primary text-white text-sm font-semibold">{t('common.save')}</button>
                                        <button type="button" onClick={() => setEditPos(false)} className={BUTTON_SECONDARY_SM_CLASSES}>{t('common.cancel')}</button>
                                    </div>
                                ) : (
                                    <div className="flex gap-2">
                                        <select name="role" value={formData.role} onChange={handleChange} className={inputFormStyle + ' flex-1'}>
                                            <option value="">{t('pm2x.common.select_placeholder')}</option>
                                            {positions.map(p => <option key={p.id} value={p.name}>{p.name}</option>)}
                                        </select>
                                        {selectedPos && (
                                            <>
                                                <button type="button" onClick={() => { setEditPosVal(selectedPos.name); setEditPos(true); }} className={BUTTON_SECONDARY_SM_CLASSES} title={t('common.edit')}>
                                                    <EditIcon className="w-4 h-4" />
                                                </button>
                                                <button type="button" onClick={() => setLookupToDelete({ kind: 'pos', id: selectedPos.id, name: selectedPos.name })} className="px-3 rounded-md border border-red-300 text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30" title={t('common.delete')}>
                                                    <TrashIconMini className="w-4 h-4" />
                                                </button>
                                            </>
                                        )}
                                        <button type="button" onClick={() => setShowPositionModal(true)} className={BUTTON_SECONDARY_SM_CLASSES} title={t('pm2x.employee.add_position')}>
                                            <PlusIcon className="w-4 h-4" />
                                        </button>
                                    </div>
                                )}
                            </div>
                            <div>
                                <label className="block text-sm font-medium">{t('pm2x.employee.department')}</label>
                                {editDept ? (
                                    <div className="flex gap-2">
                                        <input value={editDeptVal} onChange={e => setEditDeptVal(e.target.value)} className={inputFormStyle + ' flex-1'} autoFocus
                                            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); saveEditDept(); } if (e.key === 'Escape') setEditDept(false); }} />
                                        <button type="button" onClick={saveEditDept} className="px-3 rounded-md bg-primary text-white text-sm font-semibold">{t('common.save')}</button>
                                        <button type="button" onClick={() => setEditDept(false)} className={BUTTON_SECONDARY_SM_CLASSES}>{t('common.cancel')}</button>
                                    </div>
                                ) : (
                                    <div className="flex gap-2">
                                        <select name="department" value={formData.department || ''} onChange={handleChange} className={inputFormStyle + ' flex-1'}>
                                            <option value="">{t('pm2x.common.select_placeholder')}</option>
                                            {empDepartments.map(d => <option key={d.id} value={d.name}>{d.name}</option>)}
                                        </select>
                                        {selectedDept && (
                                            <>
                                                <button type="button" onClick={() => { setEditDeptVal(selectedDept.name); setEditDept(true); }} className={BUTTON_SECONDARY_SM_CLASSES} title={t('common.edit')}>
                                                    <EditIcon className="w-4 h-4" />
                                                </button>
                                                <button type="button" onClick={() => setLookupToDelete({ kind: 'dept', id: selectedDept.id, name: selectedDept.name })} className="px-3 rounded-md border border-red-300 text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30" title={t('common.delete')}>
                                                    <TrashIconMini className="w-4 h-4" />
                                                </button>
                                            </>
                                        )}
                                        <button type="button" onClick={() => setShowDeptModal(true)} className={BUTTON_SECONDARY_SM_CLASSES} title={t('pm2x.employee.add_department')}>
                                            <PlusIcon className="w-4 h-4" />
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-sm font-medium">{t('pm2x.employee.number')}</label>
                                <input
                                    type="text"
                                    inputMode="numeric"
                                    name="employeeNumber"
                                    value={formData.employeeNumber ?? ''}
                                    onChange={(e) => {
                                        const digits = e.target.value.replace(/\D/g, '');
                                        setFormData(prev => ({ ...prev, employeeNumber: digits ? Number(digits) : undefined } as EmployeeFormState));
                                    }}
                                    placeholder={t('pm2x.employee.number_placeholder')}
                                    className={inputFormStyle}
                                />
                                <p className="mt-1 text-xs text-neutral-500">{t('pm2x.employee.number_hint')}</p>
                            </div>
                            <div>
                                <label className="block text-sm font-medium">{t('pm2x.employee.hire_date')}</label>
                                <input type="date" name="hireDate" value={formData.hireDate || ''} onChange={handleChange} className={inputFormStyle} />
                            </div>
                            <div>
                                <label className="block text-sm font-medium">{t('pm2x.employee.salary')}</label>
                                <input
                                    type="text"
                                    inputMode="decimal"
                                    name="salary"
                                    value={salaryInput}
                                    onChange={(e) => setSalaryInput(e.target.value.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1'))}
                                    placeholder="0.00"
                                    autoComplete="off"
                                    className={`${inputFormStyle} ${fieldErrors.salary ? 'border-red-500 focus:ring-red-500' : ''}`}
                                />
                                {fieldErrors.salary && <p className="mt-1 text-xs text-red-500">{fieldErrors.salary}</p>}
                            </div>
                        </div>
                    </div>

                    {/* Acceso y Permisos Tab */}
                    <div className={activeTab === 'Acceso y Permisos' ? 'space-y-4' : 'hidden'}>
                        {linkedUser && (
                            <div className="p-3 rounded-md bg-neutral-50 dark:bg-neutral-700/50 border border-neutral-200 dark:border-neutral-600 flex items-center justify-between flex-wrap gap-2">
                                <div className="text-sm">
                                    <span className="font-medium">{t('pm2x.employee.account_status')}</span>{' '}
                                    {linkedUser.status === UserStatus.ACTIVE && <span className="text-green-600 dark:text-green-400">{t('pm2x.employee.status.active')}</span>}
                                    {linkedUser.status === UserStatus.INVITED && <span className="text-amber-600 dark:text-amber-400">{t('pm2x.employee.status_pending_activation')}</span>}
                                    {linkedUser.status === UserStatus.DISABLED && <span className="text-red-600 dark:text-red-400">{t('pm2x.employee.status.disabled')}</span>}
                                    {linkedUser.lastLoginAt && <span className="text-xs text-neutral-500 ml-2">{t('pm2x.employee.last_login', { date: new Date(linkedUser.lastLoginAt).toLocaleString() })}</span>}
                                </div>
                                {linkedUser.status === UserStatus.INVITED && (
                                    <button type="button" className={BUTTON_SECONDARY_SM_CLASSES} disabled={resending} onClick={handleResendInvitation}>
                                        {resending ? t('pm2x.employee.resending') : t('pm2x.employee.resend_title')}
                                    </button>
                                )}
                            </div>
                        )}

                        {linkedUser && (
                            <label className={`flex items-start gap-2 p-3 rounded-md border cursor-pointer ${accessDisabled ? 'border-red-300 bg-red-50 dark:border-red-800 dark:bg-red-900/20' : 'border-neutral-200 dark:border-neutral-600 hover:bg-neutral-50 dark:hover:bg-neutral-700/50'}`}>
                                <input type="checkbox" checked={accessDisabled} onChange={e => setAccessDisabled(e.target.checked)} className="mt-0.5" />
                                <div>
                                    <div className="text-sm font-medium">Suspender su acceso a este negocio</div>
                                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                                        No podrá entrar al sistema de este negocio ni se le asignará trabajo aquí. Sus datos e historial se conservan y se puede reactivar cuando quiera.
                                    </p>
                                </div>
                            </label>
                        )}

                        {!linkedUser && (
                            <label className="flex items-start gap-2 p-3 rounded-md border border-neutral-200 dark:border-neutral-600 cursor-pointer hover:bg-neutral-50 dark:hover:bg-neutral-700/50">
                                <input
                                    type="checkbox"
                                    checked={!!formData.enableLogin}
                                    onChange={(e) => handleEnableLoginToggle(e.target.checked)}
                                    className="mt-0.5"
                                />
                                <div>
                                    <div className="text-sm font-medium flex items-center"><LockClosedIcon className="w-4 h-4 mr-1" /> {t('pm2x.employee.enable_access')}</div>
                                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                                        {t('pm2x.employee.enable_access_desc', { email: formData.email || t('pm2x.employee.the_employee') })}
                                    </p>
                                </div>
                            </label>
                        )}

                        {(formData.enableLogin || linkedUser) && (
                            <div className="space-y-3">
                                {/* Selector de ROL centralizado. Los permisos vienen 100% del rol. */}
                                <SelectWithCreate
                                    id="permissionRoleId"
                                    label={t('pm2x.employee.role_label')}
                                    value={permissionRoleId}
                                    onChange={setPermissionRoleId}
                                    options={roles.map(r => ({ value: r.id, label: r.name }))}
                                    onCreateClick={() => setShowRoleModal(true)}
                                    placeholder={t('pm2x.employee.no_role')}
                                    emptyHint={t('pm2x.employee.no_roles_hint')}
                                    createTitle={t('pm2x.employee.create_role')}
                                />

                                <div className="flex items-center justify-between pt-2">
                                    <h4 className="text-sm font-semibold text-neutral-700 dark:text-neutral-200">{t('pm2x.employee.role_perms_readonly')}</h4>
                                    <span className="text-xs text-neutral-500">
                                        {t('pm2x.employee.perms_count', { n: Object.values(roles.find(r => r.id === permissionRoleId)?.permissions || {}).filter(Boolean).length })}
                                    </span>
                                </div>

                                {!permissionRoleId ? (
                                    <div className="text-sm text-neutral-500 bg-neutral-50 dark:bg-neutral-700/40 border border-dashed border-neutral-300 dark:border-neutral-600 rounded-md p-3">
                                        {t('pm2x.employee.select_role_hint')}
                                    </div>
                                ) : catalog.map(category => {
                                    const perms = roles.find(r => r.id === permissionRoleId)?.permissions || {};
                                    return (
                                        <fieldset key={category.key} className="border border-neutral-200 dark:border-neutral-600 rounded-md p-3">
                                            <legend className="px-2 text-xs font-semibold uppercase tracking-wide text-neutral-600 dark:text-neutral-300">
                                                {permCategoryLabel(t, category.key, category.label)}
                                            </legend>
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-1.5 mt-1">
                                                {category.permissions.map(p => (
                                                    <label key={p.key} className={`flex items-center text-sm gap-2 ${perms[p.key] ? 'text-neutral-700 dark:text-neutral-200' : 'text-neutral-400 dark:text-neutral-500'}`}>
                                                        <input type="checkbox" checked={perms[p.key] === true} disabled readOnly className="rounded" />
                                                        <span>{permLabel(t, p.key, p.label)}</span>
                                                    </label>
                                                ))}
                                            </div>
                                        </fieldset>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    {/* Información Adicional Tab */}
                    <div className={activeTab === 'Información Adicional' ? 'space-y-4' : 'hidden'}>
                        <div>
                            <h4 className="text-sm font-semibold text-neutral-700 dark:text-neutral-200">{t('pm2x.employee.emergency_contact')}</h4>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-2">
                                <div>
                                    <label className="block text-sm font-medium">{t('pm2x.employee.contact_name')}</label>
                                    <input type="text" name="emergencyContactName" value={formData.emergencyContactName || ''} onChange={handleChange} className={inputFormStyle} />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium">{t('pm2x.employee.relationship')}</label>
                                    <input type="text" name="emergencyContactRelationship" value={formData.emergencyContactRelationship || ''} onChange={handleChange} className={inputFormStyle} />
                                </div>
                            </div>
                            <div className="mt-2">
                                <label className="block text-sm font-medium">{t('pm2x.employee.emergency_phone')}</label>
                                <PhoneInput name="emergencyContactPhone" value={formData.emergencyContactPhone || ''} onChange={(val) => handleChange({ target: { name: 'emergencyContactPhone', value: val, type: 'tel' } } as any)} className="w-full" />
                            </div>
                        </div>
                        <div className="pt-4 border-t dark:border-neutral-700">
                            <h4 className="text-sm font-semibold text-neutral-700 dark:text-neutral-200">{t('pm2x.employee.bank_info')}</h4>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-2">
                                <div>
                                    <label className="block text-sm font-medium">{t('pm2x.employee.bank')}</label>
                                    <input type="text" name="bankName" value={formData.bankName || ''} onChange={handleChange} className={inputFormStyle} />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium">{t('pm2x.employee.account_number')}</label>
                                    <SensitiveInput name="bankAccountNumber" value={formData.bankAccountNumber || ''} onChange={handleChange} className={inputFormStyle} />
                                </div>
                            </div>
                        </div>
                        <div className="pt-4 border-t dark:border-neutral-700">
                            <h4 className="text-sm font-semibold text-neutral-700 dark:text-neutral-200">{t('pm2x.employee.social_info')}</h4>
                            <div className="mt-2">
                                <label className="block text-sm font-medium">{t('pm2x.employee.ssn')}</label>
                                <SensitiveInput name="socialSecurityNumber" value={formData.socialSecurityNumber || ''} onChange={handleChange} className={inputFormStyle} />
                            </div>
                        </div>
                    </div>
                </div>

                <div className="flex justify-end space-x-2 pt-4 border-t border-neutral-200 dark:border-neutral-700 mt-4">
                    <button type="button" onClick={onClose} className={BUTTON_SECONDARY_SM_CLASSES}>{t('common.cancel') || 'Cancelar'}</button>
                    <button type="submit" className={BUTTON_PRIMARY_SM_CLASSES} disabled={isSubmitting}>
                        {isSubmitting ? t('common.saving') : (t('common.save') || 'Guardar')}
                    </button>
                </div>
            </form>
        </Modal>

        <ManageLookupModal
            isOpen={showPositionModal}
            title={t('pm2x.employee.manage_positions')}
            placeholder={t('pm2x.employee.position_placeholder')}
            items={positions}
            onClose={() => setShowPositionModal(false)}
            onCreate={async (name) => {
                const created = await employeePositionsService.create(name);
                setPositions(prev => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
                setFormData(prev => ({ ...prev, role: created.name }));
            }}
            onRename={async (id, name) => {
                const before = positions.find(p => p.id === id)?.name;
                const updated = await employeePositionsService.update(id, name);
                setPositions(prev => prev.map(p => p.id === id ? updated : p).sort((a, b) => a.name.localeCompare(b.name)));
                // Si el empleado tenía ese puesto (por nombre), reflejar el nuevo nombre en el form.
                setFormData(prev => prev.role === before ? { ...prev, role: updated.name } : prev);
            }}
            onDelete={async (id) => {
                const removed = positions.find(p => p.id === id)?.name;
                await employeePositionsService.delete(id);
                setPositions(prev => prev.filter(p => p.id !== id));
                setFormData(prev => prev.role === removed ? { ...prev, role: '' } : prev);
            }}
        />
        <ManageLookupModal
            isOpen={showDeptModal}
            title={t('pm2x.employee.manage_departments')}
            placeholder={t('pm2x.employee.department_placeholder')}
            items={empDepartments}
            onClose={() => setShowDeptModal(false)}
            onCreate={async (name) => {
                const created = await employeeDepartmentsService.create(name);
                setEmpDepartments(prev => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
                setFormData(prev => ({ ...prev, department: created.name }));
            }}
            onRename={async (id, name) => {
                const before = empDepartments.find(d => d.id === id)?.name;
                const updated = await employeeDepartmentsService.update(id, name);
                setEmpDepartments(prev => prev.map(d => d.id === id ? updated : d).sort((a, b) => a.name.localeCompare(b.name)));
                setFormData(prev => prev.department === before ? { ...prev, department: updated.name } : prev);
            }}
            onDelete={async (id) => {
                const removed = empDepartments.find(d => d.id === id)?.name;
                await employeeDepartmentsService.delete(id);
                setEmpDepartments(prev => prev.filter(d => d.id !== id));
                setFormData(prev => prev.department === removed ? { ...prev, department: '' } : prev);
            }}
        />
        <ConfirmationModal
            isOpen={askResend}
            title={t('pm2x.employee.email_updated_title')}
            message={t('pm2x.employee.email_updated_msg', { email: formData.email })}
            confirmButtonText={t('pm2x.employee.yes_resend')}
            cancelButtonText={t('pm2x.common.no_thanks')}
            onConfirm={async () => { await handleResendInvitation(); }}
            onClose={() => { setAskResend(false); onClose(); }}
        />
        <ConfirmationModal
            isOpen={!!lookupToDelete}
            title={t('pmx.common.confirm_delete_title')}
            message={`${t('common.delete')} «${lookupToDelete?.name || ''}»? ${t('pmx.common.cannot_undo')}`}
            confirmButtonText={t('adminx.confirm.delete_yes')}
            onConfirm={confirmDeleteLookup}
            onClose={() => setLookupToDelete(null)}
        />
        {showRoleModal && (
            <RoleFormModal
                isOpen={showRoleModal}
                roleToEdit={null}
                onClose={(saved) => {
                    setShowRoleModal(false);
                    if (saved) {
                        setRoles(prev => prev.some(r => r.id === saved.id) ? prev.map(r => r.id === saved.id ? saved : r) : [...prev, saved]);
                        setPermissionRoleId(saved.id);
                    }
                }}
            />
        )}
        </>
    );
};
