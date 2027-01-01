/**
 * lib/admin/salud.ts — control de los servicios que se apagan sin avisar.
 *
 * Usa de verdad Supabase y Upstash: además de comprobar que responden, esa actividad evita que
 * los planes gratis los pausen o los borren (docs/servicios-y-vencimientos.md).
 */
import { randomUUID } from 'crypto'
import { Redis } from '@upstash/redis'
import { avisoClaveAemet } from '@/lib/admin/claveAemet'
import { horasDesdeUltimoLatido } from '@/lib/admin/latidos'
import { diasHasta, leerInstagramToken } from '@/lib/instagram/tokenRepo'
import { getSupabaseServerClient } from '@/lib/supabase/serverClient'

const LIMITE_MS = 8_000
const PRUEBA_TTL_SEGUNDOS = 60
/** refrescar-token renueva a los 10 días: con 7 o menos, la renovación lleva días fallando. */
const INSTAGRAM_DIAS_MINIMOS = 7
/** Vercel Hobby lanza el cron en cualquier momento de la hora indicada: 24 h más ese margen. */
const RESUMEN_HORAS_MAXIMAS = 26

/** Los nombres viajan en la respuesta y en el email de aviso: no incluir nunca datos ni mensajes. */
export type Servicio = 'supabase' | 'upstash' | 'instagram' | 'resumen-diario'
/** Servicios cuya clave vence y solo la puede renovar una persona. */
export type ClaveManual = 'aemet'

export interface InformeSalud {
  ok: boolean
  fallas: Servicio[]
  /**
   * Claves vencidas o por vencer. No son una falla: se avisa antes, cuando todavía funcionan. Van
   * aparte porque el Worker descarta el informe entero si en `fallas` hay un nombre que no conoce.
   */
  porRenovar: ClaveManual[]
  /** Días que le quedan al token de Instagram. null: no hay cuenta conectada o el token no vence. */
  instagramDiasRestantes: number | null
}

function conLimite<T>(promesa: PromiseLike<T>): Promise<T> {
  let reloj: ReturnType<typeof setTimeout>
  const limite = new Promise<never>((_, reject) => {
    reloj = setTimeout(() => reject(new Error('Tiempo agotado')), LIMITE_MS)
  })
  return Promise.race([promesa, limite]).finally(() => clearTimeout(reloj))
}

async function controlar<T>(servicio: Servicio, prueba: () => Promise<T>): Promise<{ ok: boolean; valor?: T }> {
  try {
    return { ok: true, valor: await conLimite(prueba()) }
  } catch (err) {
    // Solo el tipo de error: el mensaje podría arrastrar direcciones o datos.
    console.error(`[salud] ${servicio}: falla (${err instanceof Error ? err.name : 'desconocido'})`)
    return { ok: false }
  }
}

async function probarSupabase(): Promise<void> {
  const { error } = await getSupabaseServerClient().from('leads').select('id').limit(1)
  if (error) throw new Error('Supabase no respondió la consulta')
}

async function probarUpstash(): Promise<void> {
  const redis = Redis.fromEnv()
  // Clave única: dos controles a la vez no se pisan la prueba.
  const valor = randomUUID()
  await redis.set(`salud:${valor}`, valor, { ex: PRUEBA_TTL_SEGUNDOS })
  if ((await redis.get<string>(`salud:${valor}`)) !== valor) throw new Error('Upstash no devolvió lo escrito')
}

async function probarInstagram(): Promise<number | null> {
  const token = await leerInstagramToken()
  if (!token?.expiresAt) return null
  return diasHasta(token.expiresAt)
}

export async function controlarSalud(): Promise<InformeSalud> {
  const [supabase, upstash] = await Promise.all([
    controlar('supabase', probarSupabase),
    controlar('upstash', probarUpstash),
  ])
  // Se leen de los anteriores. Si la lectura falla, la falla es de la base y no de ellos: el
  // Worker cuenta con eso para no dar una falsa alarma por un servicio que no se pudo evaluar.
  const [instagram, resumen] = await Promise.all([
    supabase.ok ? controlar('supabase', probarInstagram) : null,
    upstash.ok ? controlar('upstash', () => horasDesdeUltimoLatido('resumen-diario')) : null,
  ])

  const dias = instagram?.valor ?? null
  const fallas: Servicio[] = []
  if (!instagram?.ok) fallas.push('supabase')
  if (!resumen?.ok) fallas.push('upstash')
  if (dias !== null && dias <= INSTAGRAM_DIAS_MINIMOS) fallas.push('instagram')
  if ((resumen?.valor ?? 0) > RESUMEN_HORAS_MAXIMAS) fallas.push('resumen-diario')

  return {
    ok: fallas.length === 0,
    fallas,
    porRenovar: avisoClaveAemet(process.env.AEMET_API_KEY) ? ['aemet'] : [],
    instagramDiasRestantes: dias,
  }
}
