# 12 · Impacto reportado y limpieza de notificaciones

En **Mis solicitudes → Nueva solicitud**, el usuario indica si el impacto que percibe sobre el servicio es **Bajo**, **Medio** o **Alto**. TIC consulta el valor como **Impacto reportado** en **Detalles** y lo usa como referencia en **Clasificar y asignar**. Los tickets nuevos del portal comienzan con prioridad **Normal**. TIC define la prioridad operativa al clasificar.

En **Notificaciones**, el botón **Limpiar resueltas y cerradas** retira los avisos visibles de tickets que estén actualmente en **Resuelto** o **Cerrado**. La limpieza abarca toda la bandeja de la cuenta, incluidas las páginas fuera de la vista actual. Se conservan los avisos de tickets activos, los tickets, las conversaciones y el historial de cambios. La operación se aplica a la cuenta que pulsa el botón.

## Archivos y scripts

| Archivo | Función |
| --- | --- |
| `database/migrations/006_ticket_impact_and_notification_cleanup.sql` | Guarda el impacto reportado en nuevos tickets y permite que cada cuenta retire sus propios avisos. |
| `backend/src/tickets.ts` | Recibe el impacto del portal y establece la prioridad inicial Normal. |
| `backend/src/notifications.ts` | Limpia los avisos elegibles con `POST /api/notifications/clear-completed` y actualiza qué aparece en la bandeja y el contador. |
| `frontend/src/api.ts` y `format.ts` | Definen los niveles de impacto y sus etiquetas. |
| `frontend/src/portal.tsx` | Solicita el impacto reportado al crear una solicitud. |
| `frontend/src/ticket-detail.tsx` | Muestra el impacto al revisar y clasificar el ticket. |
| `frontend/src/app.tsx` y `styles.css` | Agregan el botón de limpieza y el resultado de la operación al encabezado de Notificaciones. |
| `backend/tests/integration.test.mjs` | Comprueba la independencia de impacto y prioridad, la limpieza por cuenta y la conservación de avisos activos y mensajes. |

`npm run dev` aplica la migración al preparar PostgreSQL. `npm run build` compila ambos servicios y `npm run test:integration` usa una base temporal configurada con `TEST_DATABASE_URL`.
