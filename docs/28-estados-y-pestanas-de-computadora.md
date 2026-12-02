# 28 · Estados y pestañas de la ficha de computadora

Los estados físicos de la computadora y de sus componentes se eligen entre **Malo**, **Intermedio**, **Bueno** y **No tiene**. El estado físico del equipo es obligatorio. Los estados de componentes son opcionales.

**Sistema operativo y ofimática** reúne ambas secciones para Escritorio y Laptop. **Pantalla, teclado y panel táctil** reúne los componentes integrados de Laptop. En **Red**, el estado de la tarjeta se registra en Escritorio. En Laptop, la presencia de la tarjeta se consulta en **Red, batería y cargador** desde la [etapa 29](29-perifericos-y-estados-de-equipos.md). Las fichas existentes se leen con los datos guardados anteriormente.

| Archivo | Función |
| --- | --- |
| `frontend/src/equipment-profile.tsx` | Muestra los selectores, reorganiza las pestañas y presenta las fichas existentes. |
| `backend/src/equipment-profiles.ts` | Valida la lista de estados, exige el estado físico y limita el estado de la tarjeta a Escritorio. |
| `backend/tests/integration.test.mjs` | Comprueba el guardado y el rechazo de valores inválidos o de campos de otro tipo. |

`npm run build` comprueba la compilación. `npm run test:integration` comprueba la validación y el guardado en PostgreSQL.
