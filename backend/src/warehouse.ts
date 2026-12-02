import { BadRequestException, Body, ConflictException, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { CurrentUser, Roles, User } from './auth';
import { Database } from './database';
import { areaQuery, dateFields, dateRange, dateSql, getPage, listQuery, normalizeSearch, OPTION_LIMIT, queryId, searchQuery, searchSql } from './listing';
import { code, found, id, parse, text } from './validation';

const supplyFields = { name: text(140), unit: text(30) };
const stockQuantity = z.number().int().min(0).max(1000000);
const catalogSupplySchema = z.strictObject({ sku: code(50), ...supplyFields });
const newSupplySchema = z.strictObject({
  ...supplyFields, area_id: id, warehouse_id: id.optional(), minimum: stockQuantity, quantity: stockQuantity,
});
const supplySchema = z.union([catalogSupplySchema,newSupplySchema]);
const stockSchema = z.strictObject({ warehouse_id: id, supply_id: id, minimum: stockQuantity });
const movementSchema = z.strictObject({
  warehouse_id: id, supply_id: id, quantity: z.number().int().min(1).max(1000000),
  direction: z.enum(['in', 'out']), reason: text(1000),
});
const movementId = z.string().regex(/^[1-9][0-9]{0,18}$/).pipe(
  z.string().refine(value => BigInt(value) <= 9223372036854775807n),
);
const movementSelect = `SELECT m.id,m.warehouse_id,m.supply_id,m.delta,m.balance,m.reason,m.created_at,
    w.area_id,a.name AS area_name,w.name AS warehouse_name,p.name AS supply_name,p.sku,p.unit,
    coalesce(u.name,'Usuario eliminado') AS actor_name
  FROM stock_movements m JOIN warehouses w ON w.id=m.warehouse_id
  JOIN areas a ON a.id=w.area_id JOIN supplies p ON p.id=m.supply_id LEFT JOIN users u ON u.id=m.actor_id`;

@Controller()
export class WarehouseController {
  constructor(private readonly db: Database) {}

  @Get('supplies')
  supplies(@Query() query: unknown) {
    const { page, pageSize, q } = parse(listQuery, query);
    return getPage(this.db, `SELECT id,sku,name,unit FROM supplies WHERE ${searchSql(1,'sku','name')}`,
      'name,id', [normalizeSearch(q)], { page, pageSize });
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
  @Roles('admin')
  async createSupply(@Body() body: unknown, @CurrentUser() user: User) {
    const input = parse(supplySchema, body);
    if ('sku' in input) {
      return (await this.db.rows('INSERT INTO supplies(sku,name,unit) VALUES ($1,$2,$3) RETURNING *',
        [input.sku,input.name,input.unit]))[0];
    }
    return this.db.transaction(async client => {
      const { rows: warehouses } = await client.query<{ id: number }>(`SELECT id FROM warehouses
        WHERE area_id=$1 AND kind='supplies' AND ($2::int IS NULL OR id=$2) ORDER BY id LIMIT 2 FOR SHARE`,
        [input.area_id,input.warehouse_id ?? null]);
      if (!warehouses.length) throw new BadRequestException('Selecciona una bodega de suministros del área.');
      if (warehouses.length > 1) throw new BadRequestException('El área tiene varias bodegas. Selecciona una.');
      const warehouseId = warehouses[0].id;
      const sku = 'SUM-' + randomUUID().toUpperCase();
      const { rows: [supply] } = await client.query<{ id: number; sku: string; name: string; unit: string }>(
        'INSERT INTO supplies(sku,name,unit) VALUES ($1,$2,$3) RETURNING id,sku,name,unit', [sku,input.name,input.unit]);
      await client.query('INSERT INTO stock(warehouse_id,supply_id,minimum,quantity) VALUES ($1,$2,$3,$4)',
        [warehouseId,supply.id,input.minimum,input.quantity]);
      let movement_id: string | null = null;
      if (input.quantity > 0) {
        const { rows: [movement] } = await client.query<{ id: string }>(`INSERT INTO stock_movements
          (warehouse_id,supply_id,actor_id,delta,balance,reason)
          VALUES ($1,$2,$3,$4,$4,'Existencia inicial') RETURNING id`, [warehouseId,supply.id,user.id,input.quantity]);
        movement_id = movement.id;
      }
      return { ...supply, area_id: input.area_id, warehouse_id: warehouseId, minimum: input.minimum, quantity: input.quantity, movement_id };
    });
  }

  @Get('stock')
  stock(@Query() query: unknown) {
    const { area, warehouse, page, pageSize, q, ...range } = parse(areaQuery.extend({ warehouse: queryId, ...dateFields }), query);
    return getPage(this.db, `SELECT s.warehouse_id,s.supply_id,s.quantity,s.minimum,p.sku,p.name,p.unit,
      w.name AS warehouse_name,a.id AS area_id,a.name AS area_name,last.created_at AS last_movement_at
      FROM stock s JOIN supplies p ON p.id=s.supply_id
      JOIN warehouses w ON w.id=s.warehouse_id JOIN areas a ON a.id=w.area_id
      LEFT JOIN LATERAL (SELECT created_at FROM stock_movements
        WHERE warehouse_id=s.warehouse_id AND supply_id=s.supply_id ORDER BY created_at DESC,id DESC LIMIT 1) last ON true
      WHERE ($1::int IS NULL OR w.area_id=$1) AND ($2::int IS NULL OR s.warehouse_id=$2)
        AND ${searchSql(3,'p.name','p.sku')} AND ${dateSql('last.created_at',4)}`, 'a.name,w.name,p.name,w.id,p.id',
      [area ?? null,warehouse ?? null,normalizeSearch(q),...dateRange(range)], { page, pageSize });
  }

  @Post('stock')
  @Roles('admin')
  async configureStock(@Body() body: unknown) {
    const { warehouse_id, supply_id, minimum } = parse(stockSchema, body);
    const [stock] = await this.db.rows(`WITH selected_warehouse AS (
      SELECT id FROM warehouses WHERE id=$1 AND kind='supplies' FOR SHARE
    ) INSERT INTO stock(warehouse_id,supply_id,minimum)
      SELECT id,$2,$3 FROM selected_warehouse
      ON CONFLICT (warehouse_id,supply_id) DO UPDATE SET minimum=excluded.minimum
      RETURNING warehouse_id,supply_id,quantity,minimum`, [warehouse_id,supply_id,minimum]);
    if (!stock) throw new BadRequestException('Selecciona una bodega de suministros.');
    return stock;
  }

  @Get('stock/movements')
  movements(@Query() query: unknown) {
    const { area, warehouse, page, pageSize, q, ...range } = parse(areaQuery.extend({ warehouse: queryId, ...dateFields }), query);
    return getPage(this.db, `${movementSelect}
      WHERE ($1::int IS NULL OR w.area_id=$1) AND ($2::int IS NULL OR m.warehouse_id=$2)
        AND ${searchSql(3,'p.name','p.sku','m.reason')} AND ${dateSql('m.created_at',4)}`, 'm.created_at DESC,m.id DESC',
      [area ?? null,warehouse ?? null,normalizeSearch(q),...dateRange(range)], { page, pageSize });
  }

  @Get('stock/movements/:id')
  @Roles('admin')
  async movement(@Param('id') value: string) {
    const [movement] = await this.db.rows(`${movementSelect} WHERE m.id=$1`, [parse(movementId, value)]);
    return found(movement,'El movimiento');
  }

  @Post('stock/movements')
  @Roles('admin')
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
