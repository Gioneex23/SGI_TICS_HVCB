# 30 · Oficios de movimiento y avisos de ingreso

El mensaje de credenciales incorrectas se muestra tras el intento que lo genera. Una vez leído el resultado, la pantalla retira el parámetro temporal de la URL. Al volver con **Atrás**, el formulario queda disponible para un nuevo intento.

## Generación del oficio

- **Bodega → Movimientos** abre el oficio al registrar una entrada o una salida. El alta de un suministro con saldo inicial abre el oficio de esa entrada. **Ver oficio** permite volver a imprimir desde el listado de movimientos.
- **Control → Préstamos** abre el oficio de salida al registrar el préstamo y el oficio de devolución al registrar la entrega de regreso. Los dos quedan disponibles desde **Ver** en el préstamo, según corresponda.

El oficio incluye la referencia del registro, la fecha, el bien, el área, el motivo u observación y las firmas de entrega y recepción. La vista se abre después de que el servidor confirme el movimiento. **Imprimir oficio** permite imprimir o guardar como PDF desde el navegador. Los nombres de los equipos, bodegas y suministros se leen del catálogo al abrir el oficio.

| Archivo | Función |
| --- | --- |
| `frontend/src/login.tsx` | Consume el resultado temporal del formulario y descarta el aviso cuando se restaura una página. |
| `frontend/src/movement-slip.tsx` y `styles.css` | Arman el oficio y presentan solo su contenido al imprimir. |
| `frontend/src/warehouse.tsx` y `loans.tsx` | Abren el oficio tras el guardado y permiten reimprimirlo. |
| `frontend/src/ui.tsx` y `api.ts` | Entregan al formulario la respuesta del guardado y describen la unidad de los movimientos. |
| `backend/src/warehouse.ts` y `inventory.ts` | Consultan los datos del movimiento y del préstamo mediante su identificador. |
| `backend/tests/integration.test.mjs` | Comprueba los datos persistidos y los permisos de las consultas. |

`npm run build` compila el cambio. `npm run test:integration` comprueba los movimientos y la consulta de los datos en PostgreSQL.
