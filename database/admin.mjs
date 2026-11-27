import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import pg from 'pg';
import passwords from '@hvc/api/password';

async function readAccount() {
  const terminal = Boolean(process.stdin.isTTY && process.stdout.isTTY);
  let masked = false;
  const output = new Writable({
    write(chunk, encoding, done) {
      if (!masked) process.stdout.write(chunk, encoding);
      done();
    },
  });
  const reader = createInterface({ input: process.stdin, output, terminal, crlfDelay: Infinity });
  const lines = reader[Symbol.asyncIterator]();
  async function ask(prompt, secret = false) {
    process.stdout.write(prompt);
    masked = secret;
    const { value, done } = await lines.next();
    masked = false;
    if (secret && terminal) process.stdout.write('\n');
    if (done) throw new Error('Se canceló la creación de la cuenta.');
    return value;
  }
  try {
    const name = (await ask('Nombre: ')).trim();
    const email = (await ask('Correo: ')).trim().toLowerCase();
    const cedula = (await ask('Cédula (10 dígitos): ')).trim();
    if (!name || name.length > 120) throw new Error('El nombre debe tener entre 1 y 120 caracteres.');
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Escribe un correo válido.');
    if (!/^[0-9]{10}$/.test(cedula)) throw new Error('Escribe los 10 dígitos de la cédula.');
    const password = await ask('Contraseña (12 a 128 caracteres): ', true);
    if (password.length < 12 || password.length > 128) throw new Error('La contraseña debe tener entre 12 y 128 caracteres.');
    if (password !== await ask('Repite la contraseña: ', true)) throw new Error('Las contraseñas deben coincidir.');
    return { name, email, cedula, password };
  } finally {
    reader.close();
  }
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('Ejecuta npm run db:up para preparar la conexión a PostgreSQL.');
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
  await client.connect();
  const requireNoAdmin = async () => {
    const { rowCount } = await client.query("SELECT 1 FROM users WHERE role='admin' LIMIT 1");
    if (rowCount) throw new Error('Ya existe un administrador. Crea más cuentas desde Configuración → Usuarios.');
  };
  try {
    await requireNoAdmin();
    const { name, email, cedula, password } = await readAccount();
    const hash = await passwords.hashPassword(password);
    await client.query('BEGIN');
    try {
      await client.query('SELECT pg_advisory_xact_lock($1)', [92506713]);
      await requireNoAdmin();
      await client.query(`INSERT INTO users(name,email,cedula,password_hash,role,area_id)
        VALUES ($1,$2,$3,$4,'admin',(SELECT id FROM areas WHERE is_tic))`, [name,email,cedula,hash]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
    console.log('Cuenta de administración creada.');
  } finally {
    await client.end();
  }
}

main().catch(error => {
  if (error.code === '23505') {
    console.error(error.constraint === 'users_cedula_key' ? 'Esta cédula ya está registrada.' : 'Ya hay una cuenta con ese correo.');
  } else {
    console.error(['42P01','42703'].includes(error.code) ? 'Aplica las migraciones con npm run db:up primero.' : error.message);
  }
  process.exitCode = 1;
});
