# Inventario TIC del Hospital Verdi Cevallos

Aplicación web en español para administrar equipos, préstamos, soporte técnico, costos y bodegas del hospital. Usa **React con Vite**, **NestJS** y **PostgreSQL 17**.

| Módulo | Operación |
| --- | --- |
| Inventario | Alta, edición, traslados, bajas e historial de equipos, con vínculo patrimonial por código. |
| Préstamos | Registro de entrega y devolución, fecha de vencimiento y seguimiento. |
| Soporte | Tickets generales y de reparación con prioridad, estados, solución e historial. |
| Panel | Indicadores de inventario, equipos en reparación, tickets, alertas de stock y gasto mensual. |
| Costos | Registro de reparaciones, cambios y otros gastos en USD por equipo y ticket opcional. |
| Bodegas | Ubicación de equipos y control de suministros con mínimos, entradas, salidas e historial. |
| Activos Fijos | Catálogo manual o importado por CSV, con vínculo individual al equipo TIC. |
| Reportes | Siete informes con vista previa y descarga CSV. |
| Administración | Áreas, bodegas y usuarios con perfiles de administración, operación y consulta. |

## Ejecutar en local

Necesitas Node.js 22.12 o posterior (preferiblemente Node.js 24) y Docker Compose, o una instancia existente de PostgreSQL 17.

1. Copia `.env.example` a `.env` y define `ADMIN_PASSWORD` con al menos 12 caracteres. Ajusta la conexión si usarás un servidor PostgreSQL existente.
2. Ejecuta en la raíz del repositorio:

   ```sh
   npm ci
   docker compose up -d --wait postgres
   npm run db:migrate
   npm run db:seed
   npm run dev
   ```

3. Abre [la aplicación local](http://localhost:5173) e inicia sesión con `ADMIN_EMAIL` y `ADMIN_PASSWORD`.

Para una demostración, establece `DEMO_DATA=true` antes de ejecutar el seed. Incluye únicamente registros inventados. Si quieres probar el resultado compilado, ejecuta `npm run build` y `npm start`, y abre [el servidor local](http://127.0.0.1:3000).

## Documentación por etapa

1. [Arquitectura y arranque](docs/01-arquitectura.md)
2. [Base de datos y archivos de inicialización](docs/02-base-de-datos.md)
3. [API, permisos y reglas operativas](docs/03-api-y-reglas.md)
4. [Pantallas y flujos para el personal del hospital](docs/04-interfaz-y-flujos.md)
5. [Verificación, despliegue y ampliación](docs/05-verificacion-y-operacion.md)

El intercambio con Activos Fijos funciona mediante CSV. Para conectarlo directamente al sistema institucional se necesita su formato o documentación de API y una cuenta de integración autorizada. Las áreas permiten ampliar el inventario, las bodegas y los reportes. Los permisos actuales son por perfil y abarcan todas las áreas.
