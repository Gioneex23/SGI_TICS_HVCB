# 03 · API y reglas de operación

La API usa el prefijo `/api`. Las escrituras reciben JSON y la ruta de acceso web recibe un formulario del mismo origen. El inicio de sesión entrega una cookie HTTP-only de sesión. La API valida la sesión durante un máximo de ocho horas y las invalida al reiniciarse. Los perfiles son Administración y Consulta.

| Archivo en `backend/src/` | Función |
| --- | --- |
| `main.ts` | Inicia NestJS, configura las cabeceras HTTP y convierte errores comunes de PostgreSQL en respuestas de API. |
| `app.module.ts` | Registra los controladores, la guardia global y la ruta de salud. |
| `database.ts` | Administra el pool y las transacciones con reversión. |
| `validation.ts` | Valida identificadores, fechas, textos, credenciales y reglas comunes con Zod. |
| `listing.ts` | Normaliza las búsquedas y consulta una página de 10, 20, 30, 40 o 50 filas. |
| `auth.ts` | Controla autenticación, sesiones, protección frente a intentos repetidos por instancia y administración de usuarios. |
| `catalog.ts` | Administra áreas, bodegas y el catálogo de Activos Fijos. |
| `inventory.ts` | Registra equipos, traslados, bajas, préstamos, devoluciones y su historial. |
| `tickets.ts` | Registra y clasifica tickets, controla asignaciones y estados y aplica el alcance del portal. |
| `ticket-chat.ts` | Valida el acceso al chat, almacena mensajes y los transmite en tiempo real. |
| `support.ts` | Registra costos asociados a equipos o tickets. |
| `warehouse.ts` | Administra suministros, mínimos de stock y movimientos de entrada y salida. |
| `reports.ts` | Consulta indicadores y reportes con filtros de área y fechas. |

| Recurso | Rutas principales |
| --- | --- |
| Sesión | `POST /auth/login` para JSON, `POST /auth/sign-in` para el formulario web, `POST /auth/browser-session` para abrir la sesión web o continuar tras una recarga validada, `POST /auth/browser-session/depart` para suspender al salir, `GET /auth/me`, `POST /auth/logout`. |
| Catálogos | `GET /areas`, `GET /warehouses`, `GET/POST /fixed-assets`, `POST /fixed-assets/import`. Administración puede crear áreas, bodegas y usuarios con `POST /areas`, `POST /warehouses` y `POST /users`, y editarlos con `PATCH /areas/:id`, `PATCH /warehouses/:id` y `PATCH /users/:id`. |
| Equipos y préstamos | `GET/POST /assets`, `PATCH /assets/:id`, `GET /assets/:id/history`, `POST /assets/:id/retire`, `GET/POST /loans`, `GET /loans/people`, `POST /loans/:id/return`. |
| Soporte y costos | `GET/POST /tickets`, `GET /tickets/:id/history`, `PATCH /tickets/:id/status`, `GET/POST /costs`. |
| Suministros | `GET/POST /supplies`, `GET/POST /stock`, `GET/POST /stock/movements`. |
| Seguimiento | `GET /dashboard?area=1`, `GET /reports?type=tickets&area=1&from=2026-01-01&to=2026-01-31`. |

Administración puede eliminar registros con `DELETE /areas/:id`, `DELETE /warehouses/:id` y `DELETE /users/:id`. Las tres rutas requieren un cuerpo JSON con `{"confirmation":"confirmar"}` y devuelven `204` al completar la eliminación. Devuelven `409` si el registro tiene vínculos que requieren conservarlo o si se intenta eliminar al último administrador.

Los listados y el historial de equipos aceptan `page` y `pageSize` y devuelven `items`, `page`, `pageSize` y `total`. El tamaño predeterminado es 10. Los listados admiten `q` para buscar en sus campos. Los endpoints de historial y conversación de un ticket devuelven todos sus `items` y su `total` al abrir la pestaña. La vista previa de reportes devuelve `rows` y `columns` con los datos de paginación. Los selectores de catálogo ofrecen hasta 10 coincidencias por consulta. La descarga completa se solicita con `GET /reports/export`. Consulta los [ejemplos de paginación y carga](07-paginacion-y-carga.md).

Las altas de tickets con imagen reciben `multipart/form-data` con el campo `ticket` en JSON, un archivo `image` y la cabecera `X-Ticket-Upload`. Las altas sin imagen admiten JSON. El detalle indica si existe la imagen y el endpoint `/:id/image` del mismo recurso aplica sus permisos.

Administración opera todos los módulos internos. Consulta accede a `/portal/tickets`, `/notifications` y a la conversación en sus propias solicitudes. La API obtiene el área de la cuenta para crear o consultar solicitudes. El alta de usuarios exige una cédula de 10 dígitos y solo Administración puede consultar ese dato.

Los cambios de préstamo, devolución, reparación, existencias e historial se confirman en la misma transacción. Los importes se guardan como decimales en USD. Las fechas de operación y los rangos de reportes usan la zona horaria de Ecuador continental. El panel suma costos del mes en curso hasta hoy. Los reportes de préstamos y tickets filtran por salida y creación, respectivamente.
