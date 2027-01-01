import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { LeadData } from '@/lib/leads'

const mocks = vi.hoisted(() => ({
  saveLead: vi.fn<(lead: LeadData, id?: string) => Promise<string>>(),
  getLead: vi.fn(),
  sendEmail: vi.fn(async () => {}),
  dentroDelTope: vi.fn(async () => true),
  guardarTranscripcion: vi.fn(async () => {}),
}))

vi.hoisted(() => {
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test'
  process.env.UPSTASH_REDIS_REST_TOKEN = 'token-de-prueba'
  process.env.INTERNAL_API_SECRET = 'secreto-de-prueba'
})
vi.mock('@upstash/redis', () => ({ Redis: { fromEnv: () => ({}) } }))
vi.mock('@upstash/ratelimit', () => ({
  Ratelimit: class {
    static slidingWindow = () => null
    limit = async () => ({ success: true })
  },
}))
vi.mock('@/lib/seguridad/topes', () => ({ dentroDelTope: mocks.dentroDelTope }))
vi.mock('@/lib/leads', () => ({ saveLead: mocks.saveLead, getLead: mocks.getLead }))
vi.mock('@/lib/gina/transcripcion', () => ({ guardarTranscripcion: mocks.guardarTranscripcion }))
vi.mock('@/lib/plan/generarPdf', () => ({ generarPlanPdf: async () => Buffer.from('pdf') }))
vi.mock('@/lib/admin/email', () => ({
  sendEmail: mocks.sendEmail,
  buildPlanEmail: () => 'plan',
  buildPlanEmailFallidoAlerta: () => 'alerta',
}))

const { POST } = await import('@/app/api/gina/route')
const { generateScopedToken } = await import('@/lib/admin/tokens')

const LEAD = '11111111-1111-4111-8111-111111111111'
const respuestasBase = {
  rgpd: 'acepto',
  nombreCompleto: 'Ana Pérez',
  email: 'ana@correo.test',
  telefono: '+54 11 1234-5678',
  paisResidencia: 'Uruguay',
}

async function pedir(sesion: unknown, respuesta: unknown, origen = 'https://web.test') {
  const res = await POST(
    new NextRequest('https://web.test/api/gina', {
      method: 'POST',
      headers: { origin: origen, host: 'web.test' },
      body: JSON.stringify({ sesion, respuesta }),
    }),
  )
  return { status: res.status, cuerpo: await res.json() }
}
const leadGuardado = () => mocks.saveLead.mock.calls[0][0]

beforeEach(() => {
  mocks.saveLead.mockResolvedValue(LEAD)
  mocks.getLead.mockResolvedValue({ nombreCompleto: 'Ana Pérez', email: 'ana@correo.test' })
  mocks.dentroDelTope.mockResolvedValue(true)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.clearAllMocks()
  vi.restoreAllMocks()
})

describe('POST /api/gina — lo que no debe poder hacer un POST inventado', () => {
  it('sin consentimiento no guarda ni envía: vuelve a preguntarlo', async () => {
    const respuestas = { nombreCompleto: 'Ana Pérez', email: 'victima@correo.test' }
    const { cuerpo } = await pedir({ pasoActual: 'atribucion', respuestas }, 'google')

    expect(cuerpo.siguientePaso.id).toBe('rgpd')
    expect(mocks.saveLead).not.toHaveBeenCalled()
    expect(mocks.sendEmail).not.toHaveBeenCalled()
  })

  it('con el tope de envíos alcanzado guarda el lead pero no manda el correo', async () => {
    mocks.dentroDelTope.mockImplementation(async (...args: unknown[]) => args[0] !== 'correo-plan')
    const { status } = await pedir({ pasoActual: 'atribucion', respuestas: respuestasBase }, 'google')

    expect(status).toBe(200)
    expect(mocks.saveLead).toHaveBeenCalledOnce()
    expect(mocks.sendEmail).not.toHaveBeenCalled()
  })

  it('no crea leads sin límite desde una misma IP', async () => {
    mocks.dentroDelTope.mockImplementation(async (...args: unknown[]) => args[0] !== 'gina-lead-nuevo')
    const { status } = await pedir({ pasoActual: 'p15_telefono', respuestas: respuestasBase }, '+34 600 000 000')

    expect(status).toBe(429)
    expect(mocks.saveLead).not.toHaveBeenCalled()
  })

  it('no actualiza el lead de otra persona: sin nuestra firma crea uno nuevo', async () => {
    const ajena = { pasoActual: 'atribucion', respuestas: respuestasBase, leadId: LEAD, leadIdSig: 'inventada' }
    await pedir(ajena, 'google')
    expect(mocks.saveLead.mock.calls[0][1]).toBeUndefined()

    await pedir({ ...ajena, leadIdSig: generateScopedToken('gina-sesion', LEAD) }, 'google')
    expect(mocks.saveLead.mock.calls[1][1]).toBe(LEAD)
  })

  it('descarta campos inventados, opciones que no existen y textos enormes', async () => {
    await pedir(
      {
        pasoActual: 'atribucion',
        respuestas: {
          ...respuestasBase,
          ciudadDestino: 'atlantida',
          garantias: ['avalista', { x: 1 }],
          profesion: 'x'.repeat(5000),
          etapaPipeline: 'ganado',
        },
        etiqueta: 'califica',
        nombre: 'Otro',
      },
      'google',
    )
    const lead = leadGuardado()
    expect(lead.ciudadDestino).toBeUndefined()
    expect(lead.garantias).toBeUndefined()
    expect(lead.profesion).toBeUndefined()
    expect(lead).not.toHaveProperty('etapaPipeline')
    expect(lead.etiqueta).toBe('seguimiento-futuro')
  })

  it.each([
    ['un paso que no existe', { pasoActual: 'constructor', respuestas: respuestasBase }, 'google'],
    ['una opción que no existe', { pasoActual: 'atribucion', respuestas: respuestasBase }, 'telepatia'],
    ['un email mal escrito', { pasoActual: 'p2_email', respuestas: respuestasBase }, 'no-es-un-email'],
    ['un objeto en vez de texto', { pasoActual: 'p1_nombre', respuestas: respuestasBase }, { a: 1 }],
    ['una sesión sin nombre ni email', { pasoActual: 'atribucion', respuestas: { rgpd: 'acepto' } }, 'google'],
    ['nada', null, null],
  ])('responde 400 con %s', async (_caso, sesion, respuesta) => {
    const { status } = await pedir(sesion, respuesta)
    expect(status).toBe(400)
    expect(mocks.saveLead).not.toHaveBeenCalled()
  })

  it('rechaza peticiones de otra web', async () => {
    expect((await pedir({ pasoActual: 'bienvenida' }, 'empecemos', 'https://otra.test')).status).toBe(403)
  })
})

describe('POST /api/gina — conversación normal', () => {
  it('manda el Plan al terminar, con las respuestas dirigidas al equipo', async () => {
    vi.stubEnv('SILVANA_EMAIL', 'equipo@correo.test')
    const { cuerpo } = await pedir({ pasoActual: 'atribucion', respuestas: respuestasBase }, 'google')

    expect(cuerpo.siguientePaso.id).toBe('despedida')
    expect(cuerpo.sesionActualizada.completado).toBe(true)
    expect(mocks.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'ana@correo.test', replyTo: 'equipo@correo.test' }),
    )
    vi.unstubAllEnvs()
  })

  it('también lo manda a quien no quiere las preguntas extra: la despedida se lo promete', async () => {
    const { cuerpo } = await pedir({ pasoActual: 'transicion_nivel2', respuestas: respuestasBase }, 'no')
    expect(cuerpo.siguientePaso.texto).toContain('Plan Estratégico')
    expect(mocks.sendEmail).toHaveBeenCalledOnce()
  })

  it('si el correo no sale, no dice que lo envió y avisa al equipo', async () => {
    vi.stubEnv('SILVANA_EMAIL', 'equipo@correo.test')
    mocks.sendEmail.mockRejectedValueOnce(new Error('Resend error 403'))
    const { status, cuerpo } = await pedir({ pasoActual: 'atribucion', respuestas: respuestasBase }, 'google')

    expect(status).toBe(200)
    expect(cuerpo.siguientePaso.texto).not.toContain('Acabamos de enviar')
    expect(cuerpo.sesionActualizada).toMatchObject({ pasoActual: 'despedida_plan_pendiente', completado: true })
    expect(mocks.sendEmail).toHaveBeenLastCalledWith(expect.objectContaining({ to: 'equipo@correo.test' }))
    vi.unstubAllEnvs()
  })

  it('guarda el país y la modalidad aunque la sesión traiga origenResidencia vacío', async () => {
    await pedir({ pasoActual: 'atribucion', respuestas: respuestasBase, origenResidencia: null }, 'google')
    expect(leadGuardado()).toMatchObject({ paisResidencia: 'Uruguay', modalidad: 'antes-de-viajar' })
  })

  it('el transcript guarda el correo real, no el marcador {{email}}', async () => {
    await pedir({ pasoActual: 'atribucion', respuestas: respuestasBase }, 'google')
    const guardado = JSON.stringify(mocks.guardarTranscripcion.mock.calls)
    expect(guardado).toContain('ana@correo.test')
    expect(guardado).not.toContain('{{')
  })
})
