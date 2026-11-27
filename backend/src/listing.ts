import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import type { QueryResultRow } from 'pg';
import { Database } from './database';
import { date, id } from './validation';

export const queryId = z.string().regex(/^\d+$/).transform(Number).pipe(id).optional();
const pageNumber = z.string().regex(/^\d+$/).transform(Number).pipe(id).default(1);
const pageSize = z.enum(['10','20','30','40','50']).transform(Number).default(10);
export const pageFields = { page: pageNumber, pageSize };
const pageQuery = z.strictObject(pageFields);
export type PageRequest = z.infer<typeof pageQuery>;
export const searchQuery = z.string().trim().max(200).optional();
export const listQuery = pageQuery.extend({ q: searchQuery });
export const areaQuery = listQuery.extend({ area: queryId });
export const OPTION_LIMIT = 10;
export const dateFields = { from: date.optional(), to: date.optional() };

export function dateRange({ from, to }: { from?: string; to?: string }) {
  if (from && to && from > to) throw new BadRequestException('La fecha Desde debe ser anterior o igual a Hasta.');
  return [from ?? null, to ?? null];
}

export function dateSql(column: string, start: number, calendarDate = false) {
  const from = `$${start}::date`;
  const to = `$${start + 1}::date`;
  const lower = calendarDate ? from : `(${from}::timestamp AT TIME ZONE 'America/Guayaquil')`;
  const upper = calendarDate ? to : `((${to} + 1)::timestamp AT TIME ZONE 'America/Guayaquil')`;
  return `(${from} IS NULL OR ${column} >= ${lower}) AND (${to} IS NULL OR ${column} ${calendarDate ? '<=' : '<'} ${upper})`;
}

export function normalizeSearch(query?: string) {
  return query?.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '') || null;
}

// SQL expressions and parameter positions are defined by the controller.
export function normalizedColumn(column: string) {
  return `lower(translate(normalize(${column}::text,NFC), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun'))`;
}

export function searchSql(position: number, ...columns: string[]) {
  const param = '$' + position;
  const values = columns.map(column => `strpos(${normalizedColumn(column)}, ${param}) > 0`);
  return `(${param}::text IS NULL OR ${values.join(' OR ')})`;
}

export async function getPage<T extends QueryResultRow>(
  db: Database, sql: string, order: string, params: unknown[], { page: requestedPage, pageSize }: PageRequest,
  sum?: string,
) {
  return db.transaction(async client => {
    await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const { rows: [summary] } = await client.query<{ total: number; amount?: string }>(
      `SELECT count(*)::int AS total${sum ? `, coalesce(sum(${sum}),0)::text AS amount` : ''}
        FROM (${sql}) AS filtered`, params);
    const page = Math.min(requestedPage, Math.max(1, Math.ceil(summary.total / pageSize)));
    const offset = (page - 1) * pageSize;
    const { rows: items } = await client.query<T>(
      `${sql} ORDER BY ${order} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`, [...params, pageSize, offset]);
    return { items, page, pageSize, ...summary };
  });
}
