// Cambia la contraseña de /admin y la deja funcionando en producción.
// Uso en Windows: abrir scripts\clave-admin.cmd (o node scripts/nueva-clave-admin.mjs)
//
// POR QUE EXISTE. Con generar-hash-admin.mjs el hash pasa por el portapapeles, y copiar
// cualquier otra cosa en el medio lo reemplaza sin aviso: en Vercel terminó guardado un valor
// que no era un hash. Acá el hash va directo a Vercel por la CLI. La contraseña se escribe, no se
// copia, por el mismo motivo: en el login se llegó a pegar el email en las dos casillas.
//
// La contraseña no se muestra, no se guarda y no sale de esta computadora: a Vercel solo se envía
// el hash. En .audit/nueva-clave-admin.log quedan los pasos y los errores, sin secretos.
//
// ADMIN_PASSWORD_HASH es una sola variable para Production y Preview: se actualizan juntas,
// pero acá solo se vuelve a desplegar Production, con el mismo código que ya está publicado.

import { execFileSync, spawn } from 'node:child_process'
import { appendFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { pedirOculto } from './terminal.mjs'

const RAIZ = path.resolve(import.meta.dirname, '..')
const REGISTRO = path.join(RAIZ, '.audit', 'nueva-clave-admin.log')
const CLI = 'npx --yes vercel@69.12.0'
const VARIABLE = 'ADMIN_PASSWORD_HASH'
const PRODUCCION = 'tu-lugar-en-galicia.vercel.app'
const LARGO_MINIMO = 12
const COSTO_BCRYPT = 12

// Copia tomada antes de leer .env.local, que trae variables VERCEL_* que confundirían a la CLI.
const ENTORNO = { ...process.env }
const secretos = []

/** Deja constancia en el registro. Tacha la contraseña y el hash por si algún error los repite. */
function anotar(texto) {
  let limpio = texto.trim()
  for (const secreto of secretos) limpio = limpio.replaceAll(secreto, '[tachado]')
  try {
    mkdirSync(path.dirname(REGISTRO), { recursive: true })
    appendFileSync(REGISTRO, `${new Date().toISOString()} ${limpio}\n`)
  } catch {
    // Sin registro se puede seguir igual.
  }
}

function terminarConError(mensaje, detalle = '') {
  anotar(`FALLO ${mensaje} ${detalle}`)
  console.error(`\n[FALLO] ${mensaje}`)
  if (detalle.trim()) console.error(`\n${detalle.trim()}`)
  process.exit(1)
}

/** Corre la CLI de Vercel. `args` es siempre texto fijo de este archivo, nunca un secreto. */
function vercel(args, { entrada, interactivo = false } = {}) {
  return new Promise((resolve) => {
    const terminar = (ok, salida, errores) => {
      anotar(`vercel ${args}: ${ok ? 'ok' : `error ${errores}`}`)
      resolve({ ok, salida, errores })
    }
    const hijo = spawn(`${CLI} ${args}`, {
      cwd: RAIZ,
      env: ENTORNO,
      shell: true,
      stdio: interactivo ? 'inherit' : [entrada === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
    })
    let salida = ''
    let errores = ''
    hijo.stdout?.on('data', (d) => (salida += d))
    hijo.stderr?.on('data', (d) => (errores += d))
    hijo.on('error', (e) => terminar(false, salida, e.message))
    // Según el comando, la CLI explica el error en stderr o en stdout.
    hijo.on('close', (codigo) => terminar(codigo === 0, salida, `${errores}\n${salida}`))
    hijo.stdin?.on('error', () => {})
    if (entrada !== undefined) hijo.stdin.end(entrada)
  })
}

async function iniciarSesion() {
  console.log('\nHay que entrar en Vercel. Si te lo pide, aprieta Enter: se abre el navegador.')
  console.log('Aprueba el acceso ahí y vuelve a esta ventana.\n')
  await vercel('login', { interactivo: true })
}

/** Corre un paso y, si falla, renueva la sesión y lo intenta una vez más. */
async function conSesion(args, opciones) {
  const primero = await vercel(args, opciones)
  if (primero.ok) return primero
  await iniciarSesion()
  return vercel(args, opciones)
}

function abrirNavegador(url) {
  try {
    execFileSync('rundll32.exe', ['url.dll,FileProtocolHandler', url], { stdio: 'ignore' })
  } catch {
    // La dirección ya queda escrita en pantalla.
  }
}

async function cargarModulos() {
  try {
    const [bcrypt, credenciales, entorno] = await Promise.all([
      import('bcryptjs'),
      import('../lib/admin/credencialesAdmin.ts'),
      import('@next/env'),
    ])
    return { ...bcrypt, ...credenciales, loadEnvConfig: entorno.default.loadEnvConfig }
  } catch (e) {
    return terminarConError('No se pudo arrancar.', String(e?.stack ?? e))
  }
}

anotar(`inicio, node ${process.version}, terminal ${process.stdin.isTTY ? 'si' : 'no'}`)
if (process.argv.length > 2) terminarConError('Este programa no recibe argumentos.')
if (!process.stdin.isTTY) terminarConError('Ábrelo con scripts\\clave-admin.cmd o desde PowerShell.')

const {
  hash,
  truncates,
  esHashBcrypt,
  loadEnvConfig,
  normalizarEmail,
  normalizarHash,
  normalizarPassword,
  passwordCoincide,
} = await cargarModulos()
const email = normalizarEmail(
  loadEnvConfig(RAIZ, false, { info() {}, error() {} }).combinedEnv.ADMIN_EMAIL ?? '',
)

function problemaDe(password) {
  if (email && normalizarEmail(password) === email) return 'Eso es el email, no una contraseña.'
  if (password.length < LARGO_MINIMO) return `Es muy corta: tiene ${password.length} y hacen falta ${LARGO_MINIMO}.`
  if (password !== password.trim()) return 'No puede empezar ni terminar con un espacio.'
  if (truncates(password)) return 'Es demasiado larga.'
  return null
}

async function elegirPassword() {
  for (;;) {
    const password = normalizarPassword(await pedirOculto('   Contraseña nueva: '))
    const problema = problemaDe(password)
    if (problema) console.log(`   ${problema} Prueba otra vez.\n`)
    else if (normalizarPassword(await pedirOculto('   Escríbela de nuevo: ')) === password) return password
    else console.log('   No son iguales. Empieza otra vez.\n')
  }
}

console.log(`
CONTRASEÑA DEL PANEL /admin

1 de 4  Elige tú la contraseña, de ${LARGO_MINIMO} letras o números como mínimo, y anótala.
        Mientras escribes no se ve nada: es normal. Al terminar, aprieta Enter.
`)
const password = await elegirPassword()
const hashNuevo = await hash(password, COSTO_BCRYPT)
secretos.push(password, hashNuevo)
// La misma comprobación que hace el login (auth.ts), antes de tocar nada en Vercel.
if (!esHashBcrypt(normalizarHash(hashNuevo)) || !(await passwordCoincide(password, hashNuevo))) {
  terminarConError('La contraseña no pasó la comprobación. No se cambió nada.')
}

console.log('\n        Listo. Lo que sigue es automático: no cierres esta ventana.\n')
console.log('2 de 4  Entrando a Vercel...')
if (!(await vercel('whoami')).ok) await iniciarSesion()
const acceso = await conSesion(`inspect ${PRODUCCION}`)
if (!acceso.ok) terminarConError('No se pudo entrar al proyecto en Vercel. No se cambió nada.', acceso.errores)

console.log('3 de 4  Guardando la contraseña...')
const guardado = await conSesion(`env update ${VARIABLE} --environment production --yes`, { entrada: hashNuevo })
if (!guardado.ok) terminarConError('Vercel no aceptó el cambio. La contraseña anterior sigue igual.', guardado.errores)

console.log('4 de 4  Publicando producción (1 o 2 minutos)...')
const REDEPLOY = `redeploy ${PRODUCCION} --environment production`
let despliegue = await vercel(REDEPLOY)
// Con dirección en la salida, el despliegue llegó a crearse y falló el build: otra sesión no lo arregla.
if (!despliegue.ok && !despliegue.salida.includes('https://')) {
  await iniciarSesion()
  despliegue = await vercel(REDEPLOY)
}
if (!despliegue.ok) {
  terminarConError(
    'La contraseña quedó guardada, pero producción no se publicó. Falta un Redeploy en Vercel.',
    despliegue.errores,
  )
}

const url = `https://${PRODUCCION}/admin/login`
anotar('listo')
abrirNavegador(url)
console.log(`
[LISTO] Ya puedes entrar. Se abrió la página en el navegador:
        ${url}

        Email:       ${email || 'el de siempre'}
        Contraseña:  la que acabas de elegir. Escríbela a mano, no la pegues.
`)
