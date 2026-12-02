# Inventario TIC del Hospital Verdi Cevallos

Aplicación web en español para administrar equipos, préstamos, soporte técnico, costos y bodegas del hospital. Usa **React con Vite**, **NestJS** y **PostgreSQL 17**.

| Módulo | Operación |
| --- | --- |
| Inventario | Consulta de equipos, fichas técnicas e historial. |
| Préstamos | Área receptora, responsable que recibe, responsable TIC que entrega y seguimiento de devoluciones. |
| Soporte | Colas de Soporte y Suministros, con imagen opcional, conversación, historial y avisos de novedades. |
| Panel | Indicadores de inventario, equipos en reparación, tickets, alertas de stock y gasto mensual. |
| Costos | Registro de reparaciones, cambios y otros gastos en USD por equipo y ticket opcional. |
| Bodega | Alta de equipos por categoría, existencias de suministros e historial de movimientos. |
| Activos Fijos | Catálogo manual o importado por CSV, con vínculo individual al equipo TIC. |
| Reportes | Siete informes con filtro por área, vista previa y descarga CSV. |
| Administración | Áreas, bodegas y usuarios identificados por cédula, con perfiles de Administración y Consulta. |

## Ejecutar en local

Necesitas Node.js 22.12 o posterior y Docker Compose activo, o un PostgreSQL 17 previamente configurado. Tras instalar dependencias, `npm run dev` prepara PostgreSQL, aplica migraciones y arranca NestJS y Vite en procesos distintos.

```sh
npm ci
npm run dev
```

En el primer arranque con Docker se crea `.env` con la configuración y la contraseña de PostgreSQL. Si la base está recién instalada, ejecuta `npm run db:admin` en otra terminal y escribe el nombre, correo, cédula y contraseña de tu primer administrador. Inicia sesión con esa cuenta para dar de alta a los demás usuarios en **Configuración → Usuarios**. [Abrir la aplicación local](http://localhost:5173)

### Iniciar cada capa por separado

Ejecuta estos comandos desde la raíz. Deja el backend y el frontend en dos terminales distintas.

| Carpeta | Comando | Dirección por defecto |
| --- | --- | --- |
| `database/` | `npm run db:up` prepara la base y la deja activa en segundo plano. | `127.0.0.1:5432` con Docker, o el puerto de `DATABASE_URL`. |
| `backend/` | `npm run dev:backend` inicia NestJS tras preparar la base. | [API y comprobación de salud](http://127.0.0.1:3000/api/health) |
| `frontend/` | `npm run dev:frontend` inicia React con Vite. | [Aplicación web](http://localhost:5173) |

Al cerrar los procesos web, la base permanece activa. `npm run db:down` detiene la base gestionada sin borrar sus datos. Los escenarios ficticios se cargan de forma explícita con `npm run db:seed` y `DEMO_DATA=true`. El valor predeterminado es `false`.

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
9. [Experiencia de tickets, filtros por fecha y notificaciones](docs/09-ux-tickets-y-notificaciones.md)
10. [Ajustes de notificaciones, tablas y bodega](docs/10-ajustes-de-notificaciones-y-bodega.md)
11. [Sesiones, cierre de tickets y paginación](docs/11-sesiones-y-cierre-de-tickets.md)
12. [Impacto reportado y limpieza de notificaciones](docs/12-impacto-y-limpieza-de-notificaciones.md)
13. [Edición en Configuración, paginación y avisos de asignación](docs/13-configuracion-paginacion-y-asignaciones.md)
14. [Eliminación confirmada y administración manual de cuentas](docs/14-eliminacion-y-cuentas-manuales.md)
15. [Perfiles de acceso y cédula](docs/15-perfiles-y-cedula.md)
16. [Solicitudes de suministros, imágenes y avisos de préstamos](docs/16-suministros-imagenes-y-prestamos.md)
17. [Responsables de préstamos y reportes por área](docs/17-prestamos-y-reportes-por-area.md)
18. [Colas de tickets, avisos y filtros de área](docs/18-colas-de-tickets-y-avisos.md)
19. [Reapertura del navegador y ajustes de filtros](docs/19-reapertura-de-sesion-y-filtros.md)
20. [Menú lateral, acciones de página y recarga de sesión](docs/20-menu-acciones-y-recarga.md)
21. [Bodega y categorías de equipos](docs/21-bodega-y-categorias.md)
22. [Registro por categoría y ficha de computadoras](docs/22-registro-de-equipos-y-computadoras.md)
23. [Ficha de impresoras y navegación horizontal](docs/23-ficha-de-impresoras.md)
24. [Pestañas del registro de equipos](docs/24-pestanas-del-registro-de-equipos.md)
25. [Identidad MSP y navegación superior](docs/25-identidad-msp-y-navegacion.md)
26. [Fichas de Red y Videovigilancia](docs/26-red-y-videovigilancia.md)
27. [Conexión al iniciar sesión y tipos de computadora](docs/27-acceso-y-tipos-de-computadora.md)
28. [Estados y pestañas de la ficha de computadora](docs/28-estados-y-pestanas-de-computadora.md)
29. [Periféricos y estados de equipos](docs/29-perifericos-y-estados-de-equipos.md)
30. [Oficios de movimiento y avisos de ingreso](docs/30-oficios-de-movimiento-y-acceso.md)

El intercambio con Activos Fijos funciona mediante CSV. Para conectarlo directamente al sistema institucional se necesita su formato o documentación de API y una cuenta de integración autorizada. Administración opera en todas las áreas. El portal de Consulta usa el área asignada a cada cuenta.
