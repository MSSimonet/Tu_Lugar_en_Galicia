import { compare } from 'bcryptjs'

/**
 * Normalización y comparación de las credenciales de /admin.
 *
 * POR QUE EXISTE. bcrypt responde "no coincide" tanto si la contraseña está mal como si el hash
 * está mal copiado, así que un error al cargar la variable en Vercel se veía igual que una
 * contraseña incorrecta. Acá se corrigen los errores de copiado que no cambian el valor, y
 * `esHashBcrypt` permite avisar de los que sí.
 *
 * La usan auth.ts y scripts/comprobar-hash-admin.mjs, para que la comprobación local aplique
 * exactamente las mismas reglas que el login. Por eso no puede importar nada con alias `@/`.
 */

const FORMATO_BCRYPT = /^\$2[aby]\$(0[4-9]|[12]\d|3[01])\$[./A-Za-z0-9]{53}$/

/** Quita espacios y saltos, comillas alrededor y la barra de `\$`, que solo va en .env.local. */
export function normalizarHash(valor: string): string {
  return valor
    .trim()
    .replace(/^(["'])(.*)\1$/, '$2')
    .replace(/\\\$/g, '$')
    .trim()
}

export function esHashBcrypt(valor: string): boolean {
  return FORMATO_BCRYPT.test(valor)
}

export function normalizarEmail(valor: string): string {
  return valor.trim().toLowerCase()
}

/**
 * Una ñ o una vocal con tilde se puede codificar de dos formas que se ven igual. NFC las unifica,
 * para que no importe con qué teclado o sistema se escribió. Los espacios se respetan.
 */
export function normalizarPassword(valor: string): string {
  return valor.normalize('NFC')
}

export function passwordCoincide(password: string, hash: string): Promise<boolean> {
  return compare(normalizarPassword(password), hash)
}
