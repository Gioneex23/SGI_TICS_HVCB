import { useState } from 'react';
import { api, areaRows, Asset, EventRow, FixedAsset, Loan, useData } from './api';
import { useWorkspace } from './context';
import { dateOnly, dateTime, labels, matches, today } from './format';
import { Await, Badge, Cell, Field, Filter, Form, input, Modal, NewButton, optional, optionalId, SearchBox, Table, Timeline } from './ui';

export function AreaOptions() {
  const { areas } = useWorkspace();
  return <><option value="" disabled>Selecciona un área</option>{areas.map(area =>
    <option key={area.id} value={area.id}>{area.name}</option>)}</>;
}

function AssetEditor({ asset, close }: { asset?: Asset; close: () => void }) {
  const { area, version, warehouses, saved } = useWorkspace();
  const linked = useData<FixedAsset[]>('/fixed-assets', version);
  const [areaId, setAreaId] = useState(String(asset?.area_id ?? area));
  const [warehouseId, setWarehouseId] = useState(String(asset?.warehouse_id ?? ''));
  const done = () => { close(); saved(asset ? 'Equipo actualizado.' : 'Equipo registrado.'); };
  return <Modal title={asset ? 'Editar equipo' : 'Registrar equipo'} close={close}><Await load={linked}>{fixed =>
    <Form close={close} done={done} submit={form => api(asset ? '/assets/' + asset.id : '/assets', {
      method: asset ? 'PATCH' : 'POST',
      body: {
        tag: input(form, 'tag'), name: input(form, 'name'), category: input(form, 'category'),
        serial: optional(form, 'serial'), area_id: Number(areaId), warehouse_id: Number(warehouseId) || null,
        fixed_asset_id: optionalId(form, 'fixed'),
      },
    })}>
      <div className="field-grid">
        <Field label="Código TIC"><input name="tag" required maxLength={50} defaultValue={asset?.tag} /></Field>
        <Field label="Número de serie"><input name="serial" maxLength={100} defaultValue={asset?.serial ?? ''} /></Field>
      </div>
      <Field label="Nombre del equipo"><input name="name" required maxLength={140} defaultValue={asset?.name} /></Field>
      <Field label="Categoría"><input name="category" required maxLength={80} defaultValue={asset?.category} placeholder="Ej. Computador, impresora" /></Field>
      <div className="field-grid">
        <Field label="Área responsable"><select value={areaId} required disabled={!!asset && asset.status !== 'available'}
          onChange={event => { setAreaId(event.target.value); setWarehouseId(''); }}><AreaOptions /></select></Field>
        <Field label="Bodega"><select value={warehouseId} disabled={!areaId || (!!asset && asset.status !== 'available')}
          onChange={event => setWarehouseId(event.target.value)}><option value="">Sin bodega</option>
          {warehouses.filter(warehouse => String(warehouse.area_id) === areaId && warehouse.kind === 'equipment').map(warehouse =>
            <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}</select></Field>
      </div>
      <Field label="Vínculo con Activos Fijos"><select name="fixed" defaultValue={asset?.fixed_asset_id ?? ''}>
        <option value="">Sin vínculo</option>{fixed.filter(item => !item.equipment_tag || item.id === asset?.fixed_asset_id)
          .map(item => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}
      </select></Field>
    </Form>}</Await></Modal>;
}

function AssetHistory({ asset, close }: { asset: Asset; close: () => void }) {
  const load = useData<EventRow[]>(`/assets/${asset.id}/history`);
  return <Modal title={`Historial · ${asset.tag}`} close={close}>
    <p className="form-note">{asset.name}</p><Await load={load}>{rows => <Timeline rows={rows} />}</Await>
  </Modal>;
}

export function AssetsPage() {
  const { area, version, canWrite, admin, saved } = useWorkspace();
  const load = useData<Asset[]>('/assets', version);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [modal, setModal] = useState<{ mode: 'new' } | { mode: 'edit' | 'history' | 'retire'; asset: Asset }>();
  const close = () => setModal(undefined);
  return <>
    <section className="card">
      <div className="toolbar">
        <SearchBox value={search} onChange={setSearch} placeholder="Buscar por equipo, código o serie" />
        <Filter label="Estado del equipo" value={status} onChange={setStatus}>
          <option value="">Todos los estados</option>{['available','loaned','maintenance','retired'].map(key =>
            <option key={key} value={key}>{labels[key]}</option>)}
        </Filter>
        {canWrite && <NewButton onClick={() => setModal({ mode: 'new' })}>Registrar equipo</NewButton>}
      </div>
      <Await load={load}>{assets => <Table key={area + status + search} rows={areaRows(assets, area).filter(asset =>
        (!status || asset.status === status) && matches(search, asset.name, asset.tag, asset.serial, asset.fixed_code, asset.category))}
        rowKey={asset => asset.id} columns={[
          { header: 'Equipo', cell: asset => <Cell primary={asset.name} secondary={asset.tag + ' · ' + asset.category} /> },
          { header: 'Área y bodega', cell: asset => <Cell primary={asset.area_name} secondary={asset.warehouse_name} /> },
          { header: 'Activo fijo', cell: asset => asset.fixed_code ?? '—' },
          { header: 'Estado', cell: asset => <Badge value={asset.status} /> },
          { header: 'Acciones', cell: asset => <div className="table-actions">
            <button className="button small" onClick={() => setModal({ mode: 'history', asset })}>Historial</button>
            {canWrite && <button className="button small" onClick={() => setModal({ mode: 'edit', asset })}>Editar</button>}
            {admin && asset.status === 'available' && <button className="button small" onClick={() => setModal({ mode: 'retire', asset })}>Baja</button>}
          </div> },
        ]} />}</Await>
    </section>
    {modal?.mode === 'new' && <AssetEditor close={close} />}
    {modal?.mode === 'edit' && <AssetEditor close={close} asset={modal.asset} />}
    {modal?.mode === 'history' && <AssetHistory close={close} asset={modal.asset} />}
    {modal?.mode === 'retire' && <Modal title={`Dar de baja · ${modal.asset.tag}`} close={close}>
      <Form close={close} submitLabel="Confirmar baja" done={() => { close(); saved('Baja registrada.'); }}
        submit={form => api(`/assets/${modal.asset.id}/retire`, { method: 'POST', body: { reason: input(form, 'reason') } })}>
        <p className="form-note">El equipo quedará fuera de servicio y se conservará su historial.</p>
        <Field label="Motivo de la baja"><textarea name="reason" required maxLength={1000} /></Field>
      </Form>
    </Modal>}
  </>;
}

function loanState(loan: Loan) {
  if (loan.returned_at) return 'returned_loan';
  return loan.due_on < today() ? 'overdue' : 'active';
}

export function LoansPage() {
  const { area, version, canWrite, saved } = useWorkspace();
  const load = useData<Loan[]>('/loans', version);
  const available = useData<Asset[]>('/assets', version);
  const [filter, setFilter] = useState('');
  const [search, setSearch] = useState('');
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
    </div><Await load={load}>{rows => <Table key={area + filter + search} rows={areaRows(rows, area).filter(loan =>
      (!filter || filter === loanState(loan)) && matches(search, loan.asset_name, loan.asset_tag, loan.borrower))}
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
    {modal === 'new' && <Modal title="Registrar préstamo" close={close}><Await load={available}>{assets => {
      const options = areaRows(assets, area).filter(asset => asset.status === 'available');
      return <Form close={close} disabled={!options.length} done={() => { close(); saved('Préstamo registrado.'); }}
        submit={form => api('/loans', { method: 'POST', body: {
          asset_id: Number(input(form, 'asset')), borrower: input(form, 'borrower'), due_on: input(form, 'due'), note: optional(form, 'note'),
        } })}>
        <Field label="Equipo disponible"><select name="asset" required defaultValue="">
          <option value="" disabled>{options.length ? 'Selecciona un equipo' : 'No hay equipos disponibles'}</option>
          {options.map(item => <option key={item.id} value={item.id}>{item.tag} · {item.name}</option>)}
        </select></Field>
        <Field label="Persona o servicio responsable"><input name="borrower" maxLength={140} required /></Field>
        <Field label="Fecha prevista de devolución"><input type="date" name="due" min={today()} required /></Field>
        <Field label="Observación"><textarea name="note" maxLength={1000} /></Field>
      </Form>;
    }}</Await></Modal>}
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
