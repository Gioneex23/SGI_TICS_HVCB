import { useState } from 'react';
import { api, areaRows, Asset, Cost, EventRow, Ticket, useData } from './api';
import { useWorkspace } from './context';
import { dateOnly, dateTime, labels, matches, money, today } from './format';
import { AreaOptions } from './inventory';
import { Await, Badge, Cell, Field, Filter, Form, input, Modal, NewButton, optional, optionalId, SearchBox, Table, Timeline } from './ui';

function TicketEditor({ close, assets }: { close: () => void; assets: Asset[] }) {
  const { area, saved } = useWorkspace();
  const [areaId, setAreaId] = useState(area);
  const [assetId, setAssetId] = useState('');
  const [kind, setKind] = useState('support');
  const validAssets = areaId ? areaRows(assets, areaId).filter(asset => asset.status !== 'retired') : [];
  return <Modal title="Crear ticket" close={close}><Form close={close} disabled={kind === 'repair' && !validAssets.length}
    done={() => { close(); saved('Ticket creado.'); }}
    submit={form => api('/tickets', { method: 'POST', body: {
      area_id: Number(areaId), asset_id: Number(assetId) || null, title: input(form, 'title'),
      description: input(form, 'description'), kind, priority: input(form, 'priority'),
    } })}>
    <Field label="Asunto"><input name="title" required maxLength={160} /></Field>
    <Field label="Descripción"><textarea name="description" required maxLength={2000} /></Field>
    <Field label="Área"><select value={areaId} required onChange={event => {
      setAreaId(event.target.value); setAssetId('');
    }}><AreaOptions /></select></Field>
    <div className="field-grid">
      <Field label="Tipo"><select value={kind} onChange={event => setKind(event.target.value)}>
        <option value="support">Soporte</option><option value="repair">Reparación</option>
      </select></Field>
      <Field label="Prioridad"><select name="priority" defaultValue="normal">
        {['low','normal','high','urgent'].map(key => <option key={key} value={key}>{labels[key]}</option>)}
      </select></Field>
    </div>
    <Field label={kind === 'repair' ? 'Equipo requerido' : 'Equipo vinculado (opcional)'}>
      <select required={kind === 'repair'} value={assetId} disabled={!areaId} onChange={event => setAssetId(event.target.value)}>
        <option value="">{kind === 'repair' ? (validAssets.length ? 'Selecciona un equipo' : 'Sin equipos en el área') : 'Sin equipo'}</option>
        {validAssets.map(item => <option key={item.id} value={item.id}>{item.tag} · {item.name}</option>)}
      </select>
    </Field>
  </Form></Modal>;
}

function TicketDetails({ ticket, close }: { ticket: Ticket; close: () => void }) {
  const history = useData<EventRow[]>(`/tickets/${ticket.id}/history`);
  return <Modal title={`Ticket #${ticket.id}`} close={close}>
    <h3>{ticket.title}</h3><p className="multiline">{ticket.description}</p>
    <dl className="details">
      <dt>Tipo</dt><dd>{labels[ticket.kind]}</dd><dt>Estado</dt><dd><Badge value={ticket.status} /></dd>
      <dt>Área</dt><dd>{ticket.area_name}</dd><dt>Equipo</dt><dd>{ticket.asset_tag ?? '—'}</dd>
      <dt>Registró</dt><dd>{ticket.creator_name} · {dateTime(ticket.created_at)}</dd>
      {ticket.resolution && <><dt>Solución</dt><dd>{ticket.resolution}</dd></>}
    </dl>
    <h3>Historial del ticket</h3><Await load={history}>{rows => <Timeline rows={rows} />}</Await>
  </Modal>;
}

export function TicketsPage() {
  const { area, version, canWrite, saved } = useWorkspace();
  const load = useData<Ticket[]>('/tickets', version);
  const assets = useData<Asset[]>('/assets', version);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [kind, setKind] = useState('');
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
    </div><Await load={load}>{rows => <Table key={area + status + kind + search} rows={areaRows(rows, area).filter(ticket =>
      (!status || status === ticket.status) && (!kind || kind === ticket.kind) &&
      matches(search, ticket.title, ticket.asset_tag, String(ticket.id), ticket.area_name))}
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
    {modal === 'new' && (assets.data ? <TicketEditor close={close} assets={assets.data} />
      : <Modal title="Crear ticket" close={close}><Await load={assets}>{() => null}</Await></Modal>)}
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

function CostEditor({ close, assets, tickets }: { close: () => void; assets: Asset[]; tickets: Ticket[] }) {
  const { area, saved } = useWorkspace();
  const [assetId, setAssetId] = useState('');
  const options = assets.filter(asset => !area || String(asset.area_id) === area ||
    tickets.some(ticket => String(ticket.area_id) === area && ticket.asset_id === asset.id));
  return <Modal title="Registrar costo" close={close}><Form close={close} disabled={!options.length}
    done={() => { close(); saved('Costo registrado.'); }}
    submit={form => api('/costs', { method: 'POST', body: {
      asset_id: Number(assetId), ticket_id: optionalId(form, 'ticket'), kind: input(form, 'kind'),
      amount: input(form, 'amount').replace(',', '.'), description: input(form, 'description'), incurred_on: input(form, 'date'),
    } })}>
    <Field label="Equipo"><select required value={assetId} onChange={event => setAssetId(event.target.value)}>
      <option value="" disabled>{options.length ? 'Selecciona un equipo' : 'Sin equipos registrados'}</option>
      {options.map(item => <option key={item.id} value={item.id}>{item.tag} · {item.name}</option>)}
    </select></Field>
    <Field label="Ticket relacionado (opcional)"><select key={assetId} name="ticket" defaultValue="" disabled={!assetId}>
      <option value="">Sin ticket</option>{tickets.filter(ticket => String(ticket.asset_id) === assetId).map(ticket =>
        <option key={ticket.id} value={ticket.id}>#{ticket.id} · {ticket.title}</option>)}
    </select></Field>
    <div className="field-grid">
      <Field label="Tipo"><select name="kind">{['repair','replacement','other'].map(key =>
        <option key={key} value={key}>{labels[key]}</option>)}</select></Field>
      <Field label="Monto (USD)"><input name="amount" inputMode="decimal" pattern="[0-9]{1,10}([.,][0-9]{1,2})?" required placeholder="0,00" /></Field>
    </div>
    <Field label="Fecha del gasto"><input type="date" name="date" required defaultValue={today()} /></Field>
    <Field label="Concepto"><textarea name="description" required maxLength={1000} /></Field>
  </Form></Modal>;
}

export function CostsPage() {
  const { area, version, canWrite } = useWorkspace();
  const load = useData<Cost[]>('/costs', version);
  const assets = useData<Asset[]>('/assets', version);
  const tickets = useData<Ticket[]>('/tickets', version);
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState('');
  const [creating, setCreating] = useState(false);
  const close = () => setCreating(false);
  return <>
    <section className="card"><div className="toolbar">
      <SearchBox value={search} onChange={setSearch} placeholder="Buscar concepto, equipo o ticket" />
      <Filter label="Tipo de costo" value={kind} onChange={setKind}>
        <option value="">Todos los tipos</option>{['repair','replacement','other'].map(key => <option key={key} value={key}>{labels[key]}</option>)}
      </Filter>
      {canWrite && <NewButton onClick={() => setCreating(true)}>Registrar costo</NewButton>}
    </div><Await load={load}>{data => {
      const rows = areaRows(data, area).filter(row => (!kind || row.kind === kind) &&
        matches(search, row.asset_name, row.asset_tag, row.description, row.ticket_id?.toString()));
      return <><div className="table-summary"><span>{rows.length} costos</span>
        <strong>Total visible {money(rows.reduce((sum, row) => sum + Math.round(Number(row.amount) * 100), 0) / 100)}</strong></div>
        <Table key={area + kind + search} rows={rows} rowKey={row => row.id} columns={[
          { header: 'Concepto', cell: row => <Cell primary={row.description} secondary={row.ticket_id ? `Ticket #${row.ticket_id}` : row.actor_name} /> },
          { header: 'Equipo', cell: row => <Cell primary={row.asset_tag} secondary={row.area_name} /> },
          { header: 'Tipo', cell: row => <Badge value={row.kind} /> },
          { header: 'Fecha', cell: row => dateOnly(row.incurred_on) },
          { header: 'Monto', cell: row => <strong>{money(row.amount)}</strong> },
        ]} /></>;
    }}</Await></section>
    {creating && (assets.data && tickets.data ? <CostEditor close={close} assets={assets.data} tickets={tickets.data} />
      : <Modal title="Registrar costo" close={close}><Await load={assets}>{() => <Await load={tickets}>{() => null}</Await>}</Await></Modal>)}
  </>;
}
