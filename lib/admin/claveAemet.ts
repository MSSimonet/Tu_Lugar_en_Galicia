/**
 * lib/admin/claveAemet.ts — aviso de que la clave de AEMET (clima de las ciudades) está por vencer.
 *
 * Desde 2026 las claves nuevas duran 3 meses, y las anteriores, sin fecha, se rechazan cada vez más
 * desde el 15/10/2026 (docs/servicios-y-vencimientos.md). La fecha se lee de la propia clave, que es
 * un JWT: no hace falta llamar a AEMET.
 */

const DIA_MS = 24 * 60 * 60 * 1000
const VIDA_DIAS = 90
const AVISAR_DIAS = 15

/** Fecha de vencimiento, o null si la clave falta o no se puede leer. Sin `exp`, tres meses desde que se emitió. */
function venceEl(clave: string | undefined): Date | null {
  try {
    const datos: unknown = JSON.parse(Buffer.from(clave?.split('.')[1] ?? '', 'base64url').toString())
    if (typeof datos !== 'object' || datos === null) return null
    if ('exp' in datos && typeof datos.exp === 'number') return new Date(datos.exp * 1000)
    if ('iat' in datos && typeof datos.iat === 'number') return new Date(datos.iat * 1000 + VIDA_DIAS * DIA_MS)
    return null
  } catch {
    return null
  }
}

/**
 * Aviso para el resumen diario y para la alarma (lib/admin/salud.ts), o null si a la clave le quedan
 * más de 15 días. Nunca incluye la clave.
 */
export function avisoClaveAemet(clave: string | undefined, ahora: Date = new Date()): string | null {
  const vence = venceEl(clave)
  if (vence && vence.getTime() - ahora.getTime() > AVISAR_DIAS * DIA_MS) return null

  const fecha = vence?.toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid' })
  const estado = !vence
    ? 'La clave de AEMET falta o no se puede leer: las páginas de ciudad no muestran el clima.'
    : vence > ahora
      ? `La clave de AEMET, que da el clima de las páginas de ciudad, vence el ${fecha}.`
      : `La clave de AEMET venció el ${fecha}: las páginas de ciudad pueden quedarse sin clima.`
  return `${estado} Hay que pedir otra en opendata.aemet.es (es gratis y dura 3 meses) y ponerla en Vercel, en AEMET_API_KEY.`
}
