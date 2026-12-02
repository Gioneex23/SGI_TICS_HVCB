import { ChevronDown, Inbox, Plus, Search, X } from 'lucide-react';
import { FormEvent, ReactNode, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { errorText, Load } from './api';
import type { EventRow, Page, PageInfo } from './api';
import { dateTime, labels } from './format';
import { useWorkspace } from './context';

export function Brand({ full = false }: { full?: boolean }) {
  return full ? <img className="brand-logo" src="/msp-logo.webp" alt="Ministerio de Salud Pública" width={800} height={230} />
    : <img className="brand-emblem" src="/msp-emblem.png" alt="Ministerio de Salud Pública" width={128} height={128} />;
}

export function NewButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return <button className="button primary" onClick={onClick}><Plus size={17} />{children}</button>;
}
export function PageActions({ children }: { children: ReactNode }) {
  const { headerActions } = useWorkspace();
  return headerActions ? createPortal(children,headerActions) : null;
}
export function Badge({ value }: { value: string }) {
  return <span className={`badge badge-${value}`}><i aria-hidden="true" />{labels[value] ?? value}</span>;
}
export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }) {
  return <label className="search"><Search size={17} /><input type="search" value={value} onChange={event => onChange(event.target.value)}
    maxLength={200} aria-label={placeholder} placeholder={placeholder} /></label>;
}
export function Filter({ label, value, onChange, children }: { label: string; value: string; onChange: (value: string) => void; children: ReactNode }) {
  return <label className="filter"><span className="sr-only">{label}</span><select value={value} onChange={event => onChange(event.target.value)}>
    {children}
  </select><ChevronDown size={15} /></label>;
}
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}
export interface DateRange { from: string; to: string }
export function DateFilters({ label, value, onChange }: {
  label: string; value: DateRange; onChange: (range: DateRange) => void;
}) {
  return <fieldset className="date-filters" aria-label={label}>
    <Field label="Desde"><input type="date" aria-label={label + ' desde'} value={value.from} max={value.to || undefined}
      onChange={event => onChange({ ...value, from: event.target.value })} /></Field>
    <Field label="Hasta"><input type="date" aria-label={label + ' hasta'} value={value.to} min={value.from || undefined}
      onChange={event => onChange({ ...value, to: event.target.value })} /></Field>
    {(value.from || value.to) && <button type="button" className="button small" aria-label={'Limpiar ' + label.toLowerCase()}
      onClick={() => onChange({ from: '', to: '' })}>Limpiar</button>}
  </fieldset>;
}
export function Message({ children }: { children: ReactNode }) {
  return <p className="error" role="alert">{children}</p>;
}
export function Empty({ label = 'No hay registros para mostrar.' }: { label?: string }) {
  return <div className="empty"><Inbox size={25} strokeWidth={1.5} /><p>{label}</p></div>;
}
export function Await<T>({ load, children }: { load: Load<T>; children: (data: T) => ReactNode }) {
  if (load.error) return <Message>{load.error}</Message>;
  if (load.loading || load.data === undefined) return <p className="loading" role="status">Cargando…</p>;
  return <>{children(load.data)}</>;
}
interface Column<T> { header: string; cell: (row: T) => ReactNode; }
interface TableProps<T> { rows: T[]; columns: Column<T>[]; rowKey: (row: T, index: number) => string | number }
export function Table<T>({ rows, columns, rowKey }: TableProps<T>) {
  if (!rows.length) return <Empty />;
  return <><div className="table-scroll" tabIndex={0} role="region" aria-label="Tabla de resultados"><table>
    <thead><tr>{columns.map(column => <th key={column.header} scope="col">{column.header}</th>)}</tr></thead>
    <tbody>{rows.map((row, index) => <tr key={rowKey(row, index)}>
      {columns.map(column => <td key={column.header}>{column.cell(row)}</td>)}
    </tr>)}</tbody>
  </table></div></>;
}

type PaginationActions = { onPage: (page: number) => void; onPageSize: (size: number) => void };

export function Pagination({ data, onPage, onPageSize }: { data: PageInfo } & PaginationActions) {
  const { page, pageSize, total } = data;
  const last = Math.max(1, Math.ceil(total / pageSize));
  return <nav className="pagination" aria-label="Paginación">
    <label className="page-size">Por página
      <select value={pageSize} onChange={event => onPageSize(Number(event.target.value))}>
        {[10,20,30,40,50].map(size => <option key={size} value={size}>{size}</option>)}
      </select>
    </label>
    <span>{total ? `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} de ${total} · Página ${page} de ${last}` : '0 registros'}</span>
    {last > 1 && <div className="pagination-buttons">
      <button type="button" className="button small" disabled={page <= 1} onClick={() => onPage(page - 1)}>Anterior</button>
      <button type="button" className="button small" disabled={page >= last} onClick={() => onPage(page + 1)}>Siguiente</button>
    </div>}
  </nav>;
}

export function PagedTable<T>({ data, onPage, onPageSize, ...table }: Omit<TableProps<T>, 'rows'> &
  { data: Page<T> } & PaginationActions) {
  return <><Table rows={data.items} {...table} /><Pagination data={data} onPage={onPage} onPageSize={onPageSize} /></>;
}
export function Cell({ primary, secondary }: { primary: ReactNode; secondary?: ReactNode }) {
  return <div className="cell"><strong>{primary}</strong>{secondary && <small>{secondary}</small>}</div>;
}
export function Modal({ title, close, children, headerContent }: {
  title: string; close: () => void; children: ReactNode; headerContent?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} aria-labelledby={heading} onCancel={event => { event.preventDefault(); close(); }}>
    <div className="dialog-header">
      <div className="dialog-heading"><h2 id={heading}>{title}</h2>
        <button type="button" className="icon-button" onClick={close} aria-label="Cerrar"><X size={19} /></button></div>
      {headerContent}
    </div>
    <div className="dialog-body">{children}</div>
  </dialog>;
}
export function Form<T>({ submit, done, close, children, submitLabel = 'Guardar', disabled = false, onDelete }:
  { submit: (data: FormData) => Promise<T>; done: (result: T) => void; close: () => void; children: ReactNode;
    submitLabel?: string; disabled?: boolean; onDelete?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const saving = useRef(false);
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError('');
    try { done(await submit(new FormData(event.currentTarget))); }
    catch (failure) { setError(errorText(failure)); }
    finally { saving.current = false; setBusy(false); }
  }
  return <form onSubmit={send} className="editor">
    {children}{error && <Message>{error}</Message>}
    <div className="form-actions">
      {onDelete && <button type="button" className="button delete-action" onClick={onDelete} disabled={busy}>Eliminar</button>}
      <button type="button" className="button" onClick={close} disabled={busy}>Cancelar</button>
      <button type="submit" className="button primary" disabled={busy || disabled}>{busy ? 'Guardando…' : submitLabel}</button>
    </div>
  </form>;
}
export const input = (form: FormData, key: string) => String(form.get(key) ?? '').trim();
export const optional = (form: FormData, key: string) => input(form, key) || null;
export function Timeline({ rows }: { rows: EventRow[] }) {
  return rows.length ? <ol className="timeline">{rows.map(row => <li key={row.id}>
    <strong>{row.status ? labels[row.status] : row.kind === 'loaned' ? 'Préstamo' : labels[row.kind ?? '']}</strong>
    <p>{row.detail}</p><small>{row.actor_name} · {dateTime(row.created_at)}{row.area_name ? ' · ' + row.area_name : ''}</small>
  </li>)}</ol> : <Empty label="Aún no hay eventos." />;
}
