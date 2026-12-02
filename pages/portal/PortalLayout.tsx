import React, { createContext, Suspense, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { UserRole } from '../../types';
import { portalService, type PortalBusiness, type PortalMe } from '../../services/portal';
import { HomeIcon, DocumentTextIcon, DocumentArrowDownIcon, BriefcaseIcon, CalendarDaysIcon, UserCircleIcon, ArrowLeftOnRectangleIcon, XMarkIcon, FolderIcon, ClipboardDocumentListIcon, ShoppingCartIcon, CreditCardIcon } from '../../components/icons';
import { PortalNotificationsBell } from './PortalNotificationsBell';
import { getPortalPreview, endPortalPreview } from '../../utils/portalPreview';
import logo from '../../assets/logo.png';
import logoWhite from '../../assets/logo_white.png';

/**
 * Portal del cliente: diseño propio (sin el menú del personal). Una persona puede ser cliente de
 * varios negocios: el selector de arriba filtra todo el portal ("Todos" o uno).
 */
interface PortalCtx {
  me: PortalMe | null;
  loading: boolean;
  error: string | null;
  businesses: PortalBusiness[];
  /** storeOwnerId elegido, o null = todos. */
  store: string | null;
  setStore: (s: string | null) => void;
  currentBusiness: PortalBusiness | null;
  reload: () => void;
  /** Vista previa del personal: solo lectura. */
  preview: boolean;
}
const Ctx = createContext<PortalCtx | null>(null);
export const usePortal = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('usePortal fuera del portal');
  return c;
};

const STORE_KEY = 'pazzi_portal_store';

/** Cuenta sin correo confirmado: no se muestra ningún dato hasta que abra el enlace. */
const VerifyEmailCard: React.FC<{ email: string; onRecheck: () => void }> = ({ email, onRecheck }) => {
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const send = async () => {
    setSending(true); setMsg(null);
    try {
      const r = await portalService.sendVerifyEmail();
      if (r.alreadyVerified) { onRecheck(); return; }
      setSent(true);
    } catch (e: any) { setMsg(e?.message || 'No se pudo enviar el enlace'); }
    finally { setSending(false); }
  };
  return (
    <div className="bg-white dark:bg-neutral-800 rounded-lg shadow p-8 text-center space-y-3 max-w-lg mx-auto">
      <p className="text-lg font-semibold">Confirma tu correo</p>
      <p className="text-sm text-neutral-600 dark:text-neutral-300">
        Para proteger tus datos, confirma que <strong translate="no">{email}</strong> es tuyo. Te enviaremos un enlace; al abrirlo verás tus facturas, cotizaciones y proyectos.
      </p>
      {sent
        ? <p className="text-sm text-green-700 dark:text-green-400">Listo. Revisa tu correo (y la carpeta de spam) y abre el enlace.</p>
        : <button type="button" onClick={send} disabled={sending} className="px-4 py-2 rounded-md bg-primary text-white font-medium disabled:opacity-50">{sending ? 'Enviando…' : 'Enviarme el enlace'}</button>}
      {msg && <p className="text-sm text-red-600">{msg}</p>}
      <p><button type="button" onClick={onRecheck} className="text-sm text-primary underline">Ya lo confirmé</button></p>
    </div>
  );
};

export const PortalLayout: React.FC = () => {
  const { currentUser, logout } = useAuth();
  const navigate = useNavigate();
  const [me, setMe] = useState<PortalMe | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [store, setStoreState] = useState<string | null>(() => { try { return localStorage.getItem(STORE_KEY) || null; } catch { return null; } });
  const [menuOpen, setMenuOpen] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    portalService.me()
      .then(setMe)
      .catch((e: any) => setError(e?.message || 'No se pudo cargar tu portal'))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => { load(); }, [load]);

  const businesses = me?.businesses || [];
  // Si el negocio guardado ya no está (le quitaron el acceso), volver a "Todos".
  const effectiveStore = store && businesses.some(b => b.storeOwnerId === store) ? store : (businesses.length === 1 ? businesses[0].storeOwnerId : null);
  const setStore = (s: string | null) => {
    setStoreState(s);
    try { if (s) localStorage.setItem(STORE_KEY, s); else localStorage.removeItem(STORE_KEY); } catch { /* noop */ }
  };
  const currentBusiness = businesses.find(b => b.storeOwnerId === effectiveStore) || null;
  const preview = !!getPortalPreview();
  const showProjects = (preview || currentUser?.role === UserRole.CLIENT_PROJECT) && (currentBusiness ? currentBusiness.projectsEnabled : businesses.some(b => b.projectsEnabled));
  // Secciones que el negocio deja ver (todas, si el negocio no dijo nada).
  const has = (k: keyof NonNullable<PortalBusiness['sections']>) => currentBusiness ? currentBusiness.sections?.[k] !== false : businesses.some(b => b.sections?.[k] !== false);

  const value = useMemo<PortalCtx>(() => ({
    me, loading, error, businesses, store: effectiveStore, setStore, currentBusiness, reload: load, preview,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [me, loading, error, effectiveStore, load, preview]);

  const closePreview = () => { endPortalPreview(); window.close(); window.location.replace('/'); };

  const links = [
    { to: '/portal', label: 'Inicio', icon: HomeIcon, end: true },
    { to: '/portal/facturas', label: 'Facturas', icon: DocumentTextIcon },
    { to: '/portal/estado-de-cuenta', label: 'Estado de cuenta', icon: DocumentArrowDownIcon },
    ...(has('purchases') ? [{ to: '/portal/compras', label: 'Mis compras', icon: ShoppingCartIcon }] : []),
    ...(has('estimates') ? [{ to: '/portal/cotizaciones', label: 'Cotizaciones', icon: ClipboardDocumentListIcon }] : []),
    ...(has('documents') ? [{ to: '/portal/documentos', label: 'Documentos', icon: FolderIcon }] : []),
    ...(showProjects ? [
      { to: '/portal/proyectos', label: 'Proyectos', icon: BriefcaseIcon },
      { to: '/portal/calendario', label: 'Calendario', icon: CalendarDaysIcon },
    ] : []),
    ...(has('account') ? [{ to: '/portal/cuenta', label: 'Mi cuenta', icon: CreditCardIcon }] : []),
    ...(preview ? [] : [{ to: '/portal/perfil', label: 'Mi perfil', icon: UserCircleIcon }]),
  ];

  const doLogout = async () => { await logout(); navigate('/login', { replace: true }); };
  const name = me?.user ? `${me.user.name || ''} ${me.user.lastName || ''}`.trim() : (currentUser?.name || '');

  const navLinkCls = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2 px-3 py-2 rounded-md text-sm font-medium whitespace-nowrap transition-colors ${isActive
      ? 'bg-primary/10 text-primary dark:bg-primary/20'
      : 'text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-700'}`;

  return (
    <Ctx.Provider value={value}>
      <div className="min-h-screen bg-neutral-100 dark:bg-neutral-900 text-neutral-800 dark:text-neutral-100">
        {preview && (
          <div className="print:hidden bg-amber-400 text-amber-950 text-sm">
            <div className="max-w-6xl mx-auto px-4 py-2 flex flex-wrap items-center justify-between gap-2">
              <span><strong>Vista previa:</strong> así ve el portal <span translate="no">{name || 'este cliente'}</span> en tu negocio. Solo lectura.</span>
              <button type="button" onClick={closePreview} className="px-3 py-1 rounded-md bg-amber-950/10 hover:bg-amber-950/20 font-medium">Cerrar vista previa</button>
            </div>
          </div>
        )}
        <header className="print:hidden sticky top-0 z-30 bg-white dark:bg-neutral-800 border-b border-neutral-200 dark:border-neutral-700 shadow-sm">
          <div className="max-w-6xl mx-auto px-4 h-16 flex items-center gap-3">
            <button type="button" className="md:hidden p-2 -ml-2 rounded-md hover:bg-neutral-100 dark:hover:bg-neutral-700" onClick={() => setMenuOpen(o => !o)} aria-label="Menú">
              {menuOpen ? <XMarkIcon className="w-6 h-6" /> : (
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" /></svg>
              )}
            </button>
            {currentBusiness?.logoUrl ? (
              <img src={currentBusiness.logoUrl} alt={currentBusiness.name} className="h-9 max-w-[140px] object-contain" />
            ) : (
              <>
                <img src={logo} alt="ppazi" className="h-7 dark:hidden" />
                <img src={logoWhite} alt="ppazi" className="h-7 hidden dark:block" />
              </>
            )}
            <div className="min-w-0 hidden sm:block">
              <p className="text-sm font-semibold truncate">{currentBusiness ? currentBusiness.name : 'Portal de clientes'}</p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">Portal de clientes</p>
            </div>
            <div className="flex-1 min-w-0" />
            {businesses.length > 1 && (
              <select
                value={effectiveStore || 'all'}
                onChange={e => setStore(e.target.value === 'all' ? null : e.target.value)}
                className="h-9 w-32 min-w-0 sm:w-auto sm:max-w-[240px] px-2 text-sm rounded-md border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900"
                aria-label="Negocio"
              >
                <option value="all">Todos los negocios</option>
                {businesses.map(b => <option key={b.storeOwnerId} value={b.storeOwnerId}>{b.name}</option>)}
              </select>
            )}
            {preview ? <span className="hidden lg:block text-sm text-neutral-600 dark:text-neutral-300 truncate max-w-[180px]" translate="no">{name}</span> : <NavLink to="/portal/perfil" title="Mi perfil" className={({ isActive }) => `hidden md:flex items-center gap-1.5 px-2 py-1.5 rounded-md text-sm hover:bg-neutral-100 dark:hover:bg-neutral-700 ${isActive ? 'text-primary' : 'text-neutral-600 dark:text-neutral-300'}`}>
              <UserCircleIcon className="w-5 h-5 shrink-0" /><span className="hidden lg:block truncate max-w-[180px]" translate="no">{name}</span>
            </NavLink>}
            {!preview && <PortalNotificationsBell />}
            {!preview && <button type="button" onClick={doLogout} className="p-2 rounded-md text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-700" title="Cerrar sesión" aria-label="Cerrar sesión">
              <ArrowLeftOnRectangleIcon className="w-5 h-5" />
            </button>}
          </div>
          <nav className="max-w-6xl mx-auto px-4 hidden md:flex flex-wrap gap-1 pb-2">
            {links.filter(l => l.to !== '/portal/perfil').map(l => (
              <NavLink key={l.to} to={l.to} end={(l as any).end} className={navLinkCls}>
                <l.icon className="w-4 h-4" /> {l.label}
              </NavLink>
            ))}
          </nav>
          {menuOpen && (
            <nav className="md:hidden border-t border-neutral-200 dark:border-neutral-700 px-4 py-2 space-y-1">
              {links.map(l => (
                <NavLink key={l.to} to={l.to} end={(l as any).end} className={navLinkCls} onClick={() => setMenuOpen(false)}>
                  <l.icon className="w-5 h-5" /> {l.label}
                </NavLink>
              ))}
            </nav>
          )}
        </header>
        <main className="max-w-6xl mx-auto px-4 py-6">
          {loading && !me ? (
            <p className="text-center text-neutral-500 py-16">Cargando…</p>
          ) : error ? (
            <div className="text-center py-16 space-y-3">
              <p className="text-red-600">{error}</p>
              <button type="button" onClick={load} className="text-primary underline">Reintentar</button>
            </div>
          ) : me?.emailVerified === false ? (
            <VerifyEmailCard email={me.user?.email || ''} onRecheck={load} />
          ) : businesses.length === 0 ? (
            <div className="bg-white dark:bg-neutral-800 rounded-lg shadow p-8 text-center space-y-2">
              <p className="text-lg font-semibold">Aún no tienes acceso a ningún negocio</p>
              <p className="text-sm text-neutral-500 dark:text-neutral-400">Si crees que es un error, comunícate con el negocio que te invitó.</p>
            </div>
          ) : (
            <Suspense fallback={<p className="text-center text-neutral-500 py-16">Cargando…</p>}><Outlet /></Suspense>
          )}
        </main>
      </div>
    </Ctx.Provider>
  );
};
