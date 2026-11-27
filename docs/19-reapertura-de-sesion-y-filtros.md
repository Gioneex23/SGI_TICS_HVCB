# 19 · Reapertura de sesión y filtros

El navegador puede conservar una cookie de sesión al restaurar pestañas. El formulario nativo de ingreso crea una autorización de apertura de un solo uso, válida por 90 segundos. La aplicación la consume en el servidor al cargar después del formulario. Si una pestaña reabierta presenta únicamente la cookie anterior, el servidor revoca esa sesión y muestra el acceso. La [etapa 20](20-menu-acciones-y-recarga.md) incorpora la continuidad de sesión durante una recarga de la misma pestaña.

Al abandonar la página, la aplicación intenta terminar el acceso de esa sesión. Si el navegador omite esa solicitud, la verificación de apertura aplica al volver. La cookie sigue siendo `HttpOnly`, y el gestor del navegador puede sugerir las credenciales en el formulario.

Los rangos de fechas aparecen en la misma barra que el resto de filtros de cada listado. El **Panel general** consulta los totales del hospital. Al crear un ticket de **Suministros**, ambos perfiles omiten el selector de categoría y la API registra **General** como valor inicial. **Soporte** conserva el selector de categoría.

## Archivos y scripts

| Archivo | Función |
| --- | --- |
| `database/migrations/013_browser_session_entry.sql` | Añade el vencimiento de la autorización inicial de las sesiones web. |
| `backend/src/auth.ts` | Genera y consume la autorización de apertura y vincula el cierre con la sesión que abrió la página. |
| `backend/src/ticket-chat.ts` | Mantiene el acceso por WebSocket sujeto a una sesión ya abierta. |
| `frontend/src/app.tsx` y `api.ts` | Validan la carga inicial o restaurada y envían el cierre al abandonar la página cuando el navegador lo permite. |
| `backend/src/tickets.ts`, `frontend/src/support.tsx` y `portal.tsx` | Permiten crear solicitudes de suministros sin seleccionar una categoría. |
| `frontend/src/inventory.tsx`, `loans.tsx`, `warehouse.tsx`, `costs.tsx`, `catalog.tsx`, `settings.tsx` y `styles.css` | Colocan las fechas en las barras de filtros y ajustan su alineación. |
| `frontend/src/dashboard.tsx` | Solicita los indicadores consolidados del hospital. |
| `backend/tests/integration.test.mjs` | Comprueba el acceso de un solo uso, la revocación de la cookie y la categoría predeterminada. |

`npm run db:up` aplica la migración. `npm run build` compila el backend y el frontend. `npm run test:integration` ejecuta la verificación en la base de pruebas.
