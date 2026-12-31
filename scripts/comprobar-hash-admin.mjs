// Comprueba, sin mostrar valores, que el hash del portapapeles corresponde a la contraseña de
// /admin. Uso en PowerShell: node scripts/comprobar-hash-admin.mjs
//
// Sirve para revisar el hash recién generado o el que está cargado en Vercel: se copia el valor
// desde Vercel y se corre esto. No envía nada a internet ni modifica nada.

import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { createInterface } from 'node:readline/promises'
import nextEnv from '@next/env'
import {
  esHashBcrypt,
  normalizarEmail,
  normalizarHash,
  passwordCoincide,
} from '../lib/admin/credencialesAdmin.ts'
import { pedirOculto, salirConError } from './terminal.mjs'

const RAIZ = path.resolve(import.meta.dirname, '..')

function leerPortapapeles() {
  try {
    return execFileSync(
      'powershell.exe',
      ['-NoProfile', '-Command', '[Console]::Out.Write((Get-Clipboard -Raw))'],
      { encoding: 'utf8' },
    )
  } catch {
    return salirConError('No se pudo leer el portapapeles (este script necesita Windows).')
  }
}

/** Defectos de copiado, descritos sin revelar el contenido. */
function defectosDeCopiado(texto) {
  return [
    [/[\r\n]/.test(texto), 'tiene un salto de línea'],
    [/^[ \t]|[ \t]$/.test(texto), 'tiene espacios al principio o al final'],
    [/["']/.test(texto), 'tiene comillas'],
    [texto.includes('\\$'), 'tiene \\$ en lugar de $ (eso solo va en .env.local)'],
  ].filter(([presente]) => presente).map(([, descripcion]) => descripcion)
}

async function pedirEmail() {
  const rl = createInterface({ input: process.stdin, output: process.stderr })
  const email = await rl.question('Email de /admin: ')
  rl.close()
  return normalizarEmail(email)
}

function informar(correcto, etiqueta, detalle) {
  console.log(`${correcto ? '[OK]   ' : '[FALLO]'} ${etiqueta}: ${detalle}`)
  return correcto
}

if (process.argv.length > 2) salirConError('Este script no recibe argumentos.')
if (!process.stdin.isTTY) salirConError('Ejecuta este script en una terminal interactiva.')

const copiado = leerPortapapeles()
if (!copiado) salirConError('El portapapeles está vacío o no tiene texto.')

const hash = normalizarHash(copiado)
const hashValido = esHashBcrypt(hash)
const defectos = defectosDeCopiado(copiado)

const email = await pedirEmail()
const password = await pedirOculto('Contraseña (no se muestra): ')

nextEnv.loadEnvConfig(RAIZ, false, { info() {}, error() {} })
const emailLocal = normalizarEmail(process.env.ADMIN_EMAIL ?? '')

console.log('')
const resultados = [
  informar(hashValido, 'Formato del hash', hashValido ? 'es un bcrypt válido' : 'no es un hash bcrypt; genera uno nuevo'),
  informar(defectos.length === 0, 'Copiado', defectos.length === 0 ? 'limpio, sin caracteres de más' : defectos.join('; ')),
]
if (hashValido) {
  const coincide = await passwordCoincide(password, hash)
  resultados.push(informar(coincide, 'Contraseña', coincide ? 'coincide con el hash' : 'NO coincide con el hash'))
}
if (emailLocal) {
  const coincide = email === emailLocal
  resultados.push(informar(coincide, 'Email', coincide ? 'coincide con ADMIN_EMAIL de .env.local' : 'NO coincide con ADMIN_EMAIL de .env.local'))
} else {
  console.log('[AVISO] Email: no hay ADMIN_EMAIL en .env.local para comparar')
}

process.exitCode = resultados.every(Boolean) ? 0 : 1
