import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const HORA = 3_600_000
const estado = vi.hoisted(() => ({
  redis: new Map<string, unknown>(),
  redisCaido: false,
  latidoCaido: false,
  errorSupabase: null as { message: string } | null,
  token: null as Record<string, unknown> | null,
  errorInstagram: null as { message: string } | null,
}))

vi.mock('@upstash/redis', () => ({
  Redis: {
    fromEnv: () => ({
      async set(clave: string, valor: unknown, opciones?: { nx?: boolean }) {
        if (estado.redisCaido) throw new Error('caido')
        if (!(opciones?.nx && estado.redis.has(clave))) estado.redis.set(clave, valor)
      },
      async get(clave: string) {
        if (estado.latidoCaido && clave.startsWith('latido:')) throw new Error('caido')
        return estado.redis.get(clave) ?? null
      },
    }),
  },
}))
vi.mock('@/lib/supabase/serverClient', () => ({
  getSupabaseServerClient: () => ({
    from: (tabla: string) => {
      const consulta = {
        select: () => consulta,
        eq: () => consulta,
        order: () => consulta,
        limit: () => consulta,
        maybeSingle: async () => ({ data: estado.token, error: estado.errorInstagram }),
        then: (resolver: (r: unknown) => unknown) =>
          Promise.resolve({ data: [], error: tabla === 'leads' ? estado.errorSupabase : null }).then(resolver),
      }
      return consulta
    },
  }),
}))

const { GET } = await import('@/app/api/admin/salud/route')

const llamar = (bearer = 'secreto-worker') =>
  GET(new NextRequest('http://localhost/api/admin/salud', { headers: { authorization: `Bearer ${bearer}` } }))
const tokenQueVence = (dias: number) => ({ expires_at: new Date(Date.now() + dias * 24 * HORA + HORA).toISOString() })

beforeEach(() => {
  vi.stubEnv('INTERNAL_API_SECRET', 'secreto-interno')
  vi.stubEnv('CRON_SECRET', '')
  vi.stubEnv('WORKER_API_SECRET', 'secreto-worker')
  vi.spyOn(console, 'error').mockImplementation(() => {})
  Object.assign(estado, {
    redisCaido: false,
    latidoCaido: false,
    errorSupabase: null,
    token: null,
    errorInstagram: null,
  })
  estado.redis.clear()
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('GET /api/admin/salud', () => {
  it.each(['', 'otro', 'undefined'])('rechaza sin el secreto correcto (%s)', async (bearer) => {
    expect((await llamar(bearer)).status).toBe(401)
    vi.stubEnv('WORKER_API_SECRET', undefined)
    expect((await llamar(bearer)).status).toBe(401)
  })

  it('responde 200 si todo funciona y no hay Instagram conectado', async () => {
    const res = await llamar()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, fallas: [], instagramDiasRestantes: null })
  })

  it.each([
    ['supabase', () => { estado.errorSupabase = { message: 'ana@example.com' } }],
    ['upstash', () => { estado.redisCaido = true }],
    ['supabase', () => { estado.errorInstagram = { message: 'ana@example.com' } }],
    ['upstash', () => { estado.latidoCaido = true }],
    ['instagram', () => { estado.token = tokenQueVence(7) }],
    ['resumen-diario', () => { estado.redis.set('latido:resumen-diario', new Date(Date.now() - 27 * HORA).toISOString()) }],
  ])('responde 503 y nombra solo a %s', async (servicio, romper) => {
    romper()
    const res = await llamar()
    const texto = await res.text()
    expect(res.status).toBe(503)
    expect(JSON.parse(texto)).toMatchObject({ ok: false, fallas: [servicio] })
    expect(texto).not.toContain('ana@')
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain('ana@')
  })

  it('informa los días que le quedan al token de Instagram', async () => {
    estado.token = tokenQueVence(40)
    expect(await (await llamar()).json()).toEqual({ ok: true, fallas: [], instagramDiasRestantes: 40 })
  })

  it('un token de Instagram que no vence no es una falla', async () => {
    estado.token = { expires_at: null }
    expect((await llamar()).status).toBe(200)
  })
})
