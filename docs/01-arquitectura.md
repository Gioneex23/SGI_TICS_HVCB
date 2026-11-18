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
| `.env.example` | Lista la configuración copiada a `.env` en desarrollo. |
| `compose.yaml` | Levanta PostgreSQL 17 con un volumen persistente y un puerto local. |
| `apps/api/package.json` | Dependencias y comandos del servidor NestJS. |
| `apps/api/tsconfig.json` | Configura TypeScript estricto y los decoradores de NestJS. |
| `apps/web/package.json` | Dependencias y comandos de React y Vite. |
| `apps/web/tsconfig.json` | Configura TypeScript para React. |
| `apps/web/vite.config.ts` | Redirige `/api` a NestJS durante el desarrollo. |
| `apps/web/index.html` | Documento de inicio de la aplicación. |

## Comandos de la raíz

| Comando | Función |
| --- | --- |
| `npm ci` | Instala las dependencias de ambas aplicaciones desde el lockfile. |
| `npm run db:migrate` | Aplica las migraciones pendientes. |
| `npm run db:seed` | Crea el administrador y los catálogos de arranque. Carga datos ficticios solo si se solicita. |
| `npm run dev` | Ejecuta el frontend y la API a la vez. |
| `npm run dev:api` / `npm run dev:web` | Ejecuta solo el componente indicado. |
| `npm run check` | Comprueba los tipos en la API y el frontend. |
| `npm run build` | Compila NestJS y empaqueta React. |
| `npm start` | Sirve la API y, si se compiló, la aplicación web desde el mismo origen. |
| `npm run test:integration` | Prueba la API contra una base PostgreSQL desechable. |

En cada espacio de trabajo, `build` compila y `check` verifica tipos. El `dev` de la API compila TypeScript, observa cambios y reinicia Node. El `dev` de la web inicia Vite.
