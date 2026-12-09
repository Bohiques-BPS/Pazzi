
import React, { useMemo, useState, useEffect } from 'react';
import { useData } from '../../contexts/DataContext';
import { useSearchParams } from 'react-router-dom';
import { Sale, SupplierOrder } from '../../types';
import { DataTable, TableColumn } from '../../components/DataTable';
import { PrinterIcon, ArrowDownIcon, ArrowUpIcon } from '../../components/icons';
import { useECommerceSettings } from '../../contexts/ECommerceSettingsContext';
import { useTranslation } from '../../contexts/GlobalSettingsContext';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { ReceivableEditModal } from './ReceivableEditModal';
import { SupplierOrderFormModal } from '../ecommerce/SupplierOrderFormModal';
import { ConfirmationModal } from '../../components/Modal';
import { salesService } from '../../services/sales';
import { ApiError } from '../../services/api';
import { toast } from '../../hooks/useToast';
import { TrashIconMini } from '../../components/icons';
import { BUTTON_SECONDARY_SM_CLASSES, INPUT_SM_CLASSES } from '../../constants';
import { ClientNameLink } from '../../components/ui/EntityNameLink';
import { TruckIcon } from '../../components/icons';
import { DeliverySetupModal, deliveryDefaultsFromClient } from '../../components/pos/DeliverySetupModal';
import { deliveriesService, type DeliverySummary } from '../../services/deliveries';
import { DeliveryBadge, DeliveryDetailModal } from '../../components/pos/DeliveryDetailModal';
import { usePermissions } from '../../hooks/usePermissions';
import { formatNumber } from '../../utils/numberFormat';

// Unified interface for the table
interface HistoryItem {
    id: string;
    originalId: string;
    date: string;
    entityName: string; // Client or Supplier
    type: 'Venta' | 'CxC' | 'CxP';
    total: number;
    status: string;
    isExternal: boolean;
    paymentMethod: string;
    rawObject: Sale | SupplierOrder;
}

export const POSSalesHistoryPage: React.FC = () => {
  const { t } = useTranslation();
  const { sales, setSales, supplierOrders, getProductById, getEmployeeById, getClientById, getSupplierById } = useData();
  const { getDefaultSettings } = useECommerceSettings();

  // States for Modals
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
  const [isSaleModalOpen, setIsSaleModalOpen] = useState(false);
  
  const [selectedOrder, setSelectedOrder] = useState<SupplierOrder | null>(null);
  const [isOrderModalOpen, setIsOrderModalOpen] = useState(false);

  const [saleToDelete, setSaleToDelete] = useState<Sale | null>(null);
  // Crear la entrega de una venta ya hecha (Control de Entregas).
  const { can } = usePermissions();
  const canCreateDelivery = can('deliveries.manage') || can('pos.sell');
  const [saleForDelivery, setSaleForDelivery] = useState<Sale | null>(null);
  const [savingDelivery, setSavingDelivery] = useState(false);
  // Entrega de cada venta listada (columna "Entrega" y detalle).
  const [deliveryBySale, setDeliveryBySale] = useState<Record<string, DeliverySummary>>({});
  const [deliveryOpen, setDeliveryOpen] = useState<string | null>(null);
  const [deliveriesKey, setDeliveriesKey] = useState(0);
  const [showDeleted, setShowDeleted] = useState(false);
  const [deletedSales, setDeletedSales] = useState<Sale[]>([]);

  // Elimina permanentemente una venta (revierte stock en el backend si aplica).
  const confirmDeleteSale = async () => {
    if (!saleToDelete) return;
    try {
      await salesService.remove(saleToDelete.id);
      setSales(prev => prev.filter(s => s.id !== saleToDelete.id));
      toast.success(t('posx.saleshistory.deleted_ok'));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t('posx.saleshistory.delete_error'));
    } finally {
      setSaleToDelete(null);
    }
  };

  const restoreSale = async (sale: Sale) => {
    try {
      await salesService.restore(sale.id);
      setDeletedSales(prev => prev.filter(s => s.id !== sale.id));
      toast.success(t('posx.saleshistory.restored_ok'));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t('posx.saleshistory.restore_error'));
    }
  };

  // Cargar ventas eliminadas al activar el toggle.
  useEffect(() => {
    if (!showDeleted) return;
    let alive = true;
    salesService.listDeleted()
      .then(d => { if (alive) setDeletedSales(d as Sale[]); })
      .catch(err => { if (alive && err instanceof ApiError) toast.error(err.message); });
    return () => { alive = false; };
  }, [showDeleted]);

  // ── Filtros: fecha (o rango), tipo, método de pago, estado y monto ──
  type DatePreset = '' | 'hoy' | 'ayer' | '7d' | 'mes' | 'mes_pasado' | 'dia' | 'rango';
  const [fDate, setFDate] = useState<DatePreset>('');
  const [fDay, setFDay] = useState('');
  const [fFrom, setFFrom] = useState('');
  const [fTo, setFTo] = useState('');
  const [fType, setFType] = useState('');
  const [fMethod, setFMethod] = useState('');
  const [fStatus, setFStatus] = useState('');
  const [fMin, setFMin] = useState('');
  const [fMax, setFMax] = useState('');
  const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  // Rango [desde, hasta] (fechas locales YYYY-MM-DD) del filtro de fecha; null = sin filtro.
  const dateRange = useMemo((): [string, string] | null => {
      const now = new Date();
      const day = (offset: number) => { const d = new Date(now); d.setDate(d.getDate() + offset); return ymd(d); };
      switch (fDate) {
          case 'hoy': return [day(0), day(0)];
          case 'ayer': return [day(-1), day(-1)];
          case '7d': return [day(-6), day(0)];
          case 'mes': return [ymd(new Date(now.getFullYear(), now.getMonth(), 1)), day(0)];
          case 'mes_pasado': return [ymd(new Date(now.getFullYear(), now.getMonth() - 1, 1)), ymd(new Date(now.getFullYear(), now.getMonth(), 0))];
          case 'dia': return fDay ? [fDay, fDay] : null;
          case 'rango': return (fFrom || fTo) ? [fFrom || '2000-01-01', fTo || day(0)] : null;
          default: return null;
      }
  }, [fDate, fDay, fFrom, fTo]);
  // La app trae solo las últimas 200 ventas: con un filtro de fecha se piden al servidor las de ese
  // rango, para no dejar fuera ventas más viejas.
  const [rangeSales, setRangeSales] = useState<Sale[] | null>(null);
  const [rangeLoading, setRangeLoading] = useState(false);
  const RANGE_LIMIT = 500;
  useEffect(() => {
      if (!dateRange || showDeleted) { setRangeSales(null); return; }
      let alive = true;
      setRangeLoading(true);
      const [from, to] = dateRange;
      salesService.getAll({ startDate: new Date(`${from}T00:00:00`).toISOString(), endDate: new Date(`${to}T23:59:59.999`).toISOString(), limit: RANGE_LIMIT } as any)
          .then(d => { if (alive) setRangeSales(Array.isArray(d) ? d as Sale[] : []); })
          .catch(err => { if (alive) { setRangeSales(null); if (err instanceof ApiError) toast.error(err.message); } })
          .finally(() => { if (alive) setRangeLoading(false); });
      return () => { alive = false; };
  }, [dateRange, showDeleted]);
  const clearFilters = () => { setFDate(''); setFDay(''); setFFrom(''); setFTo(''); setFType(''); setFMethod(''); setFStatus(''); setFMin(''); setFMax(''); };
  const activeFilters = [fDate, fType, fMethod, fStatus, fMin, fMax].filter(Boolean).length;

  const combinedHistory: HistoryItem[] = useMemo(() => {
      // Vista "Ver eliminados": solo ventas con borrado lógico.
      if (showDeleted) {
          return deletedSales.map(sale => {
              const client = sale.clientId ? getClientById(sale.clientId) : null;
              return {
                  id: sale.id, originalId: sale.id, date: sale.date,
                  entityName: client ? `${client.name} ${client.lastName}` : t('posx.saleshistory.walkInClient'),
                  type: (sale.paymentMethod === 'Crédito C.' || sale.paymentStatus === 'Pendiente de Pago') ? 'CxC' : 'Venta',
                  total: sale.totalAmount, status: sale.paymentStatus, isExternal: !!sale.isExternal,
                  paymentMethod: sale.paymentMethod || 'N/A', rawObject: sale,
              } as HistoryItem;
          }).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      }
      // Process Sales (Ventas & CxC)
      const salesItems: HistoryItem[] = (rangeSales ?? sales).map(sale => {
          const client = sale.clientId ? getClientById(sale.clientId) : null;
          const isCxC = sale.paymentMethod === 'Crédito C.' || sale.paymentStatus === 'Pendiente de Pago';
          
          return {
              id: sale.id,
              originalId: sale.id,
              date: sale.date,
              entityName: client ? `${client.name} ${client.lastName}` : t('posx.saleshistory.walkInClient'),
              type: isCxC ? 'CxC' : 'Venta',
              total: sale.totalAmount,
              status: sale.paymentStatus,
              isExternal: !!sale.isExternal,
              paymentMethod: sale.paymentMethod || 'N/A',
              rawObject: sale
          };
      });

      // Process Supplier Orders (CxP)
      const supplierItems: HistoryItem[] = supplierOrders.map(order => {
          const supplier = getSupplierById(order.supplierId);
          return {
              id: order.id,
              originalId: order.id,
              // orderDate llega como ISO completo: día a mediodía (no se corre por zona horaria).
              date: String(order.orderDate || '').slice(0, 10) + 'T12:00:00',
              entityName: supplier ? supplier.name : t('posx.saleshistory.unknownSupplier'),
              type: 'CxP',
              total: order.totalCost,
              status: order.paymentStatus,
              isExternal: false,
              paymentMethod: 'N/A',
              rawObject: order
          };
      });

      return [...salesItems, ...supplierItems].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [sales, rangeSales, supplierOrders, getClientById, getSupplierById, showDeleted, deletedSales]);

  // Filtro de período leído de la URL (?periodo=hoy|mes), enlazado desde el panel de administración.
  const [periodParams, setPeriodParams] = useSearchParams();
  const periodo = (periodParams.get('periodo') || '').toLowerCase();
  const periodLabel = periodo === 'hoy' ? (t('adminx.overview.sales_today') || 'Ventas de hoy')
      : periodo === 'mes' ? (t('adminx.overview.sales_month') || 'Ventas del mes')
      : '';
  const clearPeriod = () => { const n = new URLSearchParams(periodParams); n.delete('periodo'); setPeriodParams(n, { replace: true }); };
  const filteredHistory: HistoryItem[] = useMemo(() => {
      const now = new Date();
      const min = fMin !== '' ? Number(fMin) : null, max = fMax !== '' ? Number(fMax) : null;
      return combinedHistory.filter(item => {
          const d = new Date(item.date);
          const valid = !isNaN(d.getTime());
          if (periodo === 'hoy' && valid && d.toDateString() !== now.toDateString()) return false;
          if (periodo === 'mes' && valid && !(d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth())) return false;
          if (dateRange && valid) { const k = ymd(d); if (k < dateRange[0] || k > dateRange[1]) return false; }
          if (fType && item.type !== fType) return false;
          if (fMethod && item.paymentMethod !== fMethod) return false;
          if (fStatus && item.status !== fStatus) return false;
          const amt = Math.abs(Number(item.total) || 0);
          if (min != null && Number.isFinite(min) && amt < min) return false;
          if (max != null && Number.isFinite(max) && amt > max) return false;
          return true;
      });
  }, [combinedHistory, periodo, dateRange, fType, fMethod, fStatus, fMin, fMax]);
  // Opciones de los selects, tomadas de lo que hay en la lista.
  const methodOptions = useMemo(() => [...new Set(combinedHistory.map(i => i.paymentMethod).filter(m => m && m !== 'N/A'))].sort(), [combinedHistory]);
  const statusOptions = useMemo(() => [...new Set(combinedHistory.map(i => i.status).filter(Boolean))].sort(), [combinedHistory]);

  const handleTypeClick = (item: HistoryItem) => {
      if (item.type === 'CxC' || item.type === 'Venta') {
          setSelectedSale(item.rawObject as Sale);
          setIsSaleModalOpen(true);
      } else if (item.type === 'CxP') {
          setSelectedOrder(item.rawObject as SupplierOrder);
          setIsOrderModalOpen(true);
      }
  };

  const generateSaleReceiptPDF = async (sale: Sale) => {
    const doc = new jsPDF();
    const currentStoreSettings = getDefaultSettings();
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 15;
    let currentY = margin;

    if (currentStoreSettings.logoUrl && !currentStoreSettings.logoUrl.startsWith('https://picsum.photos')) {
         doc.setFontSize(10);
         doc.text("Logo ppazi (URL)", margin, currentY + 5);
         currentY += 10;
    } else {
        doc.setFontSize(18);
        doc.setTextColor(6, 182, 161);
        doc.setFont("helvetica", "bold");
        doc.text("ppazi", margin, currentY + 5);
        doc.setFont("helvetica", "normal");
        doc.setTextColor(0,0,0);
        currentY += 10;
    }
    
    doc.setFontSize(10);
    doc.text(currentStoreSettings.storeName || "ppazi Tienda", pageWidth - margin, currentY, { align: 'right' });
    currentY += 10;
    doc.setLineWidth(0.5);
    doc.line(margin, currentY, pageWidth - margin, currentY);
    currentY += 10;

    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.text("RECIBO DE VENTA", pageWidth / 2, currentY, { align: 'center' });
    currentY += 8;

    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    doc.text(`Número de Venta: VTA-${sale.id.slice(-6).toUpperCase()}`, margin, currentY);
    doc.text(`Fecha: ${new Date(sale.date).toLocaleString('es-ES')}`, pageWidth - margin, currentY, { align: 'right' });
    currentY += 7;
    const employee = getEmployeeById(sale.employeeId);
    doc.text(`Cajero: ${employee ? employee.name + ' ' + employee.lastName : 'N/A'}`, margin, currentY);
    doc.text(`Método de Pago: ${sale.paymentMethod}`, pageWidth - margin, currentY, { align: 'right' });
    currentY += 10;
    
    const tableColumnStyles: any = {
        '0': { cellWidth: 'auto' },
        '1': { cellWidth: 20, halign: 'right' },
        '2': { cellWidth: 30, halign: 'right' },
        '3': { cellWidth: 25, halign: 'right' },
        '4': { cellWidth: 30, halign: 'right' }
    };
    
    const head = [['Producto', 'Cant.', 'P. Unit.', 'IVU %', 'Total']];
    const body = sale.items.map(item => {
        const product = getProductById(item.id);
        const unitPrice = item.unitPrice;
        const ivuRate = product?.ivuRate !== undefined ? product.ivuRate : 0.16;
        const itemTotal = item.quantity * unitPrice * (1 + ivuRate);
        return [
            item.name,
            item.quantity.toString(),
            `$${formatNumber(unitPrice)}`,
            `${(ivuRate * 100).toFixed(0)}%`,
            `$${formatNumber(itemTotal)}`
        ];
    });

    autoTable(doc as any, {
        head: head,
        body: body,
        startY: currentY,
        theme: 'striped',
        headStyles: { fillColor: [6, 182, 161], textColor: 255 },
        columnStyles: tableColumnStyles,
        margin: { left: margin, right: margin },
        didDrawPage: (data: any) => { currentY = data.cursor.y; }
    });
    currentY = (doc as any).lastAutoTable.finalY + 10;

    doc.setFontSize(12);
    doc.setFont("helvetica", "bold");
    doc.text(`TOTAL VENTA: $${formatNumber(sale.totalAmount)}`, pageWidth - margin, currentY, { align: 'right' });
    currentY += 8;
    
    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    if (sale.payments && sale.payments.length > 1) {
        const paymentDetails = sale.payments.map(p => `${p.method}: $${formatNumber(p.amount)}`).join(', ');
        doc.text(`Método de Pago: ${paymentDetails}`, pageWidth - margin, currentY, { align: 'right' });
    } else {
        doc.text(`Método de Pago: ${sale.paymentMethod}`, pageWidth - margin, currentY, { align: 'right' });
    }
    currentY += 15;
    
    const qrText = `Recibo de Venta ppazi\nID: VTA-${sale.id.slice(-6).toUpperCase()}\nTotal: $${formatNumber(sale.totalAmount)}\nFecha: ${new Date(sale.date).toLocaleDateString('es-ES')}`;
    let qrCodeDataUrl = '';
    if ((window as any).QRCode) {
        try {
            qrCodeDataUrl = await (window as any).QRCode.toDataURL(qrText);
        } catch (err) {
            console.error("Failed to generate QR code", err);
        }
    } else {
        console.error("QRCode library is not loaded.");
    }

    const pageCount = (doc as any).internal.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
        doc.setPage(i);
        
        if (qrCodeDataUrl) {
            const qrSize = 20;
            const qrX = margin;
            const qrY = pageHeight - margin - qrSize - 5;
            doc.addImage(qrCodeDataUrl, 'PNG', qrX, qrY, qrSize, qrSize);
            doc.setFontSize(7);
            doc.setTextColor(150);
            doc.text("Escanear para detalles", qrX + qrSize / 2, qrY + qrSize + 3, { align: 'center' });
        }
        
        doc.setFontSize(9);
        doc.setTextColor(100);
        doc.text("¡Gracias por su compra!", pageWidth / 2, pageHeight - margin - 5, { align: 'center' });
        doc.text(`Página ${i} de ${pageCount}`, pageWidth - margin, pageHeight - margin - 5, { align: 'right' });
    }
    
    doc.save(`recibo_venta_${sale.id.slice(-6).toUpperCase()}.pdf`);
  };

  // Entregas de las ventas cargadas (una sola consulta por lote de ventas).
  const saleIdsKey = useMemo(() => sales.filter(s => !(s as any).isReturn).map(s => s.id).join(','), [sales]);
  useEffect(() => {
    const ids = saleIdsKey ? saleIdsKey.split(',') : [];
    if (!ids.length) { setDeliveryBySale({}); return; }
    let cancelled = false;
    deliveriesService.lookup(ids.slice(0, 1000))
      .then(list => { if (!cancelled) setDeliveryBySale(Object.fromEntries(list.map(d => [d.saleId, d]))); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [saleIdsKey, deliveriesKey]);

  const columns: TableColumn<HistoryItem>[] = [
    { 
        header: t('pos.sales_history.col.id'), 
        accessor: (item) => (
            <span className="font-mono text-sm">
                {item.originalId.substring(0, 8).toUpperCase()}
                {item.isExternal && <span className="ml-1 text-[10px] text-amber-600 font-bold">(EXT)</span>}
            </span>
        )
    },
    {
        header: t('posx.saleshistory.col.type'),
        accessor: (item) => (
            <button
                onClick={() => handleTypeClick(item)}
                className={`px-2 py-0.5 rounded-full text-xs font-bold flex items-center w-fit cursor-pointer hover:opacity-80 transition-opacity ${
                item.type === 'Venta' ? 'bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-200 ring-1 ring-green-300' :
                item.type === 'CxC' ? 'bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-200 ring-1 ring-blue-300' :
                'bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-200 ring-1 ring-red-300'
            }`}
                title={t('posx.saleshistory.viewDetails')}
            >
                {item.type === 'CxP' ? <ArrowDownIcon className="w-3 h-3 mr-1"/> : <ArrowUpIcon className="w-3 h-3 mr-1"/>}
                {item.type === 'Venta' ? t('posx.saleshistory.type.sale') : item.type}
            </button>
        )
    },
    { header: t('pos.sales_history.col.date'), accessor: (item) => new Date(item.date).toLocaleString('es-ES') },
    { header: t('posx.saleshistory.col.entity'), sortValue: (item) => item.entityName, accessor: (item) => item.type === 'CxP' ? item.entityName : <ClientNameLink clientId={(item.rawObject as Sale).clientId} name={item.entityName} /> },
    { 
        header: t('pos.sales_history.col.method'), 
        accessor: (item) => {
            if (item.type === 'CxP') return <span className="text-neutral-400 italic">N/A</span>;
            const sale = item.rawObject as Sale;
            
            if (sale.payments && sale.payments.length > 1) {
                return (
                    <div className="flex flex-col gap-0.5">
                        <span className="text-xs font-semibold text-blue-600 dark:text-blue-400">{t('posx.saleshistory.multiple')}</span>
                        <span className="text-[10px] text-neutral-500">
                            {sale.payments.map(p => p.method).join(', ')}
                        </span>
                    </div>
                );
            }
            
            return (
                <span className="text-sm font-medium">
                    {sale.paymentMethod || 'N/A'}
                </span>
            );
        }
    },
    { 
        header: t('pos.sales_history.col.total'), 
        accessor: (item) => (
            <span className={`font-semibold ${item.type === 'CxP' ? 'text-red-600 dark:text-red-400' : 'text-green-600 dark:text-green-400'}`}>
                {item.type === 'CxP' ? '-' : '+'}${formatNumber(item.total)}
            </span>
        )
    },
    { header: t('posx.saleshistory.col.status'), accessor: (item) => item.status },
    {
        header: 'Entrega',
        sortValue: (item) => deliveryBySale[item.originalId]?.status || '',
        accessor: (item) => {
            if (item.type === 'CxP') return null;
            const d = deliveryBySale[(item.rawObject as Sale).id];
            return d ? <DeliveryBadge d={d} onClick={() => setDeliveryOpen(d.id)} /> : <span className="text-neutral-400 text-xs">—</span>;
        }
    },
  ];

  return (
    <div>
      <div className="flex justify-between items-center mb-6 flex-wrap gap-2">
        <h1 className="text-2xl font-semibold text-neutral-700 dark:text-neutral-200">
            {t('posx.saleshistory.title')}
        </h1>
        <button onClick={() => setShowDeleted(s => !s)} className={`${BUTTON_SECONDARY_SM_CLASSES} ${showDeleted ? 'ring-1 ring-primary text-primary' : ''}`}>{showDeleted ? t('common.show_active') : t('common.show_deleted')}</button>
      </div>
      {periodLabel && !showDeleted && (
        <div className="mb-4 flex items-center gap-2">
          <span className="inline-flex items-center gap-2 text-sm px-3 py-1 rounded-full bg-primary/10 text-primary">
            {periodLabel}
            <button onClick={clearPeriod} className="font-bold hover:text-primary/70" aria-label={t('common.clear') || 'Quitar filtro'}>×</button>
          </span>
        </div>
      )}
      {!showDeleted && (
        <div className="bg-white dark:bg-neutral-800 rounded-lg shadow-sm border border-neutral-200 dark:border-neutral-700 p-3 mb-4">
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-xs text-neutral-600 dark:text-neutral-300">
              <span className="block mb-1 font-medium">Fecha</span>
              <select value={fDate} onChange={e => setFDate(e.target.value as DatePreset)} className={`${INPUT_SM_CLASSES} min-w-[9.5rem]`}>
                <option value="">Todas</option>
                <option value="hoy">Hoy</option>
                <option value="ayer">Ayer</option>
                <option value="7d">Últimos 7 días</option>
                <option value="mes">Este mes</option>
                <option value="mes_pasado">Mes pasado</option>
                <option value="dia">Un día…</option>
                <option value="rango">Rango de fechas…</option>
              </select>
            </label>
            {fDate === 'dia' && (
              <label className="text-xs text-neutral-600 dark:text-neutral-300">
                <span className="block mb-1 font-medium">Día</span>
                <input type="date" value={fDay} onChange={e => setFDay(e.target.value)} className={INPUT_SM_CLASSES} />
              </label>
            )}
            {fDate === 'rango' && (<>
              <label className="text-xs text-neutral-600 dark:text-neutral-300">
                <span className="block mb-1 font-medium">Desde</span>
                <input type="date" value={fFrom} max={fTo || undefined} onChange={e => setFFrom(e.target.value)} className={INPUT_SM_CLASSES} />
              </label>
              <label className="text-xs text-neutral-600 dark:text-neutral-300">
                <span className="block mb-1 font-medium">Hasta</span>
                <input type="date" value={fTo} min={fFrom || undefined} onChange={e => setFTo(e.target.value)} className={INPUT_SM_CLASSES} />
              </label>
            </>)}
            <label className="text-xs text-neutral-600 dark:text-neutral-300">
              <span className="block mb-1 font-medium">Tipo</span>
              <select value={fType} onChange={e => setFType(e.target.value)} className={INPUT_SM_CLASSES}>
                <option value="">Todos</option>
                <option value="Venta">Venta</option>
                <option value="CxC">Cuenta por cobrar</option>
                <option value="CxP">Cuenta por pagar</option>
              </select>
            </label>
            <label className="text-xs text-neutral-600 dark:text-neutral-300">
              <span className="block mb-1 font-medium">Método de pago</span>
              <select value={fMethod} onChange={e => setFMethod(e.target.value)} className={`${INPUT_SM_CLASSES} min-w-[9rem]`}>
                <option value="">Todos</option>
                {methodOptions.map(m => <option key={m} value={m}>{m}</option>)}
              </select>
            </label>
            <label className="text-xs text-neutral-600 dark:text-neutral-300">
              <span className="block mb-1 font-medium">Estado</span>
              <select value={fStatus} onChange={e => setFStatus(e.target.value)} className={`${INPUT_SM_CLASSES} min-w-[8rem]`}>
                <option value="">Todos</option>
                {statusOptions.map(st => <option key={st} value={st}>{st}</option>)}
              </select>
            </label>
            <label className="text-xs text-neutral-600 dark:text-neutral-300">
              <span className="block mb-1 font-medium">Monto</span>
              <span className="flex items-center gap-1">
                <input type="number" min="0" step="0.01" inputMode="decimal" placeholder="Mín." value={fMin} onChange={e => setFMin(e.target.value)} className={`${INPUT_SM_CLASSES} w-24`} />
                <span className="text-neutral-400">–</span>
                <input type="number" min="0" step="0.01" inputMode="decimal" placeholder="Máx." value={fMax} onChange={e => setFMax(e.target.value)} className={`${INPUT_SM_CLASSES} w-24`} />
              </span>
            </label>
            {activeFilters > 0 && (
              <button type="button" onClick={clearFilters} className="text-sm text-primary hover:underline pb-1.5">Limpiar filtros</button>
            )}
          </div>
          <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-2">
            {rangeLoading ? 'Buscando ventas de ese período…'
              : `${filteredHistory.length} resultado(s) · Total ${filteredHistory.reduce((a, i) => a + (i.type === 'CxP' ? 0 : (Number(i.total) || 0)), 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' })}`}
            {!rangeLoading && rangeSales && rangeSales.length >= RANGE_LIMIT && ` · Se muestran las ${RANGE_LIMIT} ventas más recientes del período; acorte el rango para ver todas.`}
            {!dateRange && !periodo && ' · Sin filtro de fecha se muestran las últimas 200 ventas.'}
          </div>
        </div>
      )}
      <DataTable<HistoryItem> onRowClick={showDeleted ? undefined : handleTypeClick}
        data={showDeleted ? combinedHistory : filteredHistory}
        columns={columns}
        tableId="sales-history"
        actions={(item) => (
          showDeleted ? (
            <button onClick={() => restoreSale(item.rawObject as Sale)} className="text-xs text-green-600 hover:underline whitespace-nowrap">{t('common.restore')}</button>
          ) : item.type !== 'CxP' ? (
            <div className="flex items-center gap-1">
              <button
                onClick={() => generateSaleReceiptPDF(item.rawObject as Sale)}
                className="text-primary hover:text-secondary p-1"
                title={t('pos.sales_history.print_receipt')}
                aria-label={`${t('pos.sales_history.print_receipt')} ${item.id.substring(0,8)}`}
              >
                <PrinterIcon className="w-5 h-5" />
              </button>
              {!(item.rawObject as any)?.isReturn && (deliveryBySale[(item.rawObject as Sale).id] || canCreateDelivery) && (
                <button
                  onClick={() => {
                    const d = deliveryBySale[(item.rawObject as Sale).id];
                    if (d && d.status !== 'cancelled') setDeliveryOpen(d.id); else setSaleForDelivery(item.rawObject as Sale);
                  }}
                  className="text-neutral-500 hover:text-primary p-1"
                  title={deliveryBySale[(item.rawObject as Sale).id] && deliveryBySale[(item.rawObject as Sale).id].status !== 'cancelled' ? 'Ver entrega' : 'Crear entrega'}
                  aria-label={`Entrega ${item.id.substring(0,8)}`}
                >
                  <TruckIcon className="w-5 h-5" />
                </button>
              )}
              <button
                onClick={() => setSaleToDelete(item.rawObject as Sale)}
                className="text-red-500 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 p-1"
                title={t('common.delete')}
                aria-label={`${t('common.delete')} ${item.id.substring(0,8)}`}
              >
                <TrashIconMini className="w-4 h-4" />
              </button>
            </div>
          ) : (
              <span className="text-xs text-neutral-400">N/A</span>
          )
        )}
      />

      <ConfirmationModal
        isOpen={!!saleToDelete}
        onClose={() => setSaleToDelete(null)}
        onConfirm={confirmDeleteSale}
        title={t('posx.saleshistory.delete_title')}
        confirmButtonText={t('common.delete')}
        message={
          <div className="space-y-2">
            <p>{t('posx.saleshistory.delete_confirm', { id: saleToDelete?.id.slice(-6).toUpperCase() || '' })}</p>
            {((['Pagado', 'Devolución Completa'] as string[]).includes(saleToDelete?.paymentStatus as string) || (saleToDelete?.payments?.length || 0) > 0) ? (
              <p className="text-sm text-amber-600 dark:text-amber-400">{t('common.delete_soft_note')}</p>
            ) : (
              <p className="text-sm text-neutral-500">{t('posx.saleshistory.delete_restock')}</p>
            )}
          </div>
        }
      />

      {/* Modal for Sales/CxC Details */}
      <ReceivableEditModal
        isOpen={isSaleModalOpen}
        onClose={() => setIsSaleModalOpen(false)}
        saleToEdit={selectedSale}
      />

      {/* Modal for CxP Details */}
      <SupplierOrderFormModal
        isOpen={isOrderModalOpen}
        onClose={() => setIsOrderModalOpen(false)}
        orderToEdit={selectedOrder}
      />

      {/* Detalle de la entrega de una venta */}
      <DeliveryDetailModal deliveryId={deliveryOpen} onClose={() => { setDeliveryOpen(null); setDeliveriesKey(k => k + 1); }} />

      {/* Crear entrega de una venta ya hecha */}
      <DeliverySetupModal
        isOpen={!!saleForDelivery}
        onClose={() => setSaleForDelivery(null)}
        title={`Crear entrega${(saleForDelivery as any)?.saleNumber ? ` · Factura #${(saleForDelivery as any).saleNumber}` : ''}`}
        saveLabel="Crear entrega"
        saving={savingDelivery}
        initial={deliveryDefaultsFromClient(saleForDelivery?.clientId ? getClientById(saleForDelivery.clientId) : null)}
        onSave={async data => {
          if (!saleForDelivery) return;
          setSavingDelivery(true);
          try {
            const d = await deliveriesService.createFromSale(saleForDelivery.id, data);
            toast.success(`Entrega #${d.number ?? ''} creada en Entregas.`);
            setSaleForDelivery(null);
            setDeliveriesKey(k => k + 1);
          } catch (err) {
            toast.error(err instanceof ApiError ? err.message : 'No se pudo crear la entrega.');
          } finally { setSavingDelivery(false); }
        }}
      />
    </div>
  );
};
