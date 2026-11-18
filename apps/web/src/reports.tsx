import { Download } from 'lucide-react';
import Papa from 'papaparse';
import { useState } from 'react';
import { Report, useData } from './api';
import { useWorkspace } from './context';
import { today } from './format';
import { Await, Field, Table } from './ui';

const reportTypes = [
  { id: 'inventory', label: 'Inventario actual', dates: false },
  { id: 'loans', label: 'Préstamos', dates: true },
  { id: 'tickets', label: 'Tickets y reparaciones', dates: true },
  { id: 'costs', label: 'Costos', dates: true },
  { id: 'history', label: 'Historial de equipos', dates: true },
  { id: 'stock', label: 'Existencias de suministros', dates: false },
  { id: 'movements', label: 'Movimientos de suministros', dates: true },
];

function download(report: Report, type: string) {
  const data = Papa.unparse({ fields: report.columns, data: report.rows }, { escapeFormulae: true });
  const url = URL.createObjectURL(new Blob(['\ufeff', data], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `hvc-${type}-${today()}.csv`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function ReportsPage() {
  const { area, version } = useWorkspace();
  const [type, setType] = useState('inventory');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const dates = reportTypes.find(report => report.id === type)?.dates;
  const query = new URLSearchParams({ type });
  if (area) query.set('area', area);
  if (dates && from) query.set('from', from);
  if (dates && to) query.set('to', to);
  const key = query.toString();
  const load = useData<Report>('/reports?' + key, version);
  return <section className="card">
    <div className="report-controls">
      <Field label="Tipo de reporte"><select value={type} onChange={event => setType(event.target.value)}>
        {reportTypes.map(report => <option key={report.id} value={report.id}>{report.label}</option>)}
      </select></Field>
      {dates && <>
        <Field label="Desde"><input type="date" value={from} max={to || undefined} onChange={event => setFrom(event.target.value)} /></Field>
        <Field label="Hasta"><input type="date" value={to} min={from || undefined} onChange={event => setTo(event.target.value)} /></Field>
      </>}
      <button className="button primary" disabled={!load.data} onClick={() => load.data && download(load.data, type)}>
        <Download size={17} /> Descargar CSV
      </button>
    </div>
    <Await load={load}>{report => <>
      <div className="table-summary">{report.rows.length} registros</div>
      <Table<Report['rows'][number]> key={key} rows={report.rows} rowKey={(_, index) => index}
        columns={report.columns.map((header, index) => ({ header, cell: row => row[index] ?? '—' }))} />
    </>}</Await>
  </section>;
}
