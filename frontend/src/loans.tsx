import { useState } from 'react';
import { api, Choice, Loan, Page, queryPath, usePage } from './api';
import { useWorkspace } from './context';
import { dateOnly, dateTime, labels, today } from './format';
import { assetOptions, RemotePicker, WorkspaceAreaFilter } from './picker';
import { Await, Badge, Cell, DateFilters, Field, Filter, Form, input, Modal, NewButton, optional, PageActions, PagedTable, SearchBox } from './ui';

function loanState(loan: Loan) {
  if (loan.returned_at) return 'returned_loan';
  const date = today();
  if (loan.due_on === date) return 'due_today';
  return loan.due_on < date ? 'overdue' : 'active';
}

function LoanEditor({ close }: { close: () => void }) {
  const { selectedArea, user, saved } = useWorkspace();
  const [asset, setAsset] = useState<Choice | null>(null);
  const [area, setArea] = useState<Choice | null>(selectedArea);
  const [borrower, setBorrower] = useState<Choice | null>(null);
  const [issuer, setIssuer] = useState<Choice | null>({ id: user.id, label: user.name });
  return <Modal title="Registrar préstamo" close={close}>
    <Form close={close} disabled={!asset || !area || !borrower || !issuer} done={() => { close(); saved('Préstamo registrado.'); }}
      submit={form => api('/loans', { method: 'POST', body: {
        asset_id: asset?.id, area_id: area?.id, borrower_id: borrower?.id, issued_by_id: issuer?.id,
        due_on: input(form, 'due'), note: optional(form, 'note'),
      } })}>
      <RemotePicker label="Equipo disponible" value={asset} onChange={setAsset} path={assetOptions('loan',undefined)} />
      <RemotePicker label="Área receptora" path="/areas/options" value={area}
        onChange={option => { setArea(option); setBorrower(null); }} />
      <RemotePicker label="Responsable del área" path={queryPath('/loans/people', { area: area?.id })}
        value={borrower} onChange={setBorrower} disabled={!area}
        placeholder={area ? 'Busca por nombre o correo' : 'Selecciona el área receptora'} />
      <RemotePicker label="Entregado por TIC" path="/loans/people" value={issuer} onChange={setIssuer}
        placeholder="Busca al administrador que entrega" />
      <Field label="Fecha prevista de devolución"><input type="date" name="due" min={today()} required /></Field>
      <Field label="Observación"><textarea name="note" maxLength={1000} /></Field>
    </Form>
  </Modal>;
}

export function LoansPage() {
  const { area, version, canWrite, saved } = useWorkspace();
  const [filter, setFilter] = useState('');
  const [search, setSearch] = useState('');
  const [dates, setDates] = useState({ from: '', to: '' });
  const { load, pagination } = usePage<Page<Loan>>('/loans', { area, status: filter, q: search, ...dates }, version);
  const [modal, setModal] = useState<'new' | { loan: Loan; details: boolean }>();
  const close = () => setModal(undefined);
  return <>
    {canWrite && <PageActions><NewButton onClick={() => setModal('new')}>Nuevo préstamo</NewButton></PageActions>}
    <section className="card"><div className="toolbar">
      <SearchBox value={search} onChange={setSearch} placeholder="Buscar equipo, área o responsable" />
      <WorkspaceAreaFilter />
      <Filter label="Estado del préstamo" value={filter} onChange={setFilter}>
        <option value="">Todos los estados</option>{['active','due_today','overdue','returned_loan'].map(key =>
          <option key={key} value={key}>{labels[key]}</option>)}
      </Filter>
      <DateFilters label="Fecha de salida" value={dates} onChange={setDates} />
    </div>
    <Await load={load}>{data => <PagedTable data={data} {...pagination}
      rowKey={row => row.id} columns={[
        { header: 'Equipo', cell: row => <Cell primary={row.asset_name} secondary={row.asset_tag} /> },
        { header: 'Recibe', cell: row => <Cell primary={row.borrower} secondary={row.area_name} /> },
        { header: 'Entrega TIC', cell: row => row.issued_by_name ?? '—' },
        { header: 'Salida', cell: row => dateTime(row.checked_out_at) },
        { header: 'Vencimiento', cell: row => dateOnly(row.due_on) },
        { header: 'Estado', cell: row => <Badge value={loanState(row)} /> },
        { header: 'Acciones', cell: row => <div className="table-actions">
          <button className="button small" onClick={() => setModal({ loan: row, details: true })}>Ver</button>
          {canWrite && !row.returned_at && <button className="button small" onClick={() => setModal({ loan: row, details: false })}>Devolver</button>}
        </div> },
      ]} />}</Await></section>
    {modal === 'new' && <LoanEditor close={close} />}
    {modal && modal !== 'new' && <Modal title={modal.details ? `Préstamo #${modal.loan.id}` : 'Registrar devolución'} close={close}>
      <p className="form-note">{modal.loan.asset_name} · {modal.loan.borrower}</p>
      {modal.details ? <dl className="details">
        <dt>Área receptora</dt><dd>{modal.loan.area_name}</dd>
        <dt>Responsable del área</dt><dd>{modal.loan.borrower}</dd>
        <dt>Entregado por TIC</dt><dd>{modal.loan.issued_by_name ?? 'Sin registrar'}</dd>
        <dt>Salida</dt><dd>{dateTime(modal.loan.checked_out_at)}</dd><dt>Vencimiento</dt><dd>{dateOnly(modal.loan.due_on)}</dd>
        <dt>Devolución</dt><dd>{dateTime(modal.loan.returned_at)}</dd><dt>Observación de salida</dt><dd>{modal.loan.note ?? '—'}</dd>
        <dt>Observación de devolución</dt><dd>{modal.loan.return_note ?? '—'}</dd>
      </dl> : <Form close={close} submitLabel="Registrar devolución" done={() => { close(); saved('Devolución registrada.'); }}
        submit={form => api(`/loans/${modal.loan.id}/return`, { method: 'POST', body: { note: optional(form, 'note') } })}>
        <Field label="Observación de devolución"><textarea name="note" maxLength={1000} /></Field>
      </Form>}
    </Modal>}
  </>;
}
