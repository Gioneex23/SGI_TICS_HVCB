import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';

const command = process.argv[2];
if (!['migrate', 'seed', 'seed-on-start'].includes(command) || !process.env.DATABASE_URL) {
  throw new Error('Define DATABASE_URL y ejecuta migrate o seed.');
}
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

async function migrate(client) {
  const dir = new URL('./migrations/', import.meta.url);
  await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    filename text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now()
  )`);
  const { rows } = await client.query('SELECT filename FROM schema_migrations');
  const applied = new Set(rows.map(({ filename }) => filename));
  for (const filename of (await readdir(dir)).filter(name => name.endsWith('.sql')).sort()) {
    if (applied.has(filename)) continue;
    await client.query(await readFile(new URL(filename, dir), 'utf8'));
    await client.query('INSERT INTO schema_migrations(filename) VALUES ($1)', [filename]);
    console.log(`Migración aplicada: ${filename}`);
  }
}

async function seedCatalog(client) {
  const { rowCount } = await client.query("SELECT 1 FROM startup_seed_state WHERE mode='base'");
  if (rowCount) return;
  const { rows: [area] } = await client.query('SELECT id FROM areas WHERE is_tic');
  await client.query(`INSERT INTO warehouses(area_id,name,kind)
    VALUES ($1,'Bodega de equipos TIC','equipment'),($1,'Bodega de suministros TIC','supplies')
    ON CONFLICT DO NOTHING`, [area.id]);
  await client.query("INSERT INTO startup_seed_state(mode) VALUES ('base')");
}

async function seedDemo(client) {
  const { rows: [admin] } = await client.query("SELECT id FROM users WHERE role='admin' ORDER BY id LIMIT 1 FOR SHARE");
  if (!admin) throw new Error('Crea el primer administrador con npm run db:admin antes de cargar ejemplos.');
  const { rows: [area] } = await client.query('SELECT id FROM areas WHERE is_tic');
  if (!area) throw new Error('Los datos de ejemplo necesitan el área de TIC.');
  const demoDir = new URL('./demo/',import.meta.url);
  for (const filename of (await readdir(demoDir)).filter(name => name.endsWith('.sql')).sort()) {
    await client.query(await readFile(new URL(filename,demoDir),'utf8'), [area.id,admin.id]);
  }
  console.log('Escenarios de demostración cargados.');
}

try {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock($1)', [92506713]);
    if (command === 'migrate') {
      await migrate(client);
    } else {
      await seedCatalog(client);
      if (command === 'seed' && process.env.DEMO_DATA === 'true') await seedDemo(client);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}
