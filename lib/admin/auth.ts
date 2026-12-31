import { timingSafeEqual } from 'crypto'
import { type NextRequest } from 'next/server'

/** Compara el Bearer de la solicitud con cada secreto configurado, en tiempo constante. */
function bearerCoincide(req: NextRequest, secretos: readonly (string | undefined)[]): boolean {
  const auth = req.headers.get('authorization') ?? ''
  if (!auth.startsWith('Bearer ')) return false
  const recibido = Buffer.from(auth.slice(7))

  return secretos.some((secreto) => {
    // HTTP descarta los espacios y saltos de línea de los extremos del header: un secreto
    // guardado en Vercel con un salto de línea al final nunca coincidiría.
    const esperado = Buffer.from(secreto?.trim() ?? '')
    return esperado.length > 0 && esperado.length === recibido.length && timingSafeEqual(esperado, recibido)
  })
}

/**
 * Verifica Authorization: Bearer <token> contra INTERNAL_API_SECRET (llamadas manuales)
 * o CRON_SECRET (Vercel Cron).
 */
export function isAuthorized(req: NextRequest): boolean {
  return bearerCoincide(req, [process.env.INTERNAL_API_SECRET, process.env.CRON_SECRET])
}

/**
 * Como isAuthorized, y además acepta WORKER_API_SECRET, el secreto propio del Worker de
 * Cloudflare (workers/tareas-programadas). Usarla solo en los endpoints que el Worker llama:
 * así, si ese secreto se filtra, no abre el resto de /api/admin ni sirve para firmar enlaces.
 */
export function isAuthorizedTarea(req: NextRequest): boolean {
  return isAuthorized(req) || bearerCoincide(req, [process.env.WORKER_API_SECRET])
}
