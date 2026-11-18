import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import { Pool, PoolClient, QueryResultRow } from 'pg';

@Injectable()
export class Database implements OnApplicationShutdown {
  private readonly pool: Pool;

  constructor() {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error('Define DATABASE_URL y ejecuta las migraciones.');
    this.pool = new Pool({ connectionString, max: 12, connectionTimeoutMillis: 5000 });
    this.pool.on('error', error => console.error('Conexión inactiva a PostgreSQL:', error.message));
  }

  async rows<T extends QueryResultRow>(sql: string, params: unknown[] = []) {
    return (await this.pool.query<T>(sql, params)).rows;
  }

  async transaction<T>(run: (client: PoolClient) => Promise<T>) {
    const client = await this.pool.connect();
    let discard = false;
    try {
      await client.query('BEGIN');
      const result = await run(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        discard = true;
        throw new AggregateError([error, rollbackError], 'No se pudo revertir la transacción.');
      }
      throw error;
    } finally {
      client.release(discard);
    }
  }

  onApplicationShutdown() {
    return this.pool.end();
  }
}
