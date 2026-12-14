# AgroCamp

PWA instalable para administración agrícola en PC y registro de jornadas en celular. React no es necesario para este primer MVP: interfaz modular con Vite y JavaScript, Supabase y Cloudflare Pages.

## Capturas de pantalla

La aplicación usa el preset **Mint** de HeroUI v3 con modo oscuro y claro. Las capturas siguientes muestran las vistas principales en ambos temas, en escritorio y en móvil (390 × 844).

### Escritorio · Modo oscuro

| Resumen | Reportes | Trabajadores | Administradores |
|---|---|---|---|
| ![Resumen oscuro](AgroCamp-mint-resumen-oscuro.png) | ![Reportes oscuro](AgroCamp-mint-reportes-oscuro.png) | ![Trabajadores oscuro](AgroCamp-mint-workers-oscuro.png) | ![Administradores oscuro](AgroCamp-mint-admins-oscuro.png) |

### Escritorio · Modo claro

| Resumen | Reportes | Trabajadores | Administradores |
|---|---|---|---|
| ![Resumen claro](AgroCamp-mint-resumen-claro.png) | ![Reportes claro](AgroCamp-mint-reportes-claro.png) | ![Trabajadores claro](AgroCamp-mint-workers-claro.png) | ![Administradores claro](AgroCamp-mint-admins-claro.png) |

### Móvil · Modo oscuro

| Resumen | Reportes | Trabajadores | Administradores |
|---|---|---|---|
| ![Resumen móvil oscuro](AgroCamp-movil-reportes-oscuro.png) | ![Reportes móvil oscuro](AgroCamp-movil-reportes-oscuro.png) | ![Trabajadores móvil oscuro](AgroCamp-movil-workers-oscuro.png) | ![Administradores móvil oscuro](AgroCamp-movil-admins-oscuro.png) |

### Móvil · Modo claro

| Resumen | Reportes | Trabajadores | Administradores |
|---|---|---|---|
| ![Resumen móvil claro](AgroCamp-movil-reportes-claro.png) | ![Reportes móvil claro](AgroCamp-movil-reportes-claro.png) | ![Trabajadores móvil claro](AgroCamp-movil-workers-claro.png) | ![Administradores móvil claro](AgroCamp-movil-admins-claro.png) |

### Vista de trabajador (Registro de jornada)

| Móvil modo oscuro | Móvil modo claro |
|---|---|
| ![Registro oscuro](AgroCamp-movil.png) | ![Registro claro](AgroCamp-movil.png) |


## Probar en el PC

### Vista nocturna

La interfaz usa los estilos oficiales **HeroUI v3** (`@heroui/styles`, Tailwind CSS v4) y el preset **Mint** del [Theme Builder](https://heroui.com/themes): acento `oklch(82% 0.12 155)` (sRGB `#80dba2`) en ambos modos, superficies claras casi blancas y oscuras casi neutras, tipografía Inter y componentes BEM de botones, tarjetas e inputs. `src/heroui.css` importa los estilos oficiales; `src/theme.css` define los tokens Mint y su adaptación a AgroCamp. Los colores de texto derivados y el foco se ajustan para contraste legible.

El tema predeterminado es nocturno. El botón **Modo claro / Modo nocturno** aparece en el acceso y en el panel/vista móvil; la elección se guarda por navegador y no borra formularios al cambiarla. La impresión de reportes siempre usa fondo blanco y texto oscuro.

Para revisar cambios con recarga automática, ejecutar `npm run dev -- --port 5173` y abrir `http://localhost:5173/?demo=1`. La vista sin `?demo=1` usa Supabase. El modo de desarrollo no instala el service worker de producción.

### Menú móvil y estado de instalación

En pantallas de hasta 650 px, el encabezado muestra AgroCamp y un botón **Abrir menú**. La navegación, el tema, la conexión, el estado de instalación y las opciones de sesión se agrupan en un panel que aparece desde la izquierda. Se cierra con la X, al tocar el fondo, con Escape o al elegir una sección. El foco queda dentro del menú mientras está abierto y los formularios conservan su contenido al abrirlo/cerrarlo o cambiar de tema.

Al abrir la PWA desde su icono instalado, el control muestra **Aplicación instalada** como estado informativo. La detección usa los modos `standalone`, `minimal-ui` y `window-controls-overlay`, `navigator.standalone` en iOS y el evento `appinstalled`. Cuando el navegador lo permite, también se consulta `getInstalledRelatedApps` para la propia aplicación. En una pestaña de navegador sin evidencia de instalación, se ofrece **Instalar aplicación** o las instrucciones correspondientes. No se persiste una marca permanente que pueda quedar desactualizada tras desinstalar.

Pruebas adicionales de menú móvil e instalación:

```sh
npm run test:mobile
```

### Fotografías optimizadas

El campo de foto usa `input type="file" accept="image/*"` sin `capture`: el selector nativo del celular decide las opciones de cámara, galería y archivos. No hay un menú de fuentes creado por la aplicación.

`src/images.js` prepara la imagen una sola vez por selección: mantiene la proporción, limita el lado mayor a 1280 px y convierte a JPEG. Ajusta calidad y, si hace falta, resolución hasta un máximo de 300 KB. No amplía imágenes pequeñas y usa fondo blanco para transparencias. La entrada original admite hasta 20 MB y debe poder decodificarse en el navegador.

El formulario muestra el peso optimizado y el original; el envío queda deshabilitado durante la preparación. La vista previa y la cola usan el mismo JPEG reducido, no el archivo original. Antes de subir, `sendReport` también optimiza pendientes de versiones anteriores que excedan 300 KB o no sean JPEG.

```sh
npm run test:images
```

Esta prueba verifica una imagen de 10,4 MB reducida a menos de 300 KB, proporción/dimensiones, un solo procesamiento antes de enviar, transparencia e imágenes inválidas. La prueba de acceso también comprueba el cuerpo JPEG enviado por el SDK a Storage mediante una API simulada.

Requiere Node.js 22 y npm.

```sh
npm install
npm run build
npm run preview
```

Abrir `http://localhost:4173` en Chrome o Edge. Usar **Instalar aplicación**, el icono de instalación de la barra de direcciones o el menú del navegador. La instalación la confirma el usuario en el navegador; no requiere instalador EXE. `npm run dev` sirve para desarrollo, sin el service worker de producción.

En Windows, después de instalar dependencias y compilar, también puedes hacer doble clic en **Iniciar-AgroCamp.cmd**: inicia el servidor local en segundo plano si hace falta y abre el navegador. La instalación desde localhost es para pruebas; una vez publicado en Cloudflare, instala desde la URL HTTPS para acceder a la versión compartida sin depender del servidor local.

Sin variables de Supabase se activa una demostración con dos campos y cuatro etapas independientes por campo. Sus datos y fotos se guardan en IndexedDB de este navegador. La vista de trabajador está disponible desde el botón del lateral. RUT de ejemplo: **12.345.678-5**. No hay sincronización entre dispositivos en demostración.

Con Supabase configurado, puedes seguir abriendo la demostración mediante `http://localhost:4173/?demo=1`. Los datos locales previos se conservan; la conexión a Supabase no los importa automáticamente. La prueba automatizada de navegador usa esta vista aislada de la nube.

Los campos solo requieren nombre. Cada tarjeta incluye un lápiz junto al título y una barra de avance basada en etapas **completadas**: la etapa actual sigue en proceso y no cuenta como completa hasta iniciar la siguiente o cerrar el ciclo. En Campos y etapas, **Editar/Borrar etapas** activa u oculta los lápices y las X de ese campo. Las X retiran etapas futuras, conservando el historial de etapas ya iniciadas.

## Impresión de reportes

En Reportes, **Imprimir / PDF** abre el diálogo de impresión del navegador/Windows. Permite elegir una impresora, “Guardar como PDF” o “Microsoft Print to PDF”. Se imprime el reporte con los filtros seleccionados, ocultando navegación, botones y pie de la aplicación. Para quitar la fecha, URL y numeración automáticas, desmarcar **Encabezados y pies de página** en las opciones del navegador: esa configuración no puede modificarse desde JavaScript. Las fotografías se consultan en el panel; no se incrustan en la impresión.

## Consultas optimizadas

Requiere aplicar **supabase/migrations/004_report_performance.sql** antes de publicar esta versión. Añade índices y la función `dashboard_summary`, que conserva RLS y exige un administrador activo. No requiere actualizar Edge Functions.

- El resumen del panel se obtiene con **una RPC** por actualización: campos/estado, cantidad real de registros de hoy, cinco registros recientes y última nota de cada campo en su ciclo actual. Nunca descarga el historial completo ni genera URLs de imágenes.
- Reportes consulta **25 filas por página**, ordenadas por recepción e ID. Día/semana/mes/año, campo y trabajador se filtran en Supabase; el servidor devuelve el total. Se preservan los cierres recuperados sin fecha.
- **Ver foto** solicita una URL firmada solo al abrirla. Se reutiliza por usuario y ruta durante unos 58 minutos, con máximo de 100 entradas en memoria. Cargar páginas, cambiar filtros o imprimir no firma ni descarga fotografías.
- Al pulsar **Imprimir / PDF**, se recupera todo el período elegido por lotes de 250 con cursor de recepción/ID. Se imprime una sección independiente con todos los resultados, no solo la página visible, usando `window.print()`.
- Los catálogos de cuentas tienen caché en memoria de cinco minutos por usuario; se invalidan tras editar cuentas. Las listas administrativas de personas se refrescan al actualizar su vista. Los campos del trabajador se consultan al cargar/actualizar su formulario.

Para esta actualización, ejecutar únicamente 004 en el SQL Editor si las anteriores ya se aplicaron y luego subir el ZIP nuevo a Pages. Instrucciones en **ACTUALIZAR-CONSULTAS.md**.

## Registros de fin de ciclo

Al pulsar **Cerrar ciclo**, se añade automáticamente un registro **Fin de ciclo** con campo, número de ciclo, fecha y responsable “Administrador”. Se identifica como **Ciclo completado** en el resumen, reportes e impresión y se conserva al iniciar un ciclo nuevo. No requiere foto ni atribuye el cierre a un trabajador.

La demostración recupera los ciclos anteriores a partir del estado guardado. Como la versión anterior no almacenaba la fecha de cierre, estos registros muestran **Fecha de cierre no disponible** y **Cierre anterior recuperado**. En Supabase la migración recupera la fecha desde `stage_runs` cuando existe. Los cierres recuperados sin fecha se muestran junto al período elegido y se identifican expresamente como sin fecha; se pueden filtrar por campo. Al seleccionar un trabajador específico se muestran solo sus registros de trabajo, no los cierres administrativos.

## Conectar Supabase

1. Crear un proyecto gratuito en Supabase. Elegir una región cercana a Chile entre las disponibles.
2. Ejecutar las migraciones 001, 002, 003 y 004 de `supabase/migrations` en **SQL Editor**, en ese orden. Si ya se ejecutaron 001, 002 y 003, ejecutar únicamente `004_report_performance.sql`. La versión local de demostración no necesita ejecutar SQL.
3. En **Authentication → Users**, crear el usuario administrador con correo y contraseña, marcado como confirmado.
4. Copiar su UUID y ejecutar, sustituyendo el ejemplo:

```sql
insert into public.profiles(id, role)
values ('UUID-DEL-USUARIO-ADMINISTRADOR', 'admin');
```

5. Copiar `.env.example` como `.env.local` y completar `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` con la URL del proyecto y su clave pública `sb_publishable_…` de **Settings → API Keys**. Por compatibilidad también se admite la antigua variable `VITE_SUPABASE_ANON_KEY`. Nunca poner claves secretas o `service_role` en el frontend.
6. Desplegar la función de creación/edición de trabajadores. Usar el CLI de Supabase y el identificador del proyecto:

```sh
npx supabase login
npx supabase link --project-ref TU_PROJECT_REF
npx supabase functions deploy manage-worker
npx supabase functions deploy login-with-rut
```

La función valida el token de sesión mediante `auth.getUser()` y el rol administrador antes de cualquier operación. `supabase/config.toml` desactiva el verificador JWT legacy del gateway de esta función para permitir claves publishable y los formatos actuales de firma; la autenticación permanece implementada dentro de la función. Las variables `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` las proporciona Supabase al servidor. No exponer esta última en Vite ni Cloudflare Pages.

7. Ejecutar nuevamente `npm run build` y `npm run preview`.
8. Para asociar el primer RUT, entrar una vez con correo y contraseña en `http://localhost:4173/?configurar=1`, abrir **Administradores → Asociar RUT** y completar los datos de la cuenta existente. Su contraseña se conserva.
9. Desde entonces, todos ingresan por la pantalla normal con **RUT y contraseña**, sin selector de tipo. La Edge Function `login-with-rut` resuelve la cuenta y valida la contraseña en Supabase Auth; el panel consulta `profiles.role` para abrir la vista adecuada. **Administradores** permite añadir y editar administradores; **Trabajadores** gestiona las cuentas de trabajadores. Ambas usan contraseñas iniciales de al menos ocho caracteres. No se envían correos; las contraseñas se pueden cambiar desde el administrador.

La clave de servicio se utiliza solo en Edge Functions. No se expone un endpoint que entregue el rol o correo por conocer un RUT: el inicio exige contraseña válida y devuelve únicamente tokens de sesión. La escritura de cuentas y roles es atómica mediante `manage_account`, disponible solo al rol de servicio. No se puede eliminar la propia cuenta ni dejar el sistema sin un administrador activo; las cuentas desactivadas pierden sus permisos administrativos incluso con una sesión existente. Los administradores no pueden enviar registros de trabajo como si fueran trabajadores.

Para actualizar una instalación existente, seguir **ACTUALIZAR-ACCESO-RUT.md** antes de publicar el ZIP nuevo.

Los registros se insertan mediante una función PostgreSQL transaccional: bloquea el campo, valida usuario activo y foto privada, evita duplicados y permite continuar la etapa actual o iniciar solo la siguiente. La última etapa se cierra explícitamente desde el panel. Las etapas anteriores se conservan en `stage_runs`; los reportes conservan copias del nombre del campo, trabajador y etapa para que las ediciones no alteren el historial.

## Publicar en Cloudflare Pages

1. Subir este proyecto a un repositorio GitHub privado o público.
2. En Cloudflare: **Workers & Pages → Create → Pages → Connect to Git**.
3. Elegir el repositorio y configurar:
   - Build command: `npm run build`
   - Output directory: `dist`
   - Variable `NODE_VERSION`: `22`
   - Variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` del proyecto.
4. Desplegar. Cloudflare asigna una dirección HTTPS como `https://agrocamp.pages.dev` (el nombre depende de disponibilidad).
5. En Supabase configurar **Authentication → URL Configuration → Site URL** con esa dirección.
6. Abrir el enlace en PC e instalar desde Chrome/Edge. En Android, abrir en Chrome e instalar. En iPhone, Safari → Compartir → Añadir a pantalla de inicio.

Alternativa sin conectar Git: después de compilar, cargar la carpeta `dist` mediante **Direct Upload** en Pages. Las variables deben estar configuradas antes de compilar localmente.

No se ha desplegado automáticamente: requiere acceso a las cuentas del propietario. No compartir contraseñas o claves de servicio en el chat.

## Modo sin conexión

Tras la primera carga online, la PWA conserva la interfaz en caché. En una sesión ya abierta, el formulario guarda registros y fotos pendientes en IndexedDB y reintenta al recuperar conexión, abrir la aplicación o pulsar Sincronizar. La sincronización requiere mantener o recuperar la sesión del trabajador original y abrir la aplicación; no depende de Background Sync, que no está disponible en todos los teléfonos.

Cada pendiente muestra los errores del servidor y permite descartarlo. Los registros antiguos que intenten regresar a una etapa ya cerrada requieren revisión y nuevo registro; nunca cambian el campo hacia atrás. No limpiar los datos del navegador si existen pendientes.

Los catálogos de cuentas autorizados se conservan temporalmente en memoria por usuario. El ingreso y la carga de campos requieren conexión; el formulario ya cargado puede guardar pendientes en IndexedDB. Los reportes administrativos paginados requieren conexión. El servidor vuelve a validar campo, etapa, trabajador y ciclo antes de aceptar cada envío.

Pendiente para la siguiente versión: rangos personalizados de reportes, reordenación de etapas futuras y visor de historial de etapas. El panel actual filtra por día, semana, mes, año, campo y trabajador e imprime mediante el navegador, sin incrustar las fotografías.

El panel vuelve a consultar datos cada minuto cuando está visible. No mantiene conexiones Realtime. Las fotografías nuevas se comprimen a JPEG, máximo 1280 píxeles de lado mayor y 300 KB; bucket privado con URLs temporales. Revisar espacio y transferencia del plan gratuito y hacer exportaciones de datos y respaldos de archivos. No incluye copias automáticas.

## Verificación

```sh
npm test
npm run build
```

Prueba de navegador automatizada (requiere descargar Chromium una vez):

```sh
npx playwright install chromium
npm run test:browser
npm run test:auth
npm run test:reports
```

Prueba manual recomendada: añadir trabajador, editar un campo, enviar dos registros de la misma etapa en días diferentes, comprobar que sigue en proceso, iniciar la siguiente, comprobar transición, filtrar reportes e imprimir. Activar modo sin conexión en el navegador con el formulario ya abierto, enviar una foto y recuperar conexión. En Supabase probar también que un trabajador no puede leer trabajadores ajenos ni editar campos.
