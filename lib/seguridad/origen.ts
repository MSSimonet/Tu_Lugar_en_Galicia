import type { NextRequest } from 'next/server'

/**
 * ¿Este POST sale de nuestra propia web?
 *
 * Los endpoints públicos solo los llama el fetch() de nuestras páginas, y el navegador manda
 * siempre `Origin` en un POST. Se acepta cuando ese origen es el mismo host que atiende la
 * petición. Sin `Origin`, o con uno ilegible, se rechaza (fail-closed).
 *
 * Reemplaza a una lista fija de dominios copiada en diez rutas. La lista dejaba fuera al
 * dominio propio hasta que alguien cargara NEXT_PUBLIC_SITE_URL (docs/arranque.md §5.19) y a
 * http://127.0.0.1:3000, que es la dirección que abre `npm run dev`: allí todos los
 * formularios respondían 403.
 *
 * Un cliente que no es un navegador puede falsificar las dos cabeceras, igual que antes podía
 * falsificar `Origin`: contra eso están el rate limit y las validaciones, no este control.
 */
export function esMismoOrigen(req: NextRequest): boolean {
  const origen = req.headers.get('origin')
  if (!origen) return false

  const hostPropio = (req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? '')
    .split(',')[0]
    .trim()
    .toLowerCase()
  if (!hostPropio) return false

  try {
    return new URL(origen).host === hostPropio
  } catch {
    return false
  }
}
