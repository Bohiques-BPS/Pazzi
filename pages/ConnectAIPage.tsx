import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { api, ApiError } from '../services/api';
import { BUTTON_PRIMARY_SM_CLASSES, BUTTON_SECONDARY_SM_CLASSES } from '../constants';
import { UserRole } from '../types';
import { setAfterLogin } from '../utils/afterLogin';

const PARAM_KEYS = ['client_id', 'redirect_uri', 'code_challenge', 'code_challenge_method', 'state', 'scope', 'resource'] as const;

/**
 * Pantalla de aprobación del conector de Claude (OAuth). Llega aquí desde /oauth/authorize del
 * backend. Si no hay sesión, manda al login y vuelve. Al aprobar, el backend crea un código de un
 * solo uso y se regresa a Claude.
 */
export const ConnectAIPage: React.FC = () => {
    const { currentUser, loading } = useAuth();
    const navigate = useNavigate();
    const params = useMemo(() => {
        const sp = new URLSearchParams(window.location.search);
        const out: Record<string, string> = {};
        PARAM_KEYS.forEach(k => { const v = sp.get(k); if (v !== null) out[k] = v; });
        return out;
    }, []);
    const [info, setInfo] = useState<{ clientName: string; redirectHost: string } | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState<'allow' | 'deny' | null>(null);

    useEffect(() => {
        if (loading) return;
        if (!currentUser) {
            setAfterLogin(window.location.pathname + window.location.search);
            navigate('/login', { replace: true });
            return;
        }
        const qs = new URLSearchParams(params).toString();
        api.get<{ clientName: string; redirectHost: string }>(`/oauth/client-info?${qs}`)
            .then(setInfo)
            .catch(e => setError(e instanceof ApiError ? e.message : 'El enlace de conexión no es válido.'));
    }, [loading, currentUser, navigate, params]);

    const decide = async (decision: 'allow' | 'deny') => {
        setBusy(decision);
        setError(null);
        try {
            const r = await api.post<{ redirect: string }>('/oauth/approve', { ...params, decision });
            window.location.href = r.redirect;
        } catch (e) {
            setError(e instanceof ApiError ? e.message : 'No se pudo completar la conexión.');
            setBusy(null);
        }
    };

    const isStaff = currentUser?.role === UserRole.MANAGER || currentUser?.role === UserRole.EMPLOYEE;
    const appName = info?.clientName || 'Claude';

    return (
        <div className="min-h-screen flex items-center justify-center bg-neutral-100 dark:bg-neutral-900 p-4">
            <div className="w-full max-w-md bg-white dark:bg-neutral-800 rounded-xl shadow-lg p-6 space-y-5">
                <div className="text-center space-y-1">
                    <p className="text-sm font-semibold text-primary">ppazi</p>
                    <h1 className="text-xl font-semibold text-neutral-800 dark:text-neutral-100">Conectar {appName} con tu cuenta</h1>
                    {currentUser && <p className="text-sm text-neutral-500 dark:text-neutral-400">Conectado como <span translate="no">{currentUser.name} {currentUser.lastName}</span> ({currentUser.email})</p>}
                </div>

                {error && <div className="p-3 rounded-md bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-700/50 text-sm text-red-700 dark:text-red-300">{error}</div>}

                {!currentUser || (!info && !error) ? (
                    <p className="text-center text-sm text-neutral-500">Cargando…</p>
                ) : !isStaff ? (
                    <p className="text-sm text-neutral-600 dark:text-neutral-300">Solo el personal del negocio puede conectar un asistente de IA con ppazi.</p>
                ) : info && (
                    <>
                        <div className="text-sm text-neutral-700 dark:text-neutral-200">
                            <p className="mb-2"><strong>{appName}</strong> podrá, con tus mismos permisos:</p>
                            <ul className="list-disc pl-5 space-y-1">
                                <li>Ver los proyectos y tareas a los que tienes acceso.</li>
                                <li>Crear tareas, cambiarles el estado y comentarlas a tu nombre.</li>
                            </ul>
                            <p className="mt-3 text-neutral-500 dark:text-neutral-400">No podrá borrar nada ni ver ventas, clientes o facturas. Puedes desconectarlo cuando quieras desde Mi perfil.</p>
                            <p className="mt-2 text-xs text-neutral-400">Al aprobar vuelves a {info.redirectHost}.</p>
                        </div>
                        <div className="flex gap-2 justify-end">
                            <button type="button" onClick={() => decide('deny')} disabled={!!busy} className={BUTTON_SECONDARY_SM_CLASSES}>Cancelar</button>
                            <button type="button" onClick={() => decide('allow')} disabled={!!busy} className={BUTTON_PRIMARY_SM_CLASSES}>
                                {busy === 'allow' ? 'Conectando…' : 'Permitir'}
                            </button>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
};
