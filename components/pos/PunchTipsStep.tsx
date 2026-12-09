import React, { useState } from 'react';
import { MoneyInput } from '../ui/MoneyInput';
import type { PunchTips } from '../../services/timeclock';
import { formatMoney } from '../../utils/numberFormat';
import { inputFormStyle } from '../../constants';

/**
 * Paso de propinas al ponchar la SALIDA (si el negocio lo pide en Administración ›
 * Preferencias generales → "Pedir propinas al ponchar la salida"). Efectivo y tarjeta;
 * se puede dejar en blanco (= sin propinas). Se usa en los tres modales de ponche.
 */
export const PunchTipsStep: React.FC<{
    name?: string;
    busy?: boolean;
    onSubmit: (tips: PunchTips) => void;
    onBack: () => void;
    /** Tamaño grande (caja moderna, pantalla táctil). */
    large?: boolean;
}> = ({ name, busy, onSubmit, onBack, large }) => {
    const [cash, setCash] = useState('');
    const [card, setCard] = useState('');
    const total = (Number(cash) || 0) + (Number(card) || 0);
    const field = `${inputFormStyle} ${large ? 'h-14 text-2xl' : 'h-11 text-lg'} text-right tabular-nums dark:bg-neutral-900`;
    const submit = () => onSubmit({ tipsCash: Number(cash) || 0, tipsCard: Number(card) || 0 });

    return (
        <form onSubmit={e => { e.preventDefault(); if (!busy) submit(); }} className="space-y-4">
            <div>
                <div className={`${large ? 'text-2xl' : 'text-lg'} font-bold text-neutral-800 dark:text-neutral-100`}>Propinas del turno{name ? ` · ${name}` : ''}</div>
                <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">Escriba las propinas que recibió hoy antes de registrar la salida. Si no recibió, déjelas en blanco.</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
                <label className="block">
                    <span className="block text-sm font-medium text-neutral-700 dark:text-neutral-200 mb-1">En efectivo</span>
                    <MoneyInput value={cash} onChange={setCash} autoFocus placeholder="0.00" className={field} />
                </label>
                <label className="block">
                    <span className="block text-sm font-medium text-neutral-700 dark:text-neutral-200 mb-1">En tarjeta</span>
                    <MoneyInput value={card} onChange={setCard} placeholder="0.00" className={field} />
                </label>
            </div>
            <div className="flex items-center justify-between text-sm">
                <span className="text-neutral-500 dark:text-neutral-400">Total de propinas</span>
                <span className="font-semibold tabular-nums text-neutral-800 dark:text-neutral-100">{formatMoney(total)}</span>
            </div>
            <div className="flex justify-between gap-2">
                <button type="button" onClick={onBack} disabled={busy}
                    className={`${large ? 'h-14 px-5 text-lg' : 'h-10 px-4 text-sm'} rounded-xl font-medium bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 disabled:opacity-50`}>
                    ← Volver
                </button>
                <button type="submit" disabled={busy}
                    className={`${large ? 'h-14 px-6 text-lg' : 'h-10 px-5 text-sm'} rounded-xl font-bold bg-primary hover:bg-secondary text-white disabled:opacity-50`}>
                    {busy ? 'Registrando…' : 'Registrar salida'}
                </button>
            </div>
        </form>
    );
};
