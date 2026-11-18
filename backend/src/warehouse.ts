import { BadRequestException, Body, ConflictException, Controller, Get, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser, Roles, User } from './auth';
import { Database } from './database';
import { areaQuery, getPage, listQuery, normalizeSearch, OPTION_LIMIT, queryId, searchQuery, searchSql } from './listing';
import { code, id, parse, text } from './validation';

const supplySchema = z.strictObject({ sku: code(50), name: text(140), unit: text(30) });
const stockSchema = z.strictObject({ warehouse_id: id, supply_id: id, minimum: z.number().int().min(0).max(1000000) });
const movementSchema = z.strictObject({
  warehouse_id: id, supply_id: id, quantity: z.number().int().min(1).max(1000000),
  direction: z.enum(['in', 'out']), reason: text(1000),
});

@Controller()
export class WarehouseController {
  constructor(private readonly db: Database) {}

  @Get('supplies')
  supplies(@Query() query: unknown) {
    const { page, q } = parse(listQuery, query);
    return getPage(this.db, `SELECT id,sku,name,unit FROM supplies WHERE ${searchSql(1,'sku','name')}`,
      'name,id', [normalizeSearch(q)], page);
  }

  @Get('supplies/options')
  supplyOptions(@Query() query: unknown) {
    const { warehouse, stocked, q } = parse(z.strictObject({
      warehouse: queryId, stocked: z.literal('true').optional(), q: searchQuery,
    }), query);
    return this.db.rows(`SELECT p.id,p.sku || ' · ' || p.name AS label,p.unit,s.minimum,s.quantity
      FROM supplies p LEFT JOIN stock s ON s.supply_id=p.id AND s.warehouse_id=$1
      WHERE (NOT $2::boolean OR s.supply_id IS NOT NULL) AND ${searchSql(3,'p.name','p.sku')}
      ORDER BY p.name,p.id LIMIT ${OPTION_LIMIT}`, [warehouse ?? null,!!stocked,normalizeSearch(q)]);
  }

  @Post('supplies')
  @Roles('admin', 'operator')
  async createSupply(@Body() body: unknown) {
    const { sku, name, unit } = parse(supplySchema, body);
    return (await this.db.rows('INSERT INTO supplies(sku,name,unit) VALUES ($1,$2,$3) RETURNING *', [sku,name,unit]))[0];
  }

  @Get('stock')
  stock(@Query() query: unknown) {
    const { area, warehouse, page, q } = parse(areaQuery.extend({ warehouse: queryId }), query);
    return getPage(this.db, `SELECT s.warehouse_id,s.supply_id,s.quantity,s.minimum,p.sku,p.name,p.unit,
      w.name AS warehouse_name,a.id AS area_id,a.name AS area_name
      FROM stock s JOIN supplies p ON p.id=s.supply_id
      JOIN warehouses w ON w.id=s.warehouse_id JOIN areas a ON a.id=w.area_id
      WHERE ($1::int IS NULL OR w.area_id=$1) AND ($2::int IS NULL OR s.warehouse_id=$2)
        AND ${searchSql(3,'p.name','p.sku')}`, 'a.name,w.name,p.name,w.id,p.id',
      [area ?? null,warehouse ?? null,normalizeSearch(q)], page);
  }

  @Post('stock')
  @Roles('admin', 'operator')
  async configureStock(@Body() body: unknown) {
    const { warehouse_id, supply_id, minimum } = parse(stockSchema, body);
    const [stock] = await this.db.rows(`INSERT INTO stock(warehouse_id,supply_id,minimum)
      SELECT id,$2,$3 FROM warehouses WHERE id=$1 AND kind='supplies'
      ON CONFLICT (warehouse_id,supply_id) DO UPDATE SET minimum=excluded.minimum
      RETURNING warehouse_id,supply_id,quantity,minimum`, [warehouse_id,supply_id,minimum]);
    if (!stock) throw new BadRequestException('Selecciona una bodega de suministros.');
    return stock;
  }

  @Get('stock/movements')
  movements(@Query() query: unknown) {
    const { area, warehouse, page, q } = parse(areaQuery.extend({ warehouse: queryId }), query);
    return getPage(this.db, `SELECT m.id,m.warehouse_id,m.supply_id,m.delta,m.balance,m.reason,m.created_at,
      w.area_id,w.name AS warehouse_name,p.name AS supply_name,p.sku,u.name AS actor_name
      FROM stock_movements m JOIN warehouses w ON w.id=m.warehouse_id
      JOIN supplies p ON p.id=m.supply_id JOIN users u ON u.id=m.actor_id
      WHERE ($1::int IS NULL OR w.area_id=$1) AND ($2::int IS NULL OR m.warehouse_id=$2)
        AND ${searchSql(3,'p.name','p.sku','m.reason')}`, 'm.created_at DESC,m.id DESC',
      [area ?? null,warehouse ?? null,normalizeSearch(q)], page);
  }

  @Post('stock/movements')
  @Roles('admin', 'operator')
  moveStock(@Body() body: unknown, @CurrentUser() user: User) {
    const input = parse(movementSchema, body);
    const delta = input.direction === 'in' ? input.quantity : -input.quantity;
    return this.db.transaction(async client => {
      const { rows: [record] } = await client.query<{ quantity: number }>(`UPDATE stock
        SET quantity=quantity+$3 WHERE warehouse_id=$1 AND supply_id=$2 AND quantity+$3>=0
        RETURNING quantity`, [input.warehouse_id,input.supply_id,delta]);
      if (!record) throw new ConflictException('Configura el suministro en esa bodega o verifica que haya existencias suficientes.');
      const { rows: [movement] } = await client.query(`INSERT INTO stock_movements
        (warehouse_id,supply_id,actor_id,delta,balance,reason) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id,balance`,
        [input.warehouse_id,input.supply_id,user.id,delta,record.quantity,input.reason]);
      return movement;
    });
  }
}
