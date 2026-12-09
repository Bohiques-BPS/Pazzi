/**
 * Formato de números y montos de TODA la web (lo elige el gerente en Administración ›
 * Configuración → `numberFormat`). Separador de miles y de decimales según el país:
 *   comma_decimal   1,234.56   (EE. UU., Puerto Rico, México, R. Dominicana)
 *   dot_decimal     1.234,56   (España, Colombia, Argentina, Alemania)
 *   space_comma     1 234,56   (Francia, Canadá francés, norma ISO)
 *   apostrophe_dot  1'234.56   (Suiza)
 *
 * Antes los montos salían con toFixed(2) → "$1338.00" (sin separador de miles).
 * Solo para MOSTRAR: nunca usar en valores de inputs, cálculos, CSV ni datos que se envían al servidor.
 */

export const NUMBER_FORMATS = [
    { key: 'comma_decimal', example: '1,234.56', label: 'EE. UU. / PR' },
    { key: 'dot_decimal', example: '1.234,56', label: 'España / Latam' },
    { key: 'space_comma', example: '1 234,56', label: 'Francia / ISO' },
    { key: 'apostrophe_dot', example: "1'234.56", label: 'Suiza' },
] as const;
export type NumberFormatKey = typeof NUMBER_FORMATS[number]['key'];

const SEPS: Record<NumberFormatKey, { group: string; decimal: string }> = {
    comma_decimal: { group: ',', decimal: '.' },
    dot_decimal: { group: '.', decimal: ',' },
    space_comma: { group: ' ', decimal: ',' }, // espacio fino que no se parte en dos líneas
    apostrophe_dot: { group: "'", decimal: '.' },
};

const LS_KEY = 'pazzi_number_format';
const isKey = (v: unknown): v is NumberFormatKey => typeof v === 'string' && v in SEPS;

// Arranca con lo último guardado en este navegador (páginas públicas y la primera pintura
// antes de cargar la configuración); luego setNumberFormat lo pone al del negocio.
let current: NumberFormatKey = (() => {
    try { const v = localStorage.getItem(LS_KEY); return isKey(v) ? v : 'comma_decimal'; } catch { return 'comma_decimal'; }
})();

export function setNumberFormat(fmt?: string | null) {
    if (!isKey(fmt) || fmt === current) return;
    current = fmt;
    try { localStorage.setItem(LS_KEY, fmt); } catch { /* noop */ }
}
export const getNumberFormat = (): NumberFormatKey => current;

/** Número con separador de miles y `decimals` decimales: 1338 → "1,338.00". */
export function formatNumber(value: number | string | null | undefined, decimals = 2, fmt: NumberFormatKey = current): string {
    const n = Number(value);
    if (!isFinite(n)) return (0).toFixed(decimals).replace('.', SEPS[fmt].decimal);
    const { group, decimal } = SEPS[fmt];
    const fixed = Math.abs(n).toFixed(decimals);
    const [int, dec] = fixed.split('.');
    const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, group);
    // -0.00 → 0.00 (no mostrar "-$0.00" por redondeo)
    const neg = n < 0 && Number(fixed) !== 0;
    return `${neg ? '-' : ''}${grouped}${dec !== undefined ? decimal + dec : ''}`;
}

/** Monto con símbolo: -1338 → "-$1,338.00". */
export function formatMoney(value: number | string | null | undefined, symbol = '$', decimals = 2): string {
    const s = formatNumber(value, decimals);
    return s.startsWith('-') ? `-${symbol}${s.slice(1)}` : `${symbol}${s}`;
}
