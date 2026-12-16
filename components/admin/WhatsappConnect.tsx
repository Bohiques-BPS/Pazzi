import React, { useEffect, useRef, useState } from 'react';
import { whatsappService, type WhatsappConfig } from '../../services/whatsapp';
import { ApiError } from '../../services/api';
import { toast } from '../../hooks/useToast';
import { BUTTON_PRIMARY_SM_CLASSES, BUTTON_SECONDARY_SM_CLASSES } from '../../constants';
import { ConfirmationModal } from '../Modal';
import { loadMetaSdk, openMetaSignup } from '../../utils/metaSignup';

const REASONS: Record<string, string> = {
    user: 'Se desconectó desde ppazi.',
    PRIMARY_INACTIVITY: 'La app de WhatsApp Business del celular estuvo muchos días sin abrirse.',
    COMPANION_INACTIVITY: 'La conexión estuvo mucho tiempo sin uso.',
};
const DAY = 24 * 60 * 60 * 1000;

/** Conexión de WhatsApp con un botón (ventana de Meta), sin copiar IDs ni tokens. */
export const WhatsappConnect: React.FC<{ cfg: WhatsappConfig; onChanged: () => Promise<void> | void }> = ({ cfg, onChanged }) => {
    const signup = cfg.signup || null;
    const [fb, setFb] = useState<any>(null);
    const [sdkError, setSdkError] = useState(false);
    const [sdkTry, setSdkTry] = useState(0);
    const [busy, setBusy] = useState<'' | 'connect' | 'disconnect' | 'sync'>('');
    const [confirmOff, setConfirmOff] = useState(false);
    const alive = useRef(true);
    useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

    // El SDK se carga al abrir la pantalla para que la ventana se abra directo con el clic.
    const appId = signup?.appId;
    useEffect(() => {
        if (!signup) return;
        setSdkError(false);
        loadMetaSdk(signup).then(f => { if (alive.current) setFb(() => f); }).catch(() => { if (alive.current) setSdkError(true); });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [appId, sdkTry]);

    // Mientras entra el historial, refrescar el avance.
    const importing = cfg.enabled && (cfg.historyStatus === 'requested' || cfg.historyStatus === 'importing');
    useEffect(() => {
        if (!importing) return;
        const id = setInterval(() => { onChanged(); }, 10_000);
        return () => clearInterval(id);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [importing]);

    // Aunque el botón se deje de ofrecer, quien ya está conectado debe poder ver su estado y desconectarse.
    const connected = cfg.enabled && cfg.connectedVia === 'embedded';
    if (!signup && !connected) return null;

    const run = async (kind: typeof busy, fn: () => Promise<void>) => {
        if (busy) return;
        setBusy(kind);
        try { await fn(); await onChanged(); }
        catch (err: any) { toast.error(err instanceof ApiError || err?.message ? err.message : 'No se pudo completar. Intenta de nuevo.'); }
        finally { if (alive.current) setBusy(''); }
    };

    const connect = () => run('connect', async () => {
        const result = await openMetaSignup(fb, signup!);
        if (!result) { toast.info('No se completó la conexión.'); return; }
        const r = await whatsappService.connect(result);
        toast.success('WhatsApp conectado.');
        if (r.history) (r.history.ok ? toast.info : toast.error)(r.history.message);
    });
    const disconnect = () => run('disconnect', async () => { await whatsappService.disconnect(); toast.success('WhatsApp desconectado.'); });
    const sync = () => run('sync', async () => { const r = await whatsappService.syncHistory(); (r.ok ? toast.success : toast.error)(r.message); });

    const expires = cfg.tokenExpiresAt ? new Date(cfg.tokenExpiresAt) : null;
    // Se renueva solo 15 días antes; si faltan menos de 7, la renovación no está funcionando.
    const expiring = connected && !!expires && expires.getTime() - Date.now() < 7 * DAY;
    const canRetrySync = cfg.historyStatus === 'error' && !!cfg.connectedAt && Date.now() - new Date(cfg.connectedAt).getTime() < DAY;
    const history = !cfg.coexistence ? '' : importing ? `Importando el historial del celular${cfg.historyProgress != null ? ` (${cfg.historyProgress}%)` : '…'}`
        : cfg.historyStatus === 'done' ? 'Historial del celular importado.'
        : cfg.historyStatus === 'declined' ? 'No se importó el historial porque se eligió no compartirlo.'
        : cfg.historyStatus === 'failed' || cfg.historyStatus === 'error' ? 'No se pudo importar el historial del celular.' : '';

    const connectButton = (text: string, className = BUTTON_PRIMARY_SM_CLASSES) => (
        <button type="button" onClick={connect} disabled={!fb || !!busy} className={`${className} disabled:opacity-50`}>
            <span>{busy === 'connect' ? 'Conectando…' : fb || sdkError ? text : 'Preparando…'}</span>
        </button>
    );

    return (
        <div className={`p-4 rounded-lg border space-y-3 ${connected ? 'bg-green-50 dark:bg-green-900/20 border-green-300 dark:border-green-700' : 'bg-neutral-50 dark:bg-neutral-900 border-neutral-200 dark:border-neutral-700'}`}>
            {connected ? (
                <>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-neutral-800 dark:text-neutral-100">WhatsApp conectado</p>
                            <p className="text-sm text-neutral-600 dark:text-neutral-300">{[cfg.verifiedName, cfg.displayNumber].filter(Boolean).join(' · ')}</p>
                            <p className="text-xs text-neutral-500 dark:text-neutral-400">
                                {cfg.coexistence ? 'Puedes responder desde ppazi o desde el celular. Abre la app del celular al menos una vez por semana para no perder la conexión.' : 'Este número se usa solo desde ppazi.'}
                            </p>
                        </div>
                        <button type="button" onClick={() => setConfirmOff(true)} disabled={!!busy} className={`${BUTTON_SECONDARY_SM_CLASSES} disabled:opacity-50`}>{busy === 'disconnect' ? 'Desconectando…' : 'Desconectar'}</button>
                    </div>
                    {history && (
                        <div className="flex flex-wrap items-center gap-3 text-xs text-neutral-600 dark:text-neutral-300">
                            <span>{history}</span>
                            {canRetrySync && <button type="button" onClick={sync} disabled={!!busy} className="text-primary font-semibold hover:underline disabled:opacity-50">{busy === 'sync' ? 'Pidiendo…' : 'Reintentar'}</button>}
                        </div>
                    )}
                    {expiring && (
                        <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-amber-700 dark:text-amber-400">
                            <span>{expires!.getTime() < Date.now() ? 'El permiso de Meta venció' : `El permiso de Meta vence el ${expires!.toLocaleDateString()}`}. Vuelve a conectar para no perder mensajes.</span>
                            {signup && connectButton('Volver a conectar', BUTTON_SECONDARY_SM_CLASSES)}
                        </div>
                    )}
                </>
            ) : (
                <>
                    <div>
                        <p className="text-sm font-semibold text-neutral-800 dark:text-neutral-100">Conecta tu WhatsApp en unos pasos</p>
                        <p className="text-sm text-neutral-500 dark:text-neutral-400">Se abrirá una ventana de Meta. Inicia sesión con Facebook, elige tu negocio y sigue los pasos. No tienes que copiar ningún dato, y tus clientes verán tu propio número.</p>
                    </div>
                    {cfg.disconnectedAt && (
                        <p className="text-xs text-amber-700 dark:text-amber-400">Desconectado el {new Date(cfg.disconnectedAt).toLocaleDateString()}. {REASONS[cfg.disconnectReason || ''] || 'La conexión se cerró desde el celular o desde Meta.'}</p>
                    )}
                    <ul className="list-disc ml-5 text-xs text-neutral-500 dark:text-neutral-400 space-y-0.5">
                        <li>Ten a mano el celular con la app WhatsApp Business actualizada.</li>
                        <li>Puedes seguir usando la app del celular con el mismo número.</li>
                        <li>Si aceptas compartir el historial, se importan los chats de tus clientes y leads. Los demás no se guardan.</li>
                    </ul>
                    <div className="flex flex-wrap items-center gap-3">
                        {connectButton('Conectar WhatsApp')}
                        {sdkError && <p className="text-xs text-red-600 dark:text-red-400">No se pudo cargar la ventana de Meta. Desactiva el bloqueador de anuncios y <button type="button" className="underline" onClick={() => setSdkTry(n => n + 1)}>reintenta</button>.</p>}
                    </div>
                </>
            )}
            <ConfirmationModal
                isOpen={confirmOff}
                onClose={() => setConfirmOff(false)}
                onConfirm={() => { setConfirmOff(false); disconnect(); }}
                title="Desconectar WhatsApp"
                message="ppazi dejará de enviar y recibir mensajes de WhatsApp. Los mensajes guardados se conservan."
                confirmButtonText="Desconectar"
            />
        </div>
    );
};
