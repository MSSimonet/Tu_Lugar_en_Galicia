import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** Upstash configurado pero caído: cada operación falla, como en un corte real. */
vi.mock('@upstash/redis', () => ({
  Redis: {
    fromEnv: () => {
      const caido = async () => {
        throw new Error('fetch failed: comunidad:mensaje:id-del-sobre')
      }
      return { set: caido, get: caido, getdel: caido, del: caido }
    },
  },
}))

import { generateLegacyToken } from '@/lib/admin/tokens'
import { abrirSobre, cerrarSobre, crearSobre } from './sobreFirmado'

const ID = '3f2a91c7-5b8e-4d1a-9f60-7c2e4a8b1d33'

beforeEach(() => {
  process.env.INTERNAL_API_SECRET = 'secreto-de-prueba-no-real'
  process.env.UPSTASH_REDIS_REST_URL = 'https://fake.upstash.io'
  process.env.UPSTASH_REDIS_REST_TOKEN = 'fake-token'
})
afterEach(() => {
  vi.restoreAllMocks()
})

describe('sobres con Upstash caído', () => {
  it('no se rompe: avisa que no se pudo, sin decir que el enlace sea malo', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const token = generateLegacyToken(`comunidad-mensaje:${ID}`)

    expect(await crearSobre('mensaje', { a: 1 }, 60)).toBeNull()
    expect(await abrirSobre('mensaje', ID, token, { consumir: true })).toEqual({ ok: false, motivo: 'no-disponible' })
    expect(await abrirSobre('mensaje', ID, token, { consumir: false })).toEqual({ ok: false, motivo: 'no-disponible' })
    await expect(cerrarSobre('mensaje', ID)).resolves.toBeUndefined()

    // Deja rastro, pero sin el mensaje del error: trae el id del sobre.
    expect(log).toHaveBeenCalledTimes(4)
    expect(JSON.stringify(log.mock.calls)).not.toContain('id-del-sobre')
  })

  it('una firma falsa sigue siendo inválida, no "no disponible"', async () => {
    expect(await abrirSobre('mensaje', ID, 'inventada', { consumir: true })).toEqual({ ok: false, motivo: 'invalido' })
  })
})
