import { useState } from 'react';
import { api, Choice, Cost, Page, usePage } from './api';
import { useWorkspace } from './context';
import { dateOnly, labels, money, today } from './format';
import { assetOptions, RemotePicker, WorkspaceAreaFilter } from './picker';
import { Await, Badge, Cell, DateFilters, Field, Filter, Form, input, Modal, NewButton, PageActions, PagedTable, SearchBox } from './ui';

function CostEditor({ close }: { close: () => void }) {
  const { area, saved } = useWorkspace();
  const [asset, setAsset] = useState<Choice | null>(null);
  const [ticket, setTicket] = useState<Choice | null>(null);
  return <Modal title="Registrar costo" close={close}><Form close={close} disabled={!asset}
    done={() => { close(); saved('Costo registrado.'); }}
    submit={form => api('/costs', { method: 'POST', body: {
      asset_id: asset?.id, ticket_id: ticket?.id ?? null, kind: input(form, 'kind'),
      amount: input(form, 'amount').replace(',', '.'), description: input(form, 'description'), incurred_on: input(form, 'date'),
    } })}>
    <RemotePicker label="Equipo" path={assetOptions('cost', area)} value={asset} onChange={setAsset} />
    <RemotePicker label="Ticket relacionado (opcional)" path="/tickets/options" value={ticket} onChange={setTicket}
      placeholder="Busca por número o asunto" />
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
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState('');
  const [dates, setDates] = useState({ from: '', to: '' });
  const { load, pagination } = usePage<Page<Cost> & { amount: string }>('/costs', { area, kind, q: search, ...dates }, version);
  const [creating, setCreating] = useState(false);
  const close = () => setCreating(false);
  return <>
    {canWrite && <PageActions><NewButton onClick={() => setCreating(true)}>Registrar costo</NewButton></PageActions>}
    <section className="card"><div className="toolbar">
      <SearchBox value={search} onChange={setSearch} placeholder="Buscar concepto, equipo o ticket" />
      <WorkspaceAreaFilter />
      <Filter label="Tipo de costo" value={kind} onChange={setKind}>
        <option value="">Todos los tipos</option>{['repair','replacement','other'].map(key => <option key={key} value={key}>{labels[key]}</option>)}
      </Filter>
      <DateFilters label="Fecha del gasto" value={dates} onChange={setDates} />
    </div>
    <Await load={load}>{data => <>
      <div className="table-summary"><span>{data.total} costos</span>
        <strong>Total filtrado {money(data.amount)}</strong></div>
        <PagedTable data={data} {...pagination} rowKey={row => row.id} columns={[
          { header: 'Concepto', cell: row => <Cell primary={row.description} secondary={row.ticket_id ? `Ticket #${row.ticket_id}` : row.actor_name} /> },
          { header: 'Equipo', cell: row => <Cell primary={row.asset_tag} secondary={row.area_name} /> },
          { header: 'Tipo', cell: row => <Badge value={row.kind} /> },
          { header: 'Fecha', cell: row => dateOnly(row.incurred_on) },
          { header: 'Monto', cell: row => <strong>{money(row.amount)}</strong> },
        ]} /></>}</Await></section>
    {creating && <CostEditor close={close} />}
  </>;
}
