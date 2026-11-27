# 14 · Eliminación confirmada y administración manual de cuentas

En **Configuración**, abre **Editar** en un área, una bodega o una cuenta. Selecciona **Eliminar**, escribe exactamente `confirmar` y pulsa **Eliminar definitivamente**. Puedes cancelar desde el cuadro de confirmación y seguir editando.

Las áreas y bodegas con registros vinculados requieren resolver esos vínculos antes de eliminarlas. Las cuentas referenciadas por tickets se conservan para proteger la autoría, la conversación y la asignación. También se conserva al menos un administrador. Al eliminar una cuenta, se revocan sus sesiones y los historiales de inventario, costos y movimientos de bodega muestran **Usuario eliminado** en su lugar.

**Por página** admite 10, 20, 30, 40 o 50 registros y empieza en 10.

## Cuentas y datos de prueba

El arranque crea el catálogo base y aplica las migraciones. En una instalación nueva, abre una terminal después de `npm run db:up` y ejecuta `npm run db:admin`. Escribe el nombre, correo, cédula y contraseña del primer administrador. Si ya hay un administrador, usa esa cuenta para crear otras en **Configuración → Usuarios**.

En la base local del prototipo se eliminaron 39 tickets de prueba, sus historiales, conversaciones y avisos, y cuatro cuentas de administración de ejemplo. Se conservaron los costos de los equipos. Cuatro costos quedaron desvinculados de los tickets eliminados y dos equipos volvieron a estar disponibles al retirar sus reparaciones de prueba. Se conservó la cuenta de administración que ya se había creado manualmente.

El `.env` local mantiene `DEMO_DATA=false`. Los escenarios ficticios se cargan solo mediante `npm run db:seed` con `DEMO_DATA=true`. El alta de cuentas es manual en todos los casos. La limpieza local se ejecutó una sola vez y queda fuera del arranque y de las migraciones.

## Archivos y scripts

| Archivo | Función |
| --- | --- |
| `frontend/src/settings.tsx` | Abre el cuadro de confirmación y actualiza la lista al eliminar un registro. |
| `frontend/src/api.ts`, `ui.tsx` y `styles.css` | Envían solicitudes de eliminación y presentan los controles compartidos del formulario y la paginación. |
| `backend/src/catalog.ts` y `backend/src/auth.ts` | Eliminan áreas, bodegas y cuentas con permisos de administración. |
| `backend/src/validation.ts` y `backend/src/main.ts` | Validan la confirmación y devuelven un mensaje cuando un vínculo impide el borrado. |
| `backend/src/listing.ts` | Acepta el nuevo tamaño de 20 registros para la página solicitada. |
| `database/migrations/009_inventory_audit_after_user_deletion.sql` | Conserva los historiales y costos cuando se elimina la cuenta de quien los registró. |
| `backend/src/inventory.ts`, `support.ts`, `warehouse.ts` y `reports.ts` | Mantienen visibles los historiales y costos después de que se elimina su autor. |
| `database/admin.mjs` y los dos archivos `package.json` de la raíz y de `database/` | Exponen `npm run db:admin` para el alta manual y ocultan la contraseña durante la escritura. |
| `database/database.mjs`, `dev.mjs` y `demo/03-paginacion.sql` | Separan el arranque normal de la carga explícita de escenarios y usan una cuenta existente si se solicita el seed. |
| `backend/tests/integration.test.mjs` | Comprueba permisos, confirmaciones, vínculos, paginación de 20 y creación manual con PostgreSQL. |
