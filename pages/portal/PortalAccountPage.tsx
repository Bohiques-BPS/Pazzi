import React, { useCallback, useEffect, useState } from 'react';
import { usePortal } from './PortalLayout';
import { portalService, payUrl, type PortalWallet, type PortalRecurringPlan } from '../../services/portal';
import { Card, day, money, when } from './portalUi';
import { Modal } from '../../components/Modal';
import { BUTTON_PRIMARY_SM_CLASSES, BUTTON_SECONDARY_SM_CLASSES } from '../../constants';
import { toast } from '../../hooks/useToast';

const PLAN_STATE: Record<string, [string, string]> = {
  active: ['Activo', 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300'],
  paused: ['En pausa', 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'],
  pending_card: ['Falta tu tarjeta', 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300'],
  completed: ['Terminado', 'bg-neutral-200 text-neutral-700 dark:bg-neutral-700 dark:text-neutral-200'],
};
const CHARGE_STATE: Record<string, [string, string]> = {
  approved: ['Cobrado', 'text-green-700 dark:text-green-400'], paid: ['Pagado', 'text-green-700 dark:text-green-400'],
  declined: ['Rechazado', 'text-red-600'], error: ['Error', 'text-red-600'], overdue: ['Vencido', 'text-red-600'], pending: ['Pendiente', 'text-amber-600'],
};

/** Saldo a favor, puntos de lealtad y pagos recurrentes del cliente en cada negocio. */
export const PortalAccountPage: React.FC = () => {
  const { store, businesses, preview } = usePortal();
  const many = businesses.length > 1 && !store;
  const [wallet, setWallet] = useState<PortalWallet[] | null>(null);
  const [plans, setPlans] = useState<PortalRecurringPlan[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cancelPlan, setCancelPlan] = useState<PortalRecurringPlan | null>(null);
  const [reason, setReason] = useState('');
  const [sending, setSending] = useState(false);

  const load = useCallback(() => {
    setError(null);
    Promise.all([portalService.wallet(store), portalService.recurring(store)])
      .then(([w, p]) => { setWallet(w); setPlans(p); })
      .catch((e: any) => setError(e?.message || 'No se pudo cargar tu cuenta'));
  }, [store]);
  useEffect(() => { setWallet(null); setPlans(null); load(); }, [load]);

  const sendCancel = async () => {
    if (!cancelPlan) return;
    setSending(true);
    try {
      await portalService.requestRecurringCancel(cancelPlan.id, reason.trim() || undefined);
      toast.success('Enviamos tu solicitud. El negocio te confirmará la cancelación.');
      setCancelPlan(null); setReason('');
      load();
    } catch (e: any) { toast.error(e?.message || 'No se pudo enviar la solicitud'); }
    finally { setSending(false); }
  };

  if (error) return <p className="text-red-600">{error}</p>;
  if (!wallet || !plans) return <p className="text-center text-neutral-500 py-16">Cargando…</p>;
  const shownWallet = wallet.filter(w => w.storeCredit > 0.009 || w.loyalty.enabled);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Mi cuenta</h1>

      <Card title="Saldo a favor y puntos">
        {shownWallet.length === 0 ? (
          <p className="text-sm text-neutral-500 dark:text-neutral-400">No tienes saldo a favor ni puntos acumulados.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {shownWallet.map(w => (
              <div key={w.storeOwnerId} className="rounded-lg border border-neutral-200 dark:border-neutral-700 p-4 space-y-2">
                {(many || businesses.length > 1) && <p className="text-sm font-medium" translate="no">{w.businessName}</p>}
                <div className="flex gap-6">
                  <div>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">Saldo a favor</p>
                    <p className="text-xl font-semibold tabular-nums">{money(w.storeCredit)}</p>
                  </div>
                  {w.loyalty.enabled && (
                    <div>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">Puntos{w.loyalty.level ? ` · ${w.loyalty.level}` : ''}</p>
                      <p className="text-xl font-semibold tabular-nums">{w.loyalty.points.toLocaleString('en-US')}</p>
                    </div>
                  )}
                </div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  {w.storeCredit > 0.009 ? 'Puedes usar tu saldo en tu próxima compra en el negocio. ' : ''}
                  {w.loyalty.pointsPerDollar > 0 ? `Ganas ${w.loyalty.pointsPerDollar} punto${w.loyalty.pointsPerDollar === 1 ? '' : 's'} por cada $1.` : ''}
                </p>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card title="Pagos recurrentes">
        {plans.length === 0 ? (
          <p className="text-sm text-neutral-500 dark:text-neutral-400">No tienes pagos recurrentes.</p>
        ) : (
          <div className="space-y-4">
            {plans.map(p => {
              const [stLabel, stCls] = PLAN_STATE[p.status] || [p.status, PLAN_STATE.completed[1]];
              return (
                <section key={p.id} className="rounded-lg border border-neutral-200 dark:border-neutral-700 p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium flex flex-wrap items-center gap-2">{p.description} <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${stCls}`}>{stLabel}</span></p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">
                        {many ? `${p.businessName} · ` : ''}{p.every}
                        {p.mode === 'auto_charge' ? (p.cardLast4 ? ` · Tarjeta •••• ${p.cardLast4}` : '') : ' · Te enviamos la factura para pagar'}
                        {p.occurrences ? ` · ${p.occurrences.done} de ${p.occurrences.max} pagos` : ''}
                        {p.endDate ? ` · hasta ${day(p.endDate)}` : ''}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold tabular-nums">{money(p.amount)}</p>
                      {p.nextChargeDate && <p className="text-xs text-neutral-500 dark:text-neutral-400">Próximo: {day(p.nextChargeDate)}</p>}
                    </div>
                  </div>

                  {p.enrollToken && (
                    <div className="rounded-md bg-sky-50 dark:bg-sky-900/30 p-3 text-sm text-sky-800 dark:text-sky-200 flex flex-wrap items-center justify-between gap-2">
                      <span>Para empezar los cobros, registra tu tarjeta de forma segura.</span>
                      <a href={`/enroll/${p.enrollToken}`} target="_blank" rel="noopener noreferrer" className={BUTTON_PRIMARY_SM_CLASSES}>Registrar tarjeta</a>
                    </div>
                  )}

                  {p.charges.length > 0 && (
                    <ul className="text-sm divide-y divide-neutral-100 dark:divide-neutral-700">
                      {p.charges.map((c, i) => {
                        const [cl, cc] = CHARGE_STATE[c.status] || [c.status, ''];
                        const owes = c.payToken && (c.balance ?? 0) > 0.009;
                        return (
                          <li key={i} className="py-1.5 flex items-center justify-between gap-3">
                            <span className="text-neutral-600 dark:text-neutral-300">{when(c.date)}</span>
                            <span className={`text-xs font-medium ${cc}`}>{cl}</span>
                            <span className="flex-1 text-right tabular-nums">{money(c.amount)}</span>
                            {c.payToken && (
                              <a href={payUrl(c.payToken)} target="_blank" rel="noopener noreferrer" className={`${owes ? BUTTON_PRIMARY_SM_CLASSES : BUTTON_SECONDARY_SM_CLASSES} !py-0.5 !text-xs`}>{owes ? 'Pagar' : 'Ver'}</a>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  {p.cancelRequestedAt ? (
                    <p className="text-xs text-amber-600">Pediste cancelar este plan el {when(p.cancelRequestedAt)}. El negocio te confirmará.</p>
                  ) : p.canRequestCancel && !preview && (
                    <button type="button" onClick={() => setCancelPlan(p)} className="text-xs text-red-600 hover:underline">Pedir cancelación</button>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </Card>

      <Modal isOpen={!!cancelPlan} onClose={() => { if (!sending) { setCancelPlan(null); setReason(''); } }} title="Pedir cancelación" size="md"
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => { setCancelPlan(null); setReason(''); }} disabled={sending} className={BUTTON_SECONDARY_SM_CLASSES}>Volver</button>
            <button type="button" onClick={sendCancel} disabled={sending} className={`${BUTTON_PRIMARY_SM_CLASSES} !bg-red-600 hover:!bg-red-700`}>{sending ? 'Enviando…' : 'Enviar solicitud'}</button>
          </div>
        }>
        <div className="space-y-3 text-sm">
          <p>Le pediremos al negocio que cancele <strong>{cancelPlan?.description}</strong>. Los cobros siguen hasta que el negocio lo confirme.</p>
          <label className="block">
            <span className="text-neutral-600 dark:text-neutral-300">Motivo (opcional)</span>
            <textarea value={reason} onChange={e => setReason(e.target.value)} maxLength={1000} rows={3}
              className="mt-1 block w-full px-3 py-2 text-sm rounded-md border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 focus:outline-none focus:ring-1 focus:ring-primary" />
          </label>
        </div>
      </Modal>
    </div>
  );
};
