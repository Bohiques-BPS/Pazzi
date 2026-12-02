import React, { useCallback, useEffect, useState } from 'react';
import { api, API_BASE, ApiError } from '../../services/api';
import { toast } from '../../hooks/useToast';
import { ConfirmationModal } from '../Modal';
import { BUTTON_SECONDARY_SM_CLASSES } from '../../constants';
import { formatDate } from '../../utils/dateFormat';

type Connection = { clientId: string; clientName: string | null; connectedAt: string; lastUsedAt: string | null };

/** Dirección del conector MCP (mismo origen que el API, sin /api). */
export const mcpUrl = () => `${API_BASE.replace(/\/api\/?$/, '')}/mcp`;

/** Mi perfil › Claude y otras IA: cómo conectar y qué apps están conectadas. */
export const AIConnectionsSettings: React.FC = () => {
    const [rows, setRows] = useState<Connection[] | null>(null);
    const [toRevoke, setToRevoke] = useState<Connection | null>(null);
    const url = mcpUrl();

    const load = useCallback(() => {
        api.get<Connection[]>('/oauth/connections').then(setRows).catch(() => setRows([]));
    }, []);
    useEffect(() => { load(); }, [load]);

    const copy = async () => {
        try { await navigator.clipboard.writeText(url); toast.success('Dirección copiada.'); }
        catch { toast.error('No se pudo copiar; selecciónala y cópiala a mano.'); }
    };

    const revoke = async () => {
        const c = toRevoke;
        setToRevoke(null);
        if (!c) return;
        try {
            await api.delete(`/oauth/connections/${encodeURIComponent(c.clientId)}`);
            toast.success('Desconectado.');
            load();
        } catch (e) { toast.error(e instanceof ApiError ? e.message : 'No se pudo desconectar'); }
    };

    return (
        <section className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg p-6">
            <h2 className="text-lg font-semibold mb-1">Claude y otras IA</h2>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-4">
                Conecta Claude con ppazi para pedirle, desde el chat, que vea tus proyectos y te cree las tareas del día. Usa tus mismos permisos y no puede borrar nada.
            </p>
            <ol className="text-sm text-neutral-700 dark:text-neutral-200 list-decimal pl-5 space-y-1 mb-4">
                <li>En Claude, ve a <strong>Configuración › Conectores › Añadir conector personalizado</strong>.</li>
                <li>Ponle de nombre <strong>ppazi</strong> y pega esta dirección:</li>
            </ol>
            <div className="flex gap-2 items-center mb-4">
                <code className="flex-1 min-w-0 truncate px-3 py-2 rounded-md bg-neutral-100 dark:bg-neutral-900 text-sm" translate="no">{url}</code>
                <button type="button" onClick={copy} className={BUTTON_SECONDARY_SM_CLASSES}>Copiar</button>
            </div>
            <ol start={3} className="text-sm text-neutral-700 dark:text-neutral-200 list-decimal pl-5 space-y-1 mb-5">
                <li>Pulsa <strong>Conectar</strong>: se abre ppazi para que apruebes el acceso.</li>
                <li>En cada proyecto de Claude, escribe en las instrucciones algo como: <em>"Este chat es del proyecto Tacto en ppazi"</em>. Al final del día dile: <em>"créame en ppazi las tareas que hicimos hoy"</em>.</li>
            </ol>

            <h3 className="text-sm font-semibold mb-2">Conectados</h3>
            {!rows ? <p className="text-sm text-neutral-500">Cargando…</p> : rows.length === 0 ? (
                <p className="text-sm text-neutral-500 dark:text-neutral-400">Ninguno todavía.</p>
            ) : (
                <ul className="divide-y divide-neutral-100 dark:divide-neutral-700">
                    {rows.map(r => (
                        <li key={r.clientId} className="py-2 flex items-center justify-between gap-3 text-sm">
                            <div>
                                <p className="font-medium">{r.clientName || 'Asistente de IA'}</p>
                                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                                    Conectado el {formatDate(r.connectedAt)}{r.lastUsedAt ? ` · último uso ${formatDate(r.lastUsedAt)}` : ''}
                                </p>
                            </div>
                            <button type="button" onClick={() => setToRevoke(r)} className="text-xs text-red-600 hover:underline">Desconectar</button>
                        </li>
                    ))}
                </ul>
            )}

            <ConfirmationModal
                isOpen={!!toRevoke}
                onClose={() => setToRevoke(null)}
                onConfirm={revoke}
                title="Desconectar"
                message={`${toRevoke?.clientName || 'Esta app'} ya no podrá ver ni crear tareas en ppazi. Las tareas que ya creó se quedan.`}
                confirmButtonText="Desconectar"
                cancelButtonText="Cancelar"
            />
        </section>
    );
};
