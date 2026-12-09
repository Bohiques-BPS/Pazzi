
import { logoScaleOf } from '../../utils/logoScale';
import { exemptAware } from '../../utils/invoiceTax';
import React, { useState, useMemo, useEffect } from 'react';
import { deleteWithUndo } from '../../utils/deleteWithUndo';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Estimate, EstimateStatus, Client, Product, CartItem, EstimateFormData } from '../../types';
import { useData } from '../../contexts/DataContext';
import { useAuth } from '../../contexts/AuthContext';
import { DataTable, TableColumn } from '../../components/DataTable';
import { EstimateFormModal } from './EstimateFormModal';
import { ConfirmationModal } from '../../components/Modal';
import { PlusIcon, EditIcon, DeleteIcon, PrinterIcon, ShoppingCartIcon, PaperAirplaneIcon } from '../../components/icons';
import { BUTTON_PRIMARY_SM_CLASSES, BUTTON_SECONDARY_SM_CLASSES } from '../../constants';
import { ClientNameLink } from '../../components/ui/EntityNameLink';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { loadImageAsDataUrl, dataUrlFormat } from '../../utils/imageData';
import { useECommerceSettings } from '../../contexts/ECommerceSettingsContext';
import { useTranslation, useGlobalSettings } from '../../contexts/GlobalSettingsContext';
import { splitTax } from '../../utils/taxBreakdown';
import { estimatesService } from '../../services/estimates';
import { ApiError } from '../../services/api';
import { toast } from '../../hooks/useToast';
import { PermissionGate } from '../../components/PermissionGate';
import { formatNumber } from '../../utils/numberFormat';

/** Hex → [r,g,b] para jsPDF. */
const pdfHexToRgb = (hex: string): [number, number, number] => {
    const m = /^#?([0-9a-f]{6})$/i.exec((hex || '').trim());
    if (!m) return [13, 148, 136];
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

const generateEstimatePDF = async (estimate: Estimate, client: Client | undefined, getProductById: (id: string) => Product | undefined, storeSettings: any, taxCfg?: { enabled: boolean; stateRate?: number | null; municipalRate?: number | null }, receiptCfg?: any) => {
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 15;
    let y = margin;

    // Diseño unificado (mismo que la factura): datos reales del negocio + colores configurables.
    const rc = receiptCfg || {};
    const dz = rc.invoiceDesign || {};
    const accent = pdfHexToRgb(dz.accentColor || storeSettings.primaryColor || '#7E57C2');
    const headerRgb = pdfHexToRgb(dz.headerColor || '#4CAF50');
    const bizName = rc.businessName || storeSettings.storeName || 'ppazi';
    const RM = pageWidth - margin;

    // Header: logo (data URI o URL remota descargada) + datos reales del negocio
    if (dz.showLogo !== false && rc.logoUrl) {
        const logoData = await loadImageAsDataUrl(rc.logoUrl);
        if (logoData) { try { const ls = logoScaleOf(dz); const p = doc.getImageProperties(logoData); const r = (p.width && p.height) ? p.width / p.height : 2; let w = 34 * ls, h = w / r; if (h > 17 * ls) { h = 17 * ls; w = h * r; } doc.addImage(logoData, dataUrlFormat(logoData), margin, y, w, h); } catch { /* ignore */ } }
    }
    doc.setFontSize(14).setFont('helvetica', 'bold'); doc.setTextColor(20);
    doc.text(bizName, RM, y + 4, { align: 'right' });
    doc.setFontSize(9).setFont('helvetica', 'normal'); doc.setTextColor(90);
    let hy = y + 9;
    if (dz.showBusiness !== false) {
        [rc.address, rc.phone, rc.email, rc.rnc ? `RNC/Reg: ${rc.rnc}` : '']
            .filter(Boolean).forEach((line: string) => { doc.text(String(line), RM, hy, { align: 'right' }); hy += 4.5; });
    }
    y = Math.max(y + 20, hy) + 6;

    doc.setFontSize(22).setFont('helvetica', 'bold'); doc.setTextColor(accent[0], accent[1], accent[2]);
    doc.text('Estimación de Costos', margin, y);
    y += 12;

    doc.setFontSize(11).setFont('helvetica', 'normal'); doc.setTextColor(40);
    if (client) doc.text(`Estimación para: ${client.name} ${client.lastName}`, margin, y);
    doc.text(`Fecha: ${new Date(estimate.date).toLocaleDateString()}`, RM, y, { align: 'right' });
    y += 8;

    doc.setTextColor(90);
    doc.text('Agradecemos la oportunidad de presentarle esta estimación para su consideración.', margin, y);
    doc.setTextColor(0);
    y += 8;

    const tableHead = [['Cant.', 'Descripción', 'P. Unitario', 'Total']];
    const tableBody = estimate.items.map(item => [
        item.quantity.toString(),
        getProductById(item.id)?.name || item.name,
        `$${formatNumber(item.unitPrice)}`,
        `$${formatNumber((item.unitPrice * item.quantity))}`
    ]);

    const subtotal = estimate.items.reduce((sum, item) => sum + (item.unitPrice * item.quantity), 0);
    // IVU calculado en vivo por ítem (tasa del producto o 11.5% por defecto) para que salga
    // correcto también en estimados guardados con el total viejo (sin IVU).
    const iva = estimate.items.reduce((sum, item) => {
        const rate = exemptAware(getProductById((item as any).productId || (item as any).id)?.ivuRate ?? 0.115);
        return sum + (item.unitPrice * item.quantity) * rate;
    }, 0);

    autoTable(doc, {
        head: tableHead,
        body: tableBody,
        startY: y,
        theme: 'striped',
        headStyles: { fillColor: headerRgb, textColor: 255 },
        didDrawPage: (data) => {
            y = data.cursor?.y || y;
        }
    });

    y = (doc as any).lastAutoTable.finalY + 10;

    // Totals section
    const totalsX = pageWidth - margin - 60;
    doc.setFontSize(11);
    doc.text("Subtotal:", totalsX, y, { align: 'left' });
    doc.text(`$${formatNumber(subtotal)}`, pageWidth - margin, y, { align: 'right' });
    y += 7;
    if (taxCfg?.enabled) {
        const sp = splitTax(iva, taxCfg.stateRate, taxCfg.municipalRate);
        doc.text("IVU Estatal:", totalsX, y, { align: 'left' }); doc.text(`$${formatNumber(sp.state)}`, pageWidth - margin, y, { align: 'right' }); y += 7;
        doc.text("IVU Municipal:", totalsX, y, { align: 'left' }); doc.text(`$${formatNumber(sp.municipal)}`, pageWidth - margin, y, { align: 'right' }); y += 7;
    } else {
        doc.text("IVU:", totalsX, y, { align: 'left' });
        doc.text(`$${formatNumber(iva)}`, pageWidth - margin, y, { align: 'right' });
        y += 7;
    }
    doc.setFont("helvetica", "bold");
    doc.text("TOTAL ESTIMADO:", totalsX, y, { align: 'left' });
    doc.text(`$${formatNumber((subtotal + iva))}`, pageWidth - margin, y, { align: 'right' });
    y += 15;
    
    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.text("Términos:", margin, y); y += 5;
    const terms = [
        "- Esta estimación es válida por 30 días.",
        "- Los precios no incluyen costos de instalación o envío a menos que se indique explícitamente.",
        "- Los precios pueden variar según la disponibilidad de los productos."
    ];
    terms.forEach(term => {
        doc.text(term, margin, y);
        y += 4;
    });

    y += 5;
    
    const qrText = `Estimado ppazi\nID: ${estimate.id.slice(-6)}\nCliente: ${client?.name || 'N/A'}\nTotal: $${formatNumber((subtotal + iva))}`;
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
        
        doc.setFont("helvetica", "italic");
        doc.text("¡Esperamos poder servirle!", pageWidth / 2, pageHeight - margin - 5, { align: 'center' });
    }

    doc.save(`Estimado_${estimate.id.slice(-6)}.pdf`);
};


export const EstimatesListPage: React.FC = () => {
    const { t } = useTranslation();
    const { settings: globalSettings } = useGlobalSettings();
    const { estimates, setEstimates, getClientById, getProductById } = useData();
    const { currentUser } = useAuth();
    const { getDefaultSettings } = useECommerceSettings();
    const [showFormModal, setShowFormModal] = useState(false);
    const [editingEstimate, setEditingEstimate] = useState<Estimate | null>(null);
    const [estSearchParams, setEstSearchParams] = useSearchParams();
    
    const [showDeleteConfirmModal, setShowDeleteConfirmModal] = useState(false);
    const [itemToDeleteId, setItemToDeleteId] = useState<string | null>(null);

    const [selectedEstimateIds, setSelectedEstimateIds] = useState<string[]>([]);
    const [showCombineConfirm, setShowCombineConfirm] = useState(false);

    // Activos = se pueden cobrar; Convertidos = ya cobrados/combinados (quedan guardados para consulta).
    const [view, setView] = useState<'active' | 'converted' | 'all'>('active');
    const isUsed = (e: Estimate) => e.status === EstimateStatus.COMBINADO || e.status === EstimateStatus.CONVERTIDO;
    const sortedEstimates = useMemo(() =>
        [...estimates]
            .filter(e => view === 'all' ? true : view === 'converted' ? isUsed(e) : !isUsed(e))
            .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [estimates, view]);
    const convertedCount = useMemo(() => estimates.filter(isUsed).length, [estimates]);

    const openModalForCreate = () => {
        setEditingEstimate(null);
        setShowFormModal(true);
    };
    // Apertura directa del formulario de creación desde "+ Nuevo" del navbar (?new=1).
    useEffect(() => {
        if (estSearchParams.get('new') !== '1') return;
        openModalForCreate();
        estSearchParams.delete('new');
        setEstSearchParams(estSearchParams, { replace: true });
    }, [estSearchParams]); // eslint-disable-line

    const openModalForEdit = (estimate: Estimate) => {
        setEditingEstimate(estimate);
        setShowFormModal(true);
    };

    // Enlace directo a una cotización (?estimate=<id>), p. ej. desde un lead del CRM.
    // Si aún no está en DataContext (recién creada en otra pantalla), recarga la lista una vez.
    const deepLinkRefetched = React.useRef<string | null>(null);
    useEffect(() => {
        const id = estSearchParams.get('estimate');
        if (!id) return;
        const clearParam = () => {
            const next = new URLSearchParams(estSearchParams);
            next.delete('estimate');
            setEstSearchParams(next, { replace: true });
        };
        const found = estimates.find(e => e.id === id);
        if (found) { openModalForEdit(found); clearParam(); return; }
        if (deepLinkRefetched.current === id) return;
        deepLinkRefetched.current = id;
        estimatesService.getAll()
            .then(list => {
                if (!Array.isArray(list)) { clearParam(); return; }
                // Fusiona (no reemplaza) para no recortar la lista si el endpoint pagina distinto.
                setEstimates(prev => {
                    const known = new Set(prev.map(e => e.id));
                    const fresh = (list as unknown as Estimate[]).filter(e => !known.has(e.id));
                    return fresh.length ? [...fresh, ...prev] : prev;
                });
                if (!list.some(e => e.id === id)) clearParam(); // no existe o sin acceso
            })
            .catch(() => clearParam());
    }, [estSearchParams, estimates]); // eslint-disable-line

    // Borrador → Enviado: el cliente la ve en su portal y puede aprobarla o rechazarla.
    const sendToClient = async (estimate: Estimate) => {
        try {
            const res: any = await estimatesService.updateStatus(estimate.id, EstimateStatus.ENVIADO as any);
            setEstimates(prev => prev.map(e => e.id === estimate.id ? { ...e, status: EstimateStatus.ENVIADO } : e));
            if (res?.portalNotified) toast.success('Cotización enviada: le avisamos al cliente en su portal y por correo.');
            else toast.info('Cotización marcada como enviada. El cliente no tiene portal activo: invítalo desde Clientes para que la vea y la apruebe.');
        } catch (err) {
            toast.error(err instanceof ApiError ? err.message : 'No se pudo enviar la cotización.');
        }
    };

    const requestDelete = (estimateId: string) => {
        setItemToDeleteId(estimateId);
        setShowDeleteConfirmModal(true);
    };

    const confirmDelete = () => {
        if (!itemToDeleteId) { setShowDeleteConfirmModal(false); return; }
        const id = itemToDeleteId;
        const item = estimates.find(e => e.id === id);
        setItemToDeleteId(null);
        setShowDeleteConfirmModal(false);
        deleteWithUndo({
            label: t('entity.estimate'),
            optimisticRemove: () => setEstimates(prev => prev.filter(e => e.id !== id)),
            restore: () => setEstimates(prev => (item && !prev.some(e => e.id === id)) ? [item, ...prev] : prev),
            apiDelete: () => estimatesService.delete(id),
            errorMessage: t('posx.estimates.delete_error'),
        });
    };

    const navigate = useNavigate();
    const handleConvertToSale = async (estimate: Estimate) => {
        if (estimate.status === EstimateStatus.COMBINADO || estimate.status === EstimateStatus.CONVERTIDO) {
            toast.warning(t('posx.estimates.already_converted'));
            return;
        }
        try {
            // Validamos en el BE que el estimado es convertible antes de redirigir.
            await estimatesService.getForConversion(estimate.id);
            // Guardamos en sessionStorage los datos para que POSCashier los precargue.
            sessionStorage.setItem('pazzi_estimate_to_convert', JSON.stringify({
                estimateId: estimate.id,
                clientId: estimate.clientId,
                items: estimate.items,
                notes: estimate.notes,
            }));
            toast.info(t('posx.estimates.loading_to_register'));
            navigate('/pos/cashier');
        } catch (err) {
            toast.error(err instanceof ApiError ? err.message : t('posx.estimates.convert_error'));
        }
    };
    
    const handlePrint = async (estimate: Estimate) => {
        const client = getClientById(estimate.clientId);
        const settings = getDefaultSettings();
        await generateEstimatePDF(estimate, client, getProductById, settings, {
            enabled: !!globalSettings.taxBreakdownEnabled, stateRate: globalSettings.taxStateRate, municipalRate: globalSettings.taxMunicipalRate,
        }, (globalSettings as any).receiptConfig);
    };

    const handleCombine = () => {
        if (selectedEstimateIds.length < 2) {
            toast.error(t('posx.estimates.select_two_combine'));
            return;
        }

        const selected = sortedEstimates.filter(e => selectedEstimateIds.includes(e.id));
        const firstClientId = selected[0].clientId;
        if (!selected.every(e => e.clientId === firstClientId)) {
            toast.error(t('posx.estimates.same_client_combine'));
            return;
        }

        setShowCombineConfirm(true);
    };

    const confirmCombine = () => {
        if (!currentUser) {
            toast.error(t('posx.estimates.auth_error'));
            return;
        }
        const selected = estimates.filter(e => selectedEstimateIds.includes(e.id));
        const firstClient = getClientById(selected[0].clientId);
        if (!firstClient) return;

        const combinedItems: CartItem[] = [];
        selected.forEach(est => {
            est.items.forEach(item => {
                const existingItem = combinedItems.find(ci => ci.id === item.id);
                if (existingItem) {
                    existingItem.quantity += item.quantity;
                } else {
                    combinedItems.push({ ...item });
                }
            });
        });

        const newTotalAmount = combinedItems.reduce((sum, item) => {
            const product = getProductById(item.id);
            const ivuRate = exemptAware(product?.ivuRate ?? 0.16);
            return sum + (item.unitPrice * item.quantity * (1 + ivuRate));
        }, 0);
        
        const originalIds = selected.map(e => `#${e.id.slice(-6)}`).join(', ');

        const newEstimate: Estimate = {
            id: `est-${Date.now()}`,
            date: new Date().toISOString(),
            clientId: firstClient.id,
            items: combinedItems,
            totalAmount: newTotalAmount,
            status: EstimateStatus.BORRADOR,
            notes: `Combinado de estimados: ${originalIds}.\n\n--- NOTAS ORIGINALES ---\n${selected.map(e => e.notes).filter(Boolean).join('\n---\n')}`,
            employeeId: currentUser.id,
            branchId: selected[0].branchId,
        };

        setEstimates(prev => [
            ...prev.map(e => selectedEstimateIds.includes(e.id) ? { ...e, status: EstimateStatus.COMBINADO } : e),
            newEstimate
        ]);

        setSelectedEstimateIds([]);
        setShowCombineConfirm(false);
    };

    const handleGeneratePDF = async () => {
        const selected = estimates.filter(e => selectedEstimateIds.includes(e.id));
        if (selected.length === 0) {
            toast.error(t('posx.estimates.select_one_pdf'));
            return;
        }

        const firstClientId = selected[0].clientId;
        if (!selected.every(e => e.clientId === firstClientId)) {
            toast.error(t('posx.estimates.same_client_pdf'));
            return;
        }

        const client = getClientById(firstClientId);
        if (!client) {
            toast.error(t('posx.estimates.client_not_found'));
            return;
        }
    
        const storeSettings = getDefaultSettings();
    
        // Combine items from all selected estimates
        const combinedItemsMap = new Map<string, CartItem>();
        selected.forEach(est => {
            est.items.forEach(item => {
                const existing = combinedItemsMap.get(item.id);
                if (existing) {
                    existing.quantity += item.quantity;
                } else {
                    combinedItemsMap.set(item.id, { ...item });
                }
            });
        });
        const combinedItems = Array.from(combinedItemsMap.values());
    
        // Recalculate totals for the combined items
        const subtotal = combinedItems.reduce((sum, item) => sum + (item.unitPrice * item.quantity), 0);
        const defaultIVURate = 0.16;
        const ivu = combinedItems.reduce((taxSum, item) => {
            const product = getProductById(item.id);
            const rate = exemptAware(product?.ivuRate ?? defaultIVURate);
            return taxSum + (item.unitPrice * item.quantity * rate);
        }, 0);
        const totalAmount = subtotal + ivu;
    
        // --- PDF Generation using jsPDF ---
        const doc = new jsPDF();
        const pageWidth = doc.internal.pageSize.getWidth();
        const pageHeight = doc.internal.pageSize.getHeight();
        const margin = 15;
        let y = margin;
    
        // Diseño unificado: datos reales del negocio + colores configurables.
        const rc: any = (globalSettings as any).receiptConfig || {};
        const dz: any = rc.invoiceDesign || {};
        const accent = pdfHexToRgb(dz.accentColor || storeSettings.primaryColor || '#7E57C2');
        const headerRgb2 = pdfHexToRgb(dz.headerColor || '#4CAF50');
        const RM = pageWidth - margin;
        if (dz.showLogo !== false && rc.logoUrl) {
            const logoData = await loadImageAsDataUrl(rc.logoUrl);
            if (logoData) { try { const ls = logoScaleOf(dz); const p = doc.getImageProperties(logoData); const r = (p.width && p.height) ? p.width / p.height : 2; let w = 34 * ls, h = w / r; if (h > 17 * ls) { h = 17 * ls; w = h * r; } doc.addImage(logoData, dataUrlFormat(logoData), margin, y, w, h); } catch { /* ignore */ } }
        }
        doc.setFontSize(14).setFont('helvetica', 'bold'); doc.setTextColor(20);
        doc.text(rc.businessName || storeSettings.storeName || 'ppazi', RM, y + 4, { align: 'right' });
        doc.setFontSize(9).setFont('helvetica', 'normal'); doc.setTextColor(90);
        let hy = y + 9;
        if (dz.showBusiness !== false) {
            [rc.address, rc.phone, rc.email, rc.rnc ? `RNC/Reg: ${rc.rnc}` : '']
                .filter(Boolean).forEach((line: string) => { doc.text(String(line), RM, hy, { align: 'right' }); hy += 4.5; });
        }
        y = Math.max(y + 20, hy) + 6;
        doc.setFontSize(22).setFont('helvetica', 'bold'); doc.setTextColor(accent[0], accent[1], accent[2]);
        doc.text('Estimación de Costos', margin, y);
        y += 12;
        doc.setFontSize(11).setFont('helvetica', 'normal'); doc.setTextColor(40);
        doc.text(`Estimación para: ${client.name} ${client.lastName}`, margin, y);
        doc.text(`Fecha: ${new Date().toLocaleDateString('es-ES')}`, RM, y, { align: 'right' });
        y += 8;
        doc.setTextColor(90);
        doc.text("Agradecemos la oportunidad de presentarle esta estimación para su consideración.", margin, y);
        doc.setTextColor(0);
        y += 8;

        doc.setLineWidth(0.2);
        doc.line(margin, y - 2, pageWidth - margin, y - 2);
    
        const tableHead = [['Cant.', 'Descripción', 'P. Unitario', 'Total']];
        const tableBody = combinedItems.map(item => [
            item.quantity.toString(),
            item.name,
            `$${formatNumber(item.unitPrice)}`,
            `$${formatNumber((item.unitPrice * item.quantity))}`
        ]);
    
        autoTable(doc, {
            head: tableHead,
            body: tableBody,
            startY: y,
            theme: 'striped',
            headStyles: { fillColor: headerRgb2, textColor: 255 },
            didDrawPage: (data) => {
                y = data.cursor?.y || y;
            }
        });
    
        y = (doc as any).lastAutoTable.finalY + 10;
    
        // Totals section
        const totalsX = pageWidth - margin - 60;
        doc.setFontSize(11);
        doc.text("Subtotal:", totalsX, y, { align: 'left' });
        doc.text(`$${formatNumber(subtotal)}`, pageWidth - margin, y, { align: 'right' });
        y += 7;
        doc.text("IVU:", totalsX, y, { align: 'left' });
        doc.text(`$${formatNumber(ivu)}`, pageWidth - margin, y, { align: 'right' });
        y += 7;
        doc.setFont("helvetica", "bold");
        doc.text("TOTAL ESTIMADO:", totalsX, y, { align: 'left' });
        doc.text(`$${formatNumber(totalAmount)}`, pageWidth - margin, y, { align: 'right' });
        y += 15;
        
        doc.setFontSize(9);
        doc.setFont("helvetica", "normal");
        doc.text("Términos:", margin, y); y += 5;
        const terms = [
            "- Esta estimación es válida por 30 días.",
            "- Los precios no incluyen costos de instalación o envío a menos que se indique explícitamente.",
            "- Los precios pueden variar según la disponibilidad de los productos."
        ];
        terms.forEach(term => {
            doc.text(term, margin, y);
            y += 4;
        });
    
        y += 5;
        doc.setFont("helvetica", "italic");
        doc.text("¡Esperamos poder servirle!", pageWidth / 2, y, { align: 'center' });
    
        const qrText = `Estimado Combinado ppazi\nCliente: ${client.name} ${client.lastName}\nTotal: $${formatNumber(totalAmount)}`;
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
            
            doc.setFont("helvetica", "italic");
            doc.text("¡Esperamos poder servirle!", pageWidth / 2, pageHeight - margin - 5, { align: 'center' });
        }
    
        const selectedIdsString = selectedEstimateIds.join('_').slice(0, 10);
        doc.save(`Estimado_${client.name.replace(/\s/g, '_')}_${selectedIdsString}.pdf`);
    };

    // Subtotal (sin IVU) y Total (con IVU) calculados en vivo desde los ítems + tasa del producto.
    // Se calcula en el FE para que salga correcto también en estimados guardados con el total viejo.
    const estimateTotals = (e: Estimate) => {
        let subtotal = 0, total = 0;
        for (const it of (e.items || [])) {
            let line = (it.unitPrice || 0) * (it.quantity || 0);
            const dt = (it as any).discount?.type ?? (it as any).discountType;
            const dv = (it as any).discount?.value ?? (it as any).discountValue;
            if (dt === 'percentage' && dv) line -= line * (dv / 100);
            else if (dt === 'fixed' && dv) line -= dv;
            subtotal += line;
            const rate = exemptAware(getProductById((it as any).productId || (it as any).id)?.ivuRate ?? 0.115);
            total += line + line * rate;
        }
        if (subtotal === 0 && e.totalAmount) return { subtotal: e.totalAmount, total: e.totalAmount };
        return { subtotal, total };
    };

    const columns: TableColumn<Estimate>[] = [
        { header: t('pos.estimates.col.id'), accessor: (e) => e.id.substring(0, 8).toUpperCase() },
        { header: t('pos.estimates.col.date'), accessor: (e) => new Date(e.date).toLocaleDateString() },
        { header: t('pos.estimates.col.client'), sortValue: (e) => getClientById(e.clientId)?.name || '', accessor: (e) => e.clientId ? <ClientNameLink clientId={e.clientId} name={getClientById(e.clientId)?.name || 'N/A'} /> : 'N/A' },
        { header: t('pos.estimates.col.subtotal'), accessor: (e) => `$${formatNumber(estimateTotals(e).subtotal)}`, sortable: false },
        { header: t('pos.estimates.col.total_ivu'), accessor: (e) => `$${formatNumber(estimateTotals(e).total)}`, sortable: false },
        { 
            header: t('pos.estimates.col.status'), 
            accessor: (e) => (
                 <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                    e.status === EstimateStatus.ENVIADO ? 'bg-blue-100 text-blue-700 dark:bg-blue-700 dark:text-blue-100' :
                    e.status === EstimateStatus.ACEPTADO ? 'bg-green-100 text-green-700 dark:bg-green-700 dark:text-green-100' :
                    e.status === EstimateStatus.RECHAZADO || e.status === EstimateStatus.EXPIRADO ? 'bg-red-100 text-red-700 dark:bg-red-600 dark:text-red-100' :
                    e.status === EstimateStatus.COMBINADO ? 'bg-purple-100 text-purple-700 dark:bg-purple-700 dark:text-purple-200' :
                    e.status === EstimateStatus.CONVERTIDO ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-800 dark:text-emerald-200' :
                    'bg-gray-100 text-gray-700 dark:bg-gray-600 dark:text-gray-200' // Borrador
                }`} title={e.clientDecisionAt ? `Respondida por el cliente desde su portal${e.clientDecisionNote ? `: ${e.clientDecisionNote}` : ''}` : undefined}>
                    {e.status}{e.clientDecisionAt ? ' · cliente' : ''}
                </span>
            )
        },
        {
            header: 'Venta',
            sortable: false,
            accessor: (e) => {
                const linked = ((e as any).linkedSales || []).map((l: any) => l.sale).filter(Boolean);
                return linked.length
                    ? <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300">{linked.map((s: any) => `#${s.saleNumber ?? s.id.slice(0, 6)}`).join(', ')}</span>
                    : <span className="text-xs text-neutral-400">—</span>;
            },
        },
    ];

    return (
        <div>
            <div className="flex justify-between items-center mb-6">
                <h1 className="text-2xl font-semibold text-neutral-700 dark:text-neutral-200">{t('pos.estimates.title')}</h1>
                <div className="flex items-center gap-2">
                    {selectedEstimateIds.length >= 2 && (
                        <button onClick={handleCombine} className={`${BUTTON_SECONDARY_SM_CLASSES} flex items-center`}>
                            <PlusIcon /> {t('pos.estimates.combine')} ({selectedEstimateIds.length})
                        </button>
                    )}
                    <button onClick={openModalForCreate} className={`${BUTTON_PRIMARY_SM_CLASSES} flex items-center`}>
                        <PlusIcon /> {t('pos.estimates.create')}
                    </button>
                </div>
            </div>
            <div className="mb-3 inline-flex rounded-md border border-neutral-200 dark:border-neutral-700 overflow-hidden text-sm">
                {([['active', 'Activos'], ['converted', `Convertidos (${convertedCount})`], ['all', 'Todos']] as const).map(([k, label]) => (
                    <button key={k} type="button" onClick={() => setView(k)}
                        className={`px-3 py-1.5 font-medium ${view === k ? 'bg-primary text-white' : 'bg-white dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700'}`}>
                        {label}
                    </button>
                ))}
            </div>
            <DataTable<Estimate> onRowClick={openModalForEdit}
                data={sortedEstimates}
                columns={columns}
                actions={(estimate) => {
                    const isClosed = isUsed(estimate);
                    return (
                        <div className="flex space-x-1">
                            <PermissionGate require={['estimates.manage', 'pos.sell']}>
                                <button
                                    onClick={() => handleConvertToSale(estimate)}
                                    className="p-1 text-green-600 hover:text-green-800 dark:text-green-400 disabled:opacity-30 disabled:cursor-not-allowed"
                                    title={isClosed ? t('posx.estimates.already_converted_title') : t('posx.estimates.convert_to_sale')}
                                    disabled={isClosed || estimate.status === EstimateStatus.RECHAZADO || estimate.status === EstimateStatus.EXPIRADO}
                                >
                                    <ShoppingCartIcon className="w-5 h-5" />
                                </button>
                            </PermissionGate>
                            {estimate.status === EstimateStatus.BORRADOR && (
                                <PermissionGate require="estimates.manage">
                                    <button onClick={() => sendToClient(estimate)} className="text-sky-600 dark:text-sky-400 p-1" title="Enviar al cliente (la verá en su portal para aprobarla)">
                                        <PaperAirplaneIcon className="w-5 h-5" />
                                    </button>
                                </PermissionGate>
                            )}
                            <button onClick={() => handlePrint(estimate)} className="text-primary hover:text-secondary p-1" title={t('pos.estimates.print_pdf')}><PrinterIcon className="w-5 h-5" /></button>
                            <PermissionGate require="estimates.manage">
                                <button
                                    onClick={() => openModalForEdit(estimate)}
                                    className="text-blue-600 dark:text-blue-400 p-1 disabled:opacity-30"
                                    title={t('common.edit')}
                                    disabled={isClosed}
                                >
                                    <EditIcon className="w-5 h-5" />
                                </button>
                            </PermissionGate>
                            <PermissionGate require="estimates.manage">
                                <button
                                    onClick={() => requestDelete(estimate.id)}
                                    className="text-red-600 dark:text-red-400 p-1 disabled:opacity-30"
                                    title={t('common.delete')}
                                    disabled={isClosed}
                                >
                                    <DeleteIcon className="w-5 h-5" />
                                </button>
                            </PermissionGate>
                        </div>
                    );
                }}
                selectedIds={selectedEstimateIds}
                onSelectionChange={setSelectedEstimateIds}
            />
            <EstimateFormModal 
                isOpen={showFormModal} 
                onClose={() => setShowFormModal(false)} 
                estimateToEdit={editingEstimate}
            />
            <ConfirmationModal
                isOpen={showDeleteConfirmModal}
                onClose={() => setShowDeleteConfirmModal(false)}
                onConfirm={confirmDelete}
                title={t('posx.estimates.confirm_delete_title')}
                message={t('confirm.delete.named_item', { item: t('confirm.delete.def.estimate'), name: `#${(itemToDeleteId || '').slice(-6).toUpperCase()}` })}
                confirmButtonText={t('posx.estimates.confirm_delete_btn')}
                cancelButtonText={t('confirm.cancel.btn')}
            />
            <ConfirmationModal
                isOpen={showCombineConfirm}
                onClose={() => setShowCombineConfirm(false)}
                onConfirm={confirmCombine}
                title={t('pos.estimates.confirm_combine.title')}
                message={t('pos.estimates.confirm_combine.message', { count: selectedEstimateIds.length })}
                confirmButtonText={t('pos.estimates.combine')}
                cancelButtonText={t('confirm.cancel.btn')}
            />
        </div>
    );
};
