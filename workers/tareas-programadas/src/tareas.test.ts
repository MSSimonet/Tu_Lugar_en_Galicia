import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ejecutarTarea, SERVICIOS, TAREAS } from './tareas'

const direccion = (slug: string) => `https://hc-ping.com/uuid-de-${slug}`
const env = {
  WORKER_API_SECRET: 'secreto-de-prueba',
  VERCEL_BYPASS_SECRET: 'llave-de-prueba',
  HEALTHCHECKS_PING_URLS: JSON.stringify(
    Object.fromEntries(
      [...Object.values(TAREAS).map(({ slug }) => slug), ...Object.keys(SERVICIOS)].map((slug) => [slug, direccion(slug)]),
    ),
  ),
}
const CRON = '0 * * * *'
const CRON_SALUD = '15 * * * *'
const informe = (...fallas: string[]) =>
  Response.json({ ok: fallas.length === 0, fallas, porRenovar: [] }, { status: fallas.length ? 503 : 200 })
const claveVencida = (...fallas: string[]) =>
  Response.json({ ok: fallas.length === 0, fallas, porRenovar: ['aemet'] }, { status: fallas.length ? 503 : 200 })
const fetchMock = vi.fn<typeof fetch>()

function responder(app: () => Response, aviso = () => new Response('OK')) {
  fetchMock.mockImplementation(async (url) => (String(url).startsWith('https://hc-ping.com') ? aviso() : app()))
}
const avisos = () => fetchMock.mock.calls.filter(([url]) => String(url).startsWith('https://hc-ping.com'))

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  fetchMock.mockReset()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('tareas programadas', () => {
  it('tiene una tarea por cada cron de wrangler.jsonc', () => {
    const config = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8')
    const crons: unknown = JSON.parse(config.match(/"crons":\s*(\[[^\]]*\])/)?.[1] ?? '[]')
    expect(crons).toEqual(Object.keys(TAREAS))
  })

  it.each(Object.entries(TAREAS))('%s: llama a su endpoint y avisa el éxito', async (cron, tarea) => {
    responder(() => informe())
    await ejecutarTarea(cron, env)

    const [url, opciones] = fetchMock.mock.calls[0]
    expect(url).toBe(`https://tu-lugar-en-galicia.vercel.app${tarea.ruta}`)
    expect(opciones).toMatchObject({
      redirect: 'manual',
      headers: { Authorization: 'Bearer secreto-de-prueba', 'x-vercel-protection-bypass': 'llave-de-prueba' },
    })
    expect(avisos().map(([u]) => u).at(-1)).toBe(direccion(tarea.slug))
    expect(avisos()).toHaveLength(tarea.slug === 'salud' ? 6 : 1)
  })

  it.each([
    ['302 al login de Vercel', () => new Response(null, { status: 302 }), 'HTTP 302'],
    ['401', () => Response.json({ error: 'x' }, { status: 401 }), 'HTTP 401'],
    ['500', () => Response.json({ error: 'x' }, { status: 500 }), 'HTTP 500'],
    ['200 que no es de la app', () => new Response('<html>'), 'no es la del endpoint'],
    ['200 con ok: false', () => Response.json({ ok: false }), 'no es la del endpoint'],
    ['sin conexión', () => { throw new TypeError('x') }, 'No se pudo conectar'],
  ])('%s: avisa el fallo y lanza', async (_caso, app, texto) => {
    responder(app)
    await expect(ejecutarTarea(CRON, env)).rejects.toThrow(texto)
    expect(avisos()).toHaveLength(1)
    expect(avisos()[0][0]).toBe(`${direccion('recordatorio-silvana')}/fail`)
    expect(avisos()[0][1]?.body).toContain(texto)
  })

  it.each(['WORKER_API_SECRET', 'VERCEL_BYPASS_SECRET'])('sin %s no llama a la app y avisa el fallo', async (nombre) => {
    responder(() => Response.json({ ok: true }))
    await expect(ejecutarTarea(CRON, { ...env, [nombre]: undefined })).rejects.toThrow(nombre)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(avisos()[0][0]).toMatch(/\/fail$/)
  })

  it('lanza si no puede avisar, sin exponer su dirección', async () => {
    responder(() => Response.json({ ok: true }), () => new Response('not found', { status: 404 }))
    const error = await ejecutarTarea(CRON, env).catch((e: Error) => e.message)
    expect(error).toContain('HTTP 404')
    expect(error).not.toContain('uuid-de')
  })

  it.each([undefined, 'no es json', '{}'])('lanza si falta la dirección de aviso (%s)', async (direcciones) => {
    responder(() => Response.json({ ok: true }))
    const intento = ejecutarTarea(CRON, { ...env, HEALTHCHECKS_PING_URLS: direcciones })
    await expect(intento).rejects.toThrow('HEALTHCHECKS_PING_URLS')
  })

  it('lanza ante un cron desconocido', async () => {
    await expect(ejecutarTarea('* * * * *', env)).rejects.toThrow('sin tarea asignada')
  })
})

describe('avisos por servicio', () => {
  /** Imita a Healthchecks.io: manda un email solo cuando un aviso cambia de estado. */
  function buzon() {
    const caidos = new Set<string>()
    const emails: string[] = []
    return {
      emails,
      async hora(app: () => Response): Promise<void> {
        fetchMock.mockReset()
        responder(app)
        await ejecutarTarea(CRON_SALUD, env).catch(() => {})
        for (const [url] of avisos()) {
          const [, slug, falla] = String(url).match(/uuid-de-([a-z-]+)(\/fail)?$/) ?? []
          if (falla && !caidos.has(slug)) emails.push(`${slug} DOWN`)
          if (!falla && caidos.has(slug)) emails.push(`${slug} UP`)
          if (falla) caidos.add(slug)
          else caidos.delete(slug)
        }
      },
    }
  }

  it('con resumen-diario ya caído, cae upstash y sale otro aviso', async () => {
    const { emails, hora } = buzon()
    await hora(() => informe('resumen-diario'))
    await hora(() => informe('resumen-diario'))
    expect(emails).toEqual(['resumen-diario DOWN'])

    // Con Upstash caído, el resumen no se puede evaluar: ni se repite ni figura recuperado.
    await hora(() => informe('upstash'))
    expect(emails).toEqual(['resumen-diario DOWN', 'upstash DOWN'])

    await hora(() => informe('resumen-diario'))
    await hora(() => informe())
    expect(emails.slice(2)).toEqual(['upstash UP', 'resumen-diario UP'])
  })

  it('un servicio que no se pudo evaluar no recibe ninguna señal', async () => {
    responder(() => informe('supabase', 'upstash'))
    await expect(ejecutarTarea(CRON_SALUD, env)).rejects.toThrow('supabase: Falla supabase | upstash: Falla upstash')
    expect(avisos().map(([u]) => u)).toEqual([
      `${direccion('supabase')}/fail`,
      `${direccion('upstash')}/fail`,
      direccion('aemet'),
      direccion('salud'),
    ])
  })

  it('por una clave para renovar avisa una vez, con lo que hay que hacer, y otra al renovarla', async () => {
    const { emails, hora } = buzon()
    await hora(() => claveVencida())
    const aviso = avisos().find(([url]) => String(url).includes('aemet'))
    expect(aviso?.[1]?.body).toContain('AEMET_API_KEY')

    // Mientras siga sin renovarse, la caída de otro servicio se avisa igual.
    await hora(() => claveVencida('upstash'))
    expect(emails).toEqual(['aemet DOWN', 'upstash DOWN'])

    await hora(() => informe())
    expect(emails.slice(2)).toEqual(['upstash UP', 'aemet UP'])
  })

  it('si la web vuelve a una versión anterior, sin porRenovar, no da una falsa alarma', async () => {
    responder(() => Response.json({ ok: true, fallas: [] }))
    await ejecutarTarea(CRON_SALUD, env)
    expect(avisos().map(([u]) => u).filter((u) => String(u).endsWith('/fail'))).toEqual([])
  })

  it.each([
    ['302 al login de Vercel', () => new Response(null, { status: 302 })],
    ['503 que no es un informe', () => new Response('<html>', { status: 503 })],
    ['500', () => Response.json({ error: 'x' }, { status: 500 })],
    ['503 sin fallas', () => Response.json({ ok: false, fallas: [] }, { status: 503 })],
    ['200 sin fallas informadas', () => Response.json({ ok: true })],
    ['servicio desconocido', () => informe('supabase', 'Ana <ana@example.com>')],
    ['clave desconocida', () => Response.json({ ok: true, fallas: [], porRenovar: ['Ana <ana@example.com>'] })],
    ['porRenovar que no es una lista', () => Response.json({ ok: true, fallas: [], porRenovar: 'aemet' })],
    ['sin conexión', () => { throw new TypeError('x') }],
  ])('%s: falla solo salud', async (_caso, app) => {
    responder(app)
    await expect(ejecutarTarea(CRON_SALUD, env)).rejects.toThrow('salud')
    expect(avisos().map(([u]) => u)).toEqual([`${direccion('salud')}/fail`])
    expect(avisos()[0][1]?.body).not.toContain('ana@')
  })

  it('si no puede avisar por un servicio, avisa por salud y sigue con los demás', async () => {
    const sinUpstash = JSON.stringify({ ...JSON.parse(env.HEALTHCHECKS_PING_URLS), upstash: undefined })
    responder(() => informe('upstash'))
    await expect(ejecutarTarea(CRON_SALUD, { ...env, HEALTHCHECKS_PING_URLS: sinUpstash })).rejects.toThrow('upstash')
    expect(avisos().map(([u]) => u)).toEqual([
      direccion('supabase'),
      direccion('instagram'),
      direccion('aemet'),
      `${direccion('salud')}/fail`,
    ])
    expect(avisos().at(-1)?.[1]?.body).toContain('upstash: falta su dirección')
  })
})
