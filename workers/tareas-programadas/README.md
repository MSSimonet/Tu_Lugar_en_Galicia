# Tareas programadas (Cloudflare Worker)

Llama cada hora a la web publicada y avisa por email si algo falla.

| Tarea (slug) | Horario UTC | Endpoint |
|---|---|---|
| `recordatorio-silvana` | `0 * * * *` | `/api/admin/recordatorio-silvana` |
| `salud` | `15 * * * *` | `/api/admin/salud` |
| `instagram-refrescar-token` | `30 * * * *` | `/api/admin/instagram/refrescar-token` |

`salud` usa de verdad Supabase y Upstash, para que los planes gratis no los pausen ni los borren.
También controla los días que le quedan al token de Instagram y a la clave de AEMET, y que el resumen
diario, que corre en Vercel Cron, no lleve más de 26 horas sin salir.

Una tarea falla si hay redirección, estado distinto de 2xx, falta de conexión o una respuesta sin
`"ok": true`. No se reintenta: repetir el recordatorio podría mandar el email dos veces.

`salud` es distinta: falla solo si la web no responde o responde otra cosa. Si responde y nombra
servicios caídos, avisa cada servicio por separado.

## Avisos

El Worker informa cada resultado a [Healthchecks.io](https://healthchecks.io), que manda un email:

- **La tarea falló:** el aviso sale en el momento, con el estado HTTP y el servicio caído.
- **La tarea no corrió** (Worker caído, borrado o sin secretos): sale 30 minutos después de la hora.
- **Se recuperó:** otro email.

Avisa cuando el estado cambia, no en cada ejecución fallida. Por eso hay un aviso por servicio: con
uno solo, mientras `resumen-diario` siguiera caído no se avisaría una caída de Upstash.

| Aviso | Qué significa si cae |
|---|---|
| `recordatorio-silvana`, `instagram-refrescar-token` | Esa tarea falló o no corrió |
| `salud` | La web no respondió, el Worker no corrió o no se pudo enviar el aviso de un servicio |
| `supabase`, `upstash` | Ese servicio no respondió |
| `instagram` | Al token le quedan 7 días o menos |
| `resumen-diario` | Lleva más de 26 horas sin salir |
| `aemet` | La clave del clima venció o vence en 15 días o menos. La renueva una persona: `docs/servicios-y-vencimientos.md` |

Un servicio que no se pudo evaluar no recibe ninguna señal y conserva su estado: `instagram` se lee de
Supabase, `resumen-diario` se lee de Upstash y ninguno se evalúa si la web no responde. Los avisos por
servicio tienen un plazo de 365 días, así que la falta de señal no los hace caer.

Nunca se envían datos de clientes.

## Puesta en marcha

Después de integrar los cambios en `main` y de que Vercel termine de publicar, abrir
`scripts\robot.cmd`. Crea los avisos, genera los secretos, los carga, vuelve a publicar producción y
despliega el Worker. Los pasos quedan en `.audit/robot.log`, sin secretos. Se puede volver a abrir
cuando haga falta: renueva `WORKER_API_SECRET` en los dos lados.

| Secreto del Worker | Qué es |
|---|---|
| `WORKER_API_SECRET` | Secreto propio, igual en Vercel → Production. No es `INTERNAL_API_SECRET`, que además firma enlaces |
| `VERCEL_BYPASS_SECRET` | "Protection Bypass for Automation" del proyecto en Vercel, con la nota `robot-tareas-programadas` |
| `HEALTHCHECKS_PING_URLS` | JSON con la dirección de aviso de cada tarea y de cada servicio |

Los horarios pueden tardar hasta 15 minutos en activarse. Para agregar una tarea: sumarla en
`src/tareas.ts` y en `wrangler.jsonc`, y volver a abrir el robot. El plan gratis de Cloudflare permite
5 horarios por cuenta.

Un servicio nuevo en `lib/admin/salud.ts` se suma también a `SERVICIOS`, en `src/tareas.ts`, y pide abrir
el robot apenas se publique la web: hasta entonces, si cae, el Worker desplegado no reconoce el nombre y
solo avisa por `salud`. `aemet` no tiene ese problema porque viaja aparte, en `porRenovar`.
