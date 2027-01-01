import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ejecutarTarea, SERVICIOS } from '@/workers/tareas-programadas/src/tareas'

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
const claveAemetQueVence = (dias: number) => {
  const datos = { sub: 'ana@example.com', exp: Math.floor((Date.now() + dias * 24 * HORA) / 1000) }
  return ['e30', Buffer.from(JSON.stringify(datos)).toString('base64url'), 'firma'].join('.')
}

beforeEach(() => {
  vi.stubEnv('INTERNAL_API_SECRET', 'secreto-interno')
  vi.stubEnv('CRON_SECRET', '')
  vi.stubEnv('WORKER_API_SECRET', 'secreto-worker')
  vi.stubEnv('AEMET_API_KEY', claveAemetQueVence(60))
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
  vi.unstubAllGlobals()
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
    expect(await res.json()).toEqual({ ok: true, fallas: [], porRenovar: [], instagramDiasRestantes: null })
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
    expect(await (await llamar()).json()).toMatchObject({ ok: true, fallas: [], instagramDiasRestantes: 40 })
  })

  it('un token de Instagram que no vence no es una falla', async () => {
    estado.token = { expires_at: null }
    expect((await llamar()).status).toBe(200)
  })

  // Sigue en 200 y con `fallas` vacía: un Worker anterior, que no conoce "aemet", no da falsa alarma.
  it.each([
    ['por vencer', claveAemetQueVence(10)],
    ['vencida', claveAemetQueVence(-1)],
    ['sin cargar', undefined],
  ])('con la clave de AEMET %s pide renovarla sin contarla como falla', async (_caso, clave) => {
    vi.stubEnv('AEMET_API_KEY', clave)
    const res = await llamar()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, fallas: [], porRenovar: ['aemet'], instagramDiasRestantes: null })
  })

  it('de punta a punta: el Worker entiende el informe y avisa solo por aemet', async () => {
    vi.stubEnv('AEMET_API_KEY', claveAemetQueVence(10))
    const hc = 'https://hc-ping.com/'
    const avisos: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      if (!url.startsWith(hc)) return llamar()
      avisos.push(url.slice(hc.length))
      return new Response('OK')
    })
    const servicios = Object.keys(SERVICIOS)
    const env = {
      WORKER_API_SECRET: 'x',
      VERCEL_BYPASS_SECRET: 'x',
      HEALTHCHECKS_PING_URLS: JSON.stringify(Object.fromEntries([...servicios, 'salud'].map((s) => [s, hc + s]))),
    }

    await expect(ejecutarTarea('15 * * * *', env)).rejects.toThrow('aemet')
    expect(avisos).toEqual([...servicios.map((s) => (s === 'aemet' ? 'aemet/fail' : s)), 'salud'])
  })
})
