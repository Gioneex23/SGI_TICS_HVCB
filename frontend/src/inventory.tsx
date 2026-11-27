import { useState } from 'react';
import { Asset, EventRow, Page, usePage } from './api';
import { EquipmentProfile, profileGroupFor, type ProfileGroup } from './equipment-profile';
import { useWorkspace } from './context';
import { dateTime, labels } from './format';
import { WorkspaceAreaFilter } from './picker';
import { Await, Badge, Cell, DateFilters, Filter, Modal, PagedTable, Pagination, SearchBox, Timeline } from './ui';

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
  const { area, version } = useWorkspace();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [dates, setDates] = useState({ from: '', to: '' });
  const { load, pagination } = usePage<Page<Asset>>('/assets', { area, status, q: search, ...dates }, version);
  const [modal, setModal] = useState<{ mode: 'history'; asset: Asset } | { mode: 'profile'; asset: Asset; group: ProfileGroup }>();
  const close = () => setModal(undefined);
  return <>
    <section className="card">
      <div className="toolbar">
        <SearchBox value={search} onChange={setSearch} placeholder="Buscar por equipo, código o serie" />
        <WorkspaceAreaFilter />
        <Filter label="Estado del equipo" value={status} onChange={setStatus}>
          <option value="">Todos los estados</option>{['available','loaned','maintenance','retired'].map(key =>
            <option key={key} value={key}>{labels[key]}</option>)}
        </Filter>
        <DateFilters label="Fecha de registro" value={dates} onChange={setDates} />
      </div>
      <Await load={load}>{data => <PagedTable data={data} {...pagination}
        rowKey={asset => asset.id} columns={[
          { header: 'Equipo', cell: asset => <Cell primary={asset.name} secondary={asset.tag + ' · ' + asset.category} /> },
          { header: 'Área y bodega', cell: asset => <Cell primary={asset.area_name} secondary={asset.warehouse_name} /> },
          { header: 'Activo fijo', cell: asset => asset.fixed_code ?? '—' },
          { header: 'Estado', cell: asset => <Badge value={asset.status} /> },
          { header: 'Registro', cell: asset => dateTime(asset.created_at) },
          { header: 'Acciones', cell: asset => {
            const group = profileGroupFor(asset);
            return <div className="table-actions">
              <button className="button small" onClick={() => setModal({ mode: 'history', asset })}>Historial</button>
              {group && <button className="button small" onClick={() => setModal({ mode: 'profile', asset, group })}>Ficha</button>}
            </div>;
          } },
        ]} />}</Await>
    </section>
    {modal?.mode === 'history' && <AssetHistory close={close} asset={modal.asset} />}
    {modal?.mode === 'profile' && <EquipmentProfile close={close} asset={modal.asset} group={modal.group} />}
  </>;
}
