import React from 'react';
import { Link } from 'react-router-dom';
import { usePortal } from './PortalLayout';
import { usePortalAccount } from './usePortalAccount';
import { Card, DocAction, DocBadge, day, dueOf, money, when } from './portalUi';
import { payUrl } from '../../services/portal';
import { BUTTON_PRIMARY_SM_CLASSES } from '../../constants';

const Stat: React.FC<{ label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: 'red' | 'default' }> = ({ label, value, hint, tone }) => (
  <div className="bg-white dark:bg-neutral-800 rounded-lg shadow p-4">
    <p className="text-sm text-neutral-500 dark:text-neutral-400">{label}</p>
    <p className={`text-2xl font-bold mt-1 ${tone === 'red' ? 'text-red-600 dark:text-red-400' : 'text-neutral-800 dark:text-neutral-100'}`}>{value}</p>
    {hint && <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">{hint}</p>}
  </div>
);

export const PortalHomePage: React.FC = () => {
  const { me, store, businesses, currentBusiness } = usePortal();
  const { data, loading, error, reload } = usePortalAccount(store);
  const many = businesses.length > 1 && !store;
  const first = me?.user?.name || '';
  const welcome = (currentBusiness ? [currentBusiness] : businesses).filter(b => (b.welcomeMessage || '').trim());

  const open = (data?.documents || []).filter(d => d.balance > 0.009)
    .sort((a, b) => (b.daysOverdue - a.daysOverdue) || (+new Date(a.dueDate || a.date) - +new Date(b.dueDate || b.date)));
  const s = data?.summary;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-neutral-700 dark:text-neutral-200">Hola{first ? `, ${first}` : ''}</h1>
        {welcome.map(w => (
          <p key={w.storeOwnerId} className="mt-1 text-sm text-neutral-600 dark:text-neutral-300 whitespace-pre-line">{welcome.length > 1 ? <strong translate="no">{w.name}: </strong> : null}{w.welcomeMessage}</p>
        ))}
        <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
          {currentBusiness ? `Tu cuenta con ${currentBusiness.name}.` : `Tu cuenta con ${businesses.length} negocios.`}
        </p>
      </div>

      {error ? (
        <div className="bg-white dark:bg-neutral-800 rounded-lg shadow p-6 text-center space-y-2">
          <p className="text-red-600">{error}</p>
          <button type="button" onClick={reload} className="text-primary underline">Reintentar</button>
        </div>
      ) : loading && !data ? (
        <p className="text-center text-neutral-500 py-10">Cargando…</p>
      ) : s && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Stat label="Saldo pendiente" value={money(s.balance)} hint={`${s.openCount} documento${s.openCount === 1 ? '' : 's'} por pagar`} />
            <Stat label="Vencido" value={money(s.overdueAmount)} tone={s.overdueCount ? 'red' : 'default'} hint={s.overdueCount ? `${s.overdueCount} vencido${s.overdueCount === 1 ? '' : 's'}` : 'Nada vencido'} />
            <Stat
              label="Próximo vencimiento"
              value={s.nextDue ? day(s.nextDue.dueDate) : '—'}
              hint={s.nextDue ? <>{s.nextDue.label} · {money(s.nextDue.balance)}{many ? ` · ${s.nextDue.businessName}` : ''}</> : 'Sin vencimientos próximos'}
            />
            <Stat label="Proyectos activos" value={s.activeProjects} />
          </div>

          {!!s.pendingEstimates && (
            <Link to="/portal/cotizaciones" className="flex items-center justify-between gap-3 rounded-lg border border-sky-200 bg-sky-50 dark:border-sky-800 dark:bg-sky-900/30 px-4 py-3 text-sm text-sky-800 dark:text-sky-200 hover:bg-sky-100 dark:hover:bg-sky-900/50">
              <span>Tienes {s.pendingEstimates} cotización{s.pendingEstimates === 1 ? '' : 'es'} esperando tu aprobación.</span>
              <span className="font-medium whitespace-nowrap">Revisar</span>
            </Link>
          )}

          {s.nextDue?.payToken && (
            <div className="flex justify-end">
              <a href={payUrl(s.nextDue.payToken)} target="_blank" rel="noopener noreferrer" className={BUTTON_PRIMARY_SM_CLASSES}>Pagar {s.nextDue.label}</a>
            </div>
          )}

          <Card title="Por pagar" right={<Link to="/portal/facturas" className="text-sm text-primary hover:underline">Ver todo</Link>}>
            {open.length === 0 ? (
              <p className="text-sm text-neutral-500 dark:text-neutral-400">Estás al día. No tienes facturas pendientes.</p>
            ) : (
              <ul className="divide-y divide-neutral-200 dark:divide-neutral-700">
                {open.slice(0, 6).map(d => (
                  <li key={d.key} className="py-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium flex flex-wrap items-center gap-2">{d.label} <DocBadge doc={d} /></p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                        {many ? `${d.businessName} · ` : ''}{d.description} · vence {dueOf(d)}
                      </p>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-4">
                      <p className="font-semibold tabular-nums">{money(d.balance)}</p>
                      <DocAction doc={d} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Pagos recientes" right={<Link to="/portal/facturas?tab=pagos" className="text-sm text-primary hover:underline">Ver todos</Link>}>
            {(data?.payments || []).length === 0 ? (
              <p className="text-sm text-neutral-500 dark:text-neutral-400">Aún no hay pagos registrados.</p>
            ) : (
              <ul className="divide-y divide-neutral-200 dark:divide-neutral-700">
                {data!.payments.slice(0, 5).map((p, i) => (
                  <li key={i} className="py-2.5 flex items-center gap-4">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{p.doc}{p.method ? ` · ${p.method}` : ''}</p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">{when(p.date)}{many ? ` · ${p.businessName}` : ''}</p>
                    </div>
                    <p className="font-semibold tabular-nums text-green-700 dark:text-green-400">{money(p.amount)}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </div>
  );
};
