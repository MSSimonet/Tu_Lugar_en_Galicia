import { sinAcentos } from '@/lib/utils/texto'

/**
 * Nombre del PDF del plan, tal como lo recibe el cliente. El nombre lo escribe quien usa la web: se
 * deja en [a-z0-9-] para que no viaje ningún separador de ruta ni comilla dentro del `filename`.
 * Las letras con acento pasan a su letra base: sin eso, «Lucía» llegaba como «plan-luca.pdf».
 */
export function nombreArchivoPlan(nombreCompleto: string): string {
  const slug = sinAcentos(nombreCompleto)
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
  // Un nombre escrito íntegro en otro alfabeto queda vacío tras el filtrado.
  return `plan-${slug || 'cliente'}.pdf`
}
