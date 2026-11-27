import { useState } from 'react';
import { api, Asset, Choice, Movement, Page, queryPath, Stock, SupplyChoice, useData, usePage } from './api';
import { useWorkspace } from './context';
import { dateTime } from './format';
import { RemotePicker, warehouseOptions } from './picker';
import { Await, Badge, Cell, DateFilters, Field, Form, input, Message, Modal, NewButton, PagedTable, SearchBox } from './ui';

type Action = 'supply' | 'stock' | 'movement';

function SupplyEditor({ close }: { close: () => void }) {
  const { selectedArea, saved } = useWorkspace();
  const [area, setArea] = useState(selectedArea);
  const [warehouse, setWarehouse] = useState<Choice | null>(null);
  const path = warehouseOptions('supplies', area?.id);
  const available = useData<Choice[]>(area ? path : null);
  const singleWarehouse = available.data?.length === 1 ? available.data[0] : null;
  const needsWarehouse = (available.data?.length ?? 0) > 1;
  const destination = needsWarehouse ? warehouse : singleWarehouse;
  return <Modal title="Registrar suministro" close={close}>
    <Form close={close} disabled={!destination} done={() => { close(); saved('Suministro registrado.'); }}
      submit={form => api('/supplies', { method: 'POST', body: {
        name: input(form,'name'), area_id: area?.id, warehouse_id: destination?.id,
        minimum: Number(input(form,'minimum')), quantity: Number(input(form,'quantity')), unit: input(form,'unit'),
      } })}>
      <Field label="Nombre del suministro"><input name="name" required maxLength={140} /></Field>
      <RemotePicker label="Área asignada" path="/areas/options" value={area}
        onChange={option => { setArea(option); setWarehouse(null); }} />
      {needsWarehouse && <RemotePicker label="Bodega de suministros" path={path} value={warehouse} onChange={setWarehouse} />}
      {area && available.loading && <p className="form-note" role="status">Buscando bodegas del área…</p>}
      {available.error && <Message>{available.error}</Message>}
      {available.data?.length === 0 && <p className="form-note">El área seleccionada aún no tiene una bodega de suministros.</p>}
      <div className="field-grid">
        <Field label="Cantidad mínima necesaria"><input name="minimum" type="number" min={0} max={1000000} defaultValue={0} required /></Field>
        <Field label="Cantidad actual"><input name="quantity" type="number" min={0} max={1000000} defaultValue={0} required /></Field>
      </div>
      <Field label="Tipo de unidad"><input name="unit" required maxLength={30} placeholder="Ej. unidad, caja, paquete" /></Field>
    </Form>
  </Modal>;
}

function StockEditor({ action, close, selected }: { action: Exclude<Action, 'supply'>; close: () => void; selected: Choice | null }) {
  const { area, saved } = useWorkspace();
  const [warehouse, setWarehouse] = useState<Choice | null>(selected);
  const [supply, setSupply] = useState<SupplyChoice | null>(null);
  const title = { stock: 'Configurar existencias', movement: 'Registrar movimiento' }[action];
  const endpoint = { stock: '/stock', movement: '/stock/movements' }[action];
  const result = { stock: 'Existencias configuradas.', movement: 'Movimiento registrado.' }[action];
  return <Modal title={title} close={close}><Form close={close} done={() => { close(); saved(result); }}
    disabled={!warehouse || !supply}
    submit={form => {
      const location = { warehouse_id: warehouse?.id, supply_id: supply?.id };
      const payload = {
        stock: { ...location, minimum: Number(input(form, 'minimum')) },
        movement: { ...location, quantity: Number(input(form, 'quantity')), direction: input(form, 'direction'), reason: input(form, 'reason') },
      };
      return api(endpoint, { method: 'POST', body: payload[action] });
    }}>
      <RemotePicker label="Bodega de suministros" path={warehouseOptions('supplies', area)} value={warehouse}
        onChange={option => { setWarehouse(option); setSupply(null); }} />
      <RemotePicker label="Suministro" path={queryPath('/supplies/options', {
        warehouse: warehouse?.id, stocked: action === 'movement' ? 'true' : undefined,
      })} value={supply} onChange={setSupply} disabled={!warehouse} />
      {action === 'stock' ? <Field label="Cantidad mínima necesaria"><input key={`${warehouse?.id}:${supply?.id}`}
        type="number" name="minimum" min={0} max={1000000} required defaultValue={supply?.minimum ?? 0} /></Field> : <>
        {supply && <p className="form-note">Saldo actual {supply.quantity} {supply.unit}</p>}
        <div className="field-grid">
          <Field label="Tipo de movimiento"><select name="direction"><option value="in">Entrada</option><option value="out">Salida</option></select></Field>
          <Field label="Cantidad"><input type="number" name="quantity" min={1} max={1000000} required /></Field>
        </div>
        <Field label="Motivo o destino"><textarea name="reason" maxLength={1000} required /></Field>
      </>}
  </Form></Modal>;
}

export function WarehousesPage() {
  const { area, canWrite } = useWorkspace();
  const [tab, setTab] = useState<'equipment' | 'supplies' | 'movements'>('equipment');
  const [warehouse, setWarehouse] = useState<Choice | null>(null);
  const [search, setSearch] = useState('');
  const [dates, setDates] = useState({ from: '', to: '' });
  const [action, setAction] = useState<Action>();
  const close = () => setAction(undefined);
  const filters = { area, warehouse: warehouse?.id, q: search, ...dates };
  const dateLabel = { equipment: 'Fecha de registro del equipo', supplies: 'Fecha del último movimiento', movements: 'Fecha del movimiento' }[tab];
  return <>
    <div className="subnav" aria-label="Vistas de bodega">{[
      { key: 'equipment', label: 'Equipos' }, { key: 'supplies', label: 'Suministros' }, { key: 'movements', label: 'Movimientos' },
    ].map(item => <button key={item.key} className={tab === item.key ? 'selected' : ''} aria-pressed={tab === item.key}
      onClick={() => { setTab(item.key as typeof tab); setWarehouse(null); setSearch(''); setDates({ from: '', to: '' }); }}>{item.label}</button>)}</div>
    <section className="card"><div className="toolbar">
      <SearchBox placeholder={tab === 'equipment' ? 'Buscar equipo o código' : 'Buscar suministro o SKU'} value={search} onChange={setSearch} />
      <RemotePicker compact label="Bodega" placeholder="Todas las bodegas"
        path={warehouseOptions(tab === 'equipment' ? 'equipment' : 'supplies', area)}
        value={warehouse} onChange={setWarehouse} />
      {canWrite && tab !== 'equipment' && <div className="toolbar-buttons">
        {tab === 'supplies' && <>
          <button className="button" onClick={() => setAction('supply')}>Nuevo suministro</button>
          <button className="button" onClick={() => setAction('stock')}>Configurar existencias</button>
        </>}
        <NewButton onClick={() => setAction('movement')}>Registrar movimiento</NewButton>
      </div>}
    </div>
    <div className="filter-row"><DateFilters label={dateLabel} value={dates} onChange={setDates} /></div>
    {tab === 'equipment' && <WarehouseTable<Asset> path="/assets" params={{ ...filters, stored: 'true' }}
      rowKey={row => row.id} columns={[
        { header: 'Equipo', cell: row => <Cell primary={row.name} secondary={row.tag} /> },
        { header: 'Bodega', cell: row => <Cell primary={row.warehouse_name} secondary={row.area_name} /> },
        { header: 'Categoría', cell: row => row.category },
        { header: 'Estado', cell: row => <Badge value={row.status} /> },
        { header: 'Registro', cell: row => dateTime(row.created_at) },
      ]} />}
    {tab === 'supplies' && <WarehouseTable<Stock> path="/stock" params={filters}
      rowKey={row => row.warehouse_id + ':' + row.supply_id} columns={[
        { header: 'Suministro', cell: row => <Cell primary={row.name} secondary={row.sku} /> },
        { header: 'Bodega', cell: row => <Cell primary={row.warehouse_name} secondary={row.area_name} /> },
        { header: 'Cantidad actual', cell: row => `${row.quantity} ${row.unit}` },
        { header: 'Cantidad mínima necesaria', cell: row => `${row.minimum} ${row.unit}` },
        { header: 'Estado', cell: row => <Badge value={row.quantity <= row.minimum ? 'low_stock' : 'sufficient'} /> },
        { header: 'Último movimiento', cell: row => dateTime(row.last_movement_at) },
      ]} />}
    {tab === 'movements' && <WarehouseTable<Movement> path="/stock/movements" params={filters}
      rowKey={row => row.id} columns={[
        { header: 'Suministro', cell: row => <Cell primary={row.supply_name} secondary={row.sku} /> },
        { header: 'Bodega', cell: row => row.warehouse_name },
        { header: 'Movimiento', cell: row => <Cell primary={row.delta > 0 ? 'Entrada +' + row.delta : 'Salida ' + Math.abs(row.delta)} secondary={row.reason} /> },
        { header: 'Saldo', cell: row => row.balance },
        { header: 'Registró', cell: row => <Cell primary={row.actor_name} secondary={dateTime(row.created_at)} /> },
      ]} />}
    </section>
    {tab === 'equipment' && <p className="form-note">La ubicación de cada equipo se asigna en <a href="#inventario">Inventario</a>.</p>}
    {action === 'supply' && <SupplyEditor close={close} />}
    {action && action !== 'supply' && <StockEditor key={action} action={action} close={close} selected={warehouse} />}
  </>;
}

function WarehouseTable<T>({ path, params, ...props }: Omit<Parameters<typeof PagedTable<T>>[0], 'data' | 'onPage' | 'onPageSize'> &
  { path: string; params: Record<string, string | number | undefined> }) {
  const { version } = useWorkspace();
  const { load, pagination } = usePage<Page<T>>(path, params, version);
  return <Await load={load}>{data => <PagedTable data={data} {...pagination} {...props} />}</Await>;
}
