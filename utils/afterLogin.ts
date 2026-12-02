/**
 * Página a la que volver después de iniciar sesión (p. ej. la aprobación del conector de Claude).
 * Solo se aceptan rutas internas conocidas, para no abrir una redirección a cualquier sitio.
 */
const KEY = 'pazzi_after_login';
const ALLOWED = /^\/conectar-ia(\?|$)/;

export function setAfterLogin(path: string) {
  if (!ALLOWED.test(path)) return;
  try { sessionStorage.setItem(KEY, path); } catch { /* noop */ }
}

export function peekAfterLogin(): string | null {
  try { const v = sessionStorage.getItem(KEY); return v && ALLOWED.test(v) ? v : null; } catch { return null; }
}

export function takeAfterLogin(): string | null {
  const v = peekAfterLogin();
  try { sessionStorage.removeItem(KEY); } catch { /* noop */ }
  return v;
}
