import { Download } from 'lucide-react';
import { useState } from 'react';
import { queryPath, Report, usePage } from './api';
import { useWorkspace } from './context';
import { Await, Field, Pagination, Table } from './ui';

const reportTypes = [
  { id: 'inventory', label: 'Inventario actual', dates: false },
  { id: 'loans', label: 'Préstamos', dates: true },
  { id: 'tickets', label: 'Tickets y reparaciones', dates: true },
  { id: 'costs', label: 'Costos', dates: true },
  { id: 'history', label: 'Historial de equipos', dates: true },
  { id: 'stock', label: 'Existencias de suministros', dates: false },
  { id: 'movements', label: 'Movimientos de suministros', dates: true },
];

export function ReportsPage() {
  const { area, version } = useWorkspace();
  const [type, setType] = useState('inventory');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const dates = reportTypes.find(report => report.id === type)?.dates;
  const filters = { type, area, from: dates ? from : undefined, to: dates ? to : undefined };
  const { load, setPage } = usePage<Report>('/reports', filters, version);
  return <section className="card">
    <div className="report-controls">
      <Field label="Tipo de reporte"><select value={type} onChange={event => setType(event.target.value)}>
        {reportTypes.map(report => <option key={report.id} value={report.id}>{report.label}</option>)}
      </select></Field>
      {dates && <>
        <Field label="Desde"><input type="date" value={from} max={to || undefined} onChange={event => setFrom(event.target.value)} /></Field>
        <Field label="Hasta"><input type="date" value={to} min={from || undefined} onChange={event => setTo(event.target.value)} /></Field>
      </>}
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
      <Pagination data={report} onPage={setPage} />
    </>}</Await>
  </section>;
}
