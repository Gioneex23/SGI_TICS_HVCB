import {
  BadRequestException, Body, ConflictException, Controller, Get, Param, ParseIntPipe, Patch, Post, Query,
} from '@nestjs/common';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { CurrentUser, Roles, User } from './auth';
import { Database } from './database';
import { areaQuery, getPage, normalizeSearch, OPTION_LIMIT, pageNumber, queryId, searchQuery, searchSql } from './listing';
import { code, date, found, id, localDate, parse, text } from './validation';

const assetSchema = z.strictObject({
  tag: code(50), name: text(140), category: text(80), serial: text(100).nullable(),
  area_id: id, warehouse_id: id.nullable(), fixed_asset_id: id.nullable(),
});
type AssetInput = z.infer<typeof assetSchema>;
type Asset = AssetInput & { id: number; status: 'available' | 'loaned' | 'maintenance' | 'retired' };

const loanSchema = z.strictObject({ asset_id: id, borrower: text(140), due_on: date, note: text(1000).nullable() });
const returnSchema = z.strictObject({ note: text(1000).nullable() });
const retireSchema = z.strictObject({ reason: text(1000) });

export async function lockAsset(client: PoolClient, assetId: number) {
  const { rows: [asset] } = await client.query<Asset>('SELECT * FROM assets WHERE id = $1 FOR UPDATE', [assetId]);
  return found(asset, 'El equipo');
}

export async function addAssetHistory(client: PoolClient, asset: Pick<Asset, 'id' | 'area_id'>,
  actorId: number, kind: string, detail: string) {
  await client.query(`INSERT INTO asset_history(asset_id, area_id, actor_id, kind, detail)
    VALUES ($1,$2,$3,$4,$5)`, [asset.id, asset.area_id, actorId, kind, detail]);
}

async function assetParams(client: PoolClient, asset: AssetInput) {
  if (asset.warehouse_id) {
    const { rows } = await client.query(`SELECT id FROM warehouses
      WHERE id=$1 AND area_id=$2 AND kind='equipment'`, [asset.warehouse_id, asset.area_id]);
    if (!rows.length) throw new BadRequestException('Selecciona una bodega de equipos del área indicada.');
  }
  return [asset.tag, asset.name, asset.category, asset.serial, asset.area_id, asset.warehouse_id, asset.fixed_asset_id];
}

const labels: Record<keyof AssetInput, string> = {
  tag: 'Código TIC', name: 'Equipo', category: 'Categoría', serial: 'Serie', area_id: 'Área (ID)',
  warehouse_id: 'Bodega (ID)', fixed_asset_id: 'Activo fijo (ID)',
};

@Controller('assets')
export class AssetsController {
  constructor(private readonly db: Database) {}

  @Get()
  list(@Query() query: unknown) {
    const { area, warehouse, stored, status, page, q } = parse(areaQuery.extend({
      warehouse: queryId, stored: z.literal('true').optional(),
      status: z.enum(['available','loaned','maintenance','retired']).optional(),
    }), query);
    return getPage(this.db, `SELECT a.id, a.tag, a.name, a.category, a.serial, a.status, a.area_id, a.warehouse_id,
      a.fixed_asset_id, a.created_at, d.name AS area_name, w.name AS warehouse_name, f.code AS fixed_code
      FROM assets a JOIN areas d ON d.id = a.area_id
      LEFT JOIN warehouses w ON w.id = a.warehouse_id LEFT JOIN fixed_assets f ON f.id = a.fixed_asset_id
      WHERE ($1::int IS NULL OR a.area_id=$1) AND ($2::int IS NULL OR a.warehouse_id=$2)
        AND (NOT $3::boolean OR a.warehouse_id IS NOT NULL) AND ($4::text IS NULL OR a.status=$4)
        AND ${searchSql(5,'a.tag','a.name','a.serial','a.category','f.code')}`,
      'a.created_at DESC,a.id DESC', [area ?? null,warehouse ?? null,!!stored,status ?? null,normalizeSearch(q)], page);
  }

  @Get('options')
  options(@Query() query: unknown) {
    const { area, purpose, q } = parse(z.strictObject({
      area: queryId, purpose: z.enum(['ticket','loan','cost']), q: searchQuery,
    }), query);
    return this.db.rows(`SELECT a.id, a.tag || ' · ' || a.name AS label, d.name AS description
      FROM assets a JOIN areas d ON d.id=a.area_id
      WHERE ($1::int IS NULL OR a.area_id=$1 OR ($2='cost' AND EXISTS (
        SELECT 1 FROM tickets t WHERE t.asset_id=a.id AND t.area_id=$1
      ))) AND ($2::text <> 'ticket' OR a.status <> 'retired')
        AND ($2 <> 'loan' OR a.status='available')
        AND ${searchSql(3,'a.tag','a.name','a.serial')}
      ORDER BY a.tag,a.id LIMIT ${OPTION_LIMIT}`, [area ?? null,purpose,normalizeSearch(q)]);
  }

  @Get(':id/history')
  async history(@Param('id', ParseIntPipe) assetId: number, @Query('page') requested: unknown) {
    const page = parse(pageNumber, requested);
    found((await this.db.rows('SELECT id FROM assets WHERE id=$1', [assetId]))[0], 'El equipo');
    return getPage(this.db, `SELECT h.id,h.kind,h.detail,h.created_at,u.name AS actor_name,a.name AS area_name
      FROM asset_history h JOIN users u ON u.id=h.actor_id JOIN areas a ON a.id=h.area_id
      WHERE h.asset_id=$1`, 'h.created_at DESC,h.id DESC', [assetId], page);
  }

  @Post()
  @Roles('admin', 'operator')
  create(@Body() body: unknown, @CurrentUser() user: User) {
    const input = parse(assetSchema, body);
    return this.db.transaction(async client => {
      const { rows: [asset] } = await client.query<Asset>(`INSERT INTO assets
        (tag,name,category,serial,area_id,warehouse_id,fixed_asset_id) VALUES ($1,$2,$3,$4,$5,$6,$7)
        RETURNING *`, await assetParams(client, input));
      await addAssetHistory(client, asset, user.id, 'registered', 'Equipo ingresado al inventario.');
      return asset;
    });
  }

  @Patch(':id')
  @Roles('admin', 'operator')
  update(@Param('id', ParseIntPipe) assetId: number, @Body() body: unknown, @CurrentUser() user: User) {
    const input = parse(assetSchema, body);
    return this.db.transaction(async client => {
      const previous = await lockAsset(client, assetId);
      if (previous.status !== 'available' &&
          (previous.area_id !== input.area_id || previous.warehouse_id !== input.warehouse_id)) {
        throw new ConflictException('El equipo debe estar disponible para cambiar de área o bodega.');
      }
      const changed = (Object.keys(labels) as (keyof AssetInput)[]).filter(key => input[key] !== previous[key]);
      if (!changed.length) return previous;
      const { rows: [asset] } = await client.query<Asset>(`UPDATE assets SET tag=$1,name=$2,category=$3,
        serial=$4,area_id=$5,warehouse_id=$6,fixed_asset_id=$7 WHERE id=$8 RETURNING *`,
        [...await assetParams(client, input), assetId]);
      const detail = changed.map(key => `${labels[key]}: ${previous[key] ?? 'sin asignar'} → ${input[key] ?? 'sin asignar'}`).join('\n');
      if (previous.area_id !== asset.area_id) await addAssetHistory(client, previous, user.id, 'transferred', detail);
      await addAssetHistory(client, asset, user.id, 'updated', detail);
      return asset;
    });
  }

  @Post(':id/retire')
  @Roles('admin')
  retire(@Param('id', ParseIntPipe) assetId: number, @Body() body: unknown, @CurrentUser() user: User) {
    const { reason } = parse(retireSchema, body);
    return this.db.transaction(async client => {
      const asset = await lockAsset(client, assetId);
      if (asset.status !== 'available') throw new ConflictException('Solo se puede dar de baja un equipo disponible.');
      await client.query("UPDATE assets SET status='retired' WHERE id=$1", [assetId]);
      await addAssetHistory(client, asset, user.id, 'retired', reason);
      return { id: assetId, status: 'retired' };
    });
  }
}

@Controller('loans')
export class LoansController {
  constructor(private readonly db: Database) {}

  @Get()
  list(@Query() query: unknown) {
    const { area, status, page, q } = parse(areaQuery.extend({
      status: z.enum(['active','overdue','returned_loan']).optional(),
    }), query);
    return getPage(this.db, `SELECT l.id,l.asset_id,l.area_id,l.borrower,l.note,l.due_on::text,l.checked_out_at,
      l.returned_at,l.return_note,a.tag AS asset_tag,a.name AS asset_name,d.name AS area_name
      FROM loans l JOIN assets a ON a.id=l.asset_id JOIN areas d ON d.id=l.area_id
      WHERE ($1::int IS NULL OR l.area_id=$1) AND ($2::text IS NULL OR $2=CASE
        WHEN l.returned_at IS NOT NULL THEN 'returned_loan' WHEN l.due_on<$3::date THEN 'overdue' ELSE 'active' END)
        AND ${searchSql(4,'l.borrower','a.name','a.tag')}`,
      'l.checked_out_at DESC,l.id DESC', [area ?? null,status ?? null,localDate(),normalizeSearch(q)], page);
  }

  @Post()
  @Roles('admin', 'operator')
  create(@Body() body: unknown, @CurrentUser() user: User) {
    const { asset_id, borrower, due_on, note } = parse(loanSchema, body);
    if (due_on < localDate()) throw new BadRequestException('Selecciona una fecha de devolución actual o futura.');
    return this.db.transaction(async client => {
      const asset = await lockAsset(client, asset_id);
      if (asset.status !== 'available') throw new ConflictException('El equipo no está disponible.');
      const { rows: [loan] } = await client.query(`INSERT INTO loans (asset_id,area_id,borrower,due_on,note)
        VALUES ($1,$2,$3,$4,$5) RETURNING id`, [asset.id, asset.area_id, borrower, due_on, note]);
      await client.query("UPDATE assets SET status='loaned' WHERE id=$1", [asset.id]);
      const detail = `Préstamo a ${borrower}. Fecha prevista de devolución: ${due_on}.`;
      await addAssetHistory(client, asset, user.id, 'loaned', detail);
      return loan;
    });
  }

  @Post(':id/return')
  @Roles('admin', 'operator')
  returnLoan(@Param('id', ParseIntPipe) loanId: number, @Body() body: unknown, @CurrentUser() user: User) {
    const { note } = parse(returnSchema, body);
    return this.db.transaction(async client => {
      const { rows: [loan] } = await client.query<{ asset_id: number; borrower: string }>(
        'SELECT asset_id,borrower FROM loans WHERE id=$1', [loanId]);
      found(loan, 'El préstamo');
      const asset = await lockAsset(client, loan.asset_id);
      const { rowCount } = await client.query(`UPDATE loans SET returned_at=now(),return_note=$2
        WHERE id=$1 AND returned_at IS NULL`, [loanId, note]);
      if (!rowCount || asset.status !== 'loaned') throw new ConflictException('Este préstamo no está activo.');
      await client.query("UPDATE assets SET status='available' WHERE id=$1", [asset.id]);
      await addAssetHistory(client, asset, user.id, 'returned', note ?? `Devolución registrada a nombre de ${loan.borrower}.`);
      return { id: loanId };
    });
  }
}
