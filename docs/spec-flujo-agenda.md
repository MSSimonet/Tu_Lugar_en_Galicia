# Spec — Flujo de agenda completo
> Documento de referencia para Code. No borrar ni mover. Actualizar si cambia el flujo.

---

## Visión general

```
Gina (cuestionario completo)
  → Supabase guarda lead + calificación automática
  → Cron diario → mail resumen a Silvana
  → Silvana lee perfil completo → pulsa "Habilitar agenda"
  → Endpoint genera código único → mail cálido al cliente
  → Cliente entra a /agenda?code= → elige slot en Cal.com
  → Cal.com confirma → notifica a Silvana → bloquea slot
  → Si se cambia de fecha o se cancela, el panel se actualiza solo
  → Recordatorios automáticos 24hs y 1h antes (Cal.com nativo)
  → Recordatorio a Silvana 1h antes con resumen del perfil
```

---

## Pieza 1 — Calificación en Supabase (ya implementado, migrado desde Airtable el 2026-07-12)

Gina guarda el lead completo en Supabase (tabla `leads`) con todos los campos del flujo.
La calificación se almacena en la columna **`calificacion`** con tres valores
(`lib/gina/scoring.ts`):
- `potencial` — los leads antiguos pueden tener `potencial-alto`; se tratan igual
- `en-desarrollo`
- `bajo`

---

## Pieza 2 — Mail diario a Silvana

**Cuándo:** todos los días a las 07:00 UTC (08:00 en España en invierno, 09:00 en verano). En el plan
gratuito de Vercel puede salir en cualquier momento de esa hora.
**Quién lo dispara:** Vercel Cron Jobs (`vercel.json`) → llama a `/api/admin/resumen-diario`.
**Autenticación del endpoint:** header `Authorization: Bearer` con `CRON_SECRET` (el que manda Vercel)
o `INTERNAL_API_SECRET` (llamadas a mano).
**Si deja de salir:** `/api/admin/salud` avisa pasadas 26 horas sin una ejecución correcta.

### Contenido del mail

**Asunto:** `Tu Lugar en Galicia — Resumen de leads · [fecha]`

**Cuerpo:**

1. Leads `potencial` — tarjeta por cada uno con:
   - Nombre completo
   - Ciudad de destino
   - País de origen
   - Plazo de llegada
   - Resumen de 2-3 líneas generado automáticamente desde los campos de Supabase
   - Días sin respuesta (urgencia visual: > 3 días = naranja, > 7 días = rojo)
   - Botón **"Ver perfil completo"** → `/admin/lead/[recordId]` (página privada)
   - Botón **"Ver PDF"** → el Plan Estratégico del lead
   - Botón **"Habilitar agenda"** → abre el perfil en ese botón. Si ya tiene un código vigente o una
     cita, en su lugar lo dice

2. Leads `en-desarrollo` — mismo formato pero agrupados en una sección separada.

3. Leads `bajo` — una sola línea, con los de los últimos 7 días: *"X personas consultaron esta semana y no califican de momento."* Sin nombres ni detalles.

**Remitente:** `gina@tulugarengalicia.com` (cuando el dominio esté activo), hasta entonces el dominio de Resend.
**Destinatario:** email de Silvana (variable de entorno `SILVANA_EMAIL`).

---

## Pieza 3 — Página de perfil completo `/admin/lead/[recordId]`

Página privada, solo accesible desde el link del mail (no indexada, no en el nav).
**Autenticación:** token firmado en el link (HMAC con `INTERNAL_API_SECRET` + recordId + fecha). Expira en 24 horas (reducido de 72h, A15 resuelto).

### Contenido
- Todos los campos que respondió en Gina, con etiquetas legibles (no los keys técnicos)
- Score / calificación con color
- Fecha y hora en que completó el cuestionario
- Días transcurridos desde entonces
- Historial de interacciones previas si las hay
- Botón **"Habilitar agenda"** — mismo que en el mail

---

## Pieza 4 — Endpoint `/api/admin/habilitar-agenda/[recordId]`

**Método:** POST
**Autenticación:** token del link (mismo sistema que el perfil).

**Qué hace:**
1. Verifica que el lead existe, tiene email y no tiene un código **vigente** (uno vencido se reemplaza)
2. Genera un código único: 8 caracteres alfanuméricos en mayúsculas (ej: `X7KP2QNR`)
3. Guarda el código en Supabase en la columna `codigo_agenda`
4. Guarda `fecha_habilitacion` en Supabase
5. Dispara Resend → mail cálido al cliente (ver Pieza 5)
6. Responde con `{ ok: true }` → el botón del perfil muestra que quedó habilitado

Si el código se guardó pero el correo no salió, responde además con `warning` y `codigo`, y el perfil
muestra el enlace para enviárselo a mano.

---

## Pieza 5 — Mail al cliente cuando se habilita su agenda

**Asunto:** `Tu cita con Tu Lugar en Galicia está lista, [nombre]`

**Tono:** cálido, cercano, profesional. No corporativo.

**Texto actual** (`buildAgendaEmail`, en `lib/admin/email.ts`):

```
Hola [nombre],

Revisamos tu historia con atención y nos alegra mucho decirte
que creemos que podemos acompañarte en este proceso. Lo que
describes es exactamente el tipo de situación en la que más
podemos ayudar.

El siguiente paso es una videollamada de unos 30 minutos para 
conocernos, entender mejor tu situación y explicarte cómo 
trabajamos. Sin compromisos.

Para agendar tu cita, solo necesitas:

  1. Entrar a la página de tu cita
  2. Ingresar tu código personal: [CÓDIGO]
  3. Elegir el día y horario que mejor te quede

[BOTÓN: Ir a mi cita →]

Tu código es personal e intransferible. Tienes 7 días para 
usarlo antes de que expire.

Si tienes alguna pregunta antes de la llamada, puedes escribirnos 
directamente respondiendo este mail.

¡Nos vemos pronto!

El equipo
Tu Lugar en Galicia
```

**Remitente:** `silvana@tulugarengalicia.com` (cuando el dominio esté activo).

---

## Pieza 6 — Expiración de código y alerta de seguimiento

**Expiración:** 7 días desde `fecha_habilitacion`.

Que un código esté vencido **se calcula con su fecha** (`lib/admin/agenda.ts`); no se escribe en la base
ni lo hace ninguna tarea programada. Hasta diciembre de 2026 una tarea diaria guardaba la palabra
`expirado` en `codigo_agenda`. Esa columna es única, así que solo cabía un código vencido en toda la
tabla y del segundo en adelante no vencía ninguno. Esa tarea (`/api/admin/expirar-codigos`) ya no existe.

Si el código venció sin que el cliente agendara, durante los 7 días siguientes aparece en el mail diario
de Silvana, en la sección "Seguimiento pendiente", con botones para generar otro código, ver el perfil y
ver el PDF.

Si el cliente no abrió el mail en 48hs (detectable con Resend tracking):
- En el mail diario de Silvana aparece una alerta suave: *"[nombre] aún no abrió el mail con su código."*
- **Pendiente de activar con dominio propio:** requiere webhook de Resend (eventos `email.opened`).
  Guardar la fecha de apertura en `campos_custom` (jsonb, sin migración — ver `docs/crm-supabase-fase0.md` §1.3)
  o agregar una columna `mail_abierto` si se vuelve un campo consultado con frecuencia.
  El cron lee ese valor para incluir la alerta en el resumen.

---

## Pieza 7 — Webhook Cal.com ✅

**Archivo:** `app/api/webhooks/calcom/route.ts`

**Configuración en panel Cal.com (no requiere código):**
- Recordatorio automático 24hs antes → mail al cliente con fecha, hora y link
- Recordatorio automático 1 hora antes → mail breve al cliente
- Notificación a Silvana al confirmar cita → mail automático de Cal.com

**Webhook Cal.com → `POST /api/webhooks/calcom`:**
- Verifica firma HMAC-SHA256 via header `X-Cal-Signature-256` con `CALCOM_WEBHOOK_SECRET`
- Procesa tres eventos; devuelve `{ ok: true }` para el resto:
  - `BOOKING_CREATED` — anota la cita y avisa a Silvana
  - `BOOKING_RESCHEDULED` — la cambia a la fecha nueva y avisa a Silvana
  - `BOOKING_CANCELLED` — borra la cita anotada, solo si es la misma que se canceló, para que no salga
    el recordatorio de una hora antes. De la cancelación ya avisa Cal.com
- Extrae nombre, email, `startTime` y `location` del payload
- Busca el lead en Supabase por email (`findLeadByEmail`, en `lib/admin/leadsRepo.ts`). Si esa persona
  tiene varios, elige el último al que se le habilitó la agenda. Si no hay ninguno, avisa igual a Silvana
- Actualiza: `citaAgendada: true` (booleano real, ya no el string `'true'` heredado de Airtable), `fechaCita` (ISO timestamp), `horaCita` y `plataformaVideollamada` (estos dos últimos sin columna propia — se guardan en `campos_custom`)
- Envía mail de confirmación a Silvana con nombre, fecha, hora, plataforma y link al perfil
- Siempre devuelve `{ ok: true }` — nunca bloquea Cal.com ante errores internos

**Variable de entorno nueva:** `CALCOM_WEBHOOK_SECRET`
- Obtener en: Cal.com → Settings → Developer → Webhooks → crear webhook
- URL: `https://tulugarengalicia.com/api/webhooks/calcom`
- Eventos: `BOOKING_CREATED`, `BOOKING_RESCHEDULED` y `BOOKING_CANCELLED`. **Falta marcar los dos
  últimos en el panel de Cal.com**: sin eso, un cambio de fecha o una cancelación no llegan

**Campos en Supabase** (columnas reales de la tabla `leads`, creadas por migración — ver `docs/crm-supabase-fase0.md` §1.4; ya no se crean a mano como en Airtable):
| Campo | Descripción |
|---|---|
| `cita_agendada` | `boolean` real — `true` cuando el cliente reservó |
| `fecha_cita` | ISO timestamp del `startTime` de Cal.com (para comparación en recordatorio) |
| `horaCita` | Sin columna propia — vive en `campos_custom` (jsonb), hora formateada en hora España (ej: `10:00`) |
| `plataformaVideollamada` | Sin columna propia — vive en `campos_custom` (jsonb): Meet / Zoom / URL / WhatsApp |

---

## Pieza 8 — Recordatorio a Silvana 1h antes ✅

**Archivo:** `app/api/admin/recordatorio-silvana/route.ts`

**Cuándo:** cron horario `0 * * * *` (minuto 0 de cada hora UTC).

> **Trigger:** Worker de Cloudflare — `workers/tareas-programadas` (secreto `WORKER_API_SECRET`).
> No vive en `vercel.json` porque Vercel Hobby solo permite crons diarios.

**Lógica:**
- `getLeadsConCitaProxima()` en `lib/admin/leadsRepo.ts`: filtra leads con `cita_agendada = true` cuya `fecha_cita` (ISO) cae entre `Date.now()` y `Date.now() + 75 minutos`
- Si no hay citas próximas: devuelve `{ ok: true, enviados: 0 }` sin enviar mail
- Si hay citas: envía mail a Silvana con tarjeta por cada lead

**Contenido de cada tarjeta:**
- Nombre del cliente, email
- Minutos exactos hasta la cita
- Fecha larga y hora (hora España)
- Ciudad destino, país origen, plazo de llegada, presupuesto
- Situación laboral
- Plataforma de videollamada (con link clicable si es URL)
- Botón "Ver perfil completo →" con token HMAC válido 24h

---

## Pieza 9 — `/agenda?code=` (ya implementado)

- La página consulta Supabase (`validateCodigoAgenda` en `lib/admin/leadsRepo.ts`): el código tiene que
  existir y no haber vencido. Si Supabase no responde, se muestra la página pública
- Un código con el que ya se reservó sigue abriendo la página hasta que vence

---

## Variables de entorno necesarias

```
SILVANA_EMAIL                    — email de Silvana para mails internos
INTERNAL_API_SECRET              — firma los enlaces del mail y permite llamar a los endpoints a mano
RESEND_API_KEY                   — envío de los mails
CALCOM_WEBHOOK_SECRET            — firma HMAC del webhook de Cal.com (Pieza 7)
NEXT_PUBLIC_SITE_URL             — tulugarengalicia.com (cuando llegue el dominio)
CRON_SECRET                      — Vercel lo manda al llamar al resumen diario
WORKER_API_SECRET                — lo manda el Worker de Cloudflare (Pieza 8)
```

---

## Orden de implementación recomendado

1. Pieza 4 — endpoint habilitar-agenda (núcleo del flujo)
2. Pieza 5 — mail al cliente (Resend, usa dominio actual como fallback)
3. Pieza 3 — página perfil completo `/admin/lead/[recordId]`
4. Pieza 2 — mail diario a Silvana + cron
5. Pieza 9 — validación dinámica contra Supabase (reemplaza array hardcodeado)
6. Pieza 6 — expiración de códigos
7. Pieza 7 — webhook Cal.com
8. Pieza 8 — recordatorio a Silvana

**Bloqueado hasta dominio `tulugarengalicia.com`:** remitentes con dominio propio en Resend.
**No bloqueado:** todo lo demás puede construirse con el dominio de Resend actual como fallback.

---

## Estado actual

| Pieza | Estado |
|---|---|
| 1 — Calificación Supabase | ✅ hecho |
| 2 — Mail diario Silvana | ✅ hecho |
| 3 — Página perfil `/admin/lead/` | ✅ hecho |
| 4 — Endpoint habilitar-agenda | ✅ hecho |
| 5 — Mail cálido al cliente | ✅ hecho (template en `lib/admin/email.ts`) |
| 6 — Expiración + alertas | ✅ hecho |
| 7 — Webhook Cal.com | ✅ hecho (`app/api/webhooks/calcom/route.ts`) |
| 8 — Recordatorio Silvana 1h antes | ✅ hecho (`app/api/admin/recordatorio-silvana/route.ts`) |
| 9 — Validación dinámica /agenda | ✅ hecho |
