# 23 · Ficha de impresoras y navegación horizontal

En **Bodega → Equipos**, las opciones de la tarjeta se muestran en una fila horizontal. Los formularios de **Computadoras** e **Impresoras** organizan sus secciones en [pestañas de registro](24-pestanas-del-registro-de-equipos.md). Los datos ingresados se conservan al cambiar de opción.

En **Bodega → Suministros** están las acciones de alta y configuración de existencias. **Registrar movimiento** está en **Bodega → Movimientos**.

## Información de la impresora

La información principal es obligatoria. Incluye marca, modelo, tipo de impresora, tipo de tinta, estado del equipo, número de serie, código de Activos Fijos MSP, financiamiento, orden de compra, fecha de compra, fecha final de garantía y proveedor. **Responsable** y **Observaciones** son opcionales.

El estado físico se registra en la ficha. El estado operativo del inventario empieza como **Disponible**. El código TIC se genera al guardar. En **Inventario → Ficha** se consultan los datos de la impresora.

## Archivos y comandos

| Archivo | Función |
| --- | --- |
| `frontend/src/warehouse.tsx` | Coloca el registro de movimientos en su vista y abre la ficha de impresora según la categoría. |
| `frontend/src/equipment-profile.tsx` | Comparte la navegación horizontal, los formularios y la consulta de fichas. |
| `frontend/src/inventory.tsx` y `frontend/src/api.ts` | Identifican los registros con ficha y ofrecen su consulta. |
| `frontend/src/styles.css` | Mantiene las opciones en una sola fila y permite el desplazamiento horizontal. |
| `backend/src/equipment-profiles.ts` | Valida los campos obligatorios y opcionales de ambas fichas. |
| `backend/src/inventory.ts` | Guarda y consulta la ficha de impresora. |
| `database/migrations/016_printer_profile.sql` | Añade la ficha de impresora a PostgreSQL. |
| `backend/tests/integration.test.mjs` | Verifica la validación, los datos opcionales, los permisos y la consulta de fichas. |

`npm run db:up` aplica la migración. `npm run build` compila el proyecto y `npm run test:integration` verifica el registro con PostgreSQL.
