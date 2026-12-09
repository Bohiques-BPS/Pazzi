import React, { useEffect, useRef, useState } from 'react';
import type { BundleItem, Product } from '../../types';
import { productsService } from '../../services/products';
import { getEffectiveUnitPrice } from '../../utils/pricing';
import { MoneyInput } from '../ui/MoneyInput';
import { inputFormStyle } from '../../constants';
import { TrashIconMini, CubeIcon } from '../icons';
import { distributeBundlePrice, bundleTotal } from '../../utils/bundles';
import { formatNumber } from '../../utils/numberFormat';

const money = (n: number) => `$${formatNumber((Number(n) || 0))}`;

interface Props {
    enabled: boolean;
    items: BundleItem[];
    selfId?: string;
    onToggle: (on: boolean) => void;
    /** Cambia los componentes; el precio del paquete (unitPrice del producto) = suma de las líneas. */
    onChange: (items: BundleItem[]) => void;
    error?: string;
}

/**
 * Editor de un paquete (bundle): qué productos trae, cuántos de cada uno y a qué precio van dentro
 * del paquete. Al escribir el precio total del paquete se reparte en proporción al precio normal.
 */
export const BundleItemsEditor: React.FC<Props> = ({ enabled, items, selfId, onToggle, onChange, error }) => {
    const [search, setSearch] = useState('');
    const [results, setResults] = useState<Product[]>([]);
    const [searching, setSearching] = useState(false);
    const [bundlePriceDraft, setBundlePriceDraft] = useState<string | null>(null);
    const reqRef = useRef(0);

    // Al abrir un paquete guardado: completar nombre / precio normal / variaciones de cada componente.
    const loadedRef = useRef(false);
    useEffect(() => {
        if (loadedRef.current || !items.length || items.every(i => i.regularPrice != null && i.variations !== undefined)) return;
        loadedRef.current = true;
        (async () => {
            const filled = await Promise.all(items.map(async it => {
                try {
                    const p: any = await productsService.getByIdNormalized(it.productId);
                    if (!p || !p.id) return it;
                    const v = it.variationId ? (p.variations || []).find((x: any) => x.id === it.variationId) : null;
                    return {
                        ...it, name: p.name || it.name, variationName: v?.name ?? it.variationName ?? null,
                        regularPrice: v ? Number(v.unitPrice) || 0 : getEffectiveUnitPrice(p),
                        variations: (p.hasVariations && p.variations?.length) ? p.variations.map((x: any) => ({ id: x.id, name: x.name, unitPrice: Number(x.unitPrice) || 0 })) : [],
                    };
                } catch { return it; }
            }));
            onChange(filled);
        })();
    }, [items]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        const term = search.trim();
        if (term.length < 2) { setResults([]); return; }
        const id = ++reqRef.current;
        setSearching(true);
        const tmr = setTimeout(async () => {
            try {
                const data: any = await productsService.getAll({ search: term, limit: 8, slim: true } as any);
                if (id !== reqRef.current) return;
                setResults((Array.isArray(data) ? data : []).filter((p: any) => p.id !== selfId && !p.isBundle && p.isActive !== false));
            } catch { if (id === reqRef.current) setResults([]); }
            finally { if (id === reqRef.current) setSearching(false); }
        }, 250);
        return () => clearTimeout(tmr);
    }, [search, selfId]);

    const add = (p: any) => {
        const variations = (p.hasVariations && p.variations?.length) ? p.variations.map((x: any) => ({ id: x.id, name: x.name, unitPrice: Number(x.unitPrice) || 0 })) : [];
        const regular = getEffectiveUnitPrice(p);
        const existing = items.find(i => i.productId === p.id && !i.variationId && !variations.length);
        if (existing) {
            onChange(items.map(i => i === existing ? { ...i, quantity: i.quantity + 1 } : i));
        } else {
            onChange([...items, { productId: p.id, variationId: null, quantity: 1, unitPrice: regular, name: p.name, regularPrice: regular, variations }]);
        }
        setSearch(''); setResults([]); setBundlePriceDraft(null);
    };

    const update = (idx: number, patch: Partial<BundleItem>) => { onChange(items.map((it, i) => i === idx ? { ...it, ...patch } : it)); setBundlePriceDraft(null); };
    const remove = (idx: number) => { onChange(items.filter((_, i) => i !== idx)); setBundlePriceDraft(null); };

    const regularSum = items.reduce((s, it) => s + (Number(it.regularPrice ?? it.unitPrice) || 0) * it.quantity, 0);
    const total = bundleTotal(items);
    const saving = Math.max(0, regularSum - total);

    return (
        <div className="space-y-4">
            <label className="flex items-start gap-2 cursor-pointer">
                <input type="checkbox" checked={enabled} onChange={e => onToggle(e.target.checked)} className="h-4 w-4 mt-0.5 text-primary rounded" />
                <span>
                    <span className="text-sm font-medium">Este producto es un paquete (bundle)</span>
                    <span className="block text-xs text-neutral-500 dark:text-neutral-400">
                        Al venderlo en la caja se agregan sus productos por separado (cada uno descuenta su propio inventario) y el cajero puede quitar o añadir productos. El paquete en sí no maneja inventario.
                    </span>
                </span>
            </label>

            {enabled && (
                <>
                    <div className="relative">
                        <label className="block text-xs font-medium mb-1">Agregar producto al paquete</label>
                        <input
                            type="text" value={search} onChange={e => setSearch(e.target.value)}
                            placeholder="Busca por nombre, código o SKU…" className={inputFormStyle}
                        />
                        {(results.length > 0 || (searching && search.trim().length >= 2)) && (
                            <div className="absolute z-20 left-0 right-0 mt-1 max-h-64 overflow-y-auto rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 shadow-lg">
                                {searching && results.length === 0 && <div className="px-3 py-2 text-sm text-neutral-500">Buscando…</div>}
                                {results.map(p => (
                                    <button key={p.id} type="button" onClick={() => add(p)}
                                        className="w-full flex items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-neutral-100 dark:hover:bg-neutral-700">
                                        <span className="truncate">{p.name}{p.hasVariations && p.variations?.length ? <span className="ml-1 text-xs text-neutral-500">({p.variations.length} variaciones)</span> : null}</span>
                                        <span className="flex-shrink-0 text-neutral-500">{money(getEffectiveUnitPrice(p))}</span>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    {items.length === 0 ? (
                        <div className="flex flex-col items-center gap-2 py-8 text-sm text-neutral-500 dark:text-neutral-400 border border-dashed border-neutral-300 dark:border-neutral-600 rounded-md">
                            <CubeIcon className="w-8 h-8 opacity-60" />
                            Busca y agrega los productos que trae el paquete.
                        </div>
                    ) : (
                        <div className="overflow-x-auto border border-neutral-200 dark:border-neutral-700 rounded-md">
                            <table className="min-w-full text-sm">
                                <thead className="bg-neutral-50 dark:bg-neutral-900 text-xs text-neutral-500 dark:text-neutral-400">
                                    <tr>
                                        <th className="px-3 py-2 text-left font-medium">Producto</th>
                                        <th className="px-3 py-2 text-center font-medium w-24">Cantidad</th>
                                        <th className="px-3 py-2 text-right font-medium w-28">Precio normal</th>
                                        <th className="px-3 py-2 text-right font-medium w-40">Precio en el paquete</th>
                                        <th className="px-3 py-2 text-right font-medium w-28">Subtotal</th>
                                        <th className="w-10" />
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">
                                    {items.map((it, idx) => (
                                        <tr key={`${it.productId}-${idx}`}>
                                            <td className="px-3 py-2">
                                                <div className="font-medium">{it.name || 'Producto'}</div>
                                                {it.variations && it.variations.length > 0 && (
                                                    <select
                                                        value={it.variationId || ''}
                                                        onChange={e => {
                                                            const v = it.variations!.find(x => x.id === e.target.value);
                                                            const base = items[idx];
                                                            const regular = v ? v.unitPrice : base.regularPrice;
                                                            update(idx, { variationId: v?.id || null, variationName: v?.name || null, regularPrice: regular, unitPrice: regular ?? base.unitPrice });
                                                        }}
                                                        className={`${inputFormStyle} !py-1 !h-8 mt-1 !text-xs !w-auto`}
                                                    >
                                                        <option value="">Producto base</option>
                                                        {it.variations.map(v => <option key={v.id} value={v.id}>{v.name} — {money(v.unitPrice)}</option>)}
                                                    </select>
                                                )}
                                            </td>
                                            <td className="px-3 py-2">
                                                <input type="number" min={1} value={it.quantity}
                                                    onChange={e => update(idx, { quantity: Math.max(1, Math.floor(Number(e.target.value)) || 1) })}
                                                    onFocus={e => e.currentTarget.select()}
                                                    className={`${inputFormStyle} !h-9 text-center`} />
                                            </td>
                                            <td className="px-3 py-2 text-right text-neutral-500">{it.regularPrice != null ? money(it.regularPrice) : '—'}</td>
                                            <td className="px-3 py-2">
                                                <MoneyInput value={it.unitPrice} onChange={v => update(idx, { unitPrice: v === '' ? 0 : Number(v) })} className={`${inputFormStyle} !h-9 text-right`} />
                                            </td>
                                            <td className="px-3 py-2 text-right font-medium">{money(it.unitPrice * it.quantity)}</td>
                                            <td className="px-2 py-2 text-right">
                                                <button type="button" onClick={() => remove(idx)} className="text-red-500 hover:text-red-700" title="Quitar del paquete"><TrashIconMini /></button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}

                    {items.length > 0 && (
                        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-end gap-4">
                            <div className="text-sm text-neutral-500 dark:text-neutral-400 sm:text-right space-y-0.5">
                                <div>Precio normal por separado: <span className="font-medium text-neutral-700 dark:text-neutral-200">{money(regularSum)}</span></div>
                                {saving > 0.004 && <div className="text-green-600 dark:text-green-400">El cliente ahorra {money(saving)}</div>}
                            </div>
                            <div className="w-full sm:w-56">
                                <label className="block text-xs font-medium mb-1">Precio del paquete</label>
                                {/* Al salir del campo se reparte el precio entre los productos. */}
                                <div onBlur={() => {
                                    if (bundlePriceDraft == null) return;
                                    const target = Number(bundlePriceDraft);
                                    if (bundlePriceDraft !== '' && Number.isFinite(target) && target >= 0) onChange(distributeBundlePrice(items, target));
                                    setBundlePriceDraft(null);
                                }}>
                                    <MoneyInput
                                        value={bundlePriceDraft ?? total.toFixed(2)}
                                        onChange={v => setBundlePriceDraft(String(v))}
                                        onEnter={() => (document.activeElement as HTMLElement | null)?.blur()}
                                        className={`${inputFormStyle} text-right font-semibold`}
                                    />
                                </div>
                                <p className="mt-1 text-[11px] text-neutral-500">Se reparte entre los productos según su precio normal.</p>
                            </div>
                        </div>
                    )}
                    {error && <p className="text-sm text-red-600">{error}</p>}
                </>
            )}
        </div>
    );
};
