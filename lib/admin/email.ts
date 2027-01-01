/**
 * Envío de mails transaccionales vía Resend REST API.
 * No usa SDK — solo fetch para mantener dependencias mínimas.
 *
 * Variable de entorno:
 *   RESEND_API_KEY       — clave de Resend (obligatoria)
 *   RESEND_FROM_EMAIL    — dirección "from" (opcional; fallback: onboarding@resend.dev)
 */

import { textoDeRespuesta } from '@/lib/gina/etiquetas'

const FROM =
  process.env.RESEND_FROM_EMAIL ?? 'Tu Lugar en Galicia <onboarding@resend.dev>'

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? 'https://tu-lugar-en-galicia.vercel.app'

/**
 * Base absoluta para links que van DENTRO de un email.
 *
 * OJO — no confundir con el `SITE_URL` de lib/config/site.ts, que vale
 * "https://tulugarengalicia.com". Aquel es el dominio propio, todavía sin registrar
 * (pendiente S10 de docs/arranque.md §4), y sirve para canonical/OG, donde declarar la
 * URL futura es correcto. Un link de email tiene que resolver HOY: si un mail de
 * confirmación apuntara al dominio pendiente, nadie podría completar su registro.
 *
 * Se exporta para que lib/comunidad/email.ts use exactamente esta misma decisión en vez
 * de volver a elegir una base por su cuenta.
 */
export const EMAIL_BASE_URL = SITE_URL

/**
 * Escapa caracteres HTML especiales antes de interpolar texto de usuario en
 * un template de email. Sin esto, un nombre/mensaje con "<img onerror=...>"
 * se renderiza como HTML real en el cliente de correo del destinatario.
 */
export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** Una respuesta del lead lista para un mail: con las palabras del cuestionario y escapada. */
export function respuestaHtml(fields: Record<string, unknown>, campo: string): string {
  return escapeHtml(textoDeRespuesta(campo, fields[campo]))
}

interface EmailAttachment {
  filename: string
  /** Contenido en base64 — la API de Resend no acepta Buffer crudo en JSON. */
  content: string
}

interface EmailParams {
  to: string
  subject: string
  html: string
  replyTo?: string
  attachments?: EmailAttachment[]
}

export async function sendEmail({ to, subject, html, replyTo, attachments }: EmailParams): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) throw new Error('RESEND_API_KEY no configurado')

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: FROM,
      to,
      subject,
      html,
      ...(replyTo ? { reply_to: replyTo } : {}),
      ...(attachments && attachments.length > 0 ? { attachments } : {}),
    }),
    signal: AbortSignal.timeout(8000),
  })

  if (!res.ok) {
    const body = await res.text()
    throw new Error(`Resend error ${res.status}: ${body}`)
  }
}

/**
 * Esqueleto HTML compartido por todos los templates de email transaccional:
 * doctype/head, tabla centrada de ancho fijo, fondo exterior. Cada caller
 * arma sus propias filas (`rows`, ya como `<tr><td>...</td></tr>` completos)
 * para no perder el detalle visual propio de cada mail (paddings, colores de
 * cabecera, radios) — esto solo evita repetir el boilerplate de alrededor.
 */
export function buildEmailShell(params: {
  title?: string
  tableWidth: number
  tableStyle: string
  outerPadding?: string
  rows: string
}): string {
  const outerPadding = params.outerPadding ?? '40px 0'
  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />${params.title ? `
  <title>${params.title}</title>` : ''}
</head>
<body style="margin:0;padding:0;background:#f5f0e8;font-family:Georgia,serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f5f0e8;padding:${outerPadding};">
    <tr>
      <td align="center">
        <table width="${params.tableWidth}" cellpadding="0" cellspacing="0" style="${params.tableStyle}">
          ${params.rows}
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`
}

/**
 * Template de notificación inmediata a Silvana cuando alguien usa el formulario de contacto.
 */
export function buildContactoEmail(params: {
  nombre: string
  email: string
  telefono?: string
  mensaje: string
}): string {
  const nombre   = escapeHtml(params.nombre)
  const email    = escapeHtml(params.email)
  const telefono = params.telefono ? escapeHtml(params.telefono) : undefined
  const mensaje  = escapeHtml(params.mensaje)

  const rows = `
          <tr>
            <td style="background:#141210;padding:28px 40px;text-align:center;">
              <span style="font-family:Georgia,serif;font-size:22px;font-weight:400;font-style:italic;color:#D4AF6A;letter-spacing:0.06em;">
                Tu Lugar en Galicia
              </span>
            </td>
          </tr>
          <tr>
            <td style="padding:32px 40px;color:#2D2926;font-size:15px;line-height:1.7;">
              <p style="margin:0 0 8px;font-size:11px;font-weight:600;letter-spacing:0.1em;text-transform:uppercase;color:#B8943F;">
                Contacto directo — formulario web
              </p>
              <table cellpadding="0" cellspacing="0" style="width:100%;margin:20px 0;border:1px solid #E8E0D2;border-radius:6px;overflow:hidden;">
                <tr style="background:#F5F0E8;">
                  <td style="padding:10px 16px;font-size:12px;color:#696560;width:120px;">Nombre</td>
                  <td style="padding:10px 16px;font-size:14px;font-weight:500;color:#1E1C19;">${nombre}</td>
                </tr>
                <tr>
                  <td style="padding:10px 16px;font-size:12px;color:#696560;border-top:1px solid #E8E0D2;">Email</td>
                  <td style="padding:10px 16px;font-size:14px;font-weight:500;color:#1E1C19;border-top:1px solid #E8E0D2;">${email}</td>
                </tr>
                ${telefono ? `<tr style="background:#F5F0E8;">
                  <td style="padding:10px 16px;font-size:12px;color:#696560;border-top:1px solid #E8E0D2;">Teléfono</td>
                  <td style="padding:10px 16px;font-size:14px;font-weight:500;color:#1E1C19;border-top:1px solid #E8E0D2;">${telefono}</td>
                </tr>` : ''}
              </table>
              <p style="margin:20px 0 8px;font-size:12px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:#696560;">Mensaje</p>
              <div style="background:#F5F0E8;border-radius:6px;padding:16px 20px;font-size:14px;line-height:1.7;color:#1E1C19;white-space:pre-wrap;">${mensaje}</div>
              <p style="margin:28px 0 0;font-size:13px;color:#696560;">
                Puedes responder directamente a este mail para contactar a ${nombre}.
              </p>
            </td>
          </tr>
          <tr>
            <td style="background:#f5f0e8;padding:16px 40px;text-align:center;font-size:11px;color:#696560;font-family:Georgia,serif;">
              Formulario de contacto — Tu Lugar en Galicia
            </td>
          </tr>`

  return buildEmailShell({
    title: 'Nuevo contacto directo — Tu Lugar en Galicia',
    tableWidth: 600,
    tableStyle: 'background:#ffffff;border-radius:8px;overflow:hidden;max-width:600px;width:100%;',
    rows,
  })
}

/**
 * Template del mail de habilitación de agenda al cliente.
 * Voz del equipo, tú neutro (brand voice — voz-tu-lugar-en-galicia skill).
 */
export function buildAgendaEmail(nombre: string, codigo: string): string {
  const primerNombre = escapeHtml(nombre.split(' ')[0] || nombre)
  const agendaUrl   = `${SITE_URL}/agenda?code=${codigo}`

  const rows = `
          <!-- Cabecera -->
          <tr>
            <td style="background:#141210;padding:28px 40px;text-align:center;">
              <span style="font-family:Georgia,serif;font-size:22px;font-weight:400;font-style:italic;color:#D4AF6A;letter-spacing:0.06em;">
                Tu Lugar en Galicia
              </span>
            </td>
          </tr>

          <!-- Cuerpo -->
          <tr>
            <td style="padding:40px 40px 32px;color:#2D2926;font-size:16px;line-height:1.7;">

              <p style="margin:0 0 20px;">Hola ${primerNombre},</p>

              <p style="margin:0 0 20px;">
                Revisamos tu historia con atención y nos alegra mucho decirte que creemos que
                podemos acompañarte en este proceso. Lo que describes es exactamente el tipo de
                situación en la que más podemos ayudar.
              </p>

              <p style="margin:0 0 20px;">
                El siguiente paso es una videollamada de unos 30 minutos para conocernos,
                entender mejor tu situación y explicarte cómo trabajamos. Sin compromisos.
              </p>

              <p style="margin:0 0 12px;font-weight:600;">Para agendar tu cita, solo necesitas:</p>

              <ol style="margin:0 0 28px;padding-left:20px;">
                <li style="margin-bottom:8px;">
                  Entrar a
                  <a href="${SITE_URL}/agenda"
                     style="color:#7A5F22;text-decoration:none;border-bottom:1px solid #7A5F22;">
                    la página de tu cita
                  </a>
                </li>
                <li style="margin-bottom:8px;">
                  Ingresar tu código personal:
                  <strong style="letter-spacing:0.12em;color:#141210;font-size:18px;">${codigo}</strong>
                </li>
                <li style="margin-bottom:8px;">Elegir el día y horario que mejor te quede</li>
              </ol>

              <!-- Botón CTA -->
              <table cellpadding="0" cellspacing="0" style="margin:0 0 32px;">
                <tr>
                  <td style="background:#B8943F;border-radius:4px;">
                    <a href="${agendaUrl}"
                       style="display:inline-block;padding:14px 32px;font-family:Georgia,serif;
                              font-size:14px;font-weight:500;letter-spacing:0.08em;
                              color:#141210;text-decoration:none;text-transform:uppercase;">
                      Ir a mi cita →
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin:0 0 20px;font-size:13px;color:#696560;">
                Tu código es personal e intransferible. Tienes 7 días para usarlo antes de que expire.
              </p>

              <p style="margin:0 0 28px;">
                Si tienes alguna pregunta antes de la llamada, puedes escribirnos directamente
                respondiendo este mail.
              </p>

              <p style="margin:0;">¡Nos vemos pronto!</p>
              <p style="margin:8px 0 0;font-style:italic;color:#2D2926;">
                El equipo<br />
                <span style="font-size:13px;color:#696560;">Tu Lugar en Galicia</span>
              </p>

            </td>
          </tr>

          <!-- Footer legal -->
          <tr>
            <td style="background:#f5f0e8;padding:20px 40px;text-align:center;
                        font-size:11px;color:#696560;font-family:Georgia,serif;">
              Recibiste este mail porque completaste el cuestionario de Tu Lugar en Galicia.
            </td>
          </tr>`

  return buildEmailShell({
    title: 'Tu cita con Tu Lugar en Galicia está lista',
    tableWidth: 600,
    tableStyle: 'background:#ffffff;border-radius:8px;overflow:hidden;max-width:600px;width:100%;',
    rows,
  })
}

/**
 * Template del mail que entrega el Plan Estratégico (PDF adjunto) al cliente,
 * a la dirección que declaró en el cuestionario de Gina. Voz del equipo, tú
 * neutro (brand voice — voz-tu-lugar-en-galicia skill).
 */
export function buildPlanEmail(nombre: string): string {
  const primerNombre = escapeHtml(nombre.split(' ')[0] || nombre)

  const rows = `
          <tr>
            <td style="background:#141210;padding:28px 40px;text-align:center;">
              <span style="font-family:Georgia,serif;font-size:22px;font-weight:400;font-style:italic;color:#D4AF6A;letter-spacing:0.06em;">
                Tu Lugar en Galicia
              </span>
            </td>
          </tr>
          <tr>
            <td style="padding:40px 40px 32px;color:#2D2926;font-size:16px;line-height:1.7;">
              <p style="margin:0 0 20px;">Hola ${primerNombre},</p>
              <p style="margin:0 0 20px;">
                Con todo lo que nos contaste armamos tu Plan Estratégico personalizado:
                los trámites que te tocan, en el orden en que conviene hacerlos, según tu
                situación concreta. Lo encontrarás adjunto en PDF.
              </p>
              <p style="margin:0 0 28px;">
                Cualquier duda que te surja al leerlo, puedes escribirnos directamente
                respondiendo este mail.
              </p>
              <p style="margin:0;">Un saludo,</p>
              <p style="margin:8px 0 0;font-style:italic;color:#2D2926;">
                El equipo<br />
                <span style="font-size:13px;color:#696560;">Tu Lugar en Galicia</span>
              </p>
            </td>
          </tr>
          <tr>
            <td style="background:#f5f0e8;padding:20px 40px;text-align:center;
                        font-size:11px;color:#696560;font-family:Georgia,serif;">
              Recibiste este mail porque completaste el cuestionario de Tu Lugar en Galicia.
            </td>
          </tr>`

  return buildEmailShell({
    title: 'Tu Plan Estratégico — Tu Lugar en Galicia',
    tableWidth: 600,
    tableStyle: 'background:#ffffff;border-radius:8px;overflow:hidden;max-width:600px;width:100%;',
    rows,
  })
}

/**
 * Alerta interna a Silvana cuando el envío automático del Plan Estratégico al
 * cliente falla — sin esto, el único rastro era un console.error (auditoría
 * de sesión 2026-07-19: "no depender de revisar logs manualmente").
 */
export function buildPlanEmailFallidoAlerta(params: { nombre: string; email: string; leadId: string }): string {
  const nombre = escapeHtml(params.nombre)
  const email = escapeHtml(params.email)
  const leadId = escapeHtml(params.leadId)

  const rows = `
          <tr>
            <td style="background:#141210;padding:24px 40px;text-align:center;">
              <span style="font-family:Georgia,serif;font-size:18px;font-weight:400;font-style:italic;color:#D4AF6A;letter-spacing:0.06em;">
                Tu Lugar en Galicia — alerta interna
              </span>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 40px;color:#2D2926;font-size:15px;line-height:1.7;">
              <p style="margin:0 0 16px;font-size:11px;font-weight:600;letter-spacing:0.1em;text-transform:uppercase;color:#B8492F;">
                No se pudo enviar el Plan Estratégico al cliente
              </p>
              <table cellpadding="0" cellspacing="0" style="width:100%;margin:0 0 20px;border:1px solid #E8E0D2;border-radius:6px;overflow:hidden;">
                <tr style="background:#F5F0E8;">
                  <td style="padding:10px 16px;font-size:12px;color:#696560;width:120px;">Lead</td>
                  <td style="padding:10px 16px;font-size:14px;font-weight:500;color:#1E1C19;">${nombre}</td>
                </tr>
                <tr>
                  <td style="padding:10px 16px;font-size:12px;color:#696560;border-top:1px solid #E8E0D2;">Email</td>
                  <td style="padding:10px 16px;font-size:14px;font-weight:500;color:#1E1C19;border-top:1px solid #E8E0D2;">${email}</td>
                </tr>
                <tr style="background:#F5F0E8;">
                  <td style="padding:10px 16px;font-size:12px;color:#696560;border-top:1px solid #E8E0D2;">ID de lead</td>
                  <td style="padding:10px 16px;font-size:14px;font-weight:500;color:#1E1C19;border-top:1px solid #E8E0D2;">${leadId}</td>
                </tr>
              </table>
              <p style="margin:0;font-size:13px;color:#696560;">
                El cuestionario se guardó correctamente — solo falló el envío del PDF por mail.
                Descárgalo desde la ficha del lead y envíaselo manualmente.
              </p>
            </td>
          </tr>`

  return buildEmailShell({
    title: 'Fallo al enviar el Plan Estratégico',
    tableWidth: 560,
    tableStyle: 'background:#ffffff;border-radius:8px;overflow:hidden;max-width:560px;width:100%;',
    rows,
  })
}
