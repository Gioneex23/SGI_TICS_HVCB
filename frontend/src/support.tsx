import { useState } from 'react';
import { api, Choice, EventRow, Page, Ticket, usePage } from './api';
import { useWorkspace } from './context';
import { dateTime, labels } from './format';
import { assetOptions, RemotePicker } from './picker';
import { Await, Badge, Cell, Field, Filter, Form, input, Modal, NewButton, optional, PagedTable, Pagination, SearchBox, Timeline } from './ui';

function TicketEditor({ close }: { close: () => void }) {
  const { selectedArea, saved } = useWorkspace();
  const [area, setArea] = useState(selectedArea);
  const [asset, setAsset] = useState<Choice | null>(null);
  const [kind, setKind] = useState('support');
  return <Modal title="Crear ticket" close={close}><Form close={close} disabled={!area || (kind === 'repair' && !asset)}
    done={() => { close(); saved('Ticket creado.'); }}
    submit={form => api('/tickets', { method: 'POST', body: {
      area_id: area?.id, asset_id: asset?.id ?? null, title: input(form, 'title'),
      description: input(form, 'description'), kind, priority: input(form, 'priority'),
    } })}>
    <Field label="Asunto"><input name="title" required maxLength={160} /></Field>
    <Field label="Descripción"><textarea name="description" required maxLength={2000} /></Field>
    <RemotePicker label="Área" path="/areas/options" value={area}
      onChange={option => { setArea(option); setAsset(null); }} />
    <div className="field-grid">
      <Field label="Tipo"><select value={kind} onChange={event => setKind(event.target.value)}>
        <option value="support">Soporte</option><option value="repair">Reparación</option>
      </select></Field>
      <Field label="Prioridad"><select name="priority" defaultValue="normal">
        {['low','normal','high','urgent'].map(key => <option key={key} value={key}>{labels[key]}</option>)}
      </select></Field>
    </div>
    <RemotePicker label={kind === 'repair' ? 'Equipo requerido' : 'Equipo vinculado (opcional)'}
      disabled={!area} path={assetOptions('ticket', area?.id)} value={asset} onChange={setAsset}
      placeholder={area ? 'Busca por código, nombre o serie' : 'Primero selecciona un área'} />
  </Form></Modal>;
}

function TicketDetails({ ticket, close }: { ticket: Ticket; close: () => void }) {
  const { load, setPage } = usePage<Page<EventRow>>(`/tickets/${ticket.id}/history`, {});
  return <Modal title={`Ticket #${ticket.id}`} close={close}>
    <h3>{ticket.title}</h3><p className="multiline">{ticket.description}</p>
    <dl className="details">
      <dt>Tipo</dt><dd>{labels[ticket.kind]}</dd><dt>Estado</dt><dd><Badge value={ticket.status} /></dd>
      <dt>Área</dt><dd>{ticket.area_name}</dd><dt>Equipo</dt><dd>{ticket.asset_tag ?? '—'}</dd>
      <dt>Registró</dt><dd>{ticket.creator_name} · {dateTime(ticket.created_at)}</dd>
      {ticket.resolution && <><dt>Solución</dt><dd>{ticket.resolution}</dd></>}
    </dl>
    <h3>Historial del ticket</h3><Await load={load}>{data =>
      <><Timeline rows={data.items} /><Pagination data={data} onPage={setPage} /></>}</Await>
  </Modal>;
}

export function TicketsPage() {
  const { area, version, canWrite, saved } = useWorkspace();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [kind, setKind] = useState('');
  const { load, setPage } = usePage<Page<Ticket>>('/tickets', { area, status, kind, q: search }, version);
  const [modal, setModal] = useState<'new' | { ticket: Ticket; details: boolean }>();
  const close = () => setModal(undefined);
  return <>
    <section className="card"><div className="toolbar">
      <SearchBox value={search} onChange={setSearch} placeholder="Buscar por asunto, equipo o número" />
      <Filter label="Estado del ticket" value={status} onChange={setStatus}>
        <option value="">Todos los estados</option>{['open','in_progress','resolved'].map(key => <option key={key} value={key}>{labels[key]}</option>)}
      </Filter>
      <Filter label="Tipo de ticket" value={kind} onChange={setKind}>
        <option value="">Todos los tipos</option><option value="support">Soporte</option><option value="repair">Reparación</option>
      </Filter>
      {canWrite && <NewButton onClick={() => setModal('new')}>Crear ticket</NewButton>}
    </div><Await load={load}>{data => <PagedTable data={data} onPage={setPage}
      rowKey={row => row.id} columns={[
        { header: 'Ticket', cell: row => <Cell primary={row.title} secondary={`#${row.id} · ${row.area_name}`} /> },
        { header: 'Tipo', cell: row => <Badge value={row.kind} /> },
        { header: 'Prioridad', cell: row => <Badge value={row.priority} /> },
        { header: 'Estado', cell: row => <Badge value={row.status} /> },
        { header: 'Acciones', cell: row => <div className="table-actions">
          <button className="button small" onClick={() => setModal({ ticket: row, details: true })}>Ver</button>
          {canWrite && row.status !== 'resolved' && <button className="button small" onClick={() =>
            setModal({ ticket: row, details: false })}>{row.status === 'open' ? 'Iniciar' : 'Resolver'}</button>}
        </div> },
      ]} />}</Await></section>
    {modal === 'new' && <TicketEditor close={close} />}
    {modal && modal !== 'new' && (modal.details ? <TicketDetails ticket={modal.ticket} close={close} />
      : <Modal title={`${modal.ticket.status === 'open' ? 'Iniciar' : 'Resolver'} ticket #${modal.ticket.id}`} close={close}>
        <Form close={close} done={() => { close(); saved('Estado del ticket actualizado.'); }}
          submit={form => api(`/tickets/${modal.ticket.id}/status`, { method: 'PATCH', body: {
            status: modal.ticket.status === 'open' ? 'in_progress' : 'resolved', detail: optional(form, 'detail'),
          } })}>
          <p className="form-note">{modal.ticket.title}</p>
          <Field label={modal.ticket.status === 'open' ? 'Nota de inicio (opcional)' : 'Solución aplicada'}>
            <textarea name="detail" required={modal.ticket.status !== 'open'} maxLength={2000} />
          </Field>
        </Form>
      </Modal>)}
  </>;
}
