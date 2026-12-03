/**
 * "Mi portal de cliente" para el PERSONAL que también es cliente de algún negocio (mismo correo).
 * Vive en sessionStorage (solo esa pestaña). Mientras está activo, las llamadas al portal y al chat
 * llevan X-Portal-Self y el servidor trata la sesión como cuenta de cliente (solo baja permisos).
 */
const KEY = 'pazzi_portal_self';

export function isPortalSelf(): boolean {
  try { return sessionStorage.getItem(KEY) === '1'; } catch { return false; }
}

export function startPortalSelf() {
  try { sessionStorage.setItem(KEY, '1'); } catch { /* noop */ }
}

export function endPortalSelf() {
  try { sessionStorage.removeItem(KEY); } catch { /* noop */ }
}

/** Rutas del API que, en modo portal, se piden como cliente. */
export const PORTAL_SELF_PREFIXES = ['/portal/', '/chat'];
