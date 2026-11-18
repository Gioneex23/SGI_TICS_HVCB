import {
  BadRequestException, Body, ConflictException, Controller, Get, Param, ParseIntPipe, Patch, Post, Query,
} from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser, Roles, User } from './auth';
import { Database } from './database';
import { addAssetHistory, lockAsset } from './inventory';
import { areaQuery, getPage, normalizeSearch, OPTION_LIMIT, pageNumber, queryId, searchQuery, searchSql } from './listing';
import { date, found, id, parse, text } from './validation';

const ticketSchema = z.strictObject({
  area_id: id, asset_id: id.nullable(), title: text(160), description: text(2000),
  kind: z.enum(['support', 'repair']), priority: z.enum(['low', 'normal', 'high', 'urgent']),
});
type Ticket = z.infer<typeof ticketSchema> & { id: number; status: 'open' | 'in_progress' | 'resolved' };
const transitionSchema = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('in_progress'), detail: text(2000).nullable() }),
  z.strictObject({ status: z.literal('resolved'), detail: text(2000) }),
]);
const costSchema = z.strictObject({
  asset_id: id, ticket_id: id.nullable(), kind: z.enum(['repair', 'replacement', 'other']),
  amount: z.string().trim().regex(/^\d{1,10}(\.\d{1,2})?$/).refine(value => Number(value) > 0),
  description: text(1000), incurred_on: date,
});

@Controller('tickets')
export class TicketsController {
  constructor(private readonly db: Database) {}

  @Get()
  list(@Query() query: unknown) {
    const { area, kind, status, page, q } = parse(areaQuery.extend({
      kind: z.enum(['support','repair']).optional(), status: z.enum(['open','in_progress','resolved']).optional(),
    }), query);
    return getPage(this.db, `SELECT t.*,d.name AS area_name,a.tag AS asset_tag,u.name AS creator_name
      FROM tickets t JOIN areas d ON d.id=t.area_id JOIN users u ON u.id=t.created_by
      LEFT JOIN assets a ON a.id=t.asset_id
      WHERE ($1::int IS NULL OR t.area_id=$1) AND ($2::text IS NULL OR t.kind=$2)
        AND ($3::text IS NULL OR t.status=$3) AND ${searchSql(4,'t.title','a.tag','t.id','d.name')}`,
      't.created_at DESC,t.id DESC', [area ?? null,kind ?? null,status ?? null,normalizeSearch(q)], page);
  }

  @Get('options')
  options(@Query() query: unknown) {
    const { asset, q } = parse(z.strictObject({ asset: queryId, q: searchQuery }), query);
    return this.db.rows(`SELECT t.id, '#' || t.id || ' · ' || t.title AS label
      FROM tickets t WHERE t.asset_id=$1 AND ${searchSql(2,'t.id','t.title')}
      ORDER BY t.created_at DESC,t.id DESC LIMIT ${OPTION_LIMIT}`, [asset ?? null,normalizeSearch(q)]);
  }

  @Get(':id/history')
  async history(@Param('id', ParseIntPipe) ticketId: number, @Query('page') requested: unknown) {
    const page = parse(pageNumber, requested);
    found((await this.db.rows('SELECT id FROM tickets WHERE id=$1', [ticketId]))[0], 'El ticket');
    return getPage(this.db, `SELECT h.id,h.status,h.detail,h.created_at,u.name AS actor_name
      FROM ticket_history h JOIN users u ON u.id=h.actor_id
      WHERE h.ticket_id=$1`, 'h.created_at DESC,h.id DESC', [ticketId], page);
  }

  @Post()
  @Roles('admin', 'operator')
  create(@Body() body: unknown, @CurrentUser() user: User) {
    const input = parse(ticketSchema, body);
    if (input.kind === 'repair' && !input.asset_id) throw new BadRequestException('Selecciona el equipo a reparar.');
    return this.db.transaction(async client => {
      const asset = input.asset_id ? await lockAsset(client, input.asset_id) : null;
      if (asset && (asset.area_id !== input.area_id || asset.status === 'retired')) {
        throw new BadRequestException('El equipo debe estar activo y pertenecer al área seleccionada.');
      }
      const { rows: [ticket] } = await client.query<Ticket>(`INSERT INTO tickets
        (area_id,asset_id,title,description,kind,priority,created_by)
        VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [input.area_id,input.asset_id,input.title,input.description,input.kind,input.priority,user.id]);
      await client.query(`INSERT INTO ticket_history(ticket_id,actor_id,status,detail)
        VALUES ($1,$2,'open','Ticket registrado.')`, [ticket.id,user.id]);
      if (asset) await addAssetHistory(client, asset, user.id, 'ticket_created', `Ticket #${ticket.id}: ${ticket.title}`);
      return ticket;
    });
  }

  @Patch(':id/status')
  @Roles('admin', 'operator')
  updateStatus(@Param('id', ParseIntPipe) ticketId: number, @Body() body: unknown, @CurrentUser() user: User) {
    const { status, detail } = parse(transitionSchema, body);
    return this.db.transaction(async client => {
      const { rows: [ticket] } = await client.query<Ticket>('SELECT * FROM tickets WHERE id=$1 FOR UPDATE', [ticketId]);
      found(ticket, 'El ticket');
      if ((status === 'in_progress' && ticket.status !== 'open') ||
          (status === 'resolved' && ticket.status !== 'in_progress')) {
        throw new ConflictException('El ticket debe pasar de abierto a en curso y luego a resuelto.');
      }
      if (ticket.kind === 'repair' && ticket.asset_id) {
        const asset = await lockAsset(client, ticket.asset_id);
        if (status === 'in_progress' && (asset.status !== 'available' || asset.area_id !== ticket.area_id)) {
          throw new ConflictException('Para iniciar la reparación el equipo debe estar disponible en el área del ticket.');
        }
        if (status === 'resolved' && asset.status !== 'maintenance') {
          throw new ConflictException('El equipo no figura en reparación.');
        }
        await client.query('UPDATE assets SET status=$2 WHERE id=$1',
          [asset.id, status === 'in_progress' ? 'maintenance' : 'available']);
        await addAssetHistory(client, asset, user.id, status === 'in_progress' ? 'repair_started' : 'repair_completed',
          `Ticket #${ticketId}: ${detail ?? 'Reparación iniciada.'}`);
      }
      await client.query(`UPDATE tickets SET status=$2::varchar,resolution=$3,
        resolved_at=CASE WHEN $2::varchar='resolved' THEN now() END WHERE id=$1`,
        [ticketId,status,status === 'resolved' ? detail : null]);
      await client.query('INSERT INTO ticket_history(ticket_id,actor_id,status,detail) VALUES ($1,$2,$3,$4)',
        [ticketId,user.id,status,detail ?? 'Trabajo iniciado.']);
      return { id: ticketId, status };
    });
  }
}

@Controller('costs')
export class CostsController {
  constructor(private readonly db: Database) {}

  @Get()
  list(@Query() query: unknown) {
    const { area, kind, page, q } = parse(areaQuery.extend({
      kind: z.enum(['repair','replacement','other']).optional(),
    }), query);
    return getPage(this.db, `SELECT c.id,c.area_id,c.asset_id,c.ticket_id,c.kind,c.amount,c.description,c.incurred_on::text,
      a.tag AS asset_tag,a.name AS asset_name,d.name AS area_name,u.name AS actor_name
      FROM costs c JOIN assets a ON a.id=c.asset_id JOIN areas d ON d.id=c.area_id
      JOIN users u ON u.id=c.actor_id
      WHERE ($1::int IS NULL OR c.area_id=$1) AND ($2::text IS NULL OR c.kind=$2)
        AND ${searchSql(3,'c.description','c.ticket_id','a.name','a.tag')}`,
      'c.incurred_on DESC,c.id DESC', [area ?? null,kind ?? null,normalizeSearch(q)], page, 'amount');
  }

  @Post()
  @Roles('admin', 'operator')
  create(@Body() body: unknown, @CurrentUser() user: User) {
    const input = parse(costSchema, body);
    return this.db.transaction(async client => {
      const asset = await lockAsset(client, input.asset_id);
      let areaId = asset.area_id;
      if (input.ticket_id) {
        const { rows } = await client.query<{ asset_id: number | null; area_id: number }>(
          'SELECT asset_id,area_id FROM tickets WHERE id=$1', [input.ticket_id]);
        const ticket = found(rows[0], 'El ticket');
        if (ticket.asset_id !== asset.id) throw new BadRequestException('El costo y el ticket deben corresponder al mismo equipo.');
        areaId = ticket.area_id;
      }
      const { rows: [cost] } = await client.query(`INSERT INTO costs
        (area_id,asset_id,ticket_id,actor_id,kind,amount,description,incurred_on)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [areaId,asset.id,input.ticket_id,user.id,input.kind,input.amount,input.description,input.incurred_on]);
      await addAssetHistory(client, { id: asset.id, area_id: areaId }, user.id, 'cost_recorded',
        `Costo #${cost.id}: USD ${input.amount} · ${input.description}`);
      return cost;
    });
  }
}
