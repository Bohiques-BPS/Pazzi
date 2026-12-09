/**
 * Tasas de impuesto POR UBICACIÓN (como "Tasas estándar" de WooCommerce).
 *
 * Cada clase de impuesto (Estándar / Reducida / Cero / propias) puede tener filas con:
 *   país · estado/provincia · código postal · ciudad · tasa · nombre · prioridad · compuesto · envío
 * Se guardan en GlobalSettings.taxRates (JSON). Espejo de pazi-be/utils/taxRates.ts.
 *
 * Reglas (iguales a WooCommerce, con un respaldo para no romper lo que ya existe):
 *  - Vacío o "*" en país/estado/código/ciudad = cualquiera.
 *  - Código postal y ciudad aceptan varios valores separados por ";". El código acepta comodín
 *    al final ("009*") y rangos numéricos ("90001...96162").
 *  - Se recorren las filas EN ORDEN; por cada PRIORIDAD se toma solo la PRIMERA que coincide.
 *    Así se combinan impuestos (p. ej. estatal prioridad 1 + condado prioridad 2).
 *  - "Compuesto": se calcula sobre el precio + los impuestos de prioridades anteriores.
 *  - Si NINGUNA fila coincide (o no hay dirección), se usa la tasa de la clase como siempre.
 *    Para cobrar 0 fuera de ciertos lugares, agregue al final una fila "*" con tasa 0.
 */

export interface TaxRateRow {
  id: string;
  classId: string;
  country: string;
  state: string;
  zip: string;
  city: string;
  rate: number;      // fracción (0.0725)
  name: string;
  priority: number;
  compound: boolean;
  shipping: boolean;
}

export interface TaxLocation { country?: string | null; state?: string | null; zip?: string | null; city?: string | null }

const norm = (v: any) => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toUpperCase();
const isAny = (v: string) => !v || v === '*';
const list = (v: string) => v.split(/[;,]/).map(x => norm(x)).filter(Boolean);
const r6 = (n: number) => Math.round(n * 1e6) / 1e6;

function zipMatches(rule: string, zip: string): boolean {
  const z = norm(zip).replace(/\s+/g, '');
  if (!z) return false;
  return list(rule).some(part => {
    const p = part.replace(/\s+/g, '');
    if (p.includes('...')) {
      const [a, b] = p.split('...');
      const n = Number(z.replace(/\D/g, '')), lo = Number(a.replace(/\D/g, '')), hi = Number(b.replace(/\D/g, ''));
      return Number.isFinite(n) && Number.isFinite(lo) && Number.isFinite(hi) && n >= Math.min(lo, hi) && n <= Math.max(lo, hi);
    }
    if (p.endsWith('*')) return z.startsWith(p.slice(0, -1));
    return z === p;
  });
}

export function rowMatches(row: TaxRateRow, loc: TaxLocation): boolean {
  const country = norm(row.country), state = norm(row.state), zip = norm(row.zip), city = norm(row.city);
  if (!isAny(country) && !list(country).includes(norm(loc.country))) return false;
  if (!isAny(state) && !list(state).includes(norm(loc.state))) return false;
  if (!isAny(zip) && !zipMatches(zip, String(loc.zip ?? ''))) return false;
  if (!isAny(city) && !list(city).includes(norm(loc.city))) return false;
  return true;
}

export interface LocationTax {
  /** Tasa efectiva total (fracción) sobre el precio. */
  rate: number;
  /** Tasa efectiva que aplica al envío (solo filas con "Envío"). */
  shippingRate: number;
  /** Filas que aplicaron (para mostrar "CA State Tax 7.25%"…). */
  applied: TaxRateRow[];
}

/** Hay datos suficientes de dirección para buscar tasas por ubicación. */
export const hasLocation = (loc?: TaxLocation | null): boolean => !!(loc && (norm(loc.country) || norm(loc.state) || norm(loc.zip) || norm(loc.city)));

/**
 * Impuesto de una clase en una ubicación. null = no aplica (sin dirección o ninguna fila coincide):
 * quien llama usa la tasa de la clase de siempre.
 */
export function locationTax(rows: TaxRateRow[] | null | undefined, classId: string, loc?: TaxLocation | null): LocationTax | null {
  if (!Array.isArray(rows) || !rows.length || !hasLocation(loc)) return null;
  const mine = rows.filter(r => r.classId === classId);
  if (!mine.length) return null;
  const byPriority = new Map<number, TaxRateRow>();
  for (const r of mine) {
    const pr = Number(r.priority) || 1;
    if (byPriority.has(pr)) continue;
    if (rowMatches(r, loc!)) byPriority.set(pr, r);
  }
  if (!byPriority.size) return null;
  const applied = [...byPriority.entries()].sort((a, b) => a[0] - b[0]).map(([, r]) => r);
  const calc = (rs: TaxRateRow[]) => {
    // Sobre un precio de 1: los no compuestos suman sobre la base; los compuestos, sobre base + impuestos previos.
    let tax = 0;
    for (const r of rs) {
      const rate = Math.max(0, Number(r.rate) || 0);
      tax += r.compound ? (1 + tax) * rate : rate;
    }
    return r6(tax);
  };
  return { rate: calc(applied), shippingRate: calc(applied.filter(r => r.shipping)), applied };
}

/** Clase de impuesto que usan las tasas por ubicación para un producto (también los de modo viejo). */
export function locationClassFor(p: any, effectiveId: string | null): string {
  if (effectiveId) return effectiveId;
  const rate = Number(p?.ivaRate ?? p?.ivuRate);
  if (rate === 0) return 'cero';
  if (p?.reducedTax || p?.category?.reducedTax || p?.department?.reducedTax) return 'reducido';
  return 'estandar';
}
