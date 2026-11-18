import {
  BadRequestException, Body, ConflictException, Controller, Get, Injectable, Param, ParseIntPipe, Patch, Post, Query,
} from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser, Roles, User } from './auth';
import { Database } from './database';
import { addAssetHistory, lockAsset } from './inventory';
import { areaQuery, getPage, normalizeSearch, OPTION_LIMIT, pageNumber, queryId, searchQuery, searchSql } from './listing';
import { found, id, parse, text } from './validation';

const states = z.enum(['open','in_progress','waiting_user','waiting_external','resolved','closed']);
const categorySchema = z.enum(['general','equipment','network','software','access']);
const priority = z.enum(['low','normal','high','urgent']);
const severity = z.enum(['low','medium','high']);
const core = { area_id: id, title: text(160), description: text(2000) };
const staffInput = z.strictObject({
  ...core, asset_id: id.nullable(), kind: z.enum(['support','repair']), priority, category: categorySchema.optional(),
});
const portalInput = z.strictObject({ ...core, category: categorySchema, impact: severity, urgency: severity });
const triageInput = z.strictObject({ category: categorySchema, priority, assigned_to: id.nullable() });
const statusInput = z.strictObject({ status: states, detail: text(2000).nullable() });

type State = z.infer<typeof states>;
type Ticket = z.infer<typeof staffInput> & { id: number; status: State; created_by: number; assigned_to: number | null };
const transitions: Record<State, State[]> = {
  open: ['in_progress'],
  in_progress: ['waiting_user','waiting_external','resolved'],
  waiting_user: ['in_progress','resolved'],
  waiting_external: ['in_progress','resolved'],
  resolved: ['closed','open'],
  closed: ['open'],
};
const comments: Partial<Record<State, string>> = {
  in_progress: 'Atención iniciada o reanudada.',
  closed: 'Solución confirmada.',
};

const ticketSelect = `SELECT t.*,d.name AS area_name,a.tag AS asset_tag,u.name AS creator_name,s.name AS assignee_name
  FROM tickets t JOIN areas d ON d.id=t.area_id JOIN users u ON u.id=t.created_by
  LEFT JOIN users s ON s.id=t.assigned_to LEFT JOIN assets a ON a.id=t.asset_id`;

@Injectable()
export class TicketService {
  constructor(private readonly db: Database) {}

  list(query: unknown, actor: User, portal: boolean) {
    const { area, kind, status, category, queue, page, q } = parse(areaQuery.extend({
      kind: z.enum(['support','repair']).optional(), status: states.optional(), category: categorySchema.optional(),
      queue: z.enum(['mine','unassigned']).optional(),
    }), query);
    return getPage(this.db, `${ticketSelect}
      WHERE ($1::int IS NULL OR t.area_id=$1) AND ($2::text IS NULL OR t.kind=$2)
        AND ($3::text IS NULL OR t.status=$3) AND ($4::text IS NULL OR t.category=$4)
        AND ($5::int IS NULL OR t.created_by=$5)
        AND ($6::text IS NULL OR ($6='mine' AND t.assigned_to=$7::int)
          OR ($6='unassigned' AND t.assigned_to IS NULL AND t.status NOT IN ('resolved','closed')))
        AND ${searchSql(8,'t.title','a.tag','t.id','d.name')}`,
      portal ? 't.created_at DESC,t.id DESC' : `(t.status IN ('resolved','closed')),
        CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END,
        CASE WHEN t.first_response_at IS NULL THEN t.response_due_at ELSE t.resolution_due_at END,
        t.created_at DESC,t.id DESC`,
      [area ?? null,kind ?? null,status ?? null,category ?? null,portal ? actor.id : null,
        queue ?? null,actor.id,normalizeSearch(q)], page);
  }

  async detail(ticketId: number, actor: User) {
    return found((await this.db.rows(`${ticketSelect} WHERE t.id=$1 AND ($2::int IS NULL OR t.created_by=$2)`,
      [ticketId,actor.role === 'requester' ? actor.id : null]))[0], 'El ticket');
  }

  async history(ticketId: number, requested: unknown, actor: User) {
    const page = parse(pageNumber, requested);
    await this.detail(ticketId, actor);
    return getPage(this.db, `SELECT h.id,h.status,h.detail,h.created_at,u.name AS actor_name
      FROM ticket_history h JOIN users u ON u.id=h.actor_id WHERE h.ticket_id=$1`,
      'h.created_at DESC,h.id DESC', [ticketId], page);
  }

  openPortal(body: unknown, user: User) {
    const { impact, urgency, ...input } = parse(portalInput, body);
    const scale = { low: 0, medium: 1, high: 2 };
    const rank = scale[impact] + scale[urgency];
    const priority = (['low','normal','normal','high','urgent'] as const)[rank];
    return this.create({ ...input, kind: 'support', asset_id: null, priority }, 'portal', user);
  }

  create(input: z.infer<typeof staffInput>, source: 'staff' | 'portal', user: User) {
    if (input.kind === 'repair' && !input.asset_id) throw new BadRequestException('Selecciona el equipo a reparar.');
    return this.db.transaction(async client => {
      const asset = input.asset_id ? await lockAsset(client, input.asset_id) : null;
      if (asset && (asset.area_id !== input.area_id || asset.status === 'retired')) {
        throw new BadRequestException('El equipo debe estar activo y pertenecer al área seleccionada.');
      }
      const { rows: [ticket] } = await client.query<Ticket>(`INSERT INTO tickets
        (area_id,asset_id,title,description,kind,priority,created_by,category,source)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
        [input.area_id,input.asset_id,input.title,input.description,input.kind,input.priority,user.id,
          input.category ?? (input.kind === 'repair' ? 'equipment' : 'general'),source]);
      await client.query(`INSERT INTO ticket_history(ticket_id,actor_id,status,detail)
        VALUES ($1,$2,'open','Ticket registrado.')`, [ticket.id,user.id]);
      if (asset) await addAssetHistory(client, asset, user.id, 'ticket_created', `Ticket #${ticket.id}: ${ticket.title}`);
      return ticket;
    });
  }

  triage(ticketId: number, body: unknown, user: User) {
    const { category, priority, assigned_to } = parse(triageInput, body);
    return this.db.transaction(async client => {
      const { rows } = await client.query<Ticket>('SELECT * FROM tickets WHERE id=$1 FOR UPDATE', [ticketId]);
      const ticket = found(rows[0], 'El ticket');
      if (ticket.status === 'closed') throw new ConflictException('Reabre el ticket antes de reclasificarlo.');
      if (ticket.status !== 'open' && assigned_to === null) {
        throw new ConflictException('Un ticket revisado debe conservar un responsable.');
      }
      if (assigned_to !== null) {
        const { rowCount } = await client.query("SELECT id FROM users WHERE id=$1 AND role IN ('admin','operator')", [assigned_to]);
        if (!rowCount) throw new BadRequestException('El responsable debe pertenecer al equipo de soporte.');
      }
      if (ticket.category === category && ticket.priority === priority && ticket.assigned_to === assigned_to) return { id: ticketId };
      await client.query('UPDATE tickets SET category=$2,priority=$3,assigned_to=$4 WHERE id=$1',
        [ticketId,category,priority,assigned_to]);
      await client.query(`INSERT INTO ticket_history(ticket_id,actor_id,status,detail)
        VALUES ($1,$2,$3,'Se actualizó la clasificación o el responsable.')`, [ticketId,user.id,ticket.status]);
      return { id: ticketId };
    });
  }

  async updateStatus(ticketId: number, body: unknown, user: User) {
    const { status, detail } = parse(statusInput, body);
    if (user.role === 'requester' && !['open','closed'].includes(status)) {
      throw new BadRequestException('Solo puedes confirmar la solución o solicitar una reapertura.');
    }
    const note = detail ?? comments[status];
    if (!note) throw new BadRequestException('Escribe el motivo del cambio o la solución aplicada.');
    return this.db.transaction(async client => {
      const { rows } = await client.query<Ticket>(`SELECT * FROM tickets WHERE id=$1
        AND ($2::int IS NULL OR created_by=$2) FOR UPDATE`, [ticketId,user.role === 'requester' ? user.id : null]);
      const ticket = found(rows[0], 'El ticket');
      if (!transitions[ticket.status].includes(status)) throw new ConflictException('El cambio de estado no está permitido.');
      const starts = ticket.status === 'open' && status === 'in_progress';
      if (ticket.kind === 'repair' && ticket.asset_id && (starts || status === 'resolved')) {
        const asset = await lockAsset(client, ticket.asset_id);
        if (starts && (asset.status !== 'available' || asset.area_id !== ticket.area_id)) {
          throw new ConflictException('Para iniciar la reparación el equipo debe estar disponible en el área del ticket.');
        }
        if (status === 'resolved' && asset.status !== 'maintenance') throw new ConflictException('El equipo no figura en reparación.');
        await client.query('UPDATE assets SET status=$2 WHERE id=$1', [asset.id,starts ? 'maintenance' : 'available']);
        await addAssetHistory(client, asset, user.id, starts ? 'repair_started' : 'repair_completed', `Ticket #${ticketId}: ${note}`);
      }
      await client.query(`UPDATE tickets SET status=$2::text,
        assigned_to=CASE WHEN $2='in_progress' THEN coalesce(assigned_to,$4) ELSE assigned_to END,
        resolution=CASE WHEN $2='resolved' THEN $3::varchar WHEN $2='closed' THEN resolution END,
        resolved_at=CASE WHEN $2='resolved' THEN now() WHEN $2='closed' THEN resolved_at END,
        closed_at=CASE WHEN $2='closed' THEN now() END,
        first_response_at=CASE WHEN $2 IN ('resolved','waiting_user') THEN coalesce(first_response_at,now()) ELSE first_response_at END
        WHERE id=$1`, [ticketId,status,detail,user.id]);
      await client.query('INSERT INTO ticket_history(ticket_id,actor_id,status,detail) VALUES ($1,$2,$3,$4)',
        [ticketId,user.id,status,note]);
      return { id: ticketId,status };
    });
  }
}

@Controller('tickets')
export class TicketsController {
  constructor(private readonly tickets: TicketService, private readonly db: Database) {}

  @Get()
  list(@Query() query: unknown, @CurrentUser() user: User) { return this.tickets.list(query,user,false); }

  @Get('options')
  options(@Query() query: unknown) {
    const { asset,q } = parse(z.strictObject({ asset: queryId,q: searchQuery }), query);
    return this.db.rows(`SELECT t.id,'#' || t.id || ' · ' || t.title AS label FROM tickets t
      WHERE t.asset_id=$1 AND ${searchSql(2,'t.id','t.title')}
      ORDER BY t.created_at DESC,t.id DESC LIMIT ${OPTION_LIMIT}`, [asset ?? null,normalizeSearch(q)]);
  }

  @Get('assignees')
  @Roles('admin','operator')
  assignees(@Query('q') input: unknown) {
    const q = parse(searchQuery,input);
    return this.db.rows(`SELECT id,name AS label,email AS description FROM users
      WHERE role IN ('admin','operator') AND ${searchSql(1,'name','email')} ORDER BY name,id LIMIT ${OPTION_LIMIT}`,
      [normalizeSearch(q)]);
  }

  @Get(':id')
  detail(@Param('id',ParseIntPipe) id: number, @CurrentUser() user: User) { return this.tickets.detail(id,user); }

  @Get(':id/history')
  history(@Param('id',ParseIntPipe) id: number, @Query('page') page: unknown, @CurrentUser() user: User) {
    return this.tickets.history(id,page,user);
  }

  @Post()
  @Roles('admin','operator')
  create(@Body() body: unknown, @CurrentUser() user: User) {
    return this.tickets.create(parse(staffInput,body),'staff',user);
  }

  @Patch(':id/triage')
  @Roles('admin','operator')
  triage(@Param('id',ParseIntPipe) id: number, @Body() body: unknown, @CurrentUser() user: User) {
    return this.tickets.triage(id,body,user);
  }

  @Patch(':id/status')
  @Roles('admin','operator')
  status(@Param('id',ParseIntPipe) id: number, @Body() body: unknown, @CurrentUser() user: User) {
    return this.tickets.updateStatus(id,body,user);
  }
}

@Controller('portal/tickets')
@Roles('requester')
export class PortalTicketsController {
  constructor(private readonly tickets: TicketService) {}

  @Get()
  list(@Query() query: unknown, @CurrentUser() user: User) { return this.tickets.list(query,user,true); }

  @Get(':id')
  detail(@Param('id',ParseIntPipe) id: number, @CurrentUser() user: User) { return this.tickets.detail(id,user); }

  @Get(':id/history')
  history(@Param('id',ParseIntPipe) id: number, @Query('page') page: unknown, @CurrentUser() user: User) {
    return this.tickets.history(id,page,user);
  }

  @Post()
  create(@Body() body: unknown, @CurrentUser() user: User) { return this.tickets.openPortal(body,user); }

  @Patch(':id/status')
  status(@Param('id',ParseIntPipe) id: number, @Body() body: unknown, @CurrentUser() user: User) {
    return this.tickets.updateStatus(id,body,user);
  }
}
