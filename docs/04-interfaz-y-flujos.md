# 04 · Interfaz y flujos del hospital

| Archivo en `frontend/src/` | Función |
| --- | --- |
| `main.tsx` | Monta React y carga los estilos. |
| `app.tsx` | Gestiona la sesión, navegación, área de trabajo y avisos de confirmación. |
| `api.ts` | Centraliza las solicitudes, tipos de respuesta, paginación y estados de carga. |
| `context.ts` | Comparte el usuario, el filtro y el catálogo de áreas y bodegas entre pantallas. |
| `format.ts` | Da formato a fechas, moneda y estados. |
| `ui.tsx` | Proporciona controles de formulario, ventanas, tablas paginadas e historial. |
| `dashboard.tsx` | Muestra indicadores, distribución del inventario, alertas y tickets recientes. |
| `inventory.tsx` | Implementa alta, edición, historial y baja de equipos. |
| `loans.tsx` | Registra préstamos y devoluciones. |
| `support.tsx` | Implementa alta y seguimiento de tickets y reparaciones. |
| `portal.tsx` | Muestra exclusivamente las solicitudes propias y permite crear tickets. |
| `ticket-detail.tsx` | Presenta clasificación, asignación, estados, plazos e historial de cada ticket. |
| `ticket-thread.tsx` | Conecta la conversación por WebSocket y pagina sus mensajes. |
| `costs.tsx` | Registra y consulta gastos de equipos. |
| `warehouse.tsx` | Muestra equipos almacenados, suministros, existencias y movimientos. |
| `catalog.tsx` | Implementa el catálogo patrimonial y su importación CSV. |
| `settings.tsx` | Administra áreas, bodegas y usuarios. |
| `picker.tsx` | Muestra hasta diez opciones por búsqueda en los selectores. |
| `reports.tsx` | Permite elegir el informe, previsualizarlo y exportarlo a CSV. |
| `styles.css` | Define estilos y adaptación a pantallas pequeñas. |

## Antes de operar

En **Configuración**, crea las áreas y bodegas que corresponden al piloto. Administración registra movimientos y puede cambiar de área o consultar el conjunto con el selector superior. Consulta usa **Mis solicitudes** y **Notificaciones** desde su área asignada.

## Préstamo y devolución

```mermaid
flowchart LR
  A["Equipo disponible"] --> B["Registrar área, quién recibe y quién entrega"]
  B --> C["Equipo prestado"]
  C --> D["Registrar devolución"]
  D --> A
  B -.-> H["Historial del equipo"]
  D -.-> H
```

Desde **Inventario** abre **Historial** en la fila de un equipo para ver quién registró cada evento y cuándo. En **Préstamos** aparecen los préstamos activos, vencidos y devueltos.

## Solicitud y reparación

```mermaid
flowchart LR
  A["Crear ticket abierto"] --> B["Iniciar atención"]
  B --> C["En curso"]
  C --> D["Registrar solución"]
  D --> E["Ticket resuelto"]
  B -. "Para reparación" .-> F["Equipo en reparación"]
  D -. "Para reparación" .-> G["Equipo disponible de nuevo"]
  F --> H["Registrar costos de repuestos o mano de obra"]
```

El panel indica cuántos tickets están pendientes o resueltos. Una reparación requiere vincular un equipo. Un costo puede registrarse desde **Costos** con o sin un ticket relacionado.

## Bodega y Activos Fijos

En **Bodegas → Suministros**, registra un producto y define el mínimo para la bodega. Cada entrada suma existencias y cada salida las descuenta. En **Movimientos** se puede consultar el saldo de cada operación. Para cambiar de bodega un equipo disponible, edita su ubicación en **Inventario**.

En **Activos Fijos**, carga un CSV UTF-8 con las columnas `codigo,nombre` o ingresa un registro manual. Ejemplo:

```csv
codigo,nombre
AF-EJEMPLO-01,Impresora de ejemplo
```

Después elige el código patrimonial al registrar o editar un equipo. Cada activo fijo se vincula con un equipo TIC como máximo. La importación actualiza nombres por código y conserva los vínculos existentes. El intercambio con el catálogo institucional se realiza con archivos CSV.

## Reportes

Escoge el tipo de reporte y, en el mismo panel, selecciona un área o deja **Todas las áreas**. La selección se mantiene al cambiar de tipo. La vista previa y el CSV aplican el mismo filtro. Inventario y existencias reflejan el estado actual. Los períodos de préstamos y tickets se aplican según su fecha de salida o creación.
