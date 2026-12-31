# Tareas programadas (Cloudflare Worker)

Reemplaza los tres workflows programados de GitHub Actions, que GitHub desactiva tras 60 días
sin actividad en el repositorio.

| Tarea (slug) | Horario UTC | Endpoint |
|---|---|---|
| `recordatorio-silvana` | `0 * * * *` (cada hora) | `/api/admin/recordatorio-silvana` |
| `instagram-refrescar-token` | `30 * * * *` (cada hora) | `/api/admin/instagram/refrescar-token` |
| `upstash-keepalive` | `0 8 * * MON` (lunes 08:00) | `/api/admin/upstash-keepalive` |

Una tarea falla si hay redirección, estado distinto de 2xx, falta de conexión o una respuesta sin
`"ok": true`. No se reintenta: repetir el recordatorio podría mandar el email dos veces.

## Avisos

El Worker informa cada resultado a [Healthchecks.io](https://healthchecks.io), que manda un email:

- **La tarea falló:** el aviso sale en el momento, con el motivo.
- **La tarea no corrió** (Worker caído, borrado o sin secretos): sale al vencer el margen de espera.
- **Se recuperó:** otro email.

Avisa cuando el estado cambia, no en cada ejecución fallida. Solo se envían el nombre de la tarea
y el estado HTTP, nunca datos de clientes.

## Despliegue

Desde `workers/tareas-programadas`:

1. En Healthchecks.io, crear un proyecto con tres checks de tipo **Cron**, zona **UTC**, con los
   slugs y horarios de la tabla (para el semanal, `0 8 * * 1`: ahí 1 sí es lunes). Margen: 15
   minutos en los dos horarios y 1 hora en el semanal. Comprobar el email en Integrations.
2. En Settings del proyecto, crear la **Ping key**.
3. `npx wrangler@4 login`
4. `npx wrangler@4 deploy`
5. `npx wrangler@4 secret put INTERNAL_API_SECRET` (el mismo valor que en Vercel → Production)
6. `npx wrangler@4 secret put HEALTHCHECKS_PING_KEY`

Los secretos se piden ocultos. Los horarios pueden tardar hasta 15 minutos en activarse. Comprobar que
cada check deje de figurar como "New": hasta su primera señal, Healthchecks.io no avisa de nada.

No tener activos a la vez este Worker y los workflows de GitHub: el recordatorio saldría duplicado.
