import { ArrowDownToLine, ArrowRight, Boxes, CircleCheck, Clock3, Monitor, ReceiptText, Ticket as TicketIcon, Wrench } from 'lucide-react';
import { Dashboard, useData } from './api';
import { useWorkspace } from './context';
import { dateTime, money } from './format';
import { Await, Badge, Cell, Table } from './ui';

export function DashboardPage() {
  const { version } = useWorkspace();
  const load = useData<Dashboard>('/dashboard', version);
  return <Await load={load}>{data => {
    const metrics = [
      { label: 'Equipos registrados', value: data.total_assets, hint: `${data.available} disponibles`, icon: Monitor, tone: 'teal', href: '#inventario' },
      { label: 'En reparación', value: data.maintenance, hint: 'Equipos en mantenimiento', icon: Wrench, tone: 'amber', href: '#tickets' },
      { label: 'Tickets pendientes', value: data.open_tickets + data.in_progress_tickets + data.waiting_tickets, hint: `${data.in_progress_tickets} en curso · ${data.waiting_tickets} en espera`, icon: TicketIcon, tone: 'blue' },
      { label: 'Tickets resueltos', value: data.resolved_tickets, hint: 'Solicitudes atendidas', icon: CircleCheck, tone: 'green' },
    ];
    const buckets = [
      { name: 'Disponibles', count: data.available, tone: 'teal' },
      { name: 'Prestados', count: data.loaned, tone: 'blue' },
      { name: 'En reparación', count: data.maintenance, tone: 'amber' },
      { name: 'De baja', count: data.retired, tone: 'gray' },
    ];
    const total = data.total_assets || 1;
    return <>
      <div className="metrics">{metrics.map(metric => {
        const Card = metric.href ? 'a' : 'div';
        return <Card href={metric.href} className="metric card" key={metric.label}>
          <div className={`metric-icon ${metric.tone}`}><metric.icon size={20} /></div>
          <span>{metric.label}</span><strong>{metric.value.toLocaleString('es-EC')}</strong><small>{metric.hint}</small>
        </Card>;
      })}</div>
      <div className="dashboard-grid">
        <section className="card dashboard-card">
          <div className="section-title"><div><h2>Estado del inventario</h2><p>Distribución de los equipos registrados</p></div></div>
          <div className="distribution" aria-hidden="true">{buckets.map(bucket => bucket.count > 0 &&
            <span key={bucket.name} className={bucket.tone} style={{ flexGrow: bucket.count }} />)}</div>
          <ul className="legend">{buckets.map(bucket => <li key={bucket.name}><i className={bucket.tone} />
            <span>{bucket.name}</span><strong>{bucket.count}</strong><small>{Math.round(bucket.count / total * 100)}%</small></li>)}</ul>
        </section>
        <section className="card dashboard-card">
          <div className="section-title"><div><h2>Seguimiento operativo</h2><p>Vencimientos, existencias y gasto operativo</p></div></div>
          <div className="watch-list">
            <a href="#prestamos"><Clock3 size={18} /><span>Préstamos vencidos</span><strong>{data.overdue_loans}</strong><ArrowRight size={15} /></a>
            <div><Clock3 size={18} /><span>Primera respuesta fuera de plazo</span><strong>{data.response_overdue}</strong></div>
            <div><Clock3 size={18} /><span>Resoluciones fuera de plazo</span><strong>{data.resolution_overdue}</strong></div>
            <a href="#bodegas"><Boxes size={18} /><span>Suministros en el mínimo o por debajo</span><strong>{data.low_stock}</strong><ArrowRight size={15} /></a>
            <a href="#costos"><ReceiptText size={18} /><span>Costos del mes</span><strong>{money(data.monthly_cost)}</strong><ArrowRight size={15} /></a>
          </div>
        </section>
      </div>
      <section className="card">
        <div className="section-title padded"><div><h2>Tickets recientes</h2><p>Últimas solicitudes registradas</p></div>
          <div className="section-title-actions">
            <a href="#tickets" className="button small">Ver soporte <ArrowRight size={15} /></a>
            <a href="#tickets-suministros" className="button small">Ver suministros <ArrowRight size={15} /></a>
          </div>
        </div>
        <Table rows={data.recent_tickets} rowKey={row => row.id} columns={[
          { header: 'Ticket', cell: row => <Cell primary={row.title} secondary={`#${row.id} · ${row.area_name}`} /> },
          { header: 'Tipo', cell: row => <Badge value={row.kind === 'repair' ? 'support' : row.kind} /> },
          { header: 'Prioridad', cell: row => <Badge value={row.priority} /> },
          { header: 'Estado', cell: row => <Badge value={row.status} /> },
          { header: 'Fecha', cell: row => dateTime(row.created_at) },
        ]} />
      </section>
      <a className="text-link" href="#reportes"><ArrowDownToLine size={16} />Ir a reportes y descargas</a>
    </>;
  }}</Await>;
}
