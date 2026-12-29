/**
 * Aviso en Categorías / Departamentos / Proveedores cuando hay registros cuyo NOMBRE es un número.
 *
 * Son códigos del sistema anterior que una importación de productos convirtió en registros de
 * catálogo. Como las listas ordenan por nombre y los números van primero, entierran los nombres
 * reales en las últimas páginas: de ahí el reporte "me eliminó los nombres y solo aparecen números".
 * El enlace lleva a la pantalla que los renombra o los fusiona.
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { ExclamationTriangleIcon } from '../icons';
import { useTranslation } from '../../contexts/GlobalSettingsContext';

/** Igual que en el backend: un nombre que en realidad es un código. */
export const isCodeLikeName = (v: unknown) => /^\d+([.,]\d+)?$/.test(String(v ?? '').trim());

/** Cuenta los registros con nombre numérico de una lista cualquiera con `name`. */
export const countCodeLike = (items: { name?: string }[] | undefined | null): number =>
    (items || []).reduce((n, i) => n + (isCodeLikeName(i?.name) ? 1 : 0), 0);

interface Props {
    /** Cuántos registros tienen nombre numérico. Con 0 no se dibuja nada. */
    count: number;
    entity: 'category' | 'department' | 'supplier';
}

export const NumericCatalogBanner: React.FC<Props> = ({ count, entity }) => {
    const { t } = useTranslation();
    if (!count) return null;
    return (
        <div className="mb-4 flex items-start gap-3 p-3 rounded-md bg-amber-50 dark:bg-amber-900/20 border border-amber-300 dark:border-amber-700">
            <ExclamationTriangleIcon className="w-5 h-5 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
                <p className="text-sm text-amber-800 dark:text-amber-200">{t(`clean.banner.${entity}`, { n: count })}</p>
                <p className="text-xs text-amber-700 dark:text-amber-300 mt-0.5">{t('clean.banner.why')}</p>
            </div>
            <Link to="/tienda/catalog-cleanup"
                className="flex-shrink-0 text-sm font-semibold text-amber-900 dark:text-amber-100 underline hover:no-underline">
                {t('clean.banner.cta')}
            </Link>
        </div>
    );
};
