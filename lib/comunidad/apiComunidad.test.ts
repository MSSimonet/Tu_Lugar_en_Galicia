import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  sendEmail: vi.fn(async () => {}),
  dentroDelTope: vi.fn(async () => true),
  leerPerfil: vi.fn(),
  crearPendiente: vi.fn(),
  crearMensaje: vi.fn(),
  crearSesion: vi.fn(),
  consumirPendiente: vi.fn(),
  upsert: vi.fn(),
  geocodificar: vi.fn(),
  tareasPosteriores: [] as (() => Promise<void>)[],
}))

vi.hoisted(() => {
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test'
  process.env.UPSTASH_REDIS_REST_TOKEN = 'token-de-prueba'
  process.env.SUPABASE_URL = 'https://proyecto.supabase.co'
})
vi.mock('next/server', async (original) => ({
  ...(await original<typeof import('next/server')>()),
  after: (tarea: () => Promise<void>) => mocks.tareasPosteriores.push(tarea),
}))
vi.mock('@upstash/redis', () => ({ Redis: { fromEnv: () => ({}) } }))
vi.mock('@upstash/ratelimit', () => ({
  Ratelimit: class {
    static slidingWindow = () => null
    limit = async () => ({ success: true })
  },
}))
vi.mock('@/lib/seguridad/topes', () => ({ dentroDelTope: mocks.dentroDelTope, AVISO_TOPE_DE_CORREO: 'tope' }))
vi.mock('@/lib/admin/email', () => ({
  sendEmail: mocks.sendEmail,
  buildEmailShell: ({ rows }: { rows: string }) => rows,
  escapeHtml: (texto: string) => texto,
  EMAIL_BASE_URL: 'https://web.test',
}))
vi.mock('@/lib/comunidad/nominatim', () => ({ geocodificarInterseccion: mocks.geocodificar }))
vi.mock('@/lib/comunidad/perfil', () => ({
  leerPerfilParaGestion: mocks.leerPerfil,
  upsertPerfilComunidad: mocks.upsert,
}))
vi.mock('@/lib/comunidad/pendientes', () => ({
  crearPendiente: mocks.crearPendiente,
  consumirPendiente: mocks.consumirPendiente,
}))
vi.mock('@/lib/comunidad/mensajes', () => ({ crearMensajePendiente: mocks.crearMensaje }))
vi.mock('@/lib/comunidad/gestion', () => ({ crearSesionGestion: mocks.crearSesion }))
vi.mock('@/lib/supabase/serverClient', () => {
  const q = {
    select: () => q,
    eq: () => q,
    maybeSingle: async () => ({ data: { email: 'destino@ejemplo.test', nombre: 'Marta' }, error: null }),
  }
  return { getSupabaseServerClient: () => ({ from: () => q }) }
})

const { POST: registrar } = await import('@/app/api/comunidad/registro/route')
const { POST: solicitar } = await import('@/app/api/comunidad/gestionar/solicitar/route')
const { POST: escribir } = await import('@/app/api/comunidad/mensaje/route')
const { POST: confirmar } = await import('@/app/api/comunidad/confirmar/route')

const SOBRE = { id: '3f2a91c7-5b8e-4d1a-9f60-7c2e4a8b1d33', token: 'firma' }
const ALTA = { email: 'ana@ejemplo.test', nombre: 'Ana', ciudad: 'Vigo', disponibilidad: ['caminata'], rgpd: true }
const MENSAJE = {
  destinatarioId: SOBRE.id,
  remitenteEmail: 'ana@ejemplo.test',
  remitenteNombre: 'Ana',
  mensaje: 'Hola, ¿tomamos un café?',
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
  mocks.sendEmail.mockResolvedValue(undefined)
  mocks.dentroDelTope.mockResolvedValue(true)
  mocks.leerPerfil.mockResolvedValue({ nombre: 'Ana', mostrarContacto: false, tieneContacto: false })
  mocks.crearPendiente.mockResolvedValue(SOBRE)
  mocks.crearMensaje.mockResolvedValue(SOBRE)
  mocks.crearSesion.mockResolvedValue(SOBRE)
  mocks.tareasPosteriores.length = 0
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.clearAllMocks()
  vi.restoreAllMocks()
})

describe('gestionar/solicitar — no puede delatar quién está registrado', () => {
  const pedirEnlace = () => pedir(solicitar, { email: 'ana@ejemplo.test' })
  const terminarTareas = () => Promise.all(mocks.tareasPosteriores.map((tarea) => tarea()))

  it('manda el enlace a quien tiene perfil, y nada a quien no', async () => {
    await pedirEnlace()
    await terminarTareas()
    expect(mocks.sendEmail).toHaveBeenCalledOnce()

    mocks.sendEmail.mockClear()
    mocks.tareasPosteriores.length = 0
    mocks.leerPerfil.mockResolvedValue(null)
    await pedirEnlace()
    await terminarTareas()
    expect(mocks.sendEmail).not.toHaveBeenCalled()
  })

  it.each([
    ['falla el correo', () => mocks.sendEmail.mockRejectedValue(new Error('Resend error 500'))],
    ['falla Upstash', () => mocks.crearSesion.mockResolvedValue(null)],
    ['se alcanzó el tope', () => mocks.dentroDelTope.mockResolvedValue(false)],
    ['falla la base', () => mocks.leerPerfil.mockRejectedValue(new Error('sin conexión'))],
  ])('responde lo mismo con y sin perfil cuando %s', async (_caso, romper) => {
    romper()
    const conPerfil = await pedirEnlace()
    await terminarTareas()

    const fallaLaLectura = mocks.leerPerfil.getMockImplementation()
    if (_caso !== 'falla la base') mocks.leerPerfil.mockResolvedValue(null)
    else if (fallaLaLectura) mocks.leerPerfil.mockImplementation(fallaLaLectura)

    expect(await pedirEnlace()).toEqual(conPerfil)
  })
})

describe('correos a direcciones sin verificar', () => {
  it.each([
    ['registro', registrar, ALTA, 'correo-registro', mocks.crearPendiente],
    ['mensaje', escribir, MENSAJE, 'correo-mensaje', mocks.crearMensaje],
  ])('%s: pasado el tope no guarda ni envía nada', async (_nombre, ruta, cuerpo, tope, guardar) => {
    mocks.dentroDelTope.mockResolvedValue(false)
    expect((await pedir(ruta, cuerpo)).status).toBe(429)

    expect(mocks.dentroDelTope).toHaveBeenCalledWith(tope, 'ana@ejemplo.test')
    expect(guardar).not.toHaveBeenCalled()
    expect(mocks.sendEmail).not.toHaveBeenCalled()
  })

  it('una calle que no se encuentra no gasta el tope', async () => {
    mocks.geocodificar.mockResolvedValue(null)
    const { status } = await pedir(registrar, { ...ALTA, calle1: 'Rúa Uno', calle2: 'Rúa Dos' })

    expect(status).toBe(422)
    expect(mocks.dentroDelTope).not.toHaveBeenCalled()
  })
})

describe('registro — datos que no salen del formulario', () => {
  it.each([
    ['una foto alojada en otro sitio', { fotoUrl: 'https://atacante.test/foto.jpg' }],
    ['un email larguísimo', { email: `${'a.'.repeat(5000)}@b` }],
    ['actividades repetidas sin fin', { disponibilidad: Array(1000).fill('caminata') }],
    ['sin aceptar la privacidad', { rgpd: false }],
  ])('rechaza %s', async (_caso, cambio) => {
    expect((await pedir(registrar, { ...ALTA, ...cambio })).status).toBe(400)
    expect(mocks.crearPendiente).not.toHaveBeenCalled()
  })
})

describe('confirmar', () => {
  it('con Upstash caído pide reintentar en vez de decir que el enlace es malo', async () => {
    mocks.consumirPendiente.mockResolvedValue({ ok: false, motivo: 'no-disponible' })
    const { status, cuerpo } = await pedir(confirmar, SOBRE)

    expect(status).toBe(503)
    expect(cuerpo.error).toContain('vuelve a intentarlo')
    expect(mocks.upsert).not.toHaveBeenCalled()
  })
})
