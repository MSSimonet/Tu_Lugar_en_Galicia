/**
 * POST /api/comunidad/gestionar/solicitar — manda el enlace para gestionar el propio perfil.
 *
 * LA REGLA QUE NO SE PUEDE ROMPER ACÁ: la respuesta es IDÉNTICA exista o no un perfil con ese
 * email. Si distinguiera los casos —por status, por texto, o por tardar distinto— este
 * endpoint se convertiría en un oráculo de "quién está registrado en el mapa", que es
 * exactamente el metadato que PII-01 vino a cerrar. Se puede probar con la dirección de
 * cualquier persona y no se aprende nada.
 *
 * Por eso el correo sale después de responder (`after`): si se esperara, un fallo de Resend o
 * de Upstash daría error solo para quien está registrado. El fallo queda en el log.
 */

import { after, NextRequest, NextResponse } from 'next/server'
import { Ratelimit } from '@upstash/ratelimit'
import { Redis } from '@upstash/redis'
import { esMismoOrigen } from '@/lib/seguridad/origen'
import { AVISO_TOPE_DE_CORREO, dentroDelTope } from '@/lib/seguridad/topes'
import { getRealIp } from '@/lib/utils/ip'
import { esEmailValido } from '@/lib/validation'
import { leerPerfilParaGestion } from '@/lib/comunidad/perfil'
import { crearSesionGestion } from '@/lib/comunidad/gestion'
import { sendEmail } from '@/lib/admin/email'
import { buildComunidadGestionEmail } from '@/lib/comunidad/email'

// Tope bajo: es un disparador de correos hacia terceros. 3 cada 10 minutos alcanza de sobra
// para alguien que se equivocó al tipear su email y frena el uso del endpoint como forma de
// molestar a una casilla ajena.
const ratelimit =
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
    ? new Ratelimit({
        redis: Redis.fromEnv(),
        limiter: Ratelimit.slidingWindow(3, '10 m'),
        analytics: false,
        prefix: 'ratelimit:comunidad-gestion-solicitar',
      })
    : null

async function enviarEnlace(email: string, nombre: string): Promise<void> {
  try {
    const sesion = await crearSesionGestion(email)
    if (!sesion) throw new Error('sin sesion')

    await sendEmail({
      to: email,
      subject: 'Gestiona tu perfil en Formando comunidad',
      html: buildComunidadGestionEmail({ nombre, id: sesion.id, token: sesion.token }),
    })
  } catch (err) {
    registrarFallo('no se pudo enviar el enlace', err)
  }
}

/** Sin volcar `err` crudo (A02): el mensaje de Supabase o de Resend puede arrastrar el email. */
function registrarFallo(que: string, err: unknown): void {
  console.error(
    `[comunidad/gestionar/solicitar] ${que} — ts: ${new Date().toISOString()}`,
    err instanceof Error ? err.name : 'unknown',
  )
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  if (!esMismoOrigen(req)) {
    return NextResponse.json({ error: 'Origen no permitido' }, { status: 403 })
  }

  if (!ratelimit) {
    console.error('[comunidad/gestionar] ratelimit no configurado — faltan variables de Upstash')
    return NextResponse.json({ error: 'Servicio no disponible' }, { status: 503 })
  }
  const ip = getRealIp(req)
  try {
    const { success } = await ratelimit.limit(ip)
    if (!success) {
      return NextResponse.json({ error: 'Demasiadas solicitudes. Inténtalo más tarde.' }, { status: 429 })
    }
  } catch {
    console.error('[comunidad/gestionar/solicitar] ratelimit error — dejando pasar la solicitud', { ts: Date.now() })
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Cuerpo de la solicitud inválido.' }, { status: 400 })
  }
  if (typeof body !== 'object' || body === null) {
    return NextResponse.json({ error: 'Datos inválidos.' }, { status: 400 })
  }

  const { email } = body as Record<string, unknown>
  // El formato SÍ se valida y sí devuelve error: eso no revela nada sobre quién está
  // registrado, solo que "asdf" no es una dirección.
  if (typeof email !== 'string' || !esEmailValido(email.trim())) {
    return NextResponse.json({ error: 'El email no es válido.' }, { status: 400 })
  }
  const emailLimpio = email.trim().toLowerCase()

  // El tope y el fallo de lectura responden igual para cualquier email, esté registrado o no.
  if (!(await dentroDelTope('correo-gestion', emailLimpio))) {
    return NextResponse.json({ error: AVISO_TOPE_DE_CORREO }, { status: 429 })
  }

  try {
    const perfil = await leerPerfilParaGestion(emailLimpio)
    if (perfil) after(() => enviarEnlace(emailLimpio, perfil.nombre))
  } catch (err) {
    registrarFallo('no se pudo leer el perfil', err)
    return NextResponse.json({ error: 'No se pudo enviar el enlace. Intenta de nuevo.' }, { status: 500 })
  }

  return NextResponse.json({ ok: true })
}
