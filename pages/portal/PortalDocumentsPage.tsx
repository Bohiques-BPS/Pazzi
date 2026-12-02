import React, { useEffect, useState } from 'react';
import { usePortal } from './PortalLayout';
import { portalService, type PortalDocument2 } from '../../services/portal';
import { when } from './portalUi';
import { DocumentTextIcon, PhotoIcon, PaperClipIcon } from '../../components/icons';

const size = (n: number | null) => (!n ? '' : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

/** Archivos que el negocio compartió en el portal (contratos, planos, garantías…). */
export const PortalDocumentsPage: React.FC = () => {
  const { store, businesses } = usePortal();
  const [items, setItems] = useState<PortalDocument2[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setItems(null); setError(null);
    portalService.documents(store).then(setItems).catch((e: any) => setError(e?.message || 'No se pudieron cargar tus documentos'));
  }, [store]);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Documentos</h1>
      {error ? <p className="text-red-600">{error}</p>
        : !items ? <p className="text-center text-neutral-500 py-10">Cargando…</p>
          : items.length === 0 ? (
            <div className="bg-white dark:bg-neutral-800 rounded-lg shadow p-8 text-center text-neutral-500 dark:text-neutral-400">
              El negocio aún no ha compartido documentos contigo.
            </div>
          ) : (
            <ul className="bg-white dark:bg-neutral-800 rounded-lg shadow divide-y divide-neutral-100 dark:divide-neutral-700">
              {items.map(f => {
                const Icon = f.kind === 'link' ? PaperClipIcon : f.mimeType?.startsWith('image/') ? PhotoIcon : DocumentTextIcon;
                return (
                  <li key={f.id}>
                    <a href={f.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 p-4 hover:bg-neutral-50 dark:hover:bg-neutral-700/50">
                      <Icon className="w-6 h-6 text-primary shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="font-medium truncate">{f.name}</p>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400">
                          {when(f.createdAt)}{size(f.size) ? ` · ${size(f.size)}` : ''}{businesses.length > 1 && f.businessName ? ` · ${f.businessName}` : ''}
                        </p>
                      </div>
                      <span className="text-sm text-primary shrink-0">{f.kind === 'link' ? 'Abrir' : 'Ver'}</span>
                    </a>
                  </li>
                );
              })}
            </ul>
          )}
    </div>
  );
};
