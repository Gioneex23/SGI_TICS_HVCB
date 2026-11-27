import { Upload } from 'lucide-react';
import Papa from 'papaparse';
import { useState } from 'react';
import { api, FixedAsset, Page, usePage } from './api';
import { useWorkspace } from './context';
import { dateTime } from './format';
import { Await, Badge, Cell, DateFilters, Field, Form, input, Modal, NewButton, PagedTable, SearchBox } from './ui';

export function FixedAssetsPage() {
  const { version, canWrite, saved } = useWorkspace();
  const [search, setSearch] = useState('');
  const [dates, setDates] = useState({ from: '', to: '' });
  const { load, pagination } = usePage<Page<FixedAsset>>('/fixed-assets', { q: search, ...dates }, version);
  const [action, setAction] = useState<'new' | 'import'>();
  const close = () => setAction(undefined);
  return <>
    <section className="card"><div className="toolbar">
      <SearchBox placeholder="Buscar código patrimonial o equipo" value={search} onChange={setSearch} />
      <div className="toolbar-buttons">
        {canWrite && <button className="button" onClick={() => setAction('import')}><Upload size={16} />Importar CSV</button>}
        {canWrite && <NewButton onClick={() => setAction('new')}>Registrar activo fijo</NewButton>}
      </div>
    </div>
    <div className="filter-row"><DateFilters label="Fecha de actualización" value={dates} onChange={setDates} /></div>
    <Await load={load}>{data => <PagedTable data={data} {...pagination}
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
