import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { LeadData } from '@/lib/leads'

const mocks = vi.hoisted(() => ({
  saveLead: vi.fn<(lead: LeadData) => Promise<string>>(),
  sendEmail: vi.fn(async () => {}),
}))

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
vi.mock('@/lib/leads', async (original) => ({
  ...(await original<typeof import('@/lib/leads')>()),
  saveLead: mocks.saveLead,
}))
vi.mock('@/lib/admin/email', () => ({ sendEmail: mocks.sendEmail, buildContactoEmail: () => 'contacto' }))

const { POST: contacto } = await import('@/app/api/contacto/route')
const { POST: diagnostico } = await import('@/app/api/lead/route')

const CONTACTO = { nombre: 'Ana', email: 'Ana@Correo.test', mensaje: 'Quiero mudarme a Vigo', rgpd: true }
const DIAGNOSTICO = {
  nombreCompleto: 'Ana Pérez',
  email: 'ana@correo.test',
  telefono: '+598 99 123 456',
  origenResidencia: 'fuera',
  paisResidencia: 'Uruguay',
  adultos: '2',
  mascotas: 'no',
  documentacion: 'espanol',
  situacionLaboral: 'teletrabajo-extranjero',
  ingresosMensuales: '2500-4000',
  garantias: ['ninguna'],
  cuentaBancaria: 'no',
  comprendeHonorarios: 'entiende',
  ciudadDestino: 'vigo',
  presupuestoMensual: '700-1000',
  tipoInmueble: 'estudio',
  amueblado: 'indiferente',
  imprescindibles: [],
  comodidades: [],
  necesidadesEspeciales: 'no',
  tipoLicencia: 'no-tiene',
  profesion: 'Diseñadora',
  nivelEstudios: 'universitario',
  fechaLlegada: '1-3-meses',
  comoNosConociste: 'google',
  comprendeServicio: true,
  consentimientoRGPD: true,
}

async function pedir(ruta: (req: NextRequest) => Promise<Response>, cuerpo: unknown) {
  const res = await ruta(
    new NextRequest('https://web.test/api', {
      method: 'POST',
      headers: { origin: 'https://web.test', host: 'web.test' },
      body: JSON.stringify(cuerpo),
    }),
  )
  return { status: res.status, cuerpo: await res.json() }
}

beforeEach(() => {
  process.env.SILVANA_EMAIL = 'silvana@correo.test'
  mocks.saveLead.mockResolvedValue('11111111-1111-4111-8111-111111111111')
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.clearAllMocks()
  vi.restoreAllMocks()
})

describe('POST /api/contacto', () => {
  it('guarda el consentimiento que marcó la persona y avisa a Silvana', async () => {
    expect((await pedir(contacto, CONTACTO)).status).toBe(200)
    expect(mocks.saveLead.mock.calls[0][0]).toMatchObject({ email: 'ana@correo.test', consentimientoRGPD: true })
    expect(mocks.sendEmail).toHaveBeenCalledOnce()
  })

  it.each([
    ['sin la casilla de privacidad', { rgpd: undefined }],
    ['con la casilla sin marcar', { rgpd: false }],
    ['con un "sí" que no viene de la casilla', { rgpd: 'true' }],
    ['con un mensaje enorme', { mensaje: 'a'.repeat(2001) }],
    ['con un nombre enorme', { nombre: 'a'.repeat(201) }],
    ['con un email enorme', { email: `${'a.'.repeat(5000)}@b` }],
  ])('%s no guarda nada', async (_caso, cambio) => {
    expect((await pedir(contacto, { ...CONTACTO, ...cambio })).status).toBe(400)
    expect(mocks.saveLead).not.toHaveBeenCalled()
  })
})

describe('POST /api/lead', () => {
  it('acepta un formulario completo', async () => {
    const respuesta = await pedir(diagnostico, DIAGNOSTICO)
    expect(respuesta).toMatchObject({ status: 200 })
    expect(mocks.saveLead).toHaveBeenCalledOnce()
  })

  it('si no se pudo guardar, no dice que la consulta se recibió', async () => {
    mocks.saveLead.mockRejectedValueOnce(new Error('Supabase no configurado'))
    const { status, cuerpo } = await pedir(diagnostico, DIAGNOSTICO)

    expect(status).toBe(500)
    expect(cuerpo.error).toContain('No pudimos registrar tu consulta')
  })

  it.each([
    ['null', null],
    ['un texto', 'hola'],
    ['un nombre enorme', { ...DIAGNOSTICO, nombreCompleto: 'a'.repeat(201) }],
    ['una profesión enorme', { ...DIAGNOSTICO, profesion: 'a'.repeat(201) }],
    ['sin consentimiento', { ...DIAGNOSTICO, consentimientoRGPD: false }],
  ])('rechaza %s sin romperse', async (_caso, cuerpo) => {
    expect((await pedir(diagnostico, cuerpo)).status).toBe(400)
    expect(mocks.saveLead).not.toHaveBeenCalled()
  })
})
