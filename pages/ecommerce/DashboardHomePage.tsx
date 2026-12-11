import React, { useState, useEffect, useMemo } from 'react';
import { ECommerceSettings, ECommerceTemplate } from '../../types';
import { DEFAULT_ECOMMERCE_SETTINGS, inputFormStyle, BUTTON_PRIMARY_SM_CLASSES, BUTTON_SECONDARY_SM_CLASSES } from '../../constants';
import { ecommerceSettingsService } from '../../services/ecommerceSettings';
import { uploadImage } from '../../services/upload';
import { ApiError } from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { useTranslation } from '../../contexts/GlobalSettingsContext';
import { toast } from '../../hooks/useToast';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { StorePreview } from '../../components/ecommerce/StorePreview';
import { setCurrencySymbol } from '../../hooks/useCurrency';
import { fileTooBig, IMAGE_MAX_SIDE } from '../../utils/imageFile';

// ── Catálogo de templates disponibles ──
const TEMPLATES: { id: ECommerceTemplate; name: string; desc: string; emoji: string }[] = [
    { id: 'Moderno', name: 'Moderno', desc: 'Cuadrícula limpia con imágenes grandes.', emoji: '🟦' },
    { id: 'Marketplace', name: 'Marketplace', desc: 'Estilo Amazon/MercadoLibre: barra con buscador y menú de categorías.', emoji: '🛒' },
    { id: 'Boutique', name: 'Boutique', desc: 'Encabezado limpio + hero grande con banner y llamado a la acción.', emoji: '🛍️' },
    { id: 'Ofertas', name: 'Ofertas', desc: 'Estilo Temu: banners promocionales, grilla densa y precios grandes.', emoji: '🔥' },
    { id: 'Mayorista', name: 'Mayorista / B2B', desc: 'Estilo Alibaba: listado con proveedor, pedido mínimo y contacto.', emoji: '🏭' },
    { id: 'Autopartes', name: 'Autopartes + filtros', desc: 'Sidebar de filtros (categoría, precio) + grilla. Ideal para muchas piezas.', emoji: '🔧' },
    { id: 'Catalogo', name: 'Catálogo retail', desc: 'Denso, ideal para muchos productos (ferretería).', emoji: '🗂️' },
    { id: 'Clasico', name: 'Clásico', desc: 'Tradicional, con secciones y bloques.', emoji: '🧱' },
    { id: 'Minimalista', name: 'Minimalista', desc: 'Mucho espacio, tipografía protagonista.', emoji: '⚪' },
];

const PAYMENT_OPTIONS: { key: string; label: string }[] = [
    { key: 'cash', label: 'Efectivo' },
    { key: 'card', label: 'Tarjeta' },
    { key: 'transfer', label: 'Transferencia' },
    { key: 'ath', label: 'ATH Móvil' },
    { key: 'whatsapp', label: 'Coordinar por WhatsApp' },
];

const Section: React.FC<{ title: string; subtitle?: string; children: React.ReactNode }> = ({ title, subtitle, children }) => (
    <div className="bg-white dark:bg-neutral-800 p-5 rounded-lg shadow-sm border border-neutral-100 dark:border-neutral-700">
        <h3 className="text-base font-semibold text-neutral-800 dark:text-neutral-100 mb-1">{title}</h3>
        {subtitle && <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-4">{subtitle}</p>}
        {children}
    </div>
);

// Campo para subir imagen (logo/banner) a Cloudinary con vista previa.
const ImageUploadField: React.FC<{
    label: string;
    value?: string;
    onChange: (url: string) => void;
    hint?: string;
    aspect?: 'square' | 'wide';
}> = ({ label, value, onChange, hint, aspect = 'square' }) => {
    const [uploading, setUploading] = useState(false);
    const previewBox = aspect === 'wide' ? 'w-32 h-16' : 'w-16 h-16';

    const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        if (!file.type.startsWith('image/')) { toast.error('El archivo debe ser una imagen.'); return; }
        if (fileTooBig(file, 5)) { toast.error('La imagen no debe superar 5MB.'); return; }
        setUploading(true);
        try {
            const url = await uploadImage(file, aspect === 'wide' ? IMAGE_MAX_SIDE.banner : IMAGE_MAX_SIDE.small);
            onChange(url);
            toast.success('Imagen subida.');
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'No se pudo subir la imagen.');
        } finally {
            setUploading(false);
        }
    };

    return (
        <div>
            <label className="block text-xs font-medium mb-1">{label}</label>
            <div className="flex items-center gap-3">
                {value ? (
                    <img src={value} alt={label} className={`${previewBox} object-contain rounded-md border border-neutral-200 dark:border-neutral-600 bg-white flex-shrink-0`} />
                ) : (
                    <div className={`${previewBox} rounded-md border border-dashed border-neutral-300 dark:border-neutral-600 flex items-center justify-center text-[10px] text-neutral-400 flex-shrink-0 text-center px-1`}>Sin imagen</div>
                )}
                <div className="flex flex-col gap-1 min-w-0">
                    <label className={`${BUTTON_SECONDARY_SM_CLASSES} cursor-pointer inline-flex items-center gap-1 ${uploading ? 'opacity-60 pointer-events-none' : ''}`}>
                        {uploading ? 'Subiendo…' : (value ? 'Cambiar imagen' : 'Subir imagen')}
                        <input type="file" accept="image/*" onChange={handleFile} className="hidden" disabled={uploading} />
                    </label>
                    {value && <button type="button" onClick={() => onChange('')} className="text-xs text-red-500 hover:underline text-left">Quitar</button>}
                </div>
            </div>
            {hint && <p className="text-[11px] text-neutral-400 mt-1">{hint}</p>}
        </div>
    );
};

const ColorField: React.FC<{ label: string; value: string; onChange: (v: string) => void }> = ({ label, value, onChange }) => (
    <div>
        <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">{label}</label>
        <div className="flex items-center gap-2">
            <input type="color" value={value || '#000000'} onChange={e => onChange(e.target.value)} className="h-9 w-12 p-1 border border-neutral-300 dark:border-neutral-600 rounded-md cursor-pointer" />
            <input type="text" value={value || ''} onChange={e => onChange(e.target.value)} className={`${inputFormStyle} w-28 text-sm`} placeholder="#0f766e" />
        </div>
    </div>
);

export const ECommerceSettingsPage: React.FC = () => {
    const { t } = useTranslation();
    const { currentUser } = useAuth();
    const [formData, setFormData] = useState<ECommerceSettings>(DEFAULT_ECOMMERCE_SETTINGS);
    // Refleja la moneda seleccionada para que MoneyInput la use en toda la app.
    useEffect(() => { setCurrencySymbol(formData.currency); }, [formData.currency]);
    const [storeOwnerId, setStoreOwnerId] = useState<string>(currentUser?.id || '');
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const data = await ecommerceSettingsService.getMine();
                if (cancelled) return;
                setFormData({ ...DEFAULT_ECOMMERCE_SETTINGS, ...data });
                if ((data as any).storeOwnerId) setStoreOwnerId((data as any).storeOwnerId);
            } catch (err) {
                if (!cancelled && err instanceof ApiError) toast.error(err.message);
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => { cancelled = true; };
    }, []);

    const set = <K extends keyof ECommerceSettings>(key: K, value: ECommerceSettings[K]) =>
        setFormData(prev => ({ ...prev, [key]: value }));

    const storeUrl = useMemo(() => {
        const id = storeOwnerId || currentUser?.id || '';
        return `${window.location.origin}/store/${id}`;
    }, [storeOwnerId, currentUser]);

    const selectedPayments = useMemo(
        () => (formData.paymentMethods || '').split(',').map(s => s.trim()).filter(Boolean),
        [formData.paymentMethods]
    );
    const togglePayment = (key: string) => {
        const set = new Set(selectedPayments);
        set.has(key) ? set.delete(key) : set.add(key);
        setFormData(prev => ({ ...prev, paymentMethods: Array.from(set).join(',') }));
    };

    const handleCopyUrl = async () => {
        try { await navigator.clipboard.writeText(storeUrl); toast.success(t('ecomx.store_settings.url_copied')); }
        catch { toast.error(t('ecomx.store_settings.url_copy_error')); }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        try {
            const saved = await ecommerceSettingsService.updateMine(formData);
            setFormData({ ...DEFAULT_ECOMMERCE_SETTINGS, ...saved });
            toast.success(t('ecomx.store_settings.saved'));
        } catch (err) {
            toast.error(err instanceof ApiError ? err.message : t('ecomx.store_settings.save_error'));
        } finally {
            setSaving(false);
        }
    };

    if (loading) return <div className="max-w-4xl mx-auto p-2"><LoadingSkeleton variant="form" rows={8} /></div>;

    return (
        <div className="max-w-7xl mx-auto pb-10">
            <h1 className="text-2xl font-semibold text-neutral-700 dark:text-neutral-200 mb-1">{t('ecomx.store_settings.title')}</h1>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-6">{t('ecomx.store_settings.subtitle')}</p>

            {/* ── Tarjeta de URL de la tienda ── */}
            <div className="mb-6 rounded-xl p-5 text-white shadow-md" style={{ background: `linear-gradient(135deg, ${formData.primaryColor}, ${formData.secondaryColor || formData.primaryColor})` }}>
                <div className="flex items-center justify-between flex-wrap gap-3">
                    <div className="min-w-0">
                        <p className="text-xs uppercase tracking-wide opacity-80">{t('ecomx.store_settings.url_label')}</p>
                        <p className="font-mono text-sm sm:text-base truncate">{storeUrl}</p>
                    </div>
                    <div className="flex gap-2 flex-shrink-0">
                        <button type="button" onClick={handleCopyUrl} className="px-3 py-1.5 rounded-md bg-white/20 hover:bg-white/30 text-sm font-medium">{t('ecomx.store_settings.copy')}</button>
                        <a href={storeUrl} target="_blank" rel="noopener noreferrer" className="px-3 py-1.5 rounded-md bg-white text-neutral-800 hover:bg-white/90 text-sm font-medium">{t('ecomx.store_settings.open')}</a>
                    </div>
                </div>
                <div className="mt-3 flex items-center gap-2">
                    <label className="flex items-center gap-2 text-sm cursor-pointer">
                        <input type="checkbox" checked={formData.isActive ?? true} onChange={e => set('isActive', e.target.checked)} className="h-4 w-4" />
                        {t('ecomx.store_settings.active_label')}
                    </label>
                </div>
            </div>

            <div className="lg:flex lg:gap-6 lg:items-start">
            <form onSubmit={handleSubmit} className="space-y-6 flex-1 min-w-0">
                {/* ── Identidad ── */}
                <Section title={t('ecomx.store_settings.identity_title')} subtitle={t('ecomx.store_settings.identity_subtitle')}>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs font-medium mb-1">{t('ecomx.store_settings.store_name')}</label>
                            <input type="text" value={formData.storeName} onChange={e => set('storeName', e.target.value)} className={inputFormStyle} required />
                        </div>
                        <div>
                            <label className="block text-xs font-medium mb-1">{t('ecomx.store_settings.tagline')}</label>
                            <input type="text" value={formData.tagline || ''} onChange={e => set('tagline', e.target.value)} className={inputFormStyle} placeholder={t('ecomx.store_settings.tagline_ph')} />
                        </div>
                        <ImageUploadField
                            label={t('ecomx.store_settings.logo_url')}
                            value={formData.logoUrl || ''}
                            onChange={url => set('logoUrl', url)}
                            hint="PNG o JPG, hasta 5MB. Se muestra en el encabezado de tu tienda."
                        />
                        <ImageUploadField
                            label={t('ecomx.store_settings.banner_url')}
                            value={formData.bannerUrl || ''}
                            onChange={url => set('bannerUrl', url)}
                            aspect="wide"
                            hint="Imagen ancha (ideal 1600×500). Se muestra como portada."
                        />
                        <div className="md:col-span-2">
                            <label className="block text-xs font-medium mb-1">{t('ecomx.store_settings.description')}</label>
                            <textarea value={formData.description || ''} onChange={e => set('description', e.target.value)} rows={2} className={inputFormStyle} placeholder={t('ecomx.store_settings.description_ph')} />
                        </div>
                    </div>
                </Section>

                {/* ── Plantilla ── */}
                <Section title={t('ecomx.store_settings.template_title')} subtitle={t('ecomx.store_settings.template_subtitle')}>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                        {TEMPLATES.map(tpl => {
                            const active = formData.template === tpl.id;
                            return (
                                <button type="button" key={tpl.id} onClick={() => set('template', tpl.id)}
                                    className={`text-left p-3 rounded-lg border-2 transition-all ${active ? 'border-primary bg-primary/5 ring-2 ring-primary/30' : 'border-neutral-200 dark:border-neutral-700 hover:border-primary/50'}`}>
                                    <div className="text-2xl mb-1">{tpl.emoji}</div>
                                    <div className="text-sm font-semibold">{tpl.name}</div>
                                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400 leading-tight mt-0.5">{tpl.desc}</div>
                                    {active && <div className="text-[11px] text-primary font-medium mt-1">{t('ecomx.store_settings.selected')}</div>}
                                </button>
                            );
                        })}
                    </div>
                </Section>

                {/* ── Colores + preview ── */}
                <Section title={t('ecomx.store_settings.colors_title')} subtitle={t('ecomx.store_settings.colors_subtitle')}>
                    <div className="flex flex-col md:flex-row gap-6">
                        <div className="flex flex-wrap gap-4">
                            <ColorField label={t('ecomx.store_settings.color_primary')} value={formData.primaryColor} onChange={v => set('primaryColor', v)} />
                            <ColorField label={t('ecomx.store_settings.color_secondary')} value={formData.secondaryColor || ''} onChange={v => set('secondaryColor', v)} />
                            <ColorField label={t('ecomx.store_settings.color_accent')} value={formData.accentColor || ''} onChange={v => set('accentColor', v)} />
                        </div>
                        {/* Mini vista previa */}
                        <div className="flex-1 min-w-[220px]">
                            <p className="text-xs text-neutral-500 mb-1">{t('ecomx.store_settings.preview')}</p>
                            <div className="rounded-lg overflow-hidden border border-neutral-200 dark:border-neutral-700">
                                <div className="h-10 flex items-center px-3 text-white text-sm font-semibold" style={{ backgroundColor: formData.primaryColor }}>
                                    {formData.storeName || t('ecomx.store_settings.my_store_default')}
                                </div>
                                <div className="p-3 bg-neutral-50 dark:bg-neutral-900 flex items-center gap-2">
                                    <div className="w-12 h-12 rounded" style={{ backgroundColor: formData.secondaryColor || formData.primaryColor }} />
                                    <div className="flex-1">
                                        <div className="h-2 w-2/3 rounded bg-neutral-300 dark:bg-neutral-600 mb-1" />
                                        <div className="h-2 w-1/3 rounded bg-neutral-300 dark:bg-neutral-600" />
                                    </div>
                                    <span className="px-2 py-1 rounded text-white text-xs font-medium" style={{ backgroundColor: formData.accentColor || formData.primaryColor }}>{t('ecomx.store_settings.buy')}</span>
                                </div>
                            </div>
                        </div>
                    </div>
                </Section>

                {/* ── Elementos de la tienda ── */}
                <Section title="Elementos de la tienda" subtitle="Activa o desactiva lo que ven tus clientes, y configura el banner.">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
                        {([
                            { k: 'showCart', label: '🛒 Carrito de compra' },
                            { k: 'showLogin', label: '👤 Ingresar' },
                            { k: 'showRegister', label: '📝 Registrarse' },
                            { k: 'showSearch', label: '🔍 Buscador' },
                        ] as { k: keyof ECommerceSettings; label: string }[]).map(item => (
                            <label key={item.k} className="flex items-center gap-2 text-sm cursor-pointer bg-neutral-50 dark:bg-neutral-700/40 rounded-md px-3 py-2">
                                <input type="checkbox" checked={(formData as any)[item.k] !== false} onChange={e => set(item.k, e.target.checked as any)} className="h-4 w-4" />
                                {item.label}
                            </label>
                        ))}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs font-medium mb-1">Texto del botón del banner (opcional)</label>
                            <input type="text" value={formData.bannerCtaText || ''} onChange={e => set('bannerCtaText', e.target.value)} className={inputFormStyle} placeholder="Ej. Ver ofertas" />
                        </div>
                        <div>
                            <label className="block text-xs font-medium mb-1">Enlace del botón del banner (opcional)</label>
                            <input type="text" value={formData.bannerCtaLink || ''} onChange={e => set('bannerCtaLink', e.target.value)} className={inputFormStyle} placeholder="#productos o https://…" />
                        </div>
                    </div>
                </Section>

                {/* ── Envío ── */}
                <Section title={t('ecomx.store_settings.shipping_title')} subtitle={t('ecomx.store_settings.shipping_subtitle')}>
                    <label className="flex items-center gap-2 text-sm mb-3 cursor-pointer">
                        <input type="checkbox" checked={formData.shippingEnabled ?? false} onChange={e => set('shippingEnabled', e.target.checked)} className="h-4 w-4" />
                        {t('ecomx.store_settings.charge_shipping')}
                    </label>
                    {formData.shippingEnabled && (
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div>
                                <label className="block text-xs font-medium mb-1">{t('ecomx.store_settings.shipping_cost', { currency: formData.currency || '$' })}</label>
                                <input type="number" min="0" step="0.01" value={formData.shippingCost ?? 0} onChange={e => set('shippingCost', parseFloat(e.target.value) || 0)} className={inputFormStyle} />
                            </div>
                            <div>
                                <label className="block text-xs font-medium mb-1">{t('ecomx.store_settings.free_shipping_from')}</label>
                                <input type="number" min="0" step="0.01" value={formData.freeShippingThreshold ?? ''} onChange={e => set('freeShippingThreshold', e.target.value === '' ? null : parseFloat(e.target.value))} className={inputFormStyle} placeholder={t('ecomx.store_settings.free_shipping_ph')} />
                            </div>
                            <div>
                                <label className="block text-xs font-medium mb-1">{t('ecomx.store_settings.shipping_note')}</label>
                                <input type="text" value={formData.shippingNote || ''} onChange={e => set('shippingNote', e.target.value)} className={inputFormStyle} placeholder={t('ecomx.store_settings.shipping_note_ph')} />
                            </div>
                        </div>
                    )}
                </Section>

                {/* ── Pagos ── */}
                <Section title={t('ecomx.store_settings.payments_title')} subtitle={t('ecomx.store_settings.payments_subtitle')}>
                    <div className="flex flex-wrap gap-2">
                        {PAYMENT_OPTIONS.map(opt => {
                            const active = selectedPayments.includes(opt.key);
                            return (
                                <button type="button" key={opt.key} onClick={() => togglePayment(opt.key)}
                                    className={`px-3 py-1.5 rounded-full text-sm border transition-colors ${active ? 'bg-primary text-white border-primary' : 'bg-white dark:bg-neutral-700 border-neutral-300 dark:border-neutral-600 text-neutral-700 dark:text-neutral-200'}`}>
                                    {active ? '✓ ' : ''}{opt.label}
                                </button>
                            );
                        })}
                    </div>
                    <div className="mt-3 max-w-[120px]">
                        <label className="block text-xs font-medium mb-1">{t('ecomx.store_settings.currency')}</label>
                        <input type="text" value={formData.currency || '$'} onChange={e => set('currency', e.target.value)} className={inputFormStyle} maxLength={4} />
                    </div>
                </Section>

                {/* ── Contacto / redes ── */}
                <Section title={t('ecomx.store_settings.contact_title')} subtitle={t('ecomx.store_settings.contact_subtitle')}>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div><label className="block text-xs font-medium mb-1">WhatsApp</label><input type="text" value={formData.whatsapp || ''} onChange={e => set('whatsapp', e.target.value)} className={inputFormStyle} placeholder="+1 787 000 0000" /></div>
                        <div><label className="block text-xs font-medium mb-1">{t('common.phone')}</label><input type="text" value={formData.contactPhone || ''} onChange={e => set('contactPhone', e.target.value)} className={inputFormStyle} /></div>
                        <div><label className="block text-xs font-medium mb-1">{t('common.email')}</label><input type="email" value={formData.contactEmail || ''} onChange={e => set('contactEmail', e.target.value)} className={inputFormStyle} /></div>
                        <div><label className="block text-xs font-medium mb-1">{t('common.address')}</label><input type="text" value={formData.address || ''} onChange={e => set('address', e.target.value)} className={inputFormStyle} /></div>
                        <div><label className="block text-xs font-medium mb-1">Facebook</label><input type="text" value={formData.facebook || ''} onChange={e => set('facebook', e.target.value)} className={inputFormStyle} placeholder={t('ecomx.store_settings.user_or_url')} /></div>
                        <div><label className="block text-xs font-medium mb-1">Instagram</label><input type="text" value={formData.instagram || ''} onChange={e => set('instagram', e.target.value)} className={inputFormStyle} placeholder="@usuario" /></div>
                    </div>
                </Section>

                <div className="flex justify-end gap-3 sticky bottom-0 bg-gradient-to-t from-neutral-100 dark:from-neutral-900 to-transparent py-4">
                    <a href={storeUrl} target="_blank" rel="noopener noreferrer" className={BUTTON_SECONDARY_SM_CLASSES}>{t('ecomx.store_settings.view_store')}</a>
                    <button type="submit" disabled={saving} className={BUTTON_PRIMARY_SM_CLASSES}>{saving ? t('common.saving') : t('ecomx.store_settings.save_changes')}</button>
                </div>
            </form>
            {/* Preview en vivo (pegajoso en escritorio) */}
            <div className="mt-6 lg:mt-0 lg:w-[420px] flex-shrink-0 lg:sticky lg:top-4">
                <div className="bg-white dark:bg-neutral-800 p-4 rounded-lg shadow-sm border border-neutral-100 dark:border-neutral-700">
                    <StorePreview settings={formData} />
                </div>
            </div>
            </div>
        </div>
    );
};
