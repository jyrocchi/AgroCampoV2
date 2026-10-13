# Publicar la optimización de consultas

1. En el SQL Editor de Supabase ejecutar el contenido de **supabase/migrations/004_report_performance.sql**. Las migraciones 001, 002 y 003 deben estar aplicadas previamente. No volver a ejecutarlas.
2. En Cloudflare Pages → agrocamp → Create a new deployment → Production, subir **AgroCamp-Cloudflare.zip** actualizado.
3. Reabrir la PWA con conexión. En Reportes deben aparecer **Anterior / Siguiente** y páginas de 25 registros.
4. Abrir una foto: se genera su enlace en ese momento. Al volver a abrir la misma durante la vigencia del enlace se reutiliza.
5. Probar un período con más de 25 registros y pulsar **Imprimir / PDF**. El diálogo nativo debe incluir todos los registros filtrados, cargados por lotes, no solo los visibles.

El panel necesita la función `dashboard_summary` creada por 004; por eso la migración se aplica antes de subir el ZIP. La demostración local `http://localhost:5173/?demo=1` permite revisar la paginación sin ejecutar SQL. Esta actualización conserva registros, fotos, cuentas y permisos.

Verificación local:

```sh
npm test
npm run build
npm run test:reports
npm run test:browser
```

Las pruebas de consultas usan una API simulada con 276 registros y verifican límites/filtros en las peticiones, cero URLs automáticas, caché de foto y dos lotes de impresión. Las pruebas PostgreSQL validan resumen limitado y rechazo a trabajadores.
