import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, ConfirmationModal } from '../Modal';
import { useData } from '../../contexts/DataContext';
import { useAuth } from '../../contexts/AuthContext';
import { inputFormStyle, BUTTON_PRIMARY_SM_CLASSES, BUTTON_SECONDARY_SM_CLASSES, ADMIN_USER_ID } from '../../constants';
import { supplierOrdersService, type SupplierOrderRecord, type DirectReceptionScanResult } from '../../services/supplierOrders';
import { ApiError } from '../../services/api';
import { toast } from '../../hooks/useToast';
import { usePermissions } from '../../hooks/usePermissions';
import { ExclamationTriangleIcon, DocumentArrowUpIcon, TrashIconMini } from '../icons';
import { SelectWithCreate } from '../ui/SelectWithCreate';
import { SupplierFormModal } from '../../pages/ecommerce/SupplierFormModal';
import { ProductFormModal } from '../../pages/pm/ProductFormModal';
import { SupplierProductPicker, toPickedProduct, type PickedProduct } from './SupplierProductPicker';
import type { SupplierOrder } from '../../types';
import { formatNumber } from '../../utils/numberFormat';

interface Props {
    isOpen: boolean;
    onClose: () => void;
    onReceived?: (order: SupplierOrderRecord) => void;
}

type Line = { key: string; productId: string; name: string; quantity: string; unitCost: string; supplierCode?: string; isService?: boolean; matchedBy?: 'code' | 'name' | null };
type Pending = { key: string; code: string | null; description: string | null; quantity: number; unitCost: number | null };

const SCAN_MAX_BYTES = 10 * 1024 * 1024;
const today = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
let seq = 0;
const newKey = () => `l${Date.now()}_${seq++}`;
const num = (s: string) => { const n = Number(s); return Number.isFinite(n) ? n : 0; };
const money = (n: number) => `$${formatNumber(n)}`;

/**
 * Recibir mercancía SIN orden previa: se escoge el suplidor y la sucursal, se entran los productos
 * (búsqueda, lector de código de barras o leyendo la factura con IA) y al aceptar el inventario sube.
 * El total queda como cuenta por pagar al suplidor.
 */
export const DirectReceptionModal: React.FC<Props> = ({ isOpen, onClose, onReceived }) => {
    const { suppliers, branches, setSupplierOrders } = useData();
    const { currentUser } = useAuth();
    const { can } = usePermissions();
    const activeBranches = useMemo(() => branches.filter(b => b.isActive), [branches]);

    const [supplierId, setSupplierId] = useState('');
    const [branchId, setBranchId] = useState('');
    const [invoiceNumber, setInvoiceNumber] = useState('');
    const [invoiceDate, setInvoiceDate] = useState(today());
    const [notes, setNotes] = useState('');
    const [lines, setLines] = useState<Line[]>([]);
    const [pending, setPending] = useState<Pending[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const [dupMessage, setDupMessage] = useState<string | null>(null);
    const [confirmDiscard, setConfirmDiscard] = useState(false);
    const [showCreateSupplier, setShowCreateSupplier] = useState(false);
    /** Crear producto: desde el buscador (sin renglón) o para un renglón de la factura no encontrado. */
    const [productModal, setProductModal] = useState<{ open: boolean; initialName: string; pendingKey?: string }>({ open: false, initialName: '' });

    // Renglón que se está agregando a mano.
    const [cur, setCur] = useState<PickedProduct | null>(null);
    const [curQty, setCurQty] = useState('1');
    const [curCost, setCurCost] = useState('');
    const pickerRef = useRef<HTMLInputElement>(null);

    // Lectura de la factura.
    const [scanning, setScanning] = useState(false);
    const [scanError, setScanError] = useState<string | null>(null);
    const [scanInfo, setScanInfo] = useState<DirectReceptionScanResult | null>(null);
    const fileRef = useRef<HTMLInputElement>(null);
    const scanReqRef = useRef(0);

    useEffect(() => {
        if (!isOpen) return;
        setSupplierId(''); setInvoiceNumber(''); setInvoiceDate(today()); setNotes('');
        setLines([]); setPending([]); setError(null); setDupMessage(null);
        setCur(null); setCurQty('1'); setCurCost('');
        scanReqRef.current++; setScanning(false); setScanError(null); setScanInfo(null);
        setBranchId(prev => (prev && activeBranches.some(b => b.id === prev)) ? prev : (activeBranches[0]?.id || ''));
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen]);

    useEffect(() => {
        if (isOpen && !branchId && activeBranches[0]?.id) setBranchId(activeBranches[0].id);
    }, [isOpen, branchId, activeBranches]);

    const supplierOptions = useMemo(() => suppliers.map(s => ({ value: s.id, label: s.name })), [suppliers]);

    /** Agrega el producto, o suma la cantidad si ya está en la lista. */
    const addLine = (p: { id: string; name: string; isService?: boolean }, quantity: number, unitCost: number, extra?: { supplierCode?: string | null; matchedBy?: 'code' | 'name' | null; fromInvoice?: boolean }) => {
        setLines(prev => {
            const i = prev.findIndex(l => l.productId === p.id);
            if (i >= 0) {
                const next = [...prev];
                // El costo de la factura manda sobre el que se puso a mano o se sugirió.
                next[i] = { ...next[i], quantity: String(num(next[i].quantity) + quantity), supplierCode: next[i].supplierCode || extra?.supplierCode || undefined, ...(extra?.fromInvoice ? { unitCost: String(Math.round(unitCost * 10000) / 10000) } : {}) };
                return next;
            }
            return [...prev, {
                key: newKey(), productId: p.id, name: p.name, isService: p.isService,
                quantity: String(quantity), unitCost: String(Math.round(unitCost * 10000) / 10000),
                supplierCode: extra?.supplierCode || undefined, matchedBy: extra?.matchedBy ?? null,
            }];
        });
    };

    const handleAddCurrent = () => {
        if (!cur) { toast.error('Escoge un producto.'); return; }
        const q = Math.floor(num(curQty));
        if (q <= 0) { toast.error('La cantidad debe ser mayor que cero.'); return; }
        addLine(cur, q, Math.max(0, num(curCost)));
        setCur(null); setCurQty('1'); setCurCost('');
        setTimeout(() => pickerRef.current?.focus(), 0);
    };

    const updateLine = (key: string, patch: Partial<Line>) => setLines(prev => prev.map(l => l.key === key ? { ...l, ...patch } : l));
    const removeLine = (key: string) => setLines(prev => prev.filter(l => l.key !== key));

    const resolvePending = (key: string, p: { id: string; name: string; isService?: boolean; cost?: number }) => {
        const row = pending.find(r => r.key === key);
        if (!row) return;
        addLine(p, Math.max(1, Math.floor(row.quantity) || 1), row.unitCost ?? p.cost ?? 0, { supplierCode: row.code });
        setPending(prev => prev.filter(r => r.key !== key));
    };

    const handleScanFile = async (file: File | undefined) => {
        if (!file) return;
        setScanError(null);
        if (file.size > SCAN_MAX_BYTES) { setScanError('El archivo supera el límite de 10 MB.'); return; }
        const okType = file.type === 'application/pdf' || file.type.startsWith('image/') || /\.(pdf|jpe?g|png|webp|heic|heif)$/i.test(file.name);
        if (!okType) { setScanError('Formato no soportado. Sube un PDF o una foto.'); return; }
        const reqId = ++scanReqRef.current;
        setScanning(true);
        try {
            const r = await supplierOrdersService.scanDirectReception(file, supplierId || undefined);
            if (scanReqRef.current !== reqId) return;
            let added = 0;
            const unmatched: Pending[] = [];
            for (const l of r.lines) {
                if (l.product) {
                    if (l.suggestedQuantity <= 0) continue;
                    addLine(l.product, l.suggestedQuantity, l.unitCost ?? l.product.lastCost ?? 0, { supplierCode: l.code, matchedBy: l.matchedBy, fromInvoice: l.unitCost !== null });
                    added++;
                } else if (l.description || l.code) {
                    unmatched.push({ key: newKey(), code: l.code, description: l.description, quantity: l.quantity, unitCost: l.unitCost });
                }
            }
            setPending(prev => [...prev, ...unmatched]);
            if (!supplierId && r.supplierMatch) setSupplierId(r.supplierMatch.id);
            if (!invoiceNumber.trim() && r.document.number) setInvoiceNumber(r.document.number);
            if (r.document.date && /^\d{4}-\d{2}-\d{2}$/.test(r.document.date)) setInvoiceDate(r.document.date);
            setScanInfo(r);
            toast.success(`Factura leída: ${added} producto(s) agregados${unmatched.length ? `, ${unmatched.length} por identificar` : ''}.`);
        } catch (err) {
            if (scanReqRef.current !== reqId) return;
            setScanError(err instanceof ApiError && err.message ? err.message : 'No se pudo leer la factura.');
        } finally {
            if (scanReqRef.current === reqId) setScanning(false);
        }
    };

    const valid = lines.map(l => ({ ...l, q: Math.floor(num(l.quantity)), c: Math.max(0, num(l.unitCost)) }));
    const total = valid.reduce((s, l) => s + (l.q > 0 ? l.q * l.c : 0), 0);
    const units = valid.reduce((s, l) => s + Math.max(0, l.q), 0);
    const badQty = valid.some(l => l.q <= 0);
    const docTotal = scanInfo?.document.total ?? null;
    const dirty = lines.length > 0 || pending.length > 0;

    const submit = async (allowDuplicateInvoice = false) => {
        setError(null);
        if (!supplierId) { setError('Escoge el suplidor.'); return; }
        if (!branchId) { setError('Escoge la sucursal donde entra la mercancía.'); return; }
        if (lines.length === 0) { setError('Añade al menos un producto.'); return; }
        if (badQty) { setError('Hay productos con cantidad 0. Corrígela o quítalos.'); return; }
        setSubmitting(true);
        try {
            const res = await supplierOrdersService.directReceive({
                supplierId, branchId,
                invoiceNumber: invoiceNumber.trim() || undefined,
                invoiceDate: invoiceDate || undefined,
                notes: notes.trim() || undefined,
                allowDuplicateInvoice: allowDuplicateInvoice || undefined,
                items: valid.map(l => ({ productId: l.productId, quantity: l.q, unitCost: l.c, ...(l.supplierCode ? { supplierCode: l.supplierCode } : {}) })),
            });
            toast.success(res.message);
            setSupplierOrders(prev => [res.order as unknown as SupplierOrder, ...prev]);
            onReceived?.(res.order);
            onClose();
        } catch (err) {
            if (err instanceof ApiError && err.code === 'DUPLICATE_INVOICE') setDupMessage(err.message);
            else setError(err instanceof ApiError && err.message ? err.message : 'No se pudo recibir la mercancía.');
        } finally {
            setSubmitting(false);
        }
    };

    const requestClose = () => { if (dirty && !submitting) setConfirmDiscard(true); else onClose(); };

    if (!isOpen) return null;

    const footer = (
        <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-neutral-600 dark:text-neutral-300">
                {lines.length} producto(s) · {units} unidad(es) · <span className="font-semibold text-neutral-800 dark:text-neutral-100">{money(total)}</span>
            </p>
            <div className="flex gap-2">
                <button type="button" onClick={requestClose} className={BUTTON_SECONDARY_SM_CLASSES} disabled={submitting}>Cancelar</button>
                <button type="button" onClick={() => submit()} className={`${BUTTON_PRIMARY_SM_CLASSES} disabled:opacity-50`} disabled={submitting || lines.length === 0}>
                    {submitting ? 'Recibiendo…' : 'Recibir y subir inventario'}
                </button>
            </div>
        </div>
    );

    const smallInput = `${inputFormStyle} text-sm !py-1.5`;

    return (
        <>
            <Modal isOpen={isOpen} onClose={onClose} isDirty={dirty && !submitting} title="Recibir mercancía" size="5xl" footer={footer}>
                <div className="space-y-4">
                    {error && (
                        <div className="p-3 rounded-md bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-700/50 flex items-center text-red-700 dark:text-red-300 text-sm">
                            <ExclamationTriangleIcon className="w-5 h-5 mr-2 flex-shrink-0" />{error}
                        </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <SelectWithCreate
                            id="dr-supplier"
                            label="Suplidor"
                            value={supplierId}
                            onChange={setSupplierId}
                            options={supplierOptions}
                            onCreateClick={can('suppliers.manage') ? () => setShowCreateSupplier(true) : undefined}
                            required
                            placeholder="Escoge el suplidor"
                            emptyHint="Aún no hay suplidores. Créalo con el +."
                            createTitle="Crear suplidor"
                        />
                        <div>
                            <label htmlFor="dr-branch" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">Sucursal donde entra</label>
                            <select id="dr-branch" value={branchId} onChange={e => setBranchId(e.target.value)} className={inputFormStyle}>
                                <option value="">Escoge la sucursal</option>
                                {activeBranches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                            </select>
                        </div>
                        <div>
                            <label htmlFor="dr-inv" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">Número de factura del suplidor</label>
                            <input id="dr-inv" value={invoiceNumber} onChange={e => setInvoiceNumber(e.target.value)} maxLength={80} placeholder="Opcional" className={inputFormStyle} />
                        </div>
                        <div>
                            <label htmlFor="dr-date" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">Fecha de la factura</label>
                            <input id="dr-date" type="date" value={invoiceDate} onChange={e => setInvoiceDate(e.target.value)} className={inputFormStyle} />
                        </div>
                    </div>

                    {/* Lectura de la factura con IA */}
                    <div className="p-3 rounded-md border border-dashed border-neutral-300 dark:border-neutral-600 flex flex-wrap items-center justify-between gap-3">
                        <div className="text-sm">
                            <p className="font-medium">¿Tienes la factura? Súbela y la leemos por ti.</p>
                            <p className="text-xs text-neutral-500 dark:text-neutral-400">PDF o foto, hasta 10 MB. Los productos se agregan a la lista para que los revises antes de aceptar.</p>
                        </div>
                        <div>
                            <input ref={fileRef} type="file" accept="application/pdf,image/*,.heic,.heif" className="hidden"
                                onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; handleScanFile(f); }} />
                            <button type="button" onClick={() => fileRef.current?.click()} disabled={scanning} className={`${BUTTON_SECONDARY_SM_CLASSES} inline-flex items-center gap-1.5`}>
                                <DocumentArrowUpIcon className="w-4 h-4" />{scanning ? 'Leyendo la factura…' : 'Subir factura'}
                            </button>
                        </div>
                        {scanError && <p className="w-full text-sm text-red-600 dark:text-red-400">{scanError}</p>}
                        {scanInfo && scanInfo.warnings.length > 0 && (
                            <ul className="w-full text-xs text-amber-700 dark:text-amber-300 list-disc pl-5 space-y-0.5">
                                {scanInfo.warnings.map((w, i) => <li key={i}>{w}</li>)}
                            </ul>
                        )}
                    </div>

                    {/* Renglones de la factura que no se encontraron en el catálogo */}
                    {pending.length > 0 && (
                        <div className="rounded-md border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-900/20 p-3 space-y-2">
                            <p className="text-sm font-medium text-amber-800 dark:text-amber-200">Por identificar ({pending.length}): escoge el producto de tu catálogo o créalo.</p>
                            {pending.map(r => (
                                <div key={r.key} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center bg-white dark:bg-neutral-800 rounded p-2">
                                    <div className="md:col-span-4 text-sm min-w-0">
                                        <p className="truncate font-medium" translate="no">{r.description || '(sin descripción)'}</p>
                                        <p className="text-xs text-neutral-500 dark:text-neutral-400">
                                            {r.code ? `Código ${r.code} · ` : ''}Cant. {r.quantity}{r.unitCost !== null ? ` · ${money(r.unitCost)} c/u` : ''}
                                        </p>
                                    </div>
                                    <div className="md:col-span-5">
                                        <SupplierProductPicker value="" selectedName="" placeholder="Buscar en el catálogo"
                                            onSelect={p => { if (p) resolvePending(r.key, p); }} className={smallInput + ' w-full'} />
                                    </div>
                                    <div className="md:col-span-3 flex gap-2 justify-end">
                                        {can('products.create') && (
                                            <button type="button" onClick={() => setProductModal({ open: true, initialName: r.description || '', pendingKey: r.key })} className={`${BUTTON_SECONDARY_SM_CLASSES} !py-1 !text-xs`}>Crear producto</button>
                                        )}
                                        <button type="button" onClick={() => setPending(prev => prev.filter(x => x.key !== r.key))} className="text-xs text-neutral-500 hover:underline">Ignorar</button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}

                    {/* Agregar a mano o con el lector */}
                    <fieldset className="border dark:border-neutral-600 p-3 rounded">
                        <legend className="text-sm font-medium px-1 text-neutral-700 dark:text-neutral-300">Productos recibidos</legend>
                        <div className="grid grid-cols-1 md:grid-cols-12 gap-2 mb-3 items-end">
                            <div className="md:col-span-6">
                                <label className="text-sm font-medium text-neutral-600 dark:text-neutral-400">Producto</label>
                                <SupplierProductPicker
                                    inputRef={pickerRef}
                                    value={cur?.id || ''}
                                    selectedName={cur?.name || ''}
                                    placeholder="Escanea el código o busca por nombre"
                                    onSelect={p => { setCur(p); if (p) setCurCost(prev => prev || String(p.cost || 0)); }}
                                    onExactCode={p => { addLine(p, 1, p.cost); toast.success(`+1 ${p.name}`); }}
                                    className={smallInput + ' w-full'}
                                />
                            </div>
                            <div className="md:col-span-2">
                                <label className="text-sm font-medium text-neutral-600 dark:text-neutral-400">Cantidad</label>
                                <input type="number" min="1" step="1" value={curQty} onChange={e => setCurQty(e.target.value)} className={smallInput} />
                            </div>
                            <div className="md:col-span-2">
                                <label className="text-sm font-medium text-neutral-600 dark:text-neutral-400">Costo c/u</label>
                                <input type="number" min="0" step="0.01" value={curCost} onChange={e => setCurCost(e.target.value)} className={smallInput} />
                            </div>
                            <div className="md:col-span-2 flex gap-2">
                                <button type="button" onClick={handleAddCurrent} className={`${BUTTON_SECONDARY_SM_CLASSES} !text-sm flex-1`}>Añadir</button>
                            </div>
                        </div>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-3">
                            Con el lector de código de barras: escanea y cada lectura suma 1 a la lista.
                            {can('products.create') && <> ¿No existe? <button type="button" className="text-primary hover:underline" onClick={() => setProductModal({ open: true, initialName: '' })}>Crear producto nuevo</button>.</>}
                        </p>

                        {lines.length === 0 ? (
                            <p className="text-sm text-neutral-500 dark:text-neutral-400 text-center py-6">Todavía no hay productos en esta recepción.</p>
                        ) : (
                            <div className="max-h-80 overflow-y-auto border dark:border-neutral-600 rounded">
                                <table className="min-w-full text-sm">
                                    <thead className="bg-neutral-50 dark:bg-neutral-900 sticky top-0 z-10">
                                        <tr>
                                            <th className="px-2 py-1 text-left">Producto</th>
                                            <th className="px-2 py-1 text-right w-28">Cantidad</th>
                                            <th className="px-2 py-1 text-right w-32">Costo c/u</th>
                                            <th className="px-2 py-1 text-right w-28">Subtotal</th>
                                            <th className="px-1 py-1 w-8"></th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y dark:divide-neutral-600">
                                        {valid.map(l => (
                                            <tr key={l.key}>
                                                <td className="px-2 py-1">
                                                    <span translate="no">{l.name}</span>
                                                    {l.matchedBy === 'name' && <span className="ml-2 text-[11px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">verificar</span>}
                                                    {l.isService && <span className="ml-2 text-[11px] text-neutral-500">servicio: no suma inventario</span>}
                                                </td>
                                                <td className="px-2 py-1">
                                                    <input type="number" min="1" step="1" value={l.quantity} onChange={e => updateLine(l.key, { quantity: e.target.value })}
                                                        className={`${smallInput} text-right ${l.q <= 0 ? '!border-red-500' : ''}`} aria-label={`Cantidad de ${l.name}`} />
                                                </td>
                                                <td className="px-2 py-1">
                                                    <input type="number" min="0" step="0.01" value={l.unitCost} onChange={e => updateLine(l.key, { unitCost: e.target.value })}
                                                        className={`${smallInput} text-right`} aria-label={`Costo de ${l.name}`} />
                                                </td>
                                                <td className="px-2 py-1 text-right">{money(Math.max(0, l.q) * l.c)}</td>
                                                <td className="px-1 py-1 text-center">
                                                    <button type="button" onClick={() => removeLine(l.key)} className="text-red-500 hover:text-red-700 dark:text-red-400 p-0.5" aria-label={`Quitar ${l.name}`}><TrashIconMini /></button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                        <div className="mt-3 text-right">
                            <p className="font-semibold text-lg text-neutral-800 dark:text-neutral-100">Total: {money(total)}</p>
                            {docTotal !== null && Math.abs(docTotal - total) > 0.01 && (
                                <p className="text-xs text-amber-700 dark:text-amber-300">La factura dice {money(docTotal)}; puede incluir impuestos o flete.</p>
                            )}
                        </div>
                    </fieldset>

                    <div>
                        <label htmlFor="dr-notes" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">Notas (opcional)</label>
                        <input id="dr-notes" value={notes} onChange={e => setNotes(e.target.value)} maxLength={500} className={inputFormStyle} placeholder="Ej.: llegó una caja abierta" />
                    </div>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                        Al aceptar, las cantidades entran al inventario de la sucursal, se actualiza el último costo de cada producto y el total queda en Cuentas por pagar del suplidor.
                    </p>
                </div>
            </Modal>

            <ConfirmationModal
                isOpen={!!dupMessage}
                onClose={() => setDupMessage(null)}
                onConfirm={() => { setDupMessage(null); submit(true); }}
                title="Factura ya recibida"
                message={<>{dupMessage} ¿Quieres recibirla de todas formas?</>}
                confirmButtonText="Recibir de todas formas"
                cancelButtonText="Revisar"
            />
            <ConfirmationModal
                isOpen={confirmDiscard}
                onClose={() => setConfirmDiscard(false)}
                onConfirm={() => { setConfirmDiscard(false); onClose(); }}
                title="Descartar la recepción"
                message="Se perderán los productos que entraste. El inventario no ha cambiado todavía."
                confirmButtonText="Descartar"
                cancelButtonText="Seguir recibiendo"
            />
            {showCreateSupplier && (
                <SupplierFormModal
                    isOpen={showCreateSupplier}
                    supplier={null}
                    onClose={(created: any) => {
                        if (created) { setSupplierId(created.id); toast.success(`Suplidor ${created.name} creado.`); }
                        setShowCreateSupplier(false);
                    }}
                />
            )}
            {productModal.open && (
                <ProductFormModal
                    isOpen={productModal.open}
                    onClose={() => setProductModal({ open: false, initialName: '' })}
                    productToEdit={null}
                    storeOwnerIdForNewProduct={currentUser?.id || ADMIN_USER_ID}
                    initialName={productModal.initialName}
                    onCreated={(p: any) => {
                        const picked = toPickedProduct(p);
                        if (productModal.pendingKey) resolvePending(productModal.pendingKey, picked);
                        else { setCur(picked); setCurCost(String(picked.cost || 0)); }
                        setProductModal({ open: false, initialName: '' });
                    }}
                />
            )}
        </>
    );
};
