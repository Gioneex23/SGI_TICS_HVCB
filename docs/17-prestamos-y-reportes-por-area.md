# 17 · Responsables de préstamos y reportes por área

En **Préstamos → Nuevo préstamo**, selecciona el equipo disponible, el área receptora y la persona que recibe. El desplegable de responsables busca entre las cuentas registradas en el área elegida. Si cambias el área, vuelve a seleccionar la persona responsable. En **Entregado por TIC** aparece al inicio tu cuenta y puedes seleccionar a otro administrador de TIC.

El préstamo conserva el área receptora y los nombres seleccionados al entregarlo. El equipo mantiene su área en Inventario. El historial de ese equipo identifica qué cuenta registró el préstamo y a quién se indicó como responsable de entregarlo. Los préstamos anteriores conservan los datos originales y muestran **Sin registrar** en el detalle si falta la persona que entregó.

En **Reportes**, el filtro **Área** está junto al tipo de reporte y se conserva al cambiar de tipo. Funciona en inventario, préstamos, tickets, costos, historial de equipos, existencias y movimientos. La vista previa y la descarga CSV usan el mismo filtro. En préstamos se consulta el área receptora registrada. Para consultar el total del hospital, quita la selección de área.

## Archivos y scripts

| Archivo | Función |
| --- | --- |
| `database/migrations/012_loan_participants.sql` | Agrega vínculos con las cuentas que reciben y entregan y guarda el nombre de TIC para conservarlo en el historial. |
| `backend/src/inventory.ts` | Busca responsables por área, valida quién puede recibir y entregar y registra el préstamo en una transacción. |
| `backend/src/reports.ts` | Incluye el receptor y la persona que entrega en el reporte de préstamos. Reutiliza la consulta por área en la vista previa y el CSV. |
| `frontend/src/loans.tsx` y `api.ts` | Presentan los desplegables y los datos de las personas en el listado y el detalle. |
| `frontend/src/reports.tsx`, `app.tsx` y `styles.css` | Ubican el filtro de área dentro de Reportes y lo pasan a la consulta y la descarga. |
| `backend/tests/integration.test.mjs` | Comprueba los responsables válidos, el área receptora, el préstamo concurrente y el filtrado de los siete reportes y sus CSV. |

`npm run dev` o `npm run db:up` aplican la migración. `npm run test:integration` ejecuta las pruebas contra la base PostgreSQL de prueba indicada en `TEST_DATABASE_URL`.
