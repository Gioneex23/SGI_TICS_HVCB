# 27 · Conexión al iniciar sesión y tipos de computadora

Vite y NestJS se inician como procesos independientes. Al abrir la aplicación, el frontend comprueba si el servidor está disponible antes de mostrar el formulario. Durante un arranque lento vuelve a consultar automáticamente. Si la conexión sigue fallando, presenta **Reintentar conexión**. Una comprobación sin sesión devuelve HTTP 204 y una sesión validada devuelve HTTP 200.

En **Bodega → Equipos → Computadoras**, el tipo es obligatorio. **Escritorio** ofrece las pestañas de monitor externo y periféricos. **Laptop** ofrece campos de pantalla, teclado, panel táctil, batería y cargador. Los campos comunes se conservan al cambiar el tipo. La [etapa 28](28-estados-y-pestanas-de-computadora.md) describe la agrupación actual de las pestañas.

El backend valida la ficha según el tipo elegido. Las fichas anteriores conservan sus datos y pueden consultarse en Inventario, incluidos los campos de monitor y periféricos que ya se registraron.

| Archivo | Función |
| --- | --- |
| `frontend/src/app.tsx` | Comprueba la sesión y reintenta la conexión durante el arranque. |
| `backend/src/auth.ts` | Distingue entre la consulta sin sesión y la apertura de una sesión válida. |
| `frontend/src/equipment-profile.tsx` | Muestra las secciones del tipo elegido y mantiene la lectura de fichas anteriores. |
| `backend/src/equipment-profiles.ts` | Valida los datos comunes y los específicos de Escritorio o Laptop. |
| `backend/tests/integration.test.mjs` | Comprueba la consulta de sesión, el guardado y el rechazo de campos de otro tipo. |

`npm run build` compila la aplicación. `npm run test:integration` verifica el comportamiento con PostgreSQL.
