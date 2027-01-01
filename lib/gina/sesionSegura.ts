/**
 * lib/gina/sesionSegura.ts — La sesión que manda el navegador, reconstruida en el servidor.
 *
 * La sesión del cuestionario vive en el navegador y viaja entera en cada petición, así que un
 * POST directo puede inventarla. Antes se usaba tal cual: bastaba mandar el último paso con el
 * email de otra persona para crear un lead y enviarle un correo con adjunto, y las respuestas
 * podían ser cualquier cosa de cualquier tamaño.
 *
 * Acá solo sobrevive lo que flow.json permite: campos conocidos, opciones que existen y textos
 * que pasan la misma validación que el widget. Lo demás se descarta, como si no se hubiera
 * respondido.
 */

import { verifyScopedToken } from '@/lib/admin/tokens'
import { derivarCampos, obtenerPaso, PASOS, type Paso } from './flowEngine'
import type { GinaSession } from './session'
import type { TranscripcionEntry } from './transcripcion'
import { errorDeTexto } from './validarTexto'

const MAX_ENTRADAS_TRANSCRIPCION = 40
const MAX_MENSAJE_TRANSCRIPCION = 2000

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor)
}

function pasoExiste(id: unknown): id is string {
  if (typeof id !== 'string') return false
  try {
    obtenerPaso(id)
    return true
  } catch {
    return false
  }
}

/** Devuelve la respuesta limpia si vale para ese paso, o `undefined` si no. */
export function limpiarRespuesta(paso: Paso, respuesta: unknown): string | string[] | undefined {
  const opciones = (paso.opciones ?? []).map((opcion) => opcion.value)

  // Pasos sin nada que elegir ni escribir (p11_check, p18_check_origen): se avanzan con ''.
  if (paso.tipo === 'botones' && opciones.length === 0) return respuesta === '' ? '' : undefined

  if (paso.multiselect) {
    if (!Array.isArray(respuesta)) return undefined
    const elegidas = opciones.filter((valor) => respuesta.includes(valor))
    // Distinta cantidad = venía repetida o con algo que no es una opción.
    return elegidas.length > 0 && elegidas.length === respuesta.length ? elegidas : undefined
  }

  if (typeof respuesta !== 'string') return undefined
  if (opciones.length > 0) return opciones.includes(respuesta) ? respuesta : undefined
  return errorDeTexto(respuesta, paso.validacion) === null ? respuesta.trim() : undefined
}

/**
 * `paisResidencia` lo escriben dos pasos (p3_origen con opciones y p3b_pais con texto libre):
 * por eso se recorren los pasos y no los campos. Vale si vale para cualquiera de los dos.
 */
function limpiarRespuestas(crudas: unknown): Record<string, unknown> {
  if (!esObjeto(crudas)) return {}
  const validas = PASOS.flatMap((paso): [string, string | string[]][] => {
    if (!paso.campo || !Object.hasOwn(crudas, paso.campo)) return []
    const valor = limpiarRespuesta(paso, crudas[paso.campo])
    return valor === undefined ? [] : [[paso.campo, valor]]
  })
  return Object.fromEntries(validas)
}

function limpiarTranscripcion(cruda: unknown): TranscripcionEntry[] {
  if (!Array.isArray(cruda)) return []
  return cruda
    .flatMap((entrada: unknown): TranscripcionEntry[] => {
      if (!esObjeto(entrada)) return []
      const { rol, mensaje, pasoId } = entrada
      if (rol !== 'gina' && rol !== 'usuario') return []
      if (typeof mensaje !== 'string' || mensaje.length > MAX_MENSAJE_TRANSCRIPCION) return []
      return pasoExiste(pasoId) ? [{ rol, mensaje, pasoId }] : []
    })
    .slice(-MAX_ENTRADAS_TRANSCRIPCION)
}

/**
 * El leadId solo se acepta con la firma que emitió este mismo servidor al crear el lead. Sin
 * ella cualquiera podría mandar el id de otra persona y sobrescribirle los datos (hallazgo C1).
 * Si no valida se descarta y la conversación sigue como una nueva.
 */
function leadVerificado(leadId: unknown, firma: unknown): Pick<GinaSession, 'leadId' | 'leadIdSig'> {
  if (typeof leadId !== 'string' || typeof firma !== 'string') return {}
  try {
    verifyScopedToken('gina-sesion', leadId, firma)
    return { leadId, leadIdSig: firma }
  } catch {
    return {}
  }
}

/** Reconstruye la sesión a partir de lo que mandó el navegador. `null` si no es una sesión. */
export function normalizarSesion(cruda: unknown): GinaSession | null {
  if (!esObjeto(cruda) || !pasoExiste(cruda.pasoActual)) return null
  const respuestas = limpiarRespuestas(cruda.respuestas)
  return {
    pasoActual: cruda.pasoActual,
    respuestas,
    ...derivarCampos(respuestas),
    completado: false,
    ...leadVerificado(cruda.leadId, cruda.leadIdSig),
    transcripcionPendiente: limpiarTranscripcion(cruda.transcripcionPendiente),
  }
}

/** Los únicos pasos que se pueden responder antes de aceptar el tratamiento de datos. */
const PASOS_PREVIOS_AL_CONSENTIMIENTO = new Set(['bienvenida', 'rgpd', 'rgpd_politica'])

export function faltaConsentimiento(sesion: GinaSession): boolean {
  return !PASOS_PREVIOS_AL_CONSENTIMIENTO.has(sesion.pasoActual) && sesion.respuestas['rgpd'] !== 'acepto'
}
