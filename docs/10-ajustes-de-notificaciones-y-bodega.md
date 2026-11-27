# 10 · Ajustes de notificaciones, tablas y bodega

## Bandeja y conversación

- Al iniciar sesión como solicitante, la aplicación revisa si hay avisos sin leer. Si los hay, abre **Notificaciones**. Si la bandeja está al día, abre **Mis solicitudes**. La actualización periódica del contador respeta la pantalla en la que el usuario esté trabajando.
- **Actualizar** está a la derecha del título de **Notificaciones**. La bandeja y el historial de tickets siguen paginados y ordenados por fecha.
- Los avisos de cambio a **En curso**, **Resuelto** y **Cerrado** se guardan para el autor del ticket. Cada aviso conserva el estado que generó el evento y abre el detalle actual del ticket.
- Cuando una cuenta responde, su bandeja deja de mostrar los avisos de mensajes anteriores de ese ticket. Los demás participantes conservan sus propios avisos. La conversación conserva todos sus mensajes y los nuevos avisos siguen llegando.
- La tarjeta propia muestra el asunto, la descripción y el nombre del responsable cuando está asignado. El resumen de los tickets de otros solicitantes del área conserva sus permisos.

## Tablas y suministros

Las tablas conservan el tamaño del texto y se desplazan horizontalmente en ventanas estrechas. El texto de la paginación se mantiene en una línea y los botones **Anterior** y **Siguiente** se mantienen juntos. En **Reportes**, el selector ocupa menos espacio para que el rango y **Limpiar** puedan quedar a su lado.

Para dar de alta un suministro, abre **Bodegas → Suministros → Nuevo suministro** e indica nombre, área asignada, cantidad mínima necesaria, cantidad actual y tipo de unidad. Si el área cuenta con una sola bodega de suministros, el sistema la usa automáticamente. Si hay varias, el formulario permite elegir. Si el área aún carece de bodega, Configuración permite crearla. El sistema genera el código SKU, guarda la existencia y registra el movimiento inicial cuando la cantidad es mayor que cero. Las columnas **Cantidad actual** y **Cantidad mínima necesaria** muestran la unidad.

```mermaid
flowchart LR
  A["Registrar suministro y elegir área"] --> B["Identificar la bodega de suministros"]
  B --> C["Guardar suministro y existencias"]
  C --> D["Mostrar el saldo en Suministros"]
  C --> E["Registrar la entrada si hay cantidad inicial"]
```

## Archivos y scripts

| Archivo | Función |
| --- | --- |
| `database/migrations/005_ticket_notification_states.sql` | Agrega el estado al evento de notificación y el índice que permite encontrar la respuesta del destinatario. |
| `backend/src/notifications.ts` | Filtra los avisos por destinatario y oculta los mensajes que la cuenta ya contestó. |
| `backend/src/tickets.ts` | Registra avisos de cambio de estado y devuelve el responsable y la descripción en las tarjetas propias. |
| `backend/src/ticket-chat.ts` | Emite el aviso de **En curso** al reanudar una solicitud antigua pendiente de respuesta. |
| `backend/src/warehouse.ts` | Valida la bodega del área y guarda el suministro, la existencia y su movimiento inicial en una transacción. |
| `frontend/src/api.ts` | Define los campos de los avisos de estado y las tarjetas del solicitante. |
| `frontend/src/app.tsx` | Decide qué pantalla ve primero el solicitante y coloca **Actualizar** en el encabezado. |
| `frontend/src/notifications.tsx` | Presenta los tipos de aviso y abre el detalle o la conversación. |
| `frontend/src/ticket-detail.tsx` | Mantiene el historial de tickets paginado. |
| `frontend/src/ticket-thread.tsx` | Espera la confirmación de una respuesta en curso incluso si se cierra la vista y refresca la bandeja al confirmarla. |
| `frontend/src/portal.tsx` | Muestra contexto y responsable en las tarjetas propias. |
| `frontend/src/warehouse.tsx` | Presenta el formulario de alta, la selección de la bodega y las columnas de cantidades. |
| `frontend/src/reports.tsx` | Agrupa el selector y el rango de fechas a la izquierda del control de descarga. |
| `frontend/src/ui.tsx` y `styles.css` | Agrupan los controles de paginación y ajustan las tablas, el encabezado y el selector de reportes. |
| `backend/tests/integration.test.mjs` | Verifica los avisos por cuenta, la conservación del chat y el alta de existencias. |

`npm run db:up` aplica la migración. `npm run dev` arranca el proyecto completo y `npm run test:integration` usa una base de pruebas indicada en `TEST_DATABASE_URL`.
