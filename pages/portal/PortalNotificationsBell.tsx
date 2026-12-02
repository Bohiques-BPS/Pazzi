import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { notificationsService } from '../../services/notifications';
import type { Notification } from '../../types';
import { BellIcon } from '../../components/icons';
import { when } from './portalUi';

/**
 * Campanita del portal: avisos del negocio (cotización nueva, documento, reunión, mensaje).
 * Se refresca cada minuto y al cambiar de página; abrir la página del aviso lo marca como leído.
 */
export const PortalNotificationsBell: React.FC = () => {
  const [items, setItems] = useState<Notification[]>([]);
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const navigate = useNavigate();

  const load = useCallback(() => {
    notificationsService.listPaged(1, 15).then(p => setItems(p.items || [])).catch(() => {});
  }, []);
  useEffect(() => { load(); const t = window.setInterval(load, 60_000); return () => window.clearInterval(t); }, [load]);

  // Al estar en la página del aviso, se da por leído.
  useEffect(() => {
    const here = location.pathname + location.search;
    const seen = items.filter(n => !n.read && n.link && (n.link === here || n.link === location.pathname));
    if (!seen.length) return;
    seen.forEach(n => notificationsService.markRead(n.id).catch(() => {}));
    setItems(prev => prev.map(n => (seen.some(s => s.id === n.id) ? { ...n, read: true } : n)));
  }, [location.pathname, location.search, items]);

  useEffect(() => { if (open) load(); }, [location.pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const unread = items.filter(n => !n.read).length;

  const openItem = (n: Notification) => {
    setOpen(false);
    if (!n.read) {
      notificationsService.markRead(n.id).catch(() => {});
      setItems(prev => prev.map(x => (x.id === n.id ? { ...x, read: true } : x)));
    }
    if (n.link && n.link.startsWith('/portal')) navigate(n.link);
  };

  const markAll = () => {
    notificationsService.markAllRead().catch(() => {});
    setItems(prev => prev.map(n => ({ ...n, read: true })));
  };

  return (
    <div className="relative" ref={boxRef}>
      <button type="button" onClick={() => setOpen(o => !o)} aria-label="Avisos" title="Avisos"
        className="relative p-2 rounded-md text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-700">
        <BellIcon className="w-5 h-5" />
        {unread > 0 && (
          <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-semibold leading-4 text-center">{unread > 9 ? '9+' : unread}</span>
        )}
      </button>
      {open && (
        <div className="fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:top-auto sm:right-0 sm:mt-2 sm:w-80 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 shadow-lg z-40">
          <div className="flex items-center justify-between px-4 py-2 border-b border-neutral-200 dark:border-neutral-700">
            <span className="text-sm font-semibold">Avisos</span>
            {unread > 0 && <button type="button" onClick={markAll} className="text-xs text-primary hover:underline">Marcar todos como leídos</button>}
          </div>
          {items.length === 0 ? (
            <p className="px-4 py-6 text-sm text-center text-neutral-500 dark:text-neutral-400">No tienes avisos.</p>
          ) : (
            <ul className="max-h-96 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-700">
              {items.map(n => (
                <li key={n.id}>
                  <button type="button" onClick={() => openItem(n)} className={`w-full text-left px-4 py-2.5 hover:bg-neutral-50 dark:hover:bg-neutral-700/50 ${n.read ? '' : 'bg-primary/5'}`}>
                    <p className="text-sm font-medium flex items-center gap-2">
                      {!n.read && <span className="w-2 h-2 rounded-full bg-primary shrink-0" />}
                      <span className="truncate">{n.title}</span>
                    </p>
                    <p className="text-xs text-neutral-600 dark:text-neutral-300 line-clamp-2">{n.message}</p>
                    <p className="text-[11px] text-neutral-400 mt-0.5">{when(n.timestamp as any)}</p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};
