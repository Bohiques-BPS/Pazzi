/**
 * Ventana de Meta para conectar WhatsApp (Embedded Signup). Solo obtiene el código y los IDs: el canje
 * por el token se hace en el servidor.
 */
export interface MetaSignupConfig { appId: string; configId: string; graphVersion: string }
export interface MetaSignupResult { code: string; wabaId?: string; phoneNumberId?: string }

let sdk: Promise<any> | null = null;

/** Carga el SDK de Facebook (una vez). Hay que llamarlo ANTES del clic: si no, el navegador bloquea la ventana. */
export function loadMetaSdk(cfg: MetaSignupConfig): Promise<any> {
    if (!sdk) {
        sdk = new Promise((resolve, reject) => {
            const w = window as any;
            const s = document.createElement('script');
            s.src = 'https://connect.facebook.net/es_LA/sdk.js';
            s.async = true;
            s.crossOrigin = 'anonymous';
            s.onload = () => {
                if (!w.FB) { reject(new Error('sdk')); return; }
                w.FB.init({ appId: cfg.appId, autoLogAppEvents: false, xfbml: false, version: cfg.graphVersion });
                resolve(w.FB);
            };
            s.onerror = () => reject(new Error('sdk'));
            document.head.appendChild(s);
        });
        sdk.catch(() => { sdk = null; }); // permite reintentar
    }
    return sdk;
}

const isMeta = (origin: string) => {
    try { const u = new URL(origin); return u.protocol === 'https:' && (u.hostname === 'facebook.com' || u.hostname.endsWith('.facebook.com')); }
    catch { return false; }
};

/** Abre la ventana. Llamar directamente desde el clic. Devuelve null si la persona la cierra o cancela. */
export function openMetaSignup(FB: any, cfg: MetaSignupConfig): Promise<MetaSignupResult | null> {
    return new Promise((resolve, reject) => {
        let ids: { wabaId?: string; phoneNumberId?: string } | null = null;
        let failure = '';
        const onMessage = (e: MessageEvent) => {
            if (!isMeta(e.origin)) return;
            let msg: any;
            try { msg = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch { return; }
            if (msg?.type !== 'WA_EMBEDDED_SIGNUP') return;
            if (String(msg.event || '').startsWith('FINISH')) ids = { wabaId: msg.data?.waba_id, phoneNumberId: msg.data?.phone_number_id };
            else if (msg.event === 'ERROR' || msg.data?.error_message) failure = msg.data?.error_message || 'Meta no pudo completar la conexión.';
        };
        window.addEventListener('message', onMessage);
        const finish = (code?: string) => {
            window.removeEventListener('message', onMessage);
            if (code) resolve({ code, ...(ids || {}) });
            else if (failure) reject(new Error(failure));
            else resolve(null);
        };
        FB.login((r: any) => {
            const code = r?.authResponse?.code;
            // Los IDs llegan por otro canal, a veces un instante después del código.
            if (code && !ids) setTimeout(() => finish(code), 1200);
            else finish(code);
        }, {
            config_id: cfg.configId,
            response_type: 'code',
            override_default_response_type: true,
            // Coexistencia: permite conectar un número que ya se usa en la app WhatsApp Business del celular.
            extras: { setup: {}, featureType: 'whatsapp_business_app_onboarding', sessionInfoVersion: '3' },
        });
    });
}
