import { createHmac } from 'node:crypto'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test'
  process.env.UPSTASH_REDIS_REST_TOKEN = 'token-de-prueba'
})
vi.mock('@upstash/redis', () => ({ Redis: { fromEnv: () => ({}) } }))
vi.mock('@upstash/ratelimit', () => ({
  Ratelimit: class {
    static slidingWindow = () => null
    limit = async () => ({ success: true })
  },
}))
vi.mock('@/lib/admin/latidos', () => ({ registrarLatido: async () => {} }))

const { estadoCodigo } = await import('./agenda')
const { generarResumenHumano } = await import('./resumenHumano')
const { generateScopedToken } = await import('./tokens')
const { validateCodigoAgenda } = await import('./leadsRepo')
const { POST: habilitar } = await import('@/app/api/admin/habilitar-agenda/[recordId]/route')
const { GET: resumenDiario } = await import('@/app/api/admin/resumen-diario/route')
const { GET: recordatorio } = await import('@/app/api/admin/recordatorio-silvana/route')
const { POST: calcom } = await import('@/app/api/webhooks/calcom/route')

const ID = '11111111-1111-4111-8111-111111111111'
const enDias = (dias: number) => new Date(Date.now() + dias * 86_400_000).toISOString()

// Supabase y Resend de mentira: un único lead, y registro de lo que se consulta, escribe y envía.
let lead: Record<string, unknown>
let resendCaido: boolean
let sinLeads: boolean
const consultas: URL[] = []
const cambios: Record<string, unknown>[] = []
const correos: { to: string; subject: string; html: string }[] = []

const servicios: typeof fetch = async (entrada, opciones) => {
  const url = new URL(String(entrada))
  const cuerpo = opciones?.body ? JSON.parse(String(opciones.body)) : {}
  if (url.hostname === 'api.resend.com') {
    if (resendCaido) return new Response('caído', { status: 500 })
    correos.push(cuerpo)
    return Response.json({})
  }
  if (url.pathname.endsWith('/merge_campos_custom')) cambios.push(cuerpo.p_patch)
  else if (opciones?.method === 'PATCH') cambios.push(cuerpo)
  else {
    consultas.push(url)
    return Response.json(sinLeads ? [] : [lead], { headers: { 'content-range': '0-0/1' } })
  }
  return new Response(null, { status: 204 })
}

const tarea = () => new NextRequest('https://web.test/api', { headers: { authorization: 'Bearer secreto-interno' } })
const pedirAgenda = () =>
  habilitar(new NextRequest(`https://web.test/api?token=${generateScopedToken('admin', ID)}`, { method: 'POST' }), {
    params: Promise.resolve({ recordId: ID }),
  })
function evento(triggerEvent: string, payload?: unknown) {
  const body = JSON.stringify({ triggerEvent, payload })
  const firma = createHmac('sha256', 'secreto-cal').update(body).digest('hex')
  return calcom(new NextRequest('https://web.test/api', { method: 'POST', body, headers: { 'x-cal-signature-256': firma } }))
}
const reserva = (startTime: string) => ({ startTime, attendees: [{ name: 'Ana', email: 'ana@correo.test' }] })

beforeEach(() => {
  vi.stubEnv('INTERNAL_API_SECRET', 'secreto-interno')
  vi.stubEnv('CALCOM_WEBHOOK_SECRET', 'secreto-cal')
  vi.stubEnv('SILVANA_EMAIL', 'silvana@correo.test')
  vi.stubEnv('RESEND_API_KEY', 'clave')
  vi.stubEnv('SUPABASE_URL', 'https://db.test')
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'clave')
  vi.stubGlobal('fetch', servicios)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  resendCaido = false
  sinLeads = false
  lead = {
    id: ID,
    created_at: enDias(-20),
    nombre_completo: 'Ana Pérez',
    email: 'ana@correo.test',
    calificacion: 'potencial',
    documentacion: 'ue-otro',
    ciudad_destino: 'a-coruna',
    codigo_agenda: null,
    fecha_habilitacion: null,
    cita_agendada: false,
    fecha_cita: null,
    campos_custom: {},
  }
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  for (const lista of [consultas, cambios, correos]) lista.length = 0
})

describe('vigencia del código', () => {
  it.each([
    ['sin código', null, null, 'ninguno'],
    ['de ayer', 'ABCD1234', enDias(-1), 'vigente'],
    ['de hace ocho días', 'ABCD1234', enDias(-8), 'vencido'],
    ['sin fecha', 'ABCD1234', null, 'vencido'],
  ])('un código %s', (_caso, codigoAgenda, fechaHabilitacion, estado) => {
    expect(estadoCodigo({ codigoAgenda, fechaHabilitacion })).toBe(estado)
  })

  it('/agenda solo acepta códigos de los últimos siete días', async () => {
    expect(await validateCodigoAgenda('abcd1234')).toBe(true)
    const filtros = consultas[0].searchParams
    expect(filtros.get('codigo_agenda')).toBe('eq.ABCD1234')
    const desde = Date.parse(String(filtros.get('fecha_habilitacion')).replace('gte.', ''))
    expect(Math.abs(desde - Date.parse(enDias(-7)))).toBeLessThan(60_000)
  })
})

describe('habilitar la agenda', () => {
  it('no reemplaza un código vigente', async () => {
    Object.assign(lead, { codigo_agenda: 'VIGENTE1', fecha_habilitacion: enDias(-1) })
    expect((await pedirAgenda()).status).toBe(409)
    expect(cambios).toEqual([])
  })

  it('genera otro cuando el anterior venció, y lo envía', async () => {
    Object.assign(lead, { codigo_agenda: 'VENCIDO1', fecha_habilitacion: enDias(-8) })
    expect((await pedirAgenda()).status).toBe(200)
    const nuevo = String(cambios[0].codigo_agenda)
    expect(nuevo).toMatch(/^[A-Z0-9]{8}$/)
    expect(correos).toMatchObject([{ to: 'ana@correo.test', html: expect.stringContaining(`/agenda?code=${nuevo}`) }])
  })

  it('si el correo no sale, devuelve el código para enviarlo a mano', async () => {
    resendCaido = true
    const { codigo } = await (await pedirAgenda()).json()
    expect(codigo).toBe(cambios[0].codigo_agenda)
  })
})

describe('correos a Silvana', () => {
  const ATAQUE = '<a href="https://malo.test">Ana</a>'

  it.each([
    ['resumen diario', resumenDiario],
    ['recordatorio', recordatorio],
  ])('%s: lo que escribió el lead no se interpreta como HTML', async (_nombre, enviar) => {
    Object.assign(lead, {
      nombre_completo: ATAQUE,
      pais_residencia: ATAQUE,
      fecha_cita: enDias(0.03),
      campos_custom: { plataformaVideollamada: 'https://meet.test/"onclick="x' },
    })
    expect((await enviar(tarea())).status).toBe(200)
    const [{ html }] = correos
    expect(html).toContain('&lt;a href=')
    expect(html).not.toContain('<a href="https://malo.test"')
    expect(html).not.toContain('"onclick="')
    expect(html).toContain('A Coruña')
  })

  it.each([
    [{ codigo_agenda: 'VIGENTE1', fecha_habilitacion: enDias(-1) }, 'VIGENTE1'],
    [{ codigo_agenda: 'VENCIDO1', fecha_habilitacion: enDias(-8) }, 'Habilitar agenda'],
    [{ codigo_agenda: 'VENCIDO1', fecha_habilitacion: enDias(-8), cita_agendada: true }, 'Cita agendada'],
  ])('el resumen dice en qué está la agenda (%#)', async (agenda, texto) => {
    Object.assign(lead, agenda)
    await resumenDiario(tarea())
    const tarjeta = correos[0].html.split('Seguimiento pendiente')[0]
    const opciones = ['VIGENTE1', 'Habilitar agenda', 'Cita agendada']
    expect(opciones.filter((o) => tarjeta.includes(o))).toEqual([texto])
  })
})

describe('recordatorio de videollamada', () => {
  it('anuncia la hora de la cita en España, no la del envío', async () => {
    lead = { ...lead, cita_agendada: true, fecha_cita: '2027-01-15T15:30:00Z' }
    await recordatorio(tarea())
    expect(correos[0].subject).toBe('Recordatorio: Videollamada a las 16:30 (hora de España)')
    expect(correos[0].html).toContain('Videollamada a las 16:30')
  })
})

describe('webhook de Cal.com', () => {
  it.each([
    ['BOOKING_CREATED', 'Nueva cita'],
    ['BOOKING_RESCHEDULED', 'Cita cambiada de fecha'],
  ])('%s anota la fecha y avisa a Silvana', async (tipo, titulo) => {
    const fecha = enDias(3)
    expect((await evento(tipo, reserva(fecha))).status).toBe(200)
    expect(cambios[0]).toMatchObject({ cita_agendada: true, fecha_cita: fecha })
    expect(correos[0].subject).toContain(titulo)
  })

  it('una cancelación borra la cita anotada, y solo esa', async () => {
    const fecha = enDias(3)
    // La misma hora escrita como la devuelve Postgres.
    lead.fecha_cita = fecha.replace('Z', '+00:00')
    await evento('BOOKING_CANCELLED', reserva(enDias(1)))
    expect(cambios).toEqual([])
    await evento('BOOKING_CANCELLED', reserva(fecha))
    expect(cambios[0]).toEqual({ cita_agendada: false, fecha_cita: null })
  })

  it('avisa sin enlace a la ficha si el correo no es el de ningún lead', async () => {
    sinLeads = true
    await evento('BOOKING_CREATED', reserva(enDias(2)))
    expect(correos).toHaveLength(1)
    expect(correos[0].subject).toContain('lead no encontrado')
    expect(correos[0].html).not.toContain('Ver perfil completo')
    expect(correos[0].html).toContain('no es el de ningún lead')
  })

  it('un aviso sin datos no rompe', async () => {
    expect((await evento('BOOKING_CREATED')).status).toBe(200)
    expect((await evento('constructor', reserva(enDias(1)))).status).toBe(200)
    expect(cambios).toEqual([])
  })
})

describe('resumen de una línea', () => {
  const base = { id: ID, situacionLaboral: 'jubilado', paisResidencia: 'Uruguay' }
  const resumir = (extra: object) => generarResumenHumano({ ...base, ...extra } as Parameters<typeof generarResumenHumano>[0])

  it('de quien solo escribió por el formulario de contacto, lo dice', () => {
    const vacio = { ciudadActual: '', paisResidencia: '', presupuestoMensual: undefined, situacionLaboral: undefined, mascotas: undefined }
    expect(resumir({ ...vacio, fuenteLead: 'contacto' })).toBe('Escribió por el formulario de contacto.')
  })

  it('no sugiere un visado a quien no lo necesita', () => {
    expect(resumir({ documentacion: 'turista' })).toContain('Visa')
    expect(resumir({ documentacion: 'espanol' })).not.toContain('Visa')
    expect(resumir({ documentacion: 'turista', modalidad: 'ya-en-espana' })).not.toContain('Visa')
  })
})
