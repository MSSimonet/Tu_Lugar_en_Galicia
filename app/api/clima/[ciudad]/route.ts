import { unstable_cache } from 'next/cache'
import { NextRequest, NextResponse } from 'next/server'

const AEMET_CODIGOS: Record<string, string> = {
  'a-coruna':                 '15030',
  'vigo':                     '36057',
  'santiago-de-compostela':   '15078',
  'pontevedra':               '36038',
  'lugo':                     '27028',
}

const AEMET_BASE = 'https://opendata.aemet.es/opendata/api'

/** Cada cuánto se pide una predicción nueva: lo que dice la tarjeta ("actualizado cada 6h"). */
const REVALIDAR_S = 6 * 60 * 60

/** Más vieja que esto, una predicción ya no describe el tiempo de hoy. */
const VIDA_MAXIMA_MS = 24 * 60 * 60 * 1000

/** Si AEMET no contesta en este tiempo se corta, en vez de dejar la tarjeta cargando. */
const ESPERA_MAXIMA_MS = 8000

/** El servidor corre en UTC y las predicciones de AEMET vienen en hora peninsular. */
const HORA_DE_GALICIA = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Madrid',
  dateStyle: 'short',
  timeStyle: 'short',
})

interface ClimaPayload {
  ciudad: string
  temperatura: number | null
  tempMin: number | null
  tempMax: number | null
  descripcion: string | null
  precipitacion: number | null
  viento: number | null
  humedad: number | null
  actualizadoEn: string | null
}

interface Periodo {
  periodo: string
}

interface PeriodoValor extends Periodo {
  value: number | string
}

interface EstadoCielo extends PeriodoValor {
  descripcion: string
}

/** AEMET mezcla en una misma lista el viento (trae `velocidad`) y la racha máxima (trae `value`). */
interface Viento extends Periodo {
  velocidad?: string[]
}

interface DiaPred {
  fecha?: string
  temperatura?: PeriodoValor[]
  estadoCielo?: EstadoCielo[]
  precipitacion?: PeriodoValor[]
  humedadRelativa?: PeriodoValor[]
  vientoAndRachaMax?: Viento[]
}

interface Prediccion {
  dias: DiaPred[]
  pedidaEn: number
}

async function pedirJson(paso: string, url: string, headers?: HeadersInit): Promise<unknown> {
  const res = await fetch(url, {
    headers,
    cache: 'no-store',
    signal: AbortSignal.timeout(ESPERA_MAXIMA_MS),
  })
  if (!res.ok) throw new Error(`AEMET ${paso} HTTP ${res.status}`)
  return res.json()
}

/** AEMET contesta en dos pasos: primero la dirección de los datos, después los datos. */
async function pedirPrediccion(codigo: string): Promise<Prediccion> {
  const meta = (await pedirJson(
    'meta',
    `${AEMET_BASE}/prediccion/especifica/municipio/horaria/${codigo}`,
    { api_key: process.env.AEMET_API_KEY ?? '' },
  )) as { estado: number; datos?: string }

  // AEMET avisa de sus errores (cuota, caída) con un 200 y el código adentro.
  if (meta.estado !== 200 || !meta.datos) {
    throw new Error(`AEMET estado inesperado: ${meta.estado}`)
  }

  const datos = (await pedirJson('datos', meta.datos)) as Array<{ prediccion?: { dia?: DiaPred[] } }>
  const dias = datos[0]?.prediccion?.dia
  // La temperatura es el único dato del que depende que la tarjeta se dibuje (ver ClimaActual.tsx).
  if (!dias?.some((d) => d.temperatura?.length)) {
    throw new Error('Estructura inesperada en la respuesta de AEMET')
  }

  return { dias, pedidaEn: Date.now() }
}

/**
 * La misma predicción para todas las visitas durante 6 horas. AEMET limita por cuota, y sin esto
 * cada visita a una página de ciudad le hacía dos pedidos.
 *
 * Se guarda la predicción ya comprobada, no cada `fetch`: la caché de `fetch` guarda cualquier 200,
 * también los que traen un error adentro. El 31/12/2026 AEMET fallaba a ratos y las cinco ciudades
 * se quedaban repitiendo el error guardado. Un error lanzado acá no se guarda, y si ya había una
 * predicción buena, Next la sigue sirviendo mientras AEMET no conteste.
 */
const prediccionGuardada = unstable_cache(pedirPrediccion, ['clima-aemet'], {
  revalidate: REVALIDAR_S,
})

async function leerPrediccion(codigo: string): Promise<Prediccion> {
  const guardada = await prediccionGuardada(codigo)
  // Next entrega la guardada aunque esté vencida, mientras pide otra. En una ciudad con pocas
  // visitas puede ser de hace días: ahí se espera a la nueva.
  return Date.now() - guardada.pedidaEn < VIDA_MAXIMA_MS ? guardada : pedirPrediccion(codigo)
}

function entradaMasCercana<T extends Periodo>(arr: T[] | undefined, hora: number): T | null {
  if (!Array.isArray(arr) || arr.length === 0) return null
  return arr.reduce((prev, curr) => {
    const prevDiff = Math.abs(parseInt(prev.periodo) - hora)
    const currDiff = Math.abs(parseInt(curr.periodo) - hora)
    return currDiff < prevDiff ? curr : prev
  }, arr[0])
}

function extraerViento(lista: Viento[] | undefined, hora: number): number | null {
  const entrada = entradaMasCercana(lista?.filter((v) => v.velocidad?.length), hora)
  const velocidad = entrada?.velocidad?.[0]
  if (velocidad === undefined) return null
  if (velocidad === 'Calma') return 0
  const n = Number(velocidad)
  return isNaN(n) ? null : n
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ ciudad: string }> },
) {
  const { ciudad } = await params
  const codigo = Object.hasOwn(AEMET_CODIGOS, ciudad) ? AEMET_CODIGOS[ciudad] : null

  if (!codigo) {
    return NextResponse.json({ error: 'Ciudad no soportada' }, { status: 404 })
  }

  if (!process.env.AEMET_API_KEY) {
    return NextResponse.json({ error: 'Clave de API no configurada' }, { status: 500 })
  }

  try {
    const { dias, pedidaEn } = await leerPrediccion(codigo)

    // 'sv-SE' escribe "2026-12-31 09:05", el mismo orden que usa AEMET en `fecha`.
    const [fechaHoy, horaLocal] = HORA_DE_GALICIA.format(new Date()).split(' ')
    const horaActual = parseInt(horaLocal, 10)

    const diaHoy: DiaPred = dias.find(d => d.fecha?.startsWith(fechaHoy)) ?? dias[0]

    const tempEntry    = entradaMasCercana(diaHoy.temperatura,    horaActual)
    const cieloEntry   = entradaMasCercana(diaHoy.estadoCielo,    horaActual)
    const precipEntry  = entradaMasCercana(diaHoy.precipitacion,  horaActual)
    const humedadEntry = entradaMasCercana(diaHoy.humedadRelativa, horaActual)

    // tempMin/tempMax: mínimo y máximo de todas las temperaturas horarias del día
    const todasTemps = (diaHoy.temperatura ?? [])
      .map(t => Number(t.value))
      .filter(n => !isNaN(n))
    const tempMin = todasTemps.length > 0 ? Math.min(...todasTemps) : null
    const tempMax = todasTemps.length > 0 ? Math.max(...todasTemps) : null

    const payload: ClimaPayload = {
      ciudad,
      temperatura:   tempEntry   ? Number(tempEntry.value)                      : null,
      tempMin,
      tempMax,
      descripcion:   cieloEntry  ? (cieloEntry as EstadoCielo).descripcion      : null,
      precipitacion: precipEntry ? Number(precipEntry.value)                    : null,
      viento:        extraerViento(diaHoy.vientoAndRachaMax, horaActual),
      humedad:       humedadEntry ? Number(humedadEntry.value)                  : null,
      actualizadoEn: new Date(pedidaEn).toISOString(),
    }

    return NextResponse.json(payload, {
      headers: {
        // Media hora, para que la temperatura siga la hora del día. No le cuesta pedidos a AEMET:
        // la predicción ya está guardada. `max-age=0` explícito porque `public` sin él deja que
        // cada navegador decida cuánto la guarda.
        'Cache-Control': 'public, max-age=0, s-maxage=1800',
      },
    })
  } catch (err) {
    // Solo el motivo técnico y la ciudad, que es un slug público (regla A02 de CLAUDE.md). Sin
    // este registro, "Clima no disponible" y "AEMET nos cortó por cuota" se ven iguales.
    console.error(
      `[clima/${ciudad}] AEMET no devolvió datos — motivo: ${
        err instanceof Error ? err.message : 'desconocido'
      }, ts: ${new Date().toISOString()}`,
    )

    const sinDatos: ClimaPayload = {
      ciudad,
      temperatura: null,
      tempMin: null,
      tempMax: null,
      descripcion: null,
      precipitacion: null,
      viento: null,
      humedad: null,
      actualizadoEn: null,
    }
    // `no-store`: la falta de datos no se guarda en ninguna capa. Si se guardara, quien entró
    // durante la caída seguiría viendo "Clima no disponible" con AEMET ya recuperada.
    return NextResponse.json(sinDatos, { headers: { 'Cache-Control': 'no-store' } })
  }
}
