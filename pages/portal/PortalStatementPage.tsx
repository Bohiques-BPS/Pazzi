import React, { useEffect, useState } from 'react';
import { usePortal } from './PortalLayout';
import { portalService } from '../../services/portal';
import { statementPdfBlobUrl, downloadStatementPdf } from '../../utils/clientStatementPdf';
import { BUTTON_PRIMARY_SM_CLASSES, INPUT_SM_CLASSES } from '../../constants';
import { money } from './portalUi';

type Preset = 'all' | 'year' | '3m' | 'custom';
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function range(p: Preset, from: string, to: string): { from: string | null; to: string | null } {
  const now = new Date();
  if (p === 'year') return { from: `${now.getFullYear()}-01-01`, to: ymd(now) };
  if (p === '3m') { const d = new Date(now); d.setMonth(d.getMonth() - 3); return { from: ymd(d), to: ymd(now) }; }
  if (p === 'custom') return { from: from || null, to: to || null };
  return { from: null, to: null };
}

/** Estado de cuenta en PDF (por negocio): el mismo que le saca el negocio. */
export const PortalStatementPage: React.FC = () => {
  const { store, businesses } = usePortal();
  const [biz, setBiz] = useState<string>(store || (businesses.length === 1 ? businesses[0].storeOwnerId : ''));
  const [preset, setPreset] = useState<Preset>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [st, setSt] = useState<any>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { if (store) setBiz(store); }, [store]);

  const r = range(preset, from, to);
  useEffect(() => {
    if (!biz) { setSt(null); return; }
    if (preset === 'custom' && (!r.from || !r.to)) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    portalService.statement(biz, r.from, r.to)
      .then(x => { if (!cancelled) setSt(x); })
      .catch((e: any) => { if (!cancelled) { setSt(null); setError(e?.message || 'No se pudo generar el estado de cuenta'); } })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [biz, preset, r.from, r.to]);

  useEffect(() => {
    if (!st) { setPdfUrl(null); return; }
    let url: string | null = null;
    let cancelled = false;
    statementPdfBlobUrl(st, st.business).then(u => { if (cancelled) URL.revokeObjectURL(u); else { url = u; setPdfUrl(u); } });
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [st]);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold text-neutral-700 dark:text-neutral-200">Estado de cuenta</h1>

      <div className="bg-white dark:bg-neutral-800 rounded-lg shadow p-4 flex flex-wrap items-end gap-3">
        {businesses.length > 1 && (
          <label className="text-sm">
            <span className="block mb-1 font-medium">Negocio</span>
            <select value={biz} onChange={e => setBiz(e.target.value)} className={`${INPUT_SM_CLASSES} min-w-[200px]`}>
              <option value="">Elige un negocio…</option>
              {businesses.map(b => <option key={b.storeOwnerId} value={b.storeOwnerId}>{b.name}</option>)}
            </select>
          </label>
        )}
        <label className="text-sm">
          <span className="block mb-1 font-medium">Período</span>
          <select value={preset} onChange={e => setPreset(e.target.value as Preset)} className={INPUT_SM_CLASSES}>
            <option value="all">Todo</option>
            <option value="year">Este año</option>
            <option value="3m">Últimos 3 meses</option>
            <option value="custom">Personalizado</option>
          </select>
        </label>
        {preset === 'custom' && (
          <>
            <label className="text-sm"><span className="block mb-1 font-medium">Desde</span><input type="date" value={from} onChange={e => setFrom(e.target.value)} className={INPUT_SM_CLASSES} /></label>
            <label className="text-sm"><span className="block mb-1 font-medium">Hasta</span><input type="date" value={to} onChange={e => setTo(e.target.value)} className={INPUT_SM_CLASSES} /></label>
          </>
        )}
        <div className="flex-1" />
        {st && <p className="text-sm">Saldo total: <strong>{money(st.totals?.accountBalance || 0)}</strong></p>}
        <button type="button" disabled={!st || loading} onClick={() => st && downloadStatementPdf(st, st.business)} className={`${BUTTON_PRIMARY_SM_CLASSES} disabled:opacity-50`}>
          Descargar PDF
        </button>
      </div>

      {!biz ? (
        <p className="text-center text-neutral-500 py-10">Elige el negocio para ver tu estado de cuenta.</p>
      ) : error ? (
        <p className="text-center text-red-600 py-10">{error}</p>
      ) : preset === 'custom' && (!r.from || !r.to) ? (
        <p className="text-center text-neutral-500 py-10">Elige las fechas del período.</p>
      ) : loading || !pdfUrl ? (
        <p className="text-center text-neutral-500 py-10">Generando…</p>
      ) : (
        <iframe title="Estado de cuenta" src={pdfUrl} className="w-full h-[75vh] rounded-lg shadow bg-white" />
      )}
    </div>
  );
};
