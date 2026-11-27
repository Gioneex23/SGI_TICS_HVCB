# 08 · Portal y flujo de tickets TIC

El flujo adapta la clasificación, la asignación y la confirmación del cierre descritas en la [guía de gestión de tickets de GuruSup](https://gurusup.com/es/blog/gestion-tickets).

```mermaid
flowchart LR
  A["Solicitante registra su caso"] --> B["Nuevo"]
  B --> C["TIC clasifica y asigna"]
  C --> D["En curso"]
  D -.-> E["Conversación para aclaraciones"]
  D --> W["Pendiente del solicitante o en espera externa"]
  W -->|"Retomar la atención"| D
  W -->|"Registrar la solución"| G
  D --> G["Resuelto con una solución"]
  G -->|"TIC confirma"| H["Cerrado"]
  G -->|"TIC registra que el problema persiste"| B
  H -->|"TIC reabre con motivo"| B
```

## Operación del prototipo

1. Un **solicitante** abre **Mis solicitudes**, indica la categoría y el impacto que percibe sobre el servicio y envía el ticket. La API asigna el área de la cuenta. El impacto queda como referencia para TIC. La prioridad inicial es **Normal** hasta que TIC clasifique la solicitud. La portada muestra tarjetas de solicitudes activas del área. Los tickets propios incluyen el detalle, el historial y la conversación.
2. En **Tickets de soporte** y **Tickets de suministros**, **Administración** puede filtrar por área, fecha, categoría, estado, prioridad y asignación. Al filtrar por estado o prioridad, los tickets se ordenan por llegada. En **Ver → Detalles → Clasificar y asignar** registra el responsable y la fecha tentativa de solución. El solicitante recibe un aviso cuando TIC guarda una asignación o cambia la clasificación de una solicitud que tiene responsable.
3. En un ticket **En curso**, TIC puede elegir **Pendiente del solicitante** o **En espera externa** desde **Actualizar estado**. El formulario requiere un motivo. El solicitante lo ve en **Detalles** y el sistema lo conserva en **Historial**. Si el solicitante responde en **Conversación** cuando el ticket está pendiente de él, la atención vuelve a **En curso**. TIC puede reanudar o resolver un ticket en cualquiera de los dos estados de espera.
4. TIC registra la solución, confirma el cierre y puede reabrir con un motivo. El solicitante consulta los avances y puede comunicar si el problema persiste mientras la conversación esté abierta. Un ticket cerrado conserva una conversación de solo lectura.
5. **Consulta** conserva el acceso de lectura a los módulos internos y al historial de estados. El chat está disponible para los usuarios que atienden el caso y su solicitante.
6. **Notificaciones** muestra los tickets nuevos, los mensajes recibidos y los cambios de estado de las solicitudes propias. Abrir una notificación la marca como leída para esa cuenta. Al responder, desaparecen los avisos de los mensajes anteriores de esa conversación. En TIC, el aviso de ticket nuevo se retira al actualizar su estado por primera vez. **Limpiar resueltas y cerradas** retira de la bandeja propia los avisos visibles de tickets en esos estados.

Las reparaciones pasan el equipo a mantenimiento al iniciar el trabajo y lo dejan disponible al registrar la solución. Los estados de espera conservan el mantenimiento. Una reapertura vuelve a la cola y pasa de nuevo por el inicio de atención.

## Objetivos de atención del prototipo

| Prioridad | Primera respuesta | Resolución |
| --- | --- | --- |
| Urgente | 30 min | 4 h |
| Alta | 2 h | 12 h |
| Normal | 8 h | 36 h |
| Baja | 24 h | 72 h |

Los plazos son ejemplos en horas corridas, medidos desde el alta. Cambiar la prioridad recalcula los objetivos desde la misma fecha. El panel distingue primeras respuestas y resoluciones vencidas. Los objetivos siguen corriendo durante las esperas y quedan visibles en el detalle y en el reporte.

## Cuentas y datos

Crea las cuentas de Administración o Consulta en **Configuración → Usuarios** e identifica cada una por su cédula. Para una instalación nueva, usa `npm run db:admin` para crear el primer administrador. Las contraseñas deben tener de 12 a 128 caracteres y se almacenan como hashes de scrypt.

Los 20 escenarios de paginación de TIC están disponibles para carga manual con `npm run db:seed` y `DEMO_DATA=true` sobre una base de demostración. Para probar la conversación con cuentas creadas manualmente, inicia sesión como solicitante y como administrador desde dos perfiles de navegador.

## Consultar PostgreSQL desde pgAdmin

Desde la raíz del proyecto, ejecuta `npm run db:up` para iniciar PostgreSQL si está detenido. En pgAdmin de escritorio, usa **Servers → Register → Server**. En **General**, escribe un nombre como `Hospital TIC local`. En **Connection**, usa los datos del `.env` de la raíz del proyecto. Para la instancia nativa del prototipo, usa estos valores.

| Campo | Valor |
| --- | --- |
| Host name/address | `127.0.0.1` |
| Port | `55432` |
| Maintenance database | `hospital_inventory` |
| Username | `hospital` |
| Password | Contraseña del usuario PostgreSQL `hospital`. En el `.env` de este prototipo coincide con `POSTGRES_PASSWORD`. |

En una instalación nativa, `DATABASE_URL` contiene la credencial que usa la aplicación. Si sus valores difieren, usa la contraseña de esa URL, decodificada si contiene secuencias como `%40` para `@`. El contenedor Docker emplea `POSTGRES_PASSWORD` al crear la base por primera vez. Si pgAdmin conservó una contraseña anterior, haz clic derecho en el servidor registrado, elige **Clear Saved Password** y vuelve a conectarte con la contraseña actual.

Con PostgreSQL activo, abre **Databases → hospital_inventory → Schemas → public → Tables**. Ahí están `assets`, `loans`, `tickets`, `users`, `ticket_history` y `ticket_messages`. En **Query Tool**, puedes comprobar la primera vista de tickets con una consulta de lectura:

```sql
SELECT id, title, status, priority, assigned_to
FROM public.tickets
ORDER BY id DESC
LIMIT 20;
```

Consulta la [documentación oficial de registro de servidores en pgAdmin](https://www.pgadmin.org/docs/pgadmin4/latest/server_dialog.html).

## Archivos y rutas

| Archivo | Función |
| --- | --- |
| `database/migrations/003_ticket_workflow.sql` | Agrega el perfil solicitante, estados, responsables, plazos e historial de conversación. |
| `database/demo/03-paginacion.sql` | Inserta los tres grupos de veinte registros y sus eventos de ejemplo. |
| `database/database.mjs` | Da de alta las cinco cuentas ficticias al preparar la base. |
| `backend/src/tickets.ts` | Implementa la cola de TIC, la clasificación, la máquina de estados y la API del solicitante. |
| `backend/src/auth.ts` | Comparte la validación de sesiones y restringe las rutas del solicitante. |
| `backend/src/ticket-chat.ts` | Valida la sesión y el acceso por ticket, guarda y pagina mensajes, y los entrega por WebSocket. |
| `frontend/src/portal.tsx` | Muestra Mis solicitudes y el formulario del solicitante. |
| `frontend/src/ticket-detail.tsx` | Comparte el detalle, historial y acciones autorizadas. |
| `frontend/src/ticket-thread.tsx` | Abre el socket al entrar en Conversación y lo cierra al salir. |

El portal usa `GET/POST /api/portal/tickets` y consulta detalle e historial bajo `/api/portal/tickets/:id`. TIC usa `PATCH /api/tickets/:id/triage` para clasificar y `PATCH /api/tickets/:id/status` para cambiar el estado. La conversación carga su historial con `GET /api/ticket-messages/:id` y usa Socket.IO en `/api/ticket-chat`. El proxy HTTPS del despliegue debe reenviar el upgrade de WebSocket y conservar la cabecera Host pública. El [paso 09](09-ux-tickets-y-notificaciones.md) documenta el acceso por área, los filtros y la bandeja.
