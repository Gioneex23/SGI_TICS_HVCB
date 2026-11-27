# 13 · Edición, paginación y avisos de asignación

## Configuración

Las tablas de **Áreas**, **Bodegas** y **Usuarios** ofrecen **Editar** en cada fila. El formulario abre con los datos actuales. Se puede cambiar el código y nombre del área. En las bodegas se puede cambiar el nombre. Para cambiar el área o el tipo, la bodega debe estar libre de equipos y registros de existencias. En Usuarios se puede cambiar el nombre, correo, perfil y área de un solicitante. La nueva contraseña es opcional. Los solicitantes antiguos que carecen de área se pueden editar y asignar más adelante.

Si cambia el perfil o la contraseña, la cuenta debe volver a iniciar sesión. Para dejar un perfil de soporte hay que reasignar sus tickets activos. El sistema conserva al menos una cuenta de administración.

El arranque registra si ya se cargó el catálogo base para conservar las ediciones de Configuración. `npm run db:seed` carga escenarios cuando se ejecuta de forma explícita con `DEMO_DATA=true`.

## Listados y avisos

Cada lista paginada empieza con **10** registros. El selector inferior permite elegir **20**, **30**, **40** o **50** y regresar a **10**. La UI consulta solo la página actual. Cambiar el tamaño o un filtro vuelve a la primera página.

En **Tickets de soporte** y **Tickets de suministros**, los filtros **Estado** y **Prioridad** son combinables. Con cualquiera de esos filtros, se muestran primero los tickets de mayor antigüedad. Si dos llegan con la misma fecha y hora, se ordenan por número de ticket.

Al guardar una clasificación con responsable, el autor de la solicitud recibe **Ticket clasificado y asignado** con el nombre de la persona asignada. Los cambios reales de clasificación o asignación generan el aviso correspondiente. Guardar los mismos valores conserva un solo aviso.

## Archivos y scripts

| Archivo | Función |
| --- | --- |
| `frontend/src/settings.tsx` | Reutiliza el formulario de Configuración para crear o editar registros. |
| `backend/src/catalog.ts` y `backend/src/auth.ts` | Aplican las ediciones con permisos de administración y conservan vínculos y sesiones consistentes. |
| `frontend/src/api.ts`, `ui.tsx` y `styles.css` | Envían el tamaño elegido y muestran el selector compartido en tablas, tarjetas, el historial de equipos y reportes. |
| `backend/src/listing.ts` | Valida los tamaños permitidos y consulta una página en PostgreSQL. |
| `backend/src/inventory.ts`, `support.ts` y `warehouse.ts` | Aplican la paginación a inventario, historial de equipos, préstamos, costos, suministros y movimientos. |
| `frontend/src/inventory.tsx`, `loans.tsx`, `costs.tsx`, `catalog.tsx` y `warehouse.tsx` | Integran el selector inferior en los listados operativos y de catálogo. |
| `frontend/src/portal.tsx` | Aplica el tamaño elegido al listado de solicitudes. |
| `backend/src/reports.ts` y `frontend/src/reports.tsx` | Aplican el tamaño a la vista previa de reportes. |
| `backend/src/tickets.ts` y `frontend/src/support.tsx` | Filtran tickets por prioridad, aplican el orden de llegada y registran los avisos al clasificar y asignar. |
| `database/migrations/007_ticket_assignment_notifications.sql`, `backend/src/notifications.ts` y `frontend/src/notifications.tsx` | Identifican el responsable del aviso y muestran el evento al autor de la solicitud. |
| `database/migrations/008_startup_seed_state.sql`, `database/database.mjs` y `database/dev.mjs` | Registran la carga inicial y permiten arrancar sin volver a insertar datos de ejemplo. |
| `backend/tests/integration.test.mjs` | Comprueba edición, permisos, paginación, orden y privacidad de los avisos. |

`npm run db:migrate` aplica los cambios de esquema con PostgreSQL activo. `npm run dev` aplica las migraciones y levanta el proyecto.
