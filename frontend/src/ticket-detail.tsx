import { lazy, Suspense, useCallback, useState } from 'react';
import { api, Choice, EventRow, Page, Ticket, TicketStatus, useData, usePage } from './api';
import { useWorkspace } from './context';
import { dateTime, labels } from './format';
import { RemotePicker } from './picker';
import { Await, Badge, Field, Form, input, Modal, optional, Pagination, Timeline } from './ui';

const TicketThread = lazy(() => import('./ticket-thread').then(module => ({ default: module.TicketThread })));
export const ticketCategories = ['general','equipment','network','software','access'];
export const ticketStates: TicketStatus[] = ['open','in_progress','waiting_user','waiting_external','resolved','closed'];
const priorities = ['low','normal','high','urgent'];

const actions: Record<TicketStatus, TicketStatus[]> = {
  open: ['in_progress'],
  in_progress: ['waiting_user','waiting_external','resolved'],
  waiting_user: ['in_progress','resolved'],
  waiting_external: ['in_progress','resolved'],
  resolved: ['closed','open'],
  closed: ['open'],
};
const actionLabels: Record<TicketStatus, string> = {
  open: 'Reabrir',
  in_progress: 'Poner en curso',
  waiting_user: 'Pedir información',
  waiting_external: 'Esperar a un tercero',
  resolved: 'Registrar solución',
  closed: 'Confirmar y cerrar',
};

export function CategoryField({ initial = 'general' }: { initial?: string }) {
  return <Field label="Categoría"><select name="category" defaultValue={initial}>
    {ticketCategories.map(key => <option key={key} value={key}>{labels[key]}</option>)}
  </select></Field>;
}

function TicketHistory({ endpoint }: { endpoint: string }) {
  const { version } = useWorkspace();
  const { load, setPage } = usePage<Page<EventRow>>(endpoint + '/history', {}, version);
  return <Await load={load}>{data =>
    <><Timeline rows={data.items} /><Pagination data={data} onPage={setPage} /></>}</Await>;
}

function TicketTriage({ ticket, cancel }: { ticket: Ticket; cancel: () => void }) {
  const { saved } = useWorkspace();
  const [staff, setStaff] = useState<Choice | null>(ticket.assigned_to
    ? { id: ticket.assigned_to, label: ticket.assignee_name ?? '' } : null);
  return <Form close={cancel} done={() => { cancel(); saved('Clasificación y responsable actualizados.'); }}
    disabled={ticket.status !== 'open' && !staff}
    submit={form => api(`/tickets/${ticket.id}/triage`, { method: 'PATCH', body: {
      category: input(form,'category'), priority: input(form,'priority'), assigned_to: staff?.id ?? null,
    } })}>
    <div className="field-grid">
      <CategoryField initial={ticket.category} />
      <Field label="Prioridad"><select name="priority" defaultValue={ticket.priority}>
        {priorities.map(key => <option key={key} value={key}>{labels[key]}</option>)}
      </select></Field>
    </div>
    <RemotePicker label="Responsable" path="/tickets/assignees" value={staff} onChange={setStaff} placeholder="Sin asignar" />
  </Form>;
}

function TicketOverview({ ticket, endpoint, portal }: { ticket: Ticket; endpoint: string; portal: boolean }) {
  const { canWrite, saved } = useWorkspace();
  const [form, setForm] = useState<TicketStatus | 'triage'>();
  const cancel = () => setForm(undefined);
  const available = canWrite ? actions[ticket.status] : portal
    ? actions[ticket.status].filter(status => status === 'closed' || status === 'open') : [];
  const ended = ['resolved','closed'].includes(ticket.status);
  const late = (due: string) => Date.parse(due) < Date.now();
  if (form === 'triage') return <TicketTriage ticket={ticket} cancel={cancel} />;
  if (form) return <Form close={cancel} done={() => { cancel(); saved('Estado del ticket actualizado.'); }}
    submitLabel={actionLabels[form]}
    submit={data => api(endpoint + '/status',{ method: 'PATCH', body: { status: form, detail: optional(data,'detail') } })}>
    {form === 'closed' ? <p className="form-note">Confirma que la solución resolvió el problema.</p> :
      <Field label={form === 'resolved' ? 'Solución aplicada' :
        form === 'in_progress' ? 'Nota de atención (opcional)' : 'Motivo del cambio'}>
        <textarea name="detail" maxLength={2000} required={form !== 'in_progress'} />
      </Field>}
  </Form>;
  return <>
    <p className="multiline">{ticket.description}</p>
    <dl className="details">
      <dt>Estado</dt><dd><Badge value={ticket.status} /></dd>
      <dt>Prioridad</dt><dd><Badge value={ticket.priority} /></dd>
      <dt>Categoría</dt><dd>{labels[ticket.category]}</dd>
      <dt>Tipo</dt><dd>{labels[ticket.kind]}</dd>
      <dt>Origen</dt><dd>{labels[ticket.source]}</dd>
      <dt>Área</dt><dd>{ticket.area_name}</dd>
      {ticket.asset_tag && <><dt>Equipo</dt><dd>{ticket.asset_tag}</dd></>}
      <dt>Solicitante</dt><dd>{ticket.creator_name}</dd>
      <dt>Responsable</dt><dd>{ticket.assignee_name ?? 'Sin asignar'}</dd>
      <dt>Creación</dt><dd>{dateTime(ticket.created_at)}</dd>
      <dt>Primera respuesta</dt><dd>{ticket.first_response_at ? dateTime(ticket.first_response_at) : <>
        Límite {dateTime(ticket.response_due_at)}{!ended && late(ticket.response_due_at) && <span className="sla-late"> · Vencida</span>}
      </>}</dd>
      <dt>Resolución</dt><dd>{ticket.resolved_at ? dateTime(ticket.resolved_at) : <>
        Límite {dateTime(ticket.resolution_due_at)}{!ended && late(ticket.resolution_due_at) && <span className="sla-late"> · Vencida</span>}
      </>}</dd>
      {ticket.resolution && <><dt>Solución</dt><dd className="multiline">{ticket.resolution}</dd></>}
      {ticket.closed_at && <><dt>Cierre confirmado</dt><dd>{dateTime(ticket.closed_at)}</dd></>}
    </dl>
    <div className="ticket-actions">
      {canWrite && ticket.status !== 'closed' && <button type="button" className="button" onClick={() => setForm('triage')}>Clasificar y asignar</button>}
      {available.map(status => <button key={status} type="button" className="button" onClick={() => setForm(status)}>
        {status === 'in_progress' && ticket.status !== 'open' ? 'Reanudar atención' : actionLabels[status]}
      </button>)}
    </div>
  </>;
}

export function TicketDetail({ ticket, close, portal = false }: { ticket: Ticket; close: () => void; portal?: boolean }) {
  const endpoint = (portal ? '/portal/tickets/' : '/tickets/') + ticket.id;
  const { version, user } = useWorkspace();
  const [tab, setTab] = useState<'overview' | 'chat' | 'history'>('overview');
  const [activity, setActivity] = useState(0);
  const resumed = useCallback(() => setActivity(count => count + 1), []);
  const loaded = useData<Ticket>(endpoint,version + activity);
  const data = loaded.data ?? ticket;
  return <Modal title={`Ticket #${ticket.id}`} close={close}>
    <h3>{data.title}</h3>
    <div className="subnav ticket-tabs" aria-label="Vistas del ticket">
      <button className={tab === 'overview' ? 'selected' : ''} aria-pressed={tab === 'overview'} onClick={() => {
        if (tab !== 'overview') setActivity(count => count + 1);
        setTab('overview');
      }}>Detalles</button>
      {user.role !== 'viewer' && <button className={tab === 'chat' ? 'selected' : ''} aria-pressed={tab === 'chat'}
        onClick={() => setTab('chat')}>Conversación</button>}
      <button className={tab === 'history' ? 'selected' : ''} aria-pressed={tab === 'history'} onClick={() => setTab('history')}>Historial</button>
    </div>
    {tab === 'overview' && <Await load={loaded}>{current => <TicketOverview ticket={current} endpoint={endpoint} portal={portal} />}</Await>}
    {tab === 'chat' && <Suspense fallback={<p className="loading">Cargando conversación…</p>}>
      <TicketThread ticketId={data.id} readOnly={data.status === 'closed'} onResumed={resumed} />
    </Suspense>}
    {tab === 'history' && <TicketHistory endpoint={endpoint} />}
  </Modal>;
}
