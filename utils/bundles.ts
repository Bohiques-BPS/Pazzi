import type { BundleItem } from '../types';

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Precio del paquete = suma de (precio en el paquete × cantidad) de sus productos. */
export const bundleTotal = (items: Pick<BundleItem, 'unitPrice' | 'quantity'>[]): number =>
    r2(items.reduce((s, it) => s + (Number(it.unitPrice) || 0) * (Number(it.quantity) || 0), 0));

/**
 * Reparte el precio total del paquete entre sus productos en proporción a su precio normal
 * (si no hay precio normal, en partes iguales por unidad). El centavo que sobre del redondeo
 * va a una línea de cantidad 1, para que la suma dé exacto.
 */
export function distributeBundlePrice<T extends BundleItem>(items: T[], target: number): T[] {
    if (!items.length) return items;
    const reg = (it: T) => Number(it.regularPrice ?? it.unitPrice) || 0;
    const regularSum = items.reduce((s, it) => s + reg(it) * it.quantity, 0);
    const units = items.reduce((s, it) => s + it.quantity, 0);
    const next = items.map(it => ({
        ...it,
        unitPrice: r2(regularSum > 0 ? reg(it) * target / regularSum : target / units),
    }));
    const diff = r2(target - bundleTotal(next));
    if (Math.abs(diff) >= 0.01) {
        const i = next.findIndex(it => it.quantity === 1 && it.unitPrice + diff >= 0);
        if (i >= 0) next[i] = { ...next[i], unitPrice: r2(next[i].unitPrice + diff) };
    }
    return next;
}

/** Id único para agrupar en el carrito las líneas de UNA unidad del paquete. */
export const newBundleKey = () => `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
