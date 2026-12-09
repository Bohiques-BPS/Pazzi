import React, { useState } from 'react';
import { useGlobalSettings } from '../../contexts/GlobalSettingsContext';
import { inputFormStyle } from '../../constants';
import { MEASUREMENT_SYSTEMS, enabledUnits, defaultUnitsFor, presetUnitsFor, formatQty, type MeasurementSystem } from '../../utils/units';
import { formatMoney } from '../../utils/numberFormat';

/**
 * Administración › Configuración → Unidades de medida.
 * El negocio escoge su sistema (imperial / métrico / ambos) y qué unidades salen en el
 * producto y en las facturas (puede añadir unidades propias: caja, docena…).
 */
export const MeasurementUnitsSettings: React.FC = () => {
    const { settings, updateSettings } = useGlobalSettings();
    const system = (settings.measurementSystem || 'imperial') as MeasurementSystem;
    const units = enabledUnits(settings);
    const [custom, setCustom] = useState('');

    const btn = (active: boolean) => `py-2 px-3 rounded-md border text-sm transition-all ${active
        ? 'bg-primary text-white border-primary ring-2 ring-offset-1 ring-primary dark:ring-offset-neutral-800'
        : 'bg-white dark:bg-neutral-700 text-neutral-700 dark:text-neutral-200 border-neutral-300 dark:border-neutral-600 hover:bg-neutral-50 dark:hover:bg-neutral-600'}`;

    // Al cambiar de sistema se reponen las unidades de ese sistema, conservando las propias.
    const setSystem = (key: MeasurementSystem) => {
        if (key === system) return;
        const presetCodes = new Set(presetUnitsFor('both').map(u => u.code));
        const own = units.filter(u => !presetCodes.has(u));
        updateSettings({ measurementSystem: key, measurementUnits: [...defaultUnitsFor(key), ...own] } as any);
    };
    const toggle = (code: string) => {
        const next = units.includes(code) ? units.filter(u => u !== code) : [...units, code];
        updateSettings({ measurementUnits: next } as any);
    };
    const addCustom = () => {
        const code = custom.trim().slice(0, 20);
        if (!code) return;
        if (!units.some(u => u.toLowerCase() === code.toLowerCase())) updateSettings({ measurementUnits: [...units, code] } as any);
        setCustom('');
    };

    const presets = presetUnitsFor(system);
    const presetCodes = new Set(presets.map(p => p.code));
    const own = units.filter(u => !presetCodes.has(u));
    const sample = units[0] || (system === 'metric' ? 'kg' : 'lb');

    return (
        <div>
            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">Unidades de medida</label>
            <div className="grid grid-cols-3 gap-2">
                {MEASUREMENT_SYSTEMS.map(s => (
                    <button key={s.key} type="button" onClick={() => setSystem(s.key)} className={btn(system === s.key)}>
                        <span className="block font-semibold">{s.label}</span>
                        <span className="block text-[11px] opacity-75">{s.example}</span>
                    </button>
                ))}
            </div>

            <p className="mt-3 mb-1 text-xs font-medium text-neutral-600 dark:text-neutral-300">Unidades disponibles en productos y facturas</p>
            <div className="flex flex-wrap gap-1.5">
                {presets.map(u => {
                    const on = units.includes(u.code);
                    return (
                        <button key={u.code} type="button" title={u.name} onClick={() => toggle(u.code)}
                            className={`px-2.5 py-1 rounded-full border text-xs transition-colors ${on
                                ? 'bg-primary/10 text-primary border-primary dark:bg-primary/20'
                                : 'bg-white dark:bg-neutral-900 text-neutral-500 dark:text-neutral-400 border-neutral-300 dark:border-neutral-600 hover:border-primary'}`}>
                            {u.code} <span className="opacity-70">· {u.name}</span>
                        </button>
                    );
                })}
                {own.map(code => (
                    <button key={code} type="button" title="Quitar" onClick={() => toggle(code)}
                        className="px-2.5 py-1 rounded-full border text-xs bg-primary/10 text-primary border-primary dark:bg-primary/20">
                        {code} <span className="opacity-70">✕</span>
                    </button>
                ))}
            </div>
            <div className="mt-2 flex gap-2 max-w-sm">
                <input value={custom} maxLength={20} onChange={e => setCustom(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCustom(); } }}
                    placeholder="Unidad propia (ej. rollo, saco)" className={`${inputFormStyle} dark:bg-neutral-900 text-sm`} />
                <button type="button" onClick={addCustom} disabled={!custom.trim()}
                    className="px-3 rounded-md bg-primary text-white text-sm font-medium disabled:opacity-50">Añadir</button>
            </div>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                Cada producto escoge su unidad de venta (vacío = por pieza). Se muestra en la caja, el recibo y la factura. Ejemplo: {formatQty(2.5, sample)} × {formatMoney(3)}
            </p>
        </div>
    );
};
