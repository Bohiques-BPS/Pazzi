import React, { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { recurringPublic, type PublicEnroll } from '../../services/recurring';
import { AgilPayCardForm } from '../../components/pos/AgilPayCardForm';
import { TermsAcceptance } from '../../components/pos/TermsAcceptance';
import { PlanCancelRequest } from '../../components/pos/PlanCancelRequest';
import { usePublicT } from '../../hooks/usePublicTranslation';
import { ApiError } from '../../services/api';
import { formatNumber } from '../../utils/numberFormat';

const money = (n: number) => `$${formatNumber((Number(n) || 0))}`;
const INTERVAL_KEY: Record<string, string> = {
    daily: 'posx.recurring.interval.daily', weekly: 'posx.recurring.interval.weekly', biweekly: 'posx.recurring.interval.biweekly',
    monthly: 'posx.recurring.interval.monthly', quarterly: 'posx.recurring.interval.quarterly', annual: 'posx.recurring.interval.annual',
};

export const PublicEnrollPage: React.FC = () => {
    const { token } = useParams<{ token: string }>();
    const t = usePublicT();
    const [data, setData] = useState<PublicEnroll | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [accepted, setAccepted] = useState(false);
    const [done, setDone] = useState(false);
    // Períodos anteriores vencidos que el cliente decide pagar hoy (el actual es obligatorio).
    const [payPrev, setPayPrev] = useState<string[]>([]);

    const load = async () => {
        if (!token) return;
        setLoading(true); setError(null);
        try { setData(await recurringPublic.get(token)); }
        catch (err) { setError(err instanceof ApiError ? err.message : t('pay.load_error')); }
        finally { setLoading(false); }
    };
    useEffect(() => { load(); /* eslint-disable-next-line */ }, [token]);

    const items = useMemo(() => (Array.isArray(data?.items) ? data!.items! : []), [data]);

    if (loading) return <div className="min-h-screen flex items-center justify-center text-neutral-500">{t('pay.loading')}</div>;
    if (error || !data) {
        return (
            <div className="min-h-screen flex items-center justify-center px-4">
                <div className="text-center"><div className="text-5xl mb-3">🔒</div><p className="text-neutral-600 dark:text-neutral-300">{error || t('pay.not_found')}</p></div>
            </div>
        );
    }

    const b = data.business;
    const freq = t(INTERVAL_KEY[data.interval] || '') || data.interval;
    const alreadyEnrolled = data.enrolled || done;

    return (
        <div className="min-h-screen bg-neutral-100 dark:bg-neutral-900 py-8 px-4">
            <div className="max-w-lg mx-auto bg-white dark:bg-neutral-800 rounded-xl shadow-md overflow-hidden">
                {/* Encabezado del negocio */}
                <div className="p-6 text-center border-b border-neutral-200 dark:border-neutral-700">
                    {b.logoUrl && <img src={b.logoUrl} alt="" className="mx-auto max-h-16 object-contain mb-3" />}
                    <h1 className="text-xl font-bold text-neutral-800 dark:text-neutral-100">{b.businessName || t('enroll.title')}</h1>
                    {b.address && <p className="text-xs text-neutral-500">{b.address}</p>}
                    {b.phone && <p className="text-xs text-neutral-500">Tel: {b.phone}</p>}
                </div>

                <div className="p-6">
                    <h2 className="text-lg font-semibold text-neutral-800 dark:text-neutral-100 mb-1">{t('enroll.heading')}</h2>
                    {data.clientName && <p className="text-sm text-neutral-500 mb-3">{data.clientName}</p>}

                    {/* Resumen del plan */}
                    <div className="rounded-lg border border-neutral-200 dark:border-neutral-700 p-3 text-sm space-y-1 mb-4">
                        {items.length > 0 && items.map((it, i) => (
                            <div key={i} className="flex justify-between text-neutral-600 dark:text-neutral-300">
                                <span>{it.quantity} × {it.name}</span><span>{money(it.quantity * it.unitPrice)}</span>
                            </div>
                        ))}
                        <div className="flex justify-between font-bold text-neutral-900 dark:text-white pt-1 border-t border-neutral-100 dark:border-neutral-700">
                            <span>{t('enroll.per_period')}</span><span>{money(data.amount)} · {freq}</span>
                        </div>
                        {data.description && <p className="text-xs text-neutral-500 pt-1">{data.description}</p>}
                    </div>

                    {/* Cobro de hoy: el período actual (obligatorio) y, si hay, los anteriores sin pagar (opcionales). */}
                    {!alreadyEnrolled && data.currentPeriod && (() => {
                        const prev = data.previousPeriods || [];
                        const totalToday = data.currentPeriod.amount + prev.filter(p => payPrev.includes(p.key)).reduce((s, p) => s + p.amount, 0);
                        const allOn = prev.length > 0 && payPrev.length === prev.length;
                        return (
                            <div className="rounded-lg border border-neutral-200 dark:border-neutral-700 p-3 text-sm mb-4 space-y-2">
                                <div className="font-semibold text-neutral-800 dark:text-neutral-100">Cobro de hoy</div>
                                <label className="flex items-center gap-2 text-neutral-700 dark:text-neutral-200">
                                    <input type="checkbox" checked disabled className="h-4 w-4" />
                                    <span className="flex-1">{data.currentPeriod.label} <span className="text-xs text-neutral-400">(período actual)</span></span>
                                    <span className="font-medium">{money(data.currentPeriod.amount)}</span>
                                </label>
                                {prev.length > 0 && (
                                    <div className="pt-2 border-t border-neutral-100 dark:border-neutral-700 space-y-1.5">
                                        <div className="flex items-center justify-between">
                                            <span className="font-medium text-amber-700 dark:text-amber-400">Períodos anteriores sin pagar ({prev.length})</span>
                                            <button type="button" onClick={() => setPayPrev(allOn ? [] : prev.map(p => p.key))} className="text-xs text-primary hover:underline">{allOn ? 'Quitar todos' : 'Pagar todos'}</button>
                                        </div>
                                        <p className="text-xs text-neutral-500">Marca los que quieres pagar hoy. Los que no marques quedan como saldo pendiente con el negocio.</p>
                                        {prev.map(p => (
                                            <label key={p.key} className="flex items-center gap-2 text-neutral-700 dark:text-neutral-200 cursor-pointer">
                                                <input type="checkbox" checked={payPrev.includes(p.key)} onChange={e => setPayPrev(v => e.target.checked ? [...v, p.key] : v.filter(k => k !== p.key))} className="h-4 w-4" />
                                                <span className="flex-1">{p.label}</span>
                                                <span>{money(p.amount)}</span>
                                            </label>
                                        ))}
                                    </div>
                                )}
                                <div className="flex justify-between font-bold text-neutral-900 dark:text-white pt-2 border-t border-neutral-100 dark:border-neutral-700">
                                    <span>Total a pagar hoy</span><span>{money(totalToday)}</span>
                                </div>
                                <p className="text-xs text-neutral-500">
                                    Recibirás por correo una factura por cada período pagado.
                                    {data.nextChargeAfter ? ` Próximo cobro automático: ${new Date(data.nextChargeAfter).toLocaleDateString()} (${money(data.amount)}).` : ''}
                                </p>
                            </div>
                        );
                    })()}

                    {alreadyEnrolled ? (
                        <div className="text-center space-y-3 py-4">
                            <div className="mx-auto w-16 h-16 rounded-full bg-green-100 dark:bg-green-900/40 flex items-center justify-center">
                                <svg className="w-9 h-9 text-green-600 dark:text-green-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
                            </div>
                            <h3 className="text-lg font-bold text-neutral-900 dark:text-white">{t('enroll.done_title')}</h3>
                            <p className="text-sm text-neutral-500">{t('enroll.done_desc')}</p>
                            {/* El cliente puede pedir cancelar su plan (el negocio decide). */}
                            <div className="pt-4 text-left">
                                <PlanCancelRequest
                                    canRequest={!!data.canRequestCancel}
                                    pendingSince={data.cancelRequest?.requestedAt || null}
                                    onSubmit={async (reason) => { await recurringPublic.requestCancel(token!, reason); }}
                                    t={t}
                                />
                            </div>
                        </div>
                    ) : !data.agilpayEnabled ? (
                        <p className="text-sm text-center text-neutral-500">{t('pay.card_unavailable')}</p>
                    ) : (
                        <div className="space-y-4">
                            {/* Términos y condiciones */}
                            <TermsAcceptance checked={accepted} onChange={setAccepted} label={t('enroll.terms')} business={b} t={t} />
                            <div className={accepted ? '' : 'opacity-50 pointer-events-none select-none'} aria-disabled={!accepted}>
                                {!accepted && <p className="text-xs text-amber-600 dark:text-amber-400 mb-2">{t('enroll.terms_required')}</p>}
                                <AgilPayCardForm
                                    amount={data.currentPeriod ? data.currentPeriod.amount + (data.previousPeriods || []).filter(p => payPrev.includes(p.key)).reduce((s, p) => s + p.amount, 0) : (data.amountDue ?? data.amount)}
                                    t={t}
                                    onSuccess={() => setDone(true)}
                                    chargeFn={async (card) => {
                                        const r = await recurringPublic.enroll(token!, { ...card, acceptedTerms: true, payPrevious: payPrev });
                                        return { success: !!r.success, reference: r.reference || '' };
                                    }}
                                />
                            </div>
                            <p className="text-[11px] text-neutral-400 text-center">{t('enroll.first_charge_note')}</p>
                        </div>
                    )}
                </div>
            </div>
            <p className="text-center text-xs text-neutral-400 mt-4">{t('pay.secure')}</p>
        </div>
    );
};

export default PublicEnrollPage;
