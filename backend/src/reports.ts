import { Controller, Get, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { Database } from './database';
import { localDate, parse } from './validation';
import { dateFields, dateRange, dateSql, getPage, pageFields, queryId } from './listing';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly db: Database) {}

  @Get()
  async summary(@Query('area') area: unknown) {
    const areaId = parse(queryId, area) ?? null;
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
          count(*) FILTER (WHERE status IN ('waiting_user','waiting_external'))::int AS waiting_tickets,
          count(*) FILTER (WHERE status IN ('resolved','closed'))::int AS resolved_tickets,
          count(*) FILTER (WHERE status NOT IN ('resolved','closed') AND first_response_at IS NULL AND response_due_at < now())::int AS response_overdue,
          count(*) FILTER (WHERE status NOT IN ('resolved','closed') AND resolution_due_at < now())::int AS resolution_overdue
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

const reports = {
  inventory: {
    columns: ['Código TIC','Equipo','Categoría','Serie','Área','Bodega','Activo fijo','Estado'],
    sql: `SELECT a.tag,a.name,a.category,a.serial,d.name AS area,w.name AS warehouse,f.code AS fixed_asset,a.status
      FROM assets a JOIN areas d ON d.id=a.area_id LEFT JOIN warehouses w ON w.id=a.warehouse_id
      LEFT JOIN fixed_assets f ON f.id=a.fixed_asset_id WHERE ($1::int IS NULL OR a.area_id=$1)
      AND ${dateSql('a.created_at',2)}`,
    order: 'a.tag',
  },
  loans: {
    columns: ['Préstamo','Código TIC','Responsable receptor','Área','Entregado por TIC','Salida','Vencimiento','Devolución','Nota de salida','Nota de devolución'],
    sql: `SELECT l.id,a.tag,l.borrower,d.name AS area,l.issued_by_name,l.checked_out_at,l.due_on::text,l.returned_at,l.note,l.return_note
      FROM loans l JOIN assets a ON a.id=l.asset_id JOIN areas d ON d.id=l.area_id
      WHERE ($1::int IS NULL OR l.area_id=$1) AND ${dateSql('l.checked_out_at',2)}`,
    order: 'l.checked_out_at DESC,l.id DESC',
  },
  tickets: {
    columns: ['Ticket','Asunto','Descripción','Área','Código TIC','Tipo','Categoría','Canal','Prioridad','Estado','Responsable',
      'Creación','Límite primera respuesta','Primera respuesta','Límite resolución','Fecha tentativa de solución','Resolución registrada','Cierre','Solución'],
    sql: `SELECT t.id,t.title,t.description,d.name AS area,a.tag,
      CASE WHEN t.kind='supply' THEN 'supply' ELSE 'support' END AS kind,t.category,t.source,t.priority,t.status,u.name AS assignee,
      t.created_at,t.response_due_at,t.first_response_at,t.resolution_due_at,t.estimated_resolution_on::text,
      t.resolved_at,t.closed_at,t.resolution
      FROM tickets t JOIN areas d ON d.id=t.area_id LEFT JOIN assets a ON a.id=t.asset_id LEFT JOIN users u ON u.id=t.assigned_to
      WHERE ($1::int IS NULL OR t.area_id=$1) AND ${dateSql('t.created_at',2)}`,
    order: 't.created_at DESC,t.id DESC',
  },
  costs: {
    columns: ['Costo','Código TIC','Ticket','Área','Tipo','Monto USD','Fecha','Concepto'],
    sql: `SELECT c.id,a.tag,c.ticket_id,d.name AS area,c.kind,c.amount,c.incurred_on::text,c.description
      FROM costs c JOIN assets a ON a.id=c.asset_id JOIN areas d ON d.id=c.area_id
      WHERE ($1::int IS NULL OR c.area_id=$1) AND ${dateSql('c.incurred_on',2,true)}`,
    order: 'c.incurred_on DESC,c.id DESC',
  },
  history: {
    columns: ['Registro','Código TIC','Área','Evento','Detalle','Responsable','Fecha'],
    sql: `SELECT h.id,a.tag,d.name AS area,h.kind,h.detail,coalesce(u.name,'Usuario eliminado') AS actor,h.created_at
      FROM asset_history h JOIN assets a ON a.id=h.asset_id JOIN areas d ON d.id=h.area_id LEFT JOIN users u ON u.id=h.actor_id
      WHERE ($1::int IS NULL OR h.area_id=$1) AND ${dateSql('h.created_at',2)}`,
    order: 'h.created_at DESC,h.id DESC',
  },
  stock: {
    columns: ['SKU','Suministro','Unidad','Área','Bodega','Existencia','Mínimo'],
    sql: `SELECT p.sku,p.name,p.unit,d.name AS area,w.name AS warehouse,s.quantity,s.minimum
      FROM stock s JOIN supplies p ON p.id=s.supply_id JOIN warehouses w ON w.id=s.warehouse_id
      JOIN areas d ON d.id=w.area_id
      LEFT JOIN LATERAL (SELECT created_at FROM stock_movements
        WHERE warehouse_id=s.warehouse_id AND supply_id=s.supply_id ORDER BY created_at DESC,id DESC LIMIT 1) last ON true
      WHERE ($1::int IS NULL OR w.area_id=$1) AND ${dateSql('last.created_at',2)}`,
    order: 'd.name,w.name,p.name,w.id,p.id',
  },
  movements: {
    columns: ['Movimiento','SKU','Suministro','Área','Bodega','Variación','Saldo','Motivo','Responsable','Fecha'],
    sql: `SELECT m.id,p.sku,p.name,d.name AS area,w.name AS warehouse,m.delta,m.balance,m.reason,coalesce(u.name,'Usuario eliminado') AS actor,m.created_at
      FROM stock_movements m JOIN supplies p ON p.id=m.supply_id JOIN warehouses w ON w.id=m.warehouse_id
      JOIN areas d ON d.id=w.area_id LEFT JOIN users u ON u.id=m.actor_id
      WHERE ($1::int IS NULL OR w.area_id=$1) AND ${dateSql('m.created_at',2)}`,
    order: 'm.created_at DESC,m.id DESC',
  },
};

const statusLabels: Record<string, string> = {
  available: 'Disponible', loaned: 'Prestado', maintenance: 'En reparación', retired: 'De baja',
  open: 'Nuevo', in_progress: 'En curso', waiting_user: 'Pendiente del solicitante', waiting_external: 'En espera externa',
  resolved: 'Resuelto', closed: 'Cerrado', support: 'Soporte', supply: 'Suministros',
  general: 'General', equipment: 'Equipos', access: 'Accesos', software: 'Software', network: 'Red y conectividad',
  portal: 'Portal de solicitudes', staff: 'Registro TIC',
  repair: 'Reparación', replacement: 'Cambio', other: 'Otro', low: 'Baja', normal: 'Normal',
  high: 'Alta', urgent: 'Urgente', registered: 'Registro', updated: 'Actualización', transferred: 'Traslado',
  returned: 'Devolución', ticket_created: 'Ticket creado', repair_started: 'Reparación iniciada',
  repair_completed: 'Reparación terminada', cost_recorded: 'Costo registrado',
};

const timestamp = new Intl.DateTimeFormat('es-EC', {
  timeZone: 'America/Guayaquil', dateStyle: 'short', timeStyle: 'short',
});

const reportQuery = z.strictObject({
  type: z.enum(['inventory','loans','tickets','costs','history','stock','movements']),
  area: queryId, ...dateFields, ...pageFields,
});

function describeReport(query: unknown) {
  const { type, area, page, pageSize, ...range } = parse(reportQuery, query);
  const params = [area ?? null,...dateRange(range)];
  return {
    ...reports[type], type, page, pageSize, params,
    format: (row: Record<string, unknown>) => Object.entries(row).map(([key, value]) => {
      if (value instanceof Date) return timestamp.format(value);
      if (value && ['status','kind','priority','category','source'].includes(key)) {
        if (type === 'history' && value === 'loaned') return 'Préstamo';
        if (type === 'history' && value === 'retired') return 'Baja';
        return statusLabels[String(value)] ?? value;
      }
      return value;
    }),
  };
}

function csvLine(fields: unknown[]) {
  return fields.map(value => {
    const text = String(value ?? '');
    const safe = typeof value === 'string' && /^[=+\-@\t\r]/.test(value) ? "'" + text : text;
    return '"' + safe.replaceAll('"', '""') + '"';
  }).join(',') + '\r\n';
}

async function writeChunk(response: Response, data: string) {
  if (response.destroyed || response.write(data)) return;
  await new Promise<void>(resolve => {
    const resume = () => {
      response.off('drain', resume);
      response.off('close', resume);
      resolve();
    };
    response.once('drain', resume);
    response.once('close', resume);
  });
}

@Controller('reports')
export class ReportsController {
  constructor(private readonly db: Database) {}

  @Get()
  async report(@Query() query: unknown) {
    const { columns, sql, order, params, page, pageSize, format } = describeReport(query);
    const { items, ...result } = await getPage(this.db, sql, order, params, { page, pageSize });
    return { columns, rows: items.map(format), ...result };
  }

  @Get('export')
  async exportReport(@Query() query: unknown, @Res() response: Response) {
    const { columns, sql, order, params, type, format } = describeReport(query);
    try {
      await this.db.transaction(async client => {
        await client.query(`DECLARE hvc_report NO SCROLL CURSOR FOR ${sql} ORDER BY ${order}`, params);
        response.type('text/csv; charset=utf-8');
        response.attachment(`hvc-${type}-${localDate()}.csv`);
        await writeChunk(response, '\ufeff' + csvLine(columns));
        while (!response.destroyed) {
          const { rows } = await client.query('FETCH FORWARD 500 FROM hvc_report');
          if (!rows.length) break;
          await writeChunk(response, rows.map(row => csvLine(format(row))).join(''));
          if (rows.length < 500) break;
        }
      });
      response.end();
    } catch (error) {
      if (!response.headersSent) throw error;
      response.destroy(error instanceof Error ? error : undefined);
    }
  }
}
