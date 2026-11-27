import {
  AlignLeft, Bell, Box, Boxes, ChevronRight, ClipboardList,
  FileBarChart2, HardDrive, LayoutDashboard, LogOut, ReceiptText, Settings, Ticket, X,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { api, ApiError, Choice, errorText, User } from './api';
import { WorkspaceContext } from './context';
import { labels } from './format';
import { Brand, Message } from './ui';
import { Login } from './login';
import { LoanDueAlert } from './loan-due-alert';
import { RemotePicker } from './picker';

const DashboardPage = lazy(() => import('./dashboard').then(module => ({ default: module.DashboardPage })));
const AssetsPage = lazy(() => import('./inventory').then(module => ({ default: module.AssetsPage })));
const LoansPage = lazy(() => import('./loans').then(module => ({ default: module.LoansPage })));
const TicketsPage = lazy(() => import('./support').then(module => ({ default: module.TicketsPage })));
const CostsPage = lazy(() => import('./costs').then(module => ({ default: module.CostsPage })));
const WarehousesPage = lazy(() => import('./warehouse').then(module => ({ default: module.WarehousesPage })));
const FixedAssetsPage = lazy(() => import('./catalog').then(module => ({ default: module.FixedAssetsPage })));
const SettingsPage = lazy(() => import('./settings').then(module => ({ default: module.SettingsPage })));
const ReportsPage = lazy(() => import('./reports').then(module => ({ default: module.ReportsPage })));
const PortalPage = lazy(() => import('./portal').then(module => ({ default: module.PortalPage })));
const NotificationsPage = lazy(() => import('./notifications').then(module => ({ default: module.NotificationsPage })));

const pages = [
  { id: 'panel', title: 'Panel de inventario', label: 'Panel general', icon: LayoutDashboard, group: 'General',
    description: 'Consulta el estado de los equipos, los tickets y las alertas de operación.', View: DashboardPage },
  { id: 'inventario', title: 'Inventario', label: 'Inventario', icon: HardDrive, group: 'Operación',
    description: 'Registra equipos, actualiza su ubicación y consulta su historial.', View: AssetsPage },
  { id: 'prestamos', title: 'Préstamos', label: 'Préstamos', icon: ClipboardList, group: 'Operación',
    description: 'Controla la entrega de equipos y registra sus devoluciones.', View: LoansPage },
  { id: 'tickets', title: 'Tickets y reparaciones', label: 'Tickets y reparaciones', icon: Ticket, group: 'Operación',
    description: 'Atiende solicitudes de soporte y suministros.', View: TicketsPage },
  { id: 'bodegas', title: 'Bodegas', label: 'Bodegas', icon: Boxes, group: 'Operación',
    description: 'Consulta la ubicación de los equipos y las existencias de suministros.', View: WarehousesPage },
  { id: 'costos', title: 'Costos', label: 'Costos', icon: ReceiptText, group: 'Control',
    description: 'Registra gastos por reparaciones, cambios y otros conceptos.', View: CostsPage },
  { id: 'activos-fijos', title: 'Activos Fijos', label: 'Activos Fijos', icon: Box, group: 'Control',
    description: 'Consulta el catálogo patrimonial y sus vínculos con el inventario TIC.', View: FixedAssetsPage },
  { id: 'reportes', title: 'Reportes', label: 'Reportes', icon: FileBarChart2, group: 'Control',
    description: 'Consulta los registros del hospital y descarga los resultados para trabajar en una hoja de cálculo.', View: ReportsPage },
  { id: 'configuracion', title: 'Configuración', label: 'Configuración', icon: Settings, group: 'Administración',
    description: 'Administra las áreas, las bodegas y los perfiles de usuario.', View: SettingsPage },
  { id: 'solicitudes', title: 'Mis solicitudes', label: 'Mis solicitudes', icon: Ticket, group: 'General',
    description: 'Consulta las solicitudes activas de tu área y conversa con TIC sobre las que abriste.',
    View: PortalPage, portal: true },
  { id: 'notificaciones', title: 'Notificaciones', label: 'Notificaciones', icon: Bell, group: 'General',
    description: 'Consulta las novedades de tus tickets y conversaciones.',
    View: NotificationsPage, notifications: true },
];
const groups = ['General', 'Operación', 'Control', 'Administración'];
const getRoute = () => window.location.hash.slice(1) || 'panel';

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

  return <div className="notification-actions">
    <button type="button" className="button" onClick={clearCompleted} disabled={clearing}>
      {clearing ? 'Limpiando…' : 'Limpiar resueltas y cerradas'}
    </button>
    <button type="button" className="button" onClick={refresh} disabled={clearing}>Actualizar</button>
    {error && <Message>{error}</Message>}
  </div>;
}

function Shell({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [route, setRoute] = useState(getRoute);
  const [selectedArea, setArea] = useState<Choice | null>(null);
  const area = String(selectedArea?.id ?? '');
  const [version, setVersion] = useState(0);
  const [notice, setNotice] = useState('');
  const [logoutError, setLogoutError] = useState('');
  const [mobile, setMobile] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [unread, setUnread] = useState({ count: 0, revision: 0 });
  const [notificationRefresh, setNotificationRefresh] = useState(0);
  const isAdmin = user.role === 'admin';
  const firstInboxCheck = useRef(!isAdmin && !window.location.hash);
  const [openingInbox, setOpeningInbox] = useState(firstInboxCheck.current);
  const refreshNotifications = () => setNotificationRefresh(count => count + 1);
  const available = pages.filter(item => item.notifications || (isAdmin ? !item.portal : item.portal));
  const page = available.find(item => item.id === route) ?? available[0];
  const View = page.View;

  useEffect(() => {
    const change = () => { setRoute(getRoute()); setMobile(false); window.scrollTo(0, 0); };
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
    function poll() {
      if ((document.hidden && !firstInboxCheck.current) || controller) return;
      const request = new AbortController();
      controller = request;
      void api<{ count: number }>('/notifications/unread', { signal: request.signal }).then(({ count }) => {
        if (request.signal.aborted) return;
        setUnread(previous => previous.count === count ? previous : { count, revision: previous.revision + 1 });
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
    poll();
    const timer = window.setInterval(poll, 15000);
    document.addEventListener('visibilitychange', poll);
    return () => {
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
    {mobile && <button aria-label="Cerrar menú" className="menu-scrim" onClick={() => setMobile(false)} />}
    <aside className={`sidebar${mobile ? ' sidebar-open' : ''}`} id="nav-principal">
      <Brand />
      <nav aria-label="Navegación principal">{groups.map(group => {
        const items = available.filter(item => item.group === group);
        return items.length > 0 && <div className="nav-group" key={group}><p>{group}</p>{items.map(item =>
          <a key={item.id} href={`#${item.id}`} aria-current={page.id === item.id ? 'page' : undefined}
            onClick={() => setMobile(false)}><item.icon size={18} strokeWidth={1.75} /><span>{item.label}</span>
            {item.notifications && unread.count > 0 && <span className="notification-count"
              aria-label={`${unread.count} sin leer`}>{unread.count > 99 ? '99+' : unread.count}</span>}
          </a>
        )}</div>;
      })}</nav>
      <div className="profile"><span className="avatar" aria-hidden="true">{user.name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase()}</span>
        <div><strong>{user.name}</strong><small>{labels[user.role]}</small></div>
        <button type="button" className="icon-button" onClick={logout} disabled={leaving} aria-label="Cerrar sesión" title="Cerrar sesión"><LogOut size={18} /></button>
      </div>
    </aside>
    <div className="workspace">
      <header className="topbar">
        <div className="breadcrumb"><button className="icon-button menu-button" aria-label={mobile ? 'Cerrar menú' : 'Abrir menú'}
          aria-controls="nav-principal" aria-expanded={mobile} onClick={() => setMobile(!mobile)}>{mobile ? <X size={22} /> : <AlignLeft size={22} />}</button>
          <span>Gestión TIC</span><ChevronRight size={15} /><strong>{page.label}</strong></div>
        {isAdmin && !page.notifications && !['configuracion','activos-fijos','reportes'].includes(page.id) &&
          <RemotePicker compact label="Área de trabajo" placeholder="Todas las áreas" path="/areas/options"
            value={selectedArea} onChange={setArea} />}
      </header>
      <main id="contenido" tabIndex={-1} className="main">
        <div className={`page-header${page.notifications ? ' page-header-with-action' : ''}`}>
          <div><h1>{page.title}</h1><p>{page.description}</p></div>
          {page.notifications && <NotificationActions refresh={refreshNotifications} announce={setNotice} />}
        </div>
        {logoutError && <Message>{logoutError}</Message>}
        <WorkspaceContext.Provider value={{ user, area, selectedArea, version,
          notifications: { revision: unread.revision + notificationRefresh, refresh: refreshNotifications },
          saved: message => { setNotice(message); setVersion(current => current + 1); },
        }}>
          <Suspense key={page.id} fallback={<p className="loading" role="status">Cargando sección…</p>}>
            <View key={area} />
          </Suspense>
        </WorkspaceContext.Provider>
      </main>
    </div>
    {notice && <div className="toast" role="status">{notice}</div>}
    {isAdmin && <LoanDueAlert version={version} />}
  </div>;
}

export default function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => {
      if (controller.signal.aborted) return;
      api<User>('/auth/me', { signal: controller.signal }).then(account => {
        if (!controller.signal.aborted) setUser(account);
      }, failure => {
        if (controller.signal.aborted) return;
        if (!(failure instanceof ApiError && failure.status === 401)) setError(errorText(failure));
        setUser(null);
      });
    });
    function expired() { setError('Tu sesión venció. Inicia sesión de nuevo.'); setUser(null); }
    window.addEventListener('session-expired', expired);
    return () => { controller.abort(); window.removeEventListener('session-expired', expired); };
  }, []);
  if (user === undefined) return <p className="loading startup" role="status">Comprobando la sesión…</p>;
  return user ? <Shell user={user} onLogout={() => {
    setUser(null);
    setError('');
    document.title = 'Inventario TIC · Hospital Verdi Cevallos';
  }} /> : <Login sessionError={error} />;
}
