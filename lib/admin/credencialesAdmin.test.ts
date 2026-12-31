import { describe, it, expect } from 'vitest'
import { hashSync } from 'bcryptjs'
import {
  esHashBcrypt,
  normalizarEmail,
  normalizarHash,
  normalizarPassword,
  passwordCoincide,
} from './credencialesAdmin'

const PASSWORD = 'clave ficticia ñandú'
const HASH = hashSync(PASSWORD, 4)

describe('normalizarHash', () => {
  it.each([
    ['tal cual', HASH],
    ['con salto de línea de Windows', `${HASH}\r\n`],
    ['con espacios alrededor', `  ${HASH} `],
    ['entre comillas dobles', `"${HASH}"`],
    ['con \\$ como en .env.local', HASH.replaceAll('$', '\\$')],
    ['entre comillas y con \\$', `"${HASH.replaceAll('$', '\\$')}"\n`],
  ])('recupera el hash copiado %s', (_caso, copiado) => {
    expect(normalizarHash(copiado)).toBe(HASH)
  })
})

describe('esHashBcrypt', () => {
  it('acepta un hash real', () => {
    expect(esHashBcrypt(HASH)).toBe(true)
  })

  it.each([
    ['vacío', ''],
    ['una contraseña en texto plano', PASSWORD],
    ['incompleto', HASH.slice(0, -1)],
    ['con los $ expandidos por Next', HASH.replace(/^\$2b\$04\$/, '')],
  ])('rechaza un valor %s', (_caso, valor) => {
    expect(esHashBcrypt(valor)).toBe(false)
  })
})

describe('passwordCoincide', () => {
  it('acepta ñ, tildes y espacios internos en cualquier forma Unicode', async () => {
    expect(await passwordCoincide(PASSWORD.normalize('NFC'), HASH)).toBe(true)
    expect(await passwordCoincide(PASSWORD.normalize('NFD'), HASH)).toBe(true)
  })

  it.each([
    ['sin tildes', 'clave ficticia nandu'],
    ['con un espacio de más', `${PASSWORD} `],
    ['con otra mayúscula', PASSWORD.toUpperCase()],
  ])('rechaza la contraseña %s', async (_caso, password) => {
    expect(await passwordCoincide(password, HASH)).toBe(false)
  })
})

it('normalizarPassword no toca los espacios', () => {
  expect(normalizarPassword(' a b ')).toBe(' a b ')
})

it('normalizarEmail ignora mayúsculas y espacios alrededor', () => {
  expect(normalizarEmail(' Admin@Example.com\n')).toBe('admin@example.com')
})
