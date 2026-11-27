# 25 · Identidad MSP y navegación superior

El inicio de sesión utiliza el logo completo del Ministerio de Salud Pública. El encabezado muestra el emblema junto al nombre **Hospital Provincial Dr. Verdi Cevallos Balda**. El ícono de la pestaña muestra el emblema. El azul del MSP identifica las acciones principales y la navegación activa. El amarillo destaca avisos y el rojo se usa como acento en el contador de notificaciones.

Se usó ImageGen para retirar el fondo cuadriculado del archivo suministrado. La edición solicitada fue conservar la silueta, los colores, las letras interiores, el separador y el nombre completo del ministerio, con fondo transparente. Los dos recursos locales se exportaron a tamaños apropiados para la web.

La navegación está debajo del encabezado. **Panel general** es un enlace directo. **Gestión**, **Tickets**, **Control** y **Configuración** despliegan sus apartados existentes. En **Consulta**, la barra muestra **Mis solicitudes**. La campana abre **Notificaciones** para ambos perfiles. En pantallas estrechas, las pestañas se distribuyen en varias filas y el desplegable se ajusta al ancho disponible.

| Archivo | Función |
| --- | --- |
| `frontend/public/msp-logo.webp` | Logo completo del MSP para el formulario de acceso. |
| `frontend/public/msp-emblem.png` | Emblema para el encabezado y el ícono de la pestaña. |
| `frontend/src/app.tsx` | Presenta las pestañas y desplegables según el perfil, conserva las rutas y coloca la campana en el encabezado. |
| `frontend/src/ui.tsx` y `frontend/src/login.tsx` | Seleccionan la versión del logo para el encabezado y la pantalla de ingreso. |
| `frontend/src/styles.css` | Aplica la paleta, resalta la sección activa y ajusta la navegación al ancho de pantalla. |
| `frontend/index.html` | Declara el ícono de la pestaña del navegador. |

`npm run build` compila el frontend y copia los recursos del MSP al directorio de distribución.
