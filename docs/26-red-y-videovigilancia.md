# 26 · Fichas de Red y Videovigilancia

El encabezado muestra **Hospital Provincial Dr. Verdi Cevallos Balda** junto al emblema del MSP.

En **Bodega → Equipos → Red**, el alta pide tipo, marca, modelo, cantidad de puertos, estado físico, serie y código MSP. **Ubicación** y **Observaciones** son opcionales. El estado físico de la ficha y el estado operativo del inventario se registran de forma independiente.

En **Bodega → Equipos → Videovigilancia**, el registro representa el sistema de cámaras. La ficha principal requiere cantidad de cámaras, estado operativo del sistema, tipo de salida, marcas y modelos. **Ubicación de cámaras** permite describir las áreas, aunque las referencias de origen las mostraban en la sección del grabador. **Grabación** describe si el sistema archiva el video y permite añadir la marca y el modelo del grabador al elegir **Sí**. La ubicación y la grabación son opcionales. El alta de un sistema ya indica que existe videovigilancia.

Ambas fichas generan un código TIC y se consultan desde **Inventario → Ficha**. El catálogo general sigue mostrando los registros existentes. Cada listado indica si existe una ficha y la aplicación solicita sus datos cuando el usuario abre **Ficha**.

| Archivo | Función |
| --- | --- |
| `frontend/src/app.tsx` y `styles.css` | Colocan el nombre del hospital junto al emblema y ajustan el encabezado al ancho disponible. |
| `frontend/src/warehouse.tsx` y `equipment-profile.tsx` | Abren el formulario por categoría y organizan sus campos en pestañas. |
| `frontend/src/api.ts` e `inventory.tsx` | Identifican los equipos con ficha y permiten consultarla. |
| `backend/src/equipment-profiles.ts` | Valida los campos, las cantidades enteras y la información de Grabación. |
| `backend/src/inventory.ts` | Genera el código TIC, guarda el equipo y expone su ficha. |
| `database/migrations/017_network_and_surveillance_profiles.sql` | Añade las dos fichas a PostgreSQL. |
| `backend/tests/integration.test.mjs` | Comprueba los registros, los permisos y la consulta de fichas. |

`npm run db:up` aplica la migración. `npm run build` compila la aplicación y `npm run test:integration` verifica el flujo con PostgreSQL.
