import React from 'react';
import type { CartItem } from '../../types';
import { CubeIcon } from '../icons';
import { formatNumber } from '../../utils/numberFormat';

const netUnit = (it: CartItem) => {
    const d = it.discount;
    if (!d) return it.unitPrice;
    return d.type === 'percentage' ? it.unitPrice * (1 - d.value / 100) : Math.max(0, it.unitPrice - d.value);
};

/** ¿Esta línea es la primera de su paquete en el carrito? (para pintar el encabezado del grupo). */
export const isBundleGroupStart = (cart: CartItem[], idx: number) =>
    !!cart[idx]?.bundleKey && (idx === 0 || cart[idx - 1]?.bundleKey !== cart[idx].bundleKey);

interface Props {
    cart: CartItem[];
    bundleKey: string;
    missing: number;
    onRestore: () => void;
    onRemove: () => void;
    compact?: boolean;
}

/**
 * Encabezado de un paquete (bundle) en el carrito: nombre, total de sus líneas y acciones para
 * volver a poner los productos quitados o quitar el paquete completo.
 */
export const BundleCartHeader: React.FC<Props> = ({ cart, bundleKey, missing, onRestore, onRemove, compact }) => {
    const lines = cart.filter(it => it.bundleKey === bundleKey);
    if (!lines.length) return null;
    const total = lines.reduce((s, it) => s + netUnit(it) * it.quantity, 0);
    return (
        <div className={`flex items-center gap-2 ${compact ? 'px-4 py-1.5' : 'px-3 py-2'} bg-violet-50 dark:bg-violet-900/20 border-l-4 border-violet-400 dark:border-violet-500`}>
            <CubeIcon className="w-4 h-4 flex-shrink-0 text-violet-600 dark:text-violet-300" />
            <div className="flex-1 min-w-0">
                <div className="text-sm font-semibold text-violet-900 dark:text-violet-100 truncate">
                    <span translate="no">Paquete · {lines[0].bundleName || 'Paquete'}</span>
                </div>
                <div className="text-[11px] text-violet-700/80 dark:text-violet-300/80">
                    <span translate="no">{lines.length} {lines.length === 1 ? 'producto' : 'productos'} · ${formatNumber(total)}</span>
                </div>
            </div>
            {missing > 0 && (
                <button type="button" onClick={onRestore}
                    className="text-xs font-medium px-2 py-1 rounded-md text-violet-700 dark:text-violet-200 hover:bg-violet-100 dark:hover:bg-violet-800/40"
                    title="Volver a poner los productos del paquete que se quitaron">
                    Volver a poner ({missing})
                </button>
            )}
            <button type="button" onClick={onRemove}
                className="text-xs font-medium px-2 py-1 rounded-md text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30">
                Quitar paquete
            </button>
        </div>
    );
};
