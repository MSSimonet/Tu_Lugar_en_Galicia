import { createHash } from 'node:crypto'

import { Ratelimit } from '@upstash/ratelimit'
import { Redis } from '@upstash/redis'

/**
 * Topes que el límite por IP de cada endpoint no cubre.
 *
 * Los `correo-*` se cuentan POR DESTINATARIO. Varios formularios mandan un correo a una
 * dirección que nadie verificó todavía: cambiando de IP servían para llenarle la casilla a
 * cualquiera y para agotar la cuota diaria de Resend, que es la misma que usan los avisos a
 * Silvana y los códigos de agenda.
 *
 * Los `gina-*` se cuentan POR IP. El límite general de Gina es alto a propósito (46 peticiones
 * por conversación), así que no frena a quien solo repite el paso que guarda o envía.
 */
const TOPES = {
  'correo-plan': { cantidad: 3, ventana: '24 h' },
  'correo-registro': { cantidad: 5, ventana: '24 h' },
  'correo-gestion': { cantidad: 5, ventana: '24 h' },
  // Más alto: quien escribe a varias familias el mismo día recibe una confirmación por mensaje.
  'correo-mensaje': { cantidad: 10, ventana: '24 h' },
  'gina-lead-nuevo': { cantidad: 10, ventana: '1 h' },
  'gina-plan': { cantidad: 10, ventana: '24 h' },
} as const

export type Tope = keyof typeof TOPES

/** Para los formularios públicos. No dice si ese correo está registrado o no. */
export const AVISO_TOPE_DE_CORREO =
  'Ya hay varias solicitudes con ese correo hoy. Revisa tu bandeja de entrada y la de spam, o vuelve a intentarlo mañana.'

const redis =
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
    ? Redis.fromEnv()
    : null

const limitadores = new Map<Tope, Ratelimit>(
  redis
    ? (Object.keys(TOPES) as Tope[]).map((tope) => [
        tope,
        new Ratelimit({
          redis,
          limiter: Ratelimit.slidingWindow(TOPES[tope].cantidad, TOPES[tope].ventana),
          analytics: false,
          prefix: `tope:${tope}`,
        }),
      ])
    : [],
)

/**
 * Cuenta un uso y dice si sigue dentro del tope.
 *
 * `clave` es un correo o una IP y se guarda como hash: en Redis no queda ningún dato personal.
 * Si faltan las variables de Upstash responde `false`; si Upstash falla, `true`, igual que el
 * rate limit del resto de los endpoints (CLAUDE.md §9, A03).
 */
export async function dentroDelTope(tope: Tope, clave: string): Promise<boolean> {
  const limitador = limitadores.get(tope)
  if (!limitador) return false

  const hash = createHash('sha256').update(clave.trim().toLowerCase()).digest('hex')
  try {
    const { success } = await limitador.limit(hash)
    return success
  } catch {
    console.error(`[topes] ${tope}: Upstash no responde — se deja pasar`, { ts: Date.now() })
    return true
  }
}
