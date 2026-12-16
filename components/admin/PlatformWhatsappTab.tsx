import React, { useEffect, useState } from 'react';
import { ApiError } from '../../services/api';
import { platformService, type PlatformWhatsapp } from '../../services/platform';
import { toast } from '../../hooks/useToast';
import { BUTTON_PRIMARY_SM_CLASSES, BUTTON_SECONDARY_SM_CLASSES, INPUT_SM_CLASSES } from '../../constants';
import { LoadingSkeleton } from '../ui/LoadingSkeleton';
import { SecretInput } from '../pos/SecretInput';

const errMsg = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);
const inputCls = `${INPUT_SM_CLASSES} w-full`;
const labelCls = 'block text-xs text-neutral-500 dark:text-neutral-400 mb-1';
const hintCls = 'text-xs text-neutral-500 dark:text-neutral-400 mt-1';
const cardCls = 'bg-white dark:bg-neutral-800 rounded-lg shadow-md p-5';
const codeCls = 'font-mono text-xs break-all';
const REVEAL = '/admin/platform/settings/reveal-secret';
const FIELDS = ['messages', 'history', 'smb_message_echoes', 'smb_app_state_sync', 'account_update'];

const randomToken = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), b => b.toString(16).padStart(2, '0')).join('');

/** Super-administrador: app de Meta con la que los negocios conectan su WhatsApp con un botón. */
export const PlatformWhatsappTab: React.FC = () => {
    const [form, setForm] = useState<PlatformWhatsapp | null>(null);
    const [secret, setSecret] = useState('');
    const [token, setToken] = useState('');
    const [busy, setBusy] = useState<'' | 'save' | 'check'>('');
    const [dirty, setDirty] = useState(false);
    const [checks, setChecks] = useState<{ ok: boolean; message: string }[] | null>(null);
    const [loadError, setLoadError] = useState('');

    useEffect(() => {
        platformService.getWhatsapp().then(setForm).catch(err => setLoadError(errMsg(err, 'No se pudo cargar la configuración.')));
    }, []);

    if (loadError) return <p className="text-sm text-red-600 dark:text-red-400">{loadError}</p>;
    if (!form) return <LoadingSkeleton variant="table" rows={5} />;
    const set = (patch: Partial<PlatformWhatsapp>) => { setForm(f => (f ? { ...f, ...patch } : f)); setDirty(true); };
    const complete = !!(form.metaAppId?.trim() && form.metaWaConfigId?.trim() && (secret || form.hasAppSecret) && (token || form.hasVerifyToken));

    const save = async () => {
        setBusy('save');
        try {
            setForm(await platformService.updateWhatsapp({
                metaSignupEnabled: form.metaSignupEnabled,
                metaAppId: form.metaAppId?.trim() || null,
                metaWaConfigId: form.metaWaConfigId?.trim() || null,
                ...(secret.trim() ? { metaAppSecret: secret.trim() } : {}),
                ...(token.trim() ? { metaWebhookVerifyToken: token.trim() } : {}),
            }));
            setSecret('');
            setDirty(false);
            setChecks(null);
            toast.success('Configuración guardada.');
        } catch (err) { toast.error(errMsg(err, 'No se pudo guardar.')); }
        finally { setBusy(''); }
    };

    const check = async () => {
        setBusy('check');
        setChecks(null);
        try { setChecks((await platformService.checkWhatsapp()).checks); }
        catch (err) { toast.error(errMsg(err, 'No se pudo revisar.')); }
        finally { setBusy(''); }
    };

    const copy = async (text: string) => {
        try { await navigator.clipboard.writeText(text); toast.success('Copiado.'); }
        catch { toast.error('No se pudo copiar.'); }
    };

    return (
        <div className="max-w-3xl space-y-5">
            <div className={`${cardCls} space-y-5`}>
                <div>
                    <h2 className="text-lg font-semibold text-primary">App de Meta</h2>
                    <p className="text-sm text-neutral-500 dark:text-neutral-400">Se configura una sola vez para toda la plataforma. Cada negocio conecta su propio número y ve solo sus mensajes.</p>
                </div>
                {!form.secretsEncrypted && (
                    <p className="text-sm text-amber-700 dark:text-amber-300">Falta PAYMENT_SECRETS_KEY en el servidor: los secretos se guardarían sin encriptar.</p>
                )}
                <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                        <label className={labelCls}>ID de la app</label>
                        <input inputMode="numeric" value={form.metaAppId || ''} onChange={e => set({ metaAppId: e.target.value })} autoComplete="off" className={inputCls} />
                        <p className={hintCls}>Meta › tu app › Configuración de la app › Básica.</p>
                    </div>
                    <div>
                        <label className={labelCls}>Clave secreta de la app</label>
                        <SecretInput methodId="platform" field="metaAppSecret" value={secret} onChange={v => { setSecret(v); setDirty(true); }} hasSecret={form.hasAppSecret} revealEndpoint={REVEAL} />
                        <p className={hintCls}>En la misma pantalla de Meta, botón Mostrar.</p>
                    </div>
                    <div>
                        <label className={labelCls}>ID de configuración</label>
                        <input inputMode="numeric" value={form.metaWaConfigId || ''} onChange={e => set({ metaWaConfigId: e.target.value })} autoComplete="off" className={inputCls} />
                        <p className={hintCls}>Meta › Inicio de sesión con Facebook para empresas › Configuraciones.</p>
                    </div>
                    <div>
                        <label className={labelCls}>Token de verificación del webhook</label>
                        <SecretInput methodId="platform" field="metaWebhookVerifyToken" value={token} onChange={v => { setToken(v); setDirty(true); }} hasSecret={form.hasVerifyToken} revealEndpoint={REVEAL} />
                        <p className={hintCls}>
                            Es una clave inventada. <button type="button" onClick={() => { setToken(randomToken()); setDirty(true); }} className="text-primary font-semibold hover:underline">Generar</button>
                            {token && <> · <button type="button" onClick={() => copy(token)} className="text-primary font-semibold hover:underline">Copiar</button></>}
                        </p>
                    </div>
                </div>
                <label className="flex items-start gap-2 text-sm cursor-pointer border-t border-neutral-100 dark:border-neutral-700 pt-4">
                    <input type="checkbox" checked={form.metaSignupEnabled} disabled={!complete && !form.metaSignupEnabled} onChange={e => set({ metaSignupEnabled: e.target.checked })} className="h-4 w-4 mt-0.5" />
                    <span>
                        <span className="font-medium text-neutral-800 dark:text-neutral-100">Mostrar el botón «Conectar WhatsApp» a los negocios</span>
                        <span className="block text-neutral-500 dark:text-neutral-400">Enciéndelo cuando Meta haya aprobado la app. Si lo apagas, los negocios ya conectados siguen funcionando ({form.connected} ahora).</span>
                    </span>
                </label>
                <div className="flex justify-end">
                    <button onClick={save} disabled={!!busy} className={`${BUTTON_PRIMARY_SM_CLASSES} disabled:opacity-50`}>{busy === 'save' ? 'Guardando…' : 'Guardar'}</button>
                </div>
            </div>

            <div className={`${cardCls} space-y-4`}>
                <h2 className="text-lg font-semibold text-primary">Lo que hay que hacer en Meta</h2>
                <ol className="list-decimal ml-5 space-y-3 text-sm text-neutral-700 dark:text-neutral-300">
                    <li>Guarda primero los datos de arriba: Meta comprueba el token al configurar el webhook.</li>
                    <li>
                        En WhatsApp › Configuración › Webhook, pon el mismo token y esta dirección:
                        <span className="flex flex-wrap items-center gap-2 mt-1">
                            <span className={codeCls}>{form.webhookUrl}</span>
                            <button type="button" onClick={() => copy(form.webhookUrl)} className="text-xs text-primary font-semibold hover:underline">Copiar</button>
                        </span>
                    </li>
                    <li>Activa estos campos del webhook: <span className={codeCls}>{FIELDS.join(', ')}</span></li>
                    <li>En Inicio de sesión con Facebook para empresas › Configuración, activa el SDK de JavaScript y agrega <span className={codeCls}>{window.location.origin}</span> en los dominios permitidos y en las URI de redireccionamiento.</li>
                    <li>Confirma que la app sea proveedor de tecnología, pide acceso avanzado a <span className={codeCls}>whatsapp_business_management</span> y <span className={codeCls}>whatsapp_business_messaging</span>, y publícala.</li>
                </ol>
                <div className="space-y-2 border-t border-neutral-100 dark:border-neutral-700 pt-4">
                    <button onClick={check} disabled={!!busy || dirty} className={`${BUTTON_SECONDARY_SM_CLASSES} disabled:opacity-50`}>{busy === 'check' ? 'Revisando…' : 'Revisar con Meta'}</button>
                    {dirty && <p className={hintCls}>Guarda los cambios para poder revisarlos.</p>}
                    {checks?.map(c => (
                        <p key={c.message} className={`text-sm break-words ${c.ok ? 'text-green-700 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>{c.ok ? 'Correcto' : 'Pendiente'}: {c.message}</p>
                    ))}
                    {checks?.every(c => c.ok) && <p className={hintCls}>Esta revisión no incluye los dominios permitidos ni la aprobación de Meta (pasos 4 y 5).</p>}
                </div>
            </div>
        </div>
    );
};
