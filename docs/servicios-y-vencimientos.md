# Servicios y vencimientos

Qué se apaga, se borra o vence en este proyecto, y cómo evitarlo. Revisado el 2026-12-31 con la
documentación de cada servicio. Las reglas y los precios cambian: volver a comprobarlos una vez al año.

## Por qué existe este documento

Entre noviembre y diciembre de 2026 se perdió la base de Upstash sin que saltara ninguna alarma:

1. El 06/11 se activó en Vercel "Vercel Authentication → All Deployments". Desde ese día, todo lo que
   llama al sitio desde afuera recibe la pantalla de login de Vercel.
2. El ping semanal de GitHub Actions recibía esa redirección y la daba por buena. Upstash dejó de
   recibir solicitudes y borró la base.
3. A los 60 días sin commits, GitHub desactivó los tres workflows programados.

La inactividad fue solo la mitad del problema. La otra mitad fue que nadie recibió un aviso.

### Estado al 01/01/2027

- **El robot está en marcha.** `scripts\robot.cmd` terminó sin fallas. Cada hora, el Worker de Cloudflare
  llama a `/api/admin/salud`, que usa de verdad Supabase y Upstash, y comprueba Instagram y el resumen
  diario. Hay un aviso por servicio en Healthchecks.io, y los emails de prueba llegaron.
- **Falta activar el aviso `aemet`**, que avisa cuando hay que renovar la clave del clima. El robot que
  está en Cloudflare es anterior a ese aviso (ver "Pendientes").
- El cron de Vercel `/api/admin/resumen-diario` sí corría: el 31/12 a las 07:52 UTC atravesó el bloqueo
  y llegó al endpoint, que respondió 401. El endpoint exigía el header `x-vercel-cron: 1`, que Vercel no
  documenta. Se quitó ese control; `CRON_SECRET` sigue siendo obligatorio. La primera ejecución con el
  arreglo, el 01/01/2027 a las 07:52 UTC, respondió 200: Resend aceptó el correo.
- Vercel: la verificación en dos pasos está activada y el login de `/admin` funciona en producción. El
  bloqueo de acceso (All Deployments) sigue activo.
- Supabase y Upstash están en el plan gratis.
- No hay ninguna cuenta de Instagram conectada: el feed del Home está vacío por eso, no por un error.
- Los contadores (Google Sheets) funcionan.
- **El clima (AEMET) falla.** La clave es de junio de 2026 y AEMET rechaza las claves antiguas desde el
  15/10/2026: unas veces contesta y otras no. Hay que pedir una nueva (ver "Pendientes").

## Reglas por servicio

| Servicio | Regla | Cómo evitarlo |
|---|---|---|
| Upstash, plan gratis | Se borra tras unos 30 días sin solicitudes. Avisa por email a los 15 y a los 22 días | Pasar a Pay as you go, o recibir solicitudes todas las semanas |
| Supabase, plan gratis | Se pausa si tiene poca actividad durante 7 días. Se puede recuperar hasta 1 año después (una versión anterior de la documentación decía 90 días). No incluye copias de seguridad | Plan Pro, o consultas reales todos los días |
| GitHub Actions programadas | Se desactivan tras 60 días sin actividad en el repositorio | No usarlas para tareas que no pueden fallar |
| Vercel, cuenta | Desde el 20/01/2027 exige una app de autenticación. Sin ella no se puede usar el panel, la CLI ni la API | Activar 2FA y guardar los códigos de recuperación |
| Vercel, plan Hobby | Solo para uso personal y no comercial | Plan Pro antes de abrir el sitio al público |
| Vercel, vistas previas | Se borran a los 30 días, salvo excepciones (por ejemplo, las 3 últimas del proyecto o la última de una rama con PR abierto) | Integrar en `main`. El despliegue de producción activo no se borra |
| Vercel Cron Jobs | Pasan a Schedules después del 30/06/2027, de forma automática | Comprobar que sigan corriendo en esa fecha |
| Instagram, token de usuario | Vence a los 60 días si no se renueva. Además, el acceso a los datos vence a los 90 días sin actividad de quien autorizó | Token de usuario del sistema de Meta, que no vence |
| Graph API v27.0 | Publicada el 04/11/2026, sin fecha de fin. Las anteriores duraron unos dos años | Revisar la versión una vez por año |
| Google Calendar conectado a la agenda | Google anula el permiso tras 6 meses sin uso | Abrir la agenda una vez por mes |
| Cuenta de Google | Se puede borrar tras 2 años sin uso | Entrar al menos una vez por año |
| Healthchecks.io | Avisa tras 1 año sin entrar y cierra la cuenta 30 días después | Entrar una vez por año |
| Clave de AEMET | Las nuevas duran 3 meses. Las anteriores, sin fecha, se rechazan cada vez más desde el 15/10/2026 | Pedir otra cada 3 meses (gratis, con un email y un captcha) y cambiarla en Vercel, en `AEMET_API_KEY`. Desde 15 días antes avisan el resumen diario, a Silvana, y la alarma `aemet` (`lib/admin/claveAemet.ts`) |
| Cloudflare Workers y Resend | No se encontró ninguna regla de inactividad publicada | Entrar una vez por año, por las dudas |
| Dominio | Todavía sin contratar | Renovación automática y tarjeta vigente desde el primer día |
| Sesión de `/admin` | Se cierra a las 12 horas, a propósito: el panel tiene datos de clientes. La contraseña no vence | Nada. Cambiar `AUTH_SECRET` cierra las sesiones abiertas |

## Opciones

| Opción | Qué resuelve | Límite | Costo |
|---|---|---|---|
| Planes pagos | Quita la regla de inactividad | Solo en el servicio que se paga | Upstash: US$0,20 cada 100.000 comandos. Supabase Pro: US$25/mes. Vercel Pro: US$20/mes por usuario |
| Robot propio (Cloudflare Worker) cada hora | Mantiene activas Supabase y Upstash | Con el bloqueo de Vercel activo necesita la llave "Protection Bypass for Automation", disponible en Hobby | Gratis |
| Alarma (Healthchecks.io) | Avisa por email si el robot falla o deja de correr, con un aviso propio para cada servicio | No arregla nada: avisa | Gratis |
| Vercel Schedules con función privada | Corre dentro de Vercel, sin URL pública | En beta. En Hobby, cada 15 minutos como mínimo y 5.000 ejecuciones por mes | Gratis |
| Volver a activar los workflows de GitHub | Nada duradero | Se vuelven a apagar a los 60 días sin commits | Descartada |
| Quitar el bloqueo de Vercel | Los pings vuelven a entrar | Publica el sitio. Depende de completar A04 | Gratis |

**Recomendado:** Upstash en Pay as you go y robot con alarma ahora. Supabase Pro y Vercel Pro antes de
recibir clientes. Ningún plan gratis garantiza que un servicio no se apague; la alarma hace que se
sepa el mismo día.

## Calendario

- **Julio de 2027:** comprobar que las tareas de Vercel siguieron corriendo tras el paso a Schedules.
- **Una vez por mes:** abrir la agenda de Cal.com.
- **Cada 3 meses:** renovar la clave de AEMET.
- **Una vez por año:** entrar en Healthchecks.io, Cloudflare, Resend y Google, y revisar este documento
  y la versión de Graph API (`lib/instagram/graph.ts`).

## Pendientes

| Pendiente | Cuándo | Nota |
|---|---|---|
| **Clave nueva de AEMET** | Ya | Se pide en <https://opendata.aemet.es>, "Obtención de API Key". Se cambia en Vercel (`AEMET_API_KEY`) y se vuelve a desplegar |
| **Activar el aviso `aemet`** | Después de cambiar la clave | Abrir `scripts\robot.cmd`. Vuelve a publicar la web, así que también aplica la clave nueva |
| **A04:** datos legales de Silvana en la política de privacidad | Antes de abrir la web | `app/politica-de-privacidad/page.tsx` sigue con datos sin completar |
| Quitar el bloqueo de Vercel (All Deployments) | Después de A04 | Es lo que publica el sitio. El robot usa una llave propia, así que sigue funcionando |
| Vercel Pro | Antes de abrir la web | El plan Hobby es solo para uso personal y no comercial |
| Dominio | Antes de abrir la web | Todavía sin contratar. Renovación automática y tarjeta vigente desde el primer día |
| Conectar Instagram | Cuando se quiera mostrar el feed | Ejecutar antes la migración `0013` en Supabase, y conectar con un token de usuario del sistema |
| Supabase Pro | Antes de recibir clientes | El plan gratis se pausa por inactividad y no incluye copias de seguridad |

## Fuentes

- Upstash: <https://upstash.com/docs/redis/help/faq> y <https://upstash.com/pricing/redis>
- Supabase: <https://supabase.com/docs/guides/platform/free-project-pausing> y <https://supabase.com/pricing>
- Vercel 2FA: <https://vercel.com/changelog/two-factor-authentication-required-for-all-vercel-accounts-by-january-20-2027>
- Vercel Hobby: <https://vercel.com/docs/limits/fair-use-guidelines>
- Vercel, borrado de despliegues: <https://vercel.com/docs/deployment-retention>
- Vercel Schedules: <https://vercel.com/docs/schedules/limits> y <https://vercel.com/changelog/vercel-cron-jobs-will-migrate-to-schedules>
- Vercel, bloqueo de acceso: <https://vercel.com/docs/deployment-protection>
- Meta, tokens: <https://developers.facebook.com/docs/facebook-login/guides/access-tokens/get-long-lived>
- Meta, acceso a datos: <https://developers.facebook.com/docs/facebook-login/auth-vs-data/>
- Meta, usuario del sistema: <https://developers.facebook.com/docs/business-management-apis/system-users/install-apps-and-generate-tokens>
- Graph API, versiones: <https://developers.facebook.com/documentation/development/graph-api/changelog>
- Vercel Cron, autenticación y headers: <https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs>
- Google, cuentas inactivas: <https://support.google.com/accounts/answer/12418290>
- Google Calendar, permiso sin uso (fuente no oficial): <https://support.teamable.com/article/766-calendar-disconnect>
- Healthchecks.io: <https://healthchecks.io/privacy>
- AEMET, vencimiento de las claves: <https://opendata.aemet.es/centrodedescargas/novedades>
