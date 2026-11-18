# 02 · Base de datos

| Archivo | Función |
| --- | --- |
| `db/migrations/001_initial.sql` | Define usuarios, sesiones, áreas, bodegas, equipos, activos fijos, préstamos, tickets, costos y movimientos. Incluye restricciones e índices para proteger la integridad. |
| `db/demo.sql` | Carga equipos, solicitudes, costos y suministros ficticios. Usa códigos reservados para la demostración. |
| `scripts/database.mjs` | Ejecuta migraciones y datos iniciales en transacciones con un bloqueo compartido. Registra las migraciones aplicadas. El seed conserva usuarios y datos existentes. |
| `scripts/password.cjs` | Deriva y comprueba contraseñas con scrypt y sales individuales. Lo comparten el seed y la API. |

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

El área asociada a un préstamo, ticket, costo o evento se conserva como referencia histórica cuando el equipo cambia de área. Un área nueva puede definir sus propias bodegas. Todos los roles habilitados para consultar datos pueden ver las áreas configuradas. Las autorizaciones departamentales requieren un mapeo de usuarios a áreas antes de un despliegue distribuido.

Para ampliar el modelo crea un archivo SQL numerado después de la última migración. Conserva las migraciones aplicadas.
