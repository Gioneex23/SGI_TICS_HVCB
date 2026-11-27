import { lazy, Suspense, useCallback, useState } from 'react';
import { api, Choice, EventRow, Ticket, TicketStatus, TicketSummary, useData } from './api';
import { useWorkspace } from './context';
import { dateOnly, dateTime, impactLabels, labels, ticketType } from './format';
import { RemotePicker } from './picker';
import { Await, Badge, Field, Form, input, Modal, optional, Timeline } from './ui';

const TicketThread = lazy(() => import('./ticket-thread').then(module => ({ default: module.TicketThread })));
export const ticketCategories = ['general','equipment','network','software','access'];
export const ticketStates: TicketStatus[] = ['open','in_progress','waiting_user','waiting_external','resolved','closed'];
const priorities = ['low','normal','high','urgent'];
type TicketDetails = Ticket & { wait_reason: string | null; has_image: boolean };

const actions: Record<TicketStatus, TicketStatus[]> = {
  open: ['in_progress'],
  in_progress: ['resolved','waiting_user','waiting_external'],
  waiting_user: ['in_progress','resolved'],
  waiting_external: ['in_progress','resolved'],
  resolved: ['closed','open'],
  closed: ['open'],
};

export function CategoryField({ initial = 'general' }: { initial?: string }) {
  return <Field label="Categoría"><select name="category" defaultValue={initial}>
    {ticketCategories.map(key => <option key={key} value={key}>{labels[key]}</option>)}
  </select></Field>;
}

function TicketHistory({ endpoint }: { endpoint: string }) {
  const { version } = useWorkspace();
  const load = useData<{ items: EventRow[] }>(endpoint + '/history', version);
  return <Await load={load}>{data => <Timeline rows={data.items} />}</Await>;
}

function TicketTriage({ ticket, cancel }: { ticket: Ticket; cancel: () => void }) {
  const { saved } = useWorkspace();
  const [staff, setStaff] = useState<Choice | null>(ticket.assigned_to
    ? { id: ticket.assigned_to, label: ticket.assignee_name ?? '' } : null);
  return <Form close={cancel} done={() => { cancel(); saved('Clasificación actualizada.'); }}
    disabled={ticket.status !== 'open' && !staff}
    submit={form => api(`/tickets/${ticket.id}/triage`, { method: 'PATCH', body: {
      category: input(form,'category'), priority: input(form,'priority'), assigned_to: staff?.id ?? null,
      estimated_resolution_on: optional(form,'estimated_resolution_on'),
    } })}>
    {ticket.reported_impact && <p className="form-note">Impacto reportado por el solicitante · {impactLabels[ticket.reported_impact]}</p>}
    <div className="field-grid">
      <CategoryField initial={ticket.category} />
      <Field label="Prioridad"><select name="priority" defaultValue={ticket.priority}>
        {priorities.map(key => <option key={key} value={key}>{labels[key]}</option>)}
      </select></Field>
    </div>
    <RemotePicker label="Responsable" path="/tickets/assignees" value={staff} onChange={setStaff} placeholder="Sin asignar" />
    <Field label="Fecha tentativa de solución"><input type="date" name="estimated_resolution_on"
      defaultValue={ticket.estimated_resolution_on ?? ''} /></Field>
  </Form>;
}

function StatusEditor({ ticketId, available, cancel }: {
  ticketId: number; available: TicketStatus[]; cancel: () => void;
}) {
  const { saved } = useWorkspace();
  const [status, setStatus] = useState(available[0]);
  const waiting = status === 'waiting_user' || status === 'waiting_external';
  return <Form close={cancel} done={() => { cancel(); saved('Estado del ticket actualizado.'); }}
    submitLabel="Guardar estado"
    submit={data => api(`/tickets/${ticketId}/status`,{ method: 'PATCH', body: { status, detail: optional(data,'detail') } })}>
    <Field label="Nuevo estado"><select value={status} onChange={event => setStatus(event.target.value as TicketStatus)}>
      {available.map(option => <option key={option} value={option}>{option === 'open' ? 'Reabierto' : labels[option]}</option>)}
    </select></Field>
    {status === 'closed' ? <p className="form-note">Confirma que la solución resolvió el problema.</p> :
      <Field label={status === 'resolved' ? 'Solución aplicada' :
        status === 'in_progress' ? 'Nota de atención (opcional)' : waiting ? 'Motivo de la espera' : 'Motivo del cambio'}>
        <textarea key={status} name="detail" maxLength={2000} required={status !== 'in_progress'} />
      </Field>}
    {waiting && <p className="form-note">El solicitante verá este motivo en el detalle del ticket.</p>}
  </Form>;
}

function TicketOverview({ ticket, portal, endpoint }: { ticket: TicketDetails; portal: boolean; endpoint: string }) {
  const { canWrite } = useWorkspace();
  const [form, setForm] = useState<'status' | 'triage'>();
  const cancel = () => setForm(undefined);
  const ended = ['resolved','closed'].includes(ticket.status);
  const late = (due: string) => Date.parse(due) < Date.now();
  if (form === 'triage') return <TicketTriage ticket={ticket} cancel={cancel} />;
  if (form === 'status') return <StatusEditor ticketId={ticket.id} available={actions[ticket.status]} cancel={cancel} />;
  return <>
    <p className="multiline">{ticket.description}</p>
    {ticket.has_image && <a className="ticket-image" href={'/api' + endpoint + '/image'} target="_blank" rel="noopener noreferrer">
      <img src={'/api' + endpoint + '/image'} alt="Imagen de referencia del ticket" />
    </a>}
    <dl className="details">
      <dt>Estado</dt><dd><Badge value={ticket.status} /></dd>
      {ticket.wait_reason && <><dt>Motivo de la espera</dt><dd className="multiline">{ticket.wait_reason}</dd></>}
      <dt>Prioridad</dt><dd><Badge value={ticket.priority} /></dd>
      {ticket.reported_impact && <><dt>Impacto reportado</dt><dd>{impactLabels[ticket.reported_impact]}</dd></>}
      <dt>Categoría</dt><dd>{labels[ticket.category]}</dd>
      <dt>Tipo</dt><dd>{ticketType(ticket.kind)}{ticket.kind === 'repair' && ' · Reparación de equipo'}</dd>
      <dt>Origen</dt><dd>{labels[ticket.source]}</dd>
      {!portal && <><dt>Área</dt><dd>{ticket.area_name}</dd></>}
      {ticket.asset_tag && <><dt>Equipo</dt><dd>{ticket.asset_tag}</dd></>}
      <dt>Solicitante</dt><dd>{ticket.creator_name}</dd>
      <dt>Responsable</dt><dd>{ticket.assignee_name ?? 'Sin asignar'}</dd>
      <dt>Creación</dt><dd>{dateTime(ticket.created_at)}</dd>
      <dt>Fecha tentativa de solución</dt><dd>{ticket.estimated_resolution_on ? dateOnly(ticket.estimated_resolution_on) : 'Por definir'}</dd>
      <dt>Primera respuesta</dt><dd>{ticket.first_response_at ? dateTime(ticket.first_response_at) : <>
        Límite {dateTime(ticket.response_due_at)}{!ended && late(ticket.response_due_at) && <span className="sla-late"> · Vencida</span>}
      </>}</dd>
      <dt>Resolución</dt><dd>{ticket.resolved_at ? dateTime(ticket.resolved_at) : <>
        Límite {dateTime(ticket.resolution_due_at)}{!ended && late(ticket.resolution_due_at) && <span className="sla-late"> · Vencida</span>}
      </>}</dd>
      {ticket.resolution && <><dt>Solución</dt><dd className="multiline">{ticket.resolution}</dd></>}
      {ticket.closed_at && <><dt>Cierre confirmado</dt><dd>{dateTime(ticket.closed_at)}</dd></>}
    </dl>
    {canWrite && <div className="ticket-actions">
      {ticket.status !== 'closed' && <button type="button" className="button" onClick={() => setForm('triage')}>Clasificar y asignar</button>}
      <button type="button" className="button primary" onClick={() => setForm('status')}>Actualizar estado</button>
    </div>}
  </>;
}

export function LimitedTicketDetail({ ticket, close }: { ticket: TicketSummary; close: () => void }) {
  return <Modal title={`Solicitud #${ticket.id}`} close={close}>
    <dl className="details">
      <dt>Estado</dt><dd><Badge value={ticket.status} /></dd>
      <dt>Categoría</dt><dd>{labels[ticket.category]}</dd>
      <dt>Prioridad</dt><dd><Badge value={ticket.priority} /></dd>
      <dt>Creación</dt><dd>{dateTime(ticket.created_at)}</dd>
      <dt>Fecha tentativa de solución</dt><dd>{ticket.estimated_resolution_on ? dateOnly(ticket.estimated_resolution_on) : 'Por definir'}</dd>
    </dl>
  </Modal>;
}

export function TicketDetail({ ticket, close, portal = false, initialTab = 'overview' }: {
  ticket: Pick<Ticket, 'id' | 'status' | 'title'>; close: () => void; portal?: boolean; initialTab?: 'overview' | 'chat';
}) {
  const endpoint = (portal ? '/portal/tickets/' : '/tickets/') + ticket.id;
  const { version } = useWorkspace();
  const [tab, setTab] = useState<'overview' | 'chat' | 'history'>(initialTab);
  const [activity, setActivity] = useState(0);
  const resumed = useCallback(() => setActivity(count => count + 1), []);
  const loaded = useData<TicketDetails>(endpoint,version + activity);
  const data = loaded.data ?? ticket;
  return <Modal title={`Ticket #${ticket.id}`} close={close}>
    <h3>{data.title}</h3>
    <div className="subnav ticket-tabs" aria-label="Vistas del ticket">
      <button className={tab === 'overview' ? 'selected' : ''} aria-pressed={tab === 'overview'} onClick={() => {
        if (tab !== 'overview') setActivity(count => count + 1);
        setTab('overview');
      }}>Detalles</button>
      <button className={tab === 'chat' ? 'selected' : ''} aria-pressed={tab === 'chat'}
        onClick={() => setTab('chat')}>Conversación</button>
      <button className={tab === 'history' ? 'selected' : ''} aria-pressed={tab === 'history'} onClick={() => setTab('history')}>Historial</button>
    </div>
    {tab === 'overview' && <Await load={loaded}>{current => <TicketOverview ticket={current} portal={portal} endpoint={endpoint} />}</Await>}
    {tab === 'chat' && <Suspense fallback={<p className="loading">Cargando conversación…</p>}>
      <TicketThread ticketId={data.id} readOnly={data.status === 'closed'} onResumed={resumed} />
    </Suspense>}
    {tab === 'history' && <TicketHistory endpoint={endpoint} />}
  </Modal>;
}
