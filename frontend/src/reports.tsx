import { Download } from 'lucide-react';
import { useState } from 'react';
import { Choice, queryPath, Report, usePage } from './api';
import { useWorkspace } from './context';
import { RemotePicker } from './picker';
import { Await, DateFilters, Field, Pagination, Table } from './ui';

const reportTypes = [
  { id: 'inventory', label: 'Inventario actual', dateLabel: 'Fecha de registro' },
  { id: 'loans', label: 'Préstamos', dateLabel: 'Fecha de salida' },
  { id: 'tickets', label: 'Tickets y reparaciones', dateLabel: 'Fecha de creación' },
  { id: 'costs', label: 'Costos', dateLabel: 'Fecha del gasto' },
  { id: 'history', label: 'Historial de equipos', dateLabel: 'Fecha del evento' },
  { id: 'stock', label: 'Existencias de suministros', dateLabel: 'Fecha del último movimiento' },
  { id: 'movements', label: 'Movimientos de suministros', dateLabel: 'Fecha del movimiento' },
];

export function ReportsPage() {
  const { selectedArea, version } = useWorkspace();
  const [type, setType] = useState('inventory');
  const [area, setArea] = useState<Choice | null>(selectedArea);
  const [dates, setDates] = useState({ from: '', to: '' });
  const dateLabel = reportTypes.find(report => report.id === type)?.dateLabel ?? 'Fecha';
  const filters = { type, area: area?.id, ...dates };
  const { load, pagination } = usePage<Report>('/reports', filters, version);
  return <section className="card">
    <div className="report-controls">
      <div className="report-filters">
        <Field label="Tipo de reporte"><select value={type} onChange={event => { setType(event.target.value); setDates({ from: '', to: '' }); }}>
          {reportTypes.map(report => <option key={report.id} value={report.id}>{report.label}</option>)}
        </select></Field>
        <RemotePicker label="Área" path="/areas/options" placeholder="Todas las áreas" value={area} onChange={setArea} />
        <DateFilters label={dateLabel} value={dates} onChange={setDates} />
      </div>
      {load.data
        ? <a className="button primary" href={queryPath('/api/reports/export', filters)} download>
          <Download size={17} /> Descargar CSV
        </a>
        : <button className="button primary" disabled><Download size={17} /> Descargar CSV</button>}
    </div>
    <Await load={load}>{report => <>
      <div className="table-summary">{report.total} registros</div>
      <Table<Report['rows'][number]> rows={report.rows} rowKey={(_, index) => index}
        columns={report.columns.map((header, index) => ({ header, cell: row => row[index] ?? '—' }))} />
      <Pagination data={report} {...pagination} />
    </>}</Await>
  </section>;
}
