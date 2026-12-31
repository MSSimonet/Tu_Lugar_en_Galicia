const APP_URL = 'https://tu-lugar-en-galicia.vercel.app'
const HEALTHCHECKS_URL = 'https://hc-ping.com'
const TIMEOUT_AVISO_MS = 10_000

export type Env = {
  INTERNAL_API_SECRET?: string
  HEALTHCHECKS_PING_KEY?: string
}

type Tarea = {
  /** Slug del check en Healthchecks.io. */
  slug: string
  ruta: string
  timeoutMs: number
}

type Resultado = { ok: boolean; detalle: string }

/** Una tarea por Cron Trigger. Las claves son las expresiones de wrangler.jsonc. */
export const TAREAS: Readonly<Record<string, Tarea>> = {
  '0 * * * *': {
    slug: 'recordatorio-silvana',
    ruta: '/api/admin/recordatorio-silvana',
    timeoutMs: 60_000,
  },
  '30 * * * *': {
    slug: 'instagram-refrescar-token',
    ruta: '/api/admin/instagram/refrescar-token',
    timeoutMs: 60_000,
  },
  '0 8 * * MON': {
    slug: 'upstash-keepalive',
    ruta: '/api/admin/upstash-keepalive',
    timeoutMs: 30_000,
  },
}

function esRespuestaDeLaApp(cuerpo: string): boolean {
  try {
    const datos: unknown = JSON.parse(cuerpo)
    return typeof datos === 'object' && datos !== null && 'ok' in datos && datos.ok === true
  } catch {
    return false
  }
}

/**
 * Llama al endpoint y exige un 2xx con `ok: true`. No sigue redirecciones: el login de Vercel
 * (Deployment Protection) responde 302 y terminaría en un 200 que no es de la app.
 *
 * El detalle sale hacia Healthchecks.io, así que nunca incluye el cuerpo de la respuesta.
 */
async function llamarApp(tarea: Tarea, secreto: string | undefined): Promise<Resultado> {
  if (!secreto) return { ok: false, detalle: 'Falta el secreto INTERNAL_API_SECRET en el Worker' }

  try {
    const res = await fetch(`${APP_URL}${tarea.ruta}`, {
      headers: { Authorization: `Bearer ${secreto}` },
      redirect: 'manual',
      signal: AbortSignal.timeout(tarea.timeoutMs),
    })
    const cuerpo = await res.text()

    if (res.status >= 300 && res.status < 400) {
      return {
        ok: false,
        detalle: `HTTP ${res.status}: redirección, la llamada no llegó a la app (¿Deployment Protection de Vercel activa?)`,
      }
    }
    if (!res.ok) return { ok: false, detalle: `HTTP ${res.status}: la tarea no se completó` }
    if (!esRespuestaDeLaApp(cuerpo)) {
      return { ok: false, detalle: `HTTP ${res.status}, pero la respuesta no es la del endpoint` }
    }
    return { ok: true, detalle: `HTTP ${res.status}` }
  } catch (err) {
    const motivo = err instanceof Error ? err.name : 'error desconocido'
    return { ok: false, detalle: `No se pudo conectar con la app (${motivo})` }
  }
}

/** Informa el resultado a Healthchecks.io, que es quien manda el email. */
async function avisar(tarea: Tarea, resultado: Resultado, pingKey: string | undefined): Promise<void> {
  if (!pingKey) throw new Error(`${tarea.slug}: falta el secreto HEALTHCHECKS_PING_KEY`)

  let respuesta: string
  try {
    const res = await fetch(
      `${HEALTHCHECKS_URL}/${pingKey}/${tarea.slug}${resultado.ok ? '' : '/fail'}`,
      {
        method: 'POST',
        body: resultado.detalle,
        signal: AbortSignal.timeout(TIMEOUT_AVISO_MS),
      },
    )
    respuesta = `HTTP ${res.status}`
    if (res.ok) return
  } catch (err) {
    // Solo el nombre: el mensaje podría arrastrar la URL, que lleva la ping key.
    respuesta = err instanceof Error ? err.name : 'error desconocido'
  }
  throw new Error(`${tarea.slug}: no se pudo avisar a Healthchecks.io (${respuesta})`)
}

/**
 * Ejecuta la tarea del cron recibido. Lanza si la tarea falla, para que la ejecución también
 * figure como fallida en Cloudflare.
 */
export async function ejecutarTarea(cron: string, env: Env): Promise<void> {
  const tarea = TAREAS[cron]
  if (!tarea) throw new Error(`Cron sin tarea asignada: ${cron}`)

  const resultado = await llamarApp(tarea, env.INTERNAL_API_SECRET)
  const linea = `${tarea.slug}: ${resultado.detalle}`
  if (!resultado.ok) console.error(linea)

  await avisar(tarea, resultado, env.HEALTHCHECKS_PING_KEY)
  if (!resultado.ok) throw new Error(linea)
}
