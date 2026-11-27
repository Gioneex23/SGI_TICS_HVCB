# 18 · Colas de tickets, avisos y filtros de área

Administración tiene **Tickets de soporte** y **Tickets de suministros** en el menú. Las reparaciones están en la cola de Soporte. Ambas colas ofrecen los mismos filtros y flujo de atención. **Crear ticket** aparece a la derecha del encabezado y abre el formulario del tipo correspondiente. Consulta conserva su entrada **Mis solicitudes** para registrar ambos tipos.

Administración y Consulta reciben el aviso **Novedades de tickets** cuando el sistema detecta notificaciones nuevas durante la sesión. Si llegan varias entre consultas, se agrupan en un aviso. **Ver notificaciones** abre la bandeja. Cerrar el aviso deja los elementos disponibles en la bandeja. La aplicación revisa cada 15 segundos mientras la pestaña está visible. Los avisos que ya estaban al iniciar sesión se pueden consultar en la bandeja.

En **Inventario**, **Préstamos**, ambas colas de **Tickets** y **Bodegas**, el selector **Área de trabajo** está en la barra de filtros del contenido, junto al rango de fechas. Cambiar de área conserva los demás filtros vigentes y vuelve a la primera página de resultados. En Bodegas también se retira la bodega seleccionada para poder elegir una de la nueva área. **Panel general** muestra el consolidado del hospital.

## Archivos y scripts

| Archivo | Función |
| --- | --- |
| `frontend/src/app.tsx` y `styles.css` | Definen las dos entradas del menú, comparten la posición de las acciones del encabezado y muestran el aviso de notificaciones nuevas. |
| `frontend/src/support.tsx` | Reutiliza la lista y el formulario de tickets con el tipo asignado a cada cola. |
| `frontend/src/context.ts` y `picker.tsx` | Comparten el filtro por área entre secciones. |
| `frontend/src/dashboard.tsx`, `inventory.tsx`, `loans.tsx` y `warehouse.tsx` | Ubican el filtro junto a los demás controles de consulta y enlazan las dos colas desde el panel. |
| `backend/src/notifications.ts` | Devuelve el contador y detecta novedades posteriores al identificador enviado por el navegador, con los permisos de la bandeja. |
| `backend/tests/integration.test.mjs` | Comprueba que se detecten avisos nuevos aunque el total permanezca igual y que una asignación llegue al solicitante. |

`npm run build` compila ambos módulos. `npm run test:integration` verifica las notificaciones en la base de pruebas indicada en `TEST_DATABASE_URL`.
