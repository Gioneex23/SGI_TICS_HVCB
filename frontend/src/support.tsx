import { useState } from 'react';
import { Choice, Page, Ticket, usePage } from './api';
import { useWorkspace } from './context';
import { dateOnly, labels, ticketType } from './format';
import { assetOptions, RemotePicker } from './picker';
import { CategoryField, TicketDetail, ticketCategories, ticketStates } from './ticket-detail';
import { RequestType, requestTypes, submitTicket, TicketImageField, TicketTypeField } from './ticket-create-fields';
import { Await, Badge, Cell, DateFilters, Field, Filter, Form, input, Modal, NewButton, PagedTable, SearchBox } from './ui';

const priorities = ['low','normal','high','urgent'];

function TicketEditor({ close }: { close: () => void }) {
  const { selectedArea, saved } = useWorkspace();
  const [area, setArea] = useState(selectedArea);
  const [asset, setAsset] = useState<Choice | null>(null);
  const [type, setType] = useState<RequestType>('support');
  const [repair, setRepair] = useState(false);
  const kind = type === 'support' && repair ? 'repair' : type;
  return <Modal title="Crear ticket" close={close}><Form close={close} disabled={!area || (kind === 'repair' && !asset)}
    done={() => { close(); saved('Ticket creado.'); }}
    submit={form => submitTicket('/tickets', {
      area_id: area?.id, asset_id: asset?.id ?? null, title: input(form, 'title'),
      description: input(form, 'description'), kind, priority: input(form, 'priority'), category: input(form, 'category'),
    }, form)}>
    <TicketTypeField value={type} onChange={setType} />
    <Field label="Asunto"><input name="title" required maxLength={160} /></Field>
    <Field label="Descripción"><textarea name="description" required maxLength={2000}
      placeholder={type === 'supply' ? 'Indica el consumible, el equipo y si necesitas un cambio o una recarga.' : undefined} /></Field>
    <CategoryField />
    <RemotePicker label="Área" path="/areas/options" value={area}
      onChange={option => { setArea(option); setAsset(null); }} />
    <div className="field-grid">
      <Field label="Prioridad"><select name="priority" defaultValue="normal">
        {priorities.map(key => <option key={key} value={key}>{labels[key]}</option>)}
      </select></Field>
      {type === 'support' && <Field label="Atención"><select value={repair ? 'repair' : 'support'}
        onChange={event => setRepair(event.target.value === 'repair')}>
        <option value="support">Soporte general</option><option value="repair">Reparación de equipo</option>
      </select></Field>}
    </div>
    <RemotePicker label={kind === 'repair' ? 'Equipo requerido' : 'Equipo vinculado (opcional)'}
      disabled={!area} path={assetOptions('ticket', area?.id)} value={asset} onChange={setAsset}
      placeholder={area ? 'Busca por código, nombre o serie' : 'Primero selecciona un área'} />
    <TicketImageField />
  </Form></Modal>;
}

export function TicketsPage() {
  const { area, version, canWrite } = useWorkspace();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [kind, setKind] = useState('');
  const [priority, setPriority] = useState('');
  const [category, setCategory] = useState('');
  const [queue, setQueue] = useState('');
  const [dates, setDates] = useState({ from: '', to: '' });
  const { load, pagination } = usePage<Page<Ticket>>('/tickets', { area, kind, status, priority, category, queue, q: search, ...dates }, version);
  const [modal, setModal] = useState<'new' | Ticket>();
  const close = () => setModal(undefined);
  return <>
    <section className="card"><div className="toolbar">
      <SearchBox value={search} onChange={setSearch} placeholder="Buscar por asunto, equipo o número" />
      <Filter label="Tipo de ticket" value={kind} onChange={setKind}>
        <option value="">Todos los tipos</option>{Object.entries(requestTypes).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
      </Filter>
      <Filter label="Estado del ticket" value={status} onChange={setStatus}>
        <option value="">Todos los estados</option>{ticketStates.map(key => <option key={key} value={key}>{labels[key]}</option>)}
      </Filter>
      <Filter label="Prioridad del ticket" value={priority} onChange={setPriority}>
        <option value="">Todas las prioridades</option>{priorities.map(key => <option key={key} value={key}>{labels[key]}</option>)}
      </Filter>
      <Filter label="Categoría del ticket" value={category} onChange={setCategory}>
        <option value="">Todas las categorías</option>{ticketCategories.map(key => <option key={key} value={key}>{labels[key]}</option>)}
      </Filter>
      {canWrite && <>
        <Filter label="Cola de soporte" value={queue} onChange={setQueue}>
          <option value="">Todos los tickets</option><option value="unassigned">Sin asignar</option>
          <option value="mine">Asignados a mí</option>
        </Filter>
        <NewButton onClick={() => setModal('new')}>Crear ticket</NewButton>
      </>}
    </div>
    <div className="filter-row"><DateFilters label="Fecha de creación" value={dates} onChange={setDates} /></div>
    <Await load={load}>{data => <PagedTable data={data} {...pagination}
      rowKey={row => row.id} columns={[
        { header: 'Ticket', cell: row => <Cell primary={row.title} secondary={'#' + row.id + ' · ' + row.area_name} /> },
        { header: 'Tipo', cell: row => ticketType(row.kind) },
        { header: 'Categoría', cell: row => labels[row.category] },
        { header: 'Prioridad', cell: row => <Badge value={row.priority} /> },
        { header: 'Estado', cell: row => <Badge value={row.status} /> },
        { header: 'Responsable', cell: row => row.assignee_name ?? 'Sin asignar' },
        { header: 'Solución prevista', cell: row => dateOnly(row.estimated_resolution_on) },
        { header: 'Acciones', cell: row => <button className="button small" onClick={() => setModal(row)}>Ver</button> },
      ]} />}</Await></section>
    {modal === 'new' && <TicketEditor close={close} />}
    {modal && modal !== 'new' && <TicketDetail ticket={modal} close={close} />}
  </>;
}
