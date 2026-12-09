/**
 * Cálculo de IVU por línea para los formularios de factura (Facturas, Pagos recurrentes,
 * factura rápida de cliente/proyecto). Antes esta lógica estaba copiada en cada formulario.
 *
 * Reglas (iguales a las del POS / servidor):
 *  - Producto EXENTO (tasa 0) → 0 en cualquier modo.
 *  - Desglose IVU activo → tasa reducida si el producto está marcado; si no, Estatal + Municipal
 *    (con la exención del cliente ya aplicada).
 *  - Clásico → cliente exento total = 0; si no, tasa del producto o el default del negocio.
 */

import { classTaxParts } from './taxClasses';
import { locationTax, locationClassFor, hasLocation, type TaxLocation } from './taxRates';

/** Tasa de IVU de un producto (el BE la llama ivaRate; el público la renombra a ivuRate). */
export const productTaxRate = (p: any): number | undefined => (p?.ivaRate != null ? p.ivaRate : p?.ivuRate);

/** Acepta fracción (0.115) o porcentaje (11.5) y devuelve fracción. undefined → 0. */
export const normalizeTaxRate = (r?: number | null): number => (r == null ? 0 : (r > 1 ? r / 100 : r));

// ── Negocio EXENTO de impuestos (Administración › Configuración) ──
// Se fija desde GlobalSettingsProvider (como el formato de números) para que también lo vea
// código fuera de componentes (PDF de estimados, etc.). Con esto activo, todo IVU es 0.
let storeExempt = false;
export function setStoreTaxExempt(v?: boolean | null) { storeExempt = !!v; }
export const isStoreTaxExempt = (): boolean => storeExempt;
/** La tasa que corresponde, o 0 si el negocio no cobra impuestos. */
export const exemptAware = (rate: number | null | undefined): number => (storeExempt ? 0 : Number(rate) || 0);

export interface TaxLine { name: string; taxRate?: number | null }

export function buildInvoiceTaxContext(settings: any, client: any, products: any[] | undefined) {
    const productByName = new Map<string, any>();
    for (const p of (products || [])) productByName.set(String(p.name || '').trim().toLowerCase(), p);

    const bd = !!settings?.taxBreakdownEnabled;
    // Exención de IVU por CLIENTE (ej. dueños de finca): pone estatal/municipal en 0.
    const exemptState = !!client?.taxExemptState;
    const exemptMunicipal = !!client?.taxExemptMunicipal
        || !!(client?.municipalTaxExemptionUntil && new Date(client.municipalTaxExemptionUntil).getTime() > Date.now());
    const clientFullyExempt = exemptState && exemptMunicipal;
    const stateR = exemptState ? 0 : (Number(settings?.taxStateRate) || 0);
    const municipalR = exemptMunicipal ? 0 : (Number(settings?.taxMunicipalRate) || 0);
    const reducedR = exemptState ? 0 : (Number(settings?.taxReducedRate) || 0);

    // Tasas por UBICACIÓN (Administración › Impuestos): dirección de facturación del cliente
    // (o su dirección general). Solo aplican si alguna fila de la clase del producto coincide.
    const loc: TaxLocation | null = client ? {
        country: client.billingCountry || client.country,
        state: client.billingState,
        zip: client.billingZip || client.zip,
        city: client.billingCity || client.city,
    } : null;
    const rateRows = Array.isArray(settings?.taxRates) ? settings.taxRates : [];
    const useLocation = rateRows.length > 0 && hasLocation(loc);
    /** Impuesto por ubicación de un producto, o null si no aplica. */
    const locationRateFor = (prod: any) => {
        if (!useLocation || !prod) return null;
        return locationTax(rateRows, locationClassFor(prod, prod.effectiveTaxClassId ?? null), loc);
    };

    /** Tasa de IVU efectiva de una línea (puede venir en % o fracción; usar normalizeTaxRate). */
    const lineTaxRate = (l: TaxLine): number | undefined => {
        if (settings?.taxExempt || storeExempt) return 0; // negocio exento de impuestos
        const prod = productByName.get(l.name.trim().toLowerCase());
        const explicit = l.taxRate != null ? l.taxRate : (prod ? productTaxRate(prod) : undefined);
        if (explicit === 0) return 0;
        const lt = locationRateFor(prod);
        if (lt) return clientFullyExempt ? 0 : lt.rate;
        if (bd) {
            const parts = prod ? classTaxParts(settings, prod, exemptState, exemptMunicipal) : null;
            if (parts) return parts.state + parts.municipal + parts.reduced;
            const reduced = prod ? !!prod.reducedTax : false;
            return reduced ? reducedR : (stateR + municipalR);
        }
        if (clientFullyExempt) return 0;
        // Mismo fallback que aplica el servidor al crear, para que el IVU mostrado coincida.
        return explicit != null ? explicit : (Number(settings?.defaultTaxRate) || 0);
    };

    /** Alguna línea usa una tasa por ubicación (entonces no se reparte en Estatal/Municipal de PR). */
    const usesLocation = (lines: TaxLine[]) => useLocation && lines.some(l => !!locationRateFor(productByName.get(l.name.trim().toLowerCase())));

    return { lineTaxRate, productByName, bd, stateR, municipalR, reducedR, clientFullyExempt, usesLocation };
}
