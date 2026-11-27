# 20 · Menú lateral, acciones de página y recarga de sesión

## Navegación

| Grupo desplegable | Apartados |
| --- | --- |
| Gestión | Inventario, Bodegas y Activos Fijos |
| Tickets | Tickets de soporte y Tickets de suministros |
| Control | Préstamos, Costos y Reportes |
| Configuración | Áreas, Bodegas y Usuarios |

La [etapa 25](25-identidad-msp-y-navegacion.md) traslada los grupos a la barra superior. Los enlaces de Configuración y sus pestañas internas llevan a las mismas vistas. En Consulta están disponibles Mis solicitudes y Notificaciones.

## Encabezados y filtros

Las acciones para crear registros aparecen a la derecha del título de la página. En Bodegas, las acciones disponibles siguen la vista activa. La barra de Costos agrupa el área con el tipo de costo, la búsqueda y el rango de fechas. En los rangos de fechas se muestran **Desde** y **Hasta**, y cada campo conserva un nombre accesible que identifica qué fecha filtra.

## Sesión web

La primera carga tras ingresar consume la autorización inicial. Al salir de la página, se solicita suspender de inmediato el acceso de esa sesión a la API y al chat. Una recarga de la misma pestaña puede revalidarla durante 60 segundos mediante un comprobante de un solo uso. El servidor emite una nueva cookie `HttpOnly` y mantiene la fecha de caducidad original. Si el navegador interrumpe el aviso de salida y restaura la cookie, la reapertura pide ingresar de nuevo.

## Archivos y scripts

| Archivo | Función |
| --- | --- |
| `database/migrations/014_browser_session_departure.sql` | Guarda cuándo se interrumpió el acceso para limitar el plazo de revalidación. |
| `frontend/src/app.tsx` | Define los grupos, rutas, encabezados y verificación inicial de acceso. |
| `frontend/src/browser-session.ts` | Solicita la suspensión al salir y utiliza el comprobante únicamente al detectar una recarga. |
| `backend/src/auth.ts` | Suspende el acceso al salir, valida el comprobante y renueva la cookie al recargar. |
| `frontend/src/context.ts` y `ui.tsx` | Comparten el destino de las acciones de encabezado y el control de rango de fechas. |
| `frontend/src/inventory.tsx`, `loans.tsx`, `warehouse.tsx`, `catalog.tsx`, `portal.tsx` y `settings.tsx` | Colocan las acciones de alta en el encabezado. Configuración también enlaza sus tres secciones. |
| `frontend/src/costs.tsx` | Coloca el alta en el encabezado y el área en la barra de filtros. |
| `frontend/src/styles.css` | Define la presentación del menú desplegable y la alineación de las acciones. |
| `backend/tests/integration.test.mjs` | Comprueba la rotación de la cookie al recargar y el rechazo de cookies restauradas. |

`npm run db:up` aplica la migración. `npm run build` compila el proyecto. `npm run test:integration` verifica el flujo de sesión contra PostgreSQL en una base de pruebas separada.
