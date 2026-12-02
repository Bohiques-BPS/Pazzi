import { usePortal } from './PortalLayout';
import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { portalService, type PortalEstimateDetail } from '../../services/portal';
import { EstimateBadge } from './PortalEstimatesPage';
import { day, money, when } from './portalUi';
import { Modal } from '../../components/Modal';
import { ArrowUturnLeftIcon, PrinterIcon } from '../../components/icons';
import { BUTTON_PRIMARY_SM_CLASSES, BUTTON_SECONDARY_SM_CLASSES } from '../../constants';
import { toast } from '../../hooks/useToast';

/** Cotización del negocio: el cliente la revisa y la aprueba o rechaza (sin firma). */
export const PortalEstimateDetailPage: React.FC = () => {
  const { preview } = usePortal();
  const { id = '' } = useParams<{ id: string }>();
  const [data, setData] = useState<PortalEstimateDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [decision, setDecision] = useState<'accept' | 'reject' | null>(null);
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);

  const load = useCallback(() => {
    setError(null);
    portalService.estimate(id).then(setData).catch((e: any) => setError(e?.message || 'No se pudo cargar la cotización'));
  }, [id]);
  useEffect(() => { setData(null); load(); }, [load]);

  const submit = async () => {
    if (!decision) return;
    setSending(true);
    try {
      await portalService.decideEstimate(id, decision, note.trim() || undefined);
      toast.success(decision === 'accept' ? 'Aprobaste la cotización. El negocio ya fue avisado.' : 'Rechazaste la cotización. El negocio ya fue avisado.');
      setDecision(null); setNote('');
      load();
    } catch (e: any) {
      toast.error(e?.message || 'No se pudo guardar tu respuesta');
      load();
    } finally { setSending(false); }
  };

  const back = <Link to="/portal/cotizaciones" className="inline-flex items-center gap-1 text-sm text-primary print:hidden"><ArrowUturnLeftIcon /> Cotizaciones</Link>;
  if (error) return <div className="space-y-3">{back}<p className="text-red-600">{error}</p></div>;
  if (!data) return <p className="text-center text-neutral-500 py-16">Cargando…</p>;
  const b = data.business;
  const hasDiscount = data.items.some(i => i.discount > 0.009);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        {back}
        <button type="button" onClick={() => window.print()} className={`${BUTTON_SECONDARY_SM_CLASSES} inline-flex items-center gap-1 print:hidden`}>
          <PrinterIcon className="w-4 h-4" /> Imprimir o guardar PDF
        </button>
      </div>

      {data.canDecide && (
        <div className="rounded-lg border border-sky-200 bg-sky-50 dark:border-sky-800 dark:bg-sky-900/30 p-4 flex flex-col sm:flex-row sm:items-center gap-3 print:hidden">
          <p className="flex-1 text-sm text-sky-800 dark:text-sky-200">
            Revisa la cotización y dinos si la apruebas.{data.expiryDate ? ` Es válida hasta el ${day(data.expiryDate)}.` : ''}
          </p>
          <div className="flex gap-2">
            <button type="button" disabled={preview} title={preview ? 'Vista previa: solo lectura' : undefined} onClick={() => setDecision('reject')} className={`${BUTTON_SECONDARY_SM_CLASSES} text-red-600 dark:text-red-400 disabled:opacity-50`}>Rechazar</button>
            <button type="button" disabled={preview} title={preview ? 'Vista previa: solo lectura' : undefined} onClick={() => setDecision('accept')} className={`${BUTTON_PRIMARY_SM_CLASSES} disabled:opacity-50`}>Aprobar</button>
          </div>
        </div>
      )}
      {!data.canDecide && !data.decidedAt && data.status === 'Enviado' && (
        <p className="rounded-lg border border-neutral-200 dark:border-neutral-700 p-4 text-sm text-neutral-600 dark:text-neutral-300 print:hidden">Para aprobar o rechazar esta cotización, comunícate con el negocio.</p>
      )}
      {!data.canDecide && data.decidedAt && (
        <div className={`rounded-lg p-4 text-sm print:hidden ${data.status === 'Rechazado' ? 'bg-red-50 text-red-800 dark:bg-red-900/30 dark:text-red-200' : 'bg-green-50 text-green-800 dark:bg-green-900/30 dark:text-green-200'}`}>
          {data.status === 'Rechazado' ? 'Rechazaste' : 'Aprobaste'} esta cotización el {when(data.decidedAt)}.
          {data.decisionNote && <span className="block mt-1">Tu nota: {data.decisionNote}</span>}
        </div>
      )}

      <article className="bg-white dark:bg-neutral-800 rounded-lg shadow p-4 sm:p-8 space-y-6 print:shadow-none print:p-0">
        <header className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            {b?.logoUrl && <img src={b.logoUrl} alt="" className="h-14 max-w-[140px] object-contain" />}
            <div className="min-w-0 text-sm">
              <p className="text-base font-semibold" translate="no">{b?.businessName}</p>
              {b?.address && <p className="text-neutral-500 dark:text-neutral-400">{b.address}</p>}
              {(b?.phone || b?.email) && <p className="text-neutral-500 dark:text-neutral-400">{[b?.phone, b?.email].filter(Boolean).join(' · ')}</p>}
            </div>
          </div>
          <div className="sm:text-right text-sm">
            <p className="text-lg font-semibold flex sm:justify-end items-center gap-2">{data.label} <EstimateBadge status={data.status} /></p>
            <p className="text-neutral-500 dark:text-neutral-400">Fecha: {when(data.date)}</p>
            {data.expiryDate && <p className="text-neutral-500 dark:text-neutral-400">Válida hasta: {day(data.expiryDate)}</p>}
            <p className="mt-2"><span className="text-neutral-500 dark:text-neutral-400">Para:</span> <span translate="no">{data.client.name}</span></p>
          </div>
        </header>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-700 text-left text-neutral-500 dark:text-neutral-400">
                <th className="py-2 pr-3 font-medium">Descripción</th>
                <th className="py-2 px-3 font-medium text-right">Cant.</th>
                <th className="py-2 px-3 font-medium text-right">Precio</th>
                {hasDiscount && <th className="py-2 px-3 font-medium text-right">Descuento</th>}
                <th className="py-2 pl-3 font-medium text-right">Importe</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700">
              {data.items.map((i, idx) => (
                <tr key={idx} className="align-top">
                  <td className="py-2 pr-3">
                    <p className="font-medium">{i.name}{i.variationName ? ` · ${i.variationName}` : ''}</p>
                    {(i.bundleName || i.note) && <p className="text-xs text-neutral-500 dark:text-neutral-400">{[i.bundleName && `Paquete: ${i.bundleName}`, i.note].filter(Boolean).join(' · ')}</p>}
                  </td>
                  <td className="py-2 px-3 text-right tabular-nums">{i.quantity}</td>
                  <td className="py-2 px-3 text-right tabular-nums">{money(i.unitPrice)}</td>
                  {hasDiscount && <td className="py-2 px-3 text-right tabular-nums">{i.discount > 0.009 ? `−${money(i.discount)}` : '—'}</td>}
                  <td className="py-2 pl-3 text-right tabular-nums">{money(i.lineTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex justify-end">
          <dl className="w-full sm:w-64 text-sm space-y-1">
            <div className="flex justify-between"><dt className="text-neutral-500 dark:text-neutral-400">Subtotal</dt><dd className="tabular-nums">{money(data.subtotal)}</dd></div>
            <div className="flex justify-between"><dt className="text-neutral-500 dark:text-neutral-400">Impuesto</dt><dd className="tabular-nums">{money(data.tax)}</dd></div>
            <div className="flex justify-between border-t border-neutral-200 dark:border-neutral-700 pt-1 text-base font-semibold"><dt>Total</dt><dd className="tabular-nums">{money(data.total)}</dd></div>
          </dl>
        </div>

        {data.notes && (
          <section className="text-sm">
            <h2 className="font-semibold mb-1">Notas</h2>
            <p className="whitespace-pre-line text-neutral-600 dark:text-neutral-300">{data.notes}</p>
          </section>
        )}
        {b?.termsMode === 'text' && b.termsText && (
          <section className="text-xs text-neutral-500 dark:text-neutral-400">
            <h2 className="font-semibold mb-1">Términos y condiciones</h2>
            <p className="whitespace-pre-line">{b.termsText}</p>
          </section>
        )}
        {b?.termsMode === 'link' && b.termsUrl && (
          <p className="text-xs"><a href={b.termsUrl} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">Términos y condiciones del negocio</a></p>
        )}
      </article>

      <Modal
        isOpen={!!decision}
        onClose={() => { if (!sending) { setDecision(null); setNote(''); } }}
        title={decision === 'accept' ? 'Aprobar cotización' : 'Rechazar cotización'}
        size="md"
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => { setDecision(null); setNote(''); }} disabled={sending} className={BUTTON_SECONDARY_SM_CLASSES}>Cancelar</button>
            <button type="button" onClick={submit} disabled={sending}
              className={`${BUTTON_PRIMARY_SM_CLASSES} ${decision === 'reject' ? '!bg-red-600 hover:!bg-red-700' : ''}`}>
              {sending ? 'Enviando…' : decision === 'accept' ? 'Sí, la apruebo' : 'Rechazar'}
            </button>
          </div>
        }
      >
        <div className="space-y-3 text-sm">
          <p>
            {decision === 'accept'
              ? <>Vas a aprobar la {data.label} por <strong>{money(data.total)}</strong>. El negocio recibirá tu aprobación para continuar.</>
              : <>Vas a rechazar la {data.label}. Si quieres, dile al negocio por qué o qué cambiarías.</>}
          </p>
          <label className="block">
            <span className="text-neutral-600 dark:text-neutral-300">Nota para el negocio (opcional)</span>
            <textarea value={note} onChange={e => setNote(e.target.value)} maxLength={1000} rows={3}
              className="mt-1 block w-full px-3 py-2 text-sm rounded-md border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 focus:outline-none focus:ring-1 focus:ring-primary" />
          </label>
        </div>
      </Modal>
    </div>
  );
};
