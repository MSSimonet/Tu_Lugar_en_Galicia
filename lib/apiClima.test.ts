import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Como la de Next: guarda lo que sale bien y nunca un error. Acá nada vence solo.
vi.mock('next/cache', () => ({
  unstable_cache: <T>(pedir: (clave: string) => Promise<T>) => {
    const guardado = new Map<string, T>()
    return async (clave: string): Promise<T> => {
      const previo = guardado.get(clave)
      if (previo !== undefined) return previo
      const nuevo = await pedir(clave)
      guardado.set(clave, nuevo)
      return nuevo
    }
  },
}))

const horas = Array.from({ length: 24 }, (_, hora) => hora)
const periodo = (hora: number) => String(hora).padStart(2, '0')

/** Un día de AEMET donde la temperatura y el viento de cada hora son la propia hora. */
const dia = (fecha: string, base: number) => ({
  fecha: `${fecha}T00:00:00`,
  temperatura: horas.map((hora) => ({ periodo: periodo(hora), value: String(base + hora) })),
  vientoAndRachaMax: horas.flatMap((hora) => [
    { periodo: periodo(hora), direccion: ['S'], velocidad: [String(hora)] },
    { periodo: periodo(hora), value: '99' },
  ]),
})

const DIAS = [dia('2026-06-30', 0), dia('2026-07-01', 100), dia('2026-12-31', 200)]

/** `respuesta` es lo que AEMET contesta al primer paso; el segundo siempre devuelve DIAS. */
const aemetContesta = (respuesta: () => Response = () => Response.json({ estado: 200, datos: 'https://aemet.test/datos' })) =>
  vi.stubGlobal('fetch', vi.fn(async (url: string) =>
    String(url).includes('/prediccion/')
      ? respuesta()
      : Response.json([{ prediccion: { dia: DIAS } }]),
  ))

const pedir = async (ciudad: string) => {
  const { GET } = await import('@/app/api/clima/[ciudad]/route')
  const res = await GET(new NextRequest(`https://web.test/api/clima/${ciudad}`), {
    params: Promise.resolve({ ciudad }),
  })
  return { status: res.status, cache: res.headers.get('cache-control'), cuerpo: await res.json() }
}

beforeEach(() => {
  vi.resetModules()
  process.env.AEMET_API_KEY = 'clave-de-prueba'
  vi.useFakeTimers()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('GET /api/clima/[ciudad]', () => {
  it.each([
    // En UTC todavía son las 22:30 del día 30: en Galicia ya pasó medianoche.
    ['2026-06-30T22:30:00Z', 100],
    ['2026-07-01T12:15:00Z', 114],
    ['2026-12-31T12:15:00Z', 213],
  ])('a las %s usa la hora de Galicia, no la del servidor', async (ahora, esperada) => {
    vi.setSystemTime(new Date(ahora))
    aemetContesta()

    const { cuerpo } = await pedir('vigo')

    expect(cuerpo.temperatura).toBe(esperada)
    expect(cuerpo.viento).toBe(esperada % 100)
  })

  it('no guarda un error de AEMET aunque venga dentro de un 200', async () => {
    vi.setSystemTime(new Date('2026-12-31T12:15:00Z'))
    aemetContesta(() => Response.json({ estado: 404, descripcion: 'Error al obtener los datos' }))
    const caida = await pedir('vigo')

    aemetContesta()
    const recuperada = await pedir('vigo')

    expect(caida).toMatchObject({ status: 200, cache: 'no-store', cuerpo: { temperatura: null } })
    expect(recuperada.cuerpo.temperatura).toBe(213)
  })

  it('si AEMET se cae, sigue mostrando la predicción de hoy', async () => {
    vi.setSystemTime(new Date('2026-12-31T08:15:00Z'))
    aemetContesta()
    await pedir('lugo')

    vi.setSystemTime(new Date('2026-12-31T15:15:00Z'))
    aemetContesta(() => new Response(null, { status: 502 }))

    expect((await pedir('lugo')).cuerpo.temperatura).toBe(216)
  })

  it('no muestra una predicción de hace días: pide otra', async () => {
    vi.setSystemTime(new Date('2026-06-30T10:15:00Z'))
    aemetContesta()
    await pedir('pontevedra')

    vi.setSystemTime(new Date('2026-12-31T12:15:00Z'))
    aemetContesta()
    await pedir('pontevedra')

    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('no acepta nombres internos de JavaScript como ciudad', async () => {
    vi.stubGlobal('fetch', vi.fn())
    expect((await pedir('constructor')).status).toBe(404)
    expect(fetch).not.toHaveBeenCalled()
  })
})
