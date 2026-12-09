import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useGlobalSettings } from '../../contexts/GlobalSettingsContext';
import { BUTTON_PRIMARY_SM_CLASSES, BUTTON_SECONDARY_SM_CLASSES, INPUT_SM_CLASSES } from '../../constants';
import { getTaxClasses } from '../../utils/taxClasses';
import { toast } from '../../hooks/useToast';
import type { TaxRateRow } from '../../utils/taxRates';

/**
 * Administración › Impuestos: tasas por UBICACIÓN de cada clase (como "Tasas estándar" de WooCommerce).
 * Se usan en la tienda en línea (dirección de envío) y en facturas (dirección de facturación del
 * cliente). Si ninguna fila coincide, se cobra la tasa de la clase como siempre.
 */

interface Row { id: string; classId: string; country: string; state: string; zip: string; city: string; rate: string; name: string; priority: string; compound: boolean; shipping: boolean }

const toPct = (r: number) => String(Math.round((Number(r) || 0) * 1e6) / 1e4);
const fromPct = (s: string) => Math.max(0, (parseFloat(String(s).replace(',', '.')) || 0) / 100);
const newId = () => `tr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
const toRow = (r: TaxRateRow): Row => ({ id: r.id, classId: r.classId, country: r.country || '', state: r.state || '', zip: r.zip || '', city: r.city || '', rate: toPct(r.rate), name: r.name || '', priority: String(r.priority || 1), compound: !!r.compound, shipping: r.shipping !== false });

// ── CSV (mismas columnas que WooCommerce, para importar lo exportado de allá) ──
const CSV_HEAD = ['Country code', 'State code', 'Postcode / ZIP', 'City', 'Rate %', 'Tax name', 'Priority', 'Compound', 'Shipping', 'Tax class'];
const csvCell = (v: string) => (/[",\n;]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
function parseCsv(text: string): string[][] {
    const out: string[][] = []; let row: string[] = []; let cur = ''; let q = false;
    const t = text.replace(/^﻿/, '');
    for (let i = 0; i < t.length; i++) {
        const ch = t[i];
        if (q) {
            if (ch === '"' && t[i + 1] === '"') { cur += '"'; i++; }
            else if (ch === '"') q = false;
            else cur += ch;
        } else if (ch === '"') q = true;
        else if (ch === ',') { row.push(cur); cur = ''; }
        else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(cur); out.push(row); row = []; cur = ''; }
        else cur += ch;
    }
    if (cur || row.length) { row.push(cur); out.push(row); }
    return out.filter(r => r.some(c => c.trim()));
}

const HELP = [
    'Deje un campo vacío o con * para "cualquiera". Use el código del país (PR, US…) y del estado (CA, NY…).',
    'Códigos postales y ciudades: varios separados por punto y coma (;). Comodín al final (900*) y rangos (90001...96162).',
    'Las filas se revisan en orden: por cada prioridad se usa la primera que coincide (p. ej. estatal prioridad 1 + condado prioridad 2).',
    'Compuesto: se calcula sobre el precio más los impuestos anteriores. Envío: también se cobra sobre el envío.',
    'Si ninguna fila coincide con la dirección, se cobra la tasa de la clase. Para cobrar 0 en otros lugares, añada al final una fila * con 0%.',
];

export const TaxRatesSettings: React.FC = () => {
    const { settings, updateSettings } = useGlobalSettings();
    const classes = useMemo(() => getTaxClasses(settings), [settings]);
    const saved = ((settings as any)?.taxRates || []) as TaxRateRow[];
    const [rows, setRows] = useState<Row[]>(() => saved.map(toRow));
    const [tab, setTab] = useState<string>('estandar');
    const [selected, setSelected] = useState<string[]>([]);
    const [search, setSearch] = useState('');
    const [dirty, setDirty] = useState(false);
    const [saving, setSaving] = useState(false);
    const [showHelp, setShowHelp] = useState(false);
    const fileRef = useRef<HTMLInputElement>(null);
    useEffect(() => { if (!dirty) setRows((((settings as any)?.taxRates || []) as TaxRateRow[]).map(toRow)); }, [(settings as any)?.taxRates]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => { if (!classes.some(c => c.id === tab)) setTab('estandar'); }, [classes, tab]);

    const current = classes.find(c => c.id === tab);
    const tabRows = rows.filter(r => r.classId === tab);
    const q = search.trim().toLowerCase();
    const visible = q ? tabRows.filter(r => `${r.country} ${r.state} ${r.zip} ${r.city} ${r.name}`.toLowerCase().includes(q)) : tabRows;
    const countFor = (id: string) => rows.filter(r => r.classId === id).length;

    const touch = (next: Row[]) => { setRows(next); setDirty(true); };
    const setRow = (id: string, patch: Partial<Row>) => touch(rows.map(r => r.id === id ? { ...r, ...patch } : r));
    const insert = () => touch([...rows, { id: newId(), classId: tab, country: '', state: '', zip: '', city: '', rate: '0', name: '', priority: '1', compound: false, shipping: true }]);
    const removeSelected = () => { if (!selected.length) return; touch(rows.filter(r => !selected.includes(r.id))); setSelected([]); };
    /** Sube o baja una fila dentro de su clase (el orden decide cuál coincide primero). */
    const move = (id: string, dir: -1 | 1) => {
        const mine = rows.filter(r => r.classId === tab);
        const i = mine.findIndex(r => r.id === id), j = i + dir;
        if (i < 0 || j < 0 || j >= mine.length) return;
        const a = mine[i], b = mine[j];
        touch(rows.map(r => (r.id === a.id ? b : r.id === b.id ? a : r)));
    };

    const exportCsv = () => {
        const lines = [CSV_HEAD.join(',')];
        for (const r of tabRows) lines.push([r.country, r.state, r.zip, r.city, r.rate, r.name, r.priority, r.compound ? '1' : '0', r.shipping ? '1' : '0', tab === 'estandar' ? '' : tab].map(csvCell).join(','));
        const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
        a.download = `tasas-impuesto-${(current?.name || tab).toLowerCase().replace(/[^a-z0-9]+/gi, '-')}.csv`; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };

    const classFromCsv = (v: string): string => {
        const k = v.trim().toLowerCase();
        // En WooCommerce la clase vacía es la Estándar.
        if (!k || k === 'standard' || k === 'estandar' || k === 'estándar') return 'estandar';
        if (['reduced-rate', 'reduced rate', 'reducida', 'reducido'].includes(k)) return 'reducido';
        if (['zero-rate', 'zero rate', 'cero'].includes(k)) return 'cero';
        return classes.find(c => c.id.toLowerCase() === k || c.name.toLowerCase() === k)?.id || tab;
    };
    const importCsv = async (file: File) => {
        try {
            const data = parseCsv(await file.text());
            if (!data.length) { toast.error('El archivo está vacío.'); return; }
            const first = data[0].map(c => c.trim().toLowerCase());
            const hasHead = first.some(c => c.includes('country') || c.includes('país') || c.includes('rate'));
            const body = hasHead ? data.slice(1) : data;
            const added: Row[] = body.map(c => ({
                id: newId(), classId: c.length > 9 ? classFromCsv(c[9] || '') : tab,
                country: (c[0] || '').trim().toUpperCase(), state: (c[1] || '').trim().toUpperCase(), zip: (c[2] || '').trim(), city: (c[3] || '').trim(),
                rate: String(parseFloat(String(c[4] || '0').replace(',', '.')) || 0), name: (c[5] || '').trim(), priority: String(parseInt(c[6] || '1', 10) || 1),
                compound: ['1', 'true', 'yes', 'sí', 'si'].includes(String(c[7] || '').trim().toLowerCase()),
                shipping: c[8] == null || c[8] === '' ? true : ['1', 'true', 'yes', 'sí', 'si'].includes(String(c[8]).trim().toLowerCase()),
            }));
            if (!added.length) { toast.error('No se encontraron filas para importar.'); return; }
            touch([...rows, ...added]);
            toast.success(`${added.length} fila(s) importadas. Revise y pulse "Guardar cambios".`);
        } catch { toast.error('No se pudo leer el archivo CSV.'); }
    };

    const save = async () => {
        const taxRates = rows.map(r => ({
            id: r.id, classId: r.classId, country: r.country.trim(), state: r.state.trim(), zip: r.zip.trim(), city: r.city.trim(),
            rate: fromPct(r.rate), name: r.name.trim(), priority: Math.max(1, parseInt(r.priority, 10) || 1), compound: r.compound, shipping: r.shipping,
        }));
        setSaving(true);
        const ok = await updateSettings({ taxRates } as any);
        setSaving(false);
        if (!ok) { toast.error('No se pudieron guardar las tasas. Intente de nuevo.'); return; }
        setDirty(false); setSelected([]);
        toast.success('Tasas por ubicación guardadas.');
    };

    const th = 'px-2 py-2 font-medium whitespace-nowrap';
    const td = 'px-1.5 py-1.5 align-middle';
    const inp = `${INPUT_SM_CLASSES} w-full min-w-0 dark:bg-neutral-900`;
    const allSel = visible.length > 0 && visible.every(r => selected.includes(r.id));

    return (
        <div className="mt-6">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <h3 className="text-sm font-semibold text-neutral-800 dark:text-neutral-100">Tasas por ubicación</h3>
                <button type="button" onClick={() => setShowHelp(s => !s)} className="text-xs text-primary hover:underline">{showHelp ? 'Ocultar ayuda' : '¿Cómo funciona?'}</button>
            </div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-2">
                Para vender fuera de Puerto Rico (p. ej. California tiene su propio impuesto). Se aplican en la tienda en línea según la dirección de envío y en facturas según la dirección de facturación del cliente. Si ninguna fila coincide, se usa la tasa de la clase de arriba.
            </p>
            {showHelp && (
                <ul className="text-xs text-neutral-600 dark:text-neutral-300 list-disc pl-5 space-y-0.5 mb-3 rounded-md bg-neutral-50 dark:bg-neutral-900/40 p-3">
                    {HELP.map(h => <li key={h}>{h}</li>)}
                </ul>
            )}

            {/* Clases (pestañas) */}
            <div className="flex flex-wrap items-center gap-x-1 gap-y-1 text-sm mb-2">
                {classes.map((c, i) => (
                    <React.Fragment key={c.id}>
                        {i > 0 && <span className="text-neutral-300 dark:text-neutral-600">|</span>}
                        <button type="button" onClick={() => { setTab(c.id); setSelected([]); }}
                            className={`px-1 ${tab === c.id ? 'font-semibold text-neutral-900 dark:text-white' : 'text-primary hover:underline'}`}>
                            {c.name}{countFor(c.id) ? ` (${countFor(c.id)})` : ''}
                        </button>
                    </React.Fragment>
                ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <div className="text-sm font-medium text-neutral-700 dark:text-neutral-200">Tasas de impuesto «{current?.name || tab}»</div>
                <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar…" className={`${INPUT_SM_CLASSES} w-48 dark:bg-neutral-900`} />
            </div>

            <div className="overflow-x-auto rounded-md border border-neutral-200 dark:border-neutral-700">
                <table className="min-w-[980px] w-full text-sm">
                    <thead className="bg-neutral-50 dark:bg-neutral-900/40 text-left text-xs text-neutral-500 dark:text-neutral-400">
                        <tr>
                            <th className={`${th} w-8`}><input type="checkbox" checked={allSel} onChange={e => setSelected(e.target.checked ? visible.map(r => r.id) : [])} aria-label="Seleccionar todas" /></th>
                            <th className={`${th} min-w-[72px]`} title="Código de 2 letras: PR, US, MX…">País</th>
                            <th className={`${th} min-w-[110px]`} title="Código del estado o provincia: CA, NY, FL…">Estado / provincia</th>
                            <th className={`${th} min-w-[150px]`} title="Varios con ; · comodín 900* · rango 90001...96162">Código postal / ZIP</th>
                            <th className={`${th} min-w-[130px]`} title="Varias con ;">Ciudad</th>
                            <th className={`${th} min-w-[84px]`}>Tarifa %</th>
                            <th className={`${th} min-w-[160px]`}>Nombre del impuesto</th>
                            <th className={`${th} min-w-[72px]`} title="Una tasa por prioridad; las de distinta prioridad se suman">Prioridad</th>
                            <th className={`${th} w-20 text-center`} title="Se calcula sobre el precio + impuestos anteriores">Compuesto</th>
                            <th className={`${th} w-16 text-center`} title="También se cobra sobre el envío">Envío</th>
                            <th className={`${th} w-16`} />
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700">
                        {visible.length === 0 ? (
                            <tr><td colSpan={11} className="px-3 py-6 text-center text-sm text-neutral-500 dark:text-neutral-400">
                                {q ? 'Ninguna fila coincide con la búsqueda.' : `Sin tasas por ubicación: se cobra la tasa de la clase «${current?.name || tab}» en todos lados.`}
                            </td></tr>
                        ) : visible.map((r, idx) => (
                            <tr key={r.id} className={selected.includes(r.id) ? 'bg-primary/5' : ''}>
                                <td className={td}><input type="checkbox" checked={selected.includes(r.id)} onChange={e => setSelected(s => e.target.checked ? [...s, r.id] : s.filter(x => x !== r.id))} aria-label="Seleccionar fila" /></td>
                                <td className={td}><input value={r.country} onChange={e => setRow(r.id, { country: e.target.value.toUpperCase() })} placeholder="*" className={inp} /></td>
                                <td className={td}><input value={r.state} onChange={e => setRow(r.id, { state: e.target.value.toUpperCase() })} placeholder="*" className={inp} /></td>
                                <td className={td}><input value={r.zip} onChange={e => setRow(r.id, { zip: e.target.value })} placeholder="*" className={inp} /></td>
                                <td className={td}><input value={r.city} onChange={e => setRow(r.id, { city: e.target.value })} placeholder="*" className={inp} /></td>
                                <td className={td}><input value={r.rate} inputMode="decimal" onChange={e => setRow(r.id, { rate: e.target.value.replace(/[^0-9.,]/g, '') })} className={`${inp} text-right tabular-nums`} /></td>
                                <td className={td}><input value={r.name} onChange={e => setRow(r.id, { name: e.target.value })} placeholder="p. ej. CA State Tax" className={inp} /></td>
                                <td className={td}><input value={r.priority} inputMode="numeric" onChange={e => setRow(r.id, { priority: e.target.value.replace(/\D/g, '') })} className={`${inp} text-right`} /></td>
                                <td className={`${td} text-center`}><input type="checkbox" checked={r.compound} onChange={e => setRow(r.id, { compound: e.target.checked })} aria-label="Compuesto" /></td>
                                <td className={`${td} text-center`}><input type="checkbox" checked={r.shipping} onChange={e => setRow(r.id, { shipping: e.target.checked })} aria-label="Envío" /></td>
                                <td className={`${td} whitespace-nowrap text-neutral-400`}>
                                    {!q && <>
                                        <button type="button" onClick={() => move(r.id, -1)} disabled={idx === 0} className="px-1 hover:text-primary disabled:opacity-30" aria-label="Subir">↑</button>
                                        <button type="button" onClick={() => move(r.id, 1)} disabled={idx === visible.length - 1} className="px-1 hover:text-primary disabled:opacity-30" aria-label="Bajar">↓</button>
                                    </>}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 mt-2">
                <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={insert} className={BUTTON_SECONDARY_SM_CLASSES}>Insertar fila</button>
                    <button type="button" onClick={removeSelected} disabled={!selected.length} className={`${BUTTON_SECONDARY_SM_CLASSES} disabled:opacity-50`}>Eliminar fila(s) seleccionada(s){selected.length ? ` (${selected.length})` : ''}</button>
                </div>
                <div className="flex flex-wrap gap-2">
                    <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) importCsv(f); e.target.value = ''; }} />
                    <button type="button" onClick={() => fileRef.current?.click()} className={BUTTON_SECONDARY_SM_CLASSES}>Importar CSV</button>
                    <button type="button" onClick={exportCsv} disabled={!tabRows.length} className={`${BUTTON_SECONDARY_SM_CLASSES} disabled:opacity-50`}>Exportar en formato CSV</button>
                </div>
            </div>
            <div className="mt-3 flex items-center gap-3">
                <button type="button" onClick={save} disabled={!dirty || saving} className={`${BUTTON_PRIMARY_SM_CLASSES} disabled:opacity-50`}>{saving ? 'Guardando…' : 'Guardar cambios'}</button>
                {dirty && <span className="text-xs text-amber-600 dark:text-amber-400">Hay cambios sin guardar.</span>}
            </div>
        </div>
    );
};
