/** «Lucía Núñez» → «Lucia Nunez»: cada letra con acento o tilde pasa a su letra base. */
export function sinAcentos(texto: string): string {
  return texto.normalize('NFD').replace(/\p{M}/gu, '')
}
