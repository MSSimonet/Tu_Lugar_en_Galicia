import { NextRequest, NextResponse } from 'next/server'
import { getToken } from 'next-auth/jwt'

// Hashes SHA-256 de los <script> inline estáticos (JSON-LD + script de tema).
// El script de tema también recibe el nonce dinámico desde layout.tsx — los hashes
// quedan como fallback para navegadores sin soporte de nonce (CSP nivel 1).
// Si se edita el texto de alguno de estos scripts, recalcular su hash o el
// navegador lo bloqueará silenciosamente (violación CSP en consola).
const INLINE_SCRIPT_HASHES = [
  "'sha256-edYg9fl05ovKB+T26P9DMd3yq6CIIJHZWwUg9FA7RTI='", // app/layout.tsx — script de tema
  "'sha256-D6OU0n76o3oia0DoRGnz4iTMPdRK/g6+BrT3Hgt0ckM='", // app/page.tsx — localBusinessSchema
  "'sha256-6h87612lImx4Fr21J9FjdmL2CAW9sx7nW11lyuFOLsg='", // app/como-funciona/page.tsx — serviceSchema
  "'sha256-1ufvVU5bMgI8WxxGfjT0d6fy4F+nOdBtDMvLySZU3nA='", // app/faq/page.tsx — faqSchema
  "'sha256-cF0u/u2vllNGxdaGy96XQAjVlJMZy/HlI1bQG1D3enE='", // ciudades/vigo — faqSchema
  "'sha256-Fs2V+FE6G5LNnzevO3JSBT/bglL99gLK+3z45PVcCa4='", // ciudades/a-coruna — faqSchema
  "'sha256-9SDn+KQYgJq68dFduZgm2XKxAYgTeJm7SIUN2EfI0J4='", // ciudades/lugo — faqSchema
  "'sha256-0Dtu2XL9B+FtdogvyZoRycaW7o5mrViTbH2laqjbhk8='", // ciudades/pontevedra — faqSchema
  "'sha256-vKxaNcvBUyM57hJDfsI6keY5bWEfU28mdT21jXGvlhE='", // ciudades/santiago-de-compostela — faqSchema
].join(' ')

export async function middleware(req: NextRequest) {
  // Un nonce criptográfico por request. Next.js NO lee 'x-nonce': para estampar el nonce en
  // los inline scripts que genera (__next_f.push(...), sin los que React no hidrata) lo
  // extrae del header Content-Security-Policy DEL REQUEST. Ver el set() más abajo.
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64')
  const { pathname } = req.nextUrl

  // Pasar el nonce al layout: headers() en app/layout.tsx lo lee y lo pone en
  // el script anti-flash. Solo cubre ese script, no los de Next.
  const requestHeaders = new Headers(req.headers)
  requestHeaders.set('x-nonce', nonce)

  // app/layout.tsx lee este header para NO renderizar el Header/Footer/GinaWidget
  // del sitio público en ninguna página de /admin/* (login, dashboard, inbox,
  // ficha 360°, la ficha con token de Fase 1) — es un panel interno, no debe
  // mostrar la navegación ni el widget de cara al cliente.
  requestHeaders.set('x-admin-route', pathname.startsWith('/admin/') ? '1' : '0')

  const csp = [
    "default-src 'self'",
    // 'nonce-{nonce}': cubre el script anti-flash (layout.tsx) y todos los
    // __next_f.push(...) de hidratación RSC que Next.js genera por request.
    // Los hashes quedan como fallback para browsers sin soporte de nonce (CSP1).
    // 'unsafe-eval' solo en dev: React usa eval() en desarrollo para reconstruir
    // call stacks. En producción React nunca usa eval() — Vercel deploy es seguro.
    `script-src 'self' 'nonce-${nonce}' ${process.env.NODE_ENV === 'development' ? "'unsafe-eval' " : ''}${INLINE_SCRIPT_HASHES} https://app.cal.com`,
    // style-src mantiene 'unsafe-inline': el proyecto usa atributos style={{}}
    // de forma masiva (cientos de usos); los hashes/nonces de CSP no cubren
    // atributos style="", solo <style> como elemento — migrarlo requeriría
    // reescribir el enfoque de estilos del proyecto, no solo agregar CSP.
    // (fonts.googleapis.com ya no hace falta acá: next/font/google descarga
    // las fuentes en build time y las sirve desde /_next/static/media — no
    // hay ningún request en runtime a Google Fonts, verificado en preview.)
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    // https://*.tile.openstreetmap.org: tiles del mapa de Comunidad de Acogida (Leaflet.js).
    // https://*.supabase.co: las fotos de perfil de Comunidad, que desde B2 se suben a
    //   Supabase Storage y se sirven desde ahí. Es el host de nuestro propio proyecto, no un
    //   tercero abierto, y el bucket solo acepta escritura de la service_role (migración 0012).
    //   Ojo con el dato al pasar: mientras la foto era una URL pegada a mano ("tu foto de
    //   perfil en redes sociales"), esta directiva ya la estaba bloqueando — ninguna de esas
    //   fotos llegó nunca a verse. Pasar a archivo subido arregla eso de paso.
    // placehold.co salió de la lista (auditoría 2026-07-25, C3): ya no queda
    // ninguna imagen servida por ese host, así que deja de estar permitido.
    "img-src 'self' data: blob: https://*.tile.openstreetmap.org https://*.supabase.co",
    "media-src 'self'",
    "frame-src https://app.cal.com https://cal.com",
    // https://*.supabase.co: el mapa de Comunidad de Acogida consume Supabase directo desde
    // el cliente (docs/comunidad-de-acogida.md §4) — necesita connect-src, no solo server-side.
    "connect-src 'self' https://app.cal.com https://cal.com https://*.supabase.co",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "upgrade-insecure-requests",
  ].join('; ')

  // La CSP va también en el REQUEST, no solo en la respuesta: es de donde Next saca el nonce.
  // `next start` copia los headers de respuesta del middleware al request y tapa la omisión;
  // Vercel no lo hace. Sin esta línea todo funciona en local, pero en Vercel el navegador
  // bloquea los scripts de Next y ninguna página hidrata (React error #412).
  requestHeaders.set('Content-Security-Policy', csp)

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  })

  const isSensitiveRoute =
    pathname.startsWith('/admin/') ||
    pathname.startsWith('/api/admin/') ||
    pathname.startsWith('/api/webhooks/')

  response.headers.set('Content-Security-Policy', csp)
  response.headers.set('X-Content-Type-Options', 'nosniff')
  response.headers.set('X-Frame-Options', 'DENY')

  // Cache-Control por defecto para API dinámicas/sensibles (ZAP: "Missing Cache-Control
  // Header"). Se excluyen /api/clima y /api/marcador porque ya declaran su propio
  // Cache-Control público (s-maxage) a propósito para CDN — un header puesto acá
  // pisaría el suyo, ya que el que se setea en middleware.ts gana sobre el que
  // devuelve el route handler (verificado empíricamente: mismo orden de ejecución
  // que CSP/X-Frame-Options más arriba).
  const isCacheableApiRoute =
    pathname.startsWith('/api/clima/') || pathname === '/api/marcador'
  if (pathname.startsWith('/api/') && !isCacheableApiRoute) {
    response.headers.set('Cache-Control', 'no-store')
  }

  // Referrer-Policy vive únicamente acá (no en vercel.json) — vercel.json aplica
  // sus reglas al final, en el edge, y pisaría este valor por rutas para todas
  // las rutas incluidas las admin, anulando el no-referrer que protege los
  // links con token en query string (A09).
  response.headers.set(
    'Referrer-Policy',
    isSensitiveRoute ? 'no-referrer' : 'strict-origin-when-cross-origin',
  )
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')

  // Canonicalización de rutas de admin percent-encoded, ANTES del gate de sesión (hallazgo F1).
  //
  // req.nextUrl.pathname llega SIN decodificar: NextURL usa el parser WHATWG, que no decodifica
  // %xx (verificado en node_modules/next/dist/server/web/next-url.js — su único `get pathname()`
  // no tiene un solo decodeURIComponent, y no existe accessor decodificado en la API pública).
  // Por eso el `startsWith('/admin/')` del gate de más abajo no reconocía `/%61dmin/inbox` como
  // ruta de admin: el gate no disparaba, el request pasaba de largo, y el router de Next —que SÍ
  // decodifica para resolver la ruta— terminaba sirviendo un 500 en Vercel por el desajuste entre
  // la URL codificada y la ruta ya decodificada. Confirmado en producción: el 500 traía
  // `Referrer-Policy: strict-origin-when-cross-origin` (no `no-referrer`), o sea que el middleware
  // había tratado el path como NO-admin.
  //
  // Si al decodificar el path cambia y cae en el área de admin, redirigimos a la forma canónica.
  // Ese segundo request entra como `/admin/...` normal y pasa por el mismo gate que cualquier otro
  // —sin duplicar la lógica de sesión— y el render nunca ve una URL codificada. Cubre los tres
  // casos: `/%61dmin/inbox` sin sesión → canónica → gate → login; con sesión → canónica → render;
  // y `/%61dmin/login` → `/admin/login` → render (sin loop ni 500). No hay bucle: la forma canónica
  // ya decodificada cumple `decoded === pathname`, así que no vuelve a entrar acá.
  //
  // decodeURIComponent puede lanzar con secuencias malformadas (`%ZZ`, `%` suelto): fail-safe, se
  // trata como no-admin (se queda con el path crudo). Next tampoco puede resolver esa ruta a una
  // página real —usa el mismo decode que lanza—, así que no hay dato que exponer.
  let decodedPathname = pathname
  try {
    decodedPathname = decodeURIComponent(pathname)
  } catch {
    decodedPathname = pathname
  }
  const decodedEsAdmin = decodedPathname === '/admin' || decodedPathname.startsWith('/admin/')
  if (decodedPathname !== pathname && decodedEsAdmin) {
    const canonicalUrl = new URL(req.url)
    canonicalUrl.pathname = decodedPathname
    const canonicalRedirect = NextResponse.redirect(canonicalUrl)
    canonicalRedirect.headers.set('Content-Security-Policy', csp)
    canonicalRedirect.headers.set('X-Content-Type-Options', 'nosniff')
    canonicalRedirect.headers.set('X-Frame-Options', 'DENY')
    canonicalRedirect.headers.set('Referrer-Policy', 'no-referrer')
    canonicalRedirect.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
    return canonicalRedirect
  }

  // Gate de sesión NextAuth para /admin/* (páginas HTML que abre Silvana en el
  // navegador). NO cubre /api/admin/ ni /api/webhooks/ — esos siguen con su
  // propio Bearer secret (lib/admin/auth.ts), pensado para llamadas de cron o
  // servidor a servidor, no para un login humano.
  const isAdminPage = pathname.startsWith('/admin/') && pathname !== '/admin/login'
  if (isAdminPage) {
    // secureCookie debe coincidir con el mismo cálculo que usa Auth.js al fijar
    // la cookie (protocolo https → nombre con prefijo "__Secure-"); si no,
    // getToken busca el nombre de cookie equivocado y nunca encuentra la sesión
    // en producción, aunque el login haya sido exitoso.
    const token = await getToken({
      req,
      secret: process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET,
      secureCookie: req.nextUrl.protocol === 'https:',
    })
    if (!token) {
      const loginUrl = new URL('/admin/login', req.nextUrl)
      loginUrl.searchParams.set('callbackUrl', pathname + req.nextUrl.search)
      const redirectResponse = NextResponse.redirect(loginUrl)
      redirectResponse.headers.set('Content-Security-Policy', csp)
      redirectResponse.headers.set('X-Content-Type-Options', 'nosniff')
      redirectResponse.headers.set('X-Frame-Options', 'DENY')
      redirectResponse.headers.set('Referrer-Policy', 'no-referrer')
      redirectResponse.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
      return redirectResponse
    }
  }

  return response
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
