# 09 · Experiencia de tickets y notificaciones

## Administración TIC

- Desde **Tickets y reparaciones → Ver → Detalles**, abre **Clasificar y asignar** para guardar categoría, prioridad, responsable y la fecha tentativa de solución. La fecha es opcional, se comparte con el solicitante y su cambio queda en el historial. Los plazos de atención por prioridad conservan su cálculo.
- **Actualizar estado** ofrece los cambios permitidos desde el estado actual. Desde **En curso**, TIC puede elegir **Pendiente del solicitante** o **En espera externa** y debe escribir el motivo. **Detalles** muestra el motivo de la espera vigente. **Historial** conserva los motivos registrados.
- En **Configuración → Usuarios**, al crear un solicitante asigna su área. Usa **Editar** para completar o actualizar una cuenta existente. El cambio se aplica a las consultas nuevas y al acceso a las conversaciones. El usuario puede recargar el portal para actualizar la información de su perfil.

## Portal del solicitante

**Mis solicitudes** presenta 10 tarjetas por página de manera predeterminada. El selector inferior permite ampliar la página a 20, 30, 40 o 50 tarjetas. El área se obtiene de la cuenta al consultar o crear un ticket. Las tarjetas de otros solicitantes del área muestran el número, el estado, la categoría y la fecha tentativa de solución cuando está registrada. La fecha de creación se consulta al abrir el ticket. Solo quien creó el ticket puede consultar su detalle completo, su historial y su conversación. Los tickets propios resueltos aparecen pendientes de cierre por TIC. Después del cierre se retiran de las solicitudes activas.

El administrador asigna el área de los solicitantes en **Configuración → Usuarios**. Una cuenta existente sin área queda pendiente de asignación por parte de TIC. Cambiar el área de la cuenta afecta los permisos de consulta y conserva el área original de los tickets ya registrados.

## Rangos de fecha

**Desde** y **Hasta** incluyen los días seleccionados en la zona horaria de Guayaquil. La API combina las fechas con los filtros existentes y devuelve una sola página. Después de cambiar un filtro se vuelve a la primera página.

| Lista | Fecha |
| --- | --- |
| Tickets TIC y solicitudes | Creación |
| Inventario y equipos en bodega | Registro del equipo |
| Préstamos | Salida |
| Costos | Gasto |
| Activos Fijos | Última actualización |
| Historial de equipos y movimientos de bodega | Evento o movimiento |
| Existencias de suministros | Último movimiento del suministro en la bodega |
| Áreas, bodegas y usuarios en Configuración | Registro |
| Reportes y sus CSV | Fecha del registro según el tipo de reporte |

Las áreas, bodegas y cuentas que ya existían cuando se agregó la fecha muestran un guion en **Registro**. Esos elementos se muestran al consultar sin rango. Las existencias sin movimientos también se muestran al consultar sin rango.

## Notificaciones

La bandeja recibe un evento por ticket creado o mensaje guardado desde la aplicación. Los solicitantes reciben la clasificación con responsable y los cambios a **En curso**, **Resuelto** y **Cerrado** de sus propias solicitudes. Abrir el aviso de un mensaje lleva directamente a **Conversación**. La lectura queda guardada por cuenta. Al responder, los avisos de mensajes anteriores desaparecen de la bandeja de quien respondió y los mensajes se conservan en el ticket.

La aplicación consulta el contador cada 15 segundos mientras la pestaña está visible. El solicitante empieza en **Notificaciones** cuando inicia sesión con avisos sin leer. La bandeja carga una página cuando se abre y se refresca si cambia el contador. **Actualizar**, en el encabezado, fuerza una consulta. La conversación usa WebSockets para entregar mensajes inmediatamente. El [paso 10](10-ajustes-de-notificaciones-y-bodega.md) documenta estos ajustes y el alta de suministros.

```mermaid
flowchart LR
  A["Solicitante envía un ticket"] --> B["El sistema asigna el área de su cuenta"]
  B --> C["TIC recibe el aviso"]
  C --> D["TIC clasifica, asigna y fija una fecha tentativa"]
  D --> I["El solicitante recibe el aviso de asignación"]
  D --> E["TIC actualiza el estado"]
  D --> F["Envían mensajes en Conversación"]
  F --> G["La otra parte recibe un aviso"]
  E --> H["TIC cierra o reabre el ticket"]
```

## Archivos y scripts

| Archivo | Función |
| --- | --- |
| `database/migrations/004_ticket_portal_ux.sql` | Agrega el área del usuario, la fecha tentativa, las fechas de registro y las tablas de avisos y lecturas. |
| `database/database.mjs` | Prepara el catálogo base y permite cargar ejemplos explícitamente. |
| `backend/src/auth.ts` | Incluye el área en la sesión y permite que Administración asigne el área de un solicitante. |
| `backend/src/tickets.ts` | Filtra por área y fecha, protege los datos de cada ticket y guarda su fecha tentativa. |
| `backend/src/ticket-chat.ts` | Valida el área y el autor de la solicitud al acceder al chat. Registra un aviso por mensaje nuevo. |
| `backend/src/notifications.ts` | Expone `GET /api/notifications`, `GET /api/notifications/unread` y `PATCH /api/notifications/:id/read`. |
| `backend/src/app.module.ts` | Registra el controlador de notificaciones en NestJS. |
| `backend/src/listing.ts` | Valida rangos y construye condiciones de fecha para PostgreSQL. |
| `backend/src/catalog.ts` | Aplica la fecha a áreas, bodegas y Activos Fijos. Restringe el selector de áreas a cuentas internas. |
| `backend/src/inventory.ts` | Aplica los rangos en inventario, historial y préstamos. |
| `backend/src/support.ts` | Filtra costos por fecha del gasto. |
| `backend/src/warehouse.ts` | Filtra movimientos y existencias de suministros. |
| `backend/src/reports.ts` | Reutiliza rangos en vistas previas y CSV e incluye la fecha tentativa en el reporte de tickets. |
| `frontend/src/app.tsx`, `context.ts` | Agregan la bandeja a la navegación, consultan el contador y comparten su actualización. |
| `frontend/src/api.ts` | Define los datos que devuelve la API para cuentas, tarjetas y avisos. |
| `frontend/src/portal.tsx` | Presenta las tarjetas y el formulario sin selector de área. |
| `frontend/src/support.tsx` | Muestra los filtros y la fecha tentativa en la lista de TIC. |
| `frontend/src/ticket-detail.tsx` | Presenta la clasificación, la fecha tentativa, el formulario unificado de estado y el resumen del área. |
| `frontend/src/notifications.tsx` | Presenta la bandeja y enlaza cada aviso con el ticket o su conversación. |
| `frontend/src/settings.tsx` | Permite asignar el área del solicitante y filtrar los registros de configuración. |
| `frontend/src/inventory.tsx`, `loans.tsx`, `costs.tsx`, `catalog.tsx`, `warehouse.tsx`, `reports.tsx` | Agregan los filtros de fecha a las vistas operativas. |
| `frontend/src/ui.tsx`, `styles.css` | Implementan los controles de fecha y el diseño adaptable de tarjetas y avisos. |
| `backend/tests/integration.test.mjs` | Comprueba los permisos, los rangos, la fecha tentativa, la conversación y las lecturas en PostgreSQL. |

- `npm run dev` aplica la migración y arranca PostgreSQL, NestJS y Vite.
- `npm run build` compila backend y frontend.
- `npm run test:integration` usa `TEST_DATABASE_URL` para verificar la integración en un esquema desechable.
