import React, { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../../services/api';
import { useData } from '../../contexts/DataContext';
import { ConfirmationModal } from '../Modal';
import { TrashIconMini } from '../icons';
import { inputFormStyle, BUTTON_SECONDARY_SM_CLASSES } from '../../constants';
import { formatDate } from '../../utils/dateFormat';
import { toast } from '../../hooks/useToast';
import { formatNumber } from '../../utils/numberFormat';

/** Fila de "Información de distribuidores" (GET /products/:id/suppliers). id null = solo historial. */
type Row = {
    id: string | null;
    supplierId: string;
    supplierName: string;
    code: string | null;
    lastCost: number | null;
    lastDate: string | null;
    invoices: string[];
    receptions: number;
};

const money = (n: number | null) => (n == null ? '—' : `$${formatNumber(Number(n))}`);

/**
 * "Información de distribuidores" del producto: cada suplidor con SU código, el último costo, la
 * fecha y las facturas. Con ese código la lectura de facturas reconoce el producto. Se llena sola
 * al recibir mercancía; aquí se puede añadir, corregir el código o quitar un distribuidor.
 */
export const ProductSuppliersPanel: React.FC<{ productId?: string | null; canEdit: boolean }> = ({ productId, canEdit }) => {
    const { suppliers } = useData();
    const [rows, setRows] = useState<Row[]>([]);
    const [loading, setLoading] = useState(false);
    const [newSupplier, setNewSupplier] = useState('');
    const [newCode, setNewCode] = useState('');
    const [saving, setSaving] = useState(false);
    const [editing, setEditing] = useState<{ key: string; code: string } | null>(null);
    const [toDelete, setToDelete] = useState<Row | null>(null);

    const load = useCallback(async () => {
        if (!productId) return;
        setLoading(true);
        try {
            setRows(await api.get<Row[]>(`/products/${productId}/suppliers`));
        } catch {
            setRows([]);
        } finally {
            setLoading(false);
        }
    }, [productId]);
    useEffect(() => { load(); }, [load]);

    const save = async (supplierId: string, code: string) => {
        if (!productId) return;
        setSaving(true);
        try {
            await api.post(`/products/${productId}/suppliers`, { supplierId, code: code.trim() || null });
            await load();
            return true;
        } catch (e) {
            toast.error(e instanceof ApiError ? e.message : 'No se pudo guardar el distribuidor.');
            return false;
        } finally {
            setSaving(false);
        }
    };

    const add = async () => {
        if (!newSupplier) { toast.error('Escoge el distribuidor.'); return; }
        if (await save(newSupplier, newCode)) { setNewSupplier(''); setNewCode(''); }
    };

    const saveEdit = async (r: Row) => {
        if (!editing) return;
        if (await save(r.supplierId, editing.code)) setEditing(null);
    };

    const confirmDelete = async () => {
        const r = toDelete;
        setToDelete(null);
        if (!r?.id || !productId) return;
        try {
            await api.delete(`/products/${productId}/suppliers/${r.id}`);
            await load();
        } catch (e) {
            toast.error(e instanceof ApiError ? e.message : 'No se pudo quitar el distribuidor.');
        }
    };

    if (!productId) {
        return (
            <div>
                <label className="block text-sm font-medium">Información de distribuidores</label>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">Guarda el producto para añadir sus distribuidores y el código que cada uno usa en sus facturas.</p>
            </div>
        );
    }

    const listed = new Set(rows.filter(r => r.id).map(r => r.supplierId));

    return (
        <div>
            <label className="block text-sm font-medium">Información de distribuidores</label>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-2">
                El código que cada distribuidor usa en su factura. Al recibir mercancía, Ppazi reconoce el producto por ese código y actualiza el costo y la fecha.
            </p>
            <div className="border border-neutral-200 dark:border-neutral-700 rounded-md overflow-x-auto">
                <table className="w-full text-sm">
                    <thead className="bg-neutral-50 dark:bg-neutral-800/60 text-xs text-neutral-500 dark:text-neutral-400">
                        <tr>
                            <th className="text-left px-3 py-2 font-medium">Distribuidor</th>
                            <th className="text-right px-3 py-2 font-medium">Costo</th>
                            <th className="text-left px-3 py-2 font-medium">Fecha</th>
                            <th className="text-left px-3 py-2 font-medium">Código</th>
                            <th className="text-left px-3 py-2 font-medium">Facturas</th>
                            {canEdit && <th className="px-2 py-2" />}
                        </tr>
                    </thead>
                    <tbody>
                        {loading && rows.length === 0 && (
                            <tr><td colSpan={6} className="px-3 py-3 text-center text-neutral-500">Cargando…</td></tr>
                        )}
                        {!loading && rows.length === 0 && (
                            <tr><td colSpan={6} className="px-3 py-3 text-center text-neutral-500">Aún no hay distribuidores. Se añaden solos al recibir mercancía, o agrégalos abajo.</td></tr>
                        )}
                        {rows.map(r => {
                            const key = r.id || `h-${r.supplierId}`;
                            const isEditing = editing?.key === key;
                            return (
                                <tr key={key} className="border-t border-neutral-100 dark:border-neutral-700/60">
                                    <td className="px-3 py-2 font-medium text-neutral-800 dark:text-neutral-100">{r.supplierName}</td>
                                    <td className="px-3 py-2 text-right tabular-nums text-red-600 dark:text-red-400">{money(r.lastCost)}</td>
                                    <td className="px-3 py-2 whitespace-nowrap">{r.lastDate ? formatDate(r.lastDate) : '—'}</td>
                                    <td className="px-3 py-2">
                                        {isEditing ? (
                                            <div className="flex gap-1">
                                                <input
                                                    autoFocus
                                                    value={editing!.code}
                                                    onChange={e => setEditing({ key, code: e.target.value })}
                                                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); saveEdit(r); } if (e.key === 'Escape') setEditing(null); }}
                                                    className={`${inputFormStyle} !py-1 w-36`}
                                                    placeholder="Código del distribuidor"
                                                />
                                                <button type="button" disabled={saving} onClick={() => saveEdit(r)} className={`${BUTTON_SECONDARY_SM_CLASSES} !py-1 !text-xs`}>Guardar</button>
                                            </div>
                                        ) : canEdit ? (
                                            <button type="button" onClick={() => setEditing({ key, code: r.code || '' })} className="font-mono text-left hover:underline" title="Cambiar el código">
                                                {r.code || <span className="text-amber-600 dark:text-amber-400 font-sans text-xs">Añadir código</span>}
                                            </button>
                                        ) : (
                                            <span className="font-mono">{r.code || '—'}</span>
                                        )}
                                    </td>
                                    <td className="px-3 py-2 text-xs text-neutral-600 dark:text-neutral-300">{r.invoices.length ? r.invoices.join(', ') : '—'}</td>
                                    {canEdit && (
                                        <td className="px-2 py-2 text-right">
                                            {r.id && (
                                                <button type="button" onClick={() => setToDelete(r)} className="text-red-500 hover:text-red-700 p-1" title="Quitar distribuidor">
                                                    <TrashIconMini className="w-4 h-4" />
                                                </button>
                                            )}
                                        </td>
                                    )}
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
            {canEdit && (
                <div className="flex flex-wrap gap-2 mt-2">
                    <select value={newSupplier} onChange={e => setNewSupplier(e.target.value)} className={`${inputFormStyle} flex-1 min-w-[10rem]`}>
                        <option value="">Distribuidor…</option>
                        {suppliers.filter(s => !listed.has(s.id)).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                    <input
                        value={newCode}
                        onChange={e => setNewCode(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
                        className={`${inputFormStyle} flex-1 min-w-[10rem]`}
                        placeholder="Código en su factura"
                    />
                    <button type="button" disabled={saving} onClick={add} className={BUTTON_SECONDARY_SM_CLASSES}>Agregar</button>
                </div>
            )}
            <ConfirmationModal
                isOpen={!!toDelete}
                onClose={() => setToDelete(null)}
                onConfirm={confirmDelete}
                title="Quitar distribuidor"
                message={toDelete ? `¿Quitar a "${toDelete.supplierName}" de los distribuidores de este producto? Sus órdenes y facturas no se borran.` : ''}
                confirmButtonText="Quitar"
            />
        </div>
    );
};
