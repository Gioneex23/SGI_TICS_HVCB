import {
  AlignLeft, Box, Boxes, ChartNoAxesCombined, ChevronRight, ClipboardList, Cross, DoorOpen,
  FileBarChart2, HardDrive, LayoutDashboard, LogOut, ReceiptText, Settings, Ticket, X,
} from 'lucide-react';
import { FormEvent, lazy, Suspense, useEffect, useState } from 'react';
import { api, ApiError, Choice, errorText, User } from './api';
import { WorkspaceContext } from './context';
import { labels } from './format';
import { Field, input, Message } from './ui';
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

const pages = [
  { id: 'panel', title: 'Panel de inventario', label: 'Panel general', icon: LayoutDashboard, group: 'General',
    description: 'Consulta el estado de los equipos, los tickets y las alertas de operación.', View: DashboardPage },
  { id: 'inventario', title: 'Inventario', label: 'Inventario', icon: HardDrive, group: 'Operación',
    description: 'Registra equipos, actualiza su ubicación y consulta su historial.', View: AssetsPage },
  { id: 'prestamos', title: 'Préstamos', label: 'Préstamos', icon: ClipboardList, group: 'Operación',
    description: 'Controla la entrega de equipos y registra sus devoluciones.', View: LoansPage },
  { id: 'tickets', title: 'Tickets y reparaciones', label: 'Tickets y reparaciones', icon: Ticket, group: 'Operación',
    description: 'Registra solicitudes y da seguimiento a su atención.', View: TicketsPage },
  { id: 'bodegas', title: 'Bodegas', label: 'Bodegas', icon: Boxes, group: 'Operación',
    description: 'Consulta la ubicación de los equipos y las existencias de suministros.', View: WarehousesPage },
  { id: 'costos', title: 'Costos', label: 'Costos', icon: ReceiptText, group: 'Control',
    description: 'Registra gastos por reparaciones, cambios y otros conceptos.', View: CostsPage },
  { id: 'activos-fijos', title: 'Activos Fijos', label: 'Activos Fijos', icon: Box, group: 'Control',
    description: 'Consulta el catálogo patrimonial y sus vínculos con el inventario TIC.', View: FixedAssetsPage },
  { id: 'reportes', title: 'Reportes', label: 'Reportes', icon: FileBarChart2, group: 'Control',
    description: 'Consulta los registros del hospital y descarga los resultados para trabajar en una hoja de cálculo.', View: ReportsPage },
  { id: 'configuracion', title: 'Configuración', label: 'Configuración', icon: Settings, group: 'Administración',
    description: 'Administra las áreas, las bodegas y los perfiles de usuario.', View: SettingsPage, admin: true },
  { id: 'solicitudes', title: 'Mis solicitudes', label: 'Mis solicitudes', icon: Ticket, group: 'General',
    description: 'Solicita soporte TIC, consulta el estado y conversa con el personal que atiende tu caso.',
    View: PortalPage, portal: true },
];
const groups = ['General', 'Operación', 'Control', 'Administración'];
const getRoute = () => window.location.hash.slice(1) || 'panel';

function Brand() {
  return <div className="brand"><div className="brand-mark"><Cross size={23} strokeWidth={2.2} /></div>
    <div><strong>Hospital Verdi Cevallos</strong><small>Gestión de inventario TIC</small></div></div>;
}

function Login({ onLogin, initialError }: { onLogin: (user: User) => void; initialError: string }) {
  const [error, setError] = useState(initialError);
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const form = new FormData(event.currentTarget);
      const user = await api<User>('/auth/login', { method: 'POST',
        body: { email: input(form, 'email'), password: String(form.get('password') ?? '') },
      });
      onLogin(user);
    } catch (failure) {
      setError(errorText(failure));
    } finally { setBusy(false); }
  }
  return <main className="login-layout">
    <section className="login-brand">
      <Brand />
      <div className="login-brand-body">
        <div className="login-emblem"><ChartNoAxesCombined size={38} strokeWidth={1.45} /></div>
        <h1>Inventario y<br />soporte TIC</h1>
        <p>Equipos, préstamos y solicitudes del hospital en un mismo lugar.</p>
      </div>
    </section>
    <section className="login-area">
      <div className="login-card">
        <div className="login-icon"><DoorOpen size={22} /></div>
        <h2>Iniciar sesión</h2>
        <form onSubmit={submit} className="editor">
          <Field label="Correo institucional"><input name="email" type="email" autoComplete="username" maxLength={254} required /></Field>
          <Field label="Contraseña"><input name="password" type="password" autoComplete="current-password" maxLength={128} required /></Field>
          {error && <Message>{error}</Message>}
          <button className="button primary login-submit" disabled={busy}>{busy ? 'Ingresando…' : 'Ingresar al sistema'}<ChevronRight size={17} /></button>
        </form>
      </div>
    </section>
  </main>;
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
  const available = pages.filter(item => user.role === 'requester' ? item.portal : !item.portal && (!item.admin || user.role === 'admin'));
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

  async function logout() {
    setLogoutError('');
    setLeaving(true);
    try { await api('/auth/logout', { method: 'POST' }); onLogout(); }
    catch (error) { setLogoutError(errorText(error)); }
    finally { setLeaving(false); }
  }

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
            onClick={() => setMobile(false)}><item.icon size={18} strokeWidth={1.75} /><span>{item.label}</span></a>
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
        {page.id !== 'configuracion' && page.id !== 'activos-fijos' &&
          <RemotePicker compact label="Área de trabajo" placeholder="Todas las áreas" path="/areas/options"
            value={selectedArea} onChange={setArea} />}
      </header>
      <main id="contenido" tabIndex={-1} className="main">
        <div className="page-header"><h1>{page.title}</h1><p>{page.description}</p></div>
        {logoutError && <Message>{logoutError}</Message>}
        <WorkspaceContext.Provider value={{ user, area, selectedArea, version,
          saved: message => { setNotice(message); setVersion(current => current + 1); },
        }}>
          <Suspense key={page.id} fallback={<p className="loading" role="status">Cargando sección…</p>}>
            <View key={area} />
          </Suspense>
        </WorkspaceContext.Provider>
      </main>
    </div>
    {notice && <div className="toast" role="status">{notice}</div>}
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
  }} /> : <Login initialError={error} onLogin={setUser} />;
}
