import { useEffect, useRef, useState } from 'react';
import { api } from './api';
import { dateOnly, today } from './format';
import { Modal } from './ui';

interface DueLoans {
  date: string;
  total: number;
  items: { id: number; asset_name: string; asset_tag: string; borrower: string }[];
}

export function LoanDueAlert({ version }: { version: number }) {
  const shownDate = useRef<string | undefined>(undefined);
  const [due, setDue] = useState<DueLoans>();

  useEffect(() => {
    let activeRequest: AbortController | undefined;
    function check() {
      if (document.hidden || activeRequest || shownDate.current === today()) return;
      const request = new AbortController();
      activeRequest = request;
      void api<DueLoans>('/loans/due-today', { signal: request.signal }).then(summary => {
        if (request.signal.aborted || !summary.total || shownDate.current === summary.date) return;
        shownDate.current = summary.date;
        setDue(summary);
      }).catch(() => { /* A failed background check will be retried. */ }).finally(() => {
        if (activeRequest === request) activeRequest = undefined;
      });
    }
    function onVisible() { if (!document.hidden) check(); }
    check();
    const timer = window.setInterval(check, 60_000);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      activeRequest?.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [version]);

  if (!due) return null;
  const close = () => setDue(undefined);
  return <Modal title={due.total === 1 ? 'Un préstamo vence hoy' : `${due.total} préstamos vencen hoy`} close={close}>
    <p className="form-note">Fecha de devolución · {dateOnly(due.date)}</p>
    <ul className="loan-due-list">{due.items.map(loan => <li key={loan.id}>
      <strong>{loan.asset_name}</strong> <span>· {loan.asset_tag} · {loan.borrower}</span>
    </li>)}</ul>
    {due.total > due.items.length && <p className="form-note">Consulta el resto con el filtro <strong>Vence hoy</strong> en Préstamos.</p>}
    <div className="form-actions">
      <button type="button" className="button" onClick={close}>Cerrar</button>
      <a className="button primary" href="#prestamos" onClick={close}>Ver préstamos</a>
    </div>
  </Modal>;
}
