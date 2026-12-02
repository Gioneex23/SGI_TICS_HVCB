import {
  BadRequestException, Body, ConflictException, Controller, Get, Param, ParseIntPipe, Patch, Post, Query,
} from '@nestjs/common';
import type { PoolClient } from 'pg';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { CurrentUser, Roles, User } from './auth';
import { computerProfile, networkProfile, printerProfile, surveillanceProfile } from './equipment-profiles';
import { Database } from './database';
import { areaQuery, dateFields, dateRange, dateSql, getPage, normalizedColumn, normalizeSearch, OPTION_LIMIT, pageFields, queryId, searchQuery, searchSql } from './listing';
import { code, date, found, id, localDate, parse, text } from './validation';

const assetSchema = z.strictObject({
  tag: code(50), name: text(140), category: text(80), serial: text(100).nullable(),
  area_id: id, warehouse_id: id.nullable(), fixed_asset_id: id.nullable(),
});
type AssetInput = z.infer<typeof assetSchema>;
type Asset = AssetInput & { id: number; status: 'available' | 'loaned' | 'maintenance' | 'retired' };

const loanSchema = z.strictObject({
  asset_id: id, area_id: id, borrower_id: id, issued_by_id: id, due_on: date, note: text(1000).nullable(),
});
const returnSchema = z.strictObject({ note: text(1000).nullable() });
const retireSchema = z.strictObject({ reason: text(1000) });
const loanSelect = `SELECT l.id,l.asset_id,l.area_id,l.borrower,l.issued_by_name,l.note,l.due_on::text,l.checked_out_at,
    l.returned_at,l.return_note,a.tag AS asset_tag,a.name AS asset_name,d.name AS area_name
  FROM loans l JOIN assets a ON a.id=l.asset_id JOIN areas d ON d.id=l.area_id`;
const equipmentGroup = z.enum(['computers', 'network', 'surveillance', 'printers']);
type EquipmentGroup = z.infer<typeof equipmentGroup>;
const warehouseCategories: Record<EquipmentGroup, string> = {
  computers: 'Computadora', network: 'Red', surveillance: 'Videovigilancia', printers: 'Impresora',
};
const warehouseRegistration = z.discriminatedUnion('group', [
  z.strictObject({ group: z.literal('computers'), area_id: id.optional(), profile: computerProfile }),
  z.strictObject({ group: z.literal('printers'), area_id: id.optional(), profile: printerProfile }),
  z.strictObject({ group: z.literal('network'), area_id: id.optional(), profile: networkProfile }),
  z.strictObject({ group: z.literal('surveillance'), area_id: id.optional(), profile: surveillanceProfile }),
]);
const equipmentCategory = normalizedColumn('a.category');
const equipmentGroupSql = String.raw`CASE
  WHEN ${equipmentCategory} ~ '\m(video[ -]?vigilancia|cctv|camaras?|dvr|nvr)\M' THEN 'surveillance'
  WHEN ${equipmentCategory} ~ '\m(impresoras?|impresion|multifuncion|plotters?)\M' THEN 'printers'
  WHEN ${equipmentCategory} ~ '\m(computador(es|as?)?|computacion|ordenador(es)?|pcs?|portatil(es)?|laptops?|desktops?|notebooks?)\M' THEN 'computers'
  WHEN ${equipmentCategory} ~ '\m(red(es)?|routers?|enrutador(es)?|switch(es)?|puntos? de acceso|access points?)\M' THEN 'network'
END`;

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

async function registerAsset(client: PoolClient, input: AssetInput, userId: number,
  profiles?: Partial<Record<EquipmentGroup, object>>) {
  const { rows: [asset] } = await client.query<Asset>(`INSERT INTO assets
    (tag,name,category,serial,area_id,warehouse_id,fixed_asset_id,computer_profile,printer_profile,
      network_profile,surveillance_profile)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
    [...await assetParams(client, input), profiles?.computers ?? null, profiles?.printers ?? null,
      profiles?.network ?? null, profiles?.surveillance ?? null]);
  await addAssetHistory(client, asset, userId, 'registered', 'Equipo ingresado al inventario.');
  return asset;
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
    const { area, warehouse, stored, status, equipment_group: group, page, pageSize, q, ...range } = parse(areaQuery.extend({
      warehouse: queryId, stored: z.literal('true').optional(), equipment_group: equipmentGroup.optional(),
      status: z.enum(['available','loaned','maintenance','retired']).optional(), ...dateFields,
    }), query);
    return getPage(this.db, `SELECT a.id, a.tag, a.name, a.category, a.serial, a.status, a.area_id, a.warehouse_id,
      a.fixed_asset_id, a.created_at, d.name AS area_name, w.name AS warehouse_name, f.code AS fixed_code,
      (a.computer_profile IS NOT NULL) AS has_computer_profile,
      (a.printer_profile IS NOT NULL) AS has_printer_profile,
      (a.network_profile IS NOT NULL) AS has_network_profile,
      (a.surveillance_profile IS NOT NULL) AS has_surveillance_profile
      FROM assets a JOIN areas d ON d.id = a.area_id
      LEFT JOIN warehouses w ON w.id = a.warehouse_id LEFT JOIN fixed_assets f ON f.id = a.fixed_asset_id
      WHERE ($1::int IS NULL OR a.area_id=$1) AND ($2::int IS NULL OR a.warehouse_id=$2)
        AND (NOT $3::boolean OR a.warehouse_id IS NOT NULL) AND ($4::text IS NULL OR a.status=$4)
        AND ${searchSql(5,'a.tag','a.name','a.serial','a.category','f.code')} AND ${dateSql('a.created_at',6)}
        AND ($8::text IS NULL OR $8=${equipmentGroupSql})`,
      'a.created_at DESC,a.id DESC', [area ?? null,warehouse ?? null,!!stored,status ?? null,normalizeSearch(q),...dateRange(range),group ?? null], { page, pageSize });
  }

  @Get('options')
  options(@Query() query: unknown) {
    const { area, purpose, q } = parse(z.strictObject({
      area: queryId, purpose: z.enum(['ticket','loan','cost']), q: searchQuery,
    }), query);
    return this.db.rows(`SELECT a.id, a.tag || ' · ' || a.name AS label, d.name AS description
      FROM assets a JOIN areas d ON d.id=a.area_id
      WHERE ($1::int IS NULL OR a.area_id=$1) AND ($2::text <> 'ticket' OR a.status <> 'retired')
        AND ($2 <> 'loan' OR a.status='available')
        AND ${searchSql(3,'a.tag','a.name','a.serial')}
      ORDER BY a.tag,a.id LIMIT ${OPTION_LIMIT}`, [area ?? null,purpose,normalizeSearch(q)]);
  }

  @Get(':id/history')
  async history(@Param('id', ParseIntPipe) assetId: number, @Query() requested: unknown) {
    const { page, pageSize, ...range } = parse(z.strictObject({ ...pageFields, ...dateFields }), requested);
    found((await this.db.rows('SELECT id FROM assets WHERE id=$1', [assetId]))[0], 'El equipo');
    return getPage(this.db, `SELECT h.id,h.kind,h.detail,h.created_at,coalesce(u.name,'Usuario eliminado') AS actor_name,a.name AS area_name
      FROM asset_history h LEFT JOIN users u ON u.id=h.actor_id JOIN areas a ON a.id=h.area_id
      WHERE h.asset_id=$1 AND ${dateSql('h.created_at',2)}`, 'h.created_at DESC,h.id DESC', [assetId,...dateRange(range)], { page, pageSize });
  }

  @Get(':id/computer-profile')
  async readComputerProfile(@Param('id', ParseIntPipe) assetId: number) {
    const [row] = await this.db.rows(`SELECT computer_profile || jsonb_build_object('serial',serial) AS profile
      FROM assets WHERE id=$1 AND computer_profile IS NOT NULL`, [assetId]);
    return found(row, 'La ficha de computadora').profile;
  }

  @Get(':id/printer-profile')
  async readPrinterProfile(@Param('id', ParseIntPipe) assetId: number) {
    const [row] = await this.db.rows(`SELECT printer_profile || jsonb_build_object('serial',serial) AS profile
      FROM assets WHERE id=$1 AND printer_profile IS NOT NULL`, [assetId]);
    return found(row, 'La ficha de impresora').profile;
  }

  @Get(':id/network-profile')
  async readNetworkProfile(@Param('id', ParseIntPipe) assetId: number) {
    const [row] = await this.db.rows(`SELECT network_profile || jsonb_build_object('serial',serial) AS profile
      FROM assets WHERE id=$1 AND network_profile IS NOT NULL`, [assetId]);
    return found(row, 'La ficha del equipo de red').profile;
  }

  @Get(':id/surveillance-profile')
  async readSurveillanceProfile(@Param('id', ParseIntPipe) assetId: number) {
    const [row] = await this.db.rows(`SELECT surveillance_profile AS profile
      FROM assets WHERE id=$1 AND surveillance_profile IS NOT NULL`, [assetId]);
    return found(row, 'La ficha del sistema de videovigilancia').profile;
  }

  @Post()
  @Roles('admin')
  create(@Body() body: unknown, @CurrentUser() user: User) {
    const input = parse(assetSchema, body);
    return this.db.transaction(client => registerAsset(client, input, user.id));
  }

  @Post('warehouse')
  @Roles('admin')
  createInWarehouse(@Body() body: unknown, @CurrentUser() user: User) {
    const input = parse(warehouseRegistration, body);
    return this.db.transaction(async client => {
      const { rows: locations } = await client.query<{ id: number; area_id: number; preferred: boolean }>(`
        SELECT w.id,w.area_id,(w.name='Bodega de equipos TIC' AND a.is_tic) AS preferred
        FROM warehouses w JOIN areas a ON a.id=w.area_id
        WHERE w.kind='equipment' AND (CASE WHEN $1::int IS NULL THEN a.is_tic ELSE a.id=$1 END)
        ORDER BY preferred DESC,w.id LIMIT 2 FOR SHARE OF w`, [input.area_id ?? null]);
      const [location] = locations;
      if (!location) throw new BadRequestException('El área de registro no tiene una ubicación de equipos configurada.');
      if (locations.length > 1 && !location.preferred) {
        throw new BadRequestException('El área de registro tiene varias ubicaciones de equipos. Revisa la configuración de Bodega.');
      }
      const { serial, ...profile } = {
        ...input.profile, serial: 'serial' in input.profile ? input.profile.serial : null,
      };
      const description = 'brand' in input.profile ? `${input.profile.brand} ${input.profile.model}`
        : `Sistema de videovigilancia · ${input.profile.camera_brands} ${input.profile.camera_models}`;
      const name = Array.from(description).slice(0, 140).join('');
      return registerAsset(client, {
        area_id: location.area_id, warehouse_id: location.id, tag: 'TIC-' + randomUUID().toUpperCase(),
        name, serial, category: warehouseCategories[input.group], fixed_asset_id: null,
      }, user.id, { [input.group]: profile });
    });
  }

  @Patch(':id')
  @Roles('admin')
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

  @Get('people')
  people(@Query() query: unknown) {
    const { area, q } = parse(z.strictObject({ area: queryId, q: searchQuery }),query);
    return this.db.rows(`SELECT u.id,u.name AS label,u.email AS description FROM users u JOIN areas a ON a.id=u.area_id
      WHERE CASE WHEN $1::int IS NULL THEN a.is_tic AND u.role='admin' ELSE u.area_id=$1 END
        AND ${searchSql(2,'u.name','u.email')} ORDER BY u.name,u.id LIMIT ${OPTION_LIMIT}`, [area ?? null,normalizeSearch(q)]);
  }

  @Get('due-today')
  async dueToday() {
    const date = localDate();
    const rows = await this.db.rows<{ id: number; asset_name: string; asset_tag: string; borrower: string; total: number }>(
      `SELECT l.id,a.name AS asset_name,a.tag AS asset_tag,l.borrower,count(*) OVER ()::int AS total
       FROM loans l JOIN assets a ON a.id=l.asset_id
       WHERE l.due_on=$1::date AND l.returned_at IS NULL ORDER BY l.id LIMIT 5`, [date]);
    const total = rows[0]?.total ?? 0;
    return { date, total, items: rows.map(({ total: _total, ...loan }) => loan) };
  }

  @Get()
  list(@Query() query: unknown) {
    const { area, status, page, pageSize, q, ...range } = parse(areaQuery.extend({
      status: z.enum(['active','due_today','overdue','returned_loan']).optional(), ...dateFields,
    }), query);
    return getPage(this.db, `${loanSelect}
      WHERE ($1::int IS NULL OR l.area_id=$1) AND ($2::text IS NULL OR $2=CASE
        WHEN l.returned_at IS NOT NULL THEN 'returned_loan' WHEN l.due_on<$3::date THEN 'overdue' ELSE 'active' END
        OR ($2='due_today' AND l.due_on=$3::date AND l.returned_at IS NULL))
        AND ${searchSql(4,'l.borrower','l.issued_by_name','d.name','a.name','a.tag')} AND ${dateSql('l.checked_out_at',5)}`,
      'l.checked_out_at DESC,l.id DESC', [area ?? null,status ?? null,localDate(),normalizeSearch(q),...dateRange(range)], { page, pageSize });
  }

  @Get(':id')
  @Roles('admin')
  async loan(@Param('id', ParseIntPipe) loanId: number) {
    const [loan] = await this.db.rows(`${loanSelect} WHERE l.id=$1`, [parse(id, loanId)]);
    return found(loan,'El préstamo');
  }

  @Post()
  @Roles('admin')
  create(@Body() body: unknown, @CurrentUser() user: User) {
    const { asset_id, area_id, borrower_id, issued_by_id, due_on, note } = parse(loanSchema, body);
    if (due_on < localDate()) throw new BadRequestException('Selecciona una fecha de devolución actual o futura.');
    return this.db.transaction(async client => {
      const asset = await lockAsset(client, asset_id);
      if (asset.status !== 'available') throw new ConflictException('El equipo no está disponible.');
      const { rows: people } = await client.query<Pick<User,'id' | 'name' | 'role' | 'area_id'> & { is_tic: boolean; area_name: string }>(
        `SELECT u.id,u.name,u.role,u.area_id,a.is_tic,a.name AS area_name
         FROM users u JOIN areas a ON a.id=u.area_id
         WHERE u.id IN ($1,$2) ORDER BY u.id FOR SHARE OF u`, [borrower_id,issued_by_id]);
      const borrower = people.find(person => person.id === borrower_id && person.area_id === area_id);
      if (!borrower) throw new BadRequestException('Selecciona un responsable que pertenezca al área receptora.');
      const issuer = people.find(person => person.id === issued_by_id && person.role === 'admin' && person.is_tic);
      if (!issuer) throw new BadRequestException('Selecciona a un administrador de TIC como responsable de la entrega.');
      const { rows: [loan] } = await client.query(`INSERT INTO loans(asset_id,area_id,borrower,borrower_id,issued_by_id,issued_by_name,due_on,note)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [asset.id,area_id,borrower.name,borrower.id,issuer.id,issuer.name,due_on,note]);
      await client.query("UPDATE assets SET status='loaned' WHERE id=$1", [asset.id]);
      const detail = `Préstamo a ${borrower.name} · ${borrower.area_name}. Entregado por ${issuer.name}. Vence el ${due_on}.`;
      await addAssetHistory(client, asset, user.id, 'loaned', detail);
      return loan;
    });
  }

  @Post(':id/return')
  @Roles('admin')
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
