# 22 · Registro por categoría y ficha de computadoras

**Gestión → Bodega** abre en Movimientos. Las vistas siguen el orden **Movimientos**, **Equipos** y **Suministros**. Al abrir Equipos, una tarjeta separada presenta las cuatro categorías con una transición breve. El botón de registro dentro de la tarjeta corresponde a la categoría seleccionada.

El formulario de **Computadoras** requiere marca, modelo, tipo, tamaño del disco, memoria RAM, serie, código de Activos Fijos MSP, financiamiento, orden de compra, fecha de compra, fecha final de garantía y proveedor. Responsable, procesador, red, estado físico, sistema operativo, ofimática, monitor y periféricos se pueden completar de forma opcional.

El código TIC de la computadora se genera al guardar y el nombre se arma con marca y modelo. El código patrimonial informado se guarda en la ficha. **Impresoras** cuenta con una [ficha propia desde la etapa 23](23-ficha-de-impresoras.md). **Red** y **Videovigilancia** cuentan con sus [fichas desde la etapa 26](26-red-y-videovigilancia.md).

El registro usa la ubicación de equipos del área filtrada o la de TIC cuando se consultan todas las áreas. Si hay varias ubicaciones de TIC, se prioriza la ubicación inicial **Bodega de equipos TIC** cuando está configurada. Una ubicación ausente o ambigua se informa antes de guardar.

**Inventario** es una vista de consulta. El historial está disponible en cada fila y **Ficha** abre la información completa de las computadoras registradas con el nuevo formulario.

## Archivos y comandos

| Archivo | Función |
| --- | --- |
| `frontend/src/warehouse.tsx` | Ordena las vistas, presenta la tarjeta de categorías y abre el formulario correspondiente. |
| `frontend/src/equipment-profile.tsx` | Renderiza el formulario y la consulta de la ficha. |
| `frontend/src/inventory.tsx`, `app.tsx` y `api.ts` | Presentan la vista de consulta y solicitan la ficha solo cuando se abre. |
| `frontend/src/styles.css` | Separa la tarjeta y aplica la animación según la preferencia de movimiento del navegador. |
| `backend/src/equipment-profiles.ts` | Valida los campos iniciales y opcionales. |
| `backend/src/inventory.ts` | Registra el alta y el evento de historial en una transacción y expone la ficha para consulta. |
| `database/migrations/015_computer_profile.sql` | Añade la ficha opcional a los equipos en PostgreSQL. |
| `backend/tests/integration.test.mjs` | Verifica las altas, los permisos y la consulta de fichas. |

`npm run db:up` aplica la migración. `npm run build` compila la aplicación y `npm run test:integration` verifica el flujo con PostgreSQL.
