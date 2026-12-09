import React, { useEffect, useMemo, useState } from 'react';
import { Modal, ConfirmationModal } from '../../components/Modal';
import { BUTTON_PRIMARY_SM_CLASSES, BUTTON_SECONDARY_SM_CLASSES, BUTTON_CLOSE_SM_CLASSES } from '../../constants';
import { productsService, type ProductReportRow, type ProductReportType } from '../../services/products';
import { ApiError } from '../../services/api';
import { toast } from '../../hooks/useToast';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { DeleteIcon } from '../../components/icons';
import { exportToPDF, exportToExcel, type ExportColumn } from '../../utils/reportExport';
import { useTranslation } from '../../contexts/GlobalSettingsContext';
import { formatNumber } from '../../utils/numberFormat';

interface ProductReportsModalProps {
    isOpen: boolean;
    onClose: () => void;
    /** Se llama tras borrar productos, para refrescar la lista. */
    onProductsDeleted?: () => void;
}

const REPORTS: { id: ProductReportType; label: string; hint: string }[] = [
    { id: 'top-sold', label: '🔥 Más vendidos', hint: 'Los productos con mayor cantidad vendida.' },
    { id: 'least-sold', label: '🐢 Menos vendidos', hint: 'Productos que sí se vendieron, pero muy poco.' },
    { id: 'no-sales', label: '🚫 Sin ventas', hint: 'Productos que nunca se han vendido.' },
    { id: 'oldest-sale', label: '🕰️ Venta más lejana', hint: 'Productos cuya última venta fue hace más tiempo.' },
    { id: 'top-profit', label: '💰 Mayor ganancia', hint: 'Productos que más ganancia han generado (ingreso − costo).' },
    { id: 'unused', label: '🧹 Análisis: posibles sin uso', hint: 'Productos sin ventas recientes (o que nunca se vendieron). Revisa la columna "Última venta" para decidir cuáles eliminar.' },
];

const money = (n: number | null | undefined) => `$${formatNumber((n ?? 0))}`;
const dateStr = (d: string | null) => (d ? new Date(d).toLocaleDateString() : '—');

// Etiqueta sin emoji (para el título del PDF/Excel y el nombre del archivo).
const plainLabel = (id: ProductReportType) =>
    (REPORTS.find(r => r.id === id)?.label || 'Reporte').replace(/^[^\p{L}]+/u, '').trim();

// Columnas del export (mismo orden que la tabla en pantalla, sin la casilla de selección).
const EXPORT_COLUMNS: ExportColumn[] = [
    { header: 'Producto', key: 'producto' },
    { header: 'Vendidos', key: 'vendidos' },
    { header: 'Ingresos', key: 'ingresos' },
    { header: 'Ganancia', key: 'ganancia' },
    { header: 'Última venta', key: 'ultimaVenta' },
    { header: 'Creado', key: 'creado' },
];

// Aplana las filas del reporte a texto ya formateado (igual que se ve en pantalla).
const toExportRows = (rows: ProductReportRow[]) =>
    rows.map(r => ({
        producto: r.isActive ? r.name : `${r.name} (Inactivo)`,
        vendidos: r.qtySold,
        ingresos: money(r.revenue),
        ganancia: money(r.profit),
        ultimaVenta: dateStr(r.lastSale),
        creado: dateStr(r.createdAt),
    }));

export const ProductReportsModal: React.FC<ProductReportsModalProps> = ({ isOpen, onClose, onProductsDeleted }) => {
    const { t } = useTranslation();
    const [active, setActive] = useState<ProductReportType>('top-sold');
    const [rows, setRows] = useState<ProductReportRow[]>([]);
    const [loading, setLoading] = useState(false);
    const [selected, setSelected] = useState<Set<string>>(new Set());
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [confirmReset, setConfirmReset] = useState(false);
    const [resetting, setResetting] = useState(false);
    // Umbral configurable para "posibles sin uso": productos sin vender en los últimos N días
    // (o que nunca se vendieron). Default 365 = un año sin ventas.
    const [unusedDays, setUnusedDays] = useState(365);

    const isUnused = active === 'unused';

    useEffect(() => {
        if (!isOpen) return;
        let cancelled = false;
        setLoading(true);
        setSelected(new Set());
        // Debounce corto: evita refetch en cada tecla del umbral de días y en cambios rápidos de pestaña.
        const timer = setTimeout(() => {
            productsService.getReports(active, active === 'unused' ? unusedDays : undefined)
                .then(data => { if (!cancelled) setRows(data); })
                .catch(err => { if (!cancelled && err instanceof ApiError) toast.error(err.message); })
                .finally(() => { if (!cancelled) setLoading(false); });
        }, 250);
        return () => { cancelled = true; clearTimeout(timer); };
    }, [isOpen, active, unusedDays]);

    const allSelected = rows.length > 0 && selected.size === rows.length;
    const toggleAll = () => setSelected(allSelected ? new Set() : new Set(rows.map(r => r.id)));
    const toggleOne = (id: string) => setSelected(prev => {
        const next = new Set(prev);
        next.has(id) ? next.delete(id) : next.add(id);
        return next;
    });

    const handleDelete = async () => {
        setConfirmDelete(false);
        if (selected.size === 0) return;
        setDeleting(true);
        try {
            const res = await productsService.bulkDelete(Array.from(selected));
            let msg = t('pmx.report.deleted_count', { n: res.deleted });
            if (res.skippedCount > 0) msg += ' ' + t('pmx.report.skipped_count', { n: res.skippedCount });
            toast.success(msg);
            setRows(prev => prev.filter(r => !selected.has(r.id) || res.skipped.some(s => s.id === r.id)));
            setSelected(new Set());
            onProductsDeleted?.();
        } catch (err) {
            toast.error(err instanceof ApiError ? err.message : t('pmx.report.delete_error'));
        } finally {
            setDeleting(false);
        }
    };

    const currentHint = useMemo(() => REPORTS.find(r => r.id === active)?.hint, [active]);

    // Reinicia los contadores heredados (soldQty/receivedQty/...) que una importación llenó con
    // valores incorrectos (p.ej. el ID de WooCommerce). Corre directo contra la BD de producción.
    const handleResetCounters = async () => {
        setConfirmReset(false);
        setResetting(true);
        try {
            const res = await productsService.resetLegacyCounters();
            toast.success(t('pmx.report.reset_done', { n: res.updated }));
            // Recargar el reporte actual para reflejar los valores corregidos.
            const data = await productsService.getReports(active, active === 'unused' ? unusedDays : undefined);
            setRows(data);
        } catch (err) {
            toast.error(err instanceof ApiError ? err.message : t('pmx.report.reset_error'));
        } finally {
            setResetting(false);
        }
    };
    const exportTitle = useMemo(() => `${t('pmx.report.title')} — ${plainLabel(active)}`, [active, t]);

    return (
        <Modal isOpen={isOpen} onClose={onClose} title={t('pmx.report.title')} size="6xl">
            {/* Pestañas */}
            <div className="flex gap-1 flex-wrap border-b border-neutral-200 dark:border-neutral-700 mb-3 pb-2">
                {REPORTS.map(r => (
                    <button
                        key={r.id}
                        type="button"
                        onClick={() => setActive(r.id)}
                        className={`px-3 py-1.5 text-sm rounded-md whitespace-nowrap ${active === r.id ? 'bg-primary text-white' : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700'}`}
                    >
                        {r.label}
                    </button>
                ))}
            </div>

            <div className="flex items-start justify-between gap-3 mb-3">
                <p className="text-xs text-neutral-500 dark:text-neutral-400">{currentHint}</p>
                <div className="flex gap-2 flex-shrink-0">
                    <button
                        type="button"
                        onClick={() => exportToPDF(exportTitle, EXPORT_COLUMNS, toExportRows(rows))}
                        disabled={loading || rows.length === 0}
                        className={`${BUTTON_SECONDARY_SM_CLASSES} disabled:opacity-40`}
                        title={t('pmx.report.download_pdf')}
                    >
                        📄 PDF
                    </button>
                    <button
                        type="button"
                        onClick={() => exportToExcel(exportTitle, EXPORT_COLUMNS, toExportRows(rows))}
                        disabled={loading || rows.length === 0}
                        className={`${BUTTON_SECONDARY_SM_CLASSES} disabled:opacity-40`}
                        title={t('pmx.report.download_excel')}
                    >
                        📊 Excel
                    </button>
                    <button
                        type="button"
                        onClick={() => setConfirmReset(true)}
                        disabled={resetting}
                        className={`${BUTTON_SECONDARY_SM_CLASSES} disabled:opacity-40`}
                        title={t('pmx.report.reset_hint')}
                    >
                        {resetting ? '…' : `♻️ ${t('pmx.report.reset_btn')}`}
                    </button>
                </div>
            </div>

            {/* Barra de acción para el análisis (borrar) */}
            {isUnused && (
                <div className="flex items-center justify-between mb-2 gap-2 flex-wrap">
                    <div className="flex items-center gap-3 flex-wrap">
                        <label className="flex items-center gap-2 text-sm">
                            <input type="checkbox" checked={allSelected} onChange={toggleAll} className="h-4 w-4" />
                            {t('pmx.report.select_all', { n: selected.size, total: rows.length })}
                        </label>
                        <label className="flex items-center gap-1.5 text-sm text-neutral-600 dark:text-neutral-300">
                            {t('pmx.report.unsold_since')}
                            <input
                                type="number"
                                min={1}
                                value={unusedDays}
                                onChange={e => setUnusedDays(Math.max(1, Number(e.target.value) || 1))}
                                className="w-20 px-2 py-1 text-sm border border-neutral-300 dark:border-neutral-600 rounded-md bg-white dark:bg-neutral-700"
                            />
                            {t('pmx.report.days')}
                            <span className="text-xs text-neutral-400">{t('pmx.report.days_hint')}</span>
                        </label>
                    </div>
                    <button
                        type="button"
                        onClick={() => setConfirmDelete(true)}
                        disabled={selected.size === 0 || deleting}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-md bg-red-600 text-white text-sm font-medium hover:bg-red-700 disabled:opacity-50"
                    >
                        <DeleteIcon className="w-4 h-4" /> {deleting ? t('pmx.report.deleting') : t('pmx.report.delete_selected', { n: selected.size })}
                    </button>
                </div>
            )}

            {loading ? (
                <LoadingSkeleton variant="table" rows={6} />
            ) : rows.length === 0 ? (
                <p className="text-center text-neutral-500 py-8">{t('pmx.report.no_data')}</p>
            ) : (
                <div className="max-h-[55vh] overflow-y-auto border rounded-md dark:border-neutral-700">
                    <table className="min-w-full text-sm">
                        <thead className="bg-neutral-100 dark:bg-neutral-900 sticky top-0">
                            <tr>
                                {isUnused && <th className="p-2 w-10"></th>}
                                <th className="text-left p-2">{t('pmx.report.col_product')}</th>
                                <th className="text-right p-2">{t('pmx.report.col_sold')}</th>
                                <th className="text-right p-2">{t('pmx.report.col_revenue')}</th>
                                <th className="text-right p-2">{t('pmx.report.col_profit')}</th>
                                <th className="text-left p-2">{t('pmx.report.col_last_sale')}</th>
                                <th className="text-left p-2">{t('pmx.report.col_created')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">
                            {rows.map(r => (
                                <tr key={r.id} className={`hover:bg-neutral-50 dark:hover:bg-neutral-700/30 ${selected.has(r.id) ? 'bg-primary/5' : ''}`}>
                                    {isUnused && (
                                        <td className="p-2 text-center">
                                            <input type="checkbox" checked={selected.has(r.id)} onChange={() => toggleOne(r.id)} className="h-4 w-4" />
                                        </td>
                                    )}
                                    <td className="p-2 font-medium">
                                        {r.name}
                                        {!r.isActive && <span className="ml-2 text-[10px] px-1 rounded bg-neutral-200 dark:bg-neutral-600 text-neutral-600 dark:text-neutral-300">{t('pmx.report.inactive')}</span>}
                                    </td>
                                    <td className="p-2 text-right">{r.qtySold}</td>
                                    <td className="p-2 text-right">{money(r.revenue)}</td>
                                    <td className={`p-2 text-right ${r.profit >= 0 ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>{money(r.profit)}</td>
                                    <td className="p-2">{dateStr(r.lastSale)}</td>
                                    <td className="p-2">{dateStr(r.createdAt)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            <div className="flex justify-end pt-3">
                <button type="button" onClick={onClose} className={BUTTON_CLOSE_SM_CLASSES}>{t('pmx.common.close')}</button>
            </div>

            <ConfirmationModal
                isOpen={confirmDelete}
                onClose={() => setConfirmDelete(false)}
                onConfirm={handleDelete}
                title={t('pmx.report.confirm_delete_title')}
                message={t('pmx.report.confirm_delete_msg', { n: selected.size })}
                confirmButtonText={t('pmx.common.yes_delete')}
            />

            <ConfirmationModal
                isOpen={confirmReset}
                onClose={() => setConfirmReset(false)}
                onConfirm={handleResetCounters}
                title={t('pmx.report.reset_confirm_title')}
                message={t('pmx.report.reset_confirm_msg')}
                confirmButtonText={t('pmx.report.reset_confirm_yes')}
            />
        </Modal>
    );
};
