import { useState } from 'react';
import { api, Page, Ticket, usePage } from './api';
import { useWorkspace } from './context';
import { dateTime, labels } from './format';
import { RemotePicker } from './picker';
import { CategoryField, TicketDetail, ticketStates } from './ticket-detail';
import { Await, Badge, Cell, Field, Filter, Form, input, Modal, NewButton, PagedTable, SearchBox } from './ui';

function Severity({ label, name }: { label: string; name: string }) {
  return <Field label={label}><select name={name} defaultValue="medium">
    <option value="low">Bajo</option><option value="medium">Medio</option><option value="high">Alto</option>
  </select></Field>;
}

function RequestEditor({ close }: { close: () => void }) {
  const { selectedArea, saved } = useWorkspace();
  const [area, setArea] = useState(selectedArea);
  return <Modal title="Nueva solicitud de soporte" close={close}>
    <Form close={close} disabled={!area} submitLabel="Enviar solicitud"
      done={() => { close(); saved('Solicitud registrada.'); }}
      submit={data => api('/portal/tickets', { method: 'POST', body: {
        area_id: area?.id, title: input(data,'title'), description: input(data,'description'),
        category: input(data,'category'), impact: input(data,'impact'), urgency: input(data,'urgency'),
      } })}>
      <Field label="Asunto"><input name="title" maxLength={160} required /></Field>
      <Field label="Descripción del problema"><textarea name="description" maxLength={2000} required /></Field>
      <RemotePicker label="Área" path="/areas/options" value={area} onChange={setArea} />
      <CategoryField />
      <div className="field-grid">
        <Severity label="Impacto sobre el servicio" name="impact" />
        <Severity label="Urgencia de atención" name="urgency" />
      </div>
    </Form>
  </Modal>;
}

export function PortalPage() {
  const { area, version } = useWorkspace();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [active, setActive] = useState<'new' | Ticket>();
  const close = () => setActive(undefined);
  const { load, setPage } = usePage<Page<Ticket>>('/portal/tickets', { area, status, q: search }, version);
  return <>
    <section className="card">
      <div className="toolbar">
        <SearchBox placeholder="Buscar por asunto o número" value={search} onChange={setSearch} />
        <Filter label="Estado de la solicitud" value={status} onChange={setStatus}>
          <option value="">Todos los estados</option>{ticketStates.map(key => <option key={key} value={key}>{labels[key]}</option>)}
        </Filter>
        <NewButton onClick={() => setActive('new')}>Nueva solicitud</NewButton>
      </div>
      <Await load={load}>{data => <PagedTable data={data} onPage={setPage} rowKey={row => row.id} columns={[
        { header: 'Solicitud', cell: row => <Cell primary={row.title} secondary={'#' + row.id + ' · ' + row.area_name} /> },
        { header: 'Estado', cell: row => <Badge value={row.status} /> },
        { header: 'Fecha', cell: row => dateTime(row.created_at) },
        { header: 'Acciones', cell: row => <button className="button small" onClick={() => setActive(row)}>Abrir solicitud</button> },
      ]} />}</Await>
    </section>
    {active === 'new' && <RequestEditor close={close} />}
    {active && active !== 'new' && <TicketDetail portal ticket={active} close={close} />}
  </>;
}
