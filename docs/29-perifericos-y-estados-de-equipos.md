# 29 · Periféricos y estados de equipos

En **Laptop**, la pestaña **Red, batería y cargador** reúne la presencia de la tarjeta de red, el estado de la batería y la disponibilidad del cargador. En **Escritorio**, la pestaña **Periféricos** tiene una columna para **Teclado** y otra para **Mouse**. En pantallas estrechas se muestran una debajo de la otra.

Las fichas de Computadoras, Impresoras, Red y Videovigilancia usan **Malo**, **Intermedio**, **Bueno** y **No tiene** en sus selectores de estado. En Videovigilancia el selector registra el estado operativo del sistema. El backend valida estos valores en las nuevas altas. Las fichas existentes muestran sus datos originales.

| Archivo | Función |
| --- | --- |
| `frontend/src/equipment-profile.tsx` | Reúne las secciones de Laptop, separa los periféricos de Escritorio y usa el selector común de estados. |
| `frontend/src/styles.css` | Alinea los grupos de periféricos y permite apilarlos en pantallas estrechas. |
| `backend/src/equipment-profiles.ts` | Valida los estados admitidos en las cuatro fichas. |
| `backend/tests/integration.test.mjs` | Comprueba el registro y el rechazo de estados fuera de la lista. |
