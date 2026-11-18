# 05 · Verificación y operación

| Archivo | Función |
| --- | --- |
| `tests/integration.test.mjs` | Levanta la API compilada contra PostgreSQL en un esquema temporal. Comprueba sesiones, permisos, idempotencia de migración/seed, préstamos concurrentes, reparaciones, existencias, historial y reportes. |
| `.github/workflows/ci.yml` | En GitHub Actions instala dependencias, verifica tipos, compila las dos aplicaciones y ejecuta la prueba con un servicio PostgreSQL 17. |
| `README.md` | Resume el alcance, la instalación y los documentos de cada etapa. |
| `docs/01-arquitectura.md` | Explica la arquitectura, la configuración y los comandos. |
| `docs/02-base-de-datos.md` | Documenta tablas, restricciones, scripts y relaciones. |
| `docs/03-api-y-reglas.md` | Enumera los recursos de API, permisos y reglas de trabajo. |
| `docs/04-interfaz-y-flujos.md` | Describe las pantallas, archivos del frontend y procesos para usuarios. |
| `docs/05-verificacion-y-operacion.md` | Describe pruebas, despliegue y ampliación del sistema. |

## Verificación

```sh
npm run check
npm run build
npm run test:integration
```

Para la última orden, define `TEST_DATABASE_URL` con una base PostgreSQL de prueba. Su nombre debe terminar en `_test` o `_test_<sufijo>`. La cuenta debe poder crear esquemas en esa base. La prueba crea un esquema individual y lo elimina al terminar. Verifica la respuesta del frontend compilado, el acceso de un perfil de consulta, los flujos operativos mediante HTTP y los siete reportes.

## Preparación para un piloto interno

- Configura una base persistente para producción. Usa credenciales distintas de las del ejemplo, conserva `DEMO_DATA=false`, aplica migraciones con `npm run db:migrate` y ejecuta el seed para la cuenta inicial.
- Compila ambas aplicaciones y ejecuta `npm start` detrás de un proxy HTTPS. Activa `NODE_ENV=production` y `COOKIE_SECURE=true`. Sirve web y API con el mismo origen.
- Configura respaldos y verifica su restauración. Vigila `GET /api/health` y centraliza los registros de ejecución. El límite de intentos de inicio de sesión es por instancia y dirección de conexión. Si se usa un proxy compartido o réplicas de API, configura el límite de solicitudes en el acceso a la red.
- Usa el sistema con inventario y soporte tecnológico. En descripciones o notas, registra datos de equipos y trabajo técnico. Evita incluir información clínica.

## Ampliación a todo el hospital

Puedes crear áreas y bodegas desde **Configuración**. Cada área puede tener equipos, tickets, costos y suministros propios, y los reportes pueden consultarse por área o consolidados. El historial conserva el área original de cada evento.

Para un despliegue con permisos distintos por departamento, incorpora asignaciones de usuario por área a la guardia y a las consultas. Con catálogos grandes, mueve la búsqueda y paginación de listados al servidor, y aplica filtros e índices según las métricas observadas. Revisa el volumen antes de dimensionar API y base de datos.

El conector directo a Activos Fijos depende del proveedor y de su contrato de intercambio. Confirma los identificadores patrimoniales, el formato de origen y quién actualiza cada campo antes de activar una sincronización automática con el sistema institucional.
