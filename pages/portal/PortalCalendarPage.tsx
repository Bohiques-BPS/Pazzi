import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { usePortal } from './PortalLayout';
import { portalService, type PortalAgendaItem } from '../../services/portal';
import { Card, day } from './portalUi';
import { VideoCameraIcon } from '../../components/icons';
import { BUTTON_PRIMARY_SM_CLASSES } from '../../constants';

const monthLabel = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  const s = new Date(y, m - 1, 15).toLocaleDateString('es', { month: 'long', year: 'numeric' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** Agenda de sus proyectos: visitas y reuniones, agrupadas por mes. */
export const PortalCalendarPage: React.FC = () => {
  const { store, businesses } = usePortal();
  const [items, setItems] = useState<PortalAgendaItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showPast, setShowPast] = useState(false);

  useEffect(() => {
    setItems(null); setError(null);
    portalService.agenda(store).then(setItems).catch((e: any) => setError(e?.message || 'No se pudo cargar tu calendario'));
  }, [store]);

  const today = new Date().toISOString().slice(0, 10);
  const months = useMemo(() => {
    const list = (items || []).filter(i => showPast || String(i.date).slice(0, 10) >= today);
    const map = new Map<string, PortalAgendaItem[]>();
    for (const i of list) {
      const k = String(i.date).slice(0, 7);
      map.set(k, [...(map.get(k) || []), i]);
    }
    return Array.from(map.entries());
  }, [items, showPast, today]);
  const pastCount = (items || []).filter(i => String(i.date).slice(0, 10) < today).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Calendario</h1>
        {pastCount > 0 && (
          <label className="flex items-center gap-2 text-sm text-neutral-600 dark:text-neutral-300">
            <input type="checkbox" checked={showPast} onChange={e => setShowPast(e.target.checked)} className="rounded" />
            Mostrar los últimos 30 días ({pastCount})
          </label>
        )}
      </div>
      {error ? <p className="text-red-600">{error}</p>
        : !items ? <p className="text-center text-neutral-500 py-10">Cargando…</p>
          : months.length === 0 ? (
            <div className="bg-white dark:bg-neutral-800 rounded-lg shadow p-8 text-center text-neutral-500 dark:text-neutral-400">No tienes visitas ni reuniones programadas.</div>
          ) : months.map(([ym, list]) => (
            <Card key={ym} title={monthLabel(ym)}>
              <ul className="divide-y divide-neutral-100 dark:divide-neutral-700">
                {list.map(i => {
                  const past = String(i.date).slice(0, 10) < today;
                  return (
                    <li key={`${i.kind}-${i.id}`} className={`py-3 first:pt-0 last:pb-0 flex flex-wrap items-center gap-3 ${past ? 'opacity-60' : ''}`}>
                      <div className="w-24 shrink-0 text-sm">
                        <p className="font-medium">{day(i.date)}</p>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400">{[i.startTime, i.endTime].filter(Boolean).join(' – ')}</p>
                      </div>
                      <div className="flex-1 min-w-[180px]">
                        <p className="font-medium">
                          <span className={`mr-2 px-1.5 py-0.5 rounded text-[11px] font-medium ${i.kind === 'visit' ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300' : 'bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300'}`}>
                            {i.kind === 'visit' ? 'Visita' : 'Reunión'}
                          </span>
                          {i.title}
                        </p>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400">
                          {i.projectId ? <Link to={`/portal/proyectos/${i.projectId}`} className="text-primary hover:underline" translate="no">{i.projectName}</Link> : i.projectName}
                          {businesses.length > 1 && i.businessName ? ` · ${i.businessName}` : ''}
                        </p>
                      </div>
                      {i.meetLink && !past && (
                        <a href={i.meetLink} target="_blank" rel="noopener noreferrer" className={`${BUTTON_PRIMARY_SM_CLASSES} !py-1 !text-sm inline-flex items-center gap-1`}>
                          <VideoCameraIcon className="w-4 h-4" /> Unirse
                        </a>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Card>
          ))}
    </div>
  );
};
