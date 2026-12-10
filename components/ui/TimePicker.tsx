import React, { useEffect, useState } from 'react';
import { useGlobalSettings } from '../../contexts/GlobalSettingsContext';

/**
 * Selector de hora propio (reemplaza <input type="time"> y "datetime-local").
 *
 * El selector nativo de Chrome da la vuelta (después de 59 vuelve a 00, después de 12 a 01), lo que
 * hace incómodo elegir con la rueda del ratón. Aquí cada parte es una lista que EMPIEZA y TERMINA:
 * horas 1–12 + AM/PM (o 0–23 si el negocio usa formato de 24 horas) y minutos 00–59.
 *
 * Los valores son los mismos que los campos nativos: "HH:mm" (24 h) y "YYYY-MM-DDTHH:mm".
 */

const pad = (n: number) => String(n).padStart(2, '0');
const HOURS12 = Array.from({ length: 12 }, (_, i) => i + 1);
const HOURS24 = Array.from({ length: 24 }, (_, i) => i);
const MINUTES = Array.from({ length: 60 }, (_, i) => i);

type Size = 'md' | 'sm';
const selCls = (size: Size) =>
    `${size === 'sm' ? 'h-9 text-sm px-1.5' : 'h-12 text-lg px-2'} min-w-0 rounded-md border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-neutral-700 dark:text-neutral-100 shadow-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary tabular-nums`;

function parseTime(v?: string | null): { h: number; m: number } | null {
    const mt = /^(\d{1,2}):(\d{2})/.exec(String(v || ''));
    if (!mt) return null;
    const h = Number(mt[1]), m = Number(mt[2]);
    return h >= 0 && h < 24 && m >= 0 && m < 60 ? { h, m } : null;
}

export const TimeSelect: React.FC<{
    value: string;
    onChange: (value: string) => void;
    size?: Size;
    className?: string;
    required?: boolean;
    disabled?: boolean;
    id?: string;
    /** Hora que se propone al escoger solo los minutos o AM/PM con el campo vacío. */
    defaultHour?: number;
}> = ({ value, onChange, size = 'md', className = '', required, disabled, id, defaultHour = 9 }) => {
    const { settings } = useGlobalSettings();
    const is24 = (settings as any)?.timeFormat === '24h';
    const t = parseTime(value);
    // AM/PM elegido mientras el campo está vacío (para que no se pierda al escoger la hora después).
    const [pendingPm, setPendingPm] = useState(false);
    useEffect(() => { if (t) setPendingPm(t.h >= 12); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps

    const pm = t ? t.h >= 12 : pendingPm;
    const h12 = t ? ((t.h % 12) || 12) : '';
    const emit = (h: number, m: number) => onChange(`${pad(h)}:${pad(m)}`);
    const to24 = (hour12: number, isPm: boolean) => (hour12 % 12) + (isPm ? 12 : 0);

    const onHour = (raw: string) => {
        if (raw === '') { onChange(''); return; }
        const n = Number(raw);
        emit(is24 ? n : to24(n, pm), t ? t.m : 0);
    };
    const onMinute = (raw: string) => {
        if (raw === '') { if (!required) onChange(''); return; }
        const base = t ? t.h : (is24 ? defaultHour : to24(((defaultHour % 12) || 12), pm));
        emit(base, Number(raw));
    };
    const onAmPm = (raw: string) => {
        const isPm = raw === 'PM';
        if (!t) { setPendingPm(isPm); return; }
        emit(to24((t.h % 12) || 12, isPm), t.m);
    };

    return (
        <div className={`flex items-center gap-1 ${className}`} id={id} translate="no">
            <select aria-label="Hora" value={is24 ? (t ? String(t.h) : '') : String(h12)} onChange={e => onHour(e.target.value)} disabled={disabled} required={required} className={`${selCls(size)} flex-1`}>
                <option value="">--</option>
                {(is24 ? HOURS24 : HOURS12).map(h => <option key={h} value={h}>{is24 ? pad(h) : h}</option>)}
            </select>
            <span className="text-neutral-400 font-semibold">:</span>
            <select aria-label="Minutos" value={t ? String(t.m) : ''} onChange={e => onMinute(e.target.value)} disabled={disabled} required={required} className={`${selCls(size)} flex-1`}>
                <option value="">--</option>
                {MINUTES.map(m => <option key={m} value={m}>{pad(m)}</option>)}
            </select>
            {!is24 && (
                <select aria-label="AM o PM" value={pm ? 'PM' : 'AM'} onChange={e => onAmPm(e.target.value)} disabled={disabled} className={`${selCls(size)} flex-1`}>
                    <option value="AM">AM</option>
                    <option value="PM">PM</option>
                </select>
            )}
        </div>
    );
};

/** Fecha + hora ("YYYY-MM-DDTHH:mm"), con el mismo selector de hora. */
export const DateTimeInput: React.FC<{
    value: string;
    onChange: (value: string) => void;
    size?: Size;
    className?: string;
    disabled?: boolean;
    title?: string;
    /** Hora que se pone al escoger solo la fecha. */
    defaultTime?: string;
    onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
}> = ({ value, onChange, size = 'md', className = '', disabled, title, defaultTime = '09:00', onKeyDown }) => {
    const v = String(value || '');
    const date = v.slice(0, 10);
    const time = v.length > 11 ? v.slice(11, 16) : '';
    const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
    return (
        <div className={`flex flex-col gap-1.5 ${className}`} title={title}>
            <input type="date" value={date} disabled={disabled} onKeyDown={onKeyDown}
                onChange={e => { const d = e.target.value; onChange(d ? `${d}T${time || defaultTime}` : ''); }}
                className={`${selCls(size)} w-full px-3`} />
            <TimeSelect size={size} disabled={disabled} className="w-full"
                value={time} onChange={tm => onChange(tm ? `${date || today()}T${tm}` : (date ? `${date}T${defaultTime}` : ''))} />
        </div>
    );
};
