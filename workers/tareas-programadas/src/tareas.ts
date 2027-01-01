const APP_URL = 'https://tu-lugar-en-galicia.vercel.app'
const TIMEOUT_AVISO_MS = 10_000

export type Env = {
  /** Secreto propio del Worker. El mismo valor tiene que estar en Vercel → Production. */
  WORKER_API_SECRET?: string
  /** Protection Bypass for Automation: deja pasar la llamada con el sitio bloqueado en Vercel. */
  VERCEL_BYPASS_SECRET?: string
  /** JSON { slug: dirección de aviso } de los checks de Healthchecks.io. */
  HEALTHCHECKS_PING_URLS?: string
}

type Tarea = {
  /** Slug del check en Healthchecks.io. */
  slug: string
  ruta: string
  timeoutMs: number
}

type Aviso = { slug: string; ok: boolean; detalle: string }

type Resultado = Omit<Aviso, 'slug'> & {
  /** Solo en `salud`: un aviso por cada servicio que se pudo evaluar. */
  servicios?: Aviso[]
}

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
  '15 * * * *': {
    slug: 'salud',
    ruta: '/api/admin/salud',
    timeoutMs: 60_000,
  },
}

/**
 * Servicios que controla /api/admin/salud. Cada uno tiene su propio aviso porque Healthchecks.io
 * solo manda un email al cambiar de estado: con uno compartido, mientras un servicio sigue caído
 * no se avisaría la caída de otro.
 *
 * `leidoDe` es el servicio del que sale su dato. Si ese falla, no se pudo evaluar.
 * `alCaer` es el texto de su aviso cuando no alcanza con nombrarlo.
 */
export const SERVICIOS: Readonly<Record<string, { leidoDe?: string; alCaer?: string }>> = {
  supabase: {},
  upstash: {},
  instagram: { leidoDe: 'supabase' },
  'resumen-diario': { leidoDe: 'upstash' },
  aemet: {
    alCaer: 'Hay que renovar la clave del clima: se pide gratis en opendata.aemet.es y se pone en Vercel, en AEMET_API_KEY',
  },
}

/**
 * Un aviso por servicio evaluado. Los que no se pudieron evaluar quedan afuera: sin señal, su
 * aviso conserva el estado que tenía.
 */
export function avisosDeServicios(caidos: readonly string[]): Aviso[] {
  return Object.entries(SERVICIOS)
    .filter(([, { leidoDe }]) => !leidoDe || !caidos.includes(leidoDe))
    .map(([slug, { alCaer = `Falla ${slug}` }]) => {
      const ok = !caidos.includes(slug)
      return { slug, ok, detalle: ok ? 'Funciona' : alCaer }
    })
}

/** Una lista en la que todos los nombres tienen aviso propio. */
function esListaDeServicios(lista: unknown): lista is string[] {
  return Array.isArray(lista) && lista.every((s) => typeof s === 'string' && Object.hasOwn(SERVICIOS, s))
}

function leerJson(texto: string): Record<string, unknown> {
  try {
    const datos: unknown = JSON.parse(texto)
    return typeof datos === 'object' && datos !== null ? (datos as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

/**
 * Resultado de /api/admin/salud, o null si la respuesta no es un informe suyo. Que haya servicios
 * caídos no es una falla de `salud`: la web respondió. Un nombre desconocido sí lo es, porque no
 * tiene aviso propio y se perdería.
 */
function leerInforme(status: number, datos: Record<string, unknown>): Resultado | null {
  // `porRenovar` no viene si en Vercel se vuelve a una versión anterior de la web.
  const { ok, fallas, porRenovar = [] } = datos
  if (!esListaDeServicios(fallas) || !esListaDeServicios(porRenovar)) return null
  if (ok !== (fallas.length === 0) || status !== (ok ? 200 : 503)) return null
  return {
    ok: true,
    detalle: `HTTP ${status}: la web responde`,
    servicios: avisosDeServicios([...fallas, ...porRenovar]),
  }
}

/**
 * Llama al endpoint y exige un 2xx con `ok: true`. No sigue redirecciones: el login de Vercel
 * (Deployment Protection) responde 302 y terminaría en un 200 que no es de la app.
 *
 * El detalle sale hacia Healthchecks.io, así que nunca incluye texto de la respuesta.
 */
async function llamarApp(tarea: Tarea, env: Env): Promise<Resultado> {
  const { WORKER_API_SECRET: secreto, VERCEL_BYPASS_SECRET: bypass } = env
  if (!secreto) return { ok: false, detalle: 'Falta el secreto WORKER_API_SECRET en el Worker' }
  if (!bypass) return { ok: false, detalle: 'Falta el secreto VERCEL_BYPASS_SECRET en el Worker' }

  try {
    const res = await fetch(`${APP_URL}${tarea.ruta}`, {
      headers: { Authorization: `Bearer ${secreto}`, 'x-vercel-protection-bypass': bypass },
      redirect: 'manual',
      signal: AbortSignal.timeout(tarea.timeoutMs),
    })
    const datos = leerJson(await res.text())

    if (res.status >= 300 && res.status < 400) {
      return {
        ok: false,
        detalle: `HTTP ${res.status}: redirección, la llamada no llegó a la app (¿VERCEL_BYPASS_SECRET vencido o borrado?)`,
      }
    }
    const informe = tarea.slug === 'salud' ? leerInforme(res.status, datos) : null
    if (informe) return informe
    if (!res.ok) return { ok: false, detalle: `HTTP ${res.status}: la tarea no se completó` }
    if (datos.ok !== true || tarea.slug === 'salud') {
      return { ok: false, detalle: `HTTP ${res.status}, pero la respuesta no es la del endpoint` }
    }
    return { ok: true, detalle: `HTTP ${res.status}` }
  } catch (err) {
    const motivo = err instanceof Error ? err.name : 'error desconocido'
    return { ok: false, detalle: `No se pudo conectar con la app (${motivo})` }
  }
}

/** Informa el resultado a Healthchecks.io, que es quien manda el email. */
async function avisar({ slug, ok, detalle }: Aviso, direcciones: string | undefined): Promise<void> {
  const direccion = leerJson(direcciones ?? '')[slug]
  if (typeof direccion !== 'string') {
    throw new Error(`${slug}: falta su dirección de aviso en HEALTHCHECKS_PING_URLS`)
  }

  let respuesta: string
  try {
    const res = await fetch(`${direccion}${ok ? '' : '/fail'}`, {
      method: 'POST',
      body: detalle,
      signal: AbortSignal.timeout(TIMEOUT_AVISO_MS),
    })
    respuesta = `HTTP ${res.status}`
    if (res.ok) return
  } catch (err) {
    // Solo el nombre: el mensaje podría arrastrar la dirección, que es secreta.
    respuesta = err instanceof Error ? err.name : 'error desconocido'
  }
  throw new Error(`${slug}: no se pudo avisar a Healthchecks.io (${respuesta})`)
}

/** Envía los avisos por separado: que uno no salga no frena a los demás. Devuelve los errores. */
async function avisarTodos(avisos: readonly Aviso[], direcciones: string | undefined): Promise<string[]> {
  const envios = await Promise.allSettled(avisos.map((aviso) => avisar(aviso, direcciones)))
  return envios.flatMap((e) => (e.status === 'rejected' ? [(e.reason as Error).message] : []))
}

/**
 * Ejecuta la tarea del cron recibido. Lanza si algo falla, para que la ejecución también figure
 * como fallida en Cloudflare.
 */
export async function ejecutarTarea(cron: string, env: Env): Promise<void> {
  const tarea = TAREAS[cron]
  if (!tarea) throw new Error(`Cron sin tarea asignada: ${cron}`)

  const { ok, detalle, servicios = [] } = await llamarApp(tarea, env)
  const sinAvisar = await avisarTodos(servicios, env.HEALTHCHECKS_PING_URLS)
  // El aviso de un servicio nunca se atrasa solo (ver scripts/robot.mjs). Si no se pudo enviar,
  // lo informa la tarea: de otro modo la caída pasaría sin que nadie se entere.
  const propio: Aviso = {
    slug: tarea.slug,
    ok: ok && sinAvisar.length === 0,
    detalle: [detalle, ...sinAvisar].join('. '),
  }
  const problemas = [propio, ...servicios].filter((a) => !a.ok).map((a) => `${a.slug}: ${a.detalle}`)
  problemas.forEach((p) => console.error(p))

  problemas.push(...(await avisarTodos([propio], env.HEALTHCHECKS_PING_URLS)))
  if (problemas.length > 0) throw new Error(problemas.join(' | '))
}
