
import React, { useState, useEffect } from 'react';
import { Client, ClientFormData, Project } from '../../types';
import { useData } from '../../contexts/DataContext';
import { Modal } from '../../components/Modal';
import { inputFormStyle, BUTTON_SECONDARY_SM_CLASSES, BUTTON_PRIMARY_SM_CLASSES, CLIENT_PRICE_LEVEL_OPTIONS } from '../../constants';
import { TrashIconMini, PlusIcon, ExclamationTriangleIcon } from '../../components/icons';
import { RichTextEditor } from '../../components/ui/RichTextEditor';
import { PhoneInput } from '../../components/ui/PhoneInput';
import { PasswordInput } from '../../components/ui/PasswordInput';
import { POSProjectFormModal } from '../pos/POSProjectFormModal';
import { useAuth } from '../../contexts/AuthContext';
import { useTranslation, useGlobalSettings } from '../../contexts/GlobalSettingsContext';
import { API_URL } from '../../services/api';
import { toast } from 'react-hot-toast';
import { clientsService } from '../../services/clients';

interface ClientFormModalProps {
    isOpen: boolean;
    onClose: (updatedClient?: Client) => void;
    client: Client | null;
    /** Atajo: abrir el reporte/cuenta 360º del cliente (facturas, pagos, C×C, productos). */
    onViewAccount?: (client: Client) => void;
}

/** Quita etiquetas HTML de un texto (para migrar direcciones viejas de texto enriquecido). */
const stripHtml = (html: string): string => {
    if (!html) return '';
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    return (tmp.textContent || tmp.innerText || '').replace(/\s+\n/g, '\n').trim();
};

// Mock data for dropdowns based on screenshots
const paymentTermsOptions = ['Neto', 'N-15 DIAS', 'N-30 DIAS', 'N-60 DIAS', 'Contado'];
const clientCategoryOptions = ['Cliente General', 'Contratista', 'Cliente VIP', 'Gubernamental'];
const salespersonOptions = ['ADM ADM', 'Vendedor 1', 'Vendedor 2'];

export const ClientFormModal: React.FC<ClientFormModalProps> = ({isOpen, onClose, client, onViewAccount}) => {
    const { t } = useTranslation();
    const { currentUser } = useAuth();
    const canSeeSsn = currentUser?.role === 'MANAGER'; // dato sensible: solo el gerente lo ve/edita
    const { settings } = useGlobalSettings();
    const { setClients, clients: allClients, projects } = useData();
    
    const [activeTab, setActiveTab] = useState('General');
    const tabs = [
        { id: 'General', label: t('client.tab.general') },
        { id: 'Impuestos', label: t('client.tab.taxes') },
        { id: 'Facturación', label: t('client.tab.billing') },
        { id: 'Cobros', label: t('client.tab.payments') },
        { id: 'Envío', label: t('client.tab.shipping') },
        { id: 'Loyalty', label: t('client.tab.loyalty') },
        { id: 'Foto', label: t('client.tab.photo') }
    ];
    const [isQuickProjectModalOpen, setIsQuickProjectModalOpen] = useState(false);
    // Cliente recién guardado dentro de este mismo modal (para poder crearle un proyecto sin cerrar,
    // p. ej. en la caja donde el modal siempre abre con client=null). Evita duplicar al volver a guardar.
    const [savedClient, setSavedClient] = useState<Client | null>(null);
    const effectiveClient = client || savedClient;

    const initialFormState: ClientFormData = { 
        name: '',
        lastName: '',
        email: '',
        email2: '',
        phone: '',
        isActive: true,
        address: '', city: '', country: '', zip: '',
        phone2: '', whatsapp: '', fax: '',
        contactPersonName: '',
        socialSecurity: '', dateOfBirth: '',
        clientNotes: '',
        taxId: '', stateTaxRate: 0, municipalTaxRate: 0, municipalTaxExemptionUntil: '',
        taxExemptState: false, taxExemptMunicipal: false,
        billingAddress: '',
        billingStreet: '', billingCity: '', billingState: '', billingZip: '', billingCountry: '',
        creditLimit: 0, paymentTerms: paymentTermsOptions[0], showBalance: false,
        category: clientCategoryOptions[0],
        salesperson: salespersonOptions[0],
        priceLevel: CLIENT_PRICE_LEVEL_OPTIONS[0],
        businessType: '', zone: '',
        clientType: 'Particular', isContractor: false, companyName: '', displayName: '',
        preferredCommunication: 'Email', industry: '', acquisitionSource: '',
        balance: 0,
        specialInvoiceMessageEnabled: false,
        chargeType: 'discountOnPrice',
        chargeValueType: 'percentage',
        chargeValue: 0,
        chargeCode: '',
        images: [],
        socialLinks: [],
        loyaltyPoints: 0,
        loyaltyLevel: '',
        shippingAddress: '',
        shippingStreet: '', shippingCity: '', shippingState: '', shippingZip: '', shippingCountry: '',
        shippingContactName: '',
        shippingContactPhone: '',
        preferredCarrier: '',
        projectIds: [],
        isLoss: false,
    };
    const [formData, setFormData] = useState<ClientFormData>(initialFormState);
    const [newImageUrl, setNewImageUrl] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    // WhatsApp: por defecto es el Teléfono 1; solo si se marca "usa otro número" se guarda uno aparte.
    const [waOther, setWaOther] = useState(false);
    // Al CREAR: enviar o no la invitación al portal de clientes (lo decide quien registra).
    const [sendPortalInvite, setSendPortalInvite] = useState(false);
    useEffect(() => { if (isOpen) setSendPortalInvite(false); }, [isOpen]);

    useEffect(() => {
        if (isOpen) {
            if (client) {
                setFormData({
                    ...initialFormState,
                    ...client,
                    // Los <input type="date"> exigen "yyyy-MM-dd"; el BE puede devolver ISO completo.
                    dateOfBirth: (client.dateOfBirth || '').slice(0, 10),
                    municipalTaxExemptionUntil: (client.municipalTaxExemptionUntil || '').slice(0, 10),
                    projectIds: client.projectIds || [],
                    chargeType: client.chargeType || 'discountOnPrice',
                    chargeValueType: client.chargeValueType || 'percentage',
                    chargeValue: client.chargeValue || 0,
                    images: client.images || [],
                    socialLinks: Array.isArray(client.socialLinks) ? client.socialLinks : [],
                    isLoss: client.isLoss || false,
                    // Migración suave: si no hay dirección estructurada pero sí la vieja (texto libre),
                    // se coloca ese texto en la línea de calle para no perder el dato existente.
                    billingStreet: client.billingStreet || (client.billingAddress ? stripHtml(client.billingAddress) : ''),
                    shippingStreet: client.shippingStreet || (client.shippingAddress ? stripHtml(client.shippingAddress) : ''),
                });
            } else {
                setFormData(initialFormState);
            }
            setActiveTab('General');
            setWaOther(!!(client as any)?.whatsapp);
            setNewImageUrl('');
            setSavedClient(null);
        }
    }, [client, isOpen]);
    
    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
        const { name, value, type } = e.target;
        if (name === 'projectIds') {
            const selectedOptions = (e.target as HTMLSelectElement).options;
            const selectedProjectIds: string[] = [];
            for (let i = 0; i < selectedOptions.length; i++) {
                if (selectedOptions[i].selected) {
                    selectedProjectIds.push(selectedOptions[i].value);
                }
            }
            setFormData(prev => ({ ...prev, projectIds: selectedProjectIds }));
        } else if (type === 'checkbox') {
             setFormData(prev => ({...prev, [name]: (e.target as HTMLInputElement).checked}));
        } else if (type === 'number') {
            if (value === '') {
                setFormData(prev => ({ ...prev, [name]: undefined }));
            } else {
                setFormData(prev => ({ ...prev, [name]: parseFloat(value) }));
            }
        } else {
            setFormData(prev => ({...prev, [name]: value}));
        }
    };

    const handleAddImage = () => {
        if (newImageUrl.trim() && !formData.images?.includes(newImageUrl.trim())) {
            setFormData(prev => ({ ...prev, images: [...(prev.images || []), newImageUrl.trim()] }));
            setNewImageUrl('');
        }
    };
    const handleRemoveImage = (urlToRemove: string) => {
        setFormData(prev => ({ ...prev, images: prev.images?.filter(url => url !== urlToRemove) }));
    };

    // Redes sociales / enlaces de interés (label + url).
    const addSocialLink = () => setFormData(prev => ({ ...prev, socialLinks: [...(prev.socialLinks || []), { label: '', url: '' }] }));
    const updateSocialLink = (i: number, patch: Partial<{ label: string; url: string }>) =>
        setFormData(prev => ({ ...prev, socialLinks: (prev.socialLinks || []).map((l, idx) => idx === i ? { ...l, ...patch } : l) }));
    const removeSocialLink = (i: number) =>
        setFormData(prev => ({ ...prev, socialLinks: (prev.socialLinks || []).filter((_, idx) => idx !== i) }));

    /**
     * Crea/actualiza el cliente. Devuelve el cliente guardado (o null si falló).
     * closeAfter=false permite guardar sin cerrar (p. ej. antes de crearle un proyecto).
     * Usa effectiveClient (client prop o el ya guardado en este modal) para no duplicar.
     */
    const persistClient = async (closeAfter: boolean): Promise<Client | null> => {
        if (!formData.name.trim()) { toast.error(t('pmx.client.err_name_required')); return null; }
        if (!formData.lastName.trim()) { toast.error(t('pmx.client.err_lastname_required')); return null; }
        if (formData.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) { toast.error(t('pmx.client.err_email_invalid')); return null; }
        // Teléfono: si se escribe, debe tener 10 dígitos (nacional). Evita guardados incompletos como "+1 12".
        {
            const d = (formData.phone || '').replace(/\D/g, '');
            if (d.length > 0) {
                const national = (d.length === 11 && d.startsWith('1')) ? d.slice(1) : d;
                if (national.length !== 10) { toast.error('El teléfono debe tener 10 dígitos.'); return null; }
            }
        }
        const target = effectiveClient;
        const isDuplicateEmail = formData.email && allClients.some(
            c => c.email && c.email.toLowerCase() === formData.email.toLowerCase() && (!target || c.id !== target.id)
        );
        if (isDuplicateEmail) { toast.error(t('pmx.client.err_email_duplicate')); return null; }

        setIsSubmitting(true);
        const dataToSave = {
            ...formData,
            stateTaxRate: formData.stateTaxRate || 0,
            municipalTaxRate: formData.municipalTaxRate || 0,
            creditLimit: formData.creditLimit || 0,
            chargeValue: formData.chargeValue || 0,
            balance: formData.balance || 0,
            loyaltyPoints: formData.loyaltyPoints || 0,
            // Sin la casilla marcada, el WhatsApp es el Teléfono 1 (no se guarda otro número).
            whatsapp: waOther ? ((formData as any).whatsapp || '') : '',
        };
        try {
            const res = await fetch(target ? `${API_URL}/clients/${target.id}` : `${API_URL}/clients`, {
                method: target ? 'PUT' : 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('pazzi_token')}` },
                body: JSON.stringify(dataToSave),
            });
            if (!res.ok) {
                const e = await res.json().catch(() => ({}));
                const base = e.error || (target ? 'Error al actualizar cliente' : 'Error al crear cliente');
                const extra = e.detail ? ` (${typeof e.detail === 'string' ? e.detail : JSON.stringify(e.detail)})` : (e.code ? ` (${e.code})` : '');
                throw new Error(base + extra);
            }
            const saved = await res.json();
            setClients(prev => target ? prev.map(c => c.id === saved.id ? { ...c, ...saved } : c) : [...prev, saved]);
            setSavedClient(saved);
            toast.success(target ? t('pmx.client.updated_ok') : t('pmx.client.created_ok'));
            // Invitación al portal (solo al crear y si se marcó la casilla). No bloquea el guardado.
            if (!target && sendPortalInvite && saved?.id && saved?.email) {
                clientsService.invitePortal(saved.id).then(r => {
                    if (r.alreadyActive) toast.success(r.emailSent ? `Ya tenía cuenta del portal: se le avisó a ${r.to}.` : 'Ya tiene cuenta del portal (no se pudo enviar el aviso).');
                    else if (r.emailSent) toast.success(`Invitación al portal enviada a ${r.to}`);
                    else toast.error('Se creó su acceso al portal, pero no se pudo enviar el correo. Puedes reenviarlo con el botón del avión de papel en la lista de clientes.');
                }).catch((e: any) => toast.error(e?.message || 'No se pudo enviar la invitación al portal.'));
            }
            if (closeAfter) onClose(saved);
            return saved;
        } catch (err: any) {
            console.error('Error al guardar cliente:', err);
            toast.error(err?.message || t('pmx.client.save_error') || 'No se pudo guardar el cliente.');
            return null;
        } finally {
            setIsSubmitting(false);
        }
    };

    /** "+ Nuevo Proyecto": si el cliente aún no existe, lo guarda primero y luego abre el modal. */
    const handleQuickProject = async () => {
        if (effectiveClient) { setIsQuickProjectModalOpen(true); return; }
        const saved = await persistClient(false);
        if (saved) setIsQuickProjectModalOpen(true);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        await persistClient(true);
    };
    
    const renderGeneralTab = () => (
        <div className="space-y-3">
            {/* Tipo de registro: Cliente final vs Contratista (define cómo se dividen las facturas
                de sus proyectos; la regla de división se define aparte). */}
            <div>
                <label className="block text-sm font-medium mb-1">{t('client.registry_type')}</label>
                <div className="grid grid-cols-2 gap-2">
                    <button
                        type="button"
                        onClick={() => setFormData(p => ({ ...p, isContractor: false }))}
                        className={`py-2 px-3 rounded-md text-sm font-medium border transition-colors ${!formData.isContractor ? 'border-primary bg-primary/10 text-primary ring-1 ring-primary' : 'border-neutral-300 dark:border-neutral-600 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-700'}`}
                    >
                        {t('client.registry.client')}
                    </button>
                    <button
                        type="button"
                        onClick={() => setFormData(p => ({ ...p, isContractor: true }))}
                        className={`py-2 px-3 rounded-md text-sm font-medium border transition-colors ${formData.isContractor ? 'border-primary bg-primary/10 text-primary ring-1 ring-primary' : 'border-neutral-300 dark:border-neutral-600 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-700'}`}
                    >
                        {t('client.registry.contractor')}
                    </button>
                </div>
            </div>
            <div><label className="block text-sm font-medium">{t('common.name')}</label><input type="text" name="name" value={formData.name} onChange={handleChange} className={inputFormStyle} required/></div>
            <div><label className="block text-sm font-medium">{t('client.field.lastname')}</label><input type="text" name="lastName" value={formData.lastName} onChange={handleChange} className={inputFormStyle} required /></div>
            <div>
                <label className="block text-sm font-medium">Nombre para documentos <span className="text-neutral-400 text-xs font-normal">(opcional)</span></label>
                {/* Atajos para llenar rápido; el campo sigue editable manualmente. */}
                <div className="flex flex-wrap gap-2 mb-1.5 mt-1">
                    {(() => { const full = `${formData.name || ''} ${formData.lastName || ''}`.trim(); const on = formData.displayName === full; return full ? (
                        <button type="button" onClick={() => setFormData(prev => ({ ...prev, displayName: full }))} translate="no" className={`notranslate inline-flex items-center gap-1 text-xs px-3 py-1.5 rounded-full border-2 transition-all ${on ? 'bg-primary text-white border-primary font-bold ring-2 ring-primary/40 shadow-md scale-[1.03]' : 'border-neutral-300 dark:border-neutral-600 text-neutral-600 dark:text-neutral-300 hover:border-primary hover:text-primary'}`}>{on && <span>✓</span>}<span>Usar nombre: {full}</span></button>
                    ) : null; })()}
                    {formData.companyName?.trim() ? (() => { const on = formData.displayName === formData.companyName?.trim(); return (
                        <button type="button" onClick={() => setFormData(prev => ({ ...prev, displayName: (prev.companyName || '').trim() }))} translate="no" className={`notranslate inline-flex items-center gap-1 text-xs px-3 py-1.5 rounded-full border-2 transition-all ${on ? 'bg-primary text-white border-primary font-bold ring-2 ring-primary/40 shadow-md scale-[1.03]' : 'border-neutral-300 dark:border-neutral-600 text-neutral-600 dark:text-neutral-300 hover:border-primary hover:text-primary'}`}>{on && <span>✓</span>}<span>Usar empresa: {formData.companyName.trim()}</span></button>
                    ); })() : null}
                    {formData.displayName ? (
                        <button type="button" onClick={() => setFormData(prev => ({ ...prev, displayName: '' }))} className="text-xs px-2.5 py-1 rounded-full border border-neutral-300 dark:border-neutral-600 text-neutral-500 hover:border-red-400 hover:text-red-500">Limpiar</button>
                    ) : null}
                </div>
                <input type="text" name="displayName" value={formData.displayName || ''} onChange={handleChange} className={inputFormStyle} placeholder={`Ej. ${formData.companyName || 'Bohiques'} — así saldrá en la factura/recibo`} />
                <p className="text-xs text-neutral-500 mt-1">Elige un atajo o escríbelo manual. Si lo llenas, se usa en la factura y el recibo en vez de “{(formData.name || 'Nombre')} {formData.lastName || ''}”. Útil para empresas o alias.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                    <label className="block text-sm font-medium">{t('client.field.type')}</label>
                    <select name="clientType" value={formData.clientType} onChange={handleChange} className={inputFormStyle}>
                        <option value="Particular">{t('client.type.individual')}</option>
                        <option value="Empresa">{t('client.type.company')}</option>
                    </select>
                </div>
                <div>
                    <label className="block text-sm font-medium">{t('client.field.company')}</label>
                    <input type="text" name="companyName" value={formData.companyName || ''} onChange={handleChange} className={inputFormStyle} placeholder={t('client.field.company_ph')} />
                </div>
            </div>
            <div>
                <div className="flex justify-between items-center mb-1">
                    <label className="block text-sm font-medium">{t('client.field.projects')}</label>
                    <button
                        type="button"
                        onClick={handleQuickProject}
                        disabled={isSubmitting}
                        className={`${BUTTON_SECONDARY_SM_CLASSES} !text-xs flex items-center disabled:opacity-50`}
                        title={effectiveClient ? t('pmx.client.quick_project_hint') : 'Se guardará el cliente y luego podrás crearle el proyecto.'}
                    >
                        <PlusIcon className="w-3 h-3 mr-1"/> {t('pos.new_project')}
                    </button>
                </div>
                {/* Solo lectura: un proyecto pertenece a un cliente vía project.clientId (se define al
                    crear/editar el proyecto). Aquí se listan SOLO los proyectos de ESTE cliente. */}
                <div className={`${inputFormStyle} h-24 overflow-y-auto py-2`}>
                    {(() => {
                        const clientProjects = client ? projects.filter(p => p.clientId === client.id) : [];
                        if (clientProjects.length === 0) {
                            return <p className="text-sm text-neutral-400">{client ? 'Este cliente aún no tiene proyectos.' : 'Guarda el cliente para poder crearle proyectos.'}</p>;
                        }
                        return (
                            <ul className="space-y-1">
                                {clientProjects.map(p => (
                                    <li key={p.id} className="text-sm text-neutral-700 dark:text-neutral-200 flex items-center gap-2">
                                        <span className="w-1.5 h-1.5 rounded-full bg-primary flex-shrink-0" />
                                        <span className="truncate">{p.name}</span>
                                        <span className="text-xs text-neutral-400 flex-shrink-0">· {p.status}</span>
                                    </li>
                                ))}
                            </ul>
                        );
                    })()}
                </div>
                <p className="text-xs text-neutral-500 mt-1">Los proyectos se asignan a un cliente al crearlos o editarlos. Usa “+ {t('pos.new_project')}” para crear uno para este cliente.</p>
            </div>
            <div><label className="block text-sm font-medium">{t('common.address')}</label><input type="text" name="address" value={formData.address} onChange={handleChange} className={inputFormStyle} /></div>
            <div className="grid grid-cols-3 gap-2">
                <div><label className="block text-sm font-medium">{t('client.field.city')}</label><input type="text" name="city" value={formData.city} onChange={handleChange} className={inputFormStyle} /></div>
                <div><label className="block text-sm font-medium">{t('client.field.country')}</label><input type="text" name="country" value={formData.country} onChange={handleChange} className={inputFormStyle} /></div>
                <div><label className="block text-sm font-medium">{t('client.field.zip')}</label><input type="text" name="zip" value={formData.zip} onChange={handleChange} className={inputFormStyle} /></div>
            </div>
            <div className="grid grid-cols-2 gap-2">
                 <div><label className="block text-sm font-medium">{t('common.phone')}</label><PhoneInput name="phone" value={formData.phone || ''} onChange={(val) => handleChange({ target: { name: 'phone', value: val, type: 'tel' } } as any)} className="w-full" /></div>
                 <div><label className="block text-sm font-medium">{t('common.phone')} 2</label><PhoneInput name="phone2" value={formData.phone2 || ''} onChange={(val) => handleChange({ target: { name: 'phone2', value: val, type: 'tel' } } as any)} className="w-full" /></div>
            </div>
            <div>
                <label className="flex items-center gap-2 text-sm font-medium cursor-pointer select-none">
                    <input type="checkbox" checked={waOther} onChange={e => setWaOther(e.target.checked)} className="form-checkbox rounded h-4 w-4" />
                    {t('client.field.whatsapp_other')}
                </label>
                {!waOther && <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">{t('client.field.whatsapp_hint')}</p>}
                {waOther && (
                    <div className="mt-2">
                        <label className="block text-sm font-medium">{t('client.field.whatsapp')}</label>
                        <PhoneInput name="whatsapp" value={(formData as any).whatsapp || ''} onChange={(val) => handleChange({ target: { name: 'whatsapp', value: val, type: 'tel' } } as any)} className="w-full" />
                    </div>
                )}
            </div>
            <div><label className="block text-sm font-medium">{t('client.field.fax')}</label><input type="tel" name="fax" value={formData.fax} onChange={handleChange} className={inputFormStyle} /></div>
            <div><label className="block text-sm font-medium">{t('common.email')}</label><input type="email" name="email" value={formData.email} onChange={handleChange} className={inputFormStyle} />
                {!effectiveClient && (
                    <label className={`flex items-start gap-2 mt-1.5 text-sm ${formData.email ? 'cursor-pointer' : 'opacity-50 cursor-not-allowed'}`}>
                        <input type="checkbox" checked={sendPortalInvite && !!formData.email} disabled={!formData.email} onChange={e => setSendPortalInvite(e.target.checked)} className="h-4 w-4 mt-0.5 rounded" />
                        <span className="font-medium">Crear su cuenta del portal de clientes (enviar invitación por correo)
                            <span className="block text-xs text-neutral-500 dark:text-neutral-400">{formData.email ? 'Se le crea su acceso como cliente y recibirá un enlace para poner su contraseña y ver sus proyectos, facturas y pagos. Si ya tiene cuenta (cliente de otro negocio), solo se le avisa.' : 'Escribe un correo para poder invitarlo.'}</span>
                        </span>
                    </label>
                )}
            </div>
            <div><label className="block text-sm font-medium">{t('common.email')} 2</label><input type="email" name="email2" value={formData.email2 || ''} onChange={handleChange} className={inputFormStyle} /></div>
            <div><label className="block text-sm font-medium">{t('client.field.contact_person')}</label><input type="text" name="contactPersonName" value={formData.contactPersonName} onChange={handleChange} className={inputFormStyle}/></div>
             <div className="grid grid-cols-2 gap-2">
                {canSeeSsn && (
                    <div>
                        <label className="block text-sm font-medium">{t('client.field.ssn')}</label>
                        {/* Dato sensible: enmascarado (ojito para revelar) y solo visible para el gerente. */}
                        <PasswordInput name="socialSecurity" value={formData.socialSecurity} onChange={handleChange} className={inputFormStyle} autoComplete="off" inputMode="numeric" />
                    </div>
                )}
                <div><label className="block text-sm font-medium">{t('client.field.dob')}</label><input type="date" name="dateOfBirth" value={formData.dateOfBirth} onChange={handleChange} className={inputFormStyle} /></div>
            </div>
            <div>
                <label className="block text-sm font-medium">{t('common.notes')}</label>
                <RichTextEditor value={formData.clientNotes || ''} onChange={(value) => setFormData(prev => ({...prev, clientNotes: value}))} placeholder={t('pmx.client.notes_ph')} />
            </div>
            {/* Redes sociales y enlaces de interés */}
            <div>
                <div className="flex items-center justify-between mb-1">
                    <label className="block text-sm font-medium">Redes sociales y enlaces</label>
                    <button type="button" onClick={addSocialLink} className={`${BUTTON_SECONDARY_SM_CLASSES} !text-xs flex items-center`}>
                        <PlusIcon className="w-3 h-3 mr-1"/> Añadir enlace
                    </button>
                </div>
                {(!formData.socialLinks || formData.socialLinks.length === 0) ? (
                    <p className="text-xs text-neutral-400 dark:text-neutral-500">Sin enlaces. Agrega Instagram, Facebook, sitio web, etc.</p>
                ) : (
                    <div className="space-y-2">
                        {formData.socialLinks.map((link, i) => (
                            <div key={i} className="flex gap-2 items-center">
                                <input type="text" value={link.label} onChange={e => updateSocialLink(i, { label: e.target.value })} placeholder="Etiqueta (ej. Instagram)" className={`${inputFormStyle} !py-1.5 w-40 flex-shrink-0`} />
                                <input type="url" value={link.url} onChange={e => updateSocialLink(i, { url: e.target.value })} placeholder="https://…" className={`${inputFormStyle} !py-1.5 flex-1`} />
                                <button type="button" onClick={() => removeSocialLink(i)} className="text-red-500 hover:text-red-700 p-1 flex-shrink-0" title="Quitar"><TrashIconMini/></button>
                            </div>
                        ))}
                    </div>
                )}
            </div>
            <div className="pt-2"><label className="flex items-center text-sm"><input type="checkbox" name="isActive" checked={formData.isActive} onChange={handleChange} className="form-checkbox rounded mr-1.5"/> {t('product.field.active')}</label></div>
        </div>
    );

    const renderImpuestosTab = () => (
         <div className="space-y-4 max-w-full">
            <fieldset className="border p-3 rounded dark:border-neutral-600">
                <legend className="text-sm font-medium px-1">{t('client.taxes.responsibility')}</legend>
                <div className="grid grid-cols-2 gap-4 pt-2">
                     <div><label className="block text-sm font-medium">{t('client.taxes.state')}</label><input type="number" name="stateTaxRate" value={formData.stateTaxRate ?? ''} onChange={handleChange} className={inputFormStyle} step="0.01"/></div>
                     <div><label className="block text-sm font-medium">{t('client.taxes.municipal')}</label><input type="number" name="municipalTaxRate" value={formData.municipalTaxRate ?? ''} onChange={handleChange} className={inputFormStyle} step="0.01"/></div>
                </div>
                {/* Exención total de IVU por cliente (ej. dueños de finca). Al vender/facturar, pone el IVU en 0. */}
                <div className="mt-3 pt-3 border-t border-neutral-200 dark:border-neutral-600 space-y-2">
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">{t('client.taxes.exempt_hint')}</p>
                    <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" name="taxExemptState" checked={!!(formData as any).taxExemptState} onChange={handleChange} className="h-4 w-4" />
                        {t('client.taxes.exempt_state')}
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" name="taxExemptMunicipal" checked={!!(formData as any).taxExemptMunicipal} onChange={handleChange} className="h-4 w-4" />
                        {t('client.taxes.exempt_municipal')}
                    </label>
                </div>
            </fieldset>
            <div><label className="block text-sm font-medium">{t('client.taxes.tax_id')}</label><input type="text" name="taxId" value={formData.taxId} onChange={handleChange} className={inputFormStyle}/></div>
            <div><label className="block text-sm font-medium">{t('client.taxes.exemption')}</label><input type="date" name="municipalTaxExemptionUntil" value={formData.municipalTaxExemptionUntil} onChange={handleChange} className={inputFormStyle}/></div>
        </div>
    );
    
    const renderFacturacionTab = () => (
        <div className="space-y-4 max-w-full">
            <div>
                <div className="flex items-center justify-between mb-1">
                    <label className="block text-sm font-medium">{t('client.billing.address')}</label>
                    <button type="button" onClick={() => setFormData(prev => ({ ...prev, billingStreet: prev.address || '', billingCity: prev.city || '', billingCountry: prev.country || '', billingZip: prev.zip || '' }))}
                        className="text-xs text-primary hover:underline">{t('client.address.copy_main')}</button>
                </div>
                <input type="text" name="billingStreet" value={formData.billingStreet || ''} onChange={handleChange} className={inputFormStyle} placeholder={t('client.address.street_ph')} />
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-2">
                    <div><label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-0.5">{t('client.field.city')}</label><input type="text" name="billingCity" value={formData.billingCity || ''} onChange={handleChange} className={inputFormStyle} /></div>
                    <div><label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-0.5">{t('client.address.state')}</label><input type="text" name="billingState" value={formData.billingState || ''} onChange={handleChange} className={inputFormStyle} /></div>
                    <div><label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-0.5">{t('client.field.zip')}</label><input type="text" name="billingZip" value={formData.billingZip || ''} onChange={handleChange} className={inputFormStyle} /></div>
                    <div><label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-0.5">{t('client.field.country')}</label><input type="text" name="billingCountry" value={formData.billingCountry || ''} onChange={handleChange} className={inputFormStyle} /></div>
                </div>
            </div>

            <label className="flex items-center text-sm font-medium pt-2">
                <input type="checkbox" name="specialInvoiceMessageEnabled" checked={!!formData.specialInvoiceMessageEnabled} onChange={handleChange} className="form-checkbox rounded mr-1.5"/> {t('client.billing.special_msg')}
            </label>
            <p className="text-xs text-neutral-500 -mt-3 ml-6">{t('client.billing.special_msg_hint')}</p>
            
            <fieldset className="border p-4 rounded dark:border-neutral-600">
                <legend className="text-lg font-semibold px-2 text-primary">{t('client.billing.charge_type')}</legend>
                <div className="flex items-start gap-6 mt-2">
                    <div className="space-y-2.5">
                        <label className="flex items-center text-sm cursor-pointer"><input type="radio" name="chargeType" value="discountOnPrice" checked={formData.chargeType === 'discountOnPrice'} onChange={handleChange} className="form-radio mr-1.5"/> {t('client.billing.discount_price')}</label>
                        <label className="flex items-center text-sm cursor-pointer"><input type="radio" name="chargeType" value="markupOnCost" checked={formData.chargeType === 'markupOnCost'} onChange={handleChange} className="form-radio mr-1.5"/> {t('client.billing.markup_cost')}</label>
                    </div>
                    <div className="border p-2 rounded flex items-center gap-2 bg-neutral-50 dark:bg-neutral-700/50">
                        <div className="space-y-1.5">
                            <label className="flex items-center text-sm cursor-pointer"><input type="radio" name="chargeValueType" value="percentage" checked={formData.chargeValueType === 'percentage'} onChange={handleChange} className="form-radio mr-1.5"/> %</label>
                            <label className="flex items-center text-sm cursor-pointer"><input type="radio" name="chargeValueType" value="fixed" checked={formData.chargeValueType === 'fixed'} onChange={handleChange} className="form-radio mr-1.5"/> $</label>
                        </div>
                        <input type="number" name="chargeValue" value={formData.chargeValue ?? ''} onChange={handleChange} className={`${inputFormStyle} w-24`} step="0.01" />
                    </div>
                </div>
                 <div className="mt-4">
                    <label className="block text-sm font-medium">{t('client.billing.code')}</label>
                    <input type="password" name="chargeCode" value={formData.chargeCode} onChange={handleChange} className={inputFormStyle + " w-32"} />
                </div>
            </fieldset>
        </div>
    );
    
    const renderCobrosTab = () => (
        <div className="space-y-3">
             <div><label className="block text-sm font-medium">{t('client.payments.balance')}</label><input type="text" value={`$${(formData.balance || 0).toFixed(2)}`} className={`${inputFormStyle} bg-neutral-100 dark:bg-neutral-700`} readOnly/></div>
             <div><label className="block text-sm font-medium">{t('client.payments.credit_limit')}</label><input type="number" name="creditLimit" value={formData.creditLimit ?? ''} onChange={handleChange} className={inputFormStyle} /></div>
             <div><label className="block text-sm font-medium">{t('client.payments.terms')}</label><select name="paymentTerms" value={formData.paymentTerms} onChange={handleChange} className={inputFormStyle}>{paymentTermsOptions.map(o => <option key={o} value={o}>{o}</option>)}</select></div>
             <div><label className="block text-sm font-medium">{t('client.payments.category')}</label><select name="category" value={formData.category} onChange={handleChange} className={inputFormStyle}>{clientCategoryOptions.map(o => <option key={o} value={o}>{o}</option>)}</select></div>
             <div><label className="block text-sm font-medium">{t('client.payments.salesperson')}</label><select name="salesperson" value={formData.salesperson} onChange={handleChange} className={inputFormStyle}>{salespersonOptions.map(o => <option key={o} value={o}>{o}</option>)}</select></div>
             <div><label className="block text-sm font-medium">{t('client.payments.price_level')}</label><select name="priceLevel" value={formData.priceLevel} onChange={handleChange} className={inputFormStyle}>{CLIENT_PRICE_LEVEL_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}</select></div>
            <div className="grid grid-cols-2 gap-2">
                <div><label className="block text-sm font-medium">{t('client.payments.business_type')}</label><input type="text" name="businessType" value={formData.businessType} onChange={handleChange} className={inputFormStyle}/></div>
                <div><label className="block text-sm font-medium">{t('client.payments.zone')}</label><input type="text" name="zone" value={formData.zone} onChange={handleChange} className={inputFormStyle}/></div>
            </div>
             <div className="pt-2 flex items-center space-x-6">
                <label className="flex items-center text-sm"><input type="checkbox" name="showBalance" checked={!!formData.showBalance} onChange={handleChange} className="form-checkbox rounded mr-1.5"/> {t('client.payments.show_balance')}</label>
                <label className="flex items-center text-sm font-bold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 px-3 py-1 rounded border border-red-200 dark:border-red-800">
                    <input type="checkbox" name="isLoss" checked={!!formData.isLoss} onChange={handleChange} className="form-checkbox rounded mr-2 text-red-600 focus:ring-red-500"/>
                    <ExclamationTriangleIcon className="w-4 h-4 mr-1"/>
                    {t('pmx.client.in_loss')}
                </label>
             </div>
        </div>
    );
    
    const renderEnvioTab = () => (
         <div className="space-y-3 max-w-full">
            <div>
                <div className="flex items-center justify-between mb-1">
                    <label className="block text-sm font-medium">{t('client.shipping.address')}</label>
                    <button type="button" onClick={() => setFormData(prev => ({ ...prev, shippingStreet: prev.address || '', shippingCity: prev.city || '', shippingCountry: prev.country || '', shippingZip: prev.zip || '' }))}
                        className="text-xs text-primary hover:underline">{t('client.address.copy_main')}</button>
                </div>
                <input type="text" name="shippingStreet" value={formData.shippingStreet || ''} onChange={handleChange} className={inputFormStyle} placeholder={t('client.address.street_ph')} />
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-2">
                    <div><label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-0.5">{t('client.field.city')}</label><input type="text" name="shippingCity" value={formData.shippingCity || ''} onChange={handleChange} className={inputFormStyle} /></div>
                    <div><label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-0.5">{t('client.address.state')}</label><input type="text" name="shippingState" value={formData.shippingState || ''} onChange={handleChange} className={inputFormStyle} /></div>
                    <div><label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-0.5">{t('client.field.zip')}</label><input type="text" name="shippingZip" value={formData.shippingZip || ''} onChange={handleChange} className={inputFormStyle} /></div>
                    <div><label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-0.5">{t('client.field.country')}</label><input type="text" name="shippingCountry" value={formData.shippingCountry || ''} onChange={handleChange} className={inputFormStyle} /></div>
                </div>
            </div>
            <div><label className="block text-sm font-medium">{t('client.shipping.contact_name')}</label><input type="text" name="shippingContactName" value={formData.shippingContactName} onChange={handleChange} className={inputFormStyle}/></div>
            <div><label className="block text-sm font-medium">{t('client.shipping.contact_phone')}</label><PhoneInput name="shippingContactPhone" value={formData.shippingContactPhone || ''} onChange={(val) => handleChange({ target: { name: 'shippingContactPhone', value: val, type: 'tel' } } as any)} className="w-full"/></div>
            <div><label className="block text-sm font-medium">{t('client.shipping.carrier')}</label><input type="text" name="preferredCarrier" value={formData.preferredCarrier} onChange={handleChange} className={inputFormStyle}/></div>
        </div>
    );
    
    const renderLoyaltyTab = () => (
        <div className="space-y-3 max-w-md">
            <div><label className="block text-sm font-medium">{t('client.loyalty.points')}</label><input type="number" name="loyaltyPoints" value={formData.loyaltyPoints === 0 ? '' : formData.loyaltyPoints} onChange={handleChange} className={inputFormStyle}/></div>
            <div><label className="block text-sm font-medium">{t('client.loyalty.level')}</label><input type="text" name="loyaltyLevel" value={formData.loyaltyLevel} onChange={handleChange} className={inputFormStyle} placeholder={t('pmx.client.loyalty_level_ph')}/></div>
        </div>
    );
    
    const renderFotoTab = () => (
        <div className="space-y-3 max-w-full">
             <label className="block text-sm font-medium">{t('client.photo.add_url')}</label>
            <div className="flex items-center gap-2">
                <input type="url" value={newImageUrl} onChange={e => setNewImageUrl(e.target.value)} placeholder={t('pmx.client.image_url_ph')} className={inputFormStyle + " flex-grow"} />
                <button type="button" onClick={handleAddImage} className={BUTTON_SECONDARY_SM_CLASSES}>{t('common.add')}</button>
            </div>
             {formData.images && formData.images.length > 0 && (
                <ul className="list-disc list-inside space-y-1 max-h-40 overflow-y-auto bg-neutral-50 dark:bg-neutral-700/50 p-2 rounded text-sm">
                    {formData.images.map(url => (
                        <li key={url} className="flex justify-between items-center group">
                            <a href={url} target="_blank" rel="noopener noreferrer" className="truncate text-blue-600 dark:text-blue-400 hover:underline">{url}</a>
                            <button type="button" onClick={() => handleRemoveImage(url)} className="text-red-500 hover:text-red-700 text-xs p-0.5 opacity-0 group-hover:opacity-100" aria-label={t('pmx.client.remove_image', { url })}><TrashIconMini/></button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );


    return (
        <>
            <Modal isOpen={isOpen} onClose={() => onClose()} title={client ? t('client.form.edit') : t('client.form.create')} size="7xl">
                <form onSubmit={handleSubmit} className="flex flex-col h-[calc(90vh-8.5rem)] min-h-[320px]">
                    <div className="flex border-b border-neutral-200 dark:border-neutral-700 mb-4 -mx-4 px-4 overflow-x-auto flex-shrink-0">
                        {tabs.map(tab => (
                            <button type="button" key={tab.id} onClick={() => setActiveTab(tab.id)} className={`px-3 py-2 text-sm font-medium whitespace-nowrap ${activeTab === tab.id ? 'border-b-2 border-primary text-primary' : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200'}`}>
                                {tab.label}
                            </button>
                        ))}
                    </div>
                    
                    <div className="flex-grow min-h-0 overflow-y-auto pr-2 pb-4">
                       <div className={activeTab === 'General' ? '' : 'hidden'}>{renderGeneralTab()}</div>
                       <div className={activeTab === 'Impuestos' ? '' : 'hidden'}>{renderImpuestosTab()}</div>
                       <div className={activeTab === 'Facturación' ? '' : 'hidden'}>{renderFacturacionTab()}</div>
                       <div className={activeTab === 'Cobros' ? '' : 'hidden'}>{renderCobrosTab()}</div>
                       <div className={activeTab === 'Envío' ? '' : 'hidden'}>{renderEnvioTab()}</div>
                       <div className={activeTab === 'Loyalty' ? '' : 'hidden'}>{renderLoyaltyTab()}</div>
                       <div className={activeTab === 'Foto' ? '' : 'hidden'}>{renderFotoTab()}</div>
                    </div>

                    <div className="sticky bottom-0 z-10 flex items-center justify-end space-x-2 mt-4 -mx-6 -mb-6 px-6 py-3 border-t border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800">
                        {effectiveClient?.id && onViewAccount && (
                            <button type="button" onClick={() => onViewAccount(effectiveClient)} className="mr-auto inline-flex items-center gap-2 text-sm font-semibold px-3 py-2 rounded-md bg-primary/10 text-primary hover:bg-primary/20 border border-primary/30">
                                📊 <span className="hidden sm:inline">{t('pmx.client.view_report') || 'Ver reporte del cliente (facturas, pagos, C×C, productos)'}</span><span className="sm:hidden">{t('pmx.client.view_report_short') || 'Ver reporte'}</span>
                            </button>
                        )}
                        <button type="button" onClick={() => onClose()} className={BUTTON_SECONDARY_SM_CLASSES}>{t('common.cancel')}</button>
                        <button type="submit" className={BUTTON_PRIMARY_SM_CLASSES} disabled={isSubmitting}>
                            {isSubmitting ? (
                                <span className="flex items-center gap-2">
                                    <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                                    </svg>
                                    {t('common.saving') || 'Guardando...'}
                                </span>
                            ) : (t('common.save'))}
                        </button>
                    </div>
                </form>
            </Modal>
            {effectiveClient && (
                <POSProjectFormModal
                    isOpen={isQuickProjectModalOpen}
                    onClose={() => setIsQuickProjectModalOpen(false)}
                    clientId={effectiveClient.id}
                    onProjectCreated={(newProject) => {
                        setFormData(prev => ({
                            ...prev,
                            projectIds: [...(prev.projectIds || []), newProject.id]
                        }));
                        setIsQuickProjectModalOpen(false);
                    }}
                />
            )}
        </>
    );
};
