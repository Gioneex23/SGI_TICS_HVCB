import { useState } from 'react';
import { api, Area, Choice, ManagedUser, Page, Role, usePage, Warehouse } from './api';
import { useWorkspace } from './context';
import { dateTime, labels } from './format';
import { RemotePicker } from './picker';
import { Await, Badge, Cell, DateFilters, DateRange, Field, Form, input, Modal, NewButton, PageActions, PagedTable, SearchBox } from './ui';

const settings = [
  { key: 'areas', route: 'configuracion', label: 'Áreas', create: 'Nueva área', title: 'Crear área', edit: 'Editar área' },
  { key: 'warehouses', route: 'configuracion-bodegas', label: 'Bodegas', create: 'Nueva bodega', title: 'Crear bodega', edit: 'Editar bodega' },
  { key: 'users', route: 'configuracion-usuarios', label: 'Usuarios', create: 'Nuevo usuario', title: 'Crear usuario', edit: 'Editar usuario' },
] as const;
type Category = typeof settings[number]['key'];
type EditRecord = { key: 'areas'; record: Area } | { key: 'warehouses'; record: Warehouse } | { key: 'users'; record: ManagedUser };
const roles: Role[] = ['admin','consultation'];

function SettingsList<T extends { id: number; created_at?: string | null }>({ category, search, dates, columns, onEdit }: {
  category: Category; search: string; dates: DateRange; columns: Parameters<typeof PagedTable<T>>[0]['columns'];
  onEdit: (record: T) => void;
}) {
  const { version } = useWorkspace();
  const { load, pagination } = usePage<Page<T>>('/' + category, { q: search, ...dates }, version);
  return <Await load={load}>{data =>
    <PagedTable data={data} {...pagination} rowKey={row => row.id}
      columns={[...columns, { header: 'Registro', cell: row => dateTime(row.created_at) },
        { header: 'Acciones', cell: row => <button type="button" className="button small" onClick={() => onEdit(row)}>Editar</button> }]} />}</Await>;
}

function SettingsEditor({ category, edit, close }: { category: typeof settings[number]; edit?: EditRecord; close: () => void }) {
  const { saved } = useWorkspace();
  const record = edit?.record;
  const account = edit?.key === 'users' ? edit.record : undefined;
  const existingArea = edit?.key === 'warehouses' ? edit.record : account?.role === 'consultation' ? account : undefined;
  const [area, setArea] = useState<Choice | null>(existingArea?.area_id
    ? { id: existingArea.area_id, label: existingArea.area_name ?? '' } : null);
  const [role, setRole] = useState<Role>(account?.role ?? 'consultation');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const action = edit?.key ?? category.key;
  const unassignedConsultation = account?.role === 'consultation' && account.area_id === null;
  const needsArea = action === 'warehouses' || (action === 'users' && role === 'consultation' && !unassignedConsultation);
  return <><Modal title={edit ? category.edit : category.title} close={close}><Form close={close} disabled={needsArea && !area}
    onDelete={edit ? () => setConfirmDelete(true) : undefined}
    done={() => { close(); saved(edit ? 'Registro actualizado.' : 'Registro creado.'); }} submit={form => {
      const name = input(form, 'name');
      const password = String(form.get('password') ?? '');
      const payload = {
        areas: { name, code: input(form, 'code') },
        warehouses: { name, area_id: area?.id, kind: input(form, 'kind') },
        users: { name, email: input(form, 'email'), cedula: input(form, 'cedula') || undefined,
          role, area_id: role === 'consultation' ? area?.id ?? null : null,
          password: edit && !password ? undefined : password },
      };
      return api('/' + action + (record ? '/' + record.id : ''), { method: edit ? 'PATCH' : 'POST', body: payload[action] });
    }}>
    <Field label="Nombre"><input name="name" defaultValue={record?.name} required maxLength={120} /></Field>
    {action === 'areas' && <Field label="Código de área"><input name="code" defaultValue={edit?.key === 'areas' ? edit.record.code : ''}
      required maxLength={30} /></Field>}
    {action === 'warehouses' && <>
      <RemotePicker label="Área" path="/areas/options" value={area} onChange={setArea} />
      <Field label="Tipo de bodega"><select name="kind" defaultValue={edit?.key === 'warehouses' ? edit.record.kind : 'equipment'}>
        <option value="equipment">{labels.equipment}</option><option value="supplies">{labels.supplies}</option>
      </select></Field>
    </>}
    {action === 'users' && <>
      <Field label="Cédula"><input name="cedula" inputMode="numeric" pattern="[0-9]{10}" maxLength={10}
        defaultValue={account?.cedula ?? ''} placeholder="10 dígitos" required={!account || !!account.cedula} /></Field>
      <Field label="Correo"><input type="email" name="email" defaultValue={account?.email} required maxLength={254} /></Field>
      <Field label="Perfil"><select value={role} onChange={event => setRole(event.target.value as Role)}>{roles.map(key =>
        <option key={key} value={key}>{labels[key]}</option>)}</select></Field>
      {role === 'consultation' ? <RemotePicker label="Área del usuario" path="/areas/options" value={area} onChange={setArea} /> :
        <Field label="Área asignada"><input value="TIC (automática)" readOnly /></Field>}
      <Field label={edit ? 'Nueva contraseña (opcional)' : 'Contraseña inicial (mínimo 12 caracteres)'}>
        <input type="password" name="password" required={!edit} minLength={12} maxLength={128} autoComplete="new-password" />
      </Field>
    </>}
  </Form></Modal>
    {edit && confirmDelete && <DeleteRecord edit={edit} cancel={() => setConfirmDelete(false)}
      done={() => { close(); saved('Registro eliminado.'); }} />}
  </>;
}

function DeleteRecord({ edit, cancel, done }: { edit: EditRecord; cancel: () => void; done: () => void }) {
  const [confirmation, setConfirmation] = useState('');
  return <Modal title="Eliminar registro" close={cancel}>
    <Form close={cancel} done={done} submitLabel="Eliminar definitivamente" disabled={confirmation !== 'confirmar'}
      submit={() => api('/' + edit.key + '/' + edit.record.id, { method: 'DELETE', body: { confirmation } })}>
      <p>Vas a eliminar <strong>{edit.record.name}</strong>. Esta acción es permanente.</p>
      <Field label='Escribe «confirmar» para continuar'>
        <input value={confirmation} onChange={event => setConfirmation(event.target.value)}
          autoComplete="off" autoFocus required />
      </Field>
    </Form>
  </Modal>;
}

export function SettingsPage() {
  return <SettingsSection category={settings[0]} />;
}

export function WarehouseSettingsPage() {
  return <SettingsSection category={settings[1]} />;
}

export function UserSettingsPage() {
  return <SettingsSection category={settings[2]} />;
}

function SettingsSection({ category }: { category: typeof settings[number] }) {
  const { user } = useWorkspace();
  const [editor, setEditor] = useState<'new' | EditRecord>();
  const [search, setSearch] = useState('');
  const [dates, setDates] = useState({ from: '', to: '' });
  return <>
    <PageActions><NewButton onClick={() => setEditor('new')}>{category.create}</NewButton></PageActions>
    <nav className="subnav" aria-label="Vistas de configuración">
      {settings.map(item => <a key={item.key} href={`#${item.route}`} className={category.key === item.key ? 'selected' : ''}
        aria-current={category.key === item.key ? 'page' : undefined}>{item.label}</a>)}
    </nav>
    <section className="card">
      <div className="toolbar">
        <SearchBox value={search} onChange={setSearch} placeholder={category.key === 'users' ?
          'Buscar por nombre, cédula, correo o área' : 'Buscar en ' + category.label.toLowerCase()} />
        <DateFilters label="Fecha de registro" value={dates} onChange={setDates} />
      </div>
      {category.key === 'areas' && <SettingsList<Area> key="areas" category="areas" search={search} dates={dates}
        onEdit={record => setEditor({ key: 'areas', record })}
        columns={[{ header: 'Código', cell: row => row.code }, { header: 'Área', cell: row => row.name }]} />}
      {category.key === 'warehouses' && <SettingsList<Warehouse> key="warehouses" category="warehouses" search={search} dates={dates}
        onEdit={record => setEditor({ key: 'warehouses', record })} columns={[
        { header: 'Bodega', cell: row => <Cell primary={row.name} secondary={row.area_name} /> },
        { header: 'Tipo', cell: row => <Badge value={row.kind} /> },
      ]} />}
      {category.key === 'users' && <SettingsList<ManagedUser> key="users" category="users" search={search} dates={dates}
        onEdit={record => setEditor({ key: 'users', record })} columns={[
        { header: 'Usuario', cell: row => <Cell primary={row.name + (row.id === user.id ? ' (tú)' : '')} secondary={row.email} /> },
        { header: 'Cédula', cell: row => row.cedula ?? 'Por registrar' },
        { header: 'Perfil', cell: row => <Badge value={row.role} /> },
        { header: 'Área asignada', cell: row => row.area_name ?? 'Por asignar' },
      ]} />}
    </section>
    {editor && <SettingsEditor category={category} edit={editor === 'new' ? undefined : editor} close={() => setEditor(undefined)} />}
  </>;
}
