import { describe, expect, it } from 'vitest'
import { nombreArchivoPlan } from './nombreArchivo'

describe('nombreArchivoPlan', () => {
  it.each([
    ['Lucía Núñez', 'plan-lucia-nunez.pdf'],
    ['  Ana   María ', 'plan-ana-maria.pdf'],
    ['../../"x"; a', 'plan-x-a.pdf'],
    ['Мария', 'plan-cliente.pdf'],
    ['', 'plan-cliente.pdf'],
  ])('%s -> %s', (nombre, esperado) => {
    expect(nombreArchivoPlan(nombre)).toBe(esperado)
  })
})
