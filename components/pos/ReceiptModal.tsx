import React, { useMemo, useEffect, useState, useRef } from 'react';
import { logoScaleOf } from '../../utils/logoScale';
import { shortRef } from '../../utils/shortRef';
import { Modal } from '../Modal';
import { BUTTON_PRIMARY_SM_CLASSES, BUTTON_SECONDARY_SM_CLASSES, BUTTON_CLOSE_SM_CLASSES } from '../../constants';
import type { ReceiptConfig } from '../../types';
import { barcodeToSvg } from '../../utils/barcode';
import { loadImageAsDataUrl, dataUrlFormat } from '../../utils/imageData';
import { isReceiptPrinterEnabled, printReceiptViaQz, getPrintFormat } from '../../services/receiptPrinter';
import { isWebUsbEnabled, printReceiptViaWebUsb } from '../../services/webusbPrinter';
import { useTranslation } from '../../contexts/GlobalSettingsContext';
import { taxLines } from '../../utils/taxBreakdown';
import { formatNumber } from '../../utils/numberFormat';
import { formatQty } from '../../utils/units';
import { plainText, receiptLineDesc } from '../../utils/receiptLineDesc';

export interface ReceiptSale {
    saleNumber: string;
    date: string; // ISO
    items: { name: string; quantity: number; unitPrice: number; note?: string; description?: string; /** unidad de venta (kg, lb…); vacío = por pieza */ unit?: string | null }[];
    subtotal: number;
    tax: number;
    /** Desglose de IVU (PR), opcional: si viene, el recibo muestra Estatal/Municipal/Reducido. */
    taxState?: number;
    taxMunicipal?: number;
    taxReduced?: number;
    discount: number;
    total: number;
    payments: { method: string; amount: number; reference?: string }[];
    changeDue?: number;
    clientName?: string;
    cashierName?: string;
    /** true cuando es una reimpresión (muestra la etiqueta DUPLICADO/REPRINT/COPY en el diseño clásico). */
    isReprint?: boolean;
    /** Etiqueta del documento arriba de los datos (p. ej. "DEVOLUCIÓN · Factura original #85"). */
    docLabel?: string;
    /** Recibo de DEVOLUCIÓN: factura devuelta, su fecha y motivo. Los pagos son el reembolso por método. */
    returnInfo?: { originalNumber?: string; originalDate?: string; reason?: string };
}

interface ReceiptModalProps {
    isOpen: boolean;
    onClose: () => void;
    sale: ReceiptSale | null;
    config: ReceiptConfig;
    /** Si true, siempre muestra el modal con el selector Recibo/Factura (usado al reimprimir),
     *  aunque el dispositivo tenga una acción "no volver a preguntar" guardada. */
    forceChoose?: boolean;
}

const esc = (s: any) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] || c));
const money = (n: number) => `$${formatNumber((Number(n) || 0))}`;

/** Construye el HTML autocontenido de la factura (para vista previa e impresión).
 *  `barcodeSvg` es opcional: el SVG del código de barras (Code128), generado async por el llamador. */
/** Factura tamaño CARTA con el diseño configurable (mismo estilo que el PDF de correo). */
function buildInvoiceLetterHTML(sale: ReceiptSale, cfg: ReceiptConfig): string {
    const d: any = (cfg as any).invoiceDesign || {};
    const L = (k: string, dflt: string) => (d.labels && d.labels[k]) || dflt;
    const headerColor = d.headerColor || '#4CAF50';
    const accentColor = d.accentColor || '#7E57C2';
    const title = sale.docLabel || d.title || 'FACTURA';
    const footerText = d.footerText != null ? d.footerText : '¡Gracias por su preferencia!';
    const showLogo = d.showLogo !== false;
    const showBusiness = d.showBusiness !== false;
    const showClient = d.showClient !== false;
    const showPay = d.showPaymentMethod !== false;
    const showNotes = d.showNotes !== false;
    const showLineDesc = !!d.showLineDescription;

    const template = d.template || 'modern';
    const bizLines = [
        showBusiness && cfg.showAddress && cfg.address ? esc(cfg.address) : '',
        showBusiness && cfg.showPhone && cfg.phone ? esc(cfg.phone) : '',
        showBusiness && cfg.showEmail && cfg.email ? esc(cfg.email) : '',
        showBusiness && cfg.showRnc && cfg.rnc ? `RNC/Reg: ${esc(cfg.rnc)}` : '',
    ].filter(Boolean).join('<br/>');
    const ls = logoScaleOf(d);
    const logoImg = showLogo && cfg.logoUrl ? `<img src="${esc(cfg.logoUrl)}" style="max-width:${Math.round(150 * ls)}px;max-height:${Math.round(70 * ls)}px;object-fit:contain;"/>` : '';
    const headerBlock = template === 'banner'
        ? `<div style="background:${headerColor};color:#fff;margin:-16mm -14mm 14px;padding:14mm 14mm 10px;display:flex;justify-content:space-between;align-items:flex-start;">
                <div>${logoImg ? `<img src="${esc(cfg.logoUrl)}" style="max-width:${Math.round(140 * ls)}px;max-height:${Math.round(60 * ls)}px;object-fit:contain;"/>` : ''}</div>
                <div style="text-align:right;">
                    ${cfg.businessName ? `<div style="font-size:17px;font-weight:800;">${esc(cfg.businessName)}</div>` : ''}
                    <div style="font-size:12px;line-height:1.5;opacity:.92;">${bizLines}</div>
                </div>
           </div>
           <div style="font-size:26px;font-weight:800;color:${accentColor};margin:0 0 12px;">${esc(title)}</div>`
        : template === 'classic'
        ? `<div style="text-align:center;margin-bottom:6px;">
                ${logoImg}
                ${cfg.businessName ? `<div style="font-size:17px;font-weight:700;margin-top:4px;">${esc(cfg.businessName)}</div>` : ''}
                <div style="color:#555;font-size:12px;line-height:1.5;">${bizLines}</div>
           </div>
           <div style="text-align:center;font-size:22px;font-weight:800;letter-spacing:1px;border-bottom:2px solid #111;padding-bottom:6px;margin:8px 0 12px;">${esc(title).toUpperCase()}</div>`
        : `<div style="display:flex;justify-content:space-between;align-items:flex-start;">
                <div>${logoImg}</div>
                <div style="text-align:right;">
                    ${cfg.businessName ? `<div style="font-size:16px;font-weight:700;">${esc(cfg.businessName)}</div>` : ''}
                    <div style="color:#555;font-size:12px;line-height:1.5;">${bizLines}</div>
                </div>
           </div>
           <div style="font-size:28px;font-weight:800;color:${accentColor};margin:18px 0 12px;">${esc(title)}</div>`;
    const thHeadStyle = template === 'classic' ? 'background:#e5e7eb;color:#111;' : `background:${headerColor};color:#fff;`;

    const rows = sale.items.map(it => `
        <tr>
            <td style="padding:8px 6px;border-bottom:1px solid #eee;">
                <div style="font-weight:600;">${esc(it.name)}</div>
                ${showLineDesc && plainText((it as any).description) ? `<div style="color:#666;font-size:11px;margin-top:2px;">${esc(plainText((it as any).description))}</div>` : ''}
                ${showNotes && it.note ? `<div style="color:#666;font-size:11px;margin-top:2px;">${esc(it.note)}</div>` : ''}
            </td>
            <td style="padding:8px 6px;border-bottom:1px solid #eee;text-align:center;">${formatQty(it.quantity, it.unit)}</td>
            <td style="padding:8px 6px;border-bottom:1px solid #eee;text-align:right;">${money(it.unitPrice)}</td>
            <td style="padding:8px 6px;border-bottom:1px solid #eee;text-align:right;font-weight:600;">${money(it.quantity * it.unitPrice)}</td>
        </tr>`).join('');

    // IVU desglosado (Estatal / Municipal / Reducido) en vez de una sola línea.
    const taxLine = taxLines(sale.tax || 0, sale, undefined, L('tax', 'IVU'))
        .map(l => `<tr><td style="text-align:right;padding:2px 8px;color:#555;">${esc(l.label)}:</td><td style="text-align:right;padding:2px 0;width:110px;">${money(l.amount)}</td></tr>`).join('');
    const changeLine = sale.changeDue && sale.changeDue > 0 ? `<tr><td style="text-align:right;padding:2px 8px;color:#555;">${esc(L('change', 'Cambio'))}:</td><td style="text-align:right;padding:2px 0;">${money(sale.changeDue)}</td></tr>` : '';

    return `
    <div style="width:210mm;min-height:auto;margin:0 auto;padding:16mm 14mm;font-family:'Segoe UI',Helvetica,Arial,sans-serif;color:#222;box-sizing:border-box;font-size:13px;">
        ${headerBlock}
        <!-- Cliente + meta -->
        <div style="display:flex;justify-content:space-between;gap:20px;margin-bottom:14px;">
            <div style="max-width:50%;">
                ${showClient && sale.clientName ? `<div style="font-weight:700;margin-bottom:2px;">${esc(L('clientHeading', 'Datos del Cliente'))}</div><div>${esc(sale.clientName)}</div>` : ''}
            </div>
            <div style="text-align:right;font-size:13px;">
                <div><strong>${esc(L('number', 'Número'))}:</strong> ${sale.saleNumber ? '#' + esc(String(sale.saleNumber)) : '—'}</div>
                <div><strong>${esc(L('date', 'Fecha'))}:</strong> ${esc(new Date(sale.date).toLocaleDateString())}</div>
                ${showPay && sale.payments && sale.payments.length ? `<div><strong>${esc(L('paymentMethod', 'Método de pago'))}:</strong> ${esc(sale.payments.map(p => p.method).join(', '))}</div>` : ''}
            </div>
        </div>
        <!-- Tabla -->
        <table style="width:100%;border-collapse:collapse;margin-top:4px;">
            <thead>
                <tr style="${thHeadStyle}">
                    <th style="padding:9px 6px;text-align:left;">${esc(L('colProduct', 'Producto'))}</th>
                    <th style="padding:9px 6px;text-align:center;width:60px;">${esc(L('colQty', 'Cant'))}</th>
                    <th style="padding:9px 6px;text-align:right;width:110px;">${esc(L('colPrice', 'Precio Unit.'))}</th>
                    <th style="padding:9px 6px;text-align:right;width:110px;">${esc(L('colTotal', 'Total'))}</th>
                </tr>
            </thead>
            <tbody>${rows}</tbody>
        </table>
        <!-- Totales -->
        <table style="margin-left:auto;margin-top:14px;border-collapse:collapse;">
            <tr><td style="text-align:right;padding:2px 8px;color:#555;">${esc(L('subtotal', 'Subtotal'))}:</td><td style="text-align:right;padding:2px 0;width:110px;">${money(sale.subtotal)}</td></tr>
            ${sale.discount > 0 ? `<tr><td style="text-align:right;padding:2px 8px;color:#555;">${esc(L('discount', 'Descuento'))}:</td><td style="text-align:right;padding:2px 0;">-${money(sale.discount)}</td></tr>` : ''}
            ${taxLine}
            <tr><td style="text-align:right;padding:6px 8px;font-size:18px;font-weight:800;color:${accentColor};">${esc(L('total', 'Total'))}:</td><td style="text-align:right;padding:6px 0;font-size:18px;font-weight:800;color:${accentColor};">${money(sale.total)}</td></tr>
            ${changeLine}
        </table>
        ${footerText ? `<div style="text-align:center;color:#999;font-size:11px;margin-top:34px;">${esc(footerText)}</div>` : ''}
    </div>`;
}

export function buildReceiptHTML(sale: ReceiptSale, cfg: ReceiptConfig, barcodeSvg?: string): string {
    const is80 = cfg.paperSize === '80mm';
    // Factura CARTA → diseño moderno configurable (no el monoespaciado).
    if (!is80) return buildInvoiceLetterHTML(sale, cfg);
    const widthCss = is80 ? '72mm' : '210mm';
    const pad = is80 ? '4mm' : '14mm';
    const fs = is80 ? '11px' : '13px';

    // ── Diseño CLÁSICO (estilo térmico ferretería) ──────────────────────────────
    if ((cfg.design ?? 'modern') === 'classic') {
        const num = `${cfg.receiptPrefix || ''}${sale.saleNumber}`;
        const d = new Date(sale.date);
        const dash = `<div style="border-top:1px solid #000;margin:4px 0;"></div>`;
        const row = (l: string, r: string, bold = false) =>
            `<div style="display:flex;justify-content:space-between;${bold ? 'font-weight:700;' : ''}"><span>${esc(l)}</span><span>${esc(r)}</span></div>`;
        const itemCount = sale.items.reduce((s, it) => s + it.quantity, 0);
        // Sin IVU (tasas en 0 o venta exenta) → no se imprime ninguna línea de impuesto.
        const taxRows = !((sale.tax || 0) > 0)
            ? ''
            : (sale.taxState || sale.taxMunicipal || sale.taxReduced)
            ? `${sale.taxState ? row('+ Estatal', money(sale.taxState)) : ''}${sale.taxReduced ? row('+ Reducido', money(sale.taxReduced)) : ''}${sale.taxMunicipal ? row('+ Municipal', money(sale.taxMunicipal)) : ''}`
            : (cfg.showTaxBreakdown ? row('+ IVU', money(sale.tax)) : '');
        const reprint = sale.isReprint && cfg.reprintLabel ? `<div style="text-align:center;font-weight:700;">${esc(cfg.reprintLabel)}</div>` : '';
        const legal = [cfg.returnPolicyText, cfg.thankYouText, cfg.paymentTermsText]
            .filter(Boolean).map(txt => `<div style="text-align:center;margin-top:6px;">${esc(txt)}</div>`).join('');
        const barcode = cfg.showBarcode
            ? `<div style="text-align:center;margin-top:10px;">${barcodeSvg
                ? `<div style="height:50px;">${barcodeSvg}</div>`
                : ''}<div style="letter-spacing:2px;">${esc(num)}</div></div>`
            : '';
        return `
            <div style="width:${widthCss};margin:0 auto;padding:${pad};font-family:'Courier New',monospace;font-size:${fs};color:#000;box-sizing:border-box;">
                <div style="text-align:center;">
                    ${cfg.showLogo && cfg.logoUrl ? `<img src="${esc(cfg.logoUrl)}" style="max-width:${is80 ? '120px' : '160px'};max-height:70px;object-fit:contain;margin:0 auto 4px;display:block;"/>` : ''}
                    ${cfg.businessName ? `<div style="font-weight:700;font-size:${is80 ? '15px' : '20px'};letter-spacing:1px;">${esc(cfg.businessName)}</div>` : ''}
                    ${cfg.showAddress && cfg.address ? `<div>${esc(cfg.address)}</div>` : ''}
                    ${cfg.showPhone && cfg.phone ? `<div>Tel: ${esc(cfg.phone)}</div>` : ''}
                    ${cfg.showRnc && cfg.rnc ? `<div>${esc(cfg.rnc)}</div>` : ''}
                </div>
                <div style="display:flex;justify-content:space-between;margin-top:6px;"><span>${esc(d.toLocaleDateString())}</span><span>${esc(d.toLocaleTimeString())}</span></div>
                ${sale.returnInfo
                    ? `<div style="text-align:center;font-weight:700;margin:4px 0;font-size:${is80 ? '14px' : '16px'};">Devolución - Void</div><div style="text-align:center;">Recibo : ${esc(num)}</div>${sale.cashierName ? `<div>CAJERO: ${esc(sale.cashierName)}</div>` : ''}`
                    : `<div style="text-align:center;font-weight:700;margin:4px 0;font-size:${is80 ? '13px' : '15px'};">Recibo : ${esc(num)}</div>
                ${sale.docLabel ? `<div style="text-align:center;font-weight:700;">${esc(sale.docLabel)}</div>` : ''}`}
                ${reprint}
                ${dash}
                ${sale.items.map(it => `
                    <div>${esc(it.name)}</div>
                    <div style="display:flex;justify-content:space-between;"><span style="padding-left:10px;">${formatQty(it.quantity, it.unit)}@ ${money(it.unitPrice)}</span><span>${money(it.quantity * it.unitPrice)}</span></div>
                    ${receiptLineDesc(it, cfg) ? `<div style="padding-left:10px;font-size:0.9em;">${esc(receiptLineDesc(it, cfg))}</div>` : ''}
                    ${it.note ? `<div style="font-style:italic;padding-left:10px;">* ${esc(it.note)}</div>` : ''}
                `).join('')}
                ${dash}
                ${sale.returnInfo ? `${sale.returnInfo.originalNumber ? row('Factura', `${cfg.receiptPrefix || ''}${sale.returnInfo.originalNumber}`) : ''}${sale.returnInfo.originalDate ? row('Fecha', new Date(sale.returnInfo.originalDate).toLocaleDateString()) : ''}${sale.returnInfo.reason ? `<div>Motivo: ${esc(sale.returnInfo.reason)}</div>` : ''}${dash}` : ''}
                ${row(`${itemCount}  Artículos      SUBTOTAL`, money(sale.subtotal), true)}
                ${sale.discount > 0 ? row('Descuento', `-${money(sale.discount)}`) : ''}
                ${taxRows}
                <div style="font-size:${is80 ? '14px' : '16px'};margin-top:2px;">${row(sale.returnInfo ? 'TOTAL DEVUELTO' : 'TOTAL', money(sale.total), true)}</div>
                ${sale.payments.map(p => row(sale.returnInfo ? `Reembolso ${p.method}` : p.method, money(p.amount))).join('')}
                ${sale.changeDue && sale.changeDue > 0 ? row('Cambio', money(sale.changeDue), true) : ''}
                ${dash}
                ${sale.returnInfo ? `<div style="margin-top:14px;">Firma cliente: ____________________</div>` : legal}
                ${reprint}
                ${sale.returnInfo ? '' : barcode}
            </div>`;
    }

    const line = (label: string, value: string, bold = false) =>
        `<div style="display:flex;justify-content:space-between;${bold ? 'font-weight:700;' : ''}"><span>${esc(label)}</span><span>${esc(value)}</span></div>`;

    const header = `
        <div style="text-align:center;margin-bottom:8px;">
            ${cfg.showLogo && cfg.logoUrl ? `<img src="${esc(cfg.logoUrl)}" style="max-width:${is80 ? '120px' : '160px'};max-height:80px;object-fit:contain;margin:0 auto 6px;display:block;"/>` : ''}
            ${cfg.businessName ? `<div style="font-size:${is80 ? '14px' : '18px'};font-weight:700;">${esc(cfg.businessName)}</div>` : ''}
            ${cfg.showRnc && cfg.rnc ? `<div>RNC/Reg: ${esc(cfg.rnc)}</div>` : ''}
            ${cfg.showAddress && cfg.address ? `<div>${esc(cfg.address)}</div>` : ''}
            ${cfg.showPhone && cfg.phone ? `<div>Tel: ${esc(cfg.phone)}</div>` : ''}
            ${cfg.showEmail && cfg.email ? `<div>${esc(cfg.email)}</div>` : ''}
        </div>`;

    const meta = `
        <div style="border-top:1px dashed #999;border-bottom:1px dashed #999;padding:6px 0;margin-bottom:6px;">
            ${line(sale.returnInfo ? 'Devolución #' : 'Factura #', sale.saleNumber)}
            ${line('Fecha', new Date(sale.date).toLocaleString())}
            ${sale.returnInfo?.originalNumber ? line('Factura devuelta', `${cfg.receiptPrefix || ''}${sale.returnInfo.originalNumber}`) : ''}
            ${sale.returnInfo?.originalDate ? line('Fecha factura', new Date(sale.returnInfo.originalDate).toLocaleDateString()) : ''}
            ${sale.returnInfo?.reason ? line('Motivo', sale.returnInfo.reason) : ''}
            ${cfg.showClient && sale.clientName ? line('Cliente', sale.clientName) : ''}
            ${cfg.showCashier && sale.cashierName ? line('Cajero', sale.cashierName) : ''}
        </div>`;

    const itemsRows = sale.items.map(it => `
        <tr>
            <td style="padding:2px 0;">${esc(it.name)}<br/><span style="color:#666;">${formatQty(it.quantity, it.unit)} x ${money(it.unitPrice)}</span>${receiptLineDesc(it, cfg) ? `<br/><span style="color:#666;font-size:0.9em;">${esc(receiptLineDesc(it, cfg))}</span>` : ''}${it.note ? `<br/><span style="color:#555;font-style:italic;">* ${esc(it.note)}</span>` : ''}</td>
            <td style="padding:2px 0;text-align:right;vertical-align:top;">${money(it.quantity * it.unitPrice)}</td>
        </tr>`).join('');

    const totals = `
        <div style="border-top:1px dashed #999;padding-top:6px;margin-top:4px;">
            ${line('Subtotal', money(sale.subtotal))}
            ${sale.discount > 0 ? line('Descuento', `-${money(sale.discount)}`) : ''}
            ${!((sale.tax || 0) > 0) ? '' : (sale.taxState || sale.taxMunicipal || sale.taxReduced)
                ? `${sale.taxState ? line('IVU Estatal', money(sale.taxState)) : ''}${sale.taxMunicipal ? line('IVU Municipal', money(sale.taxMunicipal)) : ''}${sale.taxReduced ? line('IVU Reducido', money(sale.taxReduced)) : ''}`
                : (cfg.showTaxBreakdown ? line('IVU', money(sale.tax)) : '')}
            <div style="font-size:${is80 ? '14px' : '16px'};margin-top:4px;">${line(sale.returnInfo ? 'TOTAL DEVUELTO' : 'TOTAL', money(sale.total), true)}</div>
        </div>`;

    const pays = `
        <div style="border-top:1px dashed #999;padding-top:6px;margin-top:6px;">
            ${sale.payments.map(p => `
                ${line(sale.returnInfo ? `Reembolso ${p.method}` : p.method, money(p.amount))}
                ${p.reference ? `<div style="color:#555;font-size:${is80 ? '10px' : '11px'};margin-left:8px;">Ref: ${esc(shortRef(p.reference))}</div>` : ''}
            `).join('')}
            ${sale.changeDue && sale.changeDue > 0 ? line('Cambio', money(sale.changeDue), true) : ''}
        </div>`;

    const footer = cfg.showFooter && cfg.footerNote
        ? `<div style="text-align:center;margin-top:10px;white-space:pre-wrap;color:#333;">${esc(cfg.footerNote)}</div>` : '';
    const headerNote = cfg.headerNote ? `<div style="text-align:center;margin-bottom:6px;white-space:pre-wrap;">${esc(cfg.headerNote)}</div>` : '';

    return `
        <div style="width:${widthCss};margin:0 auto;padding:${pad};font-family:'Courier New',monospace;font-size:${fs};color:#111;box-sizing:border-box;">
            ${header}
            ${headerNote}
            ${sale.docLabel ? `<div style="text-align:center;font-weight:700;margin-bottom:6px;">${esc(sale.docLabel)}</div>` : ''}
            ${meta}
            <table style="width:100%;border-collapse:collapse;">${itemsRows}</table>
            ${totals}
            ${pays}
            ${footer}
        </div>`;
}

const hexToRgb = (hex: string): [number, number, number] => {
    const m = /^#?([0-9a-f]{6})$/i.exec((hex || '').trim());
    if (!m) return [76, 175, 80];
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/**
 * Genera el PDF del recibo/factura. Por defecto lo descarga (doc.save). Con `{ returnBlob: true }`
 * devuelve el Blob sin descargar: lo usa la página pública de pago para abrirlo de forma fiable en
 * móviles (Safari iOS bloquea la descarga si ocurre después de esperas asíncronas).
 */
/** Descripción de la línea en el PDF del recibo (máx. 3 renglones, letra pequeña). Devuelve la nueva y. */
function pdfDesc(doc: any, desc: string, M: number, W: number, y: number): number {
    if (!desc) return y;
    doc.setFontSize(7.5); doc.setTextColor(90);
    const lines: string[] = doc.splitTextToSize(desc, W - 2 * M - 3).slice(0, 3);
    for (const ln of lines) { doc.text(ln, M + 3, y); y += 3.2; }
    doc.setTextColor(0); doc.setFontSize(9);
    return y + 1;
}

export async function generatePDF(sale: ReceiptSale, cfg: ReceiptConfig, opts?: { returnBlob?: boolean }): Promise<Blob | void> {
    const { jsPDF } = await import('jspdf');
    const isLetter = cfg.paperSize === 'letter';
    const doc = new jsPDF({ unit: 'mm', format: isLetter ? 'letter' : [80, 200] });
    const W = doc.internal.pageSize.getWidth();
    const M = isLetter ? 14 : 4;
    let y = 10;

    // ── Factura CARTA: diseño moderno configurable (mismo estilo que el correo) ──
    if (isLetter) {
        const { default: autoTable } = await import('jspdf-autotable');
        const dz: any = (cfg as any).invoiceDesign || {};
        const L = (k: string, dflt: string) => (dz.labels && dz.labels[k]) || dflt;
        const headerRgb = hexToRgb(dz.headerColor || '#4CAF50');
        const accentRgb = hexToRgb(dz.accentColor || '#7E57C2');
        const showLogo = dz.showLogo !== false, showBusiness = dz.showBusiness !== false;
        const showClient = dz.showClient !== false, showPay = dz.showPaymentMethod !== false, showNotes = dz.showNotes !== false;
        const RM = W - M;
        let yy = 16;
        if (showLogo && cfg.logoUrl) {
            const logoData = await loadImageAsDataUrl(cfg.logoUrl);
            if (logoData) { try { doc.addImage(logoData, dataUrlFormat(logoData), M, yy, 34, 17); } catch { /* ignore */ } }
        }
        doc.setFont('helvetica', 'bold').setFontSize(14).setTextColor(20);
        if (cfg.businessName) doc.text(cfg.businessName, RM, yy + 4, { align: 'right' });
        doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(90);
        let hy = yy + 9;
        if (showBusiness) {
            [cfg.showAddress && cfg.address, cfg.showPhone && cfg.phone, cfg.showEmail && cfg.email, cfg.showRnc && cfg.rnc ? `RNC/Reg: ${cfg.rnc}` : '']
                .filter(Boolean).forEach(line => { doc.text(String(line), RM, hy, { align: 'right' }); hy += 4.5; });
        }
        yy = Math.max(yy + 20, hy) + 6;
        doc.setFont('helvetica', 'bold').setFontSize(24).setTextColor(accentRgb[0], accentRgb[1], accentRgb[2]);
        doc.text(dz.title || 'FACTURA', M, yy); yy += 8;
        doc.setFontSize(10); doc.setTextColor(40);
        const metaY = yy;
        if (showClient && sale.clientName) {
            doc.setFont('helvetica', 'bold').text(L('clientHeading', 'Datos del Cliente'), M, yy);
            doc.setFont('helvetica', 'normal').text(sale.clientName, M, yy + 5);
        }
        doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(40);
        doc.text(`${L('number', 'Número')}: ${sale.saleNumber ? '#' + sale.saleNumber : '—'}`, RM, metaY, { align: 'right' });
        doc.text(`${L('date', 'Fecha')}: ${new Date(sale.date).toLocaleDateString()}`, RM, metaY + 5, { align: 'right' });
        if (showPay && sale.payments?.length) doc.text(`${L('paymentMethod', 'Método de pago')}: ${sale.payments.map(p => p.method).join(', ')}`, RM, metaY + 10, { align: 'right' });
        yy = metaY + 18;
        autoTable(doc, {
            startY: yy,
            head: [[L('colProduct', 'Producto'), L('colQty', 'Cant'), L('colPrice', 'Precio Unit.'), L('colTotal', 'Total')]],
            body: sale.items.map(it => [
                it.name + (showNotes && it.note ? `\n${it.note}` : ''),
                formatQty(it.quantity, it.unit), money(it.unitPrice), money(it.quantity * it.unitPrice),
            ]),
            theme: 'grid',
            headStyles: { fillColor: headerRgb, textColor: 255, halign: 'center' },
            columnStyles: { 0: { halign: 'left' }, 1: { halign: 'center' }, 2: { halign: 'right' }, 3: { halign: 'right' } },
            styles: { fontSize: 9, cellPadding: 2.5 },
            margin: { left: M, right: M },
        });
        let ty = (doc as any).lastAutoTable.finalY + 8;
        const totRow = (l: string, v: string, big = false) => {
            doc.setFont('helvetica', big ? 'bold' : 'normal').setFontSize(big ? 14 : 10);
            if (big) doc.setTextColor(accentRgb[0], accentRgb[1], accentRgb[2]); else doc.setTextColor(70);
            doc.text(l, RM - 40, ty, { align: 'right' }); doc.text(v, RM, ty, { align: 'right' }); ty += big ? 8 : 6;
        };
        totRow(`${L('subtotal', 'Subtotal')}:`, money(sale.subtotal));
        if (sale.discount > 0) totRow(`${L('discount', 'Descuento')}:`, `-${money(sale.discount)}`);
        for (const l of taxLines(sale.tax || 0, sale, undefined, L('tax', 'IVU'))) totRow(`${l.label}:`, money(l.amount));
        totRow(`${L('total', 'Total')}:`, money(sale.total), true);
        if (sale.changeDue && sale.changeDue > 0) totRow(`${L('change', 'Cambio')}:`, money(sale.changeDue));
        const footerText = dz.footerText != null ? dz.footerText : '¡Gracias por su preferencia!';
        if (footerText) { doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(150); doc.text(footerText, W / 2, doc.internal.pageSize.getHeight() - 20, { align: 'center' }); }
        if (opts?.returnBlob) return doc.output('blob');
        doc.save(`factura-${sale.saleNumber}.pdf`);
        return;
    }
    const center = (txt: string, size: number, bold = false) => {
        doc.setFontSize(size); doc.setFont('courier', bold ? 'bold' : 'normal');
        doc.text(txt, W / 2, y, { align: 'center' }); y += size * 0.5;
    };
    const row = (l: string, r: string, bold = false) => {
        doc.setFontSize(9); doc.setFont('courier', bold ? 'bold' : 'normal');
        doc.text(l, M, y); doc.text(r, W - M, y, { align: 'right' }); y += 4.5;
    };
    // ── Diseño CLÁSICO (mismo estilo que el recibo térmico) ──
    if ((cfg.design ?? 'modern') === 'classic') {
        const num = `${cfg.receiptPrefix || ''}${sale.saleNumber}`;
        const d = new Date(sale.date);
        if (cfg.showLogo && cfg.logoUrl?.startsWith('data:image')) { try { doc.addImage(cfg.logoUrl, 'PNG', W / 2 - 15, y, 30, 15); y += 18; } catch { /* ignore */ } }
        if (cfg.businessName) center(cfg.businessName, 14, true);
        if (cfg.showAddress && cfg.address) center(cfg.address, 8);
        if (cfg.showPhone && cfg.phone) center(`Tel: ${cfg.phone}`, 8);
        if (cfg.showRnc && cfg.rnc) center(cfg.rnc, 8);
        y += 2;
        row(d.toLocaleDateString(), d.toLocaleTimeString());
        center(`Recibo : ${num}`, 11, true);
        if (sale.isReprint && cfg.reprintLabel) center(cfg.reprintLabel, 9, true);
        y += 1; doc.line(M, y, W - M, y); y += 4;
        sale.items.forEach(it => {
            doc.setFontSize(9); doc.setFont('courier', 'normal');
            doc.text(it.name.slice(0, isLetter ? 60 : 22), M, y);
            doc.text(money(it.quantity * it.unitPrice), W - M, y, { align: 'right' }); y += 4;
            doc.setTextColor(120); doc.text(`  ${formatQty(it.quantity, it.unit)}@ ${money(it.unitPrice)}`, M, y); doc.setTextColor(0); y += 4.5;
            y = pdfDesc(doc, receiptLineDesc(it, cfg), M, W, y);
        });
        doc.line(M, y, W - M, y); y += 4;
        const count = sale.items.reduce((s, i) => s + i.quantity, 0);
        row(`${count} Articulos  SUBTOTAL`, money(sale.subtotal), true);
        if (sale.discount > 0) row('Descuento', `-${money(sale.discount)}`);
        if ((sale.tax || 0) > 0) {
            if (sale.taxState || sale.taxMunicipal || sale.taxReduced) {
                if (sale.taxState) row('+ Estatal', money(sale.taxState));
                if (sale.taxReduced) row('+ Reducido', money(sale.taxReduced));
                if (sale.taxMunicipal) row('+ Municipal', money(sale.taxMunicipal));
            } else if (cfg.showTaxBreakdown) row('+ IVU', money(sale.tax));
        }
        row('TOTAL', money(sale.total), true);
        sale.payments.forEach(p => row(p.method, money(p.amount)));
        if (sale.changeDue && sale.changeDue > 0) row('Cambio', money(sale.changeDue), true);
        y += 3; doc.line(M, y, W - M, y); y += 4;
        [cfg.returnPolicyText, cfg.thankYouText, cfg.paymentTermsText].forEach(txt => { if (txt) center(txt, 8); });
        if (cfg.showBarcode) { y += 2; center(num, 12, true); }
        if (opts?.returnBlob) return doc.output('blob');
        doc.save(`factura-${num}.pdf`);
        return;
    }

    if (cfg.showLogo && cfg.logoUrl?.startsWith('data:image')) {
        try { doc.addImage(cfg.logoUrl, 'PNG', W / 2 - 15, y, 30, 15); y += 18; } catch { /* ignore */ }
    }
    if (cfg.businessName) center(cfg.businessName, 13, true);
    if (cfg.showRnc && cfg.rnc) center(`RNC/Reg: ${cfg.rnc}`, 8);
    if (cfg.showAddress && cfg.address) center(cfg.address, 8);
    if (cfg.showPhone && cfg.phone) center(`Tel: ${cfg.phone}`, 8);
    if (cfg.showEmail && cfg.email) center(cfg.email, 8);
    y += 2;
    row(`Factura #${sale.saleNumber}`, '');
    row('Fecha', new Date(sale.date).toLocaleString());
    if (cfg.showClient && sale.clientName) row('Cliente', sale.clientName);
    if (cfg.showCashier && sale.cashierName) row('Cajero', sale.cashierName);
    y += 1; doc.line(M, y, W - M, y); y += 4;
    sale.items.forEach(it => {
        doc.setFontSize(9); doc.setFont('courier', 'normal');
        doc.text(it.name.slice(0, isLetter ? 60 : 22), M, y);
        doc.text(money(it.quantity * it.unitPrice), W - M, y, { align: 'right' }); y += 4;
        doc.setTextColor(120); doc.text(`  ${formatQty(it.quantity, it.unit)} x ${money(it.unitPrice)}`, M, y); doc.setTextColor(0); y += 4.5;
        y = pdfDesc(doc, receiptLineDesc(it, cfg), M, W, y);
    });
    doc.line(M, y, W - M, y); y += 4;
    row('Subtotal', money(sale.subtotal));
    if (sale.discount > 0) row('Descuento', `-${money(sale.discount)}`);
    if (cfg.showTaxBreakdown) for (const l of taxLines(sale.tax || 0, sale)) row(l.label, money(l.amount));
    row('TOTAL', money(sale.total), true);
    y += 1; doc.line(M, y, W - M, y); y += 4;
    sale.payments.forEach(p => row(p.method + (p.reference ? ` (${shortRef(p.reference)})` : ''), money(p.amount)));
    if (sale.changeDue && sale.changeDue > 0) row('Cambio', money(sale.changeDue), true);
    if (cfg.showFooter && cfg.footerNote) { y += 4; center(cfg.footerNote, 8); }
    if (opts?.returnBlob) return doc.output('blob');
    doc.save(`factura-${sale.saleNumber}.pdf`);
}

/**
 * Imprime el recibo por el driver del sistema (device-agnostic: cualquier impresora térmica
 * instalada en Windows, sea USB o de red). Para 80mm declara `@page size: 80mm auto; margin:0`
 * para que el driver imprima el rollo continuo con el ancho correcto (no como carta con márgenes).
 * Usa un iframe oculto (más confiable que window.open; no lo bloquea el popup blocker).
 */
/** Se resuelve cuando ya se lanzó la impresión (el navegador muestra su diálogo). */
export function printReceipt(html: string, paperSize: '80mm' | 'letter' = '80mm'): Promise<void> {
    const pageCss = paperSize === '80mm'
        ? '@page { size: 80mm auto; margin: 0; }'
        : '@page { size: letter; margin: 12mm; }';
    const doc = `<!doctype html><html><head><meta charset="utf-8"><title>Factura</title>
<style>
  ${pageCss}
  html, body { margin: 0; padding: 0; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
</style></head><body>${html}</body></html>`;

    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
    document.body.appendChild(iframe);

    const win = iframe.contentWindow;
    if (!win) { document.body.removeChild(iframe); return Promise.resolve(); }

    win.document.open();
    win.document.write(doc);
    win.document.close();

    const cleanup = () => { setTimeout(() => { try { document.body.removeChild(iframe); } catch { /* ya removido */ } }, 1500); };
    return new Promise(resolve => {
        const doPrint = () => {
            try { win.focus(); win.print(); } catch { /* impresión cancelada */ }
            cleanup();
            resolve();
        };
        // Esperar a que carguen recursos (logo, etc.) antes de imprimir.
        if (win.document.readyState === 'complete') setTimeout(doPrint, 250);
        else win.onload = () => setTimeout(doPrint, 250);
    });
}

/**
 * Imprime el recibo por la mejor vía disponible: si hay una impresora de recibos configurada
 * por QZ Tray, imprime ahí (silencioso, con corte, sin espacio blanco); si no, o si QZ falla,
 * cae al diálogo del navegador.
 */
export function printReceiptSmart(_html: string, sale: ReceiptSale, cfg: ReceiptConfig, formatOverride?: 'recibo' | 'factura') {
    // Formato: el elegido en este momento (override, p. ej. al reimprimir) o el sticky del dispositivo.
    const format = formatOverride || getPrintFormat();
    const paper: '80mm' | 'letter' = format === 'factura' ? 'letter' : '80mm';
    const useHtml = buildReceiptHTML(sale, { ...cfg, paperSize: paper });

    // WebUSB (sin QZ Tray): solo para el recibo térmico (la factura carta es HTML → navegador/QZ).
    if (format !== 'factura' && isWebUsbEnabled()) {
        printReceiptViaWebUsb(sale, cfg).catch((e) => {
            console.error('Impresión por WebUSB falló, uso el diálogo del navegador:', e);
            printReceipt(useHtml, paper);
        });
        return;
    }

    if (isReceiptPrinterEnabled()) {
        // recibo → ESC/POS (no usa html); factura → html carta a su impresora.
        printReceiptViaQz(sale, cfg, format, format === 'factura' ? useHtml : undefined).catch((e) => {
            console.error('Impresión por QZ falló, uso el diálogo del navegador:', e);
            printReceipt(useHtml, paper);
        });
        return;
    }
    printReceipt(useHtml, paper);
}

// Preferencia POR DISPOSITIVO (la impresora es local a cada caja) de qué hacer al finalizar la venta.
export type ReceiptAction = 'ask' | 'print' | 'download';
const RECEIPT_ACTION_KEY = 'pazzi_receipt_action';
export function getReceiptAction(): ReceiptAction {
    try { const v = localStorage.getItem(RECEIPT_ACTION_KEY); return v === 'print' || v === 'download' ? v : 'ask'; } catch { return 'ask'; }
}
export function setReceiptAction(v: ReceiptAction) {
    try { if (v === 'ask') localStorage.removeItem(RECEIPT_ACTION_KEY); else localStorage.setItem(RECEIPT_ACTION_KEY, v); } catch { /* almacenamiento no disponible */ }
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({ isOpen, onClose, sale, config, forceChoose }) => {
    const { t } = useTranslation();
    const [barcode, setBarcode] = useState('');
    // Formato elegido para ESTA impresión: recibo térmico (80mm) o factura carta. Arranca en el
    // formato sticky del dispositivo y el usuario lo puede cambiar (requisito: ambas opciones a mano).
    const [fmt, setFmt] = useState<'recibo' | 'factura'>(() => (getPrintFormat() === 'factura' ? 'factura' : 'recibo'));
    useEffect(() => { if (isOpen) setFmt(getPrintFormat() === 'factura' ? 'factura' : 'recibo'); }, [isOpen]);
    const effConfig = useMemo(() => ({ ...config, paperSize: (fmt === 'factura' ? 'letter' : '80mm') as '80mm' | 'letter' }), [config, fmt]);
    useEffect(() => {
        let alive = true;
        if (sale && (config.design ?? 'modern') === 'classic' && config.showBarcode) {
            barcodeToSvg(`${config.receiptPrefix || ''}${sale.saleNumber}`).then(svg => { if (alive) setBarcode(svg); });
        } else setBarcode('');
        return () => { alive = false; };
    }, [sale, config]);
    const html = useMemo(() => (sale ? buildReceiptHTML(sale, effConfig, barcode) : ''), [sale, effConfig, barcode]);
    const [dontAsk, setDontAsk] = useState(false);
    // Evita ejecutar la acción dos veces para el mismo recibo (re-render / StrictMode).
    const handledRef = useRef<string | null>(null);
    const pref = getReceiptAction();

    // Al abrir un recibo nuevo: si hay preferencia guardada, ejecuta la acción y cierra sin preguntar.
    // Si no, respeta la impresión automática del config. (Al reimprimir, forceChoose desactiva esto
    // para que el cajero siempre pueda elegir recibo o factura.)
    useEffect(() => {
        if (forceChoose) return;
        if (!(isOpen && sale && html)) return;
        if (handledRef.current === sale.saleNumber) return; // ya procesado este recibo
        if (pref === 'print') { handledRef.current = sale.saleNumber; printReceiptSmart(html, sale, config); onClose(); return; }
        if (pref === 'download') { handledRef.current = sale.saleNumber; generatePDF(sale, config); onClose(); return; }
        if (config.autoPrint) { handledRef.current = sale.saleNumber; const t = setTimeout(() => printReceiptSmart(html, sale, config), 150); return () => clearTimeout(t); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen, sale, html, forceChoose]);

    // Al cerrar, olvidar el recibo procesado para permitir reimprimir la MISMA factura otra vez.
    useEffect(() => { if (!isOpen) handledRef.current = null; }, [isOpen]);

    if (!sale) return null;
    // Con preferencia activa no mostramos el modal (el efecto ya ejecutó la acción) — salvo reimpresión.
    if (!forceChoose && pref !== 'ask') return null;

    // Ejecuta la acción elegida; si marcó "no volver a preguntar", la guarda y cierra.
    // Al reimprimir (forceChoose) NO se guarda la preferencia: el formato es solo para esta vez.
    const doAction = (action: 'print' | 'download') => {
        if (dontAsk && !forceChoose) setReceiptAction(action);
        if (action === 'print') printReceiptSmart(html, sale, effConfig, fmt);
        else generatePDF(sale, effConfig);
        if (dontAsk || forceChoose) onClose();
    };

    const fmtBtn = (v: 'recibo' | 'factura', label: string) => (
        <button
            type="button"
            onClick={() => setFmt(v)}
            className={`flex-1 py-2 px-3 rounded-md text-sm font-medium border transition-colors ${fmt === v ? 'border-primary bg-primary/10 text-primary ring-1 ring-primary' : 'border-neutral-300 dark:border-neutral-600 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-700'}`}
        >
            {label}
        </button>
    );

    return (
        <Modal isOpen={isOpen} onClose={onClose} title="Factura / Recibo" size={fmt === 'factura' ? '3xl' : 'md'}>
            <div className="space-y-4">
                <div>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-1">{t('posx.receipt.format')}</p>
                    <div className="flex gap-2">
                        {fmtBtn('recibo', t('posx.receipt.format_receipt'))}
                        {fmtBtn('factura', t('posx.receipt.format_invoice'))}
                    </div>
                </div>
                {/* overflow-auto (ambos ejes) + bloque con mx-auto/w-max: la factura tamaño carta
                    (210mm) ya no se recorta a los lados; se puede hacer scroll horizontal si no cabe. */}
                <div className="bg-neutral-100 dark:bg-neutral-900 rounded-md p-3 max-h-[65vh] overflow-auto">
                    <div className="pazzi-paper bg-white shadow-sm mx-auto w-max max-w-full" dangerouslySetInnerHTML={{ __html: html }} />
                </div>
                {!forceChoose && (
                    <label className="flex items-center gap-2 text-sm text-neutral-600 dark:text-neutral-300 select-none">
                        <input type="checkbox" checked={dontAsk} onChange={e => setDontAsk(e.target.checked)} className="h-4 w-4" />
                        No volver a preguntar (usar siempre la acción que elija ahora)
                    </label>
                )}
                <div className="flex justify-end gap-2">
                    <button onClick={onClose} className={BUTTON_CLOSE_SM_CLASSES}>Cerrar</button>
                    <button onClick={() => doAction('download')} className={BUTTON_SECONDARY_SM_CLASSES}>📄 Descargar PDF</button>
                    <button onClick={() => doAction('print')} className={BUTTON_PRIMARY_SM_CLASSES}>🖨️ Imprimir</button>
                </div>
            </div>
        </Modal>
    );
};
