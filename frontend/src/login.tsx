import { ChevronRight, DoorOpen } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Brand, Field, Message } from './ui';

export function Login({ sessionError }: { sessionError: string }) {
  const [editing, setEditing] = useState(false);
  const [formResult, setFormResult] = useState(() => {
    const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    return navigation?.type === 'back_forward' ? null : new URLSearchParams(window.location.search).get('acceso');
  });
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has('acceso')) {
      url.searchParams.delete('acceso');
      window.history.replaceState(window.history.state, '', url);
    }
    function clearRestoredMessage(event: PageTransitionEvent) {
      if (event.persisted) setFormResult(null);
    }
    window.addEventListener('pageshow', clearRestoredMessage);
    return () => window.removeEventListener('pageshow', clearRestoredMessage);
  }, []);
  const enableEditing = () => setEditing(true);
  const error = sessionError || (formResult === 'invalido' ? 'Correo o contraseña incorrectos.' :
    formResult === 'espera' ? 'Demasiados intentos. Espera un minuto.' : '');

  return <main className="login-layout">
    <section className="login-brand">
      <Brand full />
      <div className="login-brand-body">
        <p className="login-hospital">Hospital Verdi Cevallos</p>
        <h1>Inventario y <br />soporte TIC</h1>
        <p>Equipos, préstamos y solicitudes del hospital en un mismo lugar.</p>
      </div>
    </section>
    <section className="login-area">
      <div className="login-card">
        <div className="login-icon"><DoorOpen size={22} /></div>
        <h2>Iniciar sesión</h2>
        <form className="editor" method="post" action="/api/auth/sign-in" autoComplete="on"
          onPointerDownCapture={enableEditing} onFocusCapture={enableEditing} onSubmit={() => setFormResult(null)}>
          <Field label="Correo institucional"><input id="login-email" name="email" type="email"
            autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={254} readOnly={!editing} required /></Field>
          <Field label="Contraseña"><input id="login-password" name="password" type="password" autoComplete="current-password"
            maxLength={128} readOnly={!editing} required /></Field>
          {error && <Message>{error}</Message>}
          <button type="submit" className="button primary login-submit">Ingresar al sistema<ChevronRight size={17} /></button>
        </form>
      </div>
    </section>
  </main>;
}
