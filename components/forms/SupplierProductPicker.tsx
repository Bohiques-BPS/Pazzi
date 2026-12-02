import React, { useEffect, useRef, useState } from 'react';
import { productsService } from '../../services/products';
import { useTranslation } from '../../contexts/GlobalSettingsContext';

/** Producto mínimo que necesitan los formularios de compra (viene del endpoint slim de /products). */
export interface PickedProduct {
    id: string;
    name: string;
    stock: number;
    cost: number;
    isService?: boolean;
    /** Códigos normalizados (barras, suplidor, cadena, SKU) para reconocer un escaneo exacto. */
    codes: string[];
}

export const normPickerCode = (v: unknown) => String(v ?? '').trim().toUpperCase().replace(/[\s.\-/]/g, '');

export const toPickedProduct = (p: any): PickedProduct => ({
    id: p.id,
    name: p.name,
    stock: Array.isArray(p.stockByBranch) ? p.stockByBranch.reduce((s: number, sb: any) => s + (Number(sb?.quantity) || 0), 0) : 0,
    cost: Number(p.lastCost ?? p.costPrice ?? 0) || 0,
    isService: !!p.isService,
    codes: [p.barcode13Digits, p.barcode2, p.supplierProductCode, p.chainCode, ...(Array.isArray(p.skus) ? p.skus.map((s: any) => s?.sku) : [])]
        .map(normPickerCode).filter(Boolean),
});

interface Props {
    value: string;              // productId seleccionado
    selectedName: string;       // nombre del seleccionado (para mostrarlo en el input)
    onSelect: (product: PickedProduct | null) => void;
    /**
     * Lector de código de barras: al pulsar Enter, si el texto es el código exacto de un producto,
     * se llama con ese producto y el campo se limpia (para seguir escaneando).
     */
    onExactCode?: (product: PickedProduct) => void;
    className?: string;
    placeholder?: string;
    inputRef?: React.Ref<HTMLInputElement>;
}

/**
 * Busca en el servidor (nombre, códigos, SKU…) en lugar de filtrar la lista global de productos,
 * que solo trae una página: así se puede escoger CUALQUIER producto del catálogo.
 */
export const SupplierProductPicker: React.FC<Props> = ({ value, selectedName, onSelect, onExactCode, className, placeholder, inputRef }) => {
    const { t } = useTranslation();
    const [query, setQuery] = useState(selectedName);
    const [open, setOpen] = useState(false);
    const [results, setResults] = useState<PickedProduct[]>([]);
    const [loading, setLoading] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);
    const requestIdRef = useRef(0);

    // Sincronizar cuando cambia la selección externa (p. ej. al agregar el artículo se limpia).
    // Si la limpió el propio input al teclear (dropdown abierto), no borrar lo que se escribe.
    useEffect(() => {
        if (value) setQuery(selectedName);
        else if (!open) setQuery('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [value, selectedName]);

    useEffect(() => {
        const handleClickOutside = (e: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
                setOpen(false);
                setQuery(value ? selectedName : '');
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [value, selectedName]);

    // Búsqueda remota con debounce (descarta respuestas viejas).
    useEffect(() => {
        if (!open) return;
        const term = query.trim();
        const requestId = ++requestIdRef.current;
        setLoading(true);
        const timer = setTimeout(async () => {
            try {
                const data = await productsService.getAll({ search: term || undefined, limit: 20, slim: true });
                if (requestId !== requestIdRef.current) return;
                setResults((Array.isArray(data) ? data : []).map(toPickedProduct));
            } catch {
                if (requestId === requestIdRef.current) setResults([]);
            } finally {
                if (requestId === requestIdRef.current) setLoading(false);
            }
        }, 300);
        return () => clearTimeout(timer);
    }, [query, open]);

    const handleSelect = (p: PickedProduct) => {
        onSelect(p);
        setQuery(p.name);
        setOpen(false);
    };

    /** Enter: búsqueda inmediata; código exacto → onExactCode (escáner); un solo resultado → se escoge. */
    const handleEnter = async () => {
        const term = query.trim();
        if (!term) return;
        const requestId = ++requestIdRef.current;
        setLoading(true);
        try {
            const data = await productsService.getAll({ search: term, limit: 20, slim: true });
            if (requestId !== requestIdRef.current) return;
            const list = (Array.isArray(data) ? data : []).map(toPickedProduct);
            setResults(list);
            const code = normPickerCode(term);
            const exact = list.filter(p => p.codes.includes(code));
            if (exact.length === 1 && onExactCode) {
                onExactCode(exact[0]);
                setQuery('');
                setOpen(false);
                return;
            }
            if (exact.length === 1) { handleSelect(exact[0]); return; }
            if (list.length === 1) { handleSelect(list[0]); return; }
            setOpen(true);
        } catch {
            if (requestId === requestIdRef.current) setResults([]);
        } finally {
            if (requestId === requestIdRef.current) setLoading(false);
        }
    };

    return (
        <div ref={containerRef} className="relative">
            <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={e => { setQuery(e.target.value); setOpen(true); if (value) onSelect(null); }}
                onFocus={() => setOpen(true)}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleEnter(); } }}
                placeholder={placeholder || t('ecomx.supplier_orders.product_search_ph')}
                className={className}
                autoComplete="off"
            />
            {open && (
                <ul className="absolute z-50 left-0 right-0 mt-1 max-h-56 overflow-y-auto bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-600 rounded-md shadow-lg text-sm">
                    {loading ? (
                        <li className="px-3 py-2 text-neutral-500 dark:text-neutral-400">{t('cmpx.common.searching')}</li>
                    ) : results.length === 0 ? (
                        <li className="px-3 py-2 text-neutral-500 dark:text-neutral-400">{t('ecomx.common.no_results')}</li>
                    ) : results.map(p => (
                        <li
                            key={p.id}
                            onMouseDown={() => handleSelect(p)}
                            className="px-3 py-2 cursor-pointer hover:bg-primary/10 dark:hover:bg-primary/20 flex justify-between items-center gap-2"
                        >
                            <span className="truncate" translate="no">{p.name}</span>
                            <span className="text-xs text-neutral-400 dark:text-neutral-500 whitespace-nowrap shrink-0">
                                {t('ecomx.common.stock', { n: p.stock })}
                            </span>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
};
