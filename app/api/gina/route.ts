/**
 * app/api/gina/route.ts — Endpoint serverless del motor de Gina.
 *
 * POST /api/gina
 * Body: { sesion: GinaSession, respuesta: string | string[] }
 * Response: { sesionActualizada: GinaSession, siguientePaso: Paso }
 *
 * En Etapa 1 los pasos de tipo "llm" NO llaman a ninguna IA externa:
 * reciben el texto del usuario, lo guardan y devuelven el siguiente paso.
 */

import { NextRequest, NextResponse } from 'next/server'
import { procesarRespuesta, obtenerPaso, personalizarTexto } from '@/lib/gina/flowEngine'
import type { Paso } from '@/lib/gina/flowEngine'
import type { GinaSession } from '@/lib/gina/session'
import { faltaConsentimiento, limpiarRespuesta, normalizarSesion } from '@/lib/gina/sesionSegura'
import { saveLead, getLead } from '@/lib/leads'
import type { LeadData } from '@/lib/leads'
import { calcularCalificacion } from '@/lib/gina/scoring'
import { guardarTranscripcion } from '@/lib/gina/transcripcion'
import type { TranscripcionEntry } from '@/lib/gina/transcripcion'
import { Ratelimit } from '@upstash/ratelimit'
import { Redis } from '@upstash/redis'
import { esMismoOrigen } from '@/lib/seguridad/origen'
import { dentroDelTope } from '@/lib/seguridad/topes'
import { getRealIp } from '@/lib/utils/ip'
import { generateScopedToken } from '@/lib/admin/tokens'
import { armarPlan } from '@/lib/plan/armador'
import { generarPlanPdf } from '@/lib/plan/generarPdf'
import { nombreArchivoPlan } from '@/lib/plan/nombreArchivo'
import { sendEmail, buildPlanEmail, buildPlanEmailFallidoAlerta } from '@/lib/admin/email'
import { esEmailValido } from '@/lib/validation'

/**
 * Presupuesto de peticiones por IP.
 *
 * ANTES ERAN 60, Y ESE NÚMERO PRODUCÍA UN BUG REAL. El cálculo original —anotado acá— era
 * "máx. 44 pasos en la rama más larga del flow + 25% de margen = 60": o sea, calibrado para
 * UNA pasada exacta del cuestionario. Pero nadie completa un formulario de 44 preguntas de una
 * sola vez y a la primera. Quien abandona y vuelve a empezar, o edita una respuesta del medio
 * y re-responde lo que sigue, gasta una segunda tanda de peticiones y cruza el tope.
 *
 * Y cuando lo cruza, no falla al empezar: falla A MITAD del cuestionario, con todo lo
 * respondido en pantalla. Reportado el 2026-08-12 al responder "2" en p22_habitaciones.
 *
 * Medido antes de tocar el número (no estimado):
 *
 *   una conversación completa .................. 32 peticiones
 *   tope anterior .............................. 60 → ni dos conversaciones
 *   petición 61 ................................ 429, en mitad de la segunda
 *
 * El nuevo tope sale de la rama más larga (44) con 2 de margen, por 5 conversaciones. Deja lugar
 * de sobra para reintentos y ediciones sin dejar de ser un tope.
 *
 * Subirlo no aumenta el coste por petición: este endpoint NO llama al LLM (el flujo es
 * determinista, sale de flow.json; el tipo de paso `llm` está sin usar). Lo que sí cuesta —crear
 * un lead y mandar el Plan por correo— tiene topes propios, mucho más bajos (lib/seguridad/topes.ts).
 */
const PETICIONES_POR_CONVERSACION = 46
const CONVERSACIONES_POR_VENTANA = 5

const ratelimit =
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
    ? new Ratelimit({
        redis: Redis.fromEnv(),
        limiter: Ratelimit.slidingWindow(
          PETICIONES_POR_CONVERSACION * CONVERSACIONES_POR_VENTANA,
          '10 m',
        ),
        analytics: false,
        prefix: 'ratelimit:gina',
      })
    : null

/** Qué hace el servidor después de cada paso que guarda. */
type Guardado = {
  /** Calcula la calificación con lo que ya se respondió. */
  conCalificacion: boolean
  /** Llegó al final del cuestionario: la etiqueta sale de la calificación. */
  completo: boolean
  /** La despedida le dice a la persona que su Plan ya va en camino. */
  enviaPlan: boolean
}

function guardadoDelPaso(paso: Paso, siguientePasoId: string): Guardado | null {
  if (paso.accion === 'guardar_nivel1') return { conCalificacion: false, completo: false, enviaPlan: false }
  if (paso.accion === 'guardar_lead_completo') return { conCalificacion: true, completo: true, enviaPlan: true }
  // Salida temprana (lead-en-preparacion): la etiqueta ya viene en la sesión.
  if (paso.accion === 'guardar_lead_parcial') return { conCalificacion: true, completo: false, enviaPlan: false }
  // "No deseo continuar": las preguntas extra solo afinan el Plan —así las presenta Gina— y la
  // despedida es la misma. Antes esta rama anunciaba un correo que nunca se enviaba.
  if (paso.id === 'transicion_nivel2' && siguientePasoId === 'despedida') {
    return { conCalificacion: true, completo: false, enviaPlan: true }
  }
  return null
}

export async function POST(req: NextRequest) {
  if (!ratelimit) {
    console.error(
      '[gina] ratelimit no configurado — faltan UPSTASH_REDIS_REST_URL/UPSTASH_REDIS_REST_TOKEN en el entorno',
    )
    return NextResponse.json({ error: 'Servicio no disponible' }, { status: 503 })
  }

  const ip = getRealIp(req)
  try {
    const { success } = await ratelimit.limit(ip)
    if (!success) {
      return NextResponse.json(
        { error: 'Demasiadas solicitudes. Inténtalo más tarde.' },
        { status: 429 },
      )
    }
  } catch {
    console.error('[gina] ratelimit error — dejando pasar la solicitud', { ts: Date.now() })
  }

  // Fail-closed: se rechaza si falta el header Origin o si no es el de este mismo sitio.
  // Este endpoint solo recibe POST desde fetch() del navegador (GinaConversation.tsx)
  // — no hay cron, webhook ni llamada server-to-server que lo invoque, y los navegadores
  // modernos siempre envían Origin en requests POST (verificado en vivo: fetch same-origin
  // desde el propio sitio llega con Origin seteado). Un Origin ausente en este endpoint
  // solo puede venir de un cliente no-navegador (curl, script) — se rechaza.
  if (!esMismoOrigen(req)) {
    return NextResponse.json(
      { error: 'Origen no permitido' },
      { status: 403 },
    )
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 })
  }

  // La sesión la guarda el navegador: se reconstruye con lo que flow.json permite, y el leadId
  // solo se acepta con nuestra firma (ver lib/gina/sesionSegura.ts).
  const { sesion: sesionCruda, respuesta: respuestaCruda } = (body ?? {}) as Record<string, unknown>
  const sesion = normalizarSesion(sesionCruda)
  if (!sesion) {
    return NextResponse.json(
      { error: 'Sesión inválida. Por favor, recarga la página.' },
      { status: 400 },
    )
  }

  // Sin consentimiento no se guarda ni se envía nada: se vuelve a preguntar.
  if (faltaConsentimiento(sesion)) {
    return NextResponse.json({
      sesionActualizada: { ...sesion, pasoActual: 'rgpd' },
      siguientePaso: obtenerPaso('rgpd'),
      guardado: true,
    })
  }

  const paso = obtenerPaso(sesion.pasoActual)
  const respuesta = limpiarRespuesta(paso, respuestaCruda)
  if (respuesta === undefined) {
    return NextResponse.json({ error: 'Respuesta inválida' }, { status: 400 })
  }

  const { sesionActualizada, siguientePasoId } = procesarRespuesta(sesion, paso, respuesta)
  let siguientePaso = obtenerPaso(siguientePasoId)

  let sesionParaDevolver = sesionActualizada
  let guardado = true

  const guardar = guardadoDelPaso(paso, siguientePasoId)
  if (guardar) {
    // Todo lead necesita al menos nombre y email. En una conversación real ya se respondieron.
    if (!sesionActualizada.respuestas['nombreCompleto'] || !sesionActualizada.respuestas['email']) {
      return NextResponse.json(
        { error: 'Sesión inválida. Por favor, recarga la página.' },
        { status: 400 },
      )
    }
    if (!sesionActualizada.leadId && !(await dentroDelTope('gina-lead-nuevo', ip))) {
      return NextResponse.json(
        { error: 'Demasiadas solicitudes. Inténtalo más tarde.' },
        { status: 429 },
      )
    }

    const leadId = await conReintentos(() =>
      guardarEnSupabase(sesionActualizada, guardar.conCalificacion, guardar.completo),
    )
    if (leadId) {
      sesionParaDevolver = {
        ...sesionActualizada,
        leadId,
        leadIdSig: generateScopedToken('gina-sesion', leadId),
      }
      // Bloquea la respuesta mientras arma el PDF y llama a Resend (timeout 8 s), pero nunca la
      // hace fallar: el lead ya está guardado.
      if (guardar.enviaPlan && !(await enviarPlanPorEmail(leadId, ip))) {
        // La despedida normal dice "acabamos de enviar tu Plan": no se le dice a quien no lo recibió.
        siguientePaso = obtenerPaso('despedida_plan_pendiente')
        sesionParaDevolver = { ...sesionParaDevolver, pasoActual: siguientePaso.id }
      }
    } else if (paso.accion === 'guardar_nivel1') {
      // La conversación sigue: sin leadId, el próximo guardado inserta la fila entera.
      console.error('[gina] guardado inicial falló tras 3 intentos — el siguiente guardado hará insert')
    } else {
      guardado = false
      console.error(`[gina] guardado en ${paso.id} falló tras 3 intentos — lead perdido, revisar logs`)
    }
  }

  // ── Transcript de la conversación (Fase 2, ficha 360°) — guardado 100% aditivo ──
  // No modifica ninguno de los guardados de arriba: solo persiste, en paralelo, los
  // mensajes de este turno. Antes de que exista leadId
  // (bienvenida→p2_email) se acumulan en sesion.transcripcionPendiente; en cuanto
  // hay leadId, cada turno se persiste directo y el buffer queda vacío. Un fallo acá
  // nunca bloquea la respuesta al usuario ni afecta `guardado`.
  const nuevasEntradasTranscript = construirNuevasEntradas(paso, respuesta, siguientePaso, sesionActualizada)
  const leadIdParaTranscript = sesionParaDevolver.leadId
  if (leadIdParaTranscript) {
    const pendientes = [...(sesion.transcripcionPendiente ?? []), ...nuevasEntradasTranscript]
    try {
      await guardarTranscripcion(leadIdParaTranscript, pendientes)
    } catch (err) {
      console.error(
        `[gina] fallo guardando transcripción (no bloquea el flujo) — ts: ${new Date().toISOString()}`,
        err instanceof Error ? err.name : 'unknown',
      )
    }
    sesionParaDevolver = { ...sesionParaDevolver, transcripcionPendiente: [] }
  } else {
    sesionParaDevolver = {
      ...sesionParaDevolver,
      transcripcionPendiente: [...(sesion.transcripcionPendiente ?? []), ...nuevasEntradasTranscript],
    }
  }

  return NextResponse.json({
    sesionActualizada: sesionParaDevolver,
    siguientePaso,
    guardado,
  })
}

/** El texto de Gina tal como lo vio la persona, para el transcript. */
function textoMostrado(paso: Paso, sesion: GinaSession): string {
  const email = sesion.respuestas['email']
  return personalizarTexto(paso.texto, sesion.nombre, typeof email === 'string' ? email : '')
}

/** Traduce la respuesta cruda (value/values) a su label legible, si el paso tiene opciones. */
function formatearRespuestaUsuario(paso: Paso, respuesta: string | string[]): string {
  if (!paso.opciones || paso.opciones.length === 0) {
    return Array.isArray(respuesta) ? respuesta.join(', ') : String(respuesta)
  }
  const labelPorValor = new Map(paso.opciones.map((o) => [o.value, o.label]))
  const valores = Array.isArray(respuesta) ? respuesta : [respuesta]
  return valores.map((v) => labelPorValor.get(v) ?? v).join(', ')
}

/**
 * Arma las entradas nuevas del transcript para este turno: el mensaje de Gina que
 * se acaba de responder + la respuesta del usuario y, si el siguiente paso es
 * terminal ("fin"), también ese último mensaje de Gina — porque no va a haber
 * otro request que lo capture.
 */
function construirNuevasEntradas(
  paso: Paso,
  respuesta: string | string[],
  siguientePaso: Paso,
  sesion: GinaSession,
): TranscripcionEntry[] {
  const entradas: TranscripcionEntry[] = [
    { rol: 'gina', mensaje: textoMostrado(paso, sesion), pasoId: paso.id },
    { rol: 'usuario', mensaje: formatearRespuestaUsuario(paso, respuesta), pasoId: paso.id },
  ]

  if (siguientePaso.accion === 'fin' && siguientePaso.texto) {
    entradas.push({
      rol: 'gina',
      mensaje: textoMostrado(siguientePaso, sesion),
      pasoId: siguientePaso.id,
    })
  }

  return entradas
}

/**
 * Mapea las respuestas de la sesión al tipo LeadData y llama a saveLead.
 * Pasa sesion.leadId a saveLead: si existe hace update, si no hace insert.
 * Devuelve el id resultante (nuevo en insert, el mismo en update).
 *
 * REGLA: un campo se incluye SOLO si fue respondido en sesion.respuestas.
 * Sin defaults: un campo no preguntado llega como undefined y JSON.stringify lo omite.
 */
/**
 * esGuardadoCompleto: true SOLO para accion=guardar_lead_completo (llegó al paso atribucion).
 * Determina si la etiqueta se deriva de la calificación ('califica'/'seguimiento-futuro')
 * o se marca como 'incompleto'. La etiqueta 'lead-en-preparacion' ya en sesion.etiqueta
 * tiene prioridad y nunca se pisa.
 */
async function guardarEnSupabase(
  sesion: GinaSession,
  incluirCalificacion = false,
  esGuardadoCompleto = false,
): Promise<string> {
  const r = sesion.respuestas

  // Calificación: se calcula cuando hay datos suficientes (incluirCalificacion=true).
  // Se extrae aquí para reutilizarla en la derivación de etiqueta.
  const calificacion: LeadData['calificacion'] | undefined = incluirCalificacion
    ? calcularCalificacion({
        documentacion: r['documentacion'] as string | undefined,
        garantias: r['garantias'] as string[] | undefined,
        ingresosMensuales: r['ingresosMensuales'] as string | undefined,
        fechaLlegada: r['fechaLlegada'] as string | undefined,
        ciudadDestino: r['ciudadDestino'] as string | undefined,
        adultos: r['adultos'] as string | undefined,
        ninos: r['ninos'] as string | undefined,
        adolescentes: r['adolescentes'] as string | undefined,
        mascotas: r['mascotas'] as string | undefined,
        cantidadPerros: r['cantidadPerros'] as string | undefined,
        cantidadGatos: r['cantidadGatos'] as string | undefined,
        situacionLaboral: r['situacionLaboral'] as string | undefined,
        presupuestoMensual: r['presupuestoMensual'] as string | undefined,
        nivelEstudios: r['nivelEstudios'] as string | undefined,
      })
    : undefined

  // Etiqueta — reglas en orden de prioridad:
  // 1. 'lead-en-preparacion' ya asignada por el motor → no tocar
  // 2. Guardado completo + calificacion potencial → 'califica'
  // 3. Guardado completo + calificacion en-desarrollo|bajo → 'seguimiento-futuro'
  // 4. Cualquier otro guardado (nivel1, transicion_nivel2→no) → 'incompleto'
  const etiqueta: LeadData['etiqueta'] = sesion.etiqueta
    ? (sesion.etiqueta as LeadData['etiqueta'])
    : esGuardadoCompleto && calificacion
      ? (calificacion === 'potencial' ? 'califica' : 'seguimiento-futuro')
      : 'incompleto'

  const lead: Partial<LeadData> & Pick<LeadData, 'nombreCompleto' | 'email' | 'consentimientoRGPD'> = {
    // Siempre presentes (nombre y email se capturan antes de cualquier guardado)
    nombreCompleto: String(r['nombreCompleto'] ?? ''),
    email: String(r['email'] ?? ''),
    consentimientoRGPD: sesion.respuestas['rgpd'] === 'acepto',

    // Datos personales
    telefono: r['telefono'] ? String(r['telefono']) : undefined,
    // p3_origen escribe 'en_espana'|'fuera' en r['paisResidencia']; p3b_pais lo sobreescribe con el país real.
    // Usamos origenResidencia como decisor para evitar guardar los valores sentinel del flujo.
    paisResidencia:
      sesion.origenResidencia === 'en_espana'
        ? 'España'
        : sesion.origenResidencia === 'fuera' && r['paisResidencia']
          ? String(r['paisResidencia'])
          : undefined,
    fechaLlegada: r['fechaLlegada'] ? String(r['fechaLlegada']) : undefined,

    // Destino
    ciudadDestino: r['ciudadDestino'] ? (r['ciudadDestino'] as LeadData['ciudadDestino']) : undefined,

    // Composición familiar
    adultos: r['adultos'] ? (r['adultos'] as LeadData['adultos']) : undefined,
    ninos: r['ninos'] ? (r['ninos'] as LeadData['ninos']) : undefined,
    adolescentes: r['adolescentes'] ? (r['adolescentes'] as LeadData['adolescentes']) : undefined,

    // Mascotas
    mascotas: r['mascotas'] ? (r['mascotas'] as LeadData['mascotas']) : undefined,
    mascotaTipo: Array.isArray(r['mascotaTipo']) && (r['mascotaTipo'] as string[]).length > 0
      ? (r['mascotaTipo'] as LeadData['mascotaTipo'])
      : undefined,
    cantidadPerros: r['cantidadPerros'] ? (r['cantidadPerros'] as LeadData['cantidadPerros']) : undefined,
    cantidadGatos: r['cantidadGatos'] ? (r['cantidadGatos'] as LeadData['cantidadGatos']) : undefined,
    mascotaPeso: r['mascotaPeso'] ? (r['mascotaPeso'] as LeadData['mascotaPeso']) : undefined,

    // Situación legal y laboral
    documentacion: r['documentacion'] ? (r['documentacion'] as LeadData['documentacion']) : undefined,
    situacionLaboral: r['situacionLaboral'] ? (r['situacionLaboral'] as LeadData['situacionLaboral']) : undefined,
    ingresosMensuales: r['ingresosMensuales'] ? String(r['ingresosMensuales']) : undefined,
    garantias: Array.isArray(r['garantias']) && (r['garantias'] as string[]).length > 0
      ? (r['garantias'] as LeadData['garantias'])
      : undefined,

    // Preferencias de vivienda
    presupuestoMensual: r['presupuestoMensual'] ? (r['presupuestoMensual'] as LeadData['presupuestoMensual']) : undefined,
    tipoInmueble: r['tipoInmueble'] ? (r['tipoInmueble'] as LeadData['tipoInmueble']) : undefined,
    habitacionesMinimas: r['habitacionesMinimas'] ? (r['habitacionesMinimas'] as LeadData['habitacionesMinimas']) : undefined,
    amueblado: r['amueblado'] ? (r['amueblado'] as LeadData['amueblado']) : undefined,
    imprescindibles: Array.isArray(r['imprescindibles']) && (r['imprescindibles'] as string[]).length > 0
      ? (r['imprescindibles'] as LeadData['imprescindibles'])
      : undefined,
    comodidades: r['comodidades'] ? (r['comodidades'] as LeadData['comodidades']) : undefined,

    // Perfil adicional (Nivel 2)
    necesidadesEspeciales: r['necesidadesEspeciales'] ? (r['necesidadesEspeciales'] as LeadData['necesidadesEspeciales']) : undefined,
    profesion: r['profesion'] ? String(r['profesion']) : undefined,
    comoNosConociste: r['comoNosConociste'] ? (r['comoNosConociste'] as LeadData['comoNosConociste']) : undefined,
    cuentaBancaria: r['cuentaBancaria'] ? (r['cuentaBancaria'] as LeadData['cuentaBancaria']) : undefined,
    comprendeHonorarios: r['comprendeHonorarios'] ? (r['comprendeHonorarios'] as LeadData['comprendeHonorarios']) : undefined,
    tipoLicencia: r['tipoLicencia'] ? (r['tipoLicencia'] as LeadData['tipoLicencia']) : undefined,
    ciudadActual: r['ciudadActual'] ? String(r['ciudadActual']) : undefined,
    tiempoEnEspana: r['tiempoEnEspana'] ? (r['tiempoEnEspana'] as LeadData['tiempoEnEspana']) : undefined,
    objetivoBusqueda: r['objetivoBusqueda'] ? (r['objetivoBusqueda'] as LeadData['objetivoBusqueda']) : undefined,
    nivelEstudios: r['nivelEstudios'] ? (r['nivelEstudios'] as LeadData['nivelEstudios']) : undefined,

    comprendeServicio: true,

    etiqueta,
    fuenteLead: 'gina',

    modalidad:
      sesion.origenResidencia === 'fuera' ? 'antes-de-viajar'
      : sesion.origenResidencia === 'en_espana' ? 'ya-en-espana'
      : undefined,

    ...(calificacion ? { calificacion } : {}),
  }

  return saveLead(lead as LeadData, sesion.leadId)
}

/**
 * Arma el Plan Estratégico del lead recién guardado y lo envía por email a la
 * dirección que declaró en el cuestionario (lead.email), adjunto en PDF.
 * Nunca lanza — un fallo acá no debe impedir que la conversación termine
 * normalmente para el usuario; se registra en logs y se avisa a Silvana.
 * Devuelve si el correo salió.
 */
async function enviarPlanPorEmail(leadId: string, ip: string): Promise<boolean> {
  let lead: Awaited<ReturnType<typeof getLead>> | undefined
  try {
    lead = await getLead(leadId)

    if (!esEmailValido(lead.email ?? '')) {
      console.error(
        `[gina] Email del lead con formato inválido — no se envía el Plan. leadId: ${leadId}, ts: ${new Date().toISOString()}`,
      )
      return false
    }
    // La dirección la escribió alguien en un formulario público y nadie la verificó: sin estos
    // dos topes, el cuestionario servía para mandarle correos con adjunto a cualquiera.
    if (!(await dentroDelTope('correo-plan', lead.email)) || !(await dentroDelTope('gina-plan', ip))) {
      console.error(`[gina] Plan no enviado: tope diario alcanzado — leadId: ${leadId}, ts: ${new Date().toISOString()}`)
      return false
    }
    const planArmado = armarPlan({
      paisResidencia:        lead.paisResidencia,
      modalidad:             lead.modalidad,
      documentacion:         lead.documentacion,
      situacionLaboral:      lead.situacionLaboral,
      mascotas:              lead.mascotas,
      ninos:                 lead.ninos,
      adolescentes:          lead.adolescentes,
      cuentaBancaria:        lead.cuentaBancaria,
      tipoLicencia:          lead.tipoLicencia,
      nivelEstudios:         lead.nivelEstudios,
      presupuestoMensual:    lead.presupuestoMensual,
      garantias:             lead.garantias,
      fechaLlegada:          lead.fechaLlegada,
      necesidadesEspeciales: lead.necesidadesEspeciales,
      adultos:               lead.adultos,
    })
    const buffer = await generarPlanPdf(lead, planArmado)

    await sendEmail({
      to: lead.email,
      subject: 'Tu Plan Estratégico — Tu Lugar en Galicia',
      html: buildPlanEmail(lead.nombreCompleto),
      // El correo invita a responder; el remitente es una dirección que nadie lee.
      replyTo: process.env.SILVANA_EMAIL || undefined,
      attachments: [{ filename: nombreArchivoPlan(lead.nombreCompleto), content: buffer.toString('base64') }],
    })
    return true
  } catch (err) {
    console.error(
      `[gina] Error enviando el Plan Estratégico por email — leadId: ${leadId}, ts: ${new Date().toISOString()}`,
      err instanceof Error ? err.name : 'unknown',
    )
    // Alerta visible a Silvana — sin esto, un fallo de envío solo quedaba en logs
    // (auditoría de sesión 2026-07-19). Best-effort: si esta también falla, no hay
    // más fallback que el log de arriba.
    const adminEmail = process.env.SILVANA_EMAIL
    if (adminEmail) {
      try {
        await sendEmail({
          to: adminEmail,
          subject: `⚠️ Falló el envío del Plan Estratégico — ${lead?.nombreCompleto ?? leadId}`,
          html: buildPlanEmailFallidoAlerta({
            nombre: lead?.nombreCompleto ?? '(no disponible)',
            email: lead?.email ?? '(no disponible)',
            leadId,
          }),
        })
      } catch (alertErr) {
        console.error(
          `[gina] Además falló el envío de la alerta a Silvana — leadId: ${leadId}`,
          alertErr instanceof Error ? alertErr.name : 'unknown',
        )
      }
    } else {
      console.error('[gina] SILVANA_EMAIL no configurado — alerta de fallo omitida')
    }
    return false
  }
}

/**
 * Ejecuta fn hasta 3 veces (0 ms, 200 ms, 600 ms de espera entre intentos).
 * Devuelve el resultado si algún intento tiene éxito, o null si todos fallan.
 * No lanza excepciones: el caller decide qué hacer con null.
 */
async function conReintentos<T>(fn: () => Promise<T>): Promise<T | null> {
  const delays = [0, 200, 600]
  for (let i = 0; i < delays.length; i++) {
    if (delays[i] > 0) {
      await new Promise((r) => setTimeout(r, delays[i]))
    }
    try {
      return await fn()
    } catch (err) {
      const intento = i + 1
      const msg = err instanceof Error ? err.message : String(err)
      const status = msg.match(/HTTP (\d{3})/)?.[1]
      console.error(`[gina] intento ${intento}/3 falló — status: ${status ?? 'desconocido'}, ts: ${new Date().toISOString()}`)
    }
  }
  return null
}
