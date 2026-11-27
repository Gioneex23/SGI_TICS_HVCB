import { useState } from 'react';
import { Page, PortalTicket, usePage } from './api';
import { useWorkspace } from './context';
import { dateOnly, impactLabels, labels, ticketType } from './format';
import { CategoryField, LimitedTicketDetail, TicketDetail, ticketStates } from './ticket-detail';
import { RequestType, requestTypes, submitTicket, TicketImageField, TicketTypeField } from './ticket-create-fields';
import { Await, Badge, DateFilters, Empty, Field, Filter, Form, input, Modal, NewButton, PageActions, Pagination, SearchBox } from './ui';

function RequestEditor({ close }: { close: () => void }) {
  const { saved } = useWorkspace();
  const [kind, setKind] = useState<RequestType>('support');
  return <Modal title="Nueva solicitud a TIC" close={close}>
    <Form close={close} submitLabel="Enviar solicitud"
      done={() => { close(); saved('Solicitud registrada.'); }}
      submit={data => submitTicket('/portal/tickets', {
        title: input(data,'title'), description: input(data,'description'), kind,
        category: kind === 'support' ? input(data,'category') : undefined, impact: input(data,'impact'),
      }, data)}>
      <TicketTypeField value={kind} onChange={setKind} />
      <Field label="Asunto"><input name="title" maxLength={160} required /></Field>
      <Field label="Descripción"><textarea name="description" maxLength={2000} required
        placeholder={kind === 'supply' ? 'Indica el consumible, el equipo y si necesitas un cambio o una recarga.' : undefined} /></Field>
      {kind === 'support' && <CategoryField />}
      <Field label="Impacto sobre el servicio"><select name="impact" defaultValue="" required aria-describedby="impact-help">
        <option value="" disabled>Selecciona el impacto</option>
        {Object.entries(impactLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></Field>
      <p className="form-note" id="impact-help">TIC usará este dato como referencia al clasificar la solicitud.</p>
      <TicketImageField />
    </Form>
  </Modal>;
}

export function PortalPage() {
  const { user, version } = useWorkspace();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [kind, setKind] = useState('');
  const [dates, setDates] = useState({ from: '', to: '' });
  const [active, setActive] = useState<'new' | { ticket: PortalTicket; tab: 'overview' | 'chat' }>();
  const close = () => setActive(undefined);
  const { load, pagination } = usePage<Page<PortalTicket>>('/portal/tickets', { status, kind, q: search, ...dates }, version);
  if (user.area_id === null) return <section className="card">
    <Empty label="Pide a TIC que asigne un área a tu cuenta para consultar o enviar solicitudes." />
  </section>;
  return <>
    <PageActions><NewButton onClick={() => setActive('new')}>Nueva solicitud</NewButton></PageActions>
    <section className="card">
      <div className="toolbar">
        <SearchBox placeholder="Buscar por número o asunto propio" value={search} onChange={setSearch} />
        <Filter label="Tipo de solicitud" value={kind} onChange={setKind}>
          <option value="">Todos los tipos</option>{Object.entries(requestTypes).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
        </Filter>
        <Filter label="Estado de la solicitud" value={status} onChange={setStatus}>
          <option value="">Solicitudes activas</option>{ticketStates.filter(key => key !== 'closed')
            .map(key => <option key={key} value={key}>{labels[key]}</option>)}
        </Filter>
        <DateFilters label="Fecha de creación" value={dates} onChange={setDates} />
      </div>
      <Await load={load}>{data => <>
        {data.items.length ? <ul className="ticket-grid">{data.items.map(ticket => <li key={ticket.id} className="ticket-card">
          <div className="ticket-card-meta"><span>#{ticket.id} · {ticketType(ticket.kind)} · {labels[ticket.category]}</span><Badge value={ticket.status} /></div>
          <h2>{ticket.title ?? 'Solicitud del área'}</h2>
          {ticket.owned && <>
            <p className="multiline">{ticket.description}</p>
            <p><strong>Responsable</strong> · {ticket.assignee_name ?? 'Por asignar'}</p>
          </>}
          {ticket.estimated_resolution_on && <p>Solución prevista {dateOnly(ticket.estimated_resolution_on)}</p>}
          {ticket.status === 'resolved' && <p>Pendiente de cierre por TIC</p>}
          <div className="ticket-actions">
            <button className="button small" onClick={() => setActive({ ticket, tab: 'overview' })}>
              {ticket.owned ? 'Abrir solicitud' : 'Ver estado'}
            </button>
            {ticket.owned && <button className="button small" onClick={() => setActive({ ticket, tab: 'chat' })}>Conversación</button>}
          </div>
        </li>)}</ul> : <Empty label="No hay solicitudes activas para esta búsqueda." />}
        <Pagination data={data} {...pagination} />
      </>}</Await>
    </section>
    {active === 'new' && <RequestEditor close={close} />}
    {active && active !== 'new' && (active.ticket.owned
      ? <TicketDetail portal ticket={{ ...active.ticket, title: active.ticket.title ?? 'Solicitud' }} initialTab={active.tab} close={close} />
      : <LimitedTicketDetail ticket={active.ticket} close={close} />)}
  </>;
}
