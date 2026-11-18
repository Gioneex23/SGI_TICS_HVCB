import { z } from 'zod';
import type { QueryResultRow } from 'pg';
import { Database } from './database';
import { id } from './validation';

export const queryId = z.string().regex(/^\d+$/).transform(Number).pipe(id).optional();
export const pageNumber = z.string().regex(/^\d+$/).transform(Number).pipe(id).default(1);
export const searchQuery = z.string().trim().max(200).optional();
export const listQuery = z.strictObject({ page: pageNumber, q: searchQuery });
export const areaQuery = listQuery.extend({ area: queryId });
export const PAGE_SIZE = 20;
export const OPTION_LIMIT = 10;

export function normalizeSearch(query?: string) {
  return query?.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '') || null;
}

// The column expressions and parameter positions come from the controller, never from the URL.
export function searchSql(position: number, ...columns: string[]) {
  const param = '$' + position;
  const values = columns.map(column =>
    `strpos(lower(translate(normalize(${column}::text,NFC), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun')), ${param}) > 0`);
  return `(${param}::text IS NULL OR ${values.join(' OR ')})`;
}

export async function getPage<T extends QueryResultRow>(
  db: Database, sql: string, order: string, params: unknown[], requestedPage: number,
  sum?: string,
) {
  return db.transaction(async client => {
    await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const { rows: [summary] } = await client.query<{ total: number; amount?: string }>(
      `SELECT count(*)::int AS total${sum ? `, coalesce(sum(${sum}),0)::text AS amount` : ''}
        FROM (${sql}) AS filtered`, params);
    const page = Math.min(requestedPage, Math.max(1, Math.ceil(summary.total / PAGE_SIZE)));
    const offset = (page - 1) * PAGE_SIZE;
    const { rows: items } = await client.query<T>(
      `${sql} ORDER BY ${order} LIMIT ${PAGE_SIZE} OFFSET $${params.length + 1}`, [...params, offset]);
    return { items, page, pageSize: PAGE_SIZE, ...summary };
  });
}
