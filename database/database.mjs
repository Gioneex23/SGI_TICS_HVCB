import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';
import passwords from '@hvc/api/password';

const command = process.argv[2];
if (!['migrate', 'seed'].includes(command) || !process.env.DATABASE_URL) {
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

async function seed(client) {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw new Error('Define un correo válido en ADMIN_EMAIL.');
  }
  const lookup = () => client.query('SELECT id, role FROM users WHERE email=$1', [email]);
  let [admin] = (await lookup()).rows;
  if (!admin) {
    const name = process.env.ADMIN_NAME?.trim();
    const password = process.env.ADMIN_PASSWORD;
    if (!name || name.length > 120 || !password || password.length < 12 || password.length > 128) {
      throw new Error('Para crear el administrador, define ADMIN_NAME y ADMIN_PASSWORD (12 a 128 caracteres).');
    }
    const result = await client.query(`INSERT INTO users (email, name, password_hash, role)
      VALUES ($1, $2, $3, 'admin') ON CONFLICT (email) DO NOTHING RETURNING id, role`,
      [email, name, await passwords.hashPassword(password)]);
    admin = result.rows[0] ?? (await lookup()).rows[0];
  }
  if (admin.role !== 'admin') throw new Error('El correo ya pertenece a un usuario sin rol de administrador.');

  await client.query("INSERT INTO areas(code, name) VALUES ('TIC', 'Tecnologías de la Información') ON CONFLICT DO NOTHING");
  const { id: area } = (await client.query("SELECT id FROM areas WHERE code='TIC'")).rows[0];
  await client.query(`INSERT INTO warehouses(area_id, name, kind)
    VALUES ($1, 'Bodega de equipos TIC', 'equipment'), ($1, 'Bodega de suministros TIC', 'supplies')
    ON CONFLICT DO NOTHING`, [area]);

  if (process.env.DEMO_DATA === 'true') {
    const demoPassword = process.env.DEMO_ACCOUNT_PASSWORD;
    if (demoPassword) {
      if (demoPassword.length < 12 || demoPassword.length > 128) {
        throw new Error('DEMO_ACCOUNT_PASSWORD debe tener entre 12 y 128 caracteres.');
      }
      for (const [email, name, role] of [
        ['solicitante1@example.test', 'Solicitante de Admisión', 'requester'],
        ['solicitante2@example.test', 'Solicitante de Enfermería', 'requester'],
        ['solicitante3@example.test', 'Solicitante de Laboratorio', 'requester'],
        ['admin.demo1@example.test', 'Administración TIC de prueba 1', 'admin'],
        ['admin.demo2@example.test', 'Administración TIC de prueba 2', 'admin'],
      ]) {
        const existing = await client.query('SELECT role FROM users WHERE email=$1', [email]);
        if (!existing.rowCount) {
          await client.query(`INSERT INTO users(email,name,role,password_hash)
            VALUES ($1,$2,$3,$4) ON CONFLICT (email) DO NOTHING`, [email,name,role,await passwords.hashPassword(demoPassword)]);
        } else if (existing.rows[0].role !== role) {
          throw new Error(`La cuenta ficticia ${email} ya existe con otro perfil.`);
        }
      }
    }
    const demoDir = new URL('./demo/', import.meta.url);
    for (const filename of (await readdir(demoDir)).filter(name => name.endsWith('.sql')).sort()) {
      await client.query(await readFile(new URL(filename, demoDir), 'utf8'), [area, admin.id]);
    }
  }
  console.log(`Configuración inicial completada para ${email}.`);
}

try {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock($1)', [92506713]);
    await (command === 'migrate' ? migrate(client) : seed(client));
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
