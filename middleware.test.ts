import { describe, it, expect } from 'vitest'
import { NextRequest } from 'next/server'
import { middleware } from '@/middleware'

/**
 * Canonicalización de rutas de admin percent-encoded en middleware.ts (hallazgo F1).
 *
 * QUE AISLA Y POR QUE NO MOCKEA SESIÓN. La rama de canonicalización retorna ANTES del gate de
 * sesión (getToken), así que se puede ejercer sin sesión: se prueba solo el reconocimiento del
 * path codificado y el redirect a la forma canónica. Ese es exactamente el agujero de F1 —que
 * `/%61dmin/inbox` esquivaba el `startsWith('/admin/')` del gate— y su cierre.
 *
 * QUE NO CUBRE. El gate en sí (getToken → redirect a login o render) necesita estado de sesión y
 * vive de ese lado; no se toca acá. Lo que este test blinda es que una URL de admin codificada
 * nunca llegue al render, que es lo que causaba el 500 en Vercel.
 */

function req(pathAndQuery: string): NextRequest {
  return new NextRequest(new URL(pathAndQuery, 'http://localhost:3000'))
}

describe('middleware — canonicalización de rutas de admin percent-encoded', () => {
  it('redirige /%61dmin/inbox (307) a la forma canónica /admin/inbox', async () => {
    // Act
    const res = await middleware(req('/%61dmin/inbox'))

    // Assert
    expect(res.status).toBe(307)
    const location = res.headers.get('location') ?? ''
    expect(location.endsWith('/admin/inbox')).toBe(true)
    expect(location).not.toContain('%61')
  })

  it('preserva la query string al canonicalizar', async () => {
    // Act
    const res = await middleware(req('/%61dmin/inbox?x=1'))

    // Assert
    expect(res.status).toBe(307)
    expect((res.headers.get('location') ?? '').endsWith('/admin/inbox?x=1')).toBe(true)
  })

  it('conserva los headers de seguridad en el redirect canónico', async () => {
    // Act
    const res = await middleware(req('/%61dmin/inbox'))

    // Assert
    expect(res.headers.get('content-security-policy')).toContain("default-src 'self'")
    expect(res.headers.get('x-frame-options')).toBe('DENY')
    expect(res.headers.get('referrer-policy')).toBe('no-referrer')
  })

  it('canonicaliza /%61dmin/login a /admin/login sin romper (ni loop ni 500)', async () => {
    // Act
    const res = await middleware(req('/%61dmin/login'))

    // Assert
    expect(res.status).toBe(307)
    expect((res.headers.get('location') ?? '').endsWith('/admin/login')).toBe(true)
  })

  it('fail-safe: encoding malformado no lanza ni se canonicaliza como admin', async () => {
    // Act — %ZZ hace lanzar a decodeURIComponent; el catch lo trata como no-admin
    const res = await middleware(req('/%61dmin/inbo%ZZ'))

    // Assert — sin redirect canónico y sin excepción
    expect(res.status).not.toBe(307)
    expect(res.headers.get('location')).toBeNull()
  })

  it('no toca rutas públicas: /contacto no se redirige', async () => {
    // Act
    const res = await middleware(req('/contacto'))

    // Assert
    expect(res.headers.get('location')).toBeNull()
    expect(res.status).not.toBe(307)
  })
})

/**
 * El nonce de la CSP tiene que llegar a Next por el REQUEST.
 *
 * Next lo extrae del header Content-Security-Policy del request para estampar sus inline scripts.
 * Si solo va en la respuesta, en Vercel el navegador los bloquea y ninguna página hidrata. En
 * local no se nota (`next start` copia los headers de respuesta al request), así que esta prueba
 * mira directamente lo que el middleware le pasa al render.
 */
describe('middleware — nonce de la CSP', () => {
  const NONCE = /'nonce-([^']+)'/

  it.each(['/admin/login', '/contacto', '/conocernos', '/comunidad', '/'])(
    'pasa al render la misma CSP con nonce que manda al navegador: %s',
    async ruta => {
      // Act
      const res = await middleware(req(ruta))

      // Assert — Next codifica los headers de request sobrescritos con estos prefijos
      const cspRespuesta = res.headers.get('content-security-policy')
      const nonce = cspRespuesta?.match(NONCE)?.[1]
      expect(nonce).toBeTruthy()
      expect(res.headers.get('x-middleware-override-headers')?.split(',')).toContain('content-security-policy')
      expect(res.headers.get('x-middleware-request-content-security-policy')).toBe(cspRespuesta)
      expect(res.headers.get('x-middleware-request-x-nonce')).toBe(nonce)
    },
  )

  it('usa un nonce distinto en cada request', async () => {
    // Act
    const [a, b] = await Promise.all([middleware(req('/contacto')), middleware(req('/contacto'))])

    // Assert
    const nonces = [a, b].map(r => r.headers.get('content-security-policy')?.match(NONCE)?.[1])
    expect(nonces[0]).not.toBe(nonces[1])
  })

  it('descarta la CSP que mande el cliente en el request', async () => {
    // Arrange
    const falsa = "script-src 'nonce-elegidoPorElCliente'"
    const peticion = new NextRequest('http://localhost:3000/contacto', {
      headers: { 'content-security-policy': falsa },
    })

    // Act
    const res = await middleware(peticion)

    // Assert
    expect(res.headers.get('x-middleware-request-content-security-policy')).toBe(
      res.headers.get('content-security-policy'),
    )
  })
})
