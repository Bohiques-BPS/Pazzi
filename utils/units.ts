/**
 * Unidades de medida del negocio (Administración › Configuración → Unidades de medida).
 *   measurementSystem: imperial (lb, oz, ft, gal…) | metric (kg, g, m, L…) | both
 *   measurementUnits:  lista habilitada (incluye unidades propias: "caja", "docena"…); null = las del sistema.
 * El producto guarda su `saleUnit` (null = por pieza, no se muestra nada).
 * Solo cambia cómo se MUESTRA la cantidad ("2 lb × $3.00"); no convierte ni cambia el cobro.
 */
import { formatNumber, getNumberFormat } from './numberFormat';

export type MeasurementSystem = 'imperial' | 'metric' | 'both';

export const MEASUREMENT_SYSTEMS: { key: MeasurementSystem; label: string; example: string }[] = [
    { key: 'imperial', label: 'Imperial', example: 'lb · oz · ft · gal' },
    { key: 'metric', label: 'Métrico', example: 'kg · g · m · L' },
    { key: 'both', label: 'Ambos', example: 'kg · lb · m · ft…' },
];

export const PRESET_UNITS: Record<'imperial' | 'metric' | 'general', { code: string; name: string }[]> = {
    imperial: [
        { code: 'lb', name: 'Libra' }, { code: 'oz', name: 'Onza' },
        { code: 'in', name: 'Pulgada' }, { code: 'ft', name: 'Pie' }, { code: 'yd', name: 'Yarda' },
        { code: 'sq ft', name: 'Pie cuadrado' },
        { code: 'gal', name: 'Galón' }, { code: 'qt', name: 'Cuarto' }, { code: 'fl oz', name: 'Onza líquida' },
    ],
    metric: [
        { code: 'kg', name: 'Kilogramo' }, { code: 'g', name: 'Gramo' },
        { code: 'cm', name: 'Centímetro' }, { code: 'm', name: 'Metro' },
        { code: 'm²', name: 'Metro cuadrado' },
        { code: 'L', name: 'Litro' }, { code: 'mL', name: 'Mililitro' },
    ],
    general: [
        { code: 'caja', name: 'Caja' }, { code: 'paquete', name: 'Paquete' }, { code: 'docena', name: 'Docena' },
        { code: 'par', name: 'Par' }, { code: 'hora', name: 'Hora' },
    ],
};

/** Unidades predeterminadas de un sistema (las que se ofrecen si el negocio no eligió una lista). */
export function defaultUnitsFor(system?: string | null): string[] {
    const sys = system === 'metric' || system === 'both' ? system : 'imperial';
    const base = sys === 'both' ? [...PRESET_UNITS.metric, ...PRESET_UNITS.imperial] : PRESET_UNITS[sys];
    return base.map(u => u.code);
}

/** Todas las sugerencias para el sistema (para los chips del admin). */
export function presetUnitsFor(system?: string | null): { code: string; name: string }[] {
    const sys = system === 'metric' || system === 'both' ? system : 'imperial';
    const base = sys === 'both' ? [...PRESET_UNITS.metric, ...PRESET_UNITS.imperial] : PRESET_UNITS[sys];
    return [...base, ...PRESET_UNITS.general];
}

/** Lista de unidades habilitadas en el negocio (para los selects de producto y factura). */
export function enabledUnits(settings: { measurementSystem?: string | null; measurementUnits?: string[] | null } | null | undefined): string[] {
    const list = settings?.measurementUnits;
    return Array.isArray(list) ? list : defaultUnitsFor(settings?.measurementSystem);
}

/** Cantidad para mostrar: entera tal cual, con decimales hasta 3 (sin ceros de más) y su unidad ("1.5 kg"). */
export function formatQty(qty: number | string | null | undefined, unit?: string | null): string {
    const n = Number(qty);
    const safe = isFinite(n) ? n : 0;
    let s: string;
    if (Number.isInteger(safe)) s = formatNumber(safe, 0);
    else {
        s = formatNumber(safe, 3);
        const dec = getNumberFormat() === 'dot_decimal' || getNumberFormat() === 'space_comma' ? ',' : '.';
        s = s.replace(/0+$/, '');
        if (s.endsWith(dec)) s = s.slice(0, -dec.length);
    }
    const u = String(unit ?? '').trim();
    return u ? `${s} ${u}` : s;
}
