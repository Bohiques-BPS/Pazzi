
import React, { useState, useEffect } from 'react';
import { Supplier, SupplierFormData } from '../../types';
import { useData } from '../../contexts/DataContext';
import { Modal } from '../../components/Modal';
import { inputFormStyle, BUTTON_SECONDARY_SM_CLASSES, BUTTON_PRIMARY_SM_CLASSES } from '../../constants';
import { RichTextEditor } from '../../components/ui/RichTextEditor';
import { PhoneInput } from '../../components/ui/PhoneInput';
import { useTranslation } from '../../contexts/GlobalSettingsContext';
import { toast } from 'react-hot-toast';
import { API_URL } from '../../services/api';
import { formatNumber } from '../../utils/numberFormat';

interface SupplierFormModalProps {
    isOpen: boolean;
    /** Devuelve el proveedor recién creado (si aplica) para seleccionarlo en el form padre. */
    onClose: (createdSupplier?: Supplier) => void;
    supplier: Supplier | null;
    /** @deprecated Ignorado: el backend asigna el negocio con la sesión (no se envía storeOwnerId). */
    storeOwnerId?: string;
}

/** Fecha de día del backend ("2026-10-11T00:00:00.000Z") a mediodía local, para que la zona
 *  horaria no la corra un día hacia atrás. */
const fmtLegacyDay = (v?: string | null): string => {
    if (!v) return '—';
    const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return '—';
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
    return isNaN(d.getTime()) ? '—' : d.toLocaleDateString('es-ES');
};

const EMPTY_FORM: SupplierFormData = {
    name: '', contactName: '', email: '', phone: '', address: '',
    legacyCode: '', contactName2: '', phone2: '', fax: '',
    city: '', state: '', zip: '', country: '',
    accountNumber: '', taxId: '', paymentTerms: '', productTypes: '',
    isDistributor: false, isActive: true, notes: '',
};

export const SupplierFormModal: React.FC<SupplierFormModalProps> = ({ isOpen, onClose, supplier }) => {
    const { t } = useTranslation();
    const { setSuppliers } = useData();
    const [formData, setFormData] = useState<SupplierFormData>(EMPTY_FORM);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [nameError, setNameError] = useState('');

    useEffect(() => {
        if (supplier && isOpen) {
            setFormData({
                name: supplier.name,
                contactName: supplier.contactName || '',
                email: supplier.email,
                phone: supplier.phone || '',
                address: supplier.address || '',
                legacyCode: supplier.legacyCode || '',
                contactName2: supplier.contactName2 || '',
                phone2: supplier.phone2 || '',
                fax: supplier.fax || '',
                city: supplier.city || '',
                state: supplier.state || '',
                zip: supplier.zip || '',
                country: supplier.country || '',
                accountNumber: supplier.accountNumber || '',
                taxId: supplier.taxId || '',
                paymentTerms: supplier.paymentTerms || '',
                productTypes: supplier.productTypes || '',
                isDistributor: supplier.isDistributor ?? false,
                isActive: supplier.isActive ?? true,
                notes: supplier.notes || '',
            });
        } else if (!supplier && isOpen) {
            setFormData(EMPTY_FORM);
        }
    }, [supplier, isOpen]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setNameError('');
        if (!formData.name.trim()) {
            setNameError(t('ecomx.suppliers.form.name_required'));
            return;
        }
        if (formData.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
            toast.error(t('ecomx.common.invalid_email'));
            return;
        }
        setIsSubmitting(true);

        try {
            const token = localStorage.getItem('pazzi_token');
            const url = supplier
                ? `${API_URL}/suppliers/${supplier.id}`
                : `${API_URL}/suppliers`;
            
            const method = supplier ? 'PUT' : 'POST';

            const response = await fetch(url, {
                method,
                headers: { 
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                },
                // Sin storeOwnerId: el backend lo resuelve con la sesión.
                body: JSON.stringify(formData)
            });

            const result = await response.json();
            if (response.ok) {
                if (supplier) {
                    setSuppliers(prev => prev.map(s => s.id === supplier.id ? result : s));
                } else {
                    setSuppliers(prev => [...prev, result]);
                }
                toast.success(supplier ? t('ecomx.suppliers.updated') : t('ecomx.suppliers.created'));
                onClose(supplier ? undefined : result);
            } else {
                toast.error(result.error || t('ecomx.suppliers.save_error'));
            }
        } catch (error) {
            console.error("Error saving supplier:", error);
            toast.error(t('ecomx.common.server_connection_error'));
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} title={supplier ? t('ecommerce.suppliers.form.edit_title') : t('ecommerce.suppliers.form.create_title')} size="lg">
            <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                    <label htmlFor="supplierName" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('ecommerce.suppliers.form.name')}</label>
                    <input type="text" name="name" id="supplierName" value={formData.name}
                        onChange={e => { handleChange(e); if (nameError) setNameError(''); }}
                        className={`${inputFormStyle} ${nameError ? 'border-red-500 focus:ring-red-500' : ''}`} />
                    {nameError && <p className="mt-1 text-xs text-red-500">{nameError}</p>}
                </div>
                <div>
                    <label htmlFor="contactName" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('ecommerce.suppliers.form.contact')}</label>
                    <input type="text" name="contactName" id="contactName" value={formData.contactName} onChange={handleChange} className={inputFormStyle} />
                </div>
                <div>
                    <label htmlFor="email" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('ecommerce.suppliers.form.email')}</label>
                    <input type="email" name="email" id="email" value={formData.email} onChange={handleChange} className={inputFormStyle} />
                </div>
                <div>
                    <label htmlFor="phone" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('ecommerce.suppliers.form.phone')}</label>
                    <PhoneInput name="phone" id="phone" value={formData.phone || ''} onChange={(val) => handleChange({ target: { name: 'phone', value: val, type: 'tel' } } as any)} className="w-full" />
                </div>
                <div>
                    <label htmlFor="address" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('ecommerce.suppliers.form.address')}</label>
                    <RichTextEditor value={formData.address || ''} onChange={(value) => setFormData(prev => ({...prev, address: value}))} placeholder="" />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                        <label htmlFor="supplierLegacyCode" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('ecommerce.suppliers.form.code')}</label>
                        <input type="text" name="legacyCode" id="supplierLegacyCode" value={formData.legacyCode || ''} onChange={handleChange} className={inputFormStyle} />
                    </div>
                    <div>
                        <label htmlFor="supplierAccountNumber" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('ecommerce.suppliers.form.account_number')}</label>
                        <input type="text" name="accountNumber" id="supplierAccountNumber" value={formData.accountNumber || ''} onChange={handleChange} className={inputFormStyle} />
                    </div>
                    <div>
                        <label htmlFor="supplierContact2" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('ecommerce.suppliers.form.contact2')}</label>
                        <input type="text" name="contactName2" id="supplierContact2" value={formData.contactName2 || ''} onChange={handleChange} className={inputFormStyle} />
                    </div>
                    <div>
                        <label htmlFor="supplierPhone2" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('ecommerce.suppliers.form.phone2')}</label>
                        <PhoneInput name="phone2" id="supplierPhone2" value={formData.phone2 || ''} onChange={(val) => setFormData(prev => ({ ...prev, phone2: val }))} className="w-full" />
                    </div>
                    <div>
                        <label htmlFor="supplierFax" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('ecommerce.suppliers.form.fax')}</label>
                        <PhoneInput name="fax" id="supplierFax" value={formData.fax || ''} onChange={(val) => setFormData(prev => ({ ...prev, fax: val }))} className="w-full" />
                    </div>
                    <div>
                        <label htmlFor="supplierTaxId" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('ecommerce.suppliers.form.tax_id')}</label>
                        <input type="text" name="taxId" id="supplierTaxId" value={formData.taxId || ''} onChange={handleChange} className={inputFormStyle} />
                    </div>
                    <div>
                        <label htmlFor="supplierCity" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('ecommerce.suppliers.form.city')}</label>
                        <input type="text" name="city" id="supplierCity" value={formData.city || ''} onChange={handleChange} className={inputFormStyle} />
                    </div>
                    <div>
                        <label htmlFor="supplierState" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('ecommerce.suppliers.form.state')}</label>
                        <input type="text" name="state" id="supplierState" value={formData.state || ''} onChange={handleChange} className={inputFormStyle} />
                    </div>
                    <div>
                        <label htmlFor="supplierZip" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('ecommerce.suppliers.form.zip')}</label>
                        <input type="text" name="zip" id="supplierZip" value={formData.zip || ''} onChange={handleChange} className={inputFormStyle} />
                    </div>
                    <div>
                        <label htmlFor="supplierCountry" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('ecommerce.suppliers.form.country')}</label>
                        <input type="text" name="country" id="supplierCountry" value={formData.country || ''} onChange={handleChange} className={inputFormStyle} />
                    </div>
                    <div>
                        <label htmlFor="supplierPaymentTerms" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('ecommerce.suppliers.form.payment_terms')}</label>
                        <input type="text" name="paymentTerms" id="supplierPaymentTerms" value={formData.paymentTerms || ''} onChange={handleChange} className={inputFormStyle} />
                    </div>
                    <div>
                        <label htmlFor="supplierProductTypes" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('ecommerce.suppliers.form.product_types')}</label>
                        <input type="text" name="productTypes" id="supplierProductTypes" value={formData.productTypes || ''} onChange={handleChange} className={inputFormStyle} />
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-6">
                    <label className="flex items-center gap-2 text-sm text-neutral-700 dark:text-neutral-300">
                        <input type="checkbox" name="isActive" checked={formData.isActive ?? true}
                            onChange={(e) => setFormData(prev => ({ ...prev, isActive: e.target.checked }))}
                            className="h-4 w-4 rounded border-neutral-300 dark:border-neutral-600 text-primary focus:ring-primary" />
                        {t('ecommerce.suppliers.form.is_active')}
                    </label>
                    <label className="flex items-center gap-2 text-sm text-neutral-700 dark:text-neutral-300">
                        <input type="checkbox" name="isDistributor" checked={formData.isDistributor ?? false}
                            onChange={(e) => setFormData(prev => ({ ...prev, isDistributor: e.target.checked }))}
                            className="h-4 w-4 rounded border-neutral-300 dark:border-neutral-600 text-primary focus:ring-primary" />
                        {t('ecommerce.suppliers.form.is_distributor')}
                    </label>
                </div>

                <div>
                    <label htmlFor="supplierNotes" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('ecommerce.suppliers.form.notes')}</label>
                    <textarea name="notes" id="supplierNotes" rows={3} value={formData.notes || ''} onChange={handleChange} className={`${inputFormStyle} h-auto py-2`} />
                </div>

                {/* Cifras traidas del sistema anterior: informativas, no alimentan Cuentas por Pagar. */}
                {supplier && (supplier.legacyBalance || supplier.legacyPurchasesYTD || supplier.legacyLastPurchase) && (
                    <div className="rounded-md bg-neutral-100 dark:bg-neutral-900 px-3 py-2 text-xs text-neutral-600 dark:text-neutral-400">
                        <span className="font-medium">{t('ecommerce.suppliers.form.legacy_title')}</span>{' '}
                        {t('ecommerce.suppliers.form.legacy_balance')}: ${formatNumber(supplier.legacyBalance || 0)} ·{' '}
                        {t('ecommerce.suppliers.form.legacy_ytd')}: ${formatNumber(supplier.legacyPurchasesYTD || 0)}
                        {supplier.legacyLastPurchase ? ` · ${t('ecommerce.suppliers.form.legacy_last')}: ${fmtLegacyDay(supplier.legacyLastPurchase)}` : ''}
                    </div>
                )}

                <div className="flex justify-end space-x-3 pt-4">
                    <button type="button" onClick={() => onClose()} className={BUTTON_SECONDARY_SM_CLASSES}>{t('common.cancel')}</button>
                    <button type="submit" className={BUTTON_PRIMARY_SM_CLASSES} disabled={isSubmitting}>
                        {isSubmitting ? (
                            <span className="flex items-center gap-2">
                                <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                                </svg>
                                {t('common.saving')}
                            </span>
                        ) : t('common.save')}
                    </button>
                </div>
            </form>
        </Modal>
    );
};
