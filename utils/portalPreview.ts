/**
 * Vista previa del portal (fase 7): el personal abre una pestaña que muestra el portal como lo ve
 * un cliente. Vive en sessionStorage (solo esa pestaña); las llamadas a /portal/* se desvían a
 * /portal-preview/:clientId/* (solo lectura, con la sesión del personal).
 */
const KEY = 'pazzi_portal_preview';

export function getPortalPreview(): { clientId: string } | null {
  try {
    const v = sessionStorage.getItem(KEY);
    const p = v ? JSON.parse(v) : null;
    return p && typeof p.clientId === 'string' ? p : null;
  } catch { return null; }
}

export function startPortalPreview(clientId: string) {
  try { sessionStorage.setItem(KEY, JSON.stringify({ clientId })); } catch { /* noop */ }
}

export function endPortalPreview() {
  try { sessionStorage.removeItem(KEY); } catch { /* noop */ }
}

/** Abre la vista previa en otra pestaña (la del personal sigue igual). */
export function openPortalPreview(clientId: string) {
  window.open(`/vista-cliente/${encodeURIComponent(clientId)}`, '_blank');
}
