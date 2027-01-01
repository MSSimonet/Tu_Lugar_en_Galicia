import { NextRequest } from 'next/server'
import { describe, expect, it } from 'vitest'

import { esMismoOrigen } from './origen'

function peticion(cabeceras: Record<string, string>): NextRequest {
  return new NextRequest('http://interno/api/x', { method: 'POST', headers: cabeceras })
}

describe('esMismoOrigen', () => {
  it.each([
    ['producción', { origin: 'https://tu-lugar-en-galicia.vercel.app', host: 'tu-lugar-en-galicia.vercel.app' }],
    ['el dominio propio, sin configurar nada', { origin: 'https://tulugarengalicia.com', host: 'tulugarengalicia.com' }],
    ['npm run dev, que abre 127.0.0.1', { origin: 'http://127.0.0.1:3000', host: '127.0.0.1:3000' }],
    ['localhost', { origin: 'http://localhost:3000', host: 'localhost:3000' }],
    ['un host detrás de un proxy', { origin: 'https://web.test', host: 'interno:8080', 'x-forwarded-host': 'web.test' }],
  ])('acepta %s', (_caso, cabeceras) => {
    expect(esMismoOrigen(peticion(cabeceras))).toBe(true)
  })

  it.each([
    ['sin Origin', { host: 'web.test' }],
    ['otra web', { origin: 'https://atacante.test', host: 'web.test' }],
    ['un subdominio parecido', { origin: 'https://web.test.atacante.test', host: 'web.test' }],
    ['otro puerto', { origin: 'http://localhost:4000', host: 'localhost:3000' }],
    ['Origin "null" (iframe aislado)', { origin: 'null', host: 'web.test' }],
    ['Origin ilegible', { origin: 'no es una url', host: 'web.test' }],
  ])('rechaza %s', (_caso, cabeceras) => {
    expect(esMismoOrigen(peticion(cabeceras))).toBe(false)
  })
})
