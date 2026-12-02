import {
  Bell, Box, Boxes, ChartNoAxesCombined, ChevronDown, ClipboardList,
  FileBarChart2, HardDrive, LayoutDashboard, LogOut, Monitor, ReceiptText, Settings, Ticket, Users,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { api, ApiError, Choice, errorText, queryPath, User } from './api';
import { BrowserSession, consumeReloadGuard, trackBrowserSession } from './browser-session';
import { WorkspaceContext } from './context';
import { labels } from './format';
import { Brand, Message, Modal, NewButton } from './ui';
import { Login } from './login';
import { LoanDueAlert } from './loan-due-alert';

const DashboardPage = lazy(() => import('./dashboard').then(module => ({ default: module.DashboardPage })));
const AssetsPage = lazy(() => import('./inventory').then(module => ({ default: module.AssetsPage })));
const LoansPage = lazy(() => import('./loans').then(module => ({ default: module.LoansPage })));
const SupportTicketsPage = lazy(() => import('./support').then(module => ({ default: module.SupportTicketsPage })));
const SupplyTicketsPage = lazy(() => import('./support').then(module => ({ default: module.SupplyTicketsPage })));
const TicketEditor = lazy(() => import('./support').then(module => ({ default: module.TicketEditor })));
const CostsPage = lazy(() => import('./costs').then(module => ({ default: module.CostsPage })));
const WarehousePage = lazy(() => import('./warehouse').then(module => ({ default: module.WarehousePage })));
const FixedAssetsPage = lazy(() => import('./catalog').then(module => ({ default: module.FixedAssetsPage })));
const SettingsPage = lazy(() => import('./settings').then(module => ({ default: module.SettingsPage })));
const WarehouseSettingsPage = lazy(() => import('./settings').then(module => ({ default: module.WarehouseSettingsPage })));
const UserSettingsPage = lazy(() => import('./settings').then(module => ({ default: module.UserSettingsPage })));
const ReportsPage = lazy(() => import('./reports').then(module => ({ default: module.ReportsPage })));
const PortalPage = lazy(() => import('./portal').then(module => ({ default: module.PortalPage })));
const NotificationsPage = lazy(() => import('./notifications').then(module => ({ default: module.NotificationsPage })));

const pages = [
  { id: 'panel', title: 'Panel de inventario', label: 'Panel general', icon: LayoutDashboard, group: 'general',
    description: 'Consulta el estado de los equipos, los tickets y las alertas de operación.', View: DashboardPage },
  { id: 'inventario', title: 'Inventario', label: 'Inventario', icon: HardDrive, group: 'gestion',
    description: 'Consulta los equipos, sus fichas y su historial.', View: AssetsPage },
  { id: 'prestamos', title: 'Préstamos', label: 'Préstamos', icon: ClipboardList, group: 'control',
    description: 'Controla la entrega de equipos y registra sus devoluciones.', View: LoansPage },
  { id: 'tickets', title: 'Tickets de soporte', label: 'Tickets de soporte', icon: Ticket, group: 'tickets',
    description: 'Atiende solicitudes de asistencia técnica y reparación de equipos.', View: SupportTicketsPage, ticketKind: 'support' as const },
  { id: 'tickets-suministros', title: 'Tickets de suministros', label: 'Tickets de suministros', icon: Box, group: 'tickets',
    description: 'Atiende solicitudes de cambios y recargas de consumibles.', View: SupplyTicketsPage, ticketKind: 'supply' as const },
  { id: 'bodegas', title: 'Bodega', label: 'Bodega', icon: Boxes, group: 'gestion',
    description: 'Consulta los equipos almacenados, las existencias de suministros y sus movimientos.', View: WarehousePage },
  { id: 'costos', title: 'Costos', label: 'Costos', icon: ReceiptText, group: 'control',
    description: 'Registra gastos por reparaciones, cambios y otros conceptos.', View: CostsPage },
  { id: 'activos-fijos', title: 'Activos Fijos', label: 'Activos Fijos', icon: Box, group: 'gestion',
    description: 'Consulta el catálogo patrimonial y sus vínculos con el inventario TIC.', View: FixedAssetsPage },
  { id: 'reportes', title: 'Reportes', label: 'Reportes', icon: FileBarChart2, group: 'control',
    description: 'Consulta los registros del hospital y descarga los resultados para trabajar en una hoja de cálculo.', View: ReportsPage },
  { id: 'configuracion', title: 'Configuración', label: 'Áreas', icon: LayoutDashboard, group: 'configuracion',
    description: 'Administra las áreas, las bodegas y los perfiles de usuario.', View: SettingsPage },
  { id: 'configuracion-bodegas', title: 'Configuración', label: 'Bodegas', icon: Boxes, group: 'configuracion',
    description: 'Administra las áreas, las bodegas y los perfiles de usuario.', View: WarehouseSettingsPage },
  { id: 'configuracion-usuarios', title: 'Configuración', label: 'Usuarios', icon: Users, group: 'configuracion',
    description: 'Administra las áreas, las bodegas y los perfiles de usuario.', View: UserSettingsPage },
  { id: 'solicitudes', title: 'Mis solicitudes', label: 'Mis solicitudes', icon: Ticket, group: 'general',
    description: 'Consulta las solicitudes activas de tu área y conversa con TIC sobre las que abriste.',
    View: PortalPage, portal: true },
  { id: 'notificaciones', title: 'Notificaciones', label: 'Notificaciones', icon: Bell, group: 'general',
    description: 'Consulta las novedades de tus tickets y conversaciones.',
    View: NotificationsPage, notifications: true },
];
const navigationGroups = [
  { id: 'gestion', label: 'Gestión', icon: Monitor },
  { id: 'tickets', label: 'Tickets', icon: Ticket },
  { id: 'control', label: 'Control', icon: ChartNoAxesCombined },
  { id: 'configuracion', label: 'Configuración', icon: Settings },
];
const getRoute = () => window.location.hash.slice(1) || 'panel';
type UnreadSummary = { count: number; latest_id: string | null; new_count: number };

function NotificationActions({ refresh, announce }: { refresh: () => void; announce: (message: string) => void }) {
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState('');

  async function clearCompleted() {
    setClearing(true);
    setError('');
    try {
      const { cleared } = await api<{ cleared: number }>('/notifications/clear-completed', { method: 'POST' });
      refresh();
      announce(cleared === 0 ? 'No hay avisos de tickets resueltos o cerrados para limpiar.' :
        cleared === 1 ? 'Se retiró 1 aviso de tu bandeja.' : `Se retiraron ${cleared} avisos de tu bandeja.`);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setClearing(false);
    }
  }

  return <>
    <button type="button" className="button" onClick={clearCompleted} disabled={clearing}>
      {clearing ? 'Limpiando…' : 'Limpiar resueltas y cerradas'}
    </button>
    <button type="button" className="button" onClick={refresh} disabled={clearing}>Actualizar</button>
    {error && <Message>{error}</Message>}
  </>;
}

function TicketNotice({ count, close }: { count: number; close: () => void }) {
  return <Modal title="Novedades de tickets" close={close}>
    <p>{count === 1 ? 'Llegó una notificación de ticket.' : `Llegaron ${count} notificaciones de tickets.`}</p>
    <div className="form-actions ticket-notice-actions">
      <button type="button" className="button" onClick={close}>Cerrar</button>
      <a className="button primary" href="#notificaciones" onClick={close}>Ver notificaciones</a>
    </div>
  </Modal>;
}

function PrimaryNavigation({ available, current }: { available: typeof pages; current: typeof pages[number] }) {
  const [openGroup, setOpenGroup] = useState<string>();
  const navigation = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!openGroup) return;
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !navigation.current?.contains(event.target)) setOpenGroup(undefined);
    }
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [openGroup]);

  return <nav className="app-navigation" ref={navigation} aria-label="Navegación principal"
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpenGroup(undefined); }}
    onKeyDown={event => {
      if (event.key !== 'Escape' || !openGroup) return;
      event.currentTarget.querySelector<HTMLButtonElement>('[aria-expanded="true"]')?.focus();
      setOpenGroup(undefined);
    }}>
    <div className="app-nav-inner">
      {available.filter(item => item.group === 'general' && !item.notifications).map(item =>
        <a className="nav-tab" key={item.id} href={`#${item.id}`} aria-current={current.id === item.id ? 'page' : undefined}
          onClick={() => setOpenGroup(undefined)}><item.icon size={18} aria-hidden="true" />{item.label}</a>)}
      {navigationGroups.map(group => {
        const items = available.filter(item => item.group === group.id);
        if (!items.length) return null;
        const expanded = openGroup === group.id;
        const linksId = `nav-${group.id}`;
        return <div className="nav-group" key={group.id}>
          <button type="button" className="nav-tab nav-toggle" data-active={current.group === group.id || undefined}
            aria-expanded={expanded} aria-controls={linksId}
            onClick={() => setOpenGroup(expanded ? undefined : group.id)}>
            <group.icon size={18} aria-hidden="true" />{group.label}<ChevronDown size={14} aria-hidden="true" />
          </button>
          <div className="nav-submenu" id={linksId} hidden={!expanded}>
            {items.map(item => <a key={item.id} href={`#${item.id}`} aria-current={current.id === item.id ? 'page' : undefined}
              onClick={() => setOpenGroup(undefined)}><item.icon size={17} aria-hidden="true" />{item.label}</a>)}
          </div>
        </div>;
      })}
    </div>
  </nav>;
}

function Shell({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [route, setRoute] = useState(getRoute);
  const [selectedArea, setArea] = useState<Choice | null>(null);
  const area = String(selectedArea?.id ?? '');
  const [version, setVersion] = useState(0);
  const [notice, setNotice] = useState('');
  const [logoutError, setLogoutError] = useState('');
  const [headerActions, setHeaderActions] = useState<HTMLDivElement | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [unread, setUnread] = useState({ count: 0, revision: 0 });
  const [notificationRefresh, setNotificationRefresh] = useState(0);
  const unreadCursor = useRef<string | null>(null);
  const [ticketNotice, setTicketNotice] = useState(0);
  const [creatingTicket, setCreatingTicket] = useState(false);
  const isAdmin = user.role === 'admin';
  const firstInboxCheck = useRef(!isAdmin && !window.location.hash);
  const [openingInbox, setOpeningInbox] = useState(firstInboxCheck.current);
  const refreshNotifications = () => setNotificationRefresh(count => count + 1);
  const available = pages.filter(item => item.notifications || (isAdmin ? !item.portal : item.portal));
  const page = available.find(item => item.id === route) ?? available[0];
  const View = page.View;
  useEffect(() => {
    const change = () => { setRoute(getRoute()); setCreatingTicket(false); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(''), 4500);
    return () => window.clearTimeout(timeout);
  }, [notice, version]);
  useEffect(() => { document.title = `${page.title} · Hospital Verdi Cevallos`; }, [page.title]);
  useEffect(() => {
    let controller: AbortController | undefined;
    let active = true;
    function poll() {
      if (!active || (document.hidden && !firstInboxCheck.current) || controller) return;
      const request = new AbortController();
      controller = request;
      const previousCursor = unreadCursor.current;
      const path = queryPath('/notifications/unread', { after: previousCursor });
      void api<UnreadSummary>(path, { signal: request.signal }).then(({ count, latest_id, new_count }) => {
        if (request.signal.aborted) return;
        const previousId = previousCursor ?? '0';
        unreadCursor.current = latest_id && BigInt(latest_id) > BigInt(previousId) ? latest_id : previousId;
        const arrived = previousCursor === null ? 0 : new_count;
        if (arrived) setTicketNotice(current => current + arrived);
        setUnread(previous => previous.count === count && !arrived ? previous : { count, revision: previous.revision + 1 });
        if (firstInboxCheck.current && count > 0 && !window.location.hash) {
          window.history.replaceState(null, '', '#notificaciones');
          setRoute('notificaciones');
        }
      }).catch(() => { /* The inbox exposes connection errors when opened. */ }).finally(() => {
        if (controller === request) controller = undefined;
        if (!request.signal.aborted && firstInboxCheck.current) {
          firstInboxCheck.current = false;
          setOpeningInbox(false);
        }
      });
    }
    queueMicrotask(poll);
    const timer = window.setInterval(poll, 15000);
    document.addEventListener('visibilitychange', poll);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', poll);
      controller?.abort();
    };
  }, [notificationRefresh, version]);

  async function logout() {
    setLogoutError('');
    setLeaving(true);
    try { await api('/auth/logout', { method: 'POST' }); onLogout(); }
    catch (error) { setLogoutError(errorText(error)); }
    finally { setLeaving(false); }
  }

  if (openingInbox) return <p className="loading startup" role="status">Comprobando notificaciones…</p>;

  return <div className="app-shell">
    <a className="skip-link" href="#contenido" onClick={event => {
      event.preventDefault(); document.getElementById('contenido')?.focus();
    }}>Ir al contenido</a>
    <header className="app-header">
      <div className="topbar"><div className="topbar-inner">
        <div className="header-brand">
          <Brand />
          <strong>Hospital Provincial Dr. Verdi Cevallos Balda</strong>
        </div>
        <div className="header-tools">
          <a className="icon-button notifications-link" href="#notificaciones"
            aria-current={page.notifications ? 'page' : undefined}
            aria-label={unread.count ? `Notificaciones, ${unread.count} sin leer` : 'Notificaciones'} title="Notificaciones">
            <Bell size={20} aria-hidden="true" />
            {unread.count > 0 && <span className="notification-count" aria-hidden="true">{unread.count > 99 ? '99+' : unread.count}</span>}
          </a>
          <div className="profile"><span className="avatar" aria-hidden="true">{user.name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase()}</span>
            <div className="profile-name"><strong>{user.name}</strong><small>{labels[user.role]}</small></div>
            <button type="button" className="icon-button" onClick={logout} disabled={leaving} aria-label="Cerrar sesión" title="Cerrar sesión"><LogOut size={18} /></button>
          </div>
        </div>
      </div></div>
      <PrimaryNavigation available={available} current={page} />
    </header>
    <main id="contenido" tabIndex={-1} className="main">
      <div className="page-header page-header-with-action">
        <div><h1>{page.title}</h1><p>{page.description}</p></div>
        <div className="page-header-actions" ref={setHeaderActions}>
          {page.notifications && <NotificationActions refresh={refreshNotifications} announce={setNotice} />}
          {page.ticketKind && <NewButton onClick={() => setCreatingTicket(true)}>Crear ticket</NewButton>}
        </div>
      </div>
      {logoutError && <Message>{logoutError}</Message>}
      <WorkspaceContext.Provider value={{ user, area, selectedArea, setSelectedArea: setArea, version, headerActions,
        notifications: { revision: unread.revision + notificationRefresh, refresh: refreshNotifications },
        saved: message => { setNotice(message); setVersion(current => current + 1); },
      }}>
        <Suspense key={page.id} fallback={<p className="loading" role="status">Cargando sección…</p>}>
          <View />
          {creatingTicket && page.ticketKind && <TicketEditor type={page.ticketKind} close={() => setCreatingTicket(false)} />}
        </Suspense>
      </WorkspaceContext.Provider>
    </main>
    {notice && <div className="toast" role="status">{notice}</div>}
    {isAdmin && <LoanDueAlert version={version} />}
    {ticketNotice > 0 && <TicketNotice count={ticketNotice} close={() => setTicketNotice(0)} />}
  </div>;
}

export default function App() {
  const [user, setUser] = useState<BrowserSession | null | undefined>(undefined);
  const [error, setError] = useState('');
  const [connectionError, setConnectionError] = useState(false);
  const [connectionAttempt, setConnectionAttempt] = useState(0);
  useEffect(() => {
    let controller = new AbortController();
    let retryTimer: number | undefined;
    function openSession(signal: AbortSignal, allowReload = true) {
      queueMicrotask(() => {
        if (signal.aborted) return;
        const reload_guard = allowReload ? consumeReloadGuard() : undefined;
        const retryUntil = Date.now() + 20_000;
        async function checkSession() {
          try {
            const account = await api<BrowserSession | undefined>('/auth/browser-session', {
              method: 'POST', body: { reload_guard }, signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
            });
            if (!signal.aborted) setUser(account ?? null);
          } catch (failure) {
            if (signal.aborted) return;
            if (failure instanceof ApiError && failure.status === 401) {
              setUser(null);
              return;
            }
            const transient = failure instanceof TypeError || (failure instanceof ApiError && failure.status >= 500)
              || (failure instanceof DOMException && failure.name === 'TimeoutError');
            if (transient && Date.now() < retryUntil) retryTimer = window.setTimeout(checkSession, 1000);
            else setConnectionError(true);
          }
        }
        void checkSession();
      });
    }
    openSession(controller.signal);
    function restored(event: PageTransitionEvent) {
      if (!event.persisted) return;
      controller.abort();
      window.clearTimeout(retryTimer);
      controller = new AbortController();
      setUser(undefined);
      setError('');
      setConnectionError(false);
      openSession(controller.signal, false);
    }
    function expired() { setError('Tu sesión venció. Inicia sesión de nuevo.'); setUser(null); }
    window.addEventListener('session-expired', expired);
    window.addEventListener('pageshow', restored);
    return () => {
      controller.abort();
      window.clearTimeout(retryTimer);
      window.removeEventListener('session-expired', expired);
      window.removeEventListener('pageshow', restored);
    };
  }, [connectionAttempt]);
  useEffect(() => user ? trackBrowserSession(user.logout_guard) : undefined, [user]);
  if (user === undefined) return <div className="loading startup">
    {connectionError ? <>
      <Message>No se pudo conectar con el servidor. Vuelve a intentarlo cuando esté disponible.</Message>
      <button type="button" className="button" onClick={() => {
        setConnectionError(false);
        setConnectionAttempt(current => current + 1);
      }}>Reintentar conexión</button>
    </> : <p role="status">Conectando con el servidor…</p>}
  </div>;
  return user ? <Shell user={user} onLogout={() => {
    setUser(null);
    setError('');
    document.title = 'Inventario TIC · Hospital Verdi Cevallos';
  }} /> : <Login sessionError={error} />;
}
