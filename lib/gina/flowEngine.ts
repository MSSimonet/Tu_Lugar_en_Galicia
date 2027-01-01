/**
 * lib/gina/flowEngine.ts — Motor de estados del cuestionario de Gina.
 *
 * Motor puro: sin side effects de IA ni de red.
 * Los pasos de tipo "llm" en Etapa 1 se procesan como inputs de texto normales.
 */

import flow from './flow.json'
import type { GinaSession } from './session'

// ── Tipos del flujo ────────────────────────────────────────────────────────

export type Opcion = {
  label: string
  value: string
}

export type Enlace = {
  texto: string
  href: string
}

type TipoPaso = 'botones' | 'input' | 'llm'

export type Paso = {
  id: string
  tipo: TipoPaso
  campo?: string
  texto: string
  opciones?: Opcion[]
  multiselect?: boolean
  exclusivaValue?: string
  validacion?: 'email' | 'telefono' | 'texto'
  /** Enlace que se muestra debajo del mensaje (el texto de Gina es texto plano). */
  enlace?: Enlace
  siguiente?: string
  ramas?: Record<string, string>
  etiqueta?: string
  accion?: string
}

/** Todos los pasos del cuestionario, en el orden de flow.json. */
export const PASOS: readonly Paso[] = flow as Paso[]

// Índice por id. Es un Map y no un objeto para que "constructor" o "__proto__" no pasen por
// pasos válidos: el id llega del navegador.
const indicePasos = new Map(PASOS.map((paso) => [paso.id, paso]))

/** Obtiene un paso del flujo por su id. Lanza error si no existe. */
export function obtenerPaso(id: string): Paso {
  const paso = indicePasos.get(id)
  if (!paso) throw new Error(`Paso no encontrado en flow.json: "${id}"`)
  return paso
}

// ── Constantes de lógica de negocio ───────────────────────────────────────

/** Ingresos que activan el camino "lead en preparación" cuando no hay garantías. */
const INGRESOS_RIESGO = new Set(['menos-1500', 'sin-ingresos'])

type CamposDerivados = Pick<GinaSession, 'nombre' | 'origenResidencia' | 'etiqueta'>

/**
 * Los tres campos de la sesión que no se preguntan: salen de las respuestas.
 *
 * Un único sitio para calcularlos. Antes el motor los fijaba al responder su paso y el editor
 * los recalculaba por su lado: quien corregía solo el país perdía `origenResidencia`, y con él
 * el país y la modalidad del lead.
 */
export function derivarCampos(respuestas: Readonly<Record<string, unknown>>): CamposDerivados {
  const { nombreCompleto, paisResidencia, garantias, ingresosMensuales } = respuestas

  const nombre = typeof nombreCompleto === 'string' ? nombreCompleto.trim().split(/\s+/)[0] : ''

  // p3_origen guarda 'en_espana' o 'fuera'; p3b_pais lo reemplaza por el nombre del país.
  const origenResidencia =
    typeof paisResidencia !== 'string' || paisResidencia === ''
      ? null
      : paisResidencia === 'en_espana'
        ? 'en_espana'
        : 'fuera'

  const sinGarantias = Array.isArray(garantias) && garantias.includes('ninguna')
  const ingresosDeRiesgo = typeof ingresosMensuales === 'string' && INGRESOS_RIESGO.has(ingresosMensuales)
  const etiqueta = sinGarantias && ingresosDeRiesgo ? 'lead-en-preparacion' : undefined

  return { nombre, origenResidencia, etiqueta }
}

// ── Motor principal ────────────────────────────────────────────────────────

export type ResultadoProcesamiento = {
  sesionActualizada: GinaSession
  siguientePasoId: string
}

/**
 * Procesa la respuesta del usuario en el paso actual y devuelve la sesión
 * actualizada junto con el id del siguiente paso a mostrar.
 *
 * @param session  Estado actual de la sesión
 * @param paso     Definición del paso que se acaba de responder
 * @param respuesta Valor de la opción elegida (string) o array de valores (multiselect)
 */
export function procesarRespuesta(
  session: GinaSession,
  paso: Paso,
  respuesta: string | string[],
): ResultadoProcesamiento {
  const respuestas = paso.campo
    ? { ...session.respuestas, [paso.campo]: respuesta }
    : session.respuestas
  const sesion: GinaSession = { ...session, respuestas, ...derivarCampos(respuestas) }

  const siguientePasoId = resolverSiguiente(sesion, paso, respuesta)

  // La conversación termina al LLEGAR a un paso final, no al responderlo: su única opción es
  // "Cerrar", que el widget resuelve sin llamar al servidor. Mirando solo el paso respondido,
  // `completado` no llegaba nunca a true: los datos se quedaban 24 h en el navegador y no se
  // podía empezar otra conversación.
  const completado = paso.accion === 'fin' || obtenerPaso(siguientePasoId).accion === 'fin'

  return {
    sesionActualizada: { ...sesion, pasoActual: siguientePasoId, completado },
    siguientePasoId,
  }
}

/** Devuelve el array de tipos de mascota capturado en p7b_tipo. */
function getMascotaTipos(sesion: GinaSession): string[] {
  const val = sesion.respuestas['mascotaTipo']
  if (Array.isArray(val)) return val as string[]
  if (typeof val === 'string') return [val]
  return []
}

/**
 * Resuelve el id del siguiente paso según la respuesta y la lógica de ramas.
 * Maneja los pasos virtuales p11_check y p18_check_origen.
 */
function resolverSiguiente(
  sesion: GinaSession,
  paso: Paso,
  respuesta: string | string[],
): string {
  const valorSimple = Array.isArray(respuesta) ? respuesta[0] : respuesta

  // p7b_tipo → cantidad por tipo, luego peso si hay perro
  if (paso.id === 'p7b_tipo') {
    const tipos = Array.isArray(respuesta) ? respuesta : [respuesta]
    if (tipos.includes('perro')) return 'p7c_cant_perros'
    if (tipos.includes('gato')) return 'p7c_cant_gatos'
    return 'p8_documentacion'
  }

  // p7c_cant_perros → si también hay gato, contar gatos; si no, peso del perro
  if (paso.id === 'p7c_cant_perros') {
    return getMascotaTipos(sesion).includes('gato') ? 'p7c_cant_gatos' : 'p7b_peso'
  }

  // p7c_cant_gatos → si hay perro, peso del perro; si no, documentación
  if (paso.id === 'p7c_cant_gatos') {
    return getMascotaTipos(sesion).includes('perro') ? 'p7b_peso' : 'p8_documentacion'
  }

  // Paso virtual: p11_check — lógica post-garantías
  if (paso.id === 'p11_garantias') {
    const nextId = sesion.etiqueta === 'lead-en-preparacion'
      ? 'p11_lead_preparacion'
      : 'p12_presupuesto'
    return nextId
  }

  // Paso virtual: p18_check_origen — rama según origen de residencia.
  // Si el siguiente calculado sería p18_check_origen (paso vacío sin texto),
  // lo resolvemos directamente aquí según origenResidencia capturado en p3_origen.
  if (paso.id === 'p18_check_origen' || paso.id === 'p17_licencia' || paso.id === 'p17b_canje') {
    const rawNext = resolverRama(paso, valorSimple)
    if (rawNext === 'p18_check_origen') {
      return sesion.origenResidencia === 'en_espana' ? 'p18a_ciudad' : 'p21_tipo_inmueble'
    }
    return rawNext
  }

  return resolverRama(paso, valorSimple)
}

/** Resuelve la siguiente ruta via ramas[valor] || paso.siguiente */
function resolverRama(paso: Paso, valor: string): string {
  if (paso.ramas && Object.hasOwn(paso.ramas, valor)) {
    return paso.ramas[valor]
  }
  if (paso.siguiente) {
    return paso.siguiente
  }
  // Fallback: si no hay siguiente definido, quedarse en el mismo paso
  return paso.id
}

/**
 * Sustituye {{nombre}} y {{email}} en el texto de un paso por los valores reales
 * de la sesión. Llamar antes de mostrar el texto al usuario.
 *
 * {{email}} se sumó al activar el texto de despedida que confirma el envío del
 * Plan Estratégico: sin esto el usuario habría leído "{{email}}" literal, porque
 * la sustitución solo contemplaba el nombre.
 */
export function personalizarTexto(texto: string, nombre: string, email = ''): string {
  return texto
    .replace(/\{\{nombre\}\}/g, nombre || 'amigo/a')
    // El fallback va redactado para leerse bien entre paréntesis después de "a tu
    // correo (…)", que es como lo usa el paso de despedida. En la práctica no se
    // alcanza: el email es un paso obligatorio mucho antes de esa despedida.
    .replace(/\{\{email\}\}/g, email || 'el que nos diste')
}
