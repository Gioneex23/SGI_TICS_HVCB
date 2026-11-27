# 11 · Sesiones, estados y paginación

La bandeja de TIC retira el aviso **Nuevo ticket** al registrarse su primer cambio de estado. El historial del ticket conserva sus movimientos. Una reapertura vuelve a la cola de tickets y conserva el aviso original fuera de la bandeja. Los avisos de estado del solicitante y su conversación siguen disponibles según los permisos del ticket.

**Administración** puede cerrar o reabrir desde **Actualizar estado** en cualquiera de las colas de tickets. El solicitante con perfil de **Consulta** puede revisar el estado, el historial y la conversación. El historial de estados queda disponible para consultar qué cambios hizo TIC.

## Inicio de sesión

Al arrancar, la API genera una clave en memoria para validar las cookies de esa ejecución. Una cookie anterior se rechaza al comprobar la sesión después de un reinicio. El navegador recibe una cookie de sesión con los atributos `HttpOnly` y `SameSite=Strict`. El límite de ocho horas se valida en PostgreSQL. La API y el chat usan la misma clave y las mismas sesiones.

El formulario identifica el correo como `username` y la clave como `current-password`. Esto permite que el navegador sugiera cuentas y contraseñas guardadas para ese sitio cuando su gestor de contraseñas esté habilitado. El usuario pulsa **Ingresar al sistema** para enviar el formulario. Cada instancia independiente de NestJS genera su propia clave de sesión.

Al abrir el formulario, los campos quedan vacíos. La primera interacción por ratón, tacto o teclado habilita su edición. Al seleccionar **Correo institucional**, el gestor del navegador puede sugerir las credenciales guardadas para la dirección desde la que abres la aplicación.

**Ingresar al sistema** envía un formulario HTML a `POST /api/auth/sign-in` y el servidor redirige con HTTP 303. La nueva página consume una autorización de un solo uso con `POST /api/auth/browser-session`. Cambiar de módulo o recargar la misma pestaña conserva la sesión mientras siga vigente. Volver a abrir una pestaña o el navegador requiere iniciar sesión. El formulario nativo permite al gestor del navegador sugerir credenciales y ofrecer guardarlas.

## Paginación

Los listados, tarjetas, el historial de equipos y las vistas previas reciben 10 elementos por página de manera predeterminada. El selector permite elegir también 20, 30, 40 o 50. El historial y la conversación de un ticket se cargan completos al abrir sus pestañas. Los selectores de búsqueda muestran hasta 10 coincidencias. La descarga CSV entrega todos los registros que coinciden con sus filtros.

La fecha de creación de un ticket se muestra en su detalle. La tabla de TIC y las tarjetas del solicitante conservan el filtro por fecha de creación.

## Archivos y scripts

| Archivo | Función |
| --- | --- |
| `backend/src/auth.ts` | Valida la sesión, autentica las credenciales y redirige el formulario web. |
| `backend/src/main.ts` | Acepta el envío de formulario en la ruta de acceso web y aplica el contrato JSON en las demás escrituras. |
| `backend/src/notifications.ts` | Retira del listado y del contador de TIC los avisos de tickets que ya cambiaron de estado. |
| `backend/src/tickets.ts` | Reserva el cambio manual de estado a los perfiles de TIC. |
| `backend/src/listing.ts` | Aplica el máximo de 10 registros por página. |
| `frontend/src/app.tsx` | Comprueba la sesión y decide si renderiza el inicio de sesión o el panel. |
| `frontend/src/login.tsx` | Muestra y envía el formulario nativo con los campos preparados para el gestor del navegador. |
| `frontend/src/ui.tsx` | Comparte la marca del hospital y controles visuales entre el inicio de sesión y el panel. |
| `frontend/src/ticket-detail.tsx` | Ofrece cambios de estado solo a TIC. |
| `frontend/src/support.tsx` | Muestra la cola de TIC y permite abrir el detalle para consultar la fecha de creación. |
| `frontend/src/portal.tsx` y `ticket-thread.tsx` | Informan del cierre gestionado por TIC y del modo de lectura. |
| `backend/tests/integration.test.mjs` | Comprueba permisos, avisos, paginación, exportación e invalidación de sesiones HTTP y WebSocket al reiniciar la API. |

`npm run dev` arranca el proyecto. `npm run build` compila ambas aplicaciones. `npm run test:integration` usa una base de pruebas indicada en `TEST_DATABASE_URL`.
