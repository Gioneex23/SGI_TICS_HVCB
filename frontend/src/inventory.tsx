import { useState } from 'react';
import { api, Asset, Choice, EventRow, Page, queryPath, usePage } from './api';
import { useWorkspace } from './context';
import { dateTime, labels } from './format';
import { RemotePicker, warehouseOptions } from './picker';
import { Await, Badge, Cell, DateFilters, Field, Filter, Form, input, Modal, NewButton, optional, PagedTable, Pagination, SearchBox, Timeline } from './ui';

function AssetEditor({ asset, close }: { asset?: Asset; close: () => void }) {
  const { selectedArea, saved } = useWorkspace();
  const [area, setArea] = useState<Choice | null>(asset ? { id: asset.area_id, label: asset.area_name } : selectedArea);
  const [warehouse, setWarehouse] = useState<Choice | null>(asset?.warehouse_id
    ? { id: asset.warehouse_id, label: asset.warehouse_name ?? '' } : null);
  const [fixed, setFixed] = useState<Choice | null>(asset?.fixed_asset_id
    ? { id: asset.fixed_asset_id, label: asset.fixed_code ?? '' } : null);
  const locked = !!asset && asset.status !== 'available';
  const done = () => { close(); saved(asset ? 'Equipo actualizado.' : 'Equipo registrado.'); };
  return <Modal title={asset ? 'Editar equipo' : 'Registrar equipo'} close={close}>
    <Form close={close} disabled={!area} done={done} submit={form => api(asset ? '/assets/' + asset.id : '/assets', {
      method: asset ? 'PATCH' : 'POST',
      body: {
        tag: input(form, 'tag'), name: input(form, 'name'), category: input(form, 'category'),
        serial: optional(form, 'serial'), area_id: area?.id, warehouse_id: warehouse?.id ?? null,
        fixed_asset_id: fixed?.id ?? null,
      },
    })}>
      <div className="field-grid">
        <Field label="Código TIC"><input name="tag" required maxLength={50} defaultValue={asset?.tag} /></Field>
        <Field label="Número de serie"><input name="serial" maxLength={100} defaultValue={asset?.serial ?? ''} /></Field>
      </div>
      <Field label="Nombre del equipo"><input name="name" required maxLength={140} defaultValue={asset?.name} /></Field>
      <Field label="Categoría"><input name="category" required maxLength={80} defaultValue={asset?.category} placeholder="Ej. Computador, impresora" /></Field>
      <div className="field-grid">
        <RemotePicker label="Área responsable" path="/areas/options" disabled={locked} value={area}
          onChange={option => { setArea(option); setWarehouse(null); }} />
        <RemotePicker label="Bodega" path={warehouseOptions('equipment', area?.id)} disabled={!area || locked}
          value={warehouse} onChange={setWarehouse} placeholder="Sin bodega" />
      </div>
      <RemotePicker label="Vínculo con Activos Fijos" path={queryPath('/fixed-assets/options', { asset: asset?.id })}
        value={fixed} onChange={setFixed} placeholder="Sin vínculo" />
    </Form></Modal>;
}

function AssetHistory({ asset, close }: { asset: Asset; close: () => void }) {
  const [dates, setDates] = useState({ from: '', to: '' });
  const { load, pagination } = usePage<Page<EventRow>>(`/assets/${asset.id}/history`, { ...dates });
  return <Modal title={`Historial · ${asset.tag}`} close={close}>
    <p className="form-note">{asset.name}</p>
    <DateFilters label="Fecha del evento" value={dates} onChange={setDates} />
    <Await load={load}>{data =>
      <><Timeline rows={data.items} /><Pagination data={data} {...pagination} /></>}</Await>
  </Modal>;
}

export function AssetsPage() {
  const { area, version, canWrite, saved } = useWorkspace();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [dates, setDates] = useState({ from: '', to: '' });
  const { load, pagination } = usePage<Page<Asset>>('/assets', { area, status, q: search, ...dates }, version);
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
      <div className="filter-row"><DateFilters label="Fecha de registro" value={dates} onChange={setDates} /></div>
      <Await load={load}>{data => <PagedTable data={data} {...pagination}
        rowKey={asset => asset.id} columns={[
          { header: 'Equipo', cell: asset => <Cell primary={asset.name} secondary={asset.tag + ' · ' + asset.category} /> },
          { header: 'Área y bodega', cell: asset => <Cell primary={asset.area_name} secondary={asset.warehouse_name} /> },
          { header: 'Activo fijo', cell: asset => asset.fixed_code ?? '—' },
          { header: 'Estado', cell: asset => <Badge value={asset.status} /> },
          { header: 'Registro', cell: asset => dateTime(asset.created_at) },
          { header: 'Acciones', cell: asset => <div className="table-actions">
            <button className="button small" onClick={() => setModal({ mode: 'history', asset })}>Historial</button>
            {canWrite && <button className="button small" onClick={() => setModal({ mode: 'edit', asset })}>Editar</button>}
            {canWrite && asset.status === 'available' && <button className="button small" onClick={() => setModal({ mode: 'retire', asset })}>Baja</button>}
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
