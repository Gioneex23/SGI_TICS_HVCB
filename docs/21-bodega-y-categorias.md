# 21 · Bodega y categorías de equipos

En **Gestión → Bodega**, la vista **Equipos** muestra los equipos almacenados y ofrece cuatro botones debajo de la navegación principal.

| Botón | Ejemplos de categorías del inventario |
| --- | --- |
| Computadoras | Computador, Portátil, Laptop, PC |
| Red | Redes, Router, Switch, Punto de acceso |
| Videovigilancia | Cámara, CCTV, DVR, NVR |
| Impresoras | Impresora, Impresión, Multifunción |

Al pulsar **Equipos** o volver a pulsar la categoría seleccionada, se muestra el listado general. Los equipos con otras categorías se consultan en ese listado. La búsqueda, el área, las fechas y la paginación se pueden combinar con cada categoría. La aplicación solicita solamente la página de la vista seleccionada.

**Suministros** y **Movimientos** se consultan en la misma pantalla. Se muestra el área asociada a cada registro. Las ubicaciones existentes siguen respaldando las asignaciones, los saldos y el historial. En los formularios de suministros, una ubicación única se selecciona automáticamente. Si hay varias ubicaciones configuradas, se puede elegir la que corresponde al registro.

La [etapa 22](22-registro-de-equipos-y-computadoras.md) incorpora el registro desde **Bodega**, la ficha de computadoras y el nuevo orden de las vistas.

## Archivos y comandos

| Archivo | Función |
| --- | --- |
| `frontend/src/app.tsx` | Muestra Bodega en Gestión y conserva el enlace existente `#bodegas`. |
| `frontend/src/warehouse.tsx` | Presenta las tres vistas, las cuatro categorías de Equipos y los formularios de suministros. |
| `frontend/src/styles.css` | Coloca las categorías de equipos en una fila debajo de las vistas principales. |
| `frontend/src/api.ts` | Describe el nombre del área que llega en cada movimiento. |
| `backend/src/inventory.ts` | Filtra los equipos por la categoría registrada antes de contar y paginar. |
| `backend/src/listing.ts` | Comparte la normalización de mayúsculas y acentos entre la clasificación y la búsqueda. |
| `backend/src/warehouse.ts` | Devuelve el área asociada a cada movimiento de suministros. |
| `backend/tests/integration.test.mjs` | Comprueba los cuatro grupos, la exclusión de equipos sin ubicación y el área en movimientos. |

`npm run build` compila el backend y el frontend. `npm run test:integration` verifica el filtrado y los movimientos en una base de pruebas.
