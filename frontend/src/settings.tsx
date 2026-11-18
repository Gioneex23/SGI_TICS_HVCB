import { useState } from 'react';
import { api, Area, Choice, Page, User, usePage, Warehouse } from './api';
import { useWorkspace } from './context';
import { labels } from './format';
import { RemotePicker } from './picker';
import { Await, Badge, Cell, Field, Form, input, Modal, NewButton, PagedTable, SearchBox } from './ui';

const settings = [
  { key: 'areas', label: 'Áreas', create: 'Nueva área', title: 'Crear área' },
  { key: 'warehouses', label: 'Bodegas', create: 'Nueva bodega', title: 'Crear bodega' },
  { key: 'users', label: 'Usuarios', create: 'Nuevo usuario', title: 'Crear usuario' },
] as const;
type Category = typeof settings[number]['key'];

function SettingsList<T extends { id: number }>({ category, search, columns }: {
  category: Category; search: string; columns: Parameters<typeof PagedTable<T>>[0]['columns'];
}) {
  const { version } = useWorkspace();
  const { load, setPage } = usePage<Page<T>>('/' + category, { q: search }, version);
  return <Await load={load}>{data =>
    <PagedTable data={data} onPage={setPage} rowKey={row => row.id} columns={columns} />}</Await>;
}

function SettingsEditor({ category, close }: { category: typeof settings[number]; close: () => void }) {
  const { saved } = useWorkspace();
  const [area, setArea] = useState<Choice | null>(null);
  const action = category.key;
  return <Modal title={category.title} close={close}><Form close={close} disabled={action === 'warehouses' && !area}
    done={() => { close(); saved('Registro creado.'); }} submit={form => {
      const name = input(form, 'name');
      const payload = {
        areas: { name, code: input(form, 'code') },
        warehouses: { name, area_id: area?.id, kind: input(form, 'kind') },
        users: { name, email: input(form, 'email'), role: input(form, 'role'), password: String(form.get('password') ?? '') },
      };
      return api('/' + action, { method: 'POST', body: payload[action] });
    }}>
    <Field label="Nombre"><input name="name" required maxLength={120} /></Field>
    {action === 'areas' && <Field label="Código de área"><input name="code" required maxLength={30} /></Field>}
    {action === 'warehouses' && <>
      <RemotePicker label="Área" path="/areas/options" value={area} onChange={setArea} />
      <Field label="Tipo de bodega"><select name="kind">
        <option value="equipment">{labels.equipment}</option><option value="supplies">{labels.supplies}</option>
      </select></Field>
    </>}
    {action === 'users' && <>
      <Field label="Correo"><input type="email" name="email" required maxLength={254} /></Field>
      <Field label="Perfil"><select name="role" defaultValue="viewer">{['requester','viewer','operator','admin'].map(key =>
        <option key={key} value={key}>{labels[key]}</option>)}</select></Field>
      <Field label="Contraseña inicial (mínimo 12 caracteres)"><input type="password" name="password" required minLength={12} maxLength={128} autoComplete="new-password" /></Field>
    </>}
  </Form></Modal>;
}

export function SettingsPage() {
  const { user } = useWorkspace();
  const [category, setCategory] = useState<typeof settings[number]>(settings[0]);
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');
  return <>
    <div className="subnav" aria-label="Vistas de configuración">
      {settings.map(item => <button key={item.key} className={category.key === item.key ? 'selected' : ''}
        aria-pressed={category.key === item.key} onClick={() => { setCategory(item); setSearch(''); }}>{item.label}</button>)}
    </div>
    <section className="card">
      <div className="toolbar">
        <SearchBox value={search} onChange={setSearch} placeholder={'Buscar en ' + category.label.toLowerCase()} />
        <NewButton onClick={() => setCreating(true)}>{category.create}</NewButton>
      </div>
      {category.key === 'areas' && <SettingsList<Area> key="areas" category="areas" search={search}
        columns={[{ header: 'Código', cell: row => row.code }, { header: 'Área', cell: row => row.name }]} />}
      {category.key === 'warehouses' && <SettingsList<Warehouse> key="warehouses" category="warehouses" search={search} columns={[
        { header: 'Bodega', cell: row => <Cell primary={row.name} secondary={row.area_name} /> },
        { header: 'Tipo', cell: row => <Badge value={row.kind} /> },
      ]} />}
      {category.key === 'users' && <SettingsList<User> key="users" category="users" search={search} columns={[
        { header: 'Usuario', cell: row => <Cell primary={row.name + (row.id === user.id ? ' (tú)' : '')} secondary={row.email} /> },
        { header: 'Perfil', cell: row => <Badge value={row.role} /> },
      ]} />}
    </section>
    {creating && <SettingsEditor category={category} close={() => setCreating(false)} />}
  </>;
}
