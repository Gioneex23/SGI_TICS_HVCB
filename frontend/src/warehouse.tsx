import { useState } from 'react';
import { api, areaRows, Asset, Movement, Stock, Supply, Warehouse, useData } from './api';
import { useWorkspace } from './context';
import { dateTime, labels, matches } from './format';
import { Await, Badge, Cell, Field, Filter, Form, input, Modal, NewButton, SearchBox, Table } from './ui';

type Action = 'supply' | 'stock' | 'movement';

function StockEditor({ action, close, supplies, stock, warehouses }: {
  action: Action; close: () => void; supplies: Supply[]; stock: Stock[]; warehouses: Warehouse[];
}) {
  const { saved } = useWorkspace();
  const [warehouseId, setWarehouseId] = useState('');
  const [supplyId, setSupplyId] = useState('');
  const current = stock.find(row => String(row.warehouse_id) === warehouseId && String(row.supply_id) === supplyId);
  const options = action === 'movement' ? supplies.filter(item =>
    stock.some(row => String(row.warehouse_id) === warehouseId && row.supply_id === item.id)) : supplies;
  const title = { supply: 'Registrar suministro', stock: 'Configurar existencias', movement: 'Registrar movimiento' }[action];
  const endpoint = { supply: '/supplies', stock: '/stock', movement: '/stock/movements' }[action];
  const result = { supply: 'Suministro registrado.', stock: 'Existencias configuradas.', movement: 'Movimiento registrado.' }[action];
  return <Modal title={title} close={close}><Form close={close} done={() => { close(); saved(result); }}
    disabled={action !== 'supply' && (!warehouses.length || !supplies.length)}
    submit={form => {
      const location = { warehouse_id: Number(warehouseId), supply_id: Number(supplyId) };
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
      <Field label="Bodega de suministros"><select required value={warehouseId} onChange={event => {
        setWarehouseId(event.target.value); setSupplyId('');
      }}><option value="" disabled>{warehouses.length ? 'Selecciona una bodega' : 'Sin bodegas de suministros'}</option>
        {warehouses.map(item => <option key={item.id} value={item.id}>{item.area_name} · {item.name}</option>)}
      </select></Field>
      <Field label="Suministro"><select required value={supplyId} disabled={!warehouseId} onChange={event => setSupplyId(event.target.value)}>
        <option value="" disabled>{options.length ? 'Selecciona un suministro' : 'Sin suministros disponibles'}</option>
        {options.map(item => <option key={item.id} value={item.id}>{item.sku} · {item.name}</option>)}
      </select></Field>
      {action === 'stock' ? <Field label="Existencia mínima"><input key={warehouseId + ':' + supplyId}
        type="number" name="minimum" min={0} max={1000000} required defaultValue={current?.minimum ?? 0} /></Field> : <>
        {current && <p className="form-note">Saldo actual {current.quantity} {current.unit}</p>}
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
  const { area, warehouses, version, canWrite } = useWorkspace();
  const stock = useData<Stock[]>('/stock', version);
  const supplies = useData<Supply[]>('/supplies', version);
  const assets = useData<Asset[]>('/assets', version);
  const movements = useData<Movement[]>('/stock/movements', version);
  const [tab, setTab] = useState<'equipment' | 'supplies' | 'movements'>('equipment');
  const [warehouse, setWarehouse] = useState('');
  const [search, setSearch] = useState('');
  const [action, setAction] = useState<Action>();
  const close = () => setAction(undefined);
  const choices = areaRows(warehouses, area).filter(item => item.kind === (tab === 'equipment' ? 'equipment' : 'supplies'));
  const selected = choices.some(item => String(item.id) === warehouse) ? warehouse : '';
  return <>
    <div className="subnav" aria-label="Vistas de bodega">{[
      { key: 'equipment', label: 'Equipos' }, { key: 'supplies', label: 'Suministros' }, { key: 'movements', label: 'Movimientos' },
    ].map(item => <button key={item.key} className={tab === item.key ? 'selected' : ''} aria-pressed={tab === item.key}
      onClick={() => { setTab(item.key as typeof tab); setWarehouse(''); setSearch(''); }}>{item.label}</button>)}</div>
    <section className="card"><div className="toolbar">
      <SearchBox placeholder={tab === 'equipment' ? 'Buscar equipo o código' : 'Buscar suministro o SKU'} value={search} onChange={setSearch} />
      <Filter label="Bodega" value={selected} onChange={setWarehouse}>
        <option value="">Todas las bodegas</option>{choices.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
      </Filter>
      {canWrite && tab !== 'equipment' && <div className="toolbar-buttons">
        {tab === 'supplies' && <>
          <button className="button" onClick={() => setAction('supply')}>Nuevo suministro</button>
          <button className="button" onClick={() => setAction('stock')}>Configurar existencias</button>
        </>}
        <NewButton onClick={() => setAction('movement')}>Registrar movimiento</NewButton>
      </div>}
    </div>
    {tab === 'equipment' && <Await load={assets}>{rows => <Table key={area + selected + search} rows={areaRows(rows, area)
      .filter(row => row.warehouse_id && (!selected || String(row.warehouse_id) === selected) && matches(search, row.name, row.tag))}
      rowKey={row => row.id} columns={[
        { header: 'Equipo', cell: row => <Cell primary={row.name} secondary={row.tag} /> },
        { header: 'Bodega', cell: row => <Cell primary={row.warehouse_name} secondary={row.area_name} /> },
        { header: 'Categoría', cell: row => row.category },
        { header: 'Estado', cell: row => <Badge value={row.status} /> },
      ]} />}</Await>}
    {tab === 'supplies' && <Await load={stock}>{rows => <Table key={area + selected + search} rows={areaRows(rows, area)
      .filter(row => (!selected || String(row.warehouse_id) === selected) && matches(search, row.name, row.sku))}
      rowKey={row => row.warehouse_id + ':' + row.supply_id} columns={[
        { header: 'Suministro', cell: row => <Cell primary={row.name} secondary={row.sku} /> },
        { header: 'Bodega', cell: row => <Cell primary={row.warehouse_name} secondary={row.area_name} /> },
        { header: 'Cantidad', cell: row => `${row.quantity} ${row.unit}` },
        { header: 'Mínimo', cell: row => row.minimum },
        { header: 'Estado', cell: row => <Badge value={row.quantity <= row.minimum ? 'low_stock' : 'sufficient'} /> },
      ]} />}</Await>}
    {tab === 'movements' && <Await load={movements}>{rows => <Table key={area + selected + search} rows={areaRows(rows, area)
      .filter(row => (!selected || String(row.warehouse_id) === selected) && matches(search, row.supply_name, row.sku, row.reason))}
      rowKey={row => row.id} columns={[
        { header: 'Suministro', cell: row => <Cell primary={row.supply_name} secondary={row.sku} /> },
        { header: 'Bodega', cell: row => row.warehouse_name },
        { header: 'Movimiento', cell: row => <Cell primary={row.delta > 0 ? 'Entrada +' + row.delta : 'Salida ' + Math.abs(row.delta)} secondary={row.reason} /> },
        { header: 'Saldo', cell: row => row.balance },
        { header: 'Registró', cell: row => <Cell primary={row.actor_name} secondary={dateTime(row.created_at)} /> },
      ]} />}</Await>}
    </section>
    {tab === 'equipment' && <p className="form-note">La ubicación de cada equipo se asigna en <a href="#inventario">Inventario</a>.</p>}
    {action && (stock.data && supplies.data ? <StockEditor key={action} action={action} close={close} stock={stock.data}
      supplies={supplies.data} warehouses={areaRows(warehouses, area).filter(item => item.kind === 'supplies')} />
      : <Modal title="Bodega de suministros" close={close}><Await load={stock}>{() => <Await load={supplies}>{() => null}</Await>}</Await></Modal>)}
  </>;
}

export const warehouseKinds = ['equipment', 'supplies'].map(key => ({ key, label: labels[key] }));
