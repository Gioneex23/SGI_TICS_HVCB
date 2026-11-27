# 01 · Arquitectura y arranque

El proyecto es un monorepositorio. React y Vite muestran la aplicación, NestJS controla el acceso y las operaciones, y PostgreSQL conserva los registros.

```mermaid
flowchart LR
  P["Personal del hospital"] --> W["Aplicación web"]
  W --> A["API: permisos y reglas de trabajo"]
  A --> D[("PostgreSQL: registros e historial")]
  F["Activos Fijos"] -->|"Importación CSV y vínculo por código"| A
  A -->|"Descargas CSV"| W
```

| Archivo | Función |
| --- | --- |
| `package.json` | Declara los dos espacios de trabajo y los comandos comunes. |
| `package-lock.json` | Fija las versiones resueltas por npm. Se instala con `npm ci`. |
| `.gitignore` | Excluye secretos locales, dependencias, compilados y registros de ejecución. |
| `.env` | Contiene la configuración local y las credenciales. `npm run db:up` lo genera si falta. |
| `database/compose.yaml` | Levanta PostgreSQL 17 con un volumen persistente y un puerto local. |
| `backend/package.json` | Dependencias y comandos del servidor NestJS. |
| `backend/tsconfig.json` | Configura TypeScript estricto y los decoradores de NestJS. |
| `frontend/package.json` | Dependencias y comandos de React y Vite. |
| `frontend/tsconfig.json` | Configura TypeScript para React. |
| `frontend/vite.config.ts` | Redirige `/api` a NestJS durante el desarrollo y la vista previa. |
| `frontend/index.html` | Documento de inicio de la aplicación. |

## Comandos de la raíz

| Comando | Función |
| --- | --- |
| `npm ci` | Instala las dependencias de las tres capas desde el lockfile. |
| `npm run db:up` / `npm run db:down` | Inicia y prepara la base o detiene el PostgreSQL gestionado. |
| `npm run db:migrate` | Aplica las migraciones pendientes. |
| `npm run db:seed` | Crea el administrador y los catálogos de arranque. Carga datos ficticios solo si se solicita. |
| `npm run dev` | Prepara PostgreSQL, ejecuta migraciones y arranca NestJS y Vite. |
| `npm run dev:backend` / `npm run dev:frontend` | Ejecuta solo la capa indicada. |
| `npm run check` | Comprueba los tipos en la API y el frontend. |
| `npm run build` | Compila NestJS y empaqueta React. |
| `npm start` / `npm run preview` | Ejecuta el backend compilado o la vista previa del frontend en procesos separados. |
| `npm run test:integration` | Prueba la API contra una base PostgreSQL desechable. |

En las capas de aplicación, `build` compila y `check` verifica tipos. El `dev` de la API compila TypeScript, observa cambios y reinicia Node. El `dev` de la web inicia Vite. En la capa de datos, `check` comprueba la sintaxis de los scripts de Node.
