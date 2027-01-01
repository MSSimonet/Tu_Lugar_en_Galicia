import { describe, expect, it } from 'vitest'

import { avisoClaveAemet } from './claveAemet'

const HOY = new Date('2027-01-01T08:00:00Z')

const clave = (datos: Record<string, unknown>): string =>
  ['e30', Buffer.from(JSON.stringify(datos)).toString('base64url'), 'firma'].join('.')
const segundos = (fecha: string): number => Date.parse(fecha) / 1000

describe('avisoClaveAemet', () => {
  it('no avisa si a la clave le quedan más de 15 días', () => {
    expect(avisoClaveAemet(clave({ iat: segundos('2026-12-20'), exp: segundos('2027-03-20') }), HOY)).toBeNull()
  })

  it('avisa antes de que venza, con la fecha', () => {
    expect(avisoClaveAemet(clave({ exp: segundos('2027-01-10') }), HOY)).toContain('vence el 10/1/2027')
  })

  it('una clave antigua, sin vencimiento, cuenta tres meses desde que se emitió', () => {
    expect(avisoClaveAemet(clave({ iat: segundos('2026-06-15') }), HOY)).toContain('venció el 13/9/2026')
    expect(avisoClaveAemet(clave({ iat: segundos('2026-12-20') }), HOY)).toBeNull()
  })

  it.each([undefined, '', 'no-es-una-clave', clave({}), 'a.bnVsbA.c'])('avisa si falta o no se puede leer (%s)', (mala) => {
    expect(avisoClaveAemet(mala, HOY)).toContain('falta o no se puede leer')
  })

  it('nunca incluye la clave', () => {
    const vencida = clave({ sub: 'ana@example.com', iat: segundos('2026-06-15') })
    const aviso = avisoClaveAemet(vencida, HOY) ?? ''

    expect(aviso).not.toContain(vencida.split('.')[1])
    expect(aviso).not.toContain('ana@example.com')
  })
})
