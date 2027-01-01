// Pone en marcha el robot de tareas programadas (workers/tareas-programadas) y su alarma.
// Uso en Windows: abrir scripts\robot.cmd (o node scripts/robot.mjs)
//
// CUÁNDO. Después de integrar la rama en main: el robot llama a la web publicada. Se puede volver a
// abrir las veces que haga falta: renueva los secretos y no duplica nada.
//
// QUÉ HACE. Crea los avisos en Healthchecks.io, genera los secretos, los carga en Vercel y en
// Cloudflare, vuelve a publicar producción para que tome el suyo y despliega el Worker. No toca
// INTERNAL_API_SECRET ni el bloqueo de acceso de Vercel.
//
// Los secretos no se muestran ni se guardan en esta computadora. En .audit/robot.log quedan los
// pasos y los errores, sin secretos.

import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { setTimeout as esperar } from 'node:timers/promises'
import { pedirOculto } from './terminal.mjs'

const RAIZ = path.resolve(import.meta.dirname, '..')
const WORKER = path.join(RAIZ, 'workers', 'tareas-programadas')
const REGISTRO = path.join(RAIZ, '.audit', 'robot.log')
const VERCEL = 'npx --yes vercel@69.12.0'
const WRANGLER = 'npx --yes wrangler@4.177.0'
const PRODUCCION = 'tu-lugar-en-galicia.vercel.app'
const SALUD = '/api/admin/salud'
const HEALTHCHECKS = 'https://healthchecks.io'
const VARIABLE = 'WORKER_API_SECRET'
const NOTA_LLAVE = 'robot-tareas-programadas'
// Cloudflare puede demorar unos minutos una ejecución: con menos margen habría falsas alarmas.
const MARGEN_AVISO_SEGUNDOS = 30 * 60
// Los avisos por servicio solo cambian con una señal: que falte una no significa que el servicio
// falle (la web no respondió, o no se pudo evaluar). De eso avisa "salud". Es el máximo permitido.
const PLAZO_SERVICIO_SEGUNDOS = 365 * 24 * 60 * 60
const LIMITE_RED_MS = 60_000

const ENTORNO = { ...process.env }
const secretos = []

/** Tacha los secretos conocidos y cualquier otra cadena con forma de clave. */
function limpiar(texto) {
  let limpio = texto.trim()
  for (const secreto of secretos) limpio = limpio.replaceAll(secreto, '[tachado]')
  return limpio.replace(/\b[A-Za-z0-9]{32,}\b/g, '[tachado]')
}

function anotar(texto) {
  try {
    mkdirSync(path.dirname(REGISTRO), { recursive: true })
    appendFileSync(REGISTRO, `${new Date().toISOString()} ${limpiar(texto)}\n`)
  } catch {
    // Sin registro se puede seguir igual.
  }
}

function terminarConError(mensaje, detalle = '') {
  anotar(`FALLO ${mensaje} ${detalle}`)
  console.error(`\n[FALLO] ${mensaje}`)
  if (detalle.trim()) console.error(`\n${limpiar(detalle)}`)
  process.exit(1)
}

/** Corre un comando. `comando` es siempre texto fijo: los secretos solo viajan por `entrada`. */
function correr(comando, { entrada, interactivo = false, carpeta = RAIZ } = {}) {
  return new Promise((resolve) => {
    const terminar = (ok, salida, errores) => {
      anotar(`${comando}: ${ok ? 'ok' : `error ${errores}`}`)
      resolve({ ok, salida, errores })
    }
    const hijo = spawn(comando, {
      cwd: carpeta,
      env: ENTORNO,
      shell: true,
      stdio: interactivo ? 'inherit' : [entrada === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
    })
    let salida = ''
    let errores = ''
    hijo.stdout?.on('data', (d) => (salida += d))
    hijo.stderr?.on('data', (d) => (errores += d))
    hijo.on('error', (e) => terminar(false, salida, e.message))
    hijo.on('close', (codigo) => terminar(codigo === 0, salida, `${errores}\n${salida}`))
    hijo.stdin?.on('error', () => {})
    if (entrada !== undefined) hijo.stdin.end(entrada)
  })
}

const vercel = (args, opciones) => correr(`${VERCEL} ${args}`, opciones)
const wrangler = (args, opciones) => correr(`${WRANGLER} ${args}`, { carpeta: WORKER, ...opciones })

function abrirNavegador(url) {
  try {
    execFileSync('rundll32.exe', ['url.dll,FileProtocolHandler', url], { stdio: 'ignore' })
  } catch {
    // La dirección ya queda escrita en pantalla.
  }
}

/** Comprueba la sesión y, si no hay, abre el navegador para aprobar el acceso. */
async function asegurarSesion(nombre, comprobar, entrar) {
  if ((await comprobar()).ok) return
  console.log(`\n        Hay que entrar en ${nombre}. Si te lo pide, aprieta Enter: se abre el navegador.`)
  console.log('        Aprueba el acceso ahí y vuelve a esta ventana.\n')
  await entrar()
  const segundo = await comprobar()
  if (!segundo.ok) terminarConError(`No se pudo entrar en ${nombre}. No se cambió nada.`, segundo.errores)
}

async function comprobarQueEstaEnMain() {
  const fetchMain = await correr('git fetch --quiet origin main')
  if (!fetchMain.ok) terminarConError('No se pudo consultar GitHub. No se cambió nada.', fetchMain.errores)
  if (!(await correr('git cat-file -e origin/main:app/api/admin/salud/route.ts')).ok) {
    terminarConError('Todavía no se puede: primero hay que integrar la rama en main. No se cambió nada.')
  }
}

// ── Healthchecks.io ───────────────────────────────────────────────────────────

async function healthchecks(clave, ruta, cuerpo) {
  try {
    const res = await fetch(`${HEALTHCHECKS}/api/v3/${ruta}`, {
      method: cuerpo ? 'POST' : 'GET',
      headers: { 'X-Api-Key': clave, 'Content-Type': 'application/json' },
      body: cuerpo && JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(LIMITE_RED_MS),
    })
    anotar(`healthchecks ${ruta}: HTTP ${res.status}`)
    return { estado: res.status, datos: res.ok ? await res.json() : null }
  } catch (e) {
    return terminarConError('No se pudo conectar con Healthchecks.io.', e?.name)
  }
}

async function pedirClaveHealthchecks() {
  abrirNavegador(`${HEALTHCHECKS}/accounts/login/`)
  console.log(`
        Se abrió ${HEALTHCHECKS}. Entra, o crea una cuenta gratis con el email donde
        quieres recibir los avisos. Después:
          1. Abre tu proyecto y entra en Settings.
          2. En "API Access", crea la "API key (read-write)" y cópiala.
          3. Pégala acá (clic derecho) y aprieta Enter. No se ve nada: es normal.
`)
  for (;;) {
    const clave = (await pedirOculto('        Clave: ')).trim()
    if (!clave) continue
    secretos.push(clave)
    const { estado, datos } = await healthchecks(clave, 'channels/')
    if (estado === 200) {
      if (datos.channels?.some((canal) => canal.kind === 'email')) return clave
      terminarConError('El proyecto de Healthchecks.io no tiene un email en Integrations. Agrégalo y vuelve a abrir el robot.')
    }
    console.log('        Esa clave no sirve. Tiene que ser la "API key (read-write)". Prueba otra vez.\n')
  }
}

/** Crea o actualiza un aviso por tarea y uno por servicio. Devuelve { slug: dirección de aviso }. */
async function crearAvisos(clave) {
  const avisos = [
    ...Object.entries(TAREAS).map(([cron, { slug }]) => ({ slug, schedule: cron, tz: 'UTC' })),
    ...Object.keys(SERVICIOS).map((slug) => ({ slug, timeout: PLAZO_SERVICIO_SEGUNDOS })),
  ]
  const direcciones = {}
  for (const { slug, ...plazo } of avisos) {
    const { estado, datos } = await healthchecks(clave, 'checks/', {
      name: slug,
      slug,
      ...plazo,
      grace: MARGEN_AVISO_SEGUNDOS,
      channels: '*',
      unique: ['slug'],
    })
    if (!datos?.ping_url) terminarConError(`Healthchecks.io no creó el aviso "${slug}" (HTTP ${estado}).`)
    secretos.push(datos.ping_url)
    direcciones[slug] = datos.ping_url
  }
  return direcciones
}

async function enviarAviso(direccion, texto) {
  try {
    const res = await fetch(direccion, { method: 'POST', body: texto, signal: AbortSignal.timeout(LIMITE_RED_MS) })
    if (res.ok) return
    terminarConError(`Healthchecks.io rechazó el aviso de prueba (HTTP ${res.status}).`)
  } catch (e) {
    terminarConError('No se pudo enviar el aviso de prueba a Healthchecks.io.', e?.name)
  }
}

// ── Vercel ────────────────────────────────────────────────────────────────────

/** Llaves de Protection Bypass creadas por este robot, según una respuesta de la API de Vercel. */
function llavesDelRobot(json) {
  try {
    return Object.entries(JSON.parse(json).protectionBypass ?? {})
      .filter(([llave, datos]) => datos.note === NOTA_LLAVE && /^[A-Za-z0-9]{32}$/.test(llave))
      .map(([llave]) => llave)
  } catch {
    return []
  }
}

/** Reutiliza la llave del robot si ya existe; si no, crea una. No cambia el bloqueo ni otras llaves. */
async function obtenerLlave() {
  const { projectId, orgId } = JSON.parse(readFileSync(path.join(RAIZ, '.vercel', 'project.json'), 'utf8'))
  const proyecto = await vercel(`api "/v9/projects/${projectId}?teamId=${orgId}" --raw`)
  if (!proyecto.ok) terminarConError('No se pudo leer el proyecto en Vercel. No se cambió nada.', proyecto.errores)
  const [existente] = llavesDelRobot(proyecto.salida)
  if (existente) return existente

  const creada = await vercel(
    `api "/v1/projects/${projectId}/protection-bypass?teamId=${orgId}" -X PATCH --input - --raw`,
    { entrada: JSON.stringify({ generate: { note: NOTA_LLAVE } }) },
  )
  const [llave] = llavesDelRobot(creada.salida)
  if (!creada.ok || !llave) terminarConError('Vercel no creó la llave de acceso para el robot.', creada.errores)
  return llave
}

/**
 * Llama al control de salud de producción hasta recibir uno de los estados esperados. Reintenta
 * porque la llave nueva y el cambio de versión tardan unos segundos en Vercel.
 */
async function llamarSalud(llave, esperados, secreto = '') {
  let estado = 0
  for (let intento = 1; intento <= 6; intento++) {
    if (intento > 1) await esperar(10_000)
    try {
      const res = await fetch(`https://${PRODUCCION}${SALUD}`, {
        headers: { Authorization: `Bearer ${secreto}`, 'x-vercel-protection-bypass': llave },
        redirect: 'manual',
        signal: AbortSignal.timeout(LIMITE_RED_MS),
      })
      estado = res.status
      anotar(`salud: HTTP ${estado}`)
      if (esperados.includes(estado)) return await res.json()
    } catch (e) {
      anotar(`salud: ${e?.name}`)
    }
  }
  const motivos = {
    302: 'El bloqueo de Vercel no aceptó la llave del robot.',
    401: 'La web no reconoce el secreto nuevo.',
    404: 'La web nueva todavía no está publicada. Espera a que Vercel termine y vuelve a abrir el robot.',
  }
  return terminarConError(motivos[estado] ?? `La web no respondió como se esperaba (HTTP ${estado}).`)
}

// ── Programa ──────────────────────────────────────────────────────────────────

anotar(`inicio, node ${process.version}, terminal ${process.stdin.isTTY ? 'si' : 'no'}`)
if (process.argv.length > 2) terminarConError('Este programa no recibe argumentos.')
if (!process.stdin.isTTY) terminarConError('Ábrelo con scripts\\robot.cmd o desde PowerShell.')

let TAREAS, SERVICIOS, avisosDeServicios
try {
  ;({ TAREAS, SERVICIOS, avisosDeServicios } = await import('../workers/tareas-programadas/src/tareas.ts'))
} catch (e) {
  terminarConError('No se pudo arrancar.', String(e?.stack ?? e))
}

console.log(`
ROBOT DE TAREAS PROGRAMADAS

Tarda unos 5 minutos. Solo tienes que aprobar los accesos y pegar una clave.

1 de 6  Comprobando que la web nueva esté en main...`)
await comprobarQueEstaEnMain()

console.log('2 de 6  Entrando a Vercel y a Cloudflare...')
await asegurarSesion('Vercel', () => vercel(`inspect ${PRODUCCION}`), () => vercel('login', { interactivo: true }))
await asegurarSesion('Cloudflare', () => wrangler('whoami --json'), () => wrangler('login', { interactivo: true }))

console.log('3 de 6  Preparando los avisos por email (Healthchecks.io)...')
const direcciones = await crearAvisos(await pedirClaveHealthchecks())
console.log('\n        Listo. Lo que sigue es automático: no cierres esta ventana.\n')

console.log('4 de 6  Cargando los secretos en Vercel y publicando la web (unos 2 minutos)...')
const secreto = randomBytes(32).toString('hex')
const llave = await obtenerLlave()
secretos.push(secreto, llave)
// Sin secreto tiene que responder 401. Si no existe todavía, volver a publicar ahora dejaría en
// producción la versión anterior por encima de la nueva.
await llamarSalud(llave, [401])
const guardado = await vercel(
  `env add ${VARIABLE} --environment production --type secret --force --confirm-name ${VARIABLE} --yes`,
  { entrada: secreto },
)
if (!guardado.ok) terminarConError('Vercel no aceptó el secreto.', guardado.errores)
const publicada = await vercel(`redeploy ${PRODUCCION} --environment production`)
if (!publicada.ok) {
  terminarConError('El secreto quedó guardado, pero la web no se volvió a publicar. Vuelve a abrir el robot.', publicada.errores)
}
const { fallas = [], porRenovar = [] } = await llamarSalud(llave, [200, 503], secreto)
const servicios = avisosDeServicios([...fallas, ...porRenovar])

console.log('5 de 6  Desplegando el robot en Cloudflare...')
// Sin terminal, la CLI no puede preguntar (por ejemplo, qué cuenta usar): en ese caso se repite con ella.
if (!(await wrangler('deploy')).ok && !(await wrangler('deploy', { interactivo: true })).ok) {
  terminarConError(
    'Cloudflare no aceptó el robot. Si pide un subdominio workers.dev, entra una vez en https://dash.cloudflare.com, sección Workers, y vuelve a abrir el robot.',
  )
}
const cargados = await wrangler('secret bulk', {
  entrada: JSON.stringify({
    WORKER_API_SECRET: secreto,
    VERCEL_BYPASS_SECRET: llave,
    HEALTHCHECKS_PING_URLS: JSON.stringify(direcciones),
  }),
})
if (!cargados.ok) terminarConError('El robot se desplegó sin sus secretos. Vuelve a abrirlo.', cargados.errores)

console.log('6 de 6  Probando la alarma...')
// Hasta su primera señal, Healthchecks.io no vigila un aviso: con esta queda activo desde ahora.
for (const { slug } of Object.values(TAREAS)) {
  if (slug !== 'salud') await enviarAviso(direcciones[slug], 'Alta del robot')
}
for (const { slug, ok, detalle } of servicios) {
  await enviarAviso(`${direcciones[slug]}${ok ? '' : '/fail'}`, detalle)
}
await enviarAviso(`${direcciones.salud}/fail`, 'Prueba de la alarma: no pasa nada')
await esperar(15_000)
await enviarAviso(direcciones.salud, 'Fin de la prueba')

const caidos = servicios.filter(({ ok }) => !ok)
anotar(`listo, avisos caídos: ${caidos.map(({ slug }) => slug).join(', ') || 'ninguno'}`)
console.log(`
[LISTO] El robot quedó funcionando. En unos minutos te llegan dos emails de prueba de
        Healthchecks.io: "salud" caído (DOWN) y recuperado (UP). Si no llegan, revisa el
        correo no deseado: sin esos emails, la alarma no sirve.
`)
if (caidos.length) {
  console.log(`[ATENCIÓN] El robot ya encontró algo para resolver. Te llega un email por cada punto:
${caidos.map(({ slug, detalle }) => `          - ${slug}: ${detalle}`).join('\n')}
`)
}
