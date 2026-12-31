// Genera el hash bcrypt para ADMIN_PASSWORD_HASH (Vercel y .env.local).
// Uso: node scripts/generar-hash-admin.mjs
//
// La contraseña se pide oculta y nunca se recibe como argumento: así no queda en el
// historial de la terminal. Los mensajes van a stderr y el hash es lo único que sale por
// stdout, para poder enviarlo directo al portapapeles.
//
// En .env.local cada $ del hash se escribe \$ (Next.js expande variables ahí). En Vercel, no.

import { hash, truncates } from 'bcryptjs'

const LARGO_MINIMO = 12
const COSTO_BCRYPT = 12

function salirConError(mensaje) {
  console.error(mensaje)
  process.exit(1)
}

function pedirOculto(etiqueta) {
  const { stdin } = process
  return new Promise((resolve) => {
    let valor = ''
    process.stderr.write(etiqueta)
    stdin.setEncoding('utf8')
    stdin.setRawMode(true)
    stdin.resume()

    const terminar = () => {
      stdin.off('data', alRecibir)
      stdin.setRawMode(false)
      stdin.pause()
      process.stderr.write('\n')
    }

    const alRecibir = (texto) => {
      if (texto.startsWith('\u001b')) return // flechas y otras teclas especiales
      for (const c of texto) {
        if (c === '\u0003') {
          terminar()
          salirConError('Cancelado.')
        }
        if (c === '\r' || c === '\n') {
          terminar()
          resolve(valor)
          return
        }
        if (c === '\u007f' || c === '\b') valor = [...valor].slice(0, -1).join('')
        else if (c >= ' ') valor += c
      }
    }
    stdin.on('data', alRecibir)
  })
}

if (process.argv.length > 2) {
  salirConError('No pases la contraseña como argumento. Uso: node scripts/generar-hash-admin.mjs')
}
if (!process.stdin.isTTY) salirConError('Ejecuta este script en una terminal interactiva.')

const password = await pedirOculto('Contraseña nueva (no se muestra): ')
if (password.length < LARGO_MINIMO) salirConError(`Usa al menos ${LARGO_MINIMO} caracteres.`)
if (truncates(password)) salirConError('Es demasiado larga: bcrypt admite hasta 72 bytes.')

const repetida = await pedirOculto('Repítela: ')
if (password !== repetida) salirConError('Las contraseñas no coinciden.')

console.log(await hash(password, COSTO_BCRYPT))
