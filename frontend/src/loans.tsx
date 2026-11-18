import { useState } from 'react';
import { api, Choice, Loan, Page, usePage } from './api';
import { useWorkspace } from './context';
import { dateOnly, dateTime, labels, today } from './format';
import { assetOptions, RemotePicker } from './picker';
import { Await, Badge, Cell, Field, Filter, Form, input, Modal, NewButton, optional, PagedTable, SearchBox } from './ui';

function loanState(loan: Loan) {
  if (loan.returned_at) return 'returned_loan';
  return loan.due_on < today() ? 'overdue' : 'active';
}

function LoanEditor({ close }: { close: () => void }) {
  const { area, saved } = useWorkspace();
  const [asset, setAsset] = useState<Choice | null>(null);
  return <Modal title="Registrar préstamo" close={close}>
    <Form close={close} disabled={!asset} done={() => { close(); saved('Préstamo registrado.'); }}
      submit={form => api('/loans', { method: 'POST', body: {
        asset_id: asset?.id, borrower: input(form, 'borrower'), due_on: input(form, 'due'), note: optional(form, 'note'),
      } })}>
      <RemotePicker label="Equipo disponible" value={asset} onChange={setAsset} path={assetOptions('loan', area)} />
      <Field label="Persona o servicio responsable"><input name="borrower" maxLength={140} required /></Field>
      <Field label="Fecha prevista de devolución"><input type="date" name="due" min={today()} required /></Field>
      <Field label="Observación"><textarea name="note" maxLength={1000} /></Field>
    </Form>
  </Modal>;
}

export function LoansPage() {
  const { area, version, canWrite, saved } = useWorkspace();
  const [filter, setFilter] = useState('');
  const [search, setSearch] = useState('');
  const { load, setPage } = usePage<Page<Loan>>('/loans', { area, status: filter, q: search }, version);
  const [modal, setModal] = useState<'new' | { loan: Loan; details: boolean }>();
  const close = () => setModal(undefined);
  return <>
    <section className="card"><div className="toolbar">
      <SearchBox value={search} onChange={setSearch} placeholder="Buscar equipo o responsable" />
      <Filter label="Estado del préstamo" value={filter} onChange={setFilter}>
        <option value="">Todos los estados</option>{['active','overdue','returned_loan'].map(key =>
          <option key={key} value={key}>{labels[key]}</option>)}
      </Filter>
      {canWrite && <NewButton onClick={() => setModal('new')}>Nuevo préstamo</NewButton>}
    </div><Await load={load}>{data => <PagedTable data={data} onPage={setPage}
      rowKey={row => row.id} columns={[
        { header: 'Equipo', cell: row => <Cell primary={row.asset_name} secondary={row.asset_tag} /> },
        { header: 'Responsable', cell: row => <Cell primary={row.borrower} secondary={row.area_name} /> },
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
