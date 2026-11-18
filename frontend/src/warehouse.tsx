import { useState } from 'react';
import { api, Asset, Choice, Movement, Page, queryPath, Stock, SupplyChoice, usePage } from './api';
import { useWorkspace } from './context';
import { dateTime } from './format';
import { RemotePicker, warehouseOptions } from './picker';
import { Await, Badge, Cell, Field, Form, input, Modal, NewButton, PagedTable, SearchBox } from './ui';

type Action = 'supply' | 'stock' | 'movement';

function StockEditor({ action, close, selected }: { action: Action; close: () => void; selected: Choice | null }) {
  const { area, saved } = useWorkspace();
  const [warehouse, setWarehouse] = useState<Choice | null>(selected);
  const [supply, setSupply] = useState<SupplyChoice | null>(null);
  const title = { supply: 'Registrar suministro', stock: 'Configurar existencias', movement: 'Registrar movimiento' }[action];
  const endpoint = { supply: '/supplies', stock: '/stock', movement: '/stock/movements' }[action];
  const result = { supply: 'Suministro registrado.', stock: 'Existencias configuradas.', movement: 'Movimiento registrado.' }[action];
  return <Modal title={title} close={close}><Form close={close} done={() => { close(); saved(result); }}
    disabled={action !== 'supply' && (!warehouse || !supply)}
    submit={form => {
      const location = { warehouse_id: warehouse?.id, supply_id: supply?.id };
      const payload = {
        supply: { sku: input(form, 'sku'), name: input(form, 'name'), unit: input(form, 'unit') },
        stock: { ...location, minimum: Number(input(form, 'minimum')) },
        movement: { ...location, quantity: Number(input(form, 'quantity')), direction: input(form, 'direction'), reason: input(form, 'reason') },
      };
      return api(endpoint, { method: 'POST', body: payload[action] });
    }}>
    {action === 'supply' ? <>
      <Field label="Código SKU"><input name="sku" required maxLength={50} /></Field>
      <Field label="Nombre del suministro"><input name="name" required maxLength={140} /></Field>
      <Field label="Unidad de medida"><input name="unit" required maxLength={30} placeholder="Ej. unidad, caja, paquete" /></Field>
    </> : <>
      <RemotePicker label="Bodega de suministros" path={warehouseOptions('supplies', area)} value={warehouse}
        onChange={option => { setWarehouse(option); setSupply(null); }} />
      <RemotePicker label="Suministro" path={queryPath('/supplies/options', {
        warehouse: warehouse?.id, stocked: action === 'movement' ? 'true' : undefined,
      })} value={supply} onChange={setSupply} disabled={!warehouse} />
      {action === 'stock' ? <Field label="Existencia mínima"><input key={`${warehouse?.id}:${supply?.id}`}
        type="number" name="minimum" min={0} max={1000000} required defaultValue={supply?.minimum ?? 0} /></Field> : <>
        {supply && <p className="form-note">Saldo actual {supply.quantity} {supply.unit}</p>}
        <div className="field-grid">
          <Field label="Tipo de movimiento"><select name="direction"><option value="in">Entrada</option><option value="out">Salida</option></select></Field>
          <Field label="Cantidad"><input type="number" name="quantity" min={1} max={1000000} required /></Field>
        </div>
        <Field label="Motivo o destino"><textarea name="reason" maxLength={1000} required /></Field>
      </>}
    </>}
  </Form></Modal>;
}

export function WarehousesPage() {
  const { area, canWrite } = useWorkspace();
  const [tab, setTab] = useState<'equipment' | 'supplies' | 'movements'>('equipment');
  const [warehouse, setWarehouse] = useState<Choice | null>(null);
  const [search, setSearch] = useState('');
  const [action, setAction] = useState<Action>();
  const close = () => setAction(undefined);
  const filters = { area, warehouse: warehouse?.id, q: search };
  return <>
    <div className="subnav" aria-label="Vistas de bodega">{[
      { key: 'equipment', label: 'Equipos' }, { key: 'supplies', label: 'Suministros' }, { key: 'movements', label: 'Movimientos' },
    ].map(item => <button key={item.key} className={tab === item.key ? 'selected' : ''} aria-pressed={tab === item.key}
      onClick={() => { setTab(item.key as typeof tab); setWarehouse(null); setSearch(''); }}>{item.label}</button>)}</div>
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
    {tab === 'equipment' && <WarehouseTable<Asset> path="/assets" params={{ ...filters, stored: 'true' }}
      rowKey={row => row.id} columns={[
        { header: 'Equipo', cell: row => <Cell primary={row.name} secondary={row.tag} /> },
        { header: 'Bodega', cell: row => <Cell primary={row.warehouse_name} secondary={row.area_name} /> },
        { header: 'Categoría', cell: row => row.category },
        { header: 'Estado', cell: row => <Badge value={row.status} /> },
      ]} />}
    {tab === 'supplies' && <WarehouseTable<Stock> path="/stock" params={filters}
      rowKey={row => row.warehouse_id + ':' + row.supply_id} columns={[
        { header: 'Suministro', cell: row => <Cell primary={row.name} secondary={row.sku} /> },
        { header: 'Bodega', cell: row => <Cell primary={row.warehouse_name} secondary={row.area_name} /> },
        { header: 'Cantidad', cell: row => `${row.quantity} ${row.unit}` },
        { header: 'Mínimo', cell: row => row.minimum },
        { header: 'Estado', cell: row => <Badge value={row.quantity <= row.minimum ? 'low_stock' : 'sufficient'} /> },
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
    {action && <StockEditor key={action} action={action} close={close} selected={warehouse} />}
  </>;
}

function WarehouseTable<T>({ path, params, ...props }: Omit<Parameters<typeof PagedTable<T>>[0], 'data' | 'onPage'> &
  { path: string; params: Record<string, string | number | undefined> }) {
  const { version } = useWorkspace();
  const { load, setPage } = usePage<Page<T>>(path, params, version);
  return <Await load={load}>{data => <PagedTable data={data} onPage={setPage} {...props} />}</Await>;
}
