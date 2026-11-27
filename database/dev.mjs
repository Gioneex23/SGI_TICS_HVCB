import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { access, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const action = process.argv[2];
const repoRoot = fileURLToPath(new URL('../', import.meta.url));
const envFile = join(repoRoot, '.env');
const databaseScript = fileURLToPath(new URL('./database.mjs', import.meta.url));

function run(executable, args) {
  const result = spawnSync(executable, args, { cwd: repoRoot, stdio: 'inherit' });
  if (result.error?.code === 'ENOENT' && executable === 'docker') {
    throw new Error('Docker Compose no está disponible. Instálalo o configura un PostgreSQL existente en .env.');
  }
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${executable} terminó con código ${result.status ?? result.signal}.`);
}

async function prepareEnv() {
  try {
    await access(envFile);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const createPassword = () => randomBytes(24).toString('hex');
    const dbUser = 'hospital';
    const dbPassword = createPassword();
    const dbName = 'hospital_inventory';
    const dbPort = 5432;
    const settings = {
      DATABASE_URL: `postgres://${dbUser}:${dbPassword}@127.0.0.1:${dbPort}/${dbName}`,
      POSTGRES_USER: dbUser,
      POSTGRES_PASSWORD: dbPassword,
      POSTGRES_DB: dbName,
      POSTGRES_PORT: dbPort,
      DB_PROVIDER: 'docker',
      HOST: '127.0.0.1',
      PORT: 3000,
      WEB_PORT: 5173,
      COOKIE_SECURE: false,
      DEMO_DATA: false,
    };
    const config = Object.entries(settings).map(([name, value]) => `${name}=${value}\n`).join('');
    try {
      await writeFile(envFile, config, { flag: 'wx', mode: 0o600 });
      console.log('Configuración local creada en .env. Crea la primera cuenta con npm run db:admin.');
    } catch (writeError) {
      if (writeError.code !== 'EEXIST') throw writeError;
    }
  }
  process.loadEnvFile(envFile);
}

function docker() {
  const args = ['compose', '--project-name', 'hospital-verdi-cevallos-inventario',
    '--env-file', envFile, '-f', fileURLToPath(new URL('./compose.yaml', import.meta.url))];
  const operation = action === 'up' ? ['up', '-d', '--wait', 'postgres'] : ['stop', 'postgres'];
  run('docker', [...args, ...operation]);
}

async function native(connection) {
  const { PG_CTL_PATH: executable, PG_DATA_DIR: data } = process.env;
  if (!executable || !data) throw new Error('Configura PG_CTL_PATH y PG_DATA_DIR en .env.');
  if (!['localhost', '127.0.0.1'].includes(connection.hostname)) {
    throw new Error('El proveedor native requiere una conexión a PostgreSQL local.');
  }
  try {
    await access(join(data, 'PG_VERSION'));
  } catch {
    throw new Error('PG_DATA_DIR debe apuntar a un directorio inicializado por PostgreSQL.');
  }
  const status = spawnSync(executable, ['status', '-D', data], { cwd: repoRoot, stdio: 'ignore' });
  if (status.error) throw status.error;
  if (status.status !== 0 && status.status !== 3) throw new Error('No se pudo consultar el estado de PostgreSQL.');
  if (action === 'up' && status.status === 3) {
    const log = join(dirname(data), 'postgres.log');
    run(executable, ['start', '-D', data, '-l', log, '-o', `-h 127.0.0.1 -p ${connection.port || '5432'}`, '-w']);
  }
  if (action === 'down' && status.status === 0) run(executable, ['stop', '-D', data, '-m', 'fast', '-w']);
}

async function main() {
  if (action !== 'up' && action !== 'down') throw new Error('Usa up o down.');
  if (action === 'up') await prepareEnv();
  const provider = process.env.DB_PROVIDER || 'docker';
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('Define DATABASE_URL en .env.');
  const connection = new URL(connectionString);
  if (provider === 'docker') {
    docker();
  } else if (provider === 'native') {
    await native(connection);
  } else if (provider === 'external') {
    if (action === 'down') throw new Error('Detén el PostgreSQL externo con su propio gestor.');
  } else {
    throw new Error('DB_PROVIDER debe ser docker, native o external.');
  }
  if (action === 'down') return;

  const client = new pg.Client({ connectionString, connectionTimeoutMillis: 5000 });
  try {
    await client.connect();
  } catch {
    throw new Error('PostgreSQL no está disponible con la configuración DATABASE_URL.');
  } finally {
    await client.end();
  }
  for (const step of ['migrate', 'seed-on-start']) run(process.execPath, [databaseScript, step]);
  console.log(`PostgreSQL listo en ${connection.hostname}:${connection.port || '5432'}.`);
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
