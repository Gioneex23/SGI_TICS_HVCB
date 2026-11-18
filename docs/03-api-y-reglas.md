# 03 · API y reglas de operación

La API usa el prefijo `/api`. Las escrituras reciben JSON. Inicio de sesión entrega una cookie HTTP-only de ocho horas. Los perfiles son administración, operación y consulta.

| Archivo en `backend/src/` | Función |
| --- | --- |
| `main.ts` | Inicia NestJS, configura las cabeceras HTTP y convierte errores comunes de PostgreSQL en respuestas de API. |
| `app.module.ts` | Registra los controladores, la guardia global y la ruta de salud. |
| `database.ts` | Administra el pool y las transacciones con reversión. |
| `validation.ts` | Valida identificadores, fechas, textos, credenciales y reglas comunes con Zod. |
| `listing.ts` | Normaliza las búsquedas y limita los listados a una página de hasta 20 filas. |
| `auth.ts` | Controla autenticación, sesiones, protección frente a intentos repetidos por instancia y alta de usuarios. |
| `catalog.ts` | Administra áreas, bodegas y el catálogo de Activos Fijos. |
| `inventory.ts` | Registra equipos, traslados, bajas, préstamos, devoluciones y su historial. |
| `tickets.ts` | Registra y clasifica tickets, controla asignaciones y estados y aplica el alcance del portal. |
| `ticket-chat.ts` | Valida el acceso al chat, almacena mensajes y los transmite en tiempo real. |
| `support.ts` | Registra costos asociados a equipos o tickets. |
| `warehouse.ts` | Administra suministros, mínimos de stock y movimientos de entrada y salida. |
| `reports.ts` | Consulta indicadores y reportes con filtros de área y fechas. |

| Recurso | Rutas principales |
| --- | --- |
| Sesión | `POST /auth/login`, `GET /auth/me`, `POST /auth/logout`. |
| Catálogos | `GET /areas`, `GET /warehouses`, `GET/POST /fixed-assets`, `POST /fixed-assets/import`. Administración puede crear áreas, bodegas y usuarios con `POST /areas`, `POST /warehouses` y `POST /users`. |
| Equipos y préstamos | `GET/POST /assets`, `PATCH /assets/:id`, `GET /assets/:id/history`, `POST /assets/:id/retire`, `GET/POST /loans`, `POST /loans/:id/return`. |
| Soporte y costos | `GET/POST /tickets`, `GET /tickets/:id/history`, `PATCH /tickets/:id/status`, `GET/POST /costs`. |
| Suministros | `GET/POST /supplies`, `GET/POST /stock`, `GET/POST /stock/movements`. |
| Seguimiento | `GET /dashboard?area=1`, `GET /reports?type=tickets&area=1&from=2026-01-01&to=2026-01-31`. |

Los listados e historiales aceptan `page` y devuelven `items`, `page`, `pageSize` y `total`. Los listados admiten `q` para buscar en sus campos. La vista previa de reportes devuelve `rows` y `columns` con la misma información de paginación. Los selectores de catálogo ofrecen hasta 10 coincidencias por consulta. La descarga completa se solicita con `GET /reports/export`. Consulta los [ejemplos de paginación y carga](07-paginacion-y-carga.md).

Administración puede hacer todas las operaciones. Operación registra y actualiza inventario, préstamos, tickets, costos, suministros y altas manuales de Activos Fijos. Consulta tiene acceso de lectura. La baja de equipos y la importación de Activos Fijos quedan reservadas a administración.

Los cambios de préstamo, devolución, reparación, existencias e historial se confirman en la misma transacción. Los importes se guardan como decimales en USD. Las fechas de operación y los rangos de reportes usan la zona horaria de Ecuador continental. El panel suma costos del mes en curso hasta hoy. Los reportes de préstamos y tickets filtran por salida y creación, respectivamente.
