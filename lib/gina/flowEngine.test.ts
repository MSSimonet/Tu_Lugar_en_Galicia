import { describe, expect, it } from 'vitest'

import { derivarCampos, obtenerPaso, PASOS, procesarRespuesta, type Paso } from './flowEngine'
import { limpiarRespuesta, normalizarSesion } from './sesionSegura'
import { crearSesion, type GinaSession } from './session'

const TEXTO_VALIDO: Record<string, string> = { email: 'ana@correo.test', telefono: '+54 11 1234-5678' }

/** Todas las respuestas que el widget puede mandar en un paso. */
function respuestasPosibles(paso: Paso): (string | string[])[] {
  const valores = (paso.opciones ?? []).map((o) => o.value)
  if (paso.tipo !== 'botones') return [TEXTO_VALIDO[paso.validacion ?? ''] ?? 'Texto cualquiera']
  if (valores.length === 0) return ['']
  if (!paso.multiselect) return valores
  const combinables = valores.filter((v) => v !== paso.exclusivaValue)
  return [...valores.map((v) => [v]), combinables]
}

function responder(sesion: GinaSession, ...respuestas: (string | string[])[]): GinaSession {
  return respuestas.reduce<GinaSession>(
    (s, r) => procesarRespuesta(s, obtenerPaso(s.pasoActual), r).sesionActualizada,
    sesion,
  )
}

describe('recorrido del cuestionario', () => {
  it('toda opción de todo paso lleva a un paso que existe, y el servidor no descarta ninguna', () => {
    const vistos = new Set<string>()
    const pendientes: GinaSession[] = [crearSesion()]
    const finales = new Set<string>()

    while (pendientes.length > 0) {
      const sesion = pendientes.pop()!
      const paso = obtenerPaso(sesion.pasoActual)
      if (paso.accion === 'fin') {
        finales.add(paso.id)
        expect(sesion.completado).toBe(true)
        continue
      }
      for (const respuesta of respuestasPosibles(paso)) {
        // El origen cambia la rama de p18: sin él en la clave, una de las dos no se recorrería.
        const clave = `${sesion.origenResidencia}/${sesion.etiqueta}/${paso.id}/${String(respuesta)}`
        if (vistos.has(clave)) continue
        vistos.add(clave)

        expect(limpiarRespuesta(paso, respuesta), clave).toEqual(respuesta)
        const siguiente = responder(sesion, respuesta)
        const recibida = normalizarSesion(JSON.parse(JSON.stringify(siguiente)))
        expect(recibida?.respuestas, clave).toEqual(siguiente.respuestas)
        pendientes.push(siguiente)
      }
    }

    expect(finales).toEqual(new Set(['despedida', 'despedida_preparacion']))
    const recorridos = new Set([...vistos].map((clave) => clave.split('/')[2]))
    const sinRecorrer = PASOS.filter((p) => p.accion !== 'fin' && !recorridos.has(p.id)).map((p) => p.id)
    // Los dos pasos virtuales los resuelve el motor sin mostrarlos.
    expect(sinRecorrer).toEqual(['p11_check', 'p18_check_origen'])
  })

  it('leer la política de privacidad vuelve a preguntar por el consentimiento', () => {
    const sesion = responder(crearSesion(), 'empecemos', 'ver_politica', 'volver')
    expect(sesion.pasoActual).toBe('rgpd')
    expect(responder(sesion, 'acepto').pasoActual).toBe('p1_nombre')
  })

  it('no muta la sesión que recibe', () => {
    const sesion = Object.freeze({ ...crearSesion(), respuestas: Object.freeze({}) }) as GinaSession
    expect(() => responder(sesion, 'empecemos', 'acepto')).not.toThrow()
    expect(sesion.pasoActual).toBe('bienvenida')
  })
})

describe('derivarCampos', () => {
  it('quien corrige solo el nombre del país sigue contando como fuera de España', () => {
    expect(derivarCampos({ paisResidencia: 'fuera' }).origenResidencia).toBe('fuera')
    expect(derivarCampos({ paisResidencia: 'Uruguay' }).origenResidencia).toBe('fuera')
    expect(derivarCampos({ paisResidencia: 'en_espana' }).origenResidencia).toBe('en_espana')
    expect(derivarCampos({}).origenResidencia).toBeNull()
  })

  it('usa el primer nombre', () => {
    expect(derivarCampos({ nombreCompleto: '  Ana  María Pérez ' }).nombre).toBe('Ana')
    expect(derivarCampos({}).nombre).toBe('')
  })

  it('solo es "lead en preparación" sin garantías y con ingresos de riesgo', () => {
    const etiqueta = (garantias: string[], ingresosMensuales: string) =>
      derivarCampos({ garantias, ingresosMensuales }).etiqueta
    expect(etiqueta(['ninguna'], 'sin-ingresos')).toBe('lead-en-preparacion')
    expect(etiqueta(['ninguna'], 'mas-4000')).toBeUndefined()
    expect(etiqueta(['avalista'], 'sin-ingresos')).toBeUndefined()
  })
})
