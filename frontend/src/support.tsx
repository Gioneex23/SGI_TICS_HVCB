import { useState } from 'react';
import { api, Choice, Page, Ticket, usePage } from './api';
import { useWorkspace } from './context';
import { labels } from './format';
import { assetOptions, RemotePicker } from './picker';
import { CategoryField, TicketDetail, ticketCategories, ticketStates } from './ticket-detail';
import { Await, Badge, Cell, Field, Filter, Form, input, Modal, NewButton, PagedTable, SearchBox } from './ui';

function TicketEditor({ close }: { close: () => void }) {
  const { selectedArea, saved } = useWorkspace();
  const [area, setArea] = useState(selectedArea);
  const [asset, setAsset] = useState<Choice | null>(null);
  const [kind, setKind] = useState('support');
  return <Modal title="Crear ticket" close={close}><Form close={close} disabled={!area || (kind === 'repair' && !asset)}
    done={() => { close(); saved('Ticket creado.'); }}
    submit={form => api('/tickets', { method: 'POST', body: {
      area_id: area?.id, asset_id: asset?.id ?? null, title: input(form, 'title'),
      description: input(form, 'description'), kind, priority: input(form, 'priority'), category: input(form, 'category'),
    } })}>
    <Field label="Asunto"><input name="title" required maxLength={160} /></Field>
    <Field label="Descripción"><textarea name="description" required maxLength={2000} /></Field>
    <CategoryField />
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

export function TicketsPage() {
  const { area, version, canWrite } = useWorkspace();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');
  const [queue, setQueue] = useState('');
  const { load, setPage } = usePage<Page<Ticket>>('/tickets', { area, status, category, queue, q: search }, version);
  const [modal, setModal] = useState<'new' | Ticket>();
  const close = () => setModal(undefined);
  return <>
    <section className="card"><div className="toolbar">
      <SearchBox value={search} onChange={setSearch} placeholder="Buscar por asunto, equipo o número" />
      <Filter label="Estado del ticket" value={status} onChange={setStatus}>
        <option value="">Todos los estados</option>{ticketStates.map(key => <option key={key} value={key}>{labels[key]}</option>)}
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
    </div><Await load={load}>{data => <PagedTable data={data} onPage={setPage}
      rowKey={row => row.id} columns={[
        { header: 'Ticket', cell: row => <Cell primary={row.title} secondary={'#' + row.id + ' · ' + row.area_name} /> },
        { header: 'Categoría', cell: row => labels[row.category] },
        { header: 'Prioridad', cell: row => <Badge value={row.priority} /> },
        { header: 'Estado', cell: row => <Badge value={row.status} /> },
        { header: 'Responsable', cell: row => row.assignee_name ?? 'Sin asignar' },
        { header: 'Acciones', cell: row => <button className="button small" onClick={() => setModal(row)}>Ver</button> },
      ]} />}</Await></section>
    {modal === 'new' && <TicketEditor close={close} />}
    {modal && modal !== 'new' && <TicketDetail ticket={modal} close={close} />}
  </>;
}
