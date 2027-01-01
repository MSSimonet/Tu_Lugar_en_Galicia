import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const limit = vi.fn()

vi.mock('@upstash/redis', () => ({ Redis: { fromEnv: () => ({}) } }))
vi.mock('@upstash/ratelimit', () => {
  class Ratelimit {
    static slidingWindow = (cantidad: number, ventana: string) => ({ cantidad, ventana })
    private readonly prefix: string
    constructor(opciones: { prefix: string }) {
      this.prefix = opciones.prefix
    }
    limit = (clave: string) => limit(this.prefix, clave)
  }
  return { Ratelimit }
})

async function cargar(conUpstash: boolean): Promise<typeof import('./topes')> {
  vi.resetModules()
  vi.stubEnv('UPSTASH_REDIS_REST_URL', conUpstash ? 'https://redis.test' : '')
  vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', conUpstash ? 'token-de-prueba' : '')
  return import('./topes')
}

describe('dentroDelTope', () => {
  beforeEach(() => {
    limit.mockReset()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('deja pasar mientras no se llega al tope y corta después', async () => {
    const { dentroDelTope } = await cargar(true)
    limit.mockResolvedValueOnce({ success: true }).mockResolvedValueOnce({ success: false })

    expect(await dentroDelTope('correo-plan', 'ana@correo.test')).toBe(true)
    expect(await dentroDelTope('correo-plan', 'ana@correo.test')).toBe(false)
  })

  it('no guarda el correo en claro y no distingue mayúsculas ni espacios', async () => {
    const { dentroDelTope } = await cargar(true)
    limit.mockResolvedValue({ success: true })

    await dentroDelTope('correo-plan', 'ana@correo.test')
    await dentroDelTope('correo-plan', '  ANA@Correo.test ')

    const claves = limit.mock.calls.map(([, clave]) => String(clave))
    expect(claves[0]).toBe(claves[1])
    expect(claves[0]).not.toContain('ana')
  })

  it('cada tope lleva su propia cuenta', async () => {
    const { dentroDelTope } = await cargar(true)
    limit.mockResolvedValue({ success: true })

    await dentroDelTope('correo-plan', 'x')
    await dentroDelTope('correo-mensaje', 'x')

    expect(limit.mock.calls.map(([prefijo]) => prefijo)).toEqual(['tope:correo-plan', 'tope:correo-mensaje'])
  })

  it('si Upstash falla deja pasar; si no está configurado, no', async () => {
    const conUpstash = await cargar(true)
    limit.mockRejectedValue(new Error('caído'))
    expect(await conUpstash.dentroDelTope('gina-plan', '1.2.3.4')).toBe(true)

    const sinUpstash = await cargar(false)
    expect(await sinUpstash.dentroDelTope('gina-plan', '1.2.3.4')).toBe(false)
  })
})
