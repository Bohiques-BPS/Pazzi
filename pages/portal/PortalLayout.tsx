import React, { createContext, Suspense, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { UserRole } from '../../types';
import { portalService, type PortalBusiness, type PortalMe } from '../../services/portal';
import { HomeIcon, DocumentTextIcon, DocumentArrowDownIcon, BriefcaseIcon, CalendarDaysIcon, UserCircleIcon, ArrowLeftOnRectangleIcon, XMarkIcon, FolderIcon, ClipboardDocumentListIcon, ShoppingCartIcon, CreditCardIcon } from '../../components/icons';
import { PortalNotificationsBell } from './PortalNotificationsBell';
import { getPortalPreview, endPortalPreview } from '../../utils/portalPreview';
import { isPortalSelf, endPortalSelf } from '../../utils/portalSelf';
import { SidebarToggleIcon } from '../../components/layout/SidebarToggleIcon';
import logo from '../../assets/logo.png';
import logoWhite from '../../assets/logo_white.png';

/**
 * Portal del cliente: mismo diseño del sistema (menú lateral + barra superior), con su propio menú. Una persona puede ser cliente de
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
  const showProjects = (preview || isPortalSelf() || currentUser?.role === UserRole.CLIENT_PROJECT) && (currentBusiness ? currentBusiness.projectsEnabled : businesses.some(b => b.projectsEnabled));
  // Secciones que el negocio deja ver (todas, si el negocio no dijo nada).
  const has = (k: keyof NonNullable<PortalBusiness['sections']>) => currentBusiness ? currentBusiness.sections?.[k] !== false : businesses.some(b => b.sections?.[k] !== false);

  const value = useMemo<PortalCtx>(() => ({
    me, loading, error, businesses, store: effectiveStore, setStore, currentBusiness, reload: load, preview,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [me, loading, error, effectiveStore, load, preview]);

  const closePreview = () => { endPortalPreview(); window.close(); window.location.replace('/'); };
  const selfMode = isPortalSelf();
  const backToSystem = () => { endPortalSelf(); window.close(); window.location.replace('/'); };
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem('pazzi_sidebar_collapsed') === '1'; } catch { return false; } });
  const toggleCollapsed = () => setCollapsed(c => { const n = !c; try { localStorage.setItem('pazzi_sidebar_collapsed', n ? '1' : '0'); } catch { /* noop */ } return n; });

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

  // Mismo diseño del sistema: menú lateral fijo (w-72) + barra superior de 65px.
  const navLinkCls = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2.5 py-2 px-3 rounded-lg transition-colors text-[15px] ${isActive
      ? 'bg-primary/10 dark:bg-primary/20 text-primary dark:text-teal-300 font-medium'
      : 'text-neutral-600 dark:text-neutral-300 font-medium hover:bg-neutral-100 dark:hover:bg-neutral-700/50 hover:text-neutral-800 dark:hover:text-neutral-100'}`;
  const iconCls = (isActive: boolean) => `w-[18px] h-[18px] flex-shrink-0 ${isActive ? '' : 'text-primary/80 dark:text-teal-300/90'}`;
  const desktopHidden = collapsed ? 'lg:-translate-x-full' : 'lg:translate-x-0';
  const banner = preview || selfMode;

  return (
    <Ctx.Provider value={value}>
      <div className="min-h-screen bg-neutral-100 dark:bg-neutral-900 text-neutral-800 dark:text-neutral-100">
        {/* Menú lateral */}
        {menuOpen && <div className="fixed inset-0 z-[25] bg-black/40 lg:hidden print:hidden" onClick={() => setMenuOpen(false)} aria-hidden="true" />}
        <aside className={`pz-sidebar print:hidden bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 w-72 px-3 pb-5 fixed left-0 top-0 bottom-0 h-screen overflow-y-auto transform ${menuOpen ? 'translate-x-0' : '-translate-x-full'} ${desktopHidden} transition-transform duration-200 ease-in-out z-30 shadow-lg border-r border-neutral-200 dark:border-neutral-700`}>
          <div className="flex items-center gap-2 h-[65px] px-1 mb-2 border-b border-neutral-200 dark:border-neutral-700">
            {currentBusiness?.logoUrl ? (
              <img src={currentBusiness.logoUrl} alt={currentBusiness.name} className="h-9 max-w-[150px] object-contain" />
            ) : (
              <>
                <img src={logo} alt="ppazi" className="h-7 sm:h-9 dark:hidden" />
                <img src={logoWhite} alt="ppazi" className="h-7 sm:h-9 hidden dark:block" />
              </>
            )}
            <button type="button" onClick={() => setMenuOpen(false)} className="lg:hidden ml-auto p-2 rounded-md text-neutral-500 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-700" aria-label="Cerrar menú" title="Cerrar menú">
              <XMarkIcon className="w-5 h-5" />
            </button>
          </div>
          <div className="px-2 pt-1 pb-3 mb-2 border-b border-neutral-200 dark:border-neutral-700">
            <p className="text-base font-bold text-primary tracking-tight">Portal de clientes</p>
            {currentBusiness && <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate" translate="no">{currentBusiness.name}</p>}
          </div>
          {businesses.length > 1 && (
            <div className="px-1 mb-3">
              <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1 px-1">Negocio</label>
              <select
                value={effectiveStore || 'all'}
                onChange={e => setStore(e.target.value === 'all' ? null : e.target.value)}
                className="w-full h-9 px-2 text-sm rounded-md border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900"
                aria-label="Negocio"
              >
                <option value="all">Todos los negocios</option>
                {businesses.map(b => <option key={b.storeOwnerId} value={b.storeOwnerId}>{b.name}</option>)}
              </select>
            </div>
          )}
          <nav className="space-y-0.5">
            {links.map(l => (
              <NavLink key={l.to} to={l.to} end={(l as any).end} className={navLinkCls} onClick={() => setMenuOpen(false)}>
                {({ isActive }) => (<><l.icon className={iconCls(isActive)} /><span className="truncate">{l.label}</span></>)}
              </NavLink>
            ))}
          </nav>
        </aside>

        {/* Barra superior */}
        <header className={`print:hidden bg-white dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 shadow-md fixed right-0 top-0 z-20 border-b border-neutral-200 dark:border-neutral-700 h-[65px] transition-[left] duration-200 ease-in-out left-0 ${collapsed ? '' : 'lg:left-72'}`}>
          <div className="flex items-center gap-2 h-full px-2 sm:px-4">
            <button type="button" onClick={() => setMenuOpen(o => !o)} className="p-1.5 sm:p-2 rounded hover:bg-neutral-100 dark:hover:bg-neutral-700 lg:hidden" aria-label="Menú">
              <svg className="w-5 h-5 sm:w-6 sm:h-6 text-slate-600 dark:text-slate-300" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" /></svg>
            </button>
            <button type="button" onClick={toggleCollapsed} className="p-1.5 sm:p-2 rounded hover:bg-neutral-100 dark:hover:bg-neutral-700 hidden lg:inline-flex transition-transform duration-150 active:scale-90 hover:text-primary" aria-label={collapsed ? 'Mostrar menú' : 'Ocultar menú'} title={collapsed ? 'Mostrar menú' : 'Ocultar menú'}>
              <SidebarToggleIcon collapsed={collapsed} className="w-5 h-5 sm:w-6 sm:h-6 text-slate-600 dark:text-slate-300" />
            </button>
            {banner ? (
              <div className="min-w-0 flex items-center gap-2 px-3 py-1.5 rounded-md bg-amber-100 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200 text-sm">
                <span className="truncate">{preview
                  ? <><strong>Vista previa:</strong> así ve el portal <span translate="no">{name || 'este cliente'}</span>. Solo lectura.</>
                  : <><strong>Tu portal de cliente.</strong> <span className="hidden md:inline">Lo que ves aquí es lo tuyo como cliente.</span></>}</span>
                <button type="button" onClick={preview ? closePreview : backToSystem} className="shrink-0 px-2 py-0.5 rounded bg-amber-900/10 hover:bg-amber-900/20 font-medium">
                  {preview ? 'Cerrar vista previa' : 'Volver al sistema'}
                </button>
              </div>
            ) : (
              <p className="min-w-0 truncate text-sm font-semibold hidden sm:block" translate="no">{currentBusiness ? currentBusiness.name : 'Portal de clientes'}</p>
            )}
            <div className="flex-1 min-w-0" />
            {!preview && <NavLink to="/portal/perfil" title="Mi perfil" className={({ isActive }) => `hidden md:flex items-center gap-1.5 px-2 py-1.5 rounded-md text-sm hover:bg-neutral-100 dark:hover:bg-neutral-700 ${isActive ? 'text-primary' : 'text-neutral-600 dark:text-neutral-300'}`}>
              <UserCircleIcon className="w-6 h-6 shrink-0" /><span className="hidden lg:block truncate max-w-[180px]" translate="no">{name}</span>
            </NavLink>}
            {!preview && <PortalNotificationsBell />}
            {!preview && !selfMode && <button type="button" onClick={doLogout} className="p-2 rounded-md text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-700" title="Cerrar sesión" aria-label="Cerrar sesión">
              <ArrowLeftOnRectangleIcon className="w-5 h-5" />
            </button>}
          </div>
        </header>

        <main className={`min-w-0 mt-[65px] min-h-[calc(100vh-65px)] p-4 sm:p-6 transition-[margin] duration-200 ease-in-out print:m-0 print:p-0 ${collapsed ? '' : 'lg:ml-72'}`}>
          <div className="max-w-6xl mx-auto">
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
          </div>
        </main>
      </div>
    </Ctx.Provider>
  );
};
