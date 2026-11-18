# 08 · Portal y flujo de tickets TIC

El flujo adapta la clasificación, la asignación, las esperas y la confirmación del cierre descritas en la [guía de gestión de tickets de GuruSup](https://gurusup.com/es/blog/gestion-tickets).

```mermaid
flowchart LR
  A["Solicitante registra su caso"] --> B["Nuevo"]
  B --> C["TIC clasifica y asigna"]
  C --> D["En curso"]
  D --> E["Pendiente del solicitante"]
  E -->|"El solicitante responde"| D
  D --> F["En espera externa"]
  F --> D
  D --> G["Resuelto con una solución"]
  G -->|"Confirmación"| H["Cerrado"]
  G -->|"El problema persiste"| B
  H -->|"Reapertura con motivo"| B
```

## Operación del prototipo

1. Un **solicitante** abre **Mis solicitudes**, indica área, categoría, impacto y urgencia y crea el ticket. La API calcula la prioridad inicial. El usuario puede ver sus casos, su historial y su conversación.
2. En **Tickets y reparaciones**, **Administración** y **Operación** pueden filtrar por categoría, estado y cola. Atienden primero los casos activos de mayor prioridad. En **Ver → Detalles → Clasificar y asignar** eligen responsable y pueden ajustar la clasificación. Al iniciar atención sin responsable, se asigna a quien realiza esa acción.
3. En **Conversación**, ambas partes reciben los mensajes en tiempo real. El servidor conserva la conversación en PostgreSQL, valida el permiso sobre el ticket y revalida la sesión de quienes reciben mensajes. Pedir información deja el caso pendiente del solicitante. Su siguiente mensaje reanuda la atención. La espera externa se reanuda desde el equipo TIC.
4. Al resolver, TIC registra la solución. El solicitante puede confirmarla para cerrar el caso o reabrirlo con un motivo. El personal TIC también puede registrar la confirmación y cerrar. Un ticket cerrado conserva una conversación de solo lectura hasta su reapertura.
5. **Consulta** conserva el acceso de lectura a los módulos internos y al historial de estados. El chat está disponible para los usuarios que atienden el caso y su solicitante.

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

Con `DEMO_DATA=true` y una clave de al menos 12 caracteres en `DEMO_ACCOUNT_PASSWORD`, `npm run db:seed` agrega las cuentas ficticias con contraseñas derivadas por scrypt. El seed conserva las cuentas y registros existentes.

- Solicitud: `solicitante1@example.test`, `solicitante2@example.test` y `solicitante3@example.test`.
- Administración: `admin.demo1@example.test` y `admin.demo2@example.test`.

Se agregan 20 equipos `TIC-PAG-001` a `TIC-PAG-020`, 20 tickets y 20 préstamos vinculados en el área TIC. Hay tickets en los seis estados y préstamos activos, vencidos y devueltos. Desde dos perfiles de navegador distintos inicia sesión como solicitante y como administrador para probar la misma conversación.

## Consultar PostgreSQL desde pgAdmin

En pgAdmin, usa **Servers → Register → Server**. En **General**, escribe un nombre como `Hospital TIC local`. En **Connection**, configura los valores de tu `DATABASE_URL`. En el prototipo de esta computadora son los siguientes:

| Campo | Valor |
| --- | --- |
| Host name/address | `127.0.0.1` |
| Port | `55432` |
| Maintenance database | `hospital_inventory` |
| Username | `hospital` |
| Password | Valor de `POSTGRES_PASSWORD` en el `.env` local |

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

El portal usa `GET/POST /api/portal/tickets` y el detalle, historial y estado bajo `/api/portal/tickets/:id`. TIC usa `/api/tickets` y su ruta `PATCH /api/tickets/:id/triage`. La conversación carga su historial con `GET /api/ticket-messages/:id` y usa Socket.IO en `/api/ticket-chat`. El proxy HTTPS del despliegue debe reenviar el upgrade de WebSocket y conservar la cabecera Host pública.
