import React, { useEffect, useMemo, useState } from 'react';
import { Modal } from '../Modal';
import { BUTTON_PRIMARY_SM_CLASSES, BUTTON_SECONDARY_SM_CLASSES, INPUT_SM_CLASSES } from '../../constants';
import { employeesService, type TransferScope, type TransferCounts } from '../../services/employees';
import { api, ApiError } from '../../services/api';
import { toast } from '../../hooks/useToast';

export interface TransferPerson { userId: string; name: string; inactive?: boolean }

interface Props {
    isOpen: boolean;
    onClose: () => void;
    /** Colaboradores con usuario (sin el gerente; se agrega solo). */
    people: TransferPerson[];
    /** Persona de origen preseleccionada (desde la fila de la lista). */
    initialFromUserId?: string | null;
}

const SCOPES: { key: TransferScope; label: string; hint: string; countKey: keyof TransferCounts }[] = [
    { key: 'leads', label: 'Leads', hint: 'Prospectos asignados a esta persona', countKey: 'leads' },
    { key: 'tasks', label: 'Tareas', hint: 'Tareas donde es responsable (y sus ítems de checklist)', countKey: 'tasks' },
    { key: 'projects', label: 'Proyectos', hint: 'Proyectos donde está asignada como colaboradora', countKey: 'projects' },
    { key: 'managers', label: 'Encargado de proyecto', hint: 'Proyectos donde es encargada (recibe las aprobaciones)', countKey: 'managers' },
    { key: 'visits', label: 'Visitas', hint: 'Visitas programadas donde participa', countKey: 'visits' },
    { key: 'salesTeams', label: 'Equipos de venta', hint: 'Reparto automático de leads', countKey: 'salesTeams' },
    { key: 'deliveries', label: 'Entregas', hint: 'Entregas asignadas como repartidor', countKey: 'deliveries' },
];

export const TransferWorkModal: React.FC<Props> = ({ isOpen, onClose, people, initialFromUserId }) => {
    const [owner, setOwner] = useState<TransferPerson | null>(null);
    const [fromUserId, setFrom] = useState('');
    const [toUserId, setTo] = useState('');
    const [onlyOpen, setOnlyOpen] = useState(true);
    const [removeSource, setRemoveSource] = useState(true);
    const [scopes, setScopes] = useState<Set<TransferScope>>(new Set(SCOPES.map(s => s.key)));
    const [counts, setCounts] = useState<TransferCounts | null>(null);
    const [loadingCounts, setLoadingCounts] = useState(false);
    const [confirming, setConfirming] = useState(false);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!isOpen) return;
        setFrom(initialFromUserId || ''); setTo(''); setOnlyOpen(true); setRemoveSource(true);
        setScopes(new Set(SCOPES.map(s => s.key))); setCounts(null); setConfirming(false);
        api.get<{ userId: string; name: string; lastName?: string }>('/employees/owner')
            .then(o => setOwner({ userId: o.userId, name: `${o.name || ''} ${o.lastName || ''}`.trim() + ' (gerente)' }))
            .catch(() => setOwner(null));
    }, [isOpen, initialFromUserId]);

    const all = useMemo(() => {
        const list = [...people];
        if (owner && !list.some(p => p.userId === owner.userId)) list.unshift(owner);
        return list;
    }, [people, owner]);
    const nameOf = (id: string) => all.find(p => p.userId === id)?.name || '';

    useEffect(() => {
        if (!isOpen || !fromUserId) { setCounts(null); return; }
        let alive = true;
        setLoadingCounts(true);
        employeesService.transferPreview(fromUserId, onlyOpen)
            .then(r => { if (alive) setCounts(r.counts); })
            .catch(e => { if (alive) { setCounts(null); toast.error(e instanceof ApiError ? e.message : 'No se pudo calcular'); } })
            .finally(() => { if (alive) setLoadingCounts(false); });
        return () => { alive = false; };
    }, [isOpen, fromUserId, onlyOpen]);

    const toggle = (k: TransferScope) => setScopes(prev => { const n = new Set(prev); n.has(k) ? n.delete(k) : n.add(k); return n; });
    const selectedTotal = counts ? SCOPES.filter(s => scopes.has(s.key)).reduce((sum, s) => sum + (counts[s.countKey] || 0), 0) : 0;
    const canSubmit = !!fromUserId && !!toUserId && fromUserId !== toUserId && scopes.size > 0 && selectedTotal > 0;

    const submit = async () => {
        setSaving(true);
        try {
            const r = await employeesService.transferWork({ fromUserId, toUserId, scopes: Array.from(scopes), onlyOpen, removeSource });
            const res = r.result || {};
            const parts = SCOPES.map(s => (res[s.key] ? `${res[s.key]} ${s.label.toLowerCase()}` : '')).filter(Boolean);
            toast.success(parts.length ? `Transferido a ${nameOf(toUserId)}: ${parts.join(', ')}` : 'No había nada que transferir');
            onClose();
        } catch (e) {
            toast.error(e instanceof ApiError ? e.message : 'No se pudo transferir el trabajo');
        } finally { setSaving(false); setConfirming(false); }
    };

    const footer = confirming ? (
        <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setConfirming(false)} className={BUTTON_SECONDARY_SM_CLASSES} disabled={saving}>Volver</button>
            <button type="button" onClick={submit} className={`${BUTTON_PRIMARY_SM_CLASSES} disabled:opacity-50`} disabled={saving}>{saving ? 'Transfiriendo…' : 'Sí, transferir'}</button>
        </div>
    ) : (
        <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className={BUTTON_SECONDARY_SM_CLASSES}>Cancelar</button>
            <button type="button" onClick={() => setConfirming(true)} className={`${BUTTON_PRIMARY_SM_CLASSES} disabled:opacity-50`} disabled={!canSubmit || loadingCounts}>Continuar</button>
        </div>
    );

    return (
        <Modal isOpen={isOpen} onClose={onClose} title="Transferir trabajo" size="2xl" footer={footer}>
            {confirming ? (
                <div className="space-y-3 text-sm text-neutral-700 dark:text-neutral-200">
                    <p>Se pasará a <b>{nameOf(toUserId)}</b> lo siguiente de <b>{nameOf(fromUserId)}</b>{onlyOpen ? ' (solo lo pendiente)' : ''}:</p>
                    <ul className="list-disc pl-5 space-y-0.5">
                        {SCOPES.filter(s => scopes.has(s.key) && counts && counts[s.countKey] > 0).map(s => (
                            <li key={s.key}>{counts![s.countKey]} {s.label.toLowerCase()}</li>
                        ))}
                    </ul>
                    <p className="text-neutral-500 dark:text-neutral-400">
                        {removeSource
                            ? `${nameOf(fromUserId)} dejará de aparecer en esas tareas, proyectos y visitas.`
                            : `${nameOf(fromUserId)} seguirá apareciendo junto a ${nameOf(toUserId)}.`}
                        {' '}{nameOf(toUserId)} recibirá un aviso en la campanita.
                    </p>
                </div>
            ) : (
                <div className="space-y-4">
                    <p className="text-sm text-neutral-500 dark:text-neutral-400">Pasa los leads, tareas, proyectos y demás asignaciones de una persona a otra; por ejemplo, cuando alguien deja la empresa o cambia de puesto.</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-200 mb-1">De</label>
                            <select value={fromUserId} onChange={e => setFrom(e.target.value)} className={`${INPUT_SM_CLASSES} w-full`}>
                                <option value="">Elige a la persona…</option>
                                {all.map(p => <option key={p.userId} value={p.userId}>{p.name}{p.inactive ? ' (inactivo)' : ''}</option>)}
                            </select>
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-200 mb-1">Para</label>
                            <select value={toUserId} onChange={e => setTo(e.target.value)} className={`${INPUT_SM_CLASSES} w-full`}>
                                <option value="">Elige quién lo recibe…</option>
                                {all.filter(p => p.userId !== fromUserId && !p.inactive).map(p => <option key={p.userId} value={p.userId}>{p.name}</option>)}
                            </select>
                        </div>
                    </div>

                    <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-neutral-700 dark:text-neutral-200">
                        <label className="flex items-center gap-2"><input type="checkbox" checked={onlyOpen} onChange={e => setOnlyOpen(e.target.checked)} className="h-4 w-4" /> Solo lo pendiente (no lo terminado ni lo cerrado)</label>
                        <label className="flex items-center gap-2"><input type="checkbox" checked={removeSource} onChange={e => setRemoveSource(e.target.checked)} className="h-4 w-4" /> Quitar a la persona original</label>
                    </div>

                    <div className="rounded-lg border border-neutral-200 dark:border-neutral-700 divide-y divide-neutral-200 dark:divide-neutral-700">
                        {SCOPES.map(s => {
                            const n = counts ? counts[s.countKey] : null;
                            return (
                                <label key={s.key} className={`flex items-center gap-3 px-3 py-2 ${n === 0 ? 'opacity-50' : ''}`}>
                                    <input type="checkbox" checked={scopes.has(s.key)} onChange={() => toggle(s.key)} className="h-4 w-4" />
                                    <span className="flex-1 min-w-0">
                                        <span className="block text-sm font-medium text-neutral-800 dark:text-neutral-100">{s.label}</span>
                                        <span className="block text-xs text-neutral-500 dark:text-neutral-400">{s.hint}</span>
                                    </span>
                                    <span className="text-sm font-semibold tabular-nums text-neutral-700 dark:text-neutral-200 whitespace-nowrap">
                                        {!fromUserId ? '—' : loadingCounts ? '…' : n}
                                        {s.key === 'tasks' && counts && counts.checklists > 0 && !loadingCounts && <span className="block text-xs font-normal text-neutral-500 dark:text-neutral-400">+{counts.checklists} ítems</span>}
                                    </span>
                                </label>
                            );
                        })}
                    </div>
                    {fromUserId && counts && !loadingCounts && selectedTotal === 0 && (
                        <p className="text-sm text-neutral-500 dark:text-neutral-400">{nameOf(fromUserId)} no tiene trabajo {onlyOpen ? 'pendiente ' : ''}en lo que marcaste.</p>
                    )}
                </div>
            )}
        </Modal>
    );
};
