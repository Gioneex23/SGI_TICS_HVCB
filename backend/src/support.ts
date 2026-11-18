import { BadRequestException, Body, Controller, Get, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser, Roles, User } from './auth';
import { Database } from './database';
import { addAssetHistory, lockAsset } from './inventory';
import { areaQuery, getPage, normalizeSearch, searchSql } from './listing';
import { date, found, id, parse, text } from './validation';

const costSchema = z.strictObject({
  asset_id: id, ticket_id: id.nullable(), kind: z.enum(['repair','replacement','other']),
  amount: z.string().trim().regex(/^\d{1,10}(\.\d{1,2})?$/).refine(value => Number(value) > 0),
  description: text(1000), incurred_on: date,
});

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
