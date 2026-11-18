# 06 · Arranque por capas

Los tres procesos se pueden ejecutar por separado. `npm run dev` coordina el arranque desde la raíz del repositorio después de instalar las dependencias con `npm ci`.

```mermaid
flowchart LR
  N["Navegador"] -->|"localhost:5173"| F["Frontend · React y Vite"]
  F -->|"/api · puerto 3000"| B["Backend · NestJS"]
  B -->|"Puerto de DATABASE_URL"| D[("Base de datos · PostgreSQL")]
```

## Comandos

| Comando | Comportamiento |
| --- | --- |
| `npm run dev` | Ejecuta `db:up` y luego abre el backend y el frontend. Los cambios de código reinician o recargan la capa afectada. |
| `npm run db:up` | Prepara `.env` si falta, levanta PostgreSQL según el proveedor, aplica migraciones y ejecuta el seed. |
| `npm run dev:backend` | Ejecuta únicamente NestJS. Usa PostgreSQL en `DATABASE_URL`. |
| `npm run dev:frontend` | Ejecuta únicamente Vite y redirige las rutas `/api` al backend. |
| `npm run db:seed` | Carga los catálogos iniciales y, con `DEMO_DATA=true`, los escenarios ficticios. |
| `npm run db:down` | Detiene PostgreSQL si lo inició un proveedor gestionado. Conserva su volumen o directorio. |

`npm run dev:api` y `npm run dev:web` son alias de los comandos de capa. `PORT` cambia el puerto de la API y `WEB_PORT` cambia el de Vite. Al detener las aplicaciones con Ctrl+C, PostgreSQL permanece activo.

## Configuración por proveedor

- **Docker.** Arranca Docker y usa `DB_PROVIDER=docker`. La primera ejecución genera `.env` si hace falta. `POSTGRES_PORT` controla el puerto publicado por Docker. Usa ese mismo puerto en `DATABASE_URL`.
- **PostgreSQL nativo.** Usa `DB_PROVIDER=native`, una ruta a `pg_ctl` en `PG_CTL_PATH`, el directorio inicializado en `PG_DATA_DIR` y la conexión local en `DATABASE_URL`. La base debe existir. El script inicia esa instancia cuando está detenida.
- **PostgreSQL externo.** Usa `DB_PROVIDER=external` con `DATABASE_URL`. Inicia el servicio por separado antes de ejecutar `db:up`.

## Datos del prototipo

Con `DEMO_DATA=true`, los dos archivos de `database/demo/` cargan ejemplos para TIC, Admisión, Consulta externa y Laboratorio. Se pueden probar filtros por área, equipos prestados o retirados, préstamos vencidos y devueltos, reparaciones abiertas o resueltas, costos y suministros agotados o en su mínimo. El seed usa códigos fijos para insertar solamente los escenarios que faltan. Volver a ejecutarlo conserva las operaciones registradas en el prototipo.
