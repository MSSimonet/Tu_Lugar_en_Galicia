import { readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'

import { armarPlan, type RespuestasLead } from './armador'
import {
  VALID_CUENTA_BANCARIA,
  VALID_DOCUMENTACION,
  VALID_NIVEL_ESTUDIOS,
  VALID_SITUACION_LABORAL,
  VALID_TIPO_LICENCIA,
} from '@/lib/validation'

const catalogo = new Set(
  [...readFileSync('docs/contenido/tramites-galicia.md', 'utf-8').matchAll(/^### (\d+)\./gm)].map(([, n]) => Number(n)),
)

const lead = (cambio: Partial<RespuestasLead> = {}): RespuestasLead => ({
  paisResidencia: 'Uruguay',
  modalidad: 'antes-de-viajar',
  documentacion: 'en-tramite',
  situacionLaboral: 'cuenta-ajena',
  mascotas: 'no',
  ...cambio,
})

const numeros = (r: RespuestasLead) =>
  armarPlan(r).items.flatMap((item) => (item.tipo === 'tramite' ? [item.numero] : []))

/** Todas las combinaciones de respuestas que cambian el plan. */
const todos: RespuestasLead[] = (['antes-de-viajar', 'ya-en-espana'] as const).flatMap((modalidad) =>
  VALID_DOCUMENTACION.flatMap((documentacion) =>
    VALID_SITUACION_LABORAL.flatMap((situacionLaboral) =>
      VALID_NIVEL_ESTUDIOS.flatMap((nivelEstudios) =>
        VALID_TIPO_LICENCIA.flatMap((tipoLicencia) =>
          VALID_CUENTA_BANCARIA.map((cuentaBancaria) =>
            lead({
              modalidad, documentacion, situacionLaboral, nivelEstudios, tipoLicencia, cuentaBancaria,
              mascotas: 'si', adultos: '2', ninos: '1', fechaLlegada: 'menos-1-mes', necesidadesEspeciales: 'si',
            }),
          ),
        ),
      ),
    ),
  ),
)

describe('armarPlan', () => {
  it('ninguna frase que lee el cliente trae marcas internas ni "vos"', () => {
    const textos = new Set(
      todos.flatMap((r) => armarPlan(r).items.map((item) => (item.tipo === 'nota' ? item.texto : item.frasePuente))),
    )
    for (const texto of textos) {
      expect(texto).not.toMatch(/\[|\]|\*\*|⚠|→/)
      expect(texto).not.toMatch(/\b(vos|resid[ií]s|manten[eé]s|inclu[ií]|tramit[aá]s|ten[eé]s|pod[eé]s)\b/i)
    }
  })

  it('todos los trámites existen en el catálogo y ninguno se repite', () => {
    for (const r of todos) {
      const lista = numeros(r)
      expect(lista.filter((numero) => !catalogo.has(numero))).toEqual([])
      expect(new Set(lista).size).toBe(lista.length)
    }
  })

  it('nacionalidad en trámite: quien viene de fuera no tiene TIE que renovar', () => {
    const fuera = numeros(lead({ documentacion: 'nacionalidad-en-tramite' }))
    expect(fuera).toEqual(expect.arrayContaining([46, 47]))
    expect(fuera).not.toContain(12)
    expect(fuera).not.toContain(16)

    const enEspana = lead({ documentacion: 'nacionalidad-en-tramite', modalidad: 'ya-en-espana', paisResidencia: 'España' })
    expect(numeros(enEspana)).toEqual(expect.arrayContaining([12, 16, 46, 47]))
  })
})
