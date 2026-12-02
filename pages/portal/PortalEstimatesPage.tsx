import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { usePortal } from './PortalLayout';
import { portalService, type PortalEstimateSummary } from '../../services/portal';
import { day, money, when } from './portalUi';
import { BUTTON_PRIMARY_SM_CLASSES, BUTTON_SECONDARY_SM_CLASSES } from '../../constants';

const ESTIMATE_STATE: Record<string, { label: string; cls: string }> = {
  Enviado: { label: 'Por responder', cls: 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300' },
  Aceptado: { label: 'Aprobada', cls: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300' },
  Rechazado: { label: 'Rechazada', cls: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300' },
  Expirado: { label: 'Vencida', cls: 'bg-neutral-200 text-neutral-700 dark:bg-neutral-700 dark:text-neutral-200' },
  Combinado: { label: 'Convertida en compra', cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' },
  Convertido: { label: 'Convertida en compra', cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' },
};

export const EstimateBadge: React.FC<{ status: string }> = ({ status }) => {
  const s = ESTIMATE_STATE[status] || { label: status, cls: 'bg-neutral-100 text-neutral-700 dark:bg-neutral-700 dark:text-neutral-200' };
  return <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${s.cls}`}>{s.label}</span>;
};

export const PortalEstimatesPage: React.FC = () => {
  const { store, businesses } = usePortal();
  const [items, setItems] = useState<PortalEstimateSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'pending' | 'all'>('pending');

  useEffect(() => {
    setItems(null); setError(null);
    portalService.estimates(store).then(list => {
      setItems(list);
      if (!list.some(e => e.canDecide)) setTab('all');
    }).catch((e: any) => setError(e?.message || 'No se pudieron cargar tus cotizaciones'));
  }, [store]);

  const pending = useMemo(() => (items || []).filter(e => e.canDecide), [items]);
  const shown = tab === 'pending' ? pending : (items || []);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Cotizaciones</h1>
      <div className="inline-flex rounded-md border border-neutral-200 dark:border-neutral-700 overflow-hidden text-sm">
        {([['pending', `Por responder (${pending.length})`], ['all', 'Todas']] as const).map(([k, label]) => (
          <button key={k} type="button" onClick={() => setTab(k)}
            className={`px-3 py-1.5 font-medium ${tab === k ? 'bg-primary text-white' : 'bg-white dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700'}`}>
            {label}
          </button>
        ))}
      </div>
      {error ? <p className="text-red-600">{error}</p>
        : !items ? <p className="text-center text-neutral-500 py-10">Cargando…</p>
          : shown.length === 0 ? (
            <div className="bg-white dark:bg-neutral-800 rounded-lg shadow p-8 text-center text-neutral-500 dark:text-neutral-400">
              {tab === 'pending' ? 'No tienes cotizaciones por responder.' : 'Aún no tienes cotizaciones.'}
            </div>
          ) : (
            <ul className="bg-white dark:bg-neutral-800 rounded-lg shadow divide-y divide-neutral-100 dark:divide-neutral-700">
              {shown.map(e => (
                <li key={e.id} className="p-4 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium flex flex-wrap items-center gap-2">{e.label} <EstimateBadge status={e.status} /></p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      {businesses.length > 1 ? `${e.businessName} · ` : ''}{when(e.date)} · {e.itemsCount} artículo{e.itemsCount === 1 ? '' : 's'}
                      {e.canDecide && e.expiryDate ? ` · válida hasta ${day(e.expiryDate)}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center justify-between sm:justify-end gap-4">
                    <p className="font-semibold tabular-nums">{money(e.total)}</p>
                    <Link to={`/portal/cotizaciones/${e.id}`} className={`${e.canDecide ? BUTTON_PRIMARY_SM_CLASSES : BUTTON_SECONDARY_SM_CLASSES} !py-1 !text-sm whitespace-nowrap`}>
                      {e.canDecide ? 'Revisar' : 'Ver'}
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
    </div>
  );
};
