import { createHmac, timingSafeEqual } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { findLeadByEmail, patchRecord } from '@/lib/admin/leadsRepo'
import { generateScopedToken } from '@/lib/admin/tokens'
import { sendEmail, escapeHtml, buildEmailShell } from '@/lib/admin/email'
import { TIMEZONE } from '@/lib/config/site'

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://tu-lugar-en-galicia.vercel.app'

// ── Verificación de firma Cal.com ─────────────────────────────────────────────

function verifySignature(rawBody: string, sig: string | null): boolean {
  const secret = process.env.CALCOM_WEBHOOK_SECRET
  if (!secret || !sig) return false
  // Cal.com envía: sha256=<hex> o solo <hex>
  const sigHex  = sig.startsWith('sha256=') ? sig.slice(7) : sig
  const expected = createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex')
  try {
    const a = Buffer.from(expected, 'hex')
    const b = Buffer.from(sigHex,   'hex')
    return a.length === b.length && timingSafeEqual(a, b)
  } catch {
    return false
  }
}

// ── Tipos del payload Cal.com ─────────────────────────────────────────────────

interface CalPayload {
  triggerEvent: string
  /** Falta en los eventos que no se atienden (MEETING_STARTED, por ejemplo, va sin envoltorio). */
  payload?: {
    startTime?: string
    attendees?: Array<{ name?: string; email?: string }>
    location?: string
  }
}

/** Eventos que dejan una cita en pie, con el título del mail que recibe Silvana. */
const TITULOS: Record<string, string> = {
  BOOKING_CREATED: 'Nueva cita',
  BOOKING_RESCHEDULED: 'Cita cambiada de fecha',
}

// ── Helpers de formato ────────────────────────────────────────────────────────

function formatFechaLarga(iso: string): string {
  return new Date(iso).toLocaleDateString('es-ES', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
    timeZone: TIMEZONE,
  })
}

function formatHora(iso: string): string {
  return new Date(iso).toLocaleTimeString('es-ES', {
    hour: '2-digit', minute: '2-digit',
    timeZone: TIMEZONE,
  })
}

// ── Template de mail de confirmación a Silvana ────────────────────────────────

function buildConfirmacionEmail(
  titulo:     string,
  nombre:     string,
  email:      string,
  fechaLarga: string,
  hora:       string,
  plataforma: string,
  /** `null` si la persona reservó con un correo que no es el de ningún lead. */
  profileUrl: string | null,
): string {
  const fechaCap  = fechaLarga.charAt(0).toUpperCase() + fechaLarga.slice(1)
  const nombreSafe     = escapeHtml(nombre)
  const emailSafe       = escapeHtml(email)
  const plataformaSafe = escapeHtml(plataforma)

  const pie = profileUrl
    ? `<a href="${profileUrl}"
                       style="display:inline-block;padding:10px 20px;background:#1E1C19;color:#ffffff;
                              text-decoration:none;border-radius:4px;font-size:12px;font-weight:500;
                              letter-spacing:0.04em;font-family:Arial,sans-serif;">
                      Ver perfil completo &rarr;
                    </a>`
    : `<p style="margin:0;font-family:Arial,sans-serif;font-size:13px;line-height:1.6;color:#555;">
                      Este correo no es el de ningún lead del panel: puede haber reservado con otro
                      distinto del que dejó en el cuestionario.
                    </p>`

  const rows = `
          <tr>
            <td style="background:#1E1C19;padding:20px 28px;border-radius:8px 8px 0 0;">
              <p style="margin:0 0 4px;font-family:Arial,sans-serif;font-size:10px;color:#D4B96A;
                         letter-spacing:0.12em;text-transform:uppercase;">
                Tu Lugar en Galicia &mdash; Admin
              </p>
              <p style="margin:0;font-family:Georgia,serif;font-size:18px;color:#FFFCF7;font-weight:400;">
                &#10003; ${titulo}
              </p>
            </td>
          </tr>

          <tr>
            <td style="background:#FFFCF7;padding:24px 28px 28px;border-radius:0 0 8px 8px;">

              <div style="background:#e8f5e9;border:1px solid #c8e6c9;border-radius:6px;padding:16px 20px;margin-bottom:20px;">
                <p style="margin:0 0 4px;font-family:Arial,sans-serif;font-size:16px;font-weight:600;color:#1E1C19;">
                  ${nombreSafe}
                </p>
                <p style="margin:0;font-family:Arial,sans-serif;font-size:13px;color:#555;">
                  ${emailSafe}
                </p>
              </div>

              <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:20px;border:1px solid #e0d8cc;border-radius:6px;overflow:hidden;">
                <tr>
                  <td style="padding:12px 16px;border-bottom:1px solid #e0d8cc;background:#FAFAF8;">
                    <span style="font-family:Arial,sans-serif;font-size:11px;color:#888480;
                                 text-transform:uppercase;letter-spacing:0.06em;display:block;margin-bottom:3px;">
                      Fecha
                    </span>
                    <span style="font-family:Arial,sans-serif;font-size:14px;color:#1E1C19;">
                      &#128197; ${fechaCap}
                    </span>
                  </td>
                </tr>
                <tr>
                  <td style="padding:12px 16px;border-bottom:1px solid #e0d8cc;background:#FAFAF8;">
                    <span style="font-family:Arial,sans-serif;font-size:11px;color:#888480;
                                 text-transform:uppercase;letter-spacing:0.06em;display:block;margin-bottom:3px;">
                      Hora (hora España)
                    </span>
                    <span style="font-family:Arial,sans-serif;font-size:14px;color:#1E1C19;">
                      &#128336; ${hora}
                    </span>
                  </td>
                </tr>
                <tr>
                  <td style="padding:12px 16px;background:#FAFAF8;">
                    <span style="font-family:Arial,sans-serif;font-size:11px;color:#888480;
                                 text-transform:uppercase;letter-spacing:0.06em;display:block;margin-bottom:3px;">
                      Plataforma
                    </span>
                    <span style="font-family:Arial,sans-serif;font-size:14px;color:#1E1C19;">
                      &#128250; ${plataformaSafe}
                    </span>
                  </td>
                </tr>
              </table>

              <table cellpadding="0" cellspacing="0">
                <tr>
                  <td>
                    ${pie}
                  </td>
                </tr>
              </table>

              <p style="font-family:Arial,sans-serif;font-size:11px;color:#B0ADA8;
                         margin-top:24px;border-top:1px solid #e0d8cc;padding-top:14px;">
                Generado autom&aacute;ticamente &middot; Tu Lugar en Galicia Admin
              </p>

            </td>
          </tr>`

  return buildEmailShell({
    tableWidth: 640,
    tableStyle: 'max-width:640px;width:100%;',
    outerPadding: '28px 16px',
    rows,
  })
}

// ── Handler ───────────────────────────────────────────────────────────────────

export async function POST(req: NextRequest): Promise<NextResponse> {
  const rawBody = await req.text()

  // Cal.com usa X-Cal-Signature-256 (Next.js lo expone en minúsculas)
  const sig = req.headers.get('x-cal-signature-256') ?? req.headers.get('cal-signature')

  if (!verifySignature(rawBody, sig)) {
    console.warn('[calcom] Firma inválida — posible llamada no autorizada')
    return NextResponse.json({ error: 'Firma inválida' }, { status: 401 })
  }

  let data: CalPayload
  try {
    data = JSON.parse(rawBody) as CalPayload
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 })
  }

  const cancelada = data.triggerEvent === 'BOOKING_CANCELLED'
  if (!cancelada && !Object.hasOwn(TITULOS, data.triggerEvent)) {
    return NextResponse.json({ ok: true })
  }

  const { startTime, attendees, location } = data.payload ?? {}
  const clientEmail = attendees?.[0]?.email

  if (!clientEmail || !startTime || Number.isNaN(Date.parse(startTime))) {
    console.error(`[calcom] Payload ${data.triggerEvent} incompleto — faltan campos: startTime o attendees`)
    return NextResponse.json({ ok: true }) // no bloquear Cal.com
  }

  const titulo     = TITULOS[data.triggerEvent]
  const nombre     = attendees?.[0]?.name || clientEmail
  const fechaLarga = formatFechaLarga(startTime)
  const horaCita   = formatHora(startTime)
  const plataforma = location && location !== 'integrations:google_meet' && location !== 'integrations:zoom_video'
    ? location
    : location === 'integrations:google_meet' ? 'Google Meet'
    : location === 'integrations:zoom_video'  ? 'Zoom'
    : 'Por confirmar'

  let record
  try {
    record = await findLeadByEmail(clientEmail)
  } catch (err) {
    console.error(`[calcom] Error buscando lead por email — ts: ${new Date().toISOString()}`, err instanceof Error ? err.name : 'unknown')
    // Continuamos sin lead — al menos notificamos a Silvana
  }

  if (cancelada) {
    // Solo si es la cita anotada: cancelar una reserva vieja no puede borrar la vigente.
    // A Silvana ya le avisa Cal.com; acá importa que no salga el recordatorio de una hora antes.
    if (record && Date.parse(String(record.fields.fechaCita)) === Date.parse(startTime)) {
      try {
        await patchRecord(record.id, { citaAgendada: false, fechaCita: null, horaCita: null, plataformaVideollamada: null })
      } catch (err) {
        console.error(`[calcom] no se pudo anular la cita — recordId: ${record.id}, ts: ${new Date().toISOString()}`, err instanceof Error ? err.name : 'unknown')
      }
    }
    return NextResponse.json({ ok: true })
  }

  const silvanaEmail = process.env.SILVANA_EMAIL
  const tasks: Promise<unknown>[] = []

  if (record) {
    tasks.push(
      patchRecord(record.id, {
        citaAgendada:          true,
        fechaCita:             startTime,  // ISO string — usado en getLeadsConCitaProxima()
        horaCita,
        plataformaVideollamada: plataforma,
      }).catch(err => {
        console.error(`[calcom] update Supabase falló — recordId: ${record.id}, ts: ${new Date().toISOString()}`, err instanceof Error ? err.name : 'unknown')
      })
    )

    if (silvanaEmail) {
      const token      = generateScopedToken('admin', record.id)
      const profileUrl = `${SITE_URL}/admin/lead/${record.id}?token=${encodeURIComponent(token)}`
      tasks.push(
        sendEmail({
          to:      silvanaEmail,
          subject: `✓ ${titulo} — ${nombre} — ${fechaLarga}`,
          html:    buildConfirmacionEmail(titulo, nombre, clientEmail, fechaLarga, horaCita, plataforma, profileUrl),
        }).catch(err => {
          const status = err instanceof Error ? err.message.match(/^Resend error (\d+)/)?.[1] : undefined
          console.error(`[calcom] Resend error — recordId: ${record.id}, status: ${status ?? 'desconocido'}, ts: ${new Date().toISOString()}`)
        })
      )
    }
  } else {
    console.warn(`[calcom] ${data.triggerEvent} sin lead asociado en Supabase`)
    if (silvanaEmail) {
      tasks.push(
        sendEmail({
          to:      silvanaEmail,
          subject: `⚠ ${titulo} (lead no encontrado) — ${nombre} — ${fechaLarga}`,
          html:    buildConfirmacionEmail(titulo, nombre, clientEmail, fechaLarga, horaCita, plataforma, null),
        }).catch(err => {
          const status = err instanceof Error ? err.message.match(/^Resend error (\d+)/)?.[1] : undefined
          console.error(`[calcom] Resend error (sin lead) — status: ${status ?? 'desconocido'}, ts: ${new Date().toISOString()}`)
        })
      )
    }
  }

  await Promise.allSettled(tasks)

  return NextResponse.json({ ok: true })
}
