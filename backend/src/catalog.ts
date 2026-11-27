import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { Roles } from './auth';
import { Database } from './database';
import { areaQuery, dateFields, dateRange, dateSql, getPage, listQuery, normalizeSearch, OPTION_LIMIT, queryId, searchQuery, searchSql } from './listing';
import { code, deleteConfirmation, found, id, parse, text } from './validation';

const areaSchema = z.strictObject({ code: code(30), name: text(120) });
const warehouseSchema = z.strictObject({ area_id: id, name: text(120), kind: z.enum(['equipment', 'supplies']) });
const fixedSchema = z.strictObject({ code: code(60), name: text(160) });

@Controller()
export class CatalogController {
  constructor(private readonly db: Database) {}

  @Get('areas')
  areas(@Query() query: unknown) {
    const { page, pageSize, q, ...range } = parse(listQuery.extend(dateFields), query);
    return getPage(this.db, `SELECT id,code,name,created_at FROM areas WHERE ${searchSql(1,'code','name')}
      AND ${dateSql('created_at',2)}`, 'name,id', [normalizeSearch(q),...dateRange(range)], { page, pageSize });
  }

  @Get('areas/options')
  areaOptions(@Query('q') requested: unknown) {
    const q = parse(searchQuery, requested);
    return this.db.rows(`SELECT id,code || ' · ' || name AS label FROM areas
      WHERE ${searchSql(1,'code','name')} ORDER BY name,id LIMIT ${OPTION_LIMIT}`, [normalizeSearch(q)]);
  }

  @Post('areas')
  @Roles('admin')
  async createArea(@Body() body: unknown) {
    const { code, name } = parse(areaSchema, body);
    return (await this.db.rows('INSERT INTO areas(code, name) VALUES ($1,$2) RETURNING *', [code, name]))[0];
  }

  @Patch('areas/:id')
  @Roles('admin')
  async updateArea(@Param('id',ParseIntPipe) areaId: number, @Body() body: unknown) {
    const { code, name } = parse(areaSchema, body);
    const [area] = await this.db.rows('UPDATE areas SET code=$2,name=$3 WHERE id=$1 RETURNING *', [areaId,code,name]);
    return found(area,'El área');
  }

  @Delete('areas/:id')
  @Roles('admin')
  @HttpCode(204)
  async deleteArea(@Param('id',ParseIntPipe) areaId: number, @Body() body: unknown) {
    parse(deleteConfirmation,body);
    await this.db.transaction(async client => {
      const { rows: [area] } = await client.query<{ is_tic: boolean }>('SELECT is_tic FROM areas WHERE id=$1 FOR UPDATE',[areaId]);
      if (found(area,'El área').is_tic) throw new ConflictException('El área de TIC se usa para las cuentas de administración.');
      await client.query('DELETE FROM areas WHERE id=$1',[areaId]);
    });
  }

  @Get('warehouses')
  warehouses(@Query() query: unknown) {
    const { area, page, pageSize, q, ...range } = parse(areaQuery.extend(dateFields), query);
    return getPage(this.db, `SELECT w.id,w.area_id,w.name,w.kind,w.created_at,a.name AS area_name
      FROM warehouses w JOIN areas a ON a.id=w.area_id WHERE ($1::int IS NULL OR w.area_id=$1)
        AND ${searchSql(2,'w.name','a.name')} AND ${dateSql('w.created_at',3)}`,
      'a.name,w.name,w.id', [area ?? null,normalizeSearch(q),...dateRange(range)], { page, pageSize });
  }

  @Get('warehouses/options')
  warehouseOptions(@Query() query: unknown) {
    const { area, kind, q } = parse(z.strictObject({
      area: queryId, kind: z.enum(['equipment','supplies']), q: searchQuery,
    }), query);
    return this.db.rows(`SELECT w.id,w.name AS label,a.name AS description
      FROM warehouses w JOIN areas a ON a.id=w.area_id
      WHERE ($1::int IS NULL OR w.area_id=$1) AND w.kind=$2 AND ${searchSql(3,'w.name','a.name')}
      ORDER BY a.name,w.name,w.id LIMIT ${OPTION_LIMIT}`, [area ?? null,kind,normalizeSearch(q)]);
  }

  @Post('warehouses')
  @Roles('admin')
  async createWarehouse(@Body() body: unknown) {
    const { area_id, name, kind } = parse(warehouseSchema, body);
    return (await this.db.rows(`INSERT INTO warehouses(area_id, name, kind)
      VALUES ($1,$2,$3) RETURNING id, area_id, name, kind`, [area_id, name, kind]))[0];
  }

  @Patch('warehouses/:id')
  @Roles('admin')
  updateWarehouse(@Param('id',ParseIntPipe) warehouseId: number, @Body() body: unknown) {
    const { area_id, name, kind } = parse(warehouseSchema, body);
    return this.db.transaction(async client => {
      const { rows: [current] } = await client.query<{ area_id: number; kind: string }>(
        'SELECT area_id,kind FROM warehouses WHERE id=$1 FOR UPDATE', [warehouseId]);
      const warehouse = found(current,'La bodega');
      if (warehouse.area_id !== area_id || warehouse.kind !== kind) {
        const { rows: [links] } = await client.query<{ in_use: boolean }>(`SELECT
          EXISTS (SELECT 1 FROM assets WHERE warehouse_id=$1) OR
          EXISTS (SELECT 1 FROM stock WHERE warehouse_id=$1) AS in_use`, [warehouseId]);
        if (links.in_use) throw new ConflictException('Solo puedes renombrar una bodega que contiene equipos o existencias.');
      }
      const { rows: [updated] } = await client.query(
        'UPDATE warehouses SET area_id=$2,name=$3,kind=$4 WHERE id=$1 RETURNING *', [warehouseId,area_id,name,kind]);
      return updated;
    });
  }

  @Delete('warehouses/:id')
  @Roles('admin')
  @HttpCode(204)
  async deleteWarehouse(@Param('id',ParseIntPipe) warehouseId: number, @Body() body: unknown) {
    parse(deleteConfirmation,body);
    const [removed] = await this.db.rows('DELETE FROM warehouses WHERE id=$1 RETURNING id', [warehouseId]);
    found(removed,'La bodega');
  }

  @Get('fixed-assets')
  fixedAssets(@Query() query: unknown) {
    const { page, pageSize, q, ...range } = parse(listQuery.extend(dateFields), query);
    return getPage(this.db, `SELECT f.*,a.tag AS equipment_tag FROM fixed_assets f
      LEFT JOIN assets a ON a.fixed_asset_id=f.id WHERE ${searchSql(1,'f.code','f.name','a.tag')}
      AND ${dateSql('f.updated_at',2)}`, 'f.code,f.id', [normalizeSearch(q),...dateRange(range)], { page, pageSize });
  }

  @Get('fixed-assets/options')
  fixedOptions(@Query() query: unknown) {
    const { asset, q } = parse(z.strictObject({ asset: queryId, q: searchQuery }), query);
    return this.db.rows(`SELECT f.id,f.code || ' · ' || f.name AS label FROM fixed_assets f
      LEFT JOIN assets a ON a.fixed_asset_id=f.id
      WHERE (a.id IS NULL OR a.id=$1) AND ${searchSql(2,'f.code','f.name')}
      ORDER BY f.code,f.id LIMIT ${OPTION_LIMIT}`, [asset ?? null,normalizeSearch(q)]);
  }

  @Post('fixed-assets')
  @Roles('admin')
  async createFixed(@Body() body: unknown) {
    const { code, name } = parse(fixedSchema, body);
    return (await this.db.rows(`INSERT INTO fixed_assets(code, name, source)
      VALUES ($1,$2,'manual') RETURNING *`, [code, name]))[0];
  }

  @Post('fixed-assets/import')
  @Roles('admin')
  async importFixed(@Body() body: unknown) {
    const records = parse(z.strictObject({ records: z.array(fixedSchema).min(1).max(1000) }), body).records;
    const codes = new Set(records.map(record => record.code));
    if (codes.size !== records.length) throw new ConflictException('El archivo contiene códigos de Activos Fijos repetidos.');
    const [result] = await this.db.rows<{ imported: number }>(`WITH input AS (
        SELECT code, name FROM jsonb_to_recordset($1::jsonb) AS x(code text, name text)
      ), imported AS (
        INSERT INTO fixed_assets(code, name, source) SELECT code, name, 'csv' FROM input ORDER BY code
        ON CONFLICT (code) DO UPDATE SET name = excluded.name, source = 'csv', updated_at = now()
        RETURNING id
      ) SELECT count(*)::int AS imported FROM imported`, [JSON.stringify(records)]);
    if (!result) throw new BadRequestException('No se pudo importar el catálogo.');
    return result;
  }
}
