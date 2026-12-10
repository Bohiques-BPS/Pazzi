import React, { useEffect, useMemo, useState } from 'react';
import { Modal } from '../Modal';
import { cajasService, type CajaSession, type SessionTotals } from '../../services/cajas';
import { timeclockService } from '../../services/timeclock';
import { ApiError } from '../../services/api';
import { toast } from '../../hooks/useToast';
import { LoadingSkeleton } from '../ui/LoadingSkeleton';
import { cashWithdrawal, printCuadre, printCuadreOnClose, type CuadrePrintData } from '../../services/cuadrePrint';
import { useGlobalSettings } from '../../contexts/GlobalSettingsContext';
import { formatNumber } from '../../utils/numberFormat';

interface DailyCloseModalProps {
    isOpen: boolean;
    onClose: () => void;
    cajaId: string;
    cajaName?: string;
    /** Cajero que está realizando el cuadre (operador actual del POS, tras cambio de usuario). */
    currentCashierName?: string;
    /** Umbral (valor absoluto) de diferencia de efectivo que exige confirmación. */
    differenceThreshold?: number;
    /** Se llama al cerrar el turno con éxito (para que el POS resetee/navegue). */
    onClosed?: () => void;
    /** Abre el historial de turnos (para revisar/reimprimir turnos ya cerrados). */
    onOpenHistory?: () => void;
    /** Caja moderna: un solo título, datos del turno en una línea, textos en español y confirmación al cerrar. */
    modern?: boolean;
}

const money = (n: number | null | undefined) => `$${formatNumber((Number(n) || 0))}`;
const isCash = (m: string) => /efectivo|cash/i.test(m);
// Métodos que NO son dinero físico/electrónico a contar (crédito de cliente, factura pendiente):
// se muestran en el desglose como informativos, pero no se cuentan ni entran al total contado.
const isNonCountable = (m: string) => /cr[ée]dito|credit|factura|invoice/i.test(m);

// Denominaciones de USD (Puerto Rico) para el conteo asistido de la gaveta: billetes + monedas.
// El cajero digita la CANTIDAD de cada una y el sistema suma automáticamente el efectivo contado.
const DENOMINATIONS: { v: number; label: string }[] = [
    { v: 100, label: '$100' },
    { v: 50, label: '$50' },
    { v: 20, label: '$20' },
    { v: 10, label: '$10' },
    { v: 5, label: '$5' },
    { v: 1, label: '$1' },
    { v: 0.25, label: '25¢' },
    { v: 0.10, label: '10¢' },
    { v: 0.05, label: '5¢' },
    { v: 0.01, label: '1¢' },
];

/** Fila del cuadre: método, esperado por el POS, contado por el cajero. */
interface CuadreRow {
    key: string;
    label: string;
    expected: number;
    cash: boolean;
    countable: boolean;
}

export const DailyCloseModal: React.FC<DailyCloseModalProps> = ({
    isOpen,
    onClose,
    cajaId,
    cajaName,
    currentCashierName,
    differenceThreshold = 5,
    onClosed,
    onOpenHistory,
    modern = false,
}) => {
    // Caja moderna: confirmación antes de cerrar el turno (no se puede deshacer).
    const [confirmClose, setConfirmClose] = useState(false);
    const { settings } = useGlobalSettings();
    const [loading, setLoading] = useState(true);
    const [session, setSession] = useState<CajaSession | null>(null);
    const [totals, setTotals] = useState<SessionTotals | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [counted, setCounted] = useState<Record<string, string>>({});
    const [notes, setNotes] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [confirmHighDiff, setConfirmHighDiff] = useState(false);
    const [punchOnClose, setPunchOnClose] = useState(true);
    // Conteo asistido por denominación: cuando está activo, el efectivo de la gaveta se calcula
    // sumando (denominación × cantidad) en vez de digitarse a mano.
    const [denomMode, setDenomMode] = useState(true);
    const [denomCounts, setDenomCounts] = useState<Record<string, string>>({});
    // Modal propio para el conteo por denominación (más espacio y números más grandes).
    const [denomOpen, setDenomOpen] = useState(false);

    useEffect(() => {
        if (!isOpen || !cajaId) return;
        let cancelled = false;
        setLoading(true);
        setError(null);
        setSession(null);
        setTotals(null);
        setCounted({});
        setNotes('');
        setConfirmHighDiff(false);
        setDenomMode(true); // por defecto: contar efectivo por denominación
        setDenomCounts({});
        cajasService.getCurrentSession(cajaId)
            .then(({ session, totals }) => {
                if (cancelled) return;
                if (!session || !totals) { setError('Esta caja no tiene un turno abierto.'); return; }
                setSession(session);
                setTotals(totals);
            })
            .catch(err => { if (!cancelled) setError(err instanceof ApiError ? err.message : 'No se pudo cargar el cuadre.'); })
            .finally(() => { if (!cancelled) setLoading(false); });
        return () => { cancelled = true; };
    }, [isOpen, cajaId]);

    // Filas del cuadre: Efectivo (gaveta, esperado = efectivo esperado) + cada método electrónico.
    const rows: CuadreRow[] = useMemo(() => {
        if (!totals) return [];
        const others = totals.byMethod.filter(m => !isCash(m.method));
        // Contables primero (tarjeta/ATH/cheque), luego los informativos (crédito/factura) al final.
        const sorted = [...others].sort((a, b) => Number(isNonCountable(a.method)) - Number(isNonCountable(b.method)));
        return [
            { key: '__cash__', label: 'Efectivo (gaveta)', expected: totals.expectedCash, cash: true, countable: true },
            // En la caja moderna "Crédito C." se muestra como "Cuenta del cliente" (la clave sigue siendo el método).
            ...sorted.map(m => ({ key: m.method, label: modern && /cr[eé]dito/i.test(m.method) ? 'Cuenta del cliente' : m.method, expected: m.amount, cash: false, countable: !isNonCountable(m.method) })),
        ];
    }, [totals, modern]);

    const num = (v: string | undefined) => {
        const n = parseFloat(v ?? '');
        return isNaN(n) ? 0 : n;
    };

    // Total del conteo por denominación (Σ valor × cantidad), redondeado a centavos.
    const denomInt = (v: string | undefined) => {
        const n = parseInt(v ?? '', 10);
        return isNaN(n) || n < 0 ? 0 : n;
    };
    const denomTotal = useMemo(
        () => Math.round(DENOMINATIONS.reduce((s, d) => s + d.v * denomInt(denomCounts[String(d.v)]), 0) * 100) / 100,
        [denomCounts],
    );
    const anyDenomEntered = DENOMINATIONS.some(d => (denomCounts[String(d.v)] ?? '') !== '');

    // En modo denominación el efectivo contado = suma de billetes/monedas; si no, lo digitado.
    const cashCounted = denomMode ? denomTotal : num(counted['__cash__']);
    const cashExpected = totals?.expectedCash ?? 0;
    const cashDiff = Math.round((cashCounted - cashExpected) * 100) / 100;
    const isHighDiff = Math.abs(cashDiff) >= differenceThreshold;
    const cashEntered = denomMode ? anyDenomEntered : (counted['__cash__'] ?? '') !== '';

    // El total contable excluye las filas informativas (crédito/factura): no se cuenta ese dinero.
    const totalExpected = rows.filter(r => r.countable).reduce((s, r) => s + r.expected, 0);
    const totalCounted = rows.filter(r => r.countable).reduce((s, r) => s + (r.cash ? cashCounted : num(counted[r.key])), 0);

    const handleClose = async () => {
        if (!session || !totals) return;
        if (!cashEntered || cashCounted < 0) { setError('Ingresa el efectivo contado en la gaveta.'); return; }
        if (isHighDiff && !confirmHighDiff) {
            if (denomMode) { setDenomOpen(true); return; }
            setError(`Hay una diferencia de efectivo de ${money(Math.abs(cashDiff))}. Marca la confirmación para cerrar de todos modos.`);
            return;
        }
        // Conteo por método para el registro/cuadre.
        const countedByMethod: Record<string, number> = { Efectivo: cashCounted };
        for (const r of rows) {
            if (r.cash || !r.countable) continue; // crédito/factura no se cuentan
            countedByMethod[r.key] = num(counted[r.key]); // clave = nombre real del método (la etiqueta puede cambiar)
        }
        setSubmitting(true);
        setError(null);
        try {
            await cajasService.closeSession(cajaId, {
                countedCash: cashCounted,
                countedByMethod,
                closingNotes: notes.trim() || undefined,
                forceWithDifference: isHighDiff,
            });
            toast.success(cashDiff === 0 ? 'Turno cerrado sin diferencia ✓' : `Turno cerrado con diferencia de ${money(Math.abs(cashDiff))}`);
            // Con "Imprimir automáticamente al finalizar" (Config. Factura), la hoja de cuadre sale sola;
            // se espera antes de salir de la pantalla (puede cerrar la sesión).
            const sheet = settings?.receiptConfig?.autoPrint ? cuadreData() : null;
            if (sheet) await printCuadreOnClose(sheet, m => toast.error(m));
            // Ponche de salida al cerrar turno: registra la SALIDA del cajero (best-effort).
            // Si la secuencia del día no permite salir aún (p. ej. está en almuerzo), el servidor
            // lo rechaza y no bloquea el cierre.
            if (punchOnClose) {
                try {
                    const r = await timeclockService.punchSelf('OUT');
                    toast.success(r.type === 'OUT' ? 'Salida registrada (ponche) ✓' : 'Ponche registrado ✓');
                } catch { /* no bloquea el cierre */ }
            }
            onClosed?.();
            onClose();
        } catch (err) {
            setError(err instanceof ApiError ? err.message : 'Error al cerrar el turno.');
        } finally {
            setSubmitting(false);
        }
    };

    const requestClose = () => {
        if (!session || !totals) return;
        setError(null);
        if (!cashEntered || cashCounted < 0) { setError('Escriba el efectivo contado en la gaveta.'); return; }
        if (isHighDiff && !confirmHighDiff) {
            if (denomMode) { setDenomOpen(true); return; }
            setError(`Hay una diferencia de efectivo de ${money(Math.abs(cashDiff))}. Marque la confirmación para cerrar de todos modos.`);
            return;
        }
        setConfirmClose(true);
    };

    const openedAt = session ? new Date(session.openedAt) : null;
    // Fecha del cuadre = HOY (el día en que se realiza el cierre), no la fecha de apertura del turno
    // (un turno puede haber quedado abierto desde ayer). El timestamp de apertura se ve en "Comentarios".
    const cuadreDate = new Date();
    // Cajero: el operador actual que está haciendo el cuadre (tras cambio de usuario). Si no se pasa,
    // caemos al que hizo las ventas del turno, y por último a quien lo abrió.
    const cajero = (currentCashierName || '').trim()
        || totals?.cashierName
        || (session?.openedByUser ? `${session.openedByUser.name} ${session.openedByUser.lastName || ''}`.trim() : '—');

    const diffColor = (d: number) => d === 0 ? 'text-neutral-500' : d > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400';

    // Imprime el cuadre como RECIBO (térmica; o 80 mm por el navegador si no hay impresora).
    const cuadreData = (): CuadrePrintData | null => {
        if (!totals) return null;
        return {
            businessName: (settings as any)?.receiptConfig?.businessName,
            cajaName, date: cuadreDate, cashier: cajero, sessionId: session?.id,
            rows: rows.map(r => ({ label: r.label, expected: r.expected, counted: r.countable ? (r.cash ? cashCounted : num(counted[r.key])) : null })),
            totalSales: totals.totalSales, salesCount: totals.salesCount, returnsCount: totals.returnsCount,
            cash: { openingFloat: totals.openingFloat, cashSales: totals.cashSales, cashIn: totals.cashIn, payouts: totals.payouts, cashRefunds: totals.cashRefunds, expectedCash: totals.expectedCash, countedCash: cashEntered ? cashCounted : null },
            denominations: denomMode ? DENOMINATIONS.map(d => { const qty = denomInt(denomCounts[String(d.v)]); return { label: d.label, qty, subtotal: Math.round(d.v * qty * 100) / 100 }; }) : undefined,
            notes,
        };
    };
    const handlePrint = () => {
        const sheet = cuadreData();
        if (!sheet) return;
        printCuadre(sheet).catch(e => toast.error(e?.message || 'No se pudo imprimir el cuadre.'));
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} title={modern ? `Cuadre de caja${cajaName ? ` · ${cajaName}` : ''}` : 'Cuadre de tienda diario (F7)'} size="screen">
            {loading ? (
                <LoadingSkeleton variant="form" rows={6} />
            ) : error && !session ? (
                <p className="text-center text-neutral-500 py-8">{error}</p>
            ) : !totals || !session ? (
                <p className="text-center text-neutral-500 py-8">Sin datos.</p>
            ) : (
                <div className="text-sm">
                    {modern && totals.salesCount === 0 && totals.returnsCount === 0 && (
                        <div className="mb-3 rounded-lg bg-amber-50 dark:bg-amber-900/20 ring-1 ring-inset ring-amber-200 dark:ring-amber-800 px-3 py-2 text-sm text-amber-800 dark:text-amber-200">
                            Este turno aún no tiene ventas. Si vendió y luego cerró y abrió turno, esas ventas quedaron en el turno anterior.
                        </div>
                    )}
                    {modern && (() => {
                        const hours = openedAt ? Math.max(0, (Date.now() - openedAt.getTime()) / 3600000) : 0;
                        return (
                            <div className="mb-4">
                                <p className="text-sm text-neutral-600 dark:text-neutral-300 -mt-1 mb-2">Cuente lo que hay en la caja y cierre el turno.</p>
                                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-neutral-700 dark:text-neutral-200">
                                    <span className="font-semibold">{(() => { const d = cuadreDate.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' }); return d.charAt(0).toUpperCase() + d.slice(1); })()}</span>
                                    {openedAt && <span>Abierto {openedAt.toLocaleTimeString('es-PR', { hour: 'numeric', minute: '2-digit', hour12: true })} · {hours < 1 ? `${Math.round(hours * 60)} min` : `${Math.floor(hours)} h`}</span>}
                                    <span>Cajero: <b>{cajero}</b></span>
                                    <span className="text-neutral-500">Turno #{session.id.slice(0, 6).toUpperCase()}</span>
                                    {onOpenHistory && <button type="button" onClick={onOpenHistory} className="text-blue-600 dark:text-blue-400 hover:underline">Turnos anteriores</button>}
                                </div>
                            </div>
                        );
                    })()}
                    {!modern && (<>
                    {/* Barra superior estilo legacy */}
                    <div className="flex items-center justify-between rounded-md bg-blue-600 text-white px-4 py-2 mb-3">
                        <span className="font-semibold">{cuadreDate.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span>
                        <span className="text-lg font-bold">Cuadre de tienda diario</span>
                        <span className="text-xs opacity-90">{cajaName || ''}</span>
                    </div>

                    {/* Aviso: este turno no tiene ventas (probablemente están en un turno anterior ya cerrado). */}
                    {totals.salesCount === 0 && totals.returnsCount === 0 && (
                        <div className="mb-3 flex items-center justify-between gap-3 rounded-md bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 px-3 py-2 text-sm text-amber-800 dark:text-amber-200">
                            <span>Este turno aún no tiene ventas. Si vendiste y luego cerraste/abriste turno, esas ventas quedaron en el turno anterior.</span>
                            {onOpenHistory && <button onClick={onOpenHistory} className="whitespace-nowrap px-3 py-1.5 rounded-md bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold">Ver turnos anteriores</button>}
                        </div>
                    )}

                    {/* Fila: Fecha / Cajero / Cuadre# */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-3">
                        <Field label="Fecha" value={cuadreDate.toLocaleDateString()} />
                        <Field label="Cajero" value={cajero} />
                        <Field label="Turno #" value={session.id.slice(0, 8)} />
                    </div>
                    </>)}

                    <div className="grid grid-cols-1 lg:grid-cols-1 gap-3">
                        {/* Columnas POS vs conteo (ancho completo para que se lea mejor) */}
                        <div className="border border-neutral-200 dark:border-neutral-700 rounded-md overflow-hidden">
                            <div className="grid grid-cols-12 bg-neutral-100 dark:bg-neutral-700/50 text-sm font-semibold text-neutral-600 dark:text-neutral-300">
                                <div className="col-span-5 px-3 py-2">Método</div>
                                <div className="col-span-3 px-3 py-2 text-right">{modern ? 'Sistema' : 'Datos Caja POS'}</div>
                                <div className="col-span-2 px-2 py-2 text-right">{modern ? 'Contado' : 'Conteo'}</div>
                                <div className="col-span-2 px-3 py-2 text-right">Diferencia</div>
                            </div>
                            <div className="divide-y divide-neutral-100 dark:divide-neutral-700">
                                {rows.map(r => {
                                    const c = num(counted[r.key]);
                                    const entered = (counted[r.key] ?? '') !== '';
                                    const d = Math.round((c - r.expected) * 100) / 100;
                                    // Filas informativas (crédito/factura): muestran el total pero NO se cuentan.
                                    if (!r.countable) {
                                        return (
                                            <div key={r.key} className="grid grid-cols-12 items-center text-neutral-500 dark:text-neutral-400">
                                                <div className="col-span-5 px-3 py-1.5">{r.label} <span className="text-[10px] uppercase tracking-wide">(informativo)</span></div>
                                                <div className="col-span-3 px-3 py-1.5 text-right tabular-nums">{money(r.expected)}</div>
                                                <div className="col-span-2 px-2 py-1 text-right text-neutral-300 dark:text-neutral-600">—</div>
                                                <div className="col-span-2 px-3 py-1.5 text-right text-neutral-300 dark:text-neutral-600">—</div>
                                            </div>
                                        );
                                    }
                                    return (
                                        <div key={r.key} className="grid grid-cols-12 items-center">
                                            <div className={`col-span-5 px-3 py-1.5 ${r.cash ? 'font-semibold text-primary' : ''}`}>{r.label}</div>
                                            <div className="col-span-3 px-3 py-1.5 text-right tabular-nums">{money(r.expected)}</div>
                                            <div className="col-span-2 px-2 py-1 text-right">
                                                {r.cash && denomMode ? (
                                                    <button
                                                        type="button"
                                                        onClick={() => setDenomOpen(true)}
                                                        title="Calculado por denominación — clic para contar"
                                                        className="inline-block w-28 text-right px-2 py-1.5 text-base rounded border border-dashed border-primary/50 bg-primary/5 dark:bg-primary/10 tabular-nums font-semibold hover:bg-primary/10"
                                                    >
                                                        {formatNumber(denomTotal)}
                                                    </button>
                                                ) : (
                                                    <input
                                                        type="number" min="0" step="0.01" inputMode="decimal"
                                                        value={counted[r.key] ?? ''}
                                                        onChange={e => setCounted(prev => ({ ...prev, [r.key]: e.target.value }))}
                                                        placeholder="0.00"
                                                        className="w-28 text-right px-2 py-1.5 text-base rounded border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-700 tabular-nums"
                                                        autoFocus={r.cash}
                                                    />
                                                )}
                                            </div>
                                            <div className={`col-span-2 px-3 py-1.5 text-right tabular-nums ${entered ? diffColor(d) : 'text-neutral-300 dark:text-neutral-600'}`}>
                                                {entered ? `${d >= 0 ? '+' : '-'}${money(Math.abs(d))}` : '—'}
                                            </div>
                                        </div>
                                    );
                                })}
                                {/* Totales de reconciliación de gaveta (solo métodos contables). */}
                                <div className="grid grid-cols-12 items-center bg-neutral-50 dark:bg-neutral-800/60 font-semibold">
                                    <div className="col-span-5 px-3 py-2">{modern ? 'Total contable' : 'Total de Valores'}</div>
                                    <div className="col-span-3 px-3 py-2 text-right tabular-nums">{money(totalExpected)}</div>
                                    <div className="col-span-2 px-2 py-2 text-right tabular-nums">{money(totalCounted)}</div>
                                    <div className={`col-span-2 px-3 py-2 text-right tabular-nums ${diffColor(Math.round((totalCounted - totalExpected) * 100) / 100)}`}>
                                        {money(Math.abs(totalCounted - totalExpected))}
                                    </div>
                                </div>
                                {/* Total de VENTAS del turno: incluye TODOS los métodos (efectivo, tarjeta,
                                    ATH, cheque Y crédito). El crédito no suma a la gaveta pero sí a las ventas. */}
                                <div className="grid grid-cols-12 items-center bg-primary/5 dark:bg-primary/10 text-primary dark:text-accent font-semibold border-t border-primary/20">
                                    <div className="col-span-7 px-3 py-2">Total de ventas del turno <span className="text-[10px] font-normal">(todos los métodos, incl. crédito)</span></div>
                                    <div className="col-span-5 px-3 py-2 text-right tabular-nums text-lg font-bold">{money(totals.totalSales)}</div>
                                </div>
                            </div>

                            {/* Desglose del efectivo esperado (Datos de la Caja POS) */}
                            <div className="px-3 py-2 border-t border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/40 text-xs text-neutral-600 dark:text-neutral-300 grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1">
                                <Line label="Fondo inicial" value={money(totals.openingFloat)} />
                                <Line label="+ Ventas efectivo" value={money(totals.cashSales)} />
                                <Line label="+ Entradas" value={money(totals.cashIn)} />
                                <Line label={modern ? '− Desembolsos' : '− Payouts'} value={money(totals.payouts)} />
                                <Line label="− Devoluciones" value={money(totals.cashRefunds)} />
                                <Line label="= Efectivo esperado" value={money(totals.expectedCash)} strong />
                                {(() => {
                                    const wd = cashWithdrawal(totals.openingFloat, totals.expectedCash, cashEntered ? cashCounted : null);
                                    return <>
                                        <Line label="A retirar (sin fondo)" value={money(wd.toWithdraw)} strong />
                                        {wd.floatShort > 0 && (
                                            <span className="col-span-full flex justify-between rounded bg-red-50 dark:bg-red-900/30 px-2 py-1 font-semibold text-red-700 dark:text-red-300">
                                                <span>Descuadre: en la gaveta hay menos que el fondo inicial</span><span className="tabular-nums">-{money(wd.floatShort)}</span>
                                            </span>
                                        )}
                                    </>;
                                })()}
                            </div>
                        </div>

                        {/* Panel de info (1/3) */}
                        <div className="border border-neutral-200 dark:border-neutral-700 rounded-md p-3 space-y-2 text-sm">
                            {modern
                                ? <div className={totals.returnsCount > 0 ? 'text-red-600 dark:text-red-400 font-medium' : 'text-neutral-600 dark:text-neutral-300'}>{totals.salesCount} venta{totals.salesCount === 1 ? '' : 's'} · {totals.returnsCount} devolución{totals.returnsCount === 1 ? '' : 'es'}</div>
                                : <div className="text-red-600 dark:text-red-400 font-medium">{totals.returnsCount} Devolución(es) en el turno</div>}
                            <div className="text-neutral-700 dark:text-neutral-200">Transacciones: <b>{totals.salesCount}</b></div>
                            <div className="text-neutral-700 dark:text-neutral-200">Ventas totales: <b>{money(totals.totalSales)}</b></div>
                            <div className="border-t border-neutral-200 dark:border-neutral-700 pt-2">
                                <p className="text-xs font-semibold text-neutral-500 mb-1">Comentarios</p>
                                <p className="text-xs text-neutral-500">{modern ? `Abierto ${openedAt?.toLocaleString('es')}` : `open ${openedAt?.toLocaleString()}`}</p>
                                {session.openingNotes && <p className="text-xs text-neutral-500 mt-1">{session.openingNotes}</p>}
                            </div>
                        </div>
                    </div>

                    {/* Conteo asistido de la gaveta por denominación: se abre en su propio modal. */}
                    <div className="mt-3 flex flex-wrap items-center gap-3 border border-neutral-200 dark:border-neutral-700 rounded-md px-3 py-2 bg-neutral-50 dark:bg-neutral-800/60">
                        <button
                            type="button"
                            onClick={() => setDenomOpen(true)}
                            className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-base font-semibold text-white hover:opacity-90"
                        >
                            {modern ? 'Contar efectivo por billete' : '🧮 Contar efectivo por denominación'}
                        </button>
                        <span className="text-sm text-neutral-600 dark:text-neutral-300">
                            {denomMode
                                ? (anyDenomEntered ? <>Total contado por denominación: <b className="tabular-nums">{money(denomTotal)}</b></> : 'Billetes y monedas — suma automática.')
                                : 'Usando el monto escrito a mano en "Efectivo (gaveta)".'}
                        </span>
                    </div>

                    <Modal isOpen={denomOpen} onClose={() => setDenomOpen(false)} title="Contar efectivo por denominación" size="3xl"
                        footer={
                            <div className="space-y-3">
                            {/* Contado vs. esperado (en vivo) */}
                            <div className="grid grid-cols-3 gap-3">
                                <div className="rounded-lg bg-neutral-100 dark:bg-neutral-900 px-4 py-2">
                                    <p className="text-sm text-neutral-500 dark:text-neutral-400">Esperado</p>
                                    <p className="text-2xl font-bold tabular-nums text-neutral-800 dark:text-neutral-100">{money(cashExpected)}</p>
                                </div>
                                <div className="rounded-lg bg-primary/10 px-4 py-2">
                                    <p className="text-sm text-primary">Total contado</p>
                                    <p className="text-2xl font-bold tabular-nums text-primary dark:text-accent">{money(denomTotal)}</p>
                                </div>
                                {(() => {
                                    const diff = Math.round((denomTotal - cashExpected) * 100) / 100;
                                    const high = Math.abs(diff) >= differenceThreshold;
                                    const cls = !anyDenomEntered ? 'bg-neutral-100 dark:bg-neutral-900 text-neutral-500'
                                        : diff === 0 ? 'bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-300'
                                        : high ? 'bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300'
                                        : 'bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300';
                                    return (
                                        <div className={`rounded-lg px-4 py-2 ${cls}`}>
                                            <p className="text-sm">Diferencia en gaveta</p>
                                            <p className="text-2xl font-bold tabular-nums">{anyDenomEntered ? `${diff >= 0 ? '+' : '-'}${money(Math.abs(diff))}` : '—'}</p>
                                        </div>
                                    );
                                })()}
                            </div>
                            {anyDenomEntered && Math.abs(Math.round((denomTotal - cashExpected) * 100) / 100) >= differenceThreshold && (
                                <label className="flex items-start gap-3 p-3 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-base cursor-pointer">
                                    <input type="checkbox" checked={confirmHighDiff} onChange={e => setConfirmHighDiff(e.target.checked)} className="mt-1 h-5 w-5" />
                                    <span className="text-red-700 dark:text-red-300">Confirmo que verifiqué el conteo y autorizo el cierre con una diferencia de <strong>{money(Math.abs(Math.round((denomTotal - cashExpected) * 100) / 100))}</strong>.</span>
                                </label>
                            )}
                            <div className="flex flex-wrap items-center justify-end gap-3">
                                <div className="flex flex-wrap gap-2">
                                    <button type="button" onClick={() => setDenomCounts({})} className="rounded-md border border-neutral-300 dark:border-neutral-600 px-4 py-2 text-base font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-700">Limpiar</button>
                                    <button type="button" onClick={() => { setDenomMode(false); setDenomOpen(false); }} className="rounded-md border border-neutral-300 dark:border-neutral-600 px-4 py-2 text-base font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-700">Escribir el total a mano</button>
                                    <button type="button" onClick={() => { setDenomMode(true); setDenomOpen(false); }} className="rounded-md bg-green-600 px-6 py-2 text-base font-semibold text-white hover:bg-green-700">Usar este total</button>
                                </div>
                            </div>
                            </div>
                        }
                    >
                        <p className="mb-4 text-base text-neutral-500 dark:text-neutral-400">Escribe cuántos billetes y monedas hay de cada tipo; el total se suma solo.</p>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-3">
                            {[{ title: 'Billetes', list: DENOMINATIONS.filter(d => d.v >= 1) }, { title: 'Monedas', list: DENOMINATIONS.filter(d => d.v < 1) }].map(group => (
                                <div key={group.title}>
                                    <p className="mb-2 text-sm font-semibold uppercase tracking-wide text-neutral-400">{group.title}</p>
                                    <div className="space-y-2">
                                        {group.list.map((d, i) => {
                                            const qty = denomInt(denomCounts[String(d.v)]);
                                            const sub = Math.round(d.v * qty * 100) / 100;
                                            return (
                                                <div key={d.v} className="flex items-center gap-3 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-4 py-2.5">
                                                    <span className="w-20 text-2xl font-bold text-neutral-800 dark:text-neutral-100 tabular-nums">{d.label}</span>
                                                    <span className="text-xl text-neutral-400">×</span>
                                                    <input
                                                        type="number" min="0" step="1" inputMode="numeric"
                                                        value={denomCounts[String(d.v)] ?? ''}
                                                        onChange={e => setDenomCounts(prev => ({ ...prev, [String(d.v)]: e.target.value }))}
                                                        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); setDenomMode(true); setDenomOpen(false); } }}
                                                        placeholder="0"
                                                        autoFocus={group.title === 'Billetes' && i === 0}
                                                        className="w-28 text-right px-3 py-2 text-xl rounded-md border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-800 tabular-nums"
                                                    />
                                                    <span className={`ml-auto text-xl tabular-nums ${qty ? 'font-semibold text-neutral-800 dark:text-neutral-100' : 'text-neutral-400'}`}>{money(sub)}</span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </Modal>

                    {/* Diferencia de gaveta + notas */}
                    <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className={`rounded-md px-4 py-3 flex items-center justify-between ${
                            !cashEntered ? 'bg-neutral-100 dark:bg-neutral-800 text-neutral-500'
                            : cashDiff === 0 ? 'bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-300'
                            : isHighDiff ? 'bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300'
                            : 'bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300'
                        }`}>
                            <span className="font-semibold">Diferencia de valores en gaveta</span>
                            <span className="text-lg font-bold tabular-nums">{cashEntered ? `${cashDiff >= 0 ? '+' : '-'}${money(Math.abs(cashDiff))}` : '—'}</span>
                        </div>
                        <textarea
                            value={notes}
                            onChange={e => setNotes(e.target.value)}
                            rows={2}
                            placeholder="Notas / comentarios de cierre (opcional)"
                            className="w-full px-3 py-2 rounded-md border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-700 text-sm"
                        />
                    </div>

                    {isHighDiff && cashEntered && denomMode && (
                        <div className="flex flex-wrap items-center gap-2 mt-2 p-2 rounded-md bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-300">
                            {confirmHighDiff
                                ? <span>✓ Diferencia de <strong>{money(Math.abs(cashDiff))}</strong> confirmada en el conteo.</span>
                                : <span>Hay una diferencia de <strong>{money(Math.abs(cashDiff))}</strong> que debes confirmar en el conteo.</span>}
                            <button type="button" onClick={() => setDenomOpen(true)} className="ml-auto rounded-md bg-red-600 px-3 py-1 text-xs font-semibold text-white hover:bg-red-700">Abrir conteo</button>
                        </div>
                    )}
                    {isHighDiff && cashEntered && !denomMode && (
                        <label className="flex items-start gap-2 mt-2 p-2 rounded-md bg-red-50 dark:bg-red-900/20 border border-red-200 text-sm">
                            <input type="checkbox" checked={confirmHighDiff} onChange={e => setConfirmHighDiff(e.target.checked)} className="mt-0.5" />
                            <span className="text-red-700 dark:text-red-300">Confirmo que verifiqué el conteo y autorizo el cierre con una diferencia de <strong>{money(Math.abs(cashDiff))}</strong>.</span>
                        </label>
                    )}

                    <label className="flex items-center gap-2 mt-2 text-sm text-neutral-600 dark:text-neutral-300">
                        <input type="checkbox" checked={punchOnClose} onChange={e => setPunchOnClose(e.target.checked)} className="h-4 w-4" />
                        Registrar mi salida (ponche) al cerrar el turno
                    </label>

                    {error && <div className="mt-2 p-2 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>}

                    {modern ? (
                    <div className="flex flex-wrap items-center gap-2 mt-4 pt-3 border-t border-neutral-200 dark:border-neutral-700">
                        <button type="button" onClick={handlePrint} className="h-11 px-4 rounded-lg font-semibold bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700">Imprimir</button>
                        <div className="flex-1" />
                        <button type="button" onClick={onClose} className="h-11 px-5 rounded-lg font-semibold bg-neutral-200 hover:bg-neutral-300 dark:bg-neutral-700 dark:hover:bg-neutral-600">Cancelar</button>
                        <button type="button" onClick={requestClose} disabled={submitting} className="h-11 px-6 rounded-lg font-bold bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50">{submitting ? 'Cerrando…' : 'Cerrar turno'}</button>
                    </div>
                    ) : (
                    <>
                    {/* Footer */}
                    <div className="flex flex-wrap items-center justify-end gap-2 mt-4 pt-3 border-t border-neutral-200 dark:border-neutral-700">
                        {onOpenHistory && <button onClick={onOpenHistory} className="mr-auto px-4 py-2 rounded-md bg-neutral-200 hover:bg-neutral-300 dark:bg-neutral-700 dark:hover:bg-neutral-600 text-neutral-800 dark:text-neutral-100 font-semibold text-sm">📋 Turnos anteriores</button>}
                        <button onClick={handlePrint} className="px-4 py-2 rounded-md bg-yellow-400 hover:bg-yellow-500 text-neutral-800 font-semibold text-sm">🖨️ Imprimir</button>
                        <button onClick={onClose} className="px-4 py-2 rounded-md bg-red-600 hover:bg-red-700 text-white font-semibold text-sm">Cancelar</button>
                        <button onClick={handleClose} disabled={submitting} className="px-4 py-2 rounded-md bg-green-600 hover:bg-green-700 text-white font-semibold text-sm disabled:opacity-50">
                            {submitting ? 'Cerrando…' : 'Aceptar - Cerrar Turno'}
                        </button>
                    </div>
                    </>
                    )}

                    {/* Confirmación de cierre (caja moderna) */}
                    <Modal isOpen={confirmClose} onClose={() => setConfirmClose(false)} title="Cerrar turno" size="md"
                        footer={
                            <div className="flex justify-end gap-2">
                                <button type="button" onClick={() => setConfirmClose(false)} className="h-11 px-5 rounded-lg font-semibold bg-neutral-200 hover:bg-neutral-300 dark:bg-neutral-700 dark:hover:bg-neutral-600">Cancelar</button>
                                <button type="button" disabled={submitting} onClick={async () => { setConfirmClose(false); await handleClose(); }} className="h-11 px-5 rounded-lg font-bold bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50">Cerrar turno</button>
                            </div>
                        }>
                        <div className="space-y-3 text-sm">
                            <p>¿Seguro que desea cerrar el turno{cajaName ? ` de ${cajaName}` : ''}?</p>
                            <div className={`rounded-lg px-4 py-3 flex items-center justify-between ${cashDiff === 0 ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-900/20 dark:text-emerald-300' : isHighDiff ? 'bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-300' : 'bg-amber-50 text-amber-800 dark:bg-amber-900/20 dark:text-amber-300'}`}>
                                <div>
                                    <div className="font-semibold">Diferencia en efectivo</div>
                                    <div className="text-xs opacity-80">Contado {money(cashCounted)} · Esperado {money(cashExpected)}</div>
                                </div>
                                <span className="text-2xl font-extrabold tabular-nums">{cashDiff === 0 ? '$0.00' : `${cashDiff > 0 ? '+' : '−'}${money(Math.abs(cashDiff))}`}</span>
                            </div>
                            <p className="text-neutral-500 dark:text-neutral-400">Esta acción no se puede deshacer.</p>
                        </div>
                    </Modal>
                </div>
            )}
        </Modal>
    );
};

const Field: React.FC<{ label: string; value: string }> = ({ label, value }) => (
    <div className="flex items-center gap-2 border border-neutral-200 dark:border-neutral-700 rounded-md px-3 py-1.5">
        <span className="text-xs font-semibold text-neutral-500">{label}:</span>
        <span className="text-sm text-neutral-800 dark:text-neutral-100 truncate">{value}</span>
    </div>
);

const Line: React.FC<{ label: string; value: string; strong?: boolean }> = ({ label, value, strong }) => (
    <div className={`flex justify-between ${strong ? 'font-semibold text-neutral-800 dark:text-neutral-100' : ''}`}>
        <span>{label}</span>
        <span className="tabular-nums">{value}</span>
    </div>
);
