# 24 · Pestañas del registro de equipos

En los formularios de **Computadoras** e **Impresoras**, las pestañas aparecen debajo del título. La primera, **Información obligatoria**, se abre cada vez que se inicia un registro. Las pestañas siguientes llevan el nombre de sus secciones y muestran un panel a la vez. La fila se puede desplazar horizontalmente en pantallas estrechas.

Los datos capturados se conservan al cambiar de pestaña. Si falta un campo obligatorio al guardar, el formulario abre la primera pestaña y lleva el foco al primer campo pendiente. La navegación también funciona con las flechas izquierda y derecha, Inicio y Fin. La transición de los paneles respeta la preferencia de movimiento reducido.

| Archivo | Función |
| --- | --- |
| `frontend/src/equipment-profile.tsx` | Organiza las secciones, gestiona la navegación entre pestañas y vuelve al panel obligatorio al validar. |
| `frontend/src/ui.tsx` | Permite colocar la barra de pestañas debajo del título del cuadro de registro. |
| `frontend/src/styles.css` | Define el aspecto de las pestañas, su desplazamiento y la transición entre paneles. |

`npm run build` comprueba la compilación de la aplicación.
