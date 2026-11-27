# 02 · Base de datos

| Archivo | Función |
| --- | --- |
| `database/migrations/001_initial.sql` | Define usuarios, sesiones, áreas, bodegas, equipos, activos fijos, préstamos, tickets, costos y movimientos. Incluye restricciones e índices para proteger la integridad. |
| `database/migrations/002_list_indexes.sql` | Indexa la ordenación de inventario, tickets y movimientos, y la búsqueda de tickets por equipo. |
| `database/demo/01-base.sql` | Carga los cuatro equipos iniciales de TIC y ejemplos de sus operaciones. |
| `database/demo/02-escenarios.sql` | Agrega tres áreas, doce equipos y casos de préstamos vencidos, reparaciones, costos y stock bajo o agotado. |
| `database/database.mjs` | Ejecuta migraciones y datos iniciales en transacciones con un bloqueo compartido. Registra las migraciones aplicadas. El seed conserva usuarios y datos existentes. |
| `database/dev.mjs` | Arranca la instancia de desarrollo configurada y prepara su esquema y catálogos. |
| `database/admin.mjs` | Solicita nombre, correo, cédula y contraseña del primer administrador y lo asigna a TIC. |
| `database/package.json` | Declara dependencias y scripts de la capa de datos. |
| `backend/security/password.cjs` | Deriva y comprueba contraseñas con scrypt y sales individuales. Lo comparten el alta inicial y la API. |
| `backend/security/password.d.cts` | Declara los tipos de las funciones de contraseña para el backend. |

```mermaid
erDiagram
  AREA ||--o{ BODEGA : contiene
  AREA ||--o{ EQUIPO : administra
  ACTIVO_FIJO o|--o| EQUIPO : vincula
  EQUIPO ||--o{ PRESTAMO : registra
  EQUIPO ||--o{ HISTORIAL : conserva
  EQUIPO o|--o{ TICKET : motiva
  TICKET o|--o{ COSTO : justifica
  BODEGA ||--o{ EXISTENCIA : almacena
  SUMINISTRO ||--o{ EXISTENCIA : identifica
  EXISTENCIA ||--o{ MOVIMIENTO : registra
```

El área asociada a un préstamo, ticket, costo o evento se conserva como referencia histórica cuando el equipo cambia de área. Un área nueva puede definir sus propias bodegas. Administración gestiona las áreas y Consulta opera en el portal de su área asignada.

Para ampliar el modelo crea un archivo SQL numerado después de la última migración. Conserva las migraciones aplicadas.
