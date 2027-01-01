import { PASOS } from './flowEngine'

const TEXTOS = new Map<string, string>([
  ...PASOS.flatMap((paso) => (paso.opciones ?? []).map((o) => [`${paso.campo}/${o.value}`, o.label] as const)),
  // `modalidad` no es una pregunta: la deduce la API de lo que respondió la persona.
  ['modalidad/antes-de-viajar', 'Antes de viajar'],
  ['modalidad/ya-en-espana', 'Ya vive en España'],
])

/**
 * Muestra una respuesta guardada con las palabras que leyó la persona en el cuestionario:
 * `documentacion: 'ue-otro'` → "Soy de otro país de la UE / EEE / Suiza". Lo que no es una opción
 * (un texto libre) sale tal cual, y lo que falta, como "—".
 */
export function textoDeRespuesta(campo: string, valor: unknown): string {
  if (valor === null || valor === undefined || valor === '') return '—'
  if (typeof valor === 'boolean') return valor ? 'Sí' : 'No'
  if (Array.isArray(valor)) return valor.map((v) => textoDeRespuesta(campo, v)).join(', ') || '—'
  return TEXTOS.get(`${campo}/${valor}`) ?? String(valor)
}
