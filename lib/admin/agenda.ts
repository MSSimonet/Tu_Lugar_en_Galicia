/**
 * lib/admin/agenda.ts — Vigencia del código con el que un lead reserva su videollamada.
 *
 * Que un código esté vencido se calcula con su fecha: no se guarda. Antes una tarea diaria
 * escribía la palabra "expirado" en `codigo_agenda`, que es una columna única, así que solo
 * podía haber un código vencido en toda la tabla: del segundo en adelante no vencía ninguno.
 */

const DIA_MS = 24 * 60 * 60 * 1000
const DIAS_VIGENCIA = 7

/** Lo que la base sabe de la cita de un lead. */
export type DatosAgenda = {
  codigoAgenda?: unknown
  fechaHabilitacion?: unknown
  citaAgendada?: unknown
  fechaCita?: unknown
}

export type EstadoCodigo = 'ninguno' | 'vigente' | 'vencido'

/** Un código habilitado antes de esta fecha ya venció. Con `diasDespues`, hace al menos esos días. */
export function limiteVigencia(diasDespues = 0): Date {
  return new Date(Date.now() - (DIAS_VIGENCIA + diasDespues) * DIA_MS)
}

export function estadoCodigo({ codigoAgenda, fechaHabilitacion }: DatosAgenda): EstadoCodigo {
  if (!codigoAgenda) return 'ninguno'
  // Sin una fecha legible cuenta como vencido: es el estado desde el que se puede generar otro.
  const habilitado = Date.parse(String(fechaHabilitacion))
  return habilitado >= limiteVigencia().getTime() ? 'vigente' : 'vencido'
}
