# 07 · Paginación y carga por sección

Los listados empiezan con 10 filas por página. El selector **Por página** permite elegir 10, 20, 30, 40 o 50. **Anterior** y **Siguiente** solicitan una sola página al servidor. Al cambiar el tamaño o un filtro, la lista vuelve a la primera página.

El selector de equipo al crear un ticket muestra hasta 10 coincidencias del área elegida. Escribe parte del código TIC, nombre o serie para encontrar otros equipos. Los desplegables de préstamos, costos, bodegas, áreas y activos fijos funcionan de la misma manera.

```mermaid
flowchart LR
  N["Abrir una sección"] --> M["Cargar su módulo de React"]
  M --> P["Solicitar la página y filtros actuales"]
  P --> D[("PostgreSQL: filtrar y devolver la página en el tamaño elegido")]
  S["Abrir un selector y escribir"] --> X["Buscar hasta 10 opciones"]
  D --> R["Mostrar resultados"]
  X --> R
```

| Archivo | Función |
| --- | --- |
| `backend/src/listing.ts` | Valida páginas, normaliza búsquedas y consulta filas y totales en una misma instantánea. |
| `database/migrations/002_list_indexes.sql` | Agrega índices de ordenación para equipos, tickets y movimientos de bodega. |
| `frontend/src/app.tsx` | Importa cada sección al abrirla y desmonta la sección anterior. |
| `frontend/src/api.ts` | Construye las consultas, cancela solicitudes obsoletas y mantiene una sola respuesta activa por listado. |
| `frontend/src/picker.tsx` | Busca opciones en la API al abrir un selector. Admite ratón y teclado. |
| `frontend/src/ui.tsx` | Muestra la tabla y los controles de paginación. |
| `backend/src/reports.ts` | Devuelve una vista previa paginada y transmite el CSV filtrado completo por bloques al solicitar la descarga. |

## Consultas

- Los listados responden con `items`, `page`, `pageSize` y `total`. En reportes, `rows` corresponde a las filas de la página y `columns` identifica los encabezados.
- `GET /api/assets?page=2&q=monitor` consulta la segunda página de resultados de inventario. El filtro de búsqueda se aplica antes de paginar.
- `GET /api/assets/options?purpose=ticket&area=1&q=monitor` devuelve hasta 10 equipos elegibles. Otros selectores usan sus propias rutas `/options`.
- `GET /api/reports/export?type=inventory&area=1` genera una descarga explícita. Cambiar de página en la vista previa no vuelve a generar el CSV.

La configuración local está en `.env`. `npm run db:up` genera el archivo si falta.
