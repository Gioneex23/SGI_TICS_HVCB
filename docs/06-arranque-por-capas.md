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
| `npm run db:up` | Prepara `.env` si falta, levanta PostgreSQL según el proveedor, aplica migraciones y crea el catálogo base en el primer arranque. |
| `npm run dev:backend` | Ejecuta únicamente NestJS. Usa PostgreSQL en `DATABASE_URL`. |
| `npm run dev:frontend` | Ejecuta únicamente Vite y redirige las rutas `/api` al backend. |
| `npm run db:migrate` | Aplica las migraciones pendientes en la base configurada en `DATABASE_URL`. |
| `npm run db:admin` | Pide nombre, correo, cédula y contraseña para crear el primer administrador y asignarlo a TIC. |
| `npm run db:seed` | Prepara el catálogo base y permite cargar escenarios ficticios por separado con `DEMO_DATA=true` y un administrador existente. |
| `npm run db:down` | Detiene PostgreSQL si lo inició un proveedor gestionado. Conserva su volumen o directorio. |

`npm run dev:api` y `npm run dev:web` son alias de los comandos de capa. `PORT` cambia el puerto de la API y `WEB_PORT` cambia el de Vite. Al detener las aplicaciones con Ctrl+C, PostgreSQL permanece activo.

Si agregas una migración mientras el proyecto está abierto, ejecuta `npm run db:migrate` desde la raíz en otra terminal. La recarga automática recompila la API, y las migraciones se aplican al ejecutar este comando o al iniciar el proyecto con `npm run dev`.

## Configuración por proveedor

- **Docker.** Arranca Docker y usa `DB_PROVIDER=docker`. La primera ejecución genera `.env` si hace falta. `POSTGRES_PORT` controla el puerto publicado por Docker. Usa ese mismo puerto en `DATABASE_URL`.
- **PostgreSQL nativo.** Usa `DB_PROVIDER=native`, una ruta a `pg_ctl` en `PG_CTL_PATH`, el directorio inicializado en `PG_DATA_DIR` y la conexión local en `DATABASE_URL`. La base debe existir. El script inicia esa instancia cuando está detenida.
- **PostgreSQL externo.** Usa `DB_PROVIDER=external` con `DATABASE_URL`. Inicia el servicio por separado antes de ejecutar `db:up`.

## Datos del prototipo

El arranque prepara el área TIC y sus bodegas iniciales una sola vez. Los archivos de `database/demo/` se ejecutan al solicitar `npm run db:seed` con `DEMO_DATA=true` y una cuenta de administración existente. Esos escenarios incluyen equipos, préstamos, reparaciones, costos y suministros. El alta de usuarios se realiza manualmente desde Configuración.
