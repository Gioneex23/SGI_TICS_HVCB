import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import { z } from 'zod';
import { Database } from './database';
import { date, id, localDate, parse } from './validation';

const areaFilter = z.string().regex(/^\d+$/).transform(Number).pipe(id).optional();

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly db: Database) {}

  @Get()
  async summary(@Query('area') area: unknown) {
    const areaId = parse(areaFilter, area) ?? null;
    const today = localDate();
    const [result] = await this.db.rows(`WITH inv AS (
        SELECT count(*)::int AS total_assets,
          count(*) FILTER (WHERE status='available')::int AS available,
          count(*) FILTER (WHERE status='loaned')::int AS loaned,
          count(*) FILTER (WHERE status='maintenance')::int AS maintenance,
          count(*) FILTER (WHERE status='retired')::int AS retired
        FROM assets WHERE ($1::int IS NULL OR area_id=$1)
      ), support AS (
        SELECT count(*) FILTER (WHERE status='open')::int AS open_tickets,
          count(*) FILTER (WHERE status='in_progress')::int AS in_progress_tickets,
          count(*) FILTER (WHERE status='resolved')::int AS resolved_tickets
        FROM tickets WHERE ($1::int IS NULL OR area_id=$1)
      )
      SELECT inv.*, support.*,
        (SELECT count(*)::int FROM loans WHERE returned_at IS NULL AND due_on < $2::date
          AND ($1::int IS NULL OR area_id=$1)) AS overdue_loans,
        (SELECT count(*)::int FROM stock s JOIN warehouses w ON w.id=s.warehouse_id
          WHERE s.quantity <= s.minimum AND ($1::int IS NULL OR w.area_id=$1)) AS low_stock,
        (SELECT coalesce(sum(amount),0)::text FROM costs WHERE incurred_on BETWEEN $3::date AND $2::date
          AND ($1::int IS NULL OR area_id=$1)) AS monthly_cost,
        (SELECT coalesce(jsonb_agg(r ORDER BY r.created_at DESC,r.id DESC),'[]'::jsonb) FROM (
          SELECT t.id,t.title,t.kind,t.status,t.priority,t.created_at,a.name AS area_name
          FROM tickets t JOIN areas a ON a.id=t.area_id WHERE ($1::int IS NULL OR t.area_id=$1)
          ORDER BY t.created_at DESC,t.id DESC LIMIT 6
        ) r) AS recent_tickets
      FROM inv CROSS JOIN support`, [areaId,today,`${today.slice(0, 7)}-01`]);
    return result;
  }
}

const datePredicate = (field: string) => `($2::date IS NULL OR ${field} >= $2::date)
  AND ($3::date IS NULL OR ${field} <= $3::date)`;
const localDay = (field: string) => `(${field} AT TIME ZONE 'America/Guayaquil')::date`;

const reports = {
  inventory: {
    columns: ['Código TIC','Equipo','Categoría','Serie','Área','Bodega','Activo fijo','Estado'],
    sql: `SELECT a.tag,a.name,a.category,a.serial,d.name AS area,w.name AS warehouse,f.code AS fixed_asset,a.status
      FROM assets a JOIN areas d ON d.id=a.area_id LEFT JOIN warehouses w ON w.id=a.warehouse_id
      LEFT JOIN fixed_assets f ON f.id=a.fixed_asset_id WHERE ($1::int IS NULL OR a.area_id=$1)
      ORDER BY a.tag`,
  },
  loans: {
    columns: ['Préstamo','Código TIC','Persona o servicio','Área','Salida','Vencimiento','Devolución','Nota de salida','Nota de devolución'],
    sql: `SELECT l.id,a.tag,l.borrower,d.name AS area,l.checked_out_at,l.due_on::text,l.returned_at,l.note,l.return_note
      FROM loans l JOIN assets a ON a.id=l.asset_id JOIN areas d ON d.id=l.area_id
      WHERE ($1::int IS NULL OR l.area_id=$1) AND ${datePredicate(localDay('l.checked_out_at'))}
      ORDER BY l.checked_out_at DESC,l.id DESC`,
  },
  tickets: {
    columns: ['Ticket','Asunto','Descripción','Área','Código TIC','Tipo','Prioridad','Estado','Creación','Cierre','Solución'],
    sql: `SELECT t.id,t.title,t.description,d.name AS area,a.tag,t.kind,t.priority,t.status,t.created_at,t.resolved_at,t.resolution
      FROM tickets t JOIN areas d ON d.id=t.area_id LEFT JOIN assets a ON a.id=t.asset_id
      WHERE ($1::int IS NULL OR t.area_id=$1) AND ${datePredicate(localDay('t.created_at'))}
      ORDER BY t.created_at DESC,t.id DESC`,
  },
  costs: {
    columns: ['Costo','Código TIC','Ticket','Área','Tipo','Monto USD','Fecha','Concepto'],
    sql: `SELECT c.id,a.tag,c.ticket_id,d.name AS area,c.kind,c.amount,c.incurred_on::text,c.description
      FROM costs c JOIN assets a ON a.id=c.asset_id JOIN areas d ON d.id=c.area_id
      WHERE ($1::int IS NULL OR c.area_id=$1) AND ${datePredicate('c.incurred_on')}
      ORDER BY c.incurred_on DESC,c.id DESC`,
  },
  history: {
    columns: ['Registro','Código TIC','Área','Evento','Detalle','Responsable','Fecha'],
    sql: `SELECT h.id,a.tag,d.name AS area,h.kind,h.detail,u.name AS actor,h.created_at
      FROM asset_history h JOIN assets a ON a.id=h.asset_id JOIN areas d ON d.id=h.area_id JOIN users u ON u.id=h.actor_id
      WHERE ($1::int IS NULL OR h.area_id=$1) AND ${datePredicate(localDay('h.created_at'))}
      ORDER BY h.created_at DESC,h.id DESC`,
  },
  stock: {
    columns: ['SKU','Suministro','Unidad','Área','Bodega','Existencia','Mínimo'],
    sql: `SELECT p.sku,p.name,p.unit,d.name AS area,w.name AS warehouse,s.quantity,s.minimum
      FROM stock s JOIN supplies p ON p.id=s.supply_id JOIN warehouses w ON w.id=s.warehouse_id
      JOIN areas d ON d.id=w.area_id WHERE ($1::int IS NULL OR w.area_id=$1)
      ORDER BY d.name,w.name,p.name`,
  },
  movements: {
    columns: ['Movimiento','SKU','Suministro','Área','Bodega','Variación','Saldo','Motivo','Responsable','Fecha'],
    sql: `SELECT m.id,p.sku,p.name,d.name AS area,w.name AS warehouse,m.delta,m.balance,m.reason,u.name AS actor,m.created_at
      FROM stock_movements m JOIN supplies p ON p.id=m.supply_id JOIN warehouses w ON w.id=m.warehouse_id
      JOIN areas d ON d.id=w.area_id JOIN users u ON u.id=m.actor_id
      WHERE ($1::int IS NULL OR w.area_id=$1) AND ${datePredicate(localDay('m.created_at'))}
      ORDER BY m.created_at DESC,m.id DESC`,
  },
};

const statusLabels: Record<string, string> = {
  available: 'Disponible', loaned: 'Prestado', maintenance: 'En reparación', retired: 'De baja',
  open: 'Abierto', in_progress: 'En curso', resolved: 'Resuelto', support: 'Soporte',
  repair: 'Reparación', replacement: 'Cambio', other: 'Otro', low: 'Baja', normal: 'Normal',
  high: 'Alta', urgent: 'Urgente', registered: 'Registro', updated: 'Actualización', transferred: 'Traslado',
  returned: 'Devolución', ticket_created: 'Ticket creado', repair_started: 'Reparación iniciada',
  repair_completed: 'Reparación terminada', cost_recorded: 'Costo registrado',
};

const timestamp = new Intl.DateTimeFormat('es-EC', {
  timeZone: 'America/Guayaquil', dateStyle: 'short', timeStyle: 'short',
});

@Controller('reports')
export class ReportsController {
  constructor(private readonly db: Database) {}

  @Get()
  async report(@Query() query: unknown) {
    const { type, area, from, to } = parse(z.strictObject({
      type: z.enum(['inventory','loans','tickets','costs','history','stock','movements']),
      area: areaFilter, from: date.optional(), to: date.optional(),
    }), query);
    if (from && to && from > to) throw new BadRequestException('La fecha inicial debe ser anterior o igual a la final.');
    const { columns, sql } = reports[type];
    const rows = await this.db.rows(sql, type === 'inventory' || type === 'stock'
      ? [area ?? null] : [area ?? null,from ?? null,to ?? null]);
    return { columns, rows: rows.map(row => Object.entries(row).map(([key, value]) => {
      if (value instanceof Date) return timestamp.format(value);
      if (value && ['status','kind','priority'].includes(key)) {
        if (type === 'history' && value === 'loaned') return 'Préstamo';
        if (type === 'history' && value === 'retired') return 'Baja';
        return statusLabels[String(value)] ?? value;
      }
      return value;
    })) };
  }
}
