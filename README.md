# Inventario TIC del Hospital Verdi Cevallos

Aplicación web en español para administrar equipos, préstamos, soporte técnico, costos y bodegas del hospital. Usa **React con Vite**, **NestJS** y **PostgreSQL 17**.

| Módulo | Operación |
| --- | --- |
| Inventario | Alta, edición, traslados, bajas e historial de equipos, con vínculo patrimonial por código. |
| Préstamos | Registro de entrega y devolución, fecha de vencimiento y seguimiento. |
| Soporte | Tickets generales y de reparación con prioridad, estados, solución e historial. |
| Panel | Indicadores de inventario, equipos en reparación, tickets, alertas de stock y gasto mensual. |
| Costos | Registro de reparaciones, cambios y otros gastos en USD por equipo y ticket opcional. |
| Bodegas | Ubicación de equipos y control de suministros con mínimos, entradas, salidas e historial. |
| Activos Fijos | Catálogo manual o importado por CSV, con vínculo individual al equipo TIC. |
| Reportes | Siete informes con vista previa y descarga CSV. |
| Administración | Áreas, bodegas y usuarios con perfiles de administración, operación y consulta. |

## Ejecutar en local

Necesitas Node.js 22.12 o posterior y Docker Compose activo, o un PostgreSQL 17 previamente configurado. Tras instalar dependencias, `npm run dev` prepara PostgreSQL, aplica migraciones y arranca NestJS y Vite en procesos distintos.

```sh
npm ci
npm run dev
```

En el primer arranque con Docker se crea `.env` a partir del ejemplo, con contraseñas locales generadas y datos ficticios. Abre [la aplicación local](http://localhost:5173) e inicia sesión con `ADMIN_EMAIL` y `ADMIN_PASSWORD` del archivo `.env`. Si ese archivo ya existe, el arranque conserva sus valores.

### Iniciar cada capa por separado

Ejecuta estos comandos desde la raíz. Deja el backend y el frontend en dos terminales distintas.

| Carpeta | Comando | Dirección por defecto |
| --- | --- | --- |
| `database/` | `npm run db:up` prepara la base y la deja activa en segundo plano. | `127.0.0.1:5432` con Docker, o el puerto de `DATABASE_URL`. |
| `backend/` | `npm run dev:backend` inicia NestJS tras preparar la base. | [API y comprobación de salud](http://127.0.0.1:3000/api/health) |
| `frontend/` | `npm run dev:frontend` inicia React con Vite. | [Aplicación web](http://localhost:5173) |

Al cerrar los procesos web, la base permanece activa. `npm run db:down` detiene la base gestionada sin borrar sus datos. Si quieres recargar los ejemplos, activa `DEMO_DATA=true` en `.env` y ejecuta `npm run db:seed`. Se conservan los registros existentes.

Con un PostgreSQL inicializado que se administrará mediante `pg_ctl`, configura `DB_PROVIDER=native`, `PG_CTL_PATH`, `PG_DATA_DIR` y `DATABASE_URL` en `.env`. Si usas un servidor que administras por separado, configura `DB_PROVIDER=external` y `DATABASE_URL`. Consulta [la guía de las tres capas](docs/06-arranque-por-capas.md).

Para probar los compilados, ejecuta `npm run build`, luego `npm start` para NestJS y `npm run preview` para Vite en terminales separadas. Abre [la vista previa web](http://localhost:4173).

## Documentación por etapa

1. [Arquitectura y arranque](docs/01-arquitectura.md)
2. [Base de datos y archivos de inicialización](docs/02-base-de-datos.md)
3. [API, permisos y reglas operativas](docs/03-api-y-reglas.md)
4. [Pantallas y flujos para el personal del hospital](docs/04-interfaz-y-flujos.md)
5. [Verificación, despliegue y ampliación](docs/05-verificacion-y-operacion.md)
6. [Arranque conjunto y por capas](docs/06-arranque-por-capas.md)
7. [Paginación y carga por sección](docs/07-paginacion-y-carga.md)
8. [Portal de solicitudes, flujo de tickets y conexión a pgAdmin](docs/08-portal-y-flujo-de-tickets.md)

El intercambio con Activos Fijos funciona mediante CSV. Para conectarlo directamente al sistema institucional se necesita su formato o documentación de API y una cuenta de integración autorizada. Las áreas permiten ampliar el inventario, las bodegas y los reportes. Los permisos actuales son por perfil y abarcan todas las áreas.
