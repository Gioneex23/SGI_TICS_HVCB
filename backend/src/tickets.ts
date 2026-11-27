import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Injectable, Param, ParseIntPipe, Patch, Post, Query,
  Req, StreamableFile, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { CurrentUser, Roles, User } from './auth';
import { Database } from './database';
import { addAssetHistory, lockAsset } from './inventory';
import { areaQuery, dateFields, dateRange, dateSql, getPage, listQuery, normalizeSearch, OPTION_LIMIT, queryId, searchQuery, searchSql } from './listing';
import { readTicketImage, ticketBody, TicketImage, TicketImageUpload, UploadedTicketImage } from './ticket-image';
import { date, found, id, parse, text } from './validation';

const states = z.enum(['open','in_progress','waiting_user','waiting_external','resolved','closed']);
const categorySchema = z.enum(['general','equipment','network','software','access']);
const priority = z.enum(['low','normal','high','urgent']);
const impactLevel = z.enum(['low','medium','high']);
const ticketKind = z.enum(['support','repair','supply']);
const requestKind = z.enum(['support','supply']);
const core = { area_id: id, title: text(160), description: text(2000) };
const staffInput = z.strictObject({
  ...core, asset_id: id.nullable(), kind: ticketKind, priority, category: categorySchema.optional(),
});
const portalInput = z.strictObject({
  title: core.title, description: core.description, category: categorySchema.optional(), impact: impactLevel, kind: requestKind.default('support'),
});
const triageInput = z.strictObject({ category: categorySchema, priority, assigned_to: id.nullable(), estimated_resolution_on: date.nullish() });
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

const ticketColumns = `t.*,t.estimated_resolution_on::text AS estimated_resolution_on,
  d.name AS area_name,a.tag AS asset_tag,u.name AS creator_name,s.name AS assignee_name`;
const ticketFrom = `FROM tickets t JOIN areas d ON d.id=t.area_id JOIN users u ON u.id=t.created_by
  LEFT JOIN users s ON s.id=t.assigned_to LEFT JOIN assets a ON a.id=t.asset_id`;
const ticketAccess = `t.id=$1 AND ($2::int IS NULL OR (t.created_by=$2 AND t.area_id=$3))`;
const accessParams = (ticketId: number, actor: User) => [ticketId,actor.role === 'consultation' ? actor.id : null,actor.area_id];

@Injectable()
export class TicketService {
  constructor(private readonly db: Database) {}

  list(query: unknown, actor: User) {
    const { area, kind, status, category, queue, priority: selectedPriority, page, pageSize, q, ...range } = parse(areaQuery.extend({
      kind: ticketKind.optional(), status: states.optional(), category: categorySchema.optional(),
      queue: z.enum(['mine','unassigned']).optional(), priority: priority.optional(), ...dateFields,
    }), query);
    return getPage(this.db, `SELECT ${ticketColumns} ${ticketFrom}
      WHERE ($1::int IS NULL OR t.area_id=$1) AND ($2::text IS NULL OR t.kind=$2 OR ($2='support' AND t.kind='repair'))
        AND ($3::text IS NULL OR t.status=$3) AND ($4::text IS NULL OR t.category=$4)
        AND ($5::text IS NULL OR ($5='mine' AND t.assigned_to=$6::int)
          OR ($5='unassigned' AND t.assigned_to IS NULL AND t.status NOT IN ('resolved','closed')))
        AND ${searchSql(7,'t.title','a.tag','t.id','d.name')} AND ${dateSql('t.created_at',8)}
        AND ($10::text IS NULL OR t.priority=$10)`,
      status || selectedPriority ? 't.created_at ASC,t.id ASC' : `(t.status IN ('resolved','closed')),
        CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END,
        CASE WHEN t.first_response_at IS NULL THEN t.response_due_at ELSE t.resolution_due_at END,
        t.created_at DESC,t.id DESC`,
      [area ?? null,kind ?? null,status ?? null,category ?? null,queue ?? null,actor.id,normalizeSearch(q),
        ...dateRange(range),selectedPriority ?? null], { page, pageSize });
  }

  portalList(query: unknown, actor: User) {
    const { status, kind, page, pageSize, q, ...range } = parse(listQuery.extend({
      status: states.optional(), kind: requestKind.optional(), ...dateFields,
    }), query);
    const visibleTitle = 'CASE WHEN t.created_by=$1 THEN t.title END';
    return getPage(this.db, `SELECT t.id,${visibleTitle} AS title,t.kind,t.status,t.category,t.priority,t.created_at,
      CASE WHEN t.created_by=$1 THEN t.description END AS description,
      CASE WHEN t.created_by=$1 THEN u.name END AS assignee_name,
      t.estimated_resolution_on::text AS estimated_resolution_on,(t.created_by=$1) AS owned
      FROM tickets t LEFT JOIN users u ON u.id=t.assigned_to
      WHERE t.area_id=$2 AND t.status<>'closed' AND (t.status<>'resolved' OR t.created_by=$1)
        AND ($3::text IS NULL OR t.status=$3) AND ${searchSql(4,visibleTitle,'t.id')}
        AND ${dateSql('t.created_at',5)} AND ($7::text IS NULL OR t.kind=$7 OR ($7='support' AND t.kind='repair'))`,
      't.created_at DESC,t.id DESC',
      [actor.id,actor.area_id,status ?? null,normalizeSearch(q),...dateRange(range),kind ?? null], { page, pageSize });
  }

  async detail(ticketId: number, actor: User) {
    // The first history entry in the current state contains the transition reason.
    return found((await this.db.rows(`SELECT ${ticketColumns},
      EXISTS (SELECT 1 FROM ticket_images i WHERE i.ticket_id=t.id) AS has_image,
      CASE WHEN t.status IN ('waiting_user','waiting_external') THEN (
        SELECT h.detail FROM ticket_history h WHERE h.ticket_id=t.id AND h.status=t.status
          AND h.id > coalesce((SELECT max(earlier.id) FROM ticket_history earlier
            WHERE earlier.ticket_id=t.id AND earlier.status<>t.status),0)
        ORDER BY h.id LIMIT 1
      ) END AS wait_reason
      ${ticketFrom} WHERE ${ticketAccess}`, accessParams(ticketId,actor)))[0], 'El ticket');
  }

  async history(ticketId: number, actor: User) {
    const params = accessParams(ticketId,actor);
    found((await this.db.rows(`SELECT t.id FROM tickets t WHERE ${ticketAccess}`,params))[0], 'El ticket');
    const items = await this.db.rows(`SELECT h.id,h.status,h.detail,h.created_at,u.name AS actor_name
      FROM tickets t JOIN ticket_history h ON h.ticket_id=t.id JOIN users u ON u.id=h.actor_id
      WHERE ${ticketAccess} ORDER BY h.created_at DESC,h.id DESC`,params);
    return { items, total: items.length };
  }

  async image(ticketId: number, actor: User) {
    const [row] = await this.db.rows<TicketImage>(`SELECT i.mime_type,i.content
      FROM ticket_images i JOIN tickets t ON t.id=i.ticket_id WHERE ${ticketAccess}`,accessParams(ticketId,actor));
    const image = found(row,'La imagen');
    return new StreamableFile(image.content,{ type: image.mime_type, disposition: 'inline', length: image.content.length });
  }

  openPortal(body: unknown, user: User, image?: TicketImage) {
    const { impact, ...input } = parse(portalInput, body);
    if (user.area_id === null) throw new ConflictException('Pide a TIC que asigne un área a tu cuenta.');
    if (input.kind === 'support' && !input.category) throw new BadRequestException('Selecciona una categoría para el ticket de soporte.');
    return this.create({ ...input, area_id: user.area_id, asset_id: null, priority: 'normal' }, 'portal', user, image, impact);
  }

  openStaff(body: unknown, user: User, image?: TicketImage) {
    return this.create(parse(staffInput,body),'staff',user,image);
  }

  private create(input: z.infer<typeof staffInput>, source: 'staff' | 'portal', user: User,
    image?: TicketImage, reportedImpact: z.infer<typeof impactLevel> | null = null) {
    if (input.kind === 'repair' && !input.asset_id) throw new BadRequestException('Selecciona el equipo a reparar.');
    return this.db.transaction(async client => {
      const asset = input.asset_id ? await lockAsset(client, input.asset_id) : null;
      if (asset && (asset.area_id !== input.area_id || asset.status === 'retired')) {
        throw new BadRequestException('El equipo debe estar activo y pertenecer al área seleccionada.');
      }
      const { rows: [ticket] } = await client.query<Ticket>(`INSERT INTO tickets
        (area_id,asset_id,title,description,kind,priority,created_by,category,source,reported_impact)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
        [input.area_id,input.asset_id,input.title,input.description,input.kind,input.priority,user.id,
          input.category ?? (input.kind === 'repair' ? 'equipment' : 'general'),source,reportedImpact]);
      if (image) await client.query('INSERT INTO ticket_images(ticket_id,mime_type,content) VALUES ($1,$2,$3)',
        [ticket.id,image.mime_type,image.content]);
      await client.query(`INSERT INTO ticket_history(ticket_id,actor_id,status,detail)
        VALUES ($1,$2,'open','Ticket registrado.')`, [ticket.id,user.id]);
      await client.query('INSERT INTO ticket_notifications(ticket_id,actor_id) VALUES ($1,$2)', [ticket.id,user.id]);
      if (asset) await addAssetHistory(client, asset, user.id, 'ticket_created', `Ticket #${ticket.id}: ${ticket.title}`);
      return ticket;
    });
  }

  triage(ticketId: number, body: unknown, user: User) {
    const { category, priority, assigned_to, estimated_resolution_on } = parse(triageInput, body);
    return this.db.transaction(async client => {
      const { rows } = await client.query<Ticket & { estimated_resolution_on: string | null }>(
        'SELECT *,estimated_resolution_on::text AS estimated_resolution_on FROM tickets WHERE id=$1 FOR UPDATE', [ticketId]);
      const ticket = found(rows[0], 'El ticket');
      if (ticket.status === 'closed') throw new ConflictException('Reabre el ticket antes de reclasificarlo.');
      if (ticket.status !== 'open' && assigned_to === null) {
        throw new ConflictException('Un ticket revisado debe conservar un responsable.');
      }
      if (assigned_to !== null) {
        const { rowCount } = await client.query("SELECT id FROM users WHERE id=$1 AND role='admin' FOR SHARE", [assigned_to]);
        if (!rowCount) throw new BadRequestException('El responsable debe tener el perfil de Administración.');
      }
      const estimate = estimated_resolution_on === undefined ? ticket.estimated_resolution_on : estimated_resolution_on;
      const estimateChanged = estimate !== ticket.estimated_resolution_on;
      const classificationChanged = ticket.category !== category || ticket.priority !== priority || ticket.assigned_to !== assigned_to;
      if (!classificationChanged && !estimateChanged) return { id: ticketId };
      await client.query('UPDATE tickets SET category=$2,priority=$3,assigned_to=$4,estimated_resolution_on=$5 WHERE id=$1',
        [ticketId,category,priority,assigned_to,estimate]);
      const changes = [
        classificationChanged ? 'Se actualizó la clasificación o el responsable.' : '',
        estimateChanged ? (estimate ? 'Fecha tentativa de solución: ' + estimate + '.' : 'Se retiró la fecha tentativa de solución.') : '',
      ].filter(Boolean).join(' ');
      await client.query(`INSERT INTO ticket_history(ticket_id,actor_id,status,detail)
        VALUES ($1,$2,$3,$4)`, [ticketId,user.id,ticket.status,changes]);
      if (assigned_to !== null && classificationChanged) {
        await client.query(`INSERT INTO ticket_notifications(ticket_id,actor_id,assignee_id)
          SELECT $1,$2,$3 FROM users WHERE id=$4 AND role='consultation'`,
        [ticketId,user.id,assigned_to,ticket.created_by]);
      }
      return { id: ticketId };
    });
  }

  async updateStatus(ticketId: number, body: unknown, user: User) {
    const { status, detail } = parse(statusInput, body);
    const note = detail ?? comments[status];
    if (!note) throw new BadRequestException('Escribe el motivo del cambio o la solución aplicada.');
    return this.db.transaction(async client => {
      const { rows } = await client.query<Ticket>('SELECT * FROM tickets WHERE id=$1 FOR UPDATE', [ticketId]);
      const ticket = found(rows[0], 'El ticket');
      if (!transitions[ticket.status].includes(status)) throw new ConflictException('El cambio de estado no está permitido.');
      let assignee = ticket.assigned_to;
      if (status === 'open' || status === 'in_progress') {
        const { rows: admins } = await client.query<{ id: number }>(`SELECT id FROM users
          WHERE (id=$1 OR id=$2) AND role='admin' ORDER BY id FOR SHARE`, [assignee,user.id]);
        if (!admins.some(admin => admin.id === user.id)) throw new ForbiddenException('Solo Administración puede iniciar o reabrir la atención.');
        if (!admins.some(admin => admin.id === assignee)) assignee = status === 'in_progress' ? user.id : null;
      }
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
        assigned_to=$4,
        resolution=CASE WHEN $2='resolved' THEN $3::varchar WHEN $2='closed' THEN resolution END,
        resolved_at=CASE WHEN $2='resolved' THEN now() WHEN $2='closed' THEN resolved_at END,
        closed_at=CASE WHEN $2='closed' THEN now() END,
        first_response_at=CASE WHEN $2 IN ('resolved','waiting_user') THEN coalesce(first_response_at,now()) ELSE first_response_at END
        WHERE id=$1`, [ticketId,status,detail,assignee]);
      await client.query('INSERT INTO ticket_history(ticket_id,actor_id,status,detail) VALUES ($1,$2,$3,$4)',
        [ticketId,user.id,status,note]);
      if (['in_progress','resolved','closed'].includes(status)) {
        await client.query(`INSERT INTO ticket_notifications(ticket_id,actor_id,ticket_status)
          SELECT $1,$2,$3 FROM users WHERE id=$4 AND role='consultation'`, [ticketId,user.id,status,ticket.created_by]);
      }
      return { id: ticketId,status };
    });
  }
}

@Controller('tickets')
export class TicketsController {
  constructor(private readonly tickets: TicketService, private readonly db: Database) {}

  @Get()
  list(@Query() query: unknown, @CurrentUser() user: User) { return this.tickets.list(query,user); }

  @Get('options')
  options(@Query() query: unknown) {
    const { asset,q } = parse(z.strictObject({ asset: queryId,q: searchQuery }), query);
    return this.db.rows(`SELECT t.id,'#' || t.id || ' · ' || t.title AS label FROM tickets t
      WHERE ($1::int IS NULL OR t.asset_id=$1) AND ${searchSql(2,'t.id','t.title')}
      ORDER BY t.created_at DESC,t.id DESC LIMIT ${OPTION_LIMIT}`, [asset ?? null,normalizeSearch(q)]);
  }

  @Get('assignees')
  @Roles('admin')
  assignees(@Query('q') input: unknown) {
    const q = parse(searchQuery,input);
    return this.db.rows(`SELECT id,name AS label,email AS description FROM users
      WHERE role='admin' AND ${searchSql(1,'name','email')} ORDER BY name,id LIMIT ${OPTION_LIMIT}`,
      [normalizeSearch(q)]);
  }

  @Get(':id')
  detail(@Param('id',ParseIntPipe) id: number, @CurrentUser() user: User) { return this.tickets.detail(id,user); }

  @Get(':id/history')
  history(@Param('id',ParseIntPipe) id: number, @CurrentUser() user: User) {
    return this.tickets.history(id,user);
  }

  @Get(':id/image')
  image(@Param('id',ParseIntPipe) id: number, @CurrentUser() user: User) { return this.tickets.image(id,user); }

  @Post()
  @Roles('admin')
  @UseInterceptors(TicketImageUpload)
  create(@Body() body: unknown, @Req() req: Request, @CurrentUser() user: User, @UploadedFile() image?: UploadedTicketImage) {
    return this.tickets.openStaff(ticketBody(body,!!req.is('multipart/form-data')),user,readTicketImage(image));
  }

  @Patch(':id/triage')
  @Roles('admin')
  triage(@Param('id',ParseIntPipe) id: number, @Body() body: unknown, @CurrentUser() user: User) {
    return this.tickets.triage(id,body,user);
  }

  @Patch(':id/status')
  @Roles('admin')
  status(@Param('id',ParseIntPipe) id: number, @Body() body: unknown, @CurrentUser() user: User) {
    return this.tickets.updateStatus(id,body,user);
  }
}

@Controller('portal/tickets')
@Roles('consultation')
export class PortalTicketsController {
  constructor(private readonly tickets: TicketService) {}

  @Get()
  list(@Query() query: unknown, @CurrentUser() user: User) { return this.tickets.portalList(query,user); }

  @Get(':id')
  detail(@Param('id',ParseIntPipe) id: number, @CurrentUser() user: User) { return this.tickets.detail(id,user); }

  @Get(':id/history')
  history(@Param('id',ParseIntPipe) id: number, @CurrentUser() user: User) {
    return this.tickets.history(id,user);
  }

  @Get(':id/image')
  image(@Param('id',ParseIntPipe) id: number, @CurrentUser() user: User) { return this.tickets.image(id,user); }

  @Post()
  @UseInterceptors(TicketImageUpload)
  create(@Body() body: unknown, @Req() req: Request, @CurrentUser() user: User, @UploadedFile() image?: UploadedTicketImage) {
    return this.tickets.openPortal(ticketBody(body,!!req.is('multipart/form-data')),user,readTicketImage(image));
  }
}
