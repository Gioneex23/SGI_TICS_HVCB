import { Upload } from 'lucide-react';
import Papa from 'papaparse';
import { useState } from 'react';
import { api, FixedAsset, User, useData } from './api';
import { useWorkspace } from './context';
import { dateTime, labels, matches } from './format';
import { AreaOptions } from './inventory';
import { Await, Badge, Cell, Field, Form, input, Modal, NewButton, SearchBox, Table } from './ui';
import { warehouseKinds } from './warehouse';

export function FixedAssetsPage() {
  const { version, canWrite, admin, saved } = useWorkspace();
  const load = useData<FixedAsset[]>('/fixed-assets', version);
  const [search, setSearch] = useState('');
  const [action, setAction] = useState<'new' | 'import'>();
  const close = () => setAction(undefined);
  return <>
    <section className="card"><div className="toolbar">
      <SearchBox placeholder="Buscar código patrimonial o equipo" value={search} onChange={setSearch} />
      <div className="toolbar-buttons">
        {admin && <button className="button" onClick={() => setAction('import')}><Upload size={16} />Importar CSV</button>}
        {canWrite && <NewButton onClick={() => setAction('new')}>Registrar activo fijo</NewButton>}
      </div>
    </div><Await load={load}>{rows => <Table key={search} rows={rows.filter(row => matches(search, row.code, row.name, row.equipment_tag))}
      rowKey={row => row.id} columns={[
        { header: 'Activo fijo', cell: row => <Cell primary={row.name} secondary={row.code} /> },
        { header: 'Equipo vinculado', cell: row => row.equipment_tag ?? 'Sin vínculo' },
        { header: 'Origen', cell: row => <Badge value={row.source} /> },
        { header: 'Actualizado', cell: row => dateTime(row.updated_at) },
      ]} />}</Await></section>
    {action === 'new' && <Modal title="Registrar activo fijo" close={close}><Form close={close}
      done={() => { close(); saved('Activo fijo registrado.'); }} submit={form => api('/fixed-assets', { method: 'POST', body: {
        code: input(form, 'code'), name: input(form, 'name'),
      } })}>
      <Field label="Código patrimonial"><input name="code" required maxLength={60} /></Field>
      <Field label="Nombre en Activos Fijos"><input name="name" required maxLength={160} /></Field>
    </Form></Modal>}
    {action === 'import' && <Modal title="Importar catálogo de Activos Fijos" close={close}><Form close={close} submitLabel="Importar"
      done={close} submit={async form => {
        const file = form.get('csv');
        if (!(file instanceof File) || !file.size || file.size > 512_000) throw new Error('Selecciona un CSV de hasta 512 KB.');
        const parsed = Papa.parse<{ codigo: string; nombre: string }>(await file.text(), {
          header: true, skipEmptyLines: 'greedy', transformHeader: value => value.trim().toLowerCase(), delimitersToGuess: [',',';'],
        });
        const headers = parsed.meta.fields ?? [];
        if (parsed.errors.length || headers.length !== 2 || !headers.includes('codigo') || !headers.includes('nombre')) {
          throw new Error('Usa un CSV válido con los encabezados codigo y nombre.');
        }
        if (!parsed.data.length || parsed.data.length > 1000) throw new Error('El archivo debe contener entre 1 y 1.000 registros.');
        const { imported } = await api<{ imported: number }>('/fixed-assets/import', { method: 'POST',
          body: { records: parsed.data.map(row => ({ code: row.codigo, name: row.nombre })) },
        });
        saved(`Activos fijos importados o actualizados: ${imported}.`);
      }}>
      <p className="form-note">Usa los encabezados <code>codigo,nombre</code>. Si el código ya existe, se actualizará su nombre y se conservará el vínculo. Máximo 1.000 registros por archivo.</p>
      <Field label="Archivo CSV"><input name="csv" type="file" accept=".csv,text/csv" required /></Field>
    </Form></Modal>}
  </>;
}

export function SettingsPage() {
  const { areas, warehouses, version, user, saved } = useWorkspace();
  const users = useData<User[]>('/users', version);
  const [action, setAction] = useState<'areas' | 'warehouses' | 'users'>();
  const close = () => setAction(undefined);
  const titles = { areas: 'Crear área', warehouses: 'Crear bodega', users: 'Crear usuario' };
  return <>
    <div className="dashboard-grid">
      <section className="card"><div className="section-title padded"><h2>Áreas</h2><NewButton onClick={() => setAction('areas')}>Nueva área</NewButton></div>
        <Table rows={areas} rowKey={row => row.id} columns={[{ header: 'Código', cell: row => row.code }, { header: 'Área', cell: row => row.name }]} />
      </section>
      <section className="card"><div className="section-title padded"><h2>Bodegas</h2><NewButton onClick={() => setAction('warehouses')}>Nueva bodega</NewButton></div>
        <Table rows={warehouses} rowKey={row => row.id} columns={[
          { header: 'Bodega', cell: row => <Cell primary={row.name} secondary={row.area_name} /> },
          { header: 'Tipo', cell: row => <Badge value={row.kind} /> },
        ]} />
      </section>
    </div>
    <section className="card"><div className="section-title padded"><h2>Usuarios</h2><NewButton onClick={() => setAction('users')}>Nuevo usuario</NewButton></div>
      <Await load={users}>{rows => <Table rows={rows} rowKey={row => row.id} columns={[
        { header: 'Usuario', cell: row => <Cell primary={row.name + (row.id === user.id ? ' (tú)' : '')} secondary={row.email} /> },
        { header: 'Perfil', cell: row => <Badge value={row.role} /> },
      ]} />}</Await>
    </section>
    {action && <Modal title={titles[action]} close={close}><Form close={close}
      done={() => { close(); saved('Registro creado.'); }} submit={form => {
        const name = input(form, 'name');
        const payload = {
          areas: { name, code: input(form, 'code') },
          warehouses: { name, area_id: Number(input(form, 'area')), kind: input(form, 'kind') },
          users: { name, email: input(form, 'email'), role: input(form, 'role'), password: String(form.get('password') ?? '') },
        };
        return api('/' + action, { method: 'POST', body: payload[action] });
      }}>
      <Field label="Nombre"><input name="name" required maxLength={120} /></Field>
      {action === 'areas' && <Field label="Código de área"><input name="code" required maxLength={30} /></Field>}
      {action === 'warehouses' && <>
        <Field label="Área"><select name="area" required defaultValue=""><AreaOptions /></select></Field>
        <Field label="Tipo de bodega"><select name="kind">{warehouseKinds.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}</select></Field>
      </>}
      {action === 'users' && <>
        <Field label="Correo"><input type="email" name="email" required maxLength={254} /></Field>
        <Field label="Perfil"><select name="role" defaultValue="viewer">{['viewer','operator','admin'].map(key =>
          <option key={key} value={key}>{labels[key]}</option>)}</select></Field>
        <Field label="Contraseña inicial (mínimo 12 caracteres)"><input type="password" name="password" required minLength={12} maxLength={128} autoComplete="new-password" /></Field>
      </>}
    </Form></Modal>}
  </>;
}
