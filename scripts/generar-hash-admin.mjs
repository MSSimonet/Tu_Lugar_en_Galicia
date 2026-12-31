// Genera el hash bcrypt para ADMIN_PASSWORD_HASH (Vercel y .env.local).
// Uso en PowerShell: node scripts/generar-hash-admin.mjs | Set-Clipboard
// (con clip.exe se agrega un salto de línea al final; Set-Clipboard no lo hace)
// Para comprobar lo copiado: node scripts/comprobar-hash-admin.mjs
//
// La contraseña se pide oculta y nunca se recibe como argumento: así no queda en el
// historial de la terminal. Los mensajes van a stderr y el hash es lo único que sale por
// stdout, para poder enviarlo directo al portapapeles.
//
// En .env.local cada $ del hash se escribe \$ (Next.js expande variables ahí). En Vercel, no.

import { hash, truncates } from 'bcryptjs'
import { normalizarPassword } from '../lib/admin/credencialesAdmin.ts'
import { pedirOculto, salirConError } from './terminal.mjs'

const LARGO_MINIMO = 12
const COSTO_BCRYPT = 12

if (process.argv.length > 2) {
  salirConError('No pases la contraseña como argumento. Uso: node scripts/generar-hash-admin.mjs')
}
if (!process.stdin.isTTY) salirConError('Ejecuta este script en una terminal interactiva.')

const password = normalizarPassword(await pedirOculto('Contraseña nueva (no se muestra): '))
if (password.length < LARGO_MINIMO) salirConError(`Usa al menos ${LARGO_MINIMO} caracteres.`)
if (password !== password.trim()) salirConError('No puede empezar ni terminar con un espacio.')
if (truncates(password)) salirConError('Es demasiado larga: bcrypt admite hasta 72 bytes.')

const repetida = normalizarPassword(await pedirOculto('Repítela: '))
if (password !== repetida) salirConError('Las contraseñas no coinciden.')

console.log(await hash(password, COSTO_BCRYPT))
