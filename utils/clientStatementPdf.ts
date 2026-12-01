import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { ClientStatement } from '../services/clients';
import type { InvoicePdfBusiness } from './invoiceClientPdf';
import { loadImageAsDataUrl, dataUrlFormat } from './imageData';
import { logoScaleOf } from './logoScale';
import { clientDocName } from './clientName';
import { formatDate } from './dateFormat';

const money = (n: number) => `$${(Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** Fecha con el formato del negocio (Configuración › formato de fecha). */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const fmtDate = (d: string | null | undefined, _tz?: string) => (d ? formatDate(d) : '—');
/** YYYY-MM-DD (día del negocio) → formato del negocio. */
const fmtDay = (k: string | null) => (k ? formatDate(new Date(`${k}T12:00:00`)) : '');

const ACCENT: [number, number, number] = [76, 175, 80];
const RED: [number, number, number] = [198, 40, 40];

export function statementPeriodLabel(st: Pick<ClientStatement, 'mode' | 'from' | 'to'>): string {
    if (st.mode === 'selected') return 'Documentos seleccionados';
    if (st.from && st.to) return `${fmtDay(st.from)} al ${fmtDay(st.to)}`;
    if (st.from) return `Desde ${fmtDay(st.from)}`;
    if (st.to) return `Hasta ${fmtDay(st.to)}`;
    return 'Todo el historial';
}

function buildStatementDoc(st: ClientStatement, biz: InvoicePdfBusiness, logo: string | null): jsPDF {
    const doc = new jsPDF({ unit: 'pt', format: 'letter' });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const M = 40;
    const tz = st.timezone;
    let y = M;

    // ── Encabezado: logo a la izquierda, negocio a la derecha ──
    const d = biz.design || {};
    let logoBottom = y;
    if (logo && d.showLogo !== false) {
        try {
            const ls = logoScaleOf(d);
            const maxW = 110 * ls, maxH = 55 * ls;
            const props = doc.getImageProperties(logo);
            const ratio = props.width && props.height ? props.width / props.height : maxW / maxH;
            let w = maxW, h = maxW / ratio;
            if (h > maxH) { h = maxH; w = maxH * ratio; }
            doc.addImage(logo, dataUrlFormat(logo), M, y, w, h, undefined, 'FAST');
            logoBottom = y + h + 6;
        } catch { /* logo inválido */ }
    }
    let by = y + 6;
    if (biz.businessName) {
        doc.setFont('helvetica', 'bold').setFontSize(13).setTextColor(17, 17, 17);
        doc.text(biz.businessName, pageW - M, by, { align: 'right' });
        by += 15;
    }
    doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(85, 85, 85);
    [biz.address, biz.phone, biz.email, biz.rnc ? `RNC/Reg: ${biz.rnc}` : ''].filter(Boolean).forEach(line => {
        doc.text(String(line), pageW - M, by, { align: 'right' });
        by += 12;
    });
    y = Math.max(logoBottom, by) + 10;

    // ── Título ──
    doc.setFillColor(...ACCENT).rect(M, y, pageW - 2 * M, 26, 'F');
    doc.setFont('helvetica', 'bold').setFontSize(14).setTextColor(255, 255, 255);
    doc.text('ESTADO DE CUENTA', M + 10, y + 17.5);
    doc.setFont('helvetica', 'normal').setFontSize(9);
    doc.text(statementPeriodLabel(st), pageW - M - 10, y + 17, { align: 'right' });
    y += 40;

    // ── Cliente (izq.) y datos del estado (der.) ──
    const c = st.client;
    const clientName = clientDocName(c) || 'Cliente';
    doc.setFont('helvetica', 'bold').setFontSize(8).setTextColor(120, 120, 120).text('CLIENTE', M, y);
    doc.setFont('helvetica', 'bold').setFontSize(11).setTextColor(17, 17, 17).text(clientName, M, y + 14);
    let cy = y + 27;
    doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(70, 70, 70);
    [c.companyName && c.companyName !== clientName ? c.companyName : '', c.address, c.phone, c.email].filter(Boolean).forEach(line => {
        const lines = doc.splitTextToSize(String(line), 260);
        doc.text(lines, M, cy);
        cy += 11 * lines.length;
    });

    const rx = pageW - M;
    const info: [string, string][] = [
        ['Fecha de emisión', fmtDate(st.generatedAt, tz)],
        ...(st.mode === 'general' ? [['Período', statementPeriodLabel(st)] as [string, string]] : []),
        ...(c.creditLimit ? [['Límite de crédito', money(c.creditLimit)] as [string, string]] : []),
    ];
    let iy = y;
    info.forEach(([k, v]) => {
        doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(110, 110, 110).text(k, rx - 120, iy + 10, { align: 'right' });
        doc.setFont('helvetica', 'bold').setTextColor(17, 17, 17).text(v, rx, iy + 10, { align: 'right' });
        iy += 14;
    });
    // Saldo destacado.
    const due = st.mode === 'selected' ? st.totals.balance : st.totals.accountBalance;
    iy += 4;
    doc.setDrawColor(...(due > 0.009 ? RED : ACCENT)).setLineWidth(1).roundedRect(rx - 190, iy, 190, 34, 4, 4, 'S');
    doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(110, 110, 110).text(st.mode === 'selected' ? 'SALDO DE LOS DOCUMENTOS' : 'SALDO TOTAL ADEUDADO', rx - 182, iy + 12);
    doc.setFont('helvetica', 'bold').setFontSize(14).setTextColor(...(due > 0.009 ? RED : ACCENT)).text(money(due), rx - 8, iy + 27, { align: 'right' });
    y = Math.max(cy, iy + 34) + 16;

    const tableStyles = {
        styles: { fontSize: 8.5, cellPadding: 4, textColor: [40, 40, 40] as [number, number, number], lineColor: [225, 225, 225] as [number, number, number], lineWidth: 0.5 },
        headStyles: { fillColor: [245, 245, 245] as [number, number, number], textColor: [60, 60, 60] as [number, number, number], fontStyle: 'bold' as const },
        margin: { left: M, right: M },
    };
    const sectionTitle = (t: string) => {
        if (y > pageH - 90) { doc.addPage(); y = M; }
        doc.setFont('helvetica', 'bold').setFontSize(10.5).setTextColor(17, 17, 17).text(t, M, y);
        y += 6;
    };
    const after = () => { y = (doc as any).lastAutoTable.finalY + 18; };

    if (st.mode === 'general') {
        // Resumen del período.
        const charges = st.movements.filter(m => m.kind === 'charge').reduce((a, m) => a + m.amount, 0);
        const pays = st.movements.filter(m => m.kind === 'payment').reduce((a, m) => a + m.amount, 0);
        autoTable(doc, {
            ...tableStyles, startY: y,
            head: [['Saldo anterior', 'Cargos del período', 'Abonos del período', 'Saldo al cierre']],
            body: [[money(st.openingBalance), money(charges), money(pays), money(st.closingBalance)]],
            styles: { ...tableStyles.styles, halign: 'center', fontSize: 9.5 },
            headStyles: { ...tableStyles.headStyles, halign: 'center' },
        });
        after();

        sectionTitle('Movimientos');
        const rows: any[] = [[{ content: 'Saldo anterior', colSpan: 5, styles: { fontStyle: 'italic', textColor: [110, 110, 110] } }, money(st.openingBalance)]];
        st.movements.forEach(m => rows.push([
            fmtDate(m.date, tz),
            m.doc,
            m.kind === 'payment' ? `Abono${m.method ? ` · ${m.method}` : ''}${m.reference ? ` · ${m.reference}` : ''}` : m.description,
            m.kind === 'charge' ? money(m.amount) : '',
            m.kind === 'payment' ? money(m.amount) : '',
            money(m.balance),
        ]));
        if (!st.movements.length) rows.push([{ content: 'Sin movimientos en el período.', colSpan: 6, styles: { halign: 'center', textColor: [130, 130, 130] } }]);
        autoTable(doc, {
            ...tableStyles, startY: y,
            head: [['Fecha', 'Documento', 'Descripción', 'Cargo', 'Abono', 'Saldo']],
            body: rows,
            columnStyles: { 0: { cellWidth: 60 }, 1: { cellWidth: 80 }, 3: { halign: 'right', cellWidth: 65 }, 4: { halign: 'right', cellWidth: 65, textColor: [46, 125, 50] }, 5: { halign: 'right', cellWidth: 70, fontStyle: 'bold' } },
            headStyles: { ...tableStyles.headStyles },
        });
        after();
    }

    // Documentos: en el general, los pendientes; en el de seleccionados, todos con sus abonos.
    const docs = st.mode === 'general' ? st.documents.filter(x => x.balance > 0.009) : st.documents;
    sectionTitle(st.mode === 'general' ? 'Documentos pendientes de pago' : 'Detalle de documentos');
    const docRows: any[] = [];
    docs.forEach(x => {
        docRows.push([
            x.label, fmtDate(x.date, tz), x.dueDate ? fmtDate(x.dueDate, tz) : '—',
            x.description, money(x.total), money(x.paid),
            { content: money(x.balance), styles: { fontStyle: 'bold', textColor: x.balance > 0.009 ? RED : [46, 125, 50] } },
            x.daysOverdue > 0 ? `${x.daysOverdue} d` : x.balance > 0.009 ? 'Al día' : 'Pagada',
        ]);
        if (st.mode === 'selected') {
            x.payments.forEach(p => docRows.push([
                { content: `     Abono ${fmtDate(p.date, tz)}${p.method ? ` · ${p.method}` : ''}${p.reference ? ` · ${p.reference}` : ''}`, colSpan: 5, styles: { textColor: [100, 100, 100], fontSize: 8 } },
                { content: `-${money(p.amount)}`, styles: { textColor: [46, 125, 50], fontSize: 8, halign: 'right' } }, '', '',
            ]));
        }
    });
    if (!docs.length) docRows.push([{ content: 'No hay documentos pendientes.', colSpan: 8, styles: { halign: 'center', textColor: [130, 130, 130] } }]);
    autoTable(doc, {
        ...tableStyles, startY: y,
        head: [['Documento', 'Fecha', 'Vence', 'Descripción', 'Total', 'Pagado', 'Saldo', 'Vencido']],
        body: docRows,
        foot: docs.length ? [['', '', '', 'Totales', money(docs.reduce((a, x) => a + x.total, 0)), money(docs.reduce((a, x) => a + x.paid, 0)), money(docs.reduce((a, x) => a + x.balance, 0)), '']] : undefined,
        footStyles: { fillColor: [245, 245, 245], textColor: [17, 17, 17], fontStyle: 'bold', halign: 'right' },
        columnStyles: { 0: { cellWidth: 72 }, 1: { cellWidth: 55 }, 2: { cellWidth: 55 }, 4: { halign: 'right', cellWidth: 58 }, 5: { halign: 'right', cellWidth: 58 }, 6: { halign: 'right', cellWidth: 62 }, 7: { halign: 'center', cellWidth: 42 } },
    });
    after();

    // Antigüedad del saldo.
    const a = st.aging;
    const agingTotal = a.current + a.d1_30 + a.d31_60 + a.d61_90 + a.d90p;
    if (agingTotal > 0.009) {
        sectionTitle('Antigüedad del saldo');
        autoTable(doc, {
            ...tableStyles, startY: y,
            head: [['Al día', '1-30 días', '31-60 días', '61-90 días', 'Más de 90', 'Total']],
            body: [[money(a.current), money(a.d1_30), money(a.d31_60), money(a.d61_90), money(a.d90p), money(agingTotal)]],
            styles: { ...tableStyles.styles, halign: 'center' },
            headStyles: { ...tableStyles.headStyles, halign: 'center' },
            columnStyles: { 5: { fontStyle: 'bold' } },
        });
        after();
    }

    // Pie en cada página.
    const pages = doc.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
        doc.setPage(i);
        doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(150, 150, 150);
        doc.text(`${biz.businessName || ''}${biz.businessName ? ' · ' : ''}Estado de cuenta de ${clientName}`, M, pageH - 22);
        doc.text(`Página ${i} de ${pages}`, pageW - M, pageH - 22, { align: 'right' });
    }
    return doc;
}

const fileName = (st: ClientStatement) =>
    `estado-de-cuenta-${(clientDocName(st.client) || 'cliente').toLowerCase().replace(/[^a-z0-9áéíóúñü]+/gi, '-').replace(/^-|-$/g, '')}-${st.today}.pdf`;

export async function statementPdfBlobUrl(st: ClientStatement, biz: InvoicePdfBusiness): Promise<string> {
    const logo = await loadImageAsDataUrl(biz.logoUrl);
    return buildStatementDoc(st, biz, logo).output('bloburl') as unknown as string;
}

export async function downloadStatementPdf(st: ClientStatement, biz: InvoicePdfBusiness) {
    const logo = await loadImageAsDataUrl(biz.logoUrl);
    buildStatementDoc(st, biz, logo).save(fileName(st));
}

/** PDF en base64 (sin el prefijo data:) para enviarlo por correo desde el servidor. */
export async function statementPdfBase64(st: ClientStatement, biz: InvoicePdfBusiness): Promise<{ base64: string; filename: string }> {
    const logo = await loadImageAsDataUrl(biz.logoUrl);
    const uri = buildStatementDoc(st, biz, logo).output('datauristring') as string;
    return { base64: uri.slice(uri.indexOf(',') + 1), filename: fileName(st) };
}
