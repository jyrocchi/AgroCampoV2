# Actualizar AgroCamp a acceso único por RUT

## 1. Actualizar Supabase

En el SQL Editor del proyecto, ejecutar **supabase/migrations/003_rut_accounts.sql** una vez. No volver a ejecutar 001 ni 002 si ya se aplicaron.

## 2. Actualizar las Edge Functions

En Supabase → Edge Functions:

- Editar **manage-worker**, reemplazar el contenido por `supabase/functions/manage-worker/index.ts` y desplegar los cambios.
- Crear **login-with-rut**, copiar `supabase/functions/login-with-rut/index.ts` y desplegarla con ese nombre exacto.
- En las dos funciones, desactivar **Verify JWT / Verify JWT with legacy secret**. `manage-worker` valida el JWT y rol administrador dentro de su código; `login-with-rut` es la entrada de autenticación y valida la contraseña mediante Supabase Auth.

No es necesario cambiar las contraseñas de trabajadores ni administradores existentes. La resolución por RUT utiliza la cuenta Auth real, aunque se haya creado originalmente con un correo normal.

Con una sesión CLI autenticada, también se pueden desplegar así:

```sh
npx supabase functions deploy manage-worker --project-ref ivshhghcdfhlkfbvetuj
npx supabase functions deploy login-with-rut --project-ref ivshhghcdfhlkfbvetuj
```

## 3. Actualizar Cloudflare Pages

El paquete **AgroCamp-Cloudflare.zip** contiene la nueva versión. En el proyecto Pages existente, crear un nuevo despliegue de producción y subir ese ZIP. No crear otro proyecto.

Para regenerar el paquete después de nuevos cambios:

```sh
npm run package:cloudflare
```

## 4. Asociar el RUT del administrador inicial

Si tu sesión de administrador sigue abierta, entrar en **Administradores** y pulsar **Asociar RUT** junto a “Mi cuenta actual”. Introducir RUT, nombre y teléfono. Dejar la contraseña en blanco para conservar la actual.

Si ya cerraste la sesión, abrir **https://agrocamp.pages.dev/?configurar=1** para ingresar una vez con el correo y contraseña actuales y asociar el RUT. Esta ruta de transición usa la autenticación normal de Supabase y no concede permisos nuevos.

Después, abrir **https://agrocamp.pages.dev/**. La pantalla normal solo pide RUT y contraseña. El sistema consulta el rol en Supabase y abre automáticamente el panel administrativo o “Mi jornada”.

## 5. Verificar

- Administrador por RUT: muestra el panel y la sección Administradores.
- Trabajador por RUT: muestra Mi jornada, con su RUT ya completado.
- Un RUT o contraseña incorrectos muestran un mensaje genérico.
- Crear un administrador adicional y confirmar que puede entrar por su RUT.
- Un trabajador no puede cambiar su rol ni consultar las otras cuentas.

La demostración `?demo=1` sigue siendo local y no necesita contraseña; no representa una sesión autorizada en Supabase. Las pruebas automáticas de interfaz usan datos simulados y no crean cuentas reales en el proyecto.
