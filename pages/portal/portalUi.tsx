import React from 'react';
import { currencySymbol } from '../../hooks/useCurrency';
import { formatDate } from '../../utils/dateFormat';
import type { PortalDocument } from '../../services/portal';
import { payUrl } from '../../services/portal';
import { BUTTON_PRIMARY_SM_CLASSES, BUTTON_SECONDARY_SM_CLASSES } from '../../constants';

export const money = (n: number) => {
  const v = Number(n) || 0;
  return `${v < 0 ? '−' : ''}${currencySymbol()}${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

/** Fecha guardada como día (YYYY-MM-DD o ISO a medianoche UTC): sin corrimiento por zona horaria. */
export const day = (d: string | null | undefined) => {
  if (!d) return '—';
  const s = String(d);
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(s);
  return formatDate(m ? `${m[1]}T12:00:00` : s);
};

/** Momento (timestamp) en la fecha local. */
export const when = (d: string | null | undefined) => (d ? formatDate(d) : '—');
/** Vencimiento del documento (o su fecha si no tiene). */
export const dueOf = (d: { dueDate: string | null; date: string }) => (d.dueDate ? day(d.dueDate) : when(d.date));

export type DocState = 'paid' | 'overdue' | 'pending' | 'partial';
export const docState = (d: PortalDocument): DocState =>
  d.balance <= 0.009 ? 'paid' : d.daysOverdue > 0 ? 'overdue' : d.paid > 0.009 ? 'partial' : 'pending';

const STATE: Record<DocState, { label: string; cls: string }> = {
  paid: { label: 'Pagada', cls: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300' },
  overdue: { label: 'Vencida', cls: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300' },
  partial: { label: 'Pago parcial', cls: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300' },
  pending: { label: 'Pendiente', cls: 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300' },
};

export const DocBadge: React.FC<{ doc: PortalDocument }> = ({ doc }) => {
  const s = STATE[docState(doc)];
  return (
    <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${s.cls}`}>
      {s.label}{doc.daysOverdue > 0 && doc.balance > 0.009 ? ` · ${doc.daysOverdue} d` : ''}
    </span>
  );
};

/** Ver / pagar: las facturas abren su página de pago (con los métodos que el negocio tenga). */
export const DocAction: React.FC<{ doc: PortalDocument }> = ({ doc }) => {
  if (doc.type === 'invoice' && doc.payToken) {
    const owes = doc.balance > 0.009;
    return (
      <a href={payUrl(doc.payToken)} target="_blank" rel="noopener noreferrer" className={`${owes ? BUTTON_PRIMARY_SM_CLASSES : BUTTON_SECONDARY_SM_CLASSES} !py-1 !text-sm inline-block whitespace-nowrap`}>
        {owes ? 'Pagar' : 'Ver'}
      </a>
    );
  }
  return doc.balance > 0.009
    ? <span className="text-xs text-neutral-500 dark:text-neutral-400 whitespace-nowrap" title="Las ventas a crédito se pagan en el negocio">En el negocio</span>
    : null;
};

export const Card: React.FC<{ title?: React.ReactNode; right?: React.ReactNode; children: React.ReactNode; className?: string }> = ({ title, right, children, className = '' }) => (
  <section className={`bg-white dark:bg-neutral-800 rounded-lg shadow ${className}`}>
    {(title || right) && (
      <div className="flex items-center justify-between gap-2 px-4 pt-4">
        {title && <h2 className="text-base font-semibold text-neutral-700 dark:text-neutral-200">{title}</h2>}
        {right}
      </div>
    )}
    <div className="p-4">{children}</div>
  </section>
);
