import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { GET } from '@/app/api/marcador/route'

import { getMarcadorData, MARCADOR_SIN_DATOS } from './marcador'

function laHojaResponde(values: string[][], status = 200): void {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ values }, { status })))
}

describe('getMarcadorData', () => {
  beforeEach(() => {
    vi.stubEnv('SHEET_MARCADOR_ID', 'hoja-de-prueba')
    vi.stubEnv('GOOGLE_SHEETS_API_KEY', 'clave-de-prueba')
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it.each(['3.5', '3,5', ' 3,5 '])('lee "%s" como tres semanas y media', async (semanas) => {
    laHojaResponde([['anuncios', '150'], ['no', '45'], ['familias', '12'], ['semanas', semanas]])

    const { data, fromFallback } = await getMarcadorData()

    expect(fromFallback).toBe(false)
    expect(data).toEqual({
      anunciosContactados: 150,
      propietariosDijeronNo: 45,
      familiasUbicadas: 12,
      tiempoMedioSemanas: 3.5,
    })
  })

  it('queda sin datos, no en cero, si la hoja falla o le faltan filas', async () => {
    laHojaResponde([], 404)
    expect(await getMarcadorData()).toEqual({ data: MARCADOR_SIN_DATOS, fromFallback: true })

    laHojaResponde([['anuncios', '150']])
    expect(await getMarcadorData()).toEqual({ data: MARCADOR_SIN_DATOS, fromFallback: true })
  })

  it('una celda vacía o con texto queda sin dato y un 0 escrito a mano se respeta', async () => {
    laHojaResponde([['anuncios', ''], ['no'], ['familias', '0'], ['semanas', 'tres']])

    const { data } = await getMarcadorData()

    expect(data).toEqual({ ...MARCADOR_SIN_DATOS, familiasUbicadas: 0 })
  })

  it('la web guarda la respuesta buena y nunca la de una falla', async () => {
    laHojaResponde([['anuncios', '150'], ['no', '45'], ['familias', '12'], ['semanas', '3.5']])
    expect((await GET()).headers.get('Cache-Control')).toContain('s-maxage=3600')

    laHojaResponde([], 500)
    const conFalla = await GET()

    expect(conFalla.status).toBe(200)
    expect(conFalla.headers.get('Cache-Control')).toBe('no-store')
    expect(await conFalla.json()).toEqual(MARCADOR_SIN_DATOS)
  })
})
