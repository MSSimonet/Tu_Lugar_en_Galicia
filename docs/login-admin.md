# No puedo entrar en /admin

Qué hacer, en orden. Nadie puede recuperar la contraseña: en Vercel solo se guarda un hash. Lo que se
hace es elegir otra.

## 1. Descartar lo rápido

- **Esperar 15 minutos sin intentar.** Tras 5 contraseñas mal, el panel hace esperar entre 1 y 15
  minutos, y mientras tanto rechaza también la correcta con el mismo mensaje.
- **Escribir la contraseña a mano.** Sin pegarla y sin dejar que el navegador la complete.
- **Mirar la dirección.** La vista previa y producción pueden tener contraseñas distintas: cada una
  usa la que estaba guardada cuando se publicó.
- **Si aparece un login de Vercel**, no es el panel: es el bloqueo de acceso al sitio. Primero hay que
  entrar con la cuenta de Vercel.

## 2. Elegir una contraseña nueva

Doble clic en `scripts\clave-admin.cmd`. Pide la contraseña dos veces, guarda el hash en Vercel, vuelve
a publicar producción con el mismo código y abre la página de login.

Si falla, el motivo queda en `.audit/nueva-clave-admin.log`: los pasos y los errores, sin contraseñas ni
hashes. Esa carpeta existe solo en esta computadora, no se sube a GitHub.

El hash es el mismo para Producción y Vista previa, pero el programa solo publica Producción. Una vista
previa toma la contraseña nueva la próxima vez que se publique.

## 3. Si sigue sin entrar: los registros

Vercel → proyecto → **Logs**, buscar `auth` justo después de intentar entrar (el plan Hobby guarda los
registros muy poco tiempo). Ningún mensaje incluye el email ni la contraseña.

| Mensaje | Qué pasa | Qué hacer |
|---|---|---|
| `[auth] FALLO: env faltante` | Falta `ADMIN_EMAIL` o `ADMIN_PASSWORD_HASH` | Cargarla en Vercel y volver a publicar |
| `[auth] FALLO: ADMIN_PASSWORD_HASH no tiene formato bcrypt` | Lo guardado no es un hash | Paso 2 |
| `[auth] cuenta bloqueada por intentos fallidos` | Demasiados intentos | Esperar los segundos que indica |
| `[auth] FALLO: no se pudo consultar Upstash` | Upstash no responde y el login se cierra por seguridad | Ver [servicios-y-vencimientos.md](servicios-y-vencimientos.md) |
| `[admin-login] ...` | Upstash sin configurar o caído | Igual que el anterior |
| Ninguno | El email o la contraseña no coinciden | Revisar `ADMIN_EMAIL` y repetir el paso 2 |

## Archivos relacionados

- `auth.ts` y `lib/admin/credencialesAdmin.ts`: comprobación del email y la contraseña.
- `lib/admin/loginAttempts.ts`: espera por intentos fallidos.
- `scripts/comprobar-hash-admin.mjs`: comprueba sin internet si un hash corresponde a una contraseña.
