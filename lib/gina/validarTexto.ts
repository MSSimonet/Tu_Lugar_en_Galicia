/**
 * lib/gina/validarTexto.ts — Reglas del campo de texto de Gina.
 *
 * Las usan el widget (para avisar antes de enviar) y el servidor (para no guardar ni mandar
 * correo a cualquier cosa). Es el mismo código a propósito: si cada lado tuviera su copia, una
 * respuesta aceptada en pantalla podría rebotar en el servidor sin que la persona sepa por qué.
 */

import { esEmailValido, MAX_TEXTO } from '@/lib/validation'
import type { Paso } from './flowEngine'

const TELEFONO_REGEX = /^\+?[1-9][\d\s\-()+]{5,17}$/

function esTelefonoValido(valor: string): boolean {
  const digitos = valor.replace(/\D/g, '').length
  return TELEFONO_REGEX.test(valor) && digitos >= 7 && digitos <= 15
}

/** Devuelve el mensaje que se le muestra a la persona, o `null` si el texto vale. */
export function errorDeTexto(valor: string, validacion?: Paso['validacion']): string | null {
  const texto = valor.trim()
  if (!texto) return 'Por favor, escribe tu respuesta.'
  if (texto.length > MAX_TEXTO) return `Es un poco largo: usa hasta ${MAX_TEXTO} caracteres.`
  if (validacion === 'email' && !esEmailValido(texto)) {
    return 'El formato del email no es válido (ej: nombre@correo.com).'
  }
  if (validacion === 'telefono' && !esTelefonoValido(texto)) {
    return 'El teléfono debe incluir el prefijo de país (ej: +54 11 1234-5678).'
  }
  return null
}
