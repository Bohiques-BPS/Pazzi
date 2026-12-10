import React, { useState } from 'react';
import { Modal } from './Modal';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from '../contexts/GlobalSettingsContext';
import { BuildingStorefrontIcon } from './icons';

/** Clave de sessionStorage: se acaba de iniciar sesión y la persona trabaja en varios negocios. */
export const PICK_STORE_FLAG = 'pazzi_pick_store';

/** Lista de negocios para elegir (al entrar o desde el menú "Cambiar de negocio"). */
export const StoreList: React.FC<{ onPick: (id: string) => void; busyId: string | null }> = ({ onPick, busyId }) => {
    const { currentUser } = useAuth();
    const { t } = useTranslation();
    const stores = currentUser?.stores || [];
    return (
        <ul className="space-y-2">
            {stores.map(s => {
                const active = s.id === currentUser?.activeStoreId;
                return (
                    <li key={s.id}>
                        <button
                            type="button"
                            disabled={!!busyId}
                            onClick={() => onPick(s.id)}
                            className={`flex items-center gap-3 w-full text-left px-3 py-3 rounded-lg border transition-colors disabled:opacity-60 ${active
                                ? 'border-primary bg-primary/5 dark:bg-primary/10'
                                : 'border-neutral-200 dark:border-neutral-600 hover:bg-neutral-50 dark:hover:bg-neutral-700'}`}
                        >
                            {s.logoUrl
                                ? <img src={s.logoUrl} alt="" className="w-10 h-10 rounded-full object-contain bg-white border border-neutral-200 dark:border-neutral-600 flex-shrink-0" referrerPolicy="no-referrer" />
                                : <span className="w-10 h-10 rounded-full bg-primary/15 text-primary flex items-center justify-center flex-shrink-0"><BuildingStorefrontIcon className="w-5 h-5" /></span>}
                            <span className="min-w-0 flex-1">
                                <span translate="no" className="block text-sm font-semibold text-neutral-800 dark:text-neutral-100 break-words">{s.name || t('store_picker.unnamed')}</span>
                                {active && <span className="block text-xs text-primary">{t('store_picker.current')}</span>}
                            </span>
                            {busyId === s.id && <span className="text-xs text-neutral-500 dark:text-neutral-400">{t('store_picker.opening')}</span>}
                        </button>
                    </li>
                );
            })}
        </ul>
    );
};

/**
 * Selector de negocio. Se abre solo justo después de iniciar sesión si la persona trabaja en
 * varios negocios, o desde el menú del usuario ("Cambiar de negocio").
 */
export const StorePickerModal: React.FC<{ isOpen?: boolean; onClose?: () => void }> = ({ isOpen, onClose }) => {
    const { currentUser, switchStore } = useAuth();
    const { t } = useTranslation();
    const [busyId, setBusyId] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [afterLogin, setAfterLogin] = useState(() => sessionStorage.getItem(PICK_STORE_FLAG) === '1');

    const multi = (currentUser?.stores?.length || 0) > 1;
    const open = multi && (isOpen ?? afterLogin);

    const close = () => {
        if (busyId) return;
        sessionStorage.removeItem(PICK_STORE_FLAG);
        setAfterLogin(false);
        setError(null);
        onClose?.();
    };

    const pick = async (id: string) => {
        if (id === currentUser?.activeStoreId) { close(); return; }
        setBusyId(id);
        setError(null);
        sessionStorage.removeItem(PICK_STORE_FLAG);
        const r = await switchStore(id); // en éxito recarga la app
        if ('error' in r) { setError(r.error); setBusyId(null); }
    };

    if (!open) return null;
    return (
        <Modal isOpen={open} onClose={close} title={t('store_picker.title')} size="sm">
            <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-4">{t('store_picker.subtitle')}</p>
            {error && <p className="mb-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
            <StoreList onPick={pick} busyId={busyId} />
        </Modal>
    );
};
