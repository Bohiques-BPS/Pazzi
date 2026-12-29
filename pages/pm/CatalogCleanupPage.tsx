/**
 * LIMPIEZA DE CATÁLOGOS (categorías, divisiones y proveedores con nombre numérico)
 *
 * Los registros llamados "1", "10", "238" salieron de una importación de productos cuyo archivo
 * traía los CÓDIGOS del sistema anterior en las columnas de categoría / división / proveedor.
 * Aquí se arreglan sin perder los productos: se renombra el registro con su nombre real, o se
 * fusiona con el que ya tiene ese nombre (los productos pasan al que se queda).
 *
 * Borrarlos NO es opción: la relación producto→catálogo es opcional y Prisma la pone en null,
 * así que los productos quedarían sin categoría.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { toast } from 'react-hot-toast';
import { api } from '../../services/api';
import { useTranslation } from '../../contexts/GlobalSettingsContext';
import { ConfirmationModal, Modal } from '../../components/Modal';
import { BUTTON_PRIMARY_SM_CLASSES, BUTTON_SECONDARY_SM_CLASSES, INPUT_SM_CLASSES } from '../../constants';
import { ExclamationTriangleIcon } from '../../components/icons';
import { isCodeLikeName } from '../../components/ui/NumericCatalogBanner';

type CatalogType = 'category' | 'department' | 'supplier';

export interface CleanupItem {
    id: string;
    name: string;
    products: number;
    /** Proveedores: pedidos. Divisiones: categorías que cuelgan de ella. */
    orders?: number;
    legacyCode?: string | null;
    departmentName?: string | null;
}

interface CleanupBucket { numeric: CleanupItem[]; named: CleanupItem[] }

interface CleanupData {
    allowed: Record<CatalogType, boolean>;
    category: CleanupBucket;
    department: CleanupBucket;
    supplier: CleanupBucket;
}

interface ApplyResult {
    dryRun: boolean;
    renamedCount: number;
    mergedCount: number;
    conflictCount: number;
    failedCount: number;
    renamed: { id: string; from: string; to: string }[];
    merged: { id: string; from: string; into: string; products: number }[];
    conflicts: { id: string; from: string; to: string; targetId: string; targetProducts: number }[];
    failed: { id: string; error: string }[];
}

interface Edit { name?: string; mergeIntoId?: string }

const TABS: CatalogType[] = ['category', 'department', 'supplier'];
const PAGE_SIZE = 50;

const normalizeHeader = (s: unknown) =>
    String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');

const CODE_HEADERS = ['numero', 'num', 'codigo', 'code', 'clave', 'id', 'no'];
const NAME_HEADERS = ['nombre', 'name', 'descripcion', 'description', 'titulo', 'title', 'razonsocial'];

/** Busca la columna del código y la del nombre en la tabla de equivalencias. */
function guessLookupColumns(headers: string[]): { code: string; name: string } {
    const norm = headers.map(h => ({ raw: h, norm: normalizeHeader(h) }));
    const code = norm.find(h => CODE_HEADERS.includes(h.norm))?.raw
        || norm.find(h => CODE_HEADERS.some(c => h.norm.startsWith(c)))?.raw
        || headers[0] || '';
    const name = norm.find(h => h.raw !== code && NAME_HEADERS.includes(h.norm))?.raw
        || norm.find(h => h.raw !== code && NAME_HEADERS.some(c => h.norm.startsWith(c)))?.raw
        || headers.find(h => h !== code) || '';
    return { code, name };
}

export const CatalogCleanupPage: React.FC = () => {
    const { t } = useTranslation();
    const [data, setData] = useState<CleanupData | null>(null);
    const [loading, setLoading] = useState(true);
    const [tab, setTab] = useState<CatalogType>('category');
    const [edits, setEdits] = useState<Record<string, Edit>>({});
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(0);
    const [preview, setPreview] = useState<ApplyResult | null>(null);
    const [applying, setApplying] = useState(false);
    const [mergeFor, setMergeFor] = useState<CleanupItem | null>(null);
    const [mergeSearch, setMergeSearch] = useState('');
    const fileRef = useRef<HTMLInputElement>(null);
    const tabPicked = useRef(false);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const res = await api.get<CleanupData>('/catalog-cleanup');
            setData(res);
            // Solo al ENTRAR: abre en la primera pestaña con algo que arreglar. Al recargar
            // después de guardar se respeta la pestaña en la que está el usuario.
            if (!tabPicked.current) {
                const first = TABS.find(ty => res.allowed?.[ty] && res[ty]?.numeric?.length) || TABS.find(ty => res.allowed?.[ty]);
                if (first) setTab(first);
                tabPicked.current = true;
            }
        } catch {
            toast.error(t('clean.load_error'));
        } finally {
            setLoading(false);
        }
    }, [t]);

    useEffect(() => { load(); }, [load]);

    const bucket: CleanupBucket = data?.[tab] || { numeric: [], named: [] };

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return bucket.numeric;
        return bucket.numeric.filter(i => i.name.toLowerCase().includes(q) || (edits[i.id]?.name || '').toLowerCase().includes(q));
    }, [bucket.numeric, search, edits]);

    const pageItems = filtered.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);
    const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));

    /** Cambios de la pestaña actual, listos para el backend. */
    const tabChanges = useMemo(() => {
        const out: { id: string; name?: string; mergeIntoId?: string }[] = [];
        for (const item of bucket.numeric) {
            const e = edits[item.id];
            if (!e) continue;
            if (e.mergeIntoId) out.push({ id: item.id, mergeIntoId: e.mergeIntoId });
            else if (e.name && e.name.trim() && e.name.trim() !== item.name) out.push({ id: item.id, name: e.name.trim() });
        }
        return out;
    }, [bucket.numeric, edits]);

    const setEdit = (id: string, patch: Edit | null) => {
        setEdits(prev => {
            const next = { ...prev };
            if (patch === null) delete next[id];
            else next[id] = { ...next[id], ...patch };
            return next;
        });
    };

    const nameById = useMemo(() => {
        const m = new Map<string, string>();
        for (const i of [...bucket.numeric, ...bucket.named]) m.set(i.id, i.name);
        return m;
    }, [bucket]);

    // ── Tabla de equivalencias código → nombre (el archivo del sistema anterior) ──────────────
    const handleLookupFile = async (file: File) => {
        try {
            const buf = await file.arrayBuffer();
            const wb = XLSX.read(buf, { type: 'array' });
            const sheet = wb.Sheets[wb.SheetNames[0]];
            const rows = XLSX.utils.sheet_to_json<Record<string, any>>(sheet, { defval: '' });
            if (!rows.length) { toast.error(t('clean.load_empty')); return; }
            const headers = Object.keys(rows[0]);
            const { code, name } = guessLookupColumns(headers);
            if (!code || !name) { toast.error(t('clean.load_columns')); return; }

            // La comparación es LITERAL (texto tal cual, sin quitar ceros): en el archivo del
            // cliente "1" y "0000000001" son dos proveedores distintos.
            const map = new Map<string, string>();
            for (const r of rows) {
                const k = String(r[code] ?? '').trim();
                const v = String(r[name] ?? '').trim();
                if (k && v) map.set(k, v);
            }

            let filled = 0;
            const patch: Record<string, Edit> = {};
            for (const item of bucket.numeric) {
                const hit = map.get(item.name.trim());
                if (hit && !isCodeLikeName(hit)) { patch[item.id] = { name: hit, mergeIntoId: undefined }; filled++; }
            }
            if (!filled) { toast.error(t('clean.load_none')); return; }
            setEdits(prev => ({ ...prev, ...patch }));
            toast.success(t('clean.load_filled', { filled, total: bucket.numeric.length }));
        } catch {
            toast.error(t('clean.load_error'));
        } finally {
            if (fileRef.current) fileRef.current.value = '';
        }
    };

    // ── Guardar: primero una pasada en seco para enseñar exactamente qué va a pasar ───────────
    const requestApply = async () => {
        if (!tabChanges.length) { toast.error(t('clean.no_changes')); return; }
        setApplying(true);
        try {
            const res = await api.post<ApplyResult>(`/catalog-cleanup/${tab}/apply`, { changes: tabChanges, dryRun: true });
            setPreview(res);
        } catch (e: any) {
            toast.error(e?.message || t('clean.apply_error'));
        } finally {
            setApplying(false);
        }
    };

    const confirmApply = async () => {
        setPreview(null);
        setApplying(true);
        try {
            const res = await api.post<ApplyResult>(`/catalog-cleanup/${tab}/apply`, {
                changes: tabChanges,
                // Un nombre que ya existe es una fusión: el usuario acaba de verlas en el resumen.
                mergeOnConflict: true,
            });
            toast.success(t('clean.done', { renamed: res.renamedCount, merged: res.mergedCount }));
            if (res.failedCount) toast.error(t('clean.done_failed', { n: res.failedCount }));
            setEdits({});
            setPage(0);
            await load();
        } catch (e: any) {
            toast.error(e?.message || t('clean.apply_error'));
        } finally {
            setApplying(false);
        }
    };

    const mergeCandidates = useMemo(() => {
        if (!mergeFor) return [];
        const q = mergeSearch.trim().toLowerCase();
        const pool = [...bucket.named, ...bucket.numeric].filter(i => i.id !== mergeFor.id);
        const hits = q ? pool.filter(i => i.name.toLowerCase().includes(q)) : pool;
        return hits.slice(0, 60);
    }, [mergeFor, mergeSearch, bucket]);

    const tabCount = (ty: CatalogType) => data?.[ty]?.numeric?.length ?? 0;
    const secondLabel = tab === 'supplier' ? t('clean.col.orders') : tab === 'department' ? t('clean.col.cats') : '';

    return (
        <div>
            <div className="flex justify-between items-center mb-2 gap-2 flex-wrap">
                <h1 className="text-2xl font-semibold text-neutral-700 dark:text-neutral-200">{t('clean.title')}</h1>
                <div className="flex flex-wrap items-center gap-2">
                    <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden"
                        onChange={e => { const f = e.target.files?.[0]; if (f) handleLookupFile(f); }} />
                    <button onClick={() => fileRef.current?.click()} className={BUTTON_SECONDARY_SM_CLASSES} disabled={!bucket.numeric.length}>
                        {t('clean.load_table')}
                    </button>
                    <button onClick={requestApply} className={`${BUTTON_PRIMARY_SM_CLASSES} disabled:opacity-50 disabled:cursor-not-allowed`}
                        disabled={applying || !tabChanges.length}>
                        {applying ? t('clean.saving') : t('clean.save')}
                    </button>
                </div>
            </div>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-4 max-w-3xl">{t('clean.subtitle')}</p>

            <div className="flex gap-1 mb-4 border-b border-neutral-200 dark:border-neutral-700">
                {TABS.filter(ty => data?.allowed?.[ty]).map(ty => (
                    <button key={ty} onClick={() => { setTab(ty); setPage(0); setSearch(''); }}
                        className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${tab === ty
                            ? 'border-primary text-primary'
                            : 'border-transparent text-neutral-500 hover:text-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-200'}`}>
                        {t(`clean.tab.${ty}`)}
                        <span className="ml-2 inline-block px-2 py-0.5 rounded-full text-xs bg-neutral-200 dark:bg-neutral-700">{tabCount(ty)}</span>
                    </button>
                ))}
            </div>

            {loading ? (
                <div className="flex justify-center items-center py-12">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
                    <span className="ml-3 text-neutral-600 dark:text-neutral-400">{t('clean.loading')}</span>
                </div>
            ) : !bucket.numeric.length ? (
                <div className="bg-white dark:bg-neutral-800 rounded-lg shadow p-8 text-center text-neutral-500 dark:text-neutral-400">
                    {t('clean.empty')}
                </div>
            ) : (
                <div className="bg-white dark:bg-neutral-800 rounded-lg shadow p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                        <input value={search} onChange={e => { setSearch(e.target.value); setPage(0); }}
                            placeholder={t('clean.search_ph')} className={`${INPUT_SM_CLASSES} w-64`} />
                        <div className="text-sm text-neutral-500 dark:text-neutral-400">
                            {tabChanges.length > 0 && <span className="text-primary font-medium mr-3">{t('clean.pending', { n: tabChanges.length })}</span>}
                            {t('clean.showing', { shown: filtered.length, total: bucket.numeric.length })}
                        </div>
                    </div>

                    <div className="overflow-x-auto">
                        <table className="min-w-full text-sm">
                            <thead>
                                <tr className="text-left text-xs uppercase tracking-wide text-neutral-500 dark:text-neutral-400 border-b border-neutral-200 dark:border-neutral-700">
                                    <th className="py-2 pr-3">{t('clean.col.code')}</th>
                                    <th className="py-2 pr-3 text-center w-24">{t('clean.col.products')}</th>
                                    {secondLabel && <th className="py-2 pr-3 text-center w-24">{secondLabel}</th>}
                                    <th className="py-2 pr-3">{t('clean.col.newname')}</th>
                                    <th className="py-2 pr-3 w-56">{t('clean.col.merge')}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {pageItems.map(item => {
                                    const e = edits[item.id] || {};
                                    const mergeName = e.mergeIntoId ? nameById.get(e.mergeIntoId) : '';
                                    return (
                                        <tr key={item.id} className="border-b border-neutral-100 dark:border-neutral-700/60">
                                            <td className="py-2 pr-3 font-mono text-neutral-700 dark:text-neutral-200">{item.name}</td>
                                            <td className="py-2 pr-3 text-center">
                                                <span className="inline-block px-2 py-0.5 rounded-full text-xs font-medium bg-primary/10 text-primary">{item.products}</span>
                                            </td>
                                            {secondLabel && <td className="py-2 pr-3 text-center text-neutral-500 dark:text-neutral-400">{item.orders ?? 0}</td>}
                                            <td className="py-2 pr-3">
                                                <input
                                                    value={e.name ?? ''}
                                                    onChange={ev => setEdit(item.id, { name: ev.target.value, mergeIntoId: undefined })}
                                                    disabled={!!e.mergeIntoId}
                                                    placeholder={t('clean.newname_ph')}
                                                    className={`${INPUT_SM_CLASSES} w-full disabled:opacity-40`}
                                                />
                                            </td>
                                            <td className="py-2 pr-3">
                                                {mergeName ? (
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-xs text-neutral-700 dark:text-neutral-200 truncate" title={mergeName}>{mergeName}</span>
                                                        <button onClick={() => setEdit(item.id, null)} className="text-xs text-red-600 dark:text-red-400 hover:underline flex-shrink-0">
                                                            {t('clean.clear')}
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <button onClick={() => { setMergeFor(item); setMergeSearch(''); }}
                                                        className="text-xs text-blue-600 dark:text-blue-400 hover:underline">
                                                        {t('clean.merge_btn')}
                                                    </button>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>

                    {pageCount > 1 && (
                        <div className="flex items-center justify-center gap-3 mt-4 text-sm">
                            <button onClick={() => setPage(p => Math.max(0, p - 1))} disabled={page === 0}
                                className={`${BUTTON_SECONDARY_SM_CLASSES} disabled:opacity-40`}>{t('clean.prev')}</button>
                            <span className="text-neutral-500 dark:text-neutral-400">{t('clean.page', { page: page + 1, pages: pageCount })}</span>
                            <button onClick={() => setPage(p => Math.min(pageCount - 1, p + 1))} disabled={page >= pageCount - 1}
                                className={`${BUTTON_SECONDARY_SM_CLASSES} disabled:opacity-40`}>{t('clean.next')}</button>
                        </div>
                    )}
                </div>
            )}

            {/* Elegir con cuál fusionar: lista buscable, no un select con mil opciones. */}
            <Modal isOpen={!!mergeFor} onClose={() => setMergeFor(null)} title={t('clean.merge_pick')} size="md">
                <div className="space-y-3">
                    <p className="text-sm text-neutral-500 dark:text-neutral-400">
                        {t('clean.merge_help', { code: mergeFor?.name || '' })}
                    </p>
                    <input value={mergeSearch} onChange={e => setMergeSearch(e.target.value)} autoFocus
                        placeholder={t('clean.merge_search')} className={`${INPUT_SM_CLASSES} w-full`} />
                    <div className="max-h-80 overflow-y-auto border border-neutral-200 dark:border-neutral-700 rounded-md divide-y divide-neutral-100 dark:divide-neutral-700/60">
                        {mergeCandidates.length === 0 && (
                            <div className="p-4 text-sm text-center text-neutral-500 dark:text-neutral-400">{t('clean.merge_none')}</div>
                        )}
                        {mergeCandidates.map(c => (
                            <button key={c.id}
                                onClick={() => { if (mergeFor) setEdit(mergeFor.id, { mergeIntoId: c.id, name: undefined }); setMergeFor(null); }}
                                className="w-full text-left px-3 py-2 hover:bg-neutral-50 dark:hover:bg-neutral-700/50 flex justify-between items-center gap-2">
                                <span className="text-sm text-neutral-700 dark:text-neutral-200 truncate">{c.name}</span>
                                <span className="text-xs text-neutral-400 flex-shrink-0">{t('clean.products_n', { n: c.products })}</span>
                            </button>
                        ))}
                    </div>
                </div>
            </Modal>

            <ConfirmationModal
                isOpen={!!preview}
                onClose={() => setPreview(null)}
                onConfirm={confirmApply}
                title={t('clean.preview.title')}
                confirmButtonText={t('clean.preview.confirm')}
                message={preview ? (
                    <div className="space-y-2 text-left">
                        {preview.renamedCount > 0 && <p>{t('clean.preview.rename', { n: preview.renamedCount })}</p>}
                        {preview.mergedCount > 0 && <p>{t('clean.preview.merge', { n: preview.mergedCount })}</p>}
                        {preview.conflictCount > 0 && (
                            <div className="flex gap-2 p-3 rounded-md bg-amber-50 dark:bg-amber-900/20 border border-amber-300 dark:border-amber-700">
                                <ExclamationTriangleIcon className="w-5 h-5 text-amber-600 dark:text-amber-400 flex-shrink-0" />
                                <div className="text-sm">
                                    <p className="text-amber-800 dark:text-amber-200">{t('clean.preview.conflict', { n: preview.conflictCount })}</p>
                                    <ul className="mt-1 list-disc list-inside text-xs text-amber-700 dark:text-amber-300">
                                        {preview.conflicts.slice(0, 6).map(c => (
                                            <li key={c.id}>{c.from} → {c.to}</li>
                                        ))}
                                    </ul>
                                </div>
                            </div>
                        )}
                        {preview.failedCount > 0 && (
                            <p className="text-red-600 dark:text-red-400">{t('clean.preview.failed', { n: preview.failedCount })}</p>
                        )}
                        <p className="text-xs text-neutral-500 dark:text-neutral-400">{t('clean.preview.note')}</p>
                    </div>
                ) : ''}
            />
        </div>
    );
};
