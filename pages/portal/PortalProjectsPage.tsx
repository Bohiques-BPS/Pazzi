import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { usePortal } from './PortalLayout';
import { portalService, type PortalProjectSummary } from '../../services/portal';
import { day } from './portalUi';
import { BriefcaseIcon, CalendarDaysIcon } from '../../components/icons';
import { thumbUrl } from '../../utils/imageThumb';

export const ProgressBar: React.FC<{ pct: number | null; done: number; total: number; compact?: boolean }> = ({ pct, done, total, compact }) => (
  <div>
    <div className="flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400 mb-1">
      <span>Avance</span>
      <span>{pct === null ? 'Sin tareas publicadas' : `${pct}% · ${done} de ${total}`}</span>
    </div>
    <div className={`w-full ${compact ? 'h-1.5' : 'h-2.5'} rounded-full bg-neutral-200 dark:bg-neutral-700 overflow-hidden`}>
      <div className="h-full bg-primary rounded-full transition-all" style={{ width: `${pct ?? 0}%` }} />
    </div>
  </div>
);

export const statusCls = (s: string) =>
  s === 'Activo' ? 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300'
    : s === 'Pendiente' ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
      : s === 'Completado' ? 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300'
        : 'bg-neutral-100 text-neutral-700 dark:bg-neutral-700 dark:text-neutral-200';

export const PortalProjectsPage: React.FC = () => {
  const { store, businesses } = usePortal();
  const [items, setItems] = useState<PortalProjectSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setItems(null); setError(null);
    portalService.projects(store).then(setItems).catch((e: any) => setError(e?.message || 'No se pudieron cargar tus proyectos'));
  }, [store]);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Mis proyectos</h1>
      {error ? <p className="text-red-600">{error}</p>
        : !items ? <p className="text-neutral-500 py-10 text-center">Cargando…</p>
          : items.length === 0 ? (
            <div className="bg-white dark:bg-neutral-800 rounded-lg shadow p-8 text-center text-neutral-500 dark:text-neutral-400">
              No tienes proyectos activos{store ? ' con este negocio' : ''}.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {items.map(p => (
                <Link key={p.id} to={`/portal/proyectos/${p.id}`} className="bg-white dark:bg-neutral-800 rounded-lg shadow hover:shadow-md transition-shadow overflow-hidden flex flex-col">
                  {p.imageUrl
                    ? <img src={thumbUrl(p.imageUrl, 400)} loading="lazy" decoding="async" alt="" className="h-32 w-full object-cover" />
                    : <div className="h-20 bg-primary/10 dark:bg-primary/20 flex items-center justify-center"><BriefcaseIcon className="w-8 h-8 text-primary" /></div>}
                  <div className="p-4 flex-1 flex flex-col gap-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h2 className="font-semibold truncate" translate="no">{p.name}</h2>
                        {businesses.length > 1 && <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">{p.businessName}</p>}
                      </div>
                      <span className={`shrink-0 px-2 py-0.5 rounded-full text-xs font-medium ${statusCls(p.status)}`}>{p.status}</span>
                    </div>
                    {p.description && <p className="text-sm text-neutral-600 dark:text-neutral-300 line-clamp-2 whitespace-pre-line">{p.description}</p>}
                    <div className="mt-auto space-y-2">
                      <ProgressBar {...p.progress} compact />
                      {p.nextVisit && (
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 flex items-center gap-1">
                          <CalendarDaysIcon className="w-4 h-4" /> Próxima visita: {day(p.nextVisit.date)}{p.nextVisit.startTime ? ` · ${p.nextVisit.startTime}` : ''}
                        </p>
                      )}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
    </div>
  );
};
