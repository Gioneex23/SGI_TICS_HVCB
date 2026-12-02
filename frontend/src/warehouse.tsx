import { useState } from 'react';
import { api, Asset, Choice, Movement, Page, queryPath, Stock, SupplyChoice, useData, usePage } from './api';
import { EquipmentProfileRegistration, equipmentRegistrationTitle } from './equipment-profile';
import { useWorkspace } from './context';
import { dateTime } from './format';
import { MovementSlip } from './movement-slip';
import { RemotePicker, warehouseOptions, WorkspaceAreaFilter } from './picker';
import { Await, Badge, Cell, DateFilters, Field, Form, input, Message, Modal, NewButton, PageActions, PagedTable, SearchBox } from './ui';

type Action = 'supply' | 'stock' | 'movement';
const warehouseViews = [
  { key: 'movements', label: 'Movimientos' }, { key: 'equipment', label: 'Equipos' }, { key: 'supplies', label: 'Suministros' },
] as const;
const equipmentGroups = [
  { key: 'computers', label: 'Computadoras' },
  { key: 'network', label: 'Red' },
  { key: 'surveillance', label: 'Videovigilancia' },
  { key: 'printers', label: 'Impresoras' },
] as const;
type WarehouseView = typeof warehouseViews[number]['key'];
type EquipmentGroup = typeof equipmentGroups[number]['key'];

function SupplyEditor({ close, movementRegistered }: { close: () => void; movementRegistered: (id: string) => void }) {
  const { selectedArea, saved } = useWorkspace();
  const [area, setArea] = useState(selectedArea);
  const [warehouse, setWarehouse] = useState<Choice | null>(null);
  const path = warehouseOptions('supplies', area?.id);
  const available = useData<Choice[]>(area ? path : null);
  const singleWarehouse = available.data?.length === 1 ? available.data[0] : null;
  const needsWarehouse = (available.data?.length ?? 0) > 1;
  const destination = needsWarehouse ? warehouse : singleWarehouse;
  return <Modal title="Registrar suministro" close={close}>
    <Form<{ movement_id: string | null }> close={close} disabled={!destination} done={({ movement_id }) => {
      if (movement_id) movementRegistered(movement_id);
      else close();
      saved('Suministro registrado.');
    }}
      submit={form => api<{ movement_id: string | null }>('/supplies', { method: 'POST', body: {
        name: input(form,'name'), area_id: area?.id, warehouse_id: destination?.id,
        minimum: Number(input(form,'minimum')), quantity: Number(input(form,'quantity')), unit: input(form,'unit'),
      } })}>
      <Field label="Nombre del suministro"><input name="name" required maxLength={140} /></Field>
      <RemotePicker label="Área asignada" path="/areas/options" value={area}
        onChange={option => { setArea(option); setWarehouse(null); }} />
      {needsWarehouse && <RemotePicker label="Ubicación de suministros" path={path} value={warehouse} onChange={setWarehouse} />}
      {area && available.loading && <p className="form-note" role="status">Buscando la ubicación de suministros…</p>}
      {available.error && <Message>{available.error}</Message>}
      {available.data?.length === 0 && <p className="form-note">El área seleccionada aún no tiene una ubicación de suministros configurada.</p>}
      <div className="field-grid">
        <Field label="Cantidad mínima necesaria"><input name="minimum" type="number" min={0} max={1000000} defaultValue={0} required /></Field>
        <Field label="Cantidad actual"><input name="quantity" type="number" min={0} max={1000000} defaultValue={0} required /></Field>
      </div>
      <Field label="Tipo de unidad"><input name="unit" required maxLength={30} placeholder="Ej. unidad, caja, paquete" /></Field>
    </Form>
  </Modal>;
}

function StockEditor({ action, close, movementRegistered }: {
  action: Exclude<Action, 'supply'>; close: () => void; movementRegistered: (id: string) => void;
}) {
  const { area, saved } = useWorkspace();
  const [selected, setSelected] = useState<Choice | null>(null);
  const [supply, setSupply] = useState<SupplyChoice | null>(null);
  const path = warehouseOptions('supplies', area);
  const available = useData<Choice[]>(path);
  const warehouse = available.data?.length === 1 ? available.data[0] : selected;
  const title = { stock: 'Configurar existencias', movement: 'Registrar movimiento' }[action];
  const endpoint = { stock: '/stock', movement: '/stock/movements' }[action];
  const result = { stock: 'Existencias configuradas.', movement: 'Movimiento registrado.' }[action];
  return <Modal title={title} close={close}><Form<{ id?: string }> close={close} done={record => {
    if (action === 'movement' && record.id) movementRegistered(record.id);
    else close();
    saved(result);
  }}
    disabled={!warehouse || !supply}
    submit={form => {
      const location = { warehouse_id: warehouse?.id, supply_id: supply?.id };
      const payload = {
        stock: { ...location, minimum: Number(input(form, 'minimum')) },
        movement: { ...location, quantity: Number(input(form, 'quantity')), direction: input(form, 'direction'), reason: input(form, 'reason') },
      };
      return api<{ id?: string }>(endpoint, { method: 'POST', body: payload[action] });
    }}>
      {(available.data?.length ?? 0) > 1 && <RemotePicker label="Ubicación de suministros" path={path} value={selected}
        onChange={option => { setSelected(option); setSupply(null); }} />}
      {available.loading && <p className="form-note" role="status">Buscando la ubicación de suministros…</p>}
      {available.error && <Message>{available.error}</Message>}
      {available.data?.length === 0 && <p className="form-note">No hay una ubicación de suministros configurada para el área filtrada.</p>}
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

export function WarehousePage() {
  const { area, canWrite } = useWorkspace();
  const [tab, setTab] = useState<WarehouseView>('movements');
  const [equipmentGroup, setEquipmentGroup] = useState<EquipmentGroup>();
  const [search, setSearch] = useState('');
  const [dates, setDates] = useState({ from: '', to: '' });
  const [action, setAction] = useState<Action>();
  const [registration, setRegistration] = useState<EquipmentGroup>();
  const [slipId, setSlipId] = useState<string>();
  const close = () => setAction(undefined);
  function openSlip(id: string) {
    close();
    setSlipId(id);
  }
  const filters = { area, q: search, ...dates };
  const dateLabel = { equipment: 'Fecha de registro del equipo', supplies: 'Fecha del último movimiento', movements: 'Fecha del movimiento' }[tab];

  function changeView(next: WarehouseView) {
    setEquipmentGroup(undefined);
    if (next === tab) return;
    setTab(next);
    setSearch('');
    setDates({ from: '', to: '' });
  }

  return <>
    {canWrite && tab !== 'equipment' && <PageActions>
      {tab === 'supplies' && <>
        <button className="button" onClick={() => setAction('supply')}>Nuevo suministro</button>
        <button className="button" onClick={() => setAction('stock')}>Configurar existencias</button>
      </>}
      {tab === 'movements' && <NewButton onClick={() => setAction('movement')}>Registrar movimiento</NewButton>}
    </PageActions>}
    <div className="warehouse-nav">
      <div className="subnav" role="group" aria-label="Vistas de bodega">{warehouseViews.map(item =>
        <button type="button" key={item.key} className={tab === item.key ? 'selected' : ''} aria-pressed={tab === item.key}
          onClick={() => changeView(item.key)}>{item.label}</button>)}</div>
      {tab === 'equipment' && <section className="card warehouse-categories" aria-label="Categorías de equipos">
        <div className="subnav horizontal-options" role="group" aria-label="Elegir categoría">{equipmentGroups.map(item =>
          <button type="button" key={item.key} className={equipmentGroup === item.key ? 'selected' : ''}
            aria-pressed={equipmentGroup === item.key}
            onClick={() => setEquipmentGroup(current => current === item.key ? undefined : item.key)}>{item.label}</button>)}</div>
        {canWrite && equipmentGroup && <div className="warehouse-registration">
          <NewButton onClick={() => setRegistration(equipmentGroup)}>{equipmentRegistrationTitle(equipmentGroup)}</NewButton>
        </div>}
      </section>}
    </div>
    <section className="card"><div className="toolbar">
      <SearchBox placeholder={tab === 'equipment' ? 'Buscar equipo o código' : 'Buscar suministro o SKU'} value={search} onChange={setSearch} />
      <WorkspaceAreaFilter />
      <DateFilters label={dateLabel} value={dates} onChange={setDates} />
    </div>
    {tab === 'equipment' && <WarehouseTable<Asset> path="/assets" params={{ ...filters, stored: 'true', equipment_group: equipmentGroup }}
      rowKey={row => row.id} columns={[
        { header: 'Equipo', cell: row => <Cell primary={row.name} secondary={row.tag} /> },
        { header: 'Área', cell: row => row.area_name },
        { header: 'Categoría', cell: row => row.category },
        { header: 'Estado', cell: row => <Badge value={row.status} /> },
        { header: 'Registro', cell: row => dateTime(row.created_at) },
      ]} />}
    {tab === 'supplies' && <WarehouseTable<Stock> path="/stock" params={filters}
      rowKey={row => row.warehouse_id + ':' + row.supply_id} columns={[
        { header: 'Suministro', cell: row => <Cell primary={row.name} secondary={row.sku} /> },
        { header: 'Área', cell: row => row.area_name },
        { header: 'Cantidad actual', cell: row => `${row.quantity} ${row.unit}` },
        { header: 'Cantidad mínima necesaria', cell: row => `${row.minimum} ${row.unit}` },
        { header: 'Estado', cell: row => <Badge value={row.quantity <= row.minimum ? 'low_stock' : 'sufficient'} /> },
        { header: 'Último movimiento', cell: row => dateTime(row.last_movement_at) },
      ]} />}
    {tab === 'movements' && <WarehouseTable<Movement> path="/stock/movements" params={filters}
      rowKey={row => row.id} columns={[
        { header: 'Suministro', cell: row => <Cell primary={row.supply_name} secondary={row.sku} /> },
        { header: 'Área', cell: row => row.area_name },
        { header: 'Movimiento', cell: row => <Cell primary={row.delta > 0 ? 'Entrada +' + row.delta : 'Salida ' + Math.abs(row.delta)} secondary={row.reason} /> },
        { header: 'Saldo', cell: row => row.balance },
        { header: 'Registró', cell: row => <Cell primary={row.actor_name} secondary={dateTime(row.created_at)} /> },
        { header: 'Oficio', cell: row => <button type="button" className="button small" onClick={() => openSlip(row.id)}>Ver oficio</button> },
      ]} />}
    </section>
    {registration && <EquipmentProfileRegistration group={registration} close={() => setRegistration(undefined)} />}
    {action === 'supply' && <SupplyEditor close={close} movementRegistered={openSlip} />}
    {action && action !== 'supply' && <StockEditor key={action} action={action} close={close} movementRegistered={openSlip} />}
    {slipId && <MovementSlip reference={{ kind: 'supply', id: slipId }} close={() => setSlipId(undefined)} />}
  </>;
}

function WarehouseTable<T>({ path, params, ...props }: Omit<Parameters<typeof PagedTable<T>>[0], 'data' | 'onPage' | 'onPageSize'> &
  { path: string; params: Record<string, string | number | undefined> }) {
  const { version } = useWorkspace();
  const { load, pagination } = usePage<Page<T>>(path, params, version);
  return <Await load={load}>{data => <PagedTable data={data} {...pagination} {...props} />}</Await>;
}
