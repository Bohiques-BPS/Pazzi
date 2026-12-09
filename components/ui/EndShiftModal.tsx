import React, { useEffect, useMemo, useState } from 'react';
import { Modal } from '../Modal';
import { BUTTON_PRIMARY_SM_CLASSES, BUTTON_SECONDARY_SM_CLASSES, inputFormStyle } from '../../constants';
import { cajasService, type CajaSession, type SessionTotals } from '../../services/cajas';
import { ApiError } from '../../services/api';
import { toast } from '../../hooks/useToast';
import { ExclamationTriangleIcon } from '../icons';
import { LoadingSkeleton } from './LoadingSkeleton';
import { useGlobalSettings, useTranslation } from '../../contexts/GlobalSettingsContext';
import { printCuadreOnClose } from '../../services/cuadrePrint';
import { formatNumber } from '../../utils/numberFormat';

interface EndShiftModalProps {
    isOpen: boolean;
    onClose: () => void;
    cajaId: string;
    cajaName?: string;
    /** Diferencia (en valor absoluto) por encima de la cual se considera "alta" y requiere confirmación. */
    differenceThreshold?: number;
    onClosed?: (session: CajaSession, totals: SessionTotals) => void;
}

export const EndShiftModal: React.FC<EndShiftModalProps> = ({
    isOpen,
    onClose,
    cajaId,
    cajaName,
    differenceThreshold = 5,
    onClosed,
}) => {
    const { t } = useTranslation();
    const { settings } = useGlobalSettings();
    const [loading, setLoading] = useState(true);
    const [session, setSession] = useState<CajaSession | null>(null);
    const [totals, setTotals] = useState<SessionTotals | null>(null);
    const [countedCash, setCountedCash] = useState<string>('');
    const [notes, setNotes] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [confirmHighDiff, setConfirmHighDiff] = useState(false);

    useEffect(() => {
        if (!isOpen) return;
        let cancelled = false;
        setLoading(true);
        setError(null);
        setCountedCash('');
        setNotes('');
        setConfirmHighDiff(false);
        cajasService.getCurrentSession(cajaId)
            .then(({ session, totals }) => {
                if (cancelled) return;
                if (!session) {
                    setError(t('cmpx.endshift.no_open_session'));
                } else {
                    setSession(session);
                    setTotals(totals);
                }
            })
            .catch(err => {
                if (cancelled) return;
                setError(err instanceof ApiError ? err.message : t('cmpx.endshift.load_error'));
            })
            .finally(() => { if (!cancelled) setLoading(false); });
        return () => { cancelled = true; };
    }, [isOpen, cajaId]);

    const counted = parseFloat(countedCash || '0');
    const expected = totals?.expectedCash ?? 0;
    const difference = useMemo(() => {
        if (!totals) return 0;
        return Math.round((counted - expected) * 100) / 100;
    }, [counted, expected, totals]);

    const isHighDifference = Math.abs(difference) >= differenceThreshold;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!session || !totals) return;
        if (countedCash === '' || isNaN(counted) || counted < 0) {
            setError(t('cmpx.endshift.counted_required'));
            return;
        }
        if (isHighDifference && !confirmHighDiff) {
            setError(t('cmpx.endshift.diff_confirm_required', { amount: formatNumber(Math.abs(difference)) }));
            return;
        }
        setSubmitting(true);
        setError(null);
        try {
            const result = await cajasService.closeSession(cajaId, {
                countedCash: counted,
                closingNotes: notes.trim() || undefined,
                forceWithDifference: isHighDifference,
            });
            toast.success(
                difference === 0
                    ? t('cmpx.endshift.closed_no_diff')
                    : t('cmpx.endshift.closed_with_diff', { amount: formatNumber(Math.abs(difference)) })
            );
            // Con "Imprimir automáticamente al finalizar" (Config. Factura), la hoja de cuadre sale sola;
            // se espera antes de salir de la pantalla (puede cerrar la sesión).
            const opener = (session as any).openedByUser;
            if (settings?.receiptConfig?.autoPrint) await printCuadreOnClose({
                businessName: (settings as any)?.receiptConfig?.businessName,
                cajaName, date: new Date(), sessionId: session.id,
                cashier: totals.cashierName || (opener ? `${opener.name} ${opener.lastName || ''}`.trim() : undefined),
                // Aquí solo se cuenta el efectivo; los demás métodos salen como informativos.
                rows: [
                    { label: 'Efectivo (gaveta)', expected: totals.expectedCash, counted },
                    ...totals.byMethod.filter(m => !/efectivo|cash/i.test(m.method)).map(m => ({ label: m.method, expected: m.amount, counted: null })),
                ],
                totalSales: totals.totalSales, salesCount: totals.salesCount, returnsCount: totals.returnsCount,
                cash: { openingFloat: totals.openingFloat, cashSales: totals.cashSales, cashIn: totals.cashIn, payouts: totals.payouts, cashRefunds: totals.cashRefunds, expectedCash: totals.expectedCash },
                notes,
            }, m => toast.error(m));
            onClosed?.(result.session, result.totals);
            onClose();
        } catch (err) {
            setError(err instanceof ApiError ? err.message : t('cmpx.endshift.close_error'));
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} title={`${t('cmpx.endshift.title')}${cajaName ? ` — ${cajaName}` : ''}`} size="md">
            {loading && <LoadingSkeleton variant="form" rows={5} />}

            {!loading && error && !session && (
                <div className="p-4 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start">
                    <ExclamationTriangleIcon className="w-5 h-5 mr-2 flex-shrink-0 mt-0.5" />
                    {error}
                </div>
            )}

            {!loading && session && totals && (
                <form onSubmit={handleSubmit} className="space-y-3">
                    <div className="text-sm space-y-1 p-3 bg-neutral-50 dark:bg-neutral-700/50 rounded-md">
                        <h4 className="text-xs uppercase tracking-wide font-semibold text-neutral-600 dark:text-neutral-300 mb-1">{t('cmpx.endshift.shift_summary')}</h4>
                        <Row label={t('cmpx.endshift.total_sales')} value={totals.totalSales} />
                        <Row label={t('cmpx.endshift.in_cash')} value={totals.cashSales} sub />
                        <Row label={t('cmpx.endshift.in_card')} value={totals.cardSales} sub />
                        <Row label={t('cmpx.endshift.other_methods')} value={totals.otherSales} sub />
                        {totals.cashRefunds > 0 && <Row label={t('cmpx.endshift.cash_refunds')} value={totals.cashRefunds} sub />}
                    </div>

                    <div className="text-sm space-y-1 p-3 bg-neutral-50 dark:bg-neutral-700/50 rounded-md">
                        <h4 className="text-xs uppercase tracking-wide font-semibold text-neutral-600 dark:text-neutral-300 mb-1">{t('cmpx.endshift.cash')}</h4>
                        <Row label={t('cmpx.endshift.opening_float')} value={totals.openingFloat} />
                        <Row label={t('cmpx.endshift.cash_sales')} value={totals.cashSales} prefix="+" />
                        {totals.cashIn > 0 && <Row label={t('cmpx.endshift.cash_in')} value={totals.cashIn} prefix="+" />}
                        <Row label={t('cmpx.endshift.payouts')} value={totals.payouts} prefix="-" />
                        {totals.cashRefunds > 0 && <Row label={t('cmpx.endshift.refunds')} value={totals.cashRefunds} prefix="-" />}
                        <div className="flex justify-between font-semibold border-t pt-1 mt-1 border-neutral-300 dark:border-neutral-600">
                            <span>{t('cmpx.endshift.expected_cash')}</span>
                            <span className="text-lg text-primary">${formatNumber(totals.expectedCash)}</span>
                        </div>
                    </div>

                    <div>
                        <label className="block text-sm font-medium">{t('cmpx.endshift.counted_cash')}</label>
                        <div className="relative mt-1">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500">$</span>
                            <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={countedCash}
                                onChange={(e) => setCountedCash(e.target.value)}
                                className={`${inputFormStyle} pl-7`}
                                placeholder="0.00"
                                required
                                autoFocus
                            />
                        </div>
                    </div>

                    {countedCash !== '' && (
                        <div className={`p-3 rounded-md text-sm ${
                            difference === 0
                                ? 'bg-green-50 border border-green-200 text-green-700'
                                : Math.abs(difference) < differenceThreshold
                                  ? 'bg-amber-50 border border-amber-200 text-amber-700'
                                  : 'bg-red-50 border border-red-200 text-red-700'
                        }`}>
                            <div className="flex justify-between font-semibold">
                                <span>{t('cmpx.endshift.difference')}</span>
                                <span>{difference >= 0 ? '+' : '-'}${formatNumber(Math.abs(difference))}</span>
                            </div>
                            {difference !== 0 && (
                                <p className="text-xs mt-1">
                                    {difference > 0
                                        ? t('cmpx.endshift.diff_over', { amount: formatNumber(Math.abs(difference)) })
                                        : t('cmpx.endshift.diff_short', { amount: formatNumber(Math.abs(difference)) })}
                                </p>
                            )}
                        </div>
                    )}

                    <div>
                        <label className="block text-sm font-medium">{t('cmpx.endshift.closing_notes')}</label>
                        <textarea
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            rows={2}
                            className={inputFormStyle}
                            placeholder={t('cmpx.endshift.closing_notes_ph')}
                        />
                    </div>

                    {isHighDifference && countedCash !== '' && (
                        <label className="flex items-start gap-2 p-2 rounded-md bg-red-50 dark:bg-red-900/20 border border-red-200 text-sm">
                            <input
                                type="checkbox"
                                checked={confirmHighDiff}
                                onChange={(e) => setConfirmHighDiff(e.target.checked)}
                                className="mt-0.5"
                            />
                            <span className="text-red-700 dark:text-red-300">
                                {t('cmpx.endshift.confirm_diff_text')}
                                <strong> ${formatNumber(Math.abs(difference))}</strong>.
                            </span>
                        </label>
                    )}

                    {error && (
                        <div className="p-2 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm">
                            {error}
                        </div>
                    )}

                    <div className="flex justify-end space-x-2 pt-2">
                        <button type="button" onClick={onClose} className={BUTTON_SECONDARY_SM_CLASSES}>{t('cmpx.endshift.continue_shift')}</button>
                        <button type="submit" className={BUTTON_PRIMARY_SM_CLASSES} disabled={submitting}>
                            {submitting ? t('cmpx.endshift.closing') : t('cmpx.endshift.close_shift')}
                        </button>
                    </div>
                </form>
            )}
        </Modal>
    );
};

const Row: React.FC<{ label: string; value: number; sub?: boolean; prefix?: string }> = ({ label, value, sub, prefix }) => (
    <div className={`flex justify-between ${sub ? 'pl-4 text-neutral-500 dark:text-neutral-400' : ''}`}>
        <span>{label}:</span>
        <span>{prefix ? `${prefix} ` : ''}${formatNumber(value)}</span>
    </div>
);
