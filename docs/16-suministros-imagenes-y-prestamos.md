# 16 · Suministros, imágenes y vencimiento de préstamos

## Solicitudes a TIC

En **Mis solicitudes**, elige **Soporte** para una falla técnica o **Suministros** para solicitar un cambio o recarga de un consumible. Administración usa **Crear ticket** desde la cola del tipo que quiere registrar. Las reparaciones existentes aparecen dentro de **Soporte** y conservan su relación con el equipo y su flujo de mantenimiento. Una solicitud de Suministros sigue la misma atención que un ticket y la salida de existencias se registra desde Bodegas.

El formulario admite una imagen opcional en JPG, PNG o WebP de hasta 2 MB. Se guarda con la solicitud en PostgreSQL. Solo Administración y el autor con acceso al ticket pueden abrirla desde **Detalles**. El historial y la conversación se cargan completos al abrir sus pestañas.

```mermaid
flowchart LR
  A["Crear solicitud a TIC"] --> B{"¿Qué se necesita?"}
  B --> C["Soporte técnico"]
  B --> D["Cambio o recarga de un suministro"]
  C --> E["Adjuntar una imagen opcional"]
  D --> E
  E --> F["TIC recibe, asigna y atiende el ticket"]
```

## Préstamos y costos

Cuando una devolución pendiente vence ese día, Administración ve un aviso dentro de la aplicación. El aviso aparece una vez por día por sesión abierta. Resume hasta cinco préstamos del día y permite abrir **Préstamos**, donde el filtro **Vence hoy** muestra todos los pendientes de la fecha en la zona horaria de Ecuador continental.

En **Costos → Registrar costo**, elige el equipo y, si corresponde, busca un ticket por asunto o número. Los selectores son independientes. El equipo sigue siendo obligatorio y determina el área del costo. El ticket es opcional y puede pertenecer a otro equipo o carecer de uno.

## Archivos y scripts

| Archivo | Función |
| --- | --- |
| `database/migrations/011_ticket_supplies_images_and_loan_due.sql` | Agrega el tipo Suministros, reserva una imagen por ticket e indexa las fechas de devolución pendientes. |
| `backend/src/ticket-image.ts` y `main.ts` | Limitan las cargas a un archivo de imagen, validan formato y tamaño y habilitan el formulario de carga en las dos rutas de alta. |
| `backend/src/tickets.ts` | Clasifica y filtra ambos tipos, guarda la imagen con el alta y controla su acceso. También devuelve el historial completo y permite buscar tickets sin equipo para Costos. |
| `backend/src/ticket-chat.ts` | Devuelve toda la conversación y sigue transmitiendo los mensajes nuevos por WebSocket. |
| `backend/src/support.ts` y `frontend/src/costs.tsx` | Registran el equipo y el ticket como referencias independientes. |
| `backend/src/inventory.ts`, `frontend/src/loan-due-alert.tsx` y `loans.tsx` | Consultan los préstamos que vencen hoy, presentan el aviso y permiten filtrar esa fecha. |
| `frontend/src/app.tsx` | Activa el aviso de préstamos en la sesión de Administración. |
| `frontend/src/ticket-create-fields.tsx`, `portal.tsx`, `support.tsx` y `api.ts` | Comparten los controles de tipo e imagen e integran el envío y los filtros en ambos portales. |
| `frontend/src/ticket-detail.tsx` y `ticket-thread.tsx` | Muestran el adjunto y las pestañas de historial y conversación sin paginación. |
| `backend/src/reports.ts`, `frontend/src/dashboard.tsx`, `format.ts` y `styles.css` | Presentan los nombres de los tipos, las marcas de vencimiento y los estilos del aviso y del adjunto. |
| `backend/tests/integration.test.mjs` | Verifica el vencimiento, la asociación independiente de costos, la carga y privacidad de la imagen y más de diez entradas en el historial y chat. |

`npm run dev` o `npm run db:up` aplican la migración. `npm run build` compila el frontend y el backend. `npm run test:integration` ejecuta la prueba con la base definida en `TEST_DATABASE_URL`.
