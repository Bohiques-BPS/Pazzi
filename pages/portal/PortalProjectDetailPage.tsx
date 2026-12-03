import { linkifyText } from '../../utils/linkify';
import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { portalService, payUrl, type PortalProjectDetail } from '../../services/portal';
import { Card, day, money, when } from './portalUi';
import { ProgressBar, statusCls } from './PortalProjectsPage';
import { PortalProjectChat } from './PortalProjectChat';
import { usePortal } from './PortalLayout';
import { ArrowUturnLeftIcon, PaperClipIcon, VideoCameraIcon } from '../../components/icons';
import { BUTTON_PRIMARY_SM_CLASSES, BUTTON_SECONDARY_SM_CLASSES } from '../../constants';

type Tab = 'avance' | 'agenda' | 'facturas' | 'chat';
const TABS: { id: Tab; label: string }[] = [
  { id: 'avance', label: 'Avance' },
  { id: 'agenda', label: 'Agenda' },
  { id: 'facturas', label: 'Facturas' },
  { id: 'chat', label: 'Mensajes' },
];
const isImage = (url: string) => /\.(png|jpe?g|gif|webp|avif|heic)(\?|$)/i.test(url) || url.startsWith('data:image');

export const PortalProjectDetailPage: React.FC = () => {
  const { id = '' } = useParams<{ id: string }>();
  const [params, setParams] = useSearchParams();
  const { preview } = usePortal();
  const tabs = preview ? TABS.filter(t => t.id !== 'chat') : TABS;
  const tab = (tabs.some(t => t.id === params.get('tab')) ? params.get('tab') : 'avance') as Tab;
  const setTab = (t: Tab) => setParams(t === 'avance' ? {} : { tab: t }, { replace: true });
  const [data, setData] = useState<PortalProjectDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setData(null); setError(null);
    portalService.project(id).then(setData).catch((e: any) => setError(e?.message || 'No se pudo cargar el proyecto'));
  }, [id]);

  // Tareas agrupadas por columna (en el orden del tablero); la de "hecho" al final.
  const groups = useMemo(() => {
    if (!data) return [];
    const order = [...data.columns.filter(c => c !== data.doneColumn), data.doneColumn];
    const known = new Set(order);
    const extra = Array.from(new Set(data.tasks.map(t => t.status).filter(s => !known.has(s))));
    return [...extra, ...order]
      .map(col => ({ col, done: col === data.doneColumn, tasks: data.tasks.filter(t => t.status === col) }))
      .filter(g => g.tasks.length);
  }, [data]);

  const upcoming = useMemo(() => {
    if (!data) return { next: [], past: [] };
    const today = new Date().toISOString().slice(0, 10);
    const items = [
      ...data.visits.map(v => ({ kind: 'visit' as const, id: v.id, title: v.title || 'Visita', date: v.date, time: [v.startTime, v.endTime].filter(Boolean).join(' – '), status: v.status, meetLink: null as string | null, notes: null as string | null })),
      ...data.meetings.map(m => ({ kind: 'meeting' as const, id: m.id, title: m.title, date: m.date, time: m.startTime, status: '', meetLink: m.meetLink, notes: m.notes })),
    ];
    const key = (d: string) => String(d).slice(0, 10);
    return {
      next: items.filter(i => key(i.date) >= today).sort((a, b) => key(a.date).localeCompare(key(b.date)) || a.time.localeCompare(b.time)),
      past: items.filter(i => key(i.date) < today).sort((a, b) => key(b.date).localeCompare(key(a.date))),
    };
  }, [data]);

  if (error) return (
    <div className="space-y-3">
      <Link to="/portal/proyectos" className="inline-flex items-center gap-1 text-sm text-primary"><ArrowUturnLeftIcon /> Mis proyectos</Link>
      <p className="text-red-600">{error}</p>
    </div>
  );
  if (!data) return <p className="text-center text-neutral-500 py-16">Cargando…</p>;
  const { project, progress } = data;
  const owed = data.invoices.reduce((s, i) => s + i.balance, 0);
  const agenda = upcoming;

  return (
    <div className="space-y-4">
      <Link to="/portal/proyectos" className="inline-flex items-center gap-1 text-sm text-primary"><ArrowUturnLeftIcon /> Mis proyectos</Link>

      <section className="bg-white dark:bg-neutral-800 rounded-lg shadow p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold" translate="no">{project.name}</h1>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              {project.businessName}
              {(project.workStartDate || project.workEndDate) && ` · ${day(project.workStartDate)} – ${day(project.workEndDate)}`}
            </p>
          </div>
          <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${statusCls(project.status)}`}>{project.status}</span>
        </div>
        {project.description && <p className="text-sm text-neutral-600 dark:text-neutral-300 whitespace-pre-line">{linkifyText(project.description)}</p>}
        <ProgressBar {...progress} />
      </section>

      <div className="flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden border-b border-neutral-200 dark:border-neutral-700">
        {tabs.map(t => (
          <button key={t.id} type="button" onClick={() => setTab(t.id)}
            className={`px-4 py-2 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${tab === t.id
              ? 'border-primary text-primary'
              : 'border-transparent text-neutral-500 hover:text-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-200'}`}>
            {t.label}
            {t.id === 'facturas' && owed > 0.009 && <span className="ml-1.5 inline-block w-2 h-2 rounded-full bg-red-500 align-middle" />}
          </button>
        ))}
      </div>

      {tab === 'avance' && (
        groups.length === 0 ? (
          <Card><p className="text-sm text-neutral-500 dark:text-neutral-400 text-center py-6">El negocio todavía no ha publicado el avance de este proyecto.</p></Card>
        ) : (
          <div className="space-y-4">
            {groups.map(g => (
              <Card key={g.col} title={<span>{g.col} <span className="text-neutral-400 font-normal">({g.tasks.length})</span></span>}>
                <ul className="divide-y divide-neutral-100 dark:divide-neutral-700">
                  {g.tasks.map(t => (
                    <li key={t.id} className="py-3 first:pt-0 last:pb-0">
                      <div className="flex items-start gap-3">
                        <span className={`mt-1 shrink-0 w-4 h-4 rounded-full border-2 flex items-center justify-center ${t.done ? 'bg-green-500 border-green-500' : 'border-neutral-300 dark:border-neutral-600'}`}>
                          {t.done && <svg className="w-2.5 h-2.5 text-white" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M16.7 5.3a1 1 0 010 1.4l-8 8a1 1 0 01-1.4 0l-4-4a1 1 0 111.4-1.4L8 12.6l7.3-7.3a1 1 0 011.4 0z" clipRule="evenodd" /></svg>}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className={`font-medium ${t.done ? 'text-neutral-500 dark:text-neutral-400' : ''}`}>{t.title}</p>
                          {t.description && <p className="text-sm text-neutral-600 dark:text-neutral-300 whitespace-pre-line mt-0.5">{linkifyText(t.description)}</p>}
                          <p className="text-xs text-neutral-400 mt-1">
                            {t.done ? `Completada · ${when(t.updatedAt)}` : t.dueDate ? `Fecha estimada: ${day(t.dueDate)}` : ''}
                          </p>
                          {t.attachments.length > 0 && (
                            <div className="flex flex-wrap gap-2 mt-2">
                              {t.attachments.map((a, i) => isImage(a.url) ? (
                                <a key={i} href={a.url} target="_blank" rel="noopener noreferrer" title={a.name}>
                                  <img src={a.url} alt={a.name} className="w-20 h-20 object-cover rounded-md border border-neutral-200 dark:border-neutral-700" />
                                </a>
                              ) : (
                                <a key={i} href={a.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-primary bg-primary/10 rounded px-2 py-1 max-w-[200px]">
                                  <PaperClipIcon className="w-3.5 h-3.5 shrink-0" /><span className="truncate">{a.name || 'Archivo'}</span>
                                </a>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>
        )
      )}

      {tab === 'agenda' && (
        <div className="space-y-4">
          {[{ title: 'Próximas', list: agenda.next }, { title: 'Anteriores', list: agenda.past }].map(sec => (
            <Card key={sec.title} title={sec.title}>
              {sec.list.length === 0 ? <p className="text-sm text-neutral-500 dark:text-neutral-400">Nada por aquí.</p> : (
                <ul className="divide-y divide-neutral-100 dark:divide-neutral-700">
                  {sec.list.map(i => (
                    <li key={`${i.kind}-${i.id}`} className="py-3 first:pt-0 last:pb-0 flex flex-wrap items-start gap-3">
                      <div className="w-24 shrink-0 text-sm">
                        <p className="font-medium">{day(i.date)}</p>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400">{i.time}</p>
                      </div>
                      <div className="flex-1 min-w-[180px]">
                        <p className="font-medium">
                          <span className={`mr-2 px-1.5 py-0.5 rounded text-[11px] font-medium ${i.kind === 'visit' ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300' : 'bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300'}`}>
                            {i.kind === 'visit' ? 'Visita' : 'Reunión'}
                          </span>
                          {i.title}
                        </p>
                        {i.notes && <p className="text-sm text-neutral-600 dark:text-neutral-300 whitespace-pre-line mt-1">{i.notes}</p>}
                      </div>
                      {i.meetLink && sec.title === 'Próximas' && (
                        <a href={i.meetLink} target="_blank" rel="noopener noreferrer" className={`${BUTTON_PRIMARY_SM_CLASSES} !py-1 !text-sm inline-flex items-center gap-1`}>
                          <VideoCameraIcon className="w-4 h-4" /> Unirse
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ))}
        </div>
      )}

      {tab === 'facturas' && (
        <Card title="Facturas del proyecto" right={owed > 0.009 ? <span className="text-sm font-semibold text-red-600">Balance: {money(owed)}</span> : undefined}>
          {data.invoices.length === 0 ? <p className="text-sm text-neutral-500 dark:text-neutral-400">No hay facturas en este proyecto.</p> : (
            <ul className="divide-y divide-neutral-100 dark:divide-neutral-700">
              {data.invoices.map(iv => (
                <li key={iv.id} className="py-3 first:pt-0 last:pb-0 flex flex-wrap items-center gap-3">
                  <div className="flex-1 min-w-[160px]">
                    <p className="font-medium">{iv.label}</p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      {when(iv.date)}{iv.dueDate ? ` · vence ${day(iv.dueDate)}` : ''}{iv.description ? ` · ${iv.description}` : ''}
                    </p>
                  </div>
                  <div className="text-right text-sm">
                    <p className="font-semibold">{money(iv.total)}</p>
                    <p className={`text-xs ${iv.balance > 0.009 ? 'text-red-600' : 'text-green-600'}`}>{iv.balance > 0.009 ? `Debe ${money(iv.balance)}` : 'Pagada'}</p>
                  </div>
                  {iv.payToken && (
                    <a href={payUrl(iv.payToken)} target="_blank" rel="noopener noreferrer"
                      className={`${iv.balance > 0.009 ? BUTTON_PRIMARY_SM_CLASSES : BUTTON_SECONDARY_SM_CLASSES} !py-1 !text-sm`}>
                      {iv.balance > 0.009 ? 'Pagar' : 'Ver'}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {tab === 'chat' && <PortalProjectChat projectId={project.id} />}
    </div>
  );
};
