/**
 * lib/admin/latidos.ts — última vez que una tarea programada terminó bien.
 *
 * El resumen diario lo dispara Vercel Cron, que no avisa si falla. La tarea anota acá cada
 * ejecución correcta y /api/admin/salud, que corre cada hora con alarma por email, controla que
 * no se haya atrasado.
 */
import { Redis } from '@upstash/redis'

const HORA_MS = 60 * 60 * 1000
const PREFIJO = 'latido:'

export type TareaConLatido = 'resumen-diario'

export async function registrarLatido(tarea: TareaConLatido): Promise<void> {
  await Redis.fromEnv().set(`${PREFIJO}${tarea}`, new Date().toISOString())
}

/**
 * Horas desde la última ejecución correcta. Si no hay ninguna anotada, empieza a contar desde
 * ahora: una tarea que nunca llega a correr también termina figurando como atrasada.
 */
export async function horasDesdeUltimoLatido(tarea: TareaConLatido): Promise<number> {
  const redis = Redis.fromEnv()
  const clave = `${PREFIJO}${tarea}`
  await redis.set(clave, new Date().toISOString(), { nx: true })
  const horas = (Date.now() - new Date((await redis.get<string>(clave)) ?? '').getTime()) / HORA_MS
  if (Number.isNaN(horas)) throw new Error('Latido ilegible')
  return horas
}
