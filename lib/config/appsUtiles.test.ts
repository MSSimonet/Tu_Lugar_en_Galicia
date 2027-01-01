import { describe, expect, it } from 'vitest'
import { enlaceParaDispositivo, LOCAL_APPS, NATIONAL_CATEGORIES, type AppUtil } from './appsUtiles'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 Version/26.1 Mobile/15E148 Safari/604.1'
const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/26.1 Safari/605.1.15'
const ANDROID = 'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 Chrome/147.0.0.0 Mobile Safari/537.36'
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/147.0.0.0 Safari/537.36'

const DOS_TIENDAS = { ios: 'https://apps.apple.com/es/app/id1', android: 'https://play.google.com/store/apps/details?id=a.b' }

const TODAS: AppUtil[] = [...Object.values(LOCAL_APPS).flat(), ...NATIONAL_CATEGORIES.flatMap((c) => c.apps)]

describe('enlaceParaDispositivo', () => {
  it.each([
    ['iPhone', IPHONE, DOS_TIENDAS.ios],
    ['iPad', IPAD, DOS_TIENDAS.ios],
    ['Android', ANDROID, DOS_TIENDAS.android],
    ['un ordenador con Windows', WINDOWS, DOS_TIENDAS.android],
    ['el servidor, que no sabe quién mira', '', DOS_TIENDAS.android],
  ])('desde %s lleva a la tienda que corresponde', (_quien, userAgent, esperado) => {
    expect(enlaceParaDispositivo(DOS_TIENDAS, userAgent)).toBe(esperado)
  })

  it('deja igual un enlace único', () => {
    expect(enlaceParaDispositivo('https://www.lugo.gal/portal/', IPHONE)).toBe('https://www.lugo.gal/portal/')
  })
})

describe('lista de apps', () => {
  it('ninguna tarjeta lleva a una sola de las dos tiendas', () => {
    const enUnaSola = TODAS.filter((a) => typeof a.link === 'string' && /apps\.apple\.com|play\.google\.com/.test(a.link))
    expect(enUnaSola.map((a) => a.nombre)).toEqual([])
  })

  it('todos los enlaces tienen la forma correcta', () => {
    for (const { nombre, link } of TODAS) {
      if (typeof link === 'string') {
        expect(link, nombre).toMatch(/^https:\/\//)
      } else {
        expect(link.ios, nombre).toMatch(/^https:\/\/apps\.apple\.com\/es\/app\/id\d+$/)
        expect(link.android, nombre).toMatch(/^https:\/\/play\.google\.com\/store\/apps\/details\?id=[\w.]+$/)
      }
    }
  })
})
