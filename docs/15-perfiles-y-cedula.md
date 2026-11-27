# 15 · Perfiles de acceso y cédula

| Perfil | Área | Acceso |
| --- | --- | --- |
| Administración | TIC, asignada al guardar la cuenta | Todos los módulos internos, Configuración y Notificaciones. |
| Consulta | Área elegida al crear la cuenta | Mis solicitudes y Notificaciones. Puede crear tickets en su área, revisar su estado y conversar con TIC en sus propias solicitudes. |

En **Configuración → Usuarios → Nuevo usuario**, registra el nombre, la cédula de 10 dígitos, el correo, el perfil y la contraseña. La cédula debe ser única y conserva los ceros iniciales. La tabla de usuarios permite buscar por cédula. Para iniciar sesión se usa el correo y la contraseña. En una instalación vacía, `npm run db:admin` también pide la cédula y asigna TIC.

La cédula es el identificador de la persona en Configuración. La clave interna conserva los vínculos con tickets, sesiones e historiales. Los endpoints de sesión, tickets y conversaciones omiten la cédula.

## Cuentas existentes

Los administradores anteriores pasan a TIC. Los perfiles anteriores de Operación, Consulta y Solicitante pasan a Consulta y conservan el área que ya tenían. Las cuentas antiguas que carecen de área podrán crear tickets después de que Administración se la asigne. Las cédulas antiguas aparecen como **Por registrar** hasta que un administrador las ingresa.

La migración invalida las sesiones anteriores para aplicar los permisos desde el siguiente inicio de sesión. Las asignaciones activas que apuntaban a perfiles retirados quedan disponibles para reasignación. Los tickets resueltos o cerrados conservan su responsable histórico.

## Archivos y scripts

| Archivo | Función |
| --- | --- |
| `database/migrations/010_user_profiles_and_cedula.sql` | Identifica el área de TIC, migra perfiles y agrega la restricción de unicidad de cédula. Se aplica con `npm run db:up` o `npm run db:migrate`. |
| `database/database.mjs` y `database/admin.mjs` | Usan el área de TIC para preparar el catálogo y dar de alta al primer administrador. |
| `backend/src/auth.ts`, `validation.ts`, `main.ts` y `catalog.ts` | Aplican los permisos, validan cédulas, informan los duplicados y protegen el área de TIC. |
| `backend/src/tickets.ts`, `ticket-chat.ts` y `notifications.ts` | Conservan el alcance de cada perfil para solicitudes, responsables, conversaciones y avisos. |
| `backend/src/inventory.ts`, `support.ts` y `warehouse.ts` | Reservan las operaciones internas de inventario, costos y suministros para Administración. |
| `frontend/src/settings.tsx`, `api.ts` y `format.ts` | Presentan el alta, la edición y la búsqueda por cédula con los dos perfiles. |
| `frontend/src/app.tsx`, `context.ts`, `inventory.tsx`, `catalog.tsx`, `notifications.tsx` y `ticket-detail.tsx` | Ajustan la navegación y los controles disponibles al perfil de la sesión. |
| `backend/tests/integration.test.mjs` | Verifica la migración, la asignación automática a TIC, la unicidad de cédula y los permisos del portal. |
