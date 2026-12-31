import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ejecutarTarea, TAREAS } from './tareas'

const env = { INTERNAL_API_SECRET: 'secreto-de-prueba', HEALTHCHECKS_PING_KEY: 'clave-de-prueba' }
const CRON = '0 * * * *'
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
    responder(() => Response.json({ ok: true }))
    await ejecutarTarea(cron, env)

    const [url, opciones] = fetchMock.mock.calls[0]
    expect(url).toBe(`https://tu-lugar-en-galicia.vercel.app${tarea.ruta}`)
    expect(opciones).toMatchObject({
      redirect: 'manual',
      headers: { Authorization: 'Bearer secreto-de-prueba' },
    })
    expect(avisos().map(([u]) => u)).toEqual([`https://hc-ping.com/clave-de-prueba/${tarea.slug}`])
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
    expect(avisos()[0][0]).toBe('https://hc-ping.com/clave-de-prueba/recordatorio-silvana/fail')
    expect(avisos()[0][1]?.body).toContain(texto)
  })

  it('sin INTERNAL_API_SECRET no llama a la app y avisa el fallo', async () => {
    responder(() => Response.json({ ok: true }))
    await expect(ejecutarTarea(CRON, { ...env, INTERNAL_API_SECRET: undefined })).rejects.toThrow('INTERNAL_API_SECRET')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(avisos()[0][0]).toMatch(/\/fail$/)
  })

  it('lanza si no puede avisar, sin exponer la ping key', async () => {
    responder(() => Response.json({ ok: true }), () => new Response('not found', { status: 404 }))
    const error = await ejecutarTarea(CRON, env).catch((e: Error) => e.message)
    expect(error).toContain('HTTP 404')
    expect(error).not.toContain('clave-de-prueba')
  })

  it('lanza si falta HEALTHCHECKS_PING_KEY', async () => {
    responder(() => Response.json({ ok: true }))
    await expect(ejecutarTarea(CRON, { ...env, HEALTHCHECKS_PING_KEY: undefined })).rejects.toThrow('HEALTHCHECKS_PING_KEY')
  })

  it('lanza ante un cron desconocido', async () => {
    await expect(ejecutarTarea('* * * * *', env)).rejects.toThrow('sin tarea asignada')
  })
})
