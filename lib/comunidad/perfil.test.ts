import { beforeEach, describe, expect, it, vi } from 'vitest'

type Fila = Record<string, unknown>

const base = vi.hoisted(() => ({
  filas: [] as Record<string, unknown>[],
  archivosBorrados: [] as string[],
  fallaStorage: false,
}))

/** Lo justo del cliente de Supabase que usan perfil.ts y fotos.ts, sobre un array. */
vi.mock('@/lib/supabase/serverClient', () => {
  function consulta() {
    let cumple: (fila: Fila) => boolean = () => true
    let accion: 'leer' | 'borrar' = 'leer'
    let nueva: Fila = {}
    const q = {
      select: () => q,
      eq: (columna: string, valor: unknown) => {
        const previo = cumple
        cumple = (fila) => previo(fila) && fila[columna] === valor
        return q
      },
      neq: (columna: string, valor: unknown) => {
        const previo = cumple
        cumple = (fila) => previo(fila) && fila[columna] !== valor
        return q
      },
      delete: () => {
        accion = 'borrar'
        return q
      },
      upsert: (fila: Fila) => {
        nueva = fila
        return q
      },
      maybeSingle: async () => ({ data: base.filas.find((fila) => cumple(fila)) ?? null, error: null }),
      single: async () => {
        base.filas = [...base.filas.filter((fila) => fila.email !== nueva.email), nueva]
        return { data: nueva, error: null }
      },
      then: (resolver: (respuesta: { count: number; error: null }) => void) => {
        const afectadas = base.filas.filter((fila) => cumple(fila))
        if (accion === 'borrar') base.filas = base.filas.filter((fila) => !cumple(fila))
        resolver({ count: afectadas.length, error: null })
      },
    }
    return q
  }
  return {
    getSupabaseServerClient: () => ({
      from: consulta,
      storage: {
        from: () => ({
          remove: async (archivos: string[]) => {
            if (base.fallaStorage) return { error: { message: 'storage caido' } }
            base.archivosBorrados.push(...archivos)
            return { error: null }
          },
        }),
      },
    }),
  }
})

import { archivoDeFoto } from './fotos'
import { borrarPerfil, upsertPerfilComunidad } from './perfil'

const PREFIJO = 'https://proyecto.supabase.co/storage/v1/object/public/comunidad-fotos/'
const FOTO_A = '3f2a91c7-5b8e-4d1a-9f60-7c2e4a8b1d33.jpg'
const FOTO_B = '7b1d0c52-91fe-4a6e-8d15-0a9c3e2f4b66.png'
const ALTA = { email: 'ana@ejemplo.test', nombre: 'Ana', disponibilidad: ['caminata' as const] }

const filaDe = (email: string) => base.filas.find((fila) => fila.email === email)

beforeEach(() => {
  process.env.SUPABASE_URL = 'https://proyecto.supabase.co'
  base.filas = []
  base.archivosBorrados = []
  base.fallaStorage = false
})

describe('archivoDeFoto', () => {
  it('reconoce una foto subida a nuestro bucket', () => {
    expect(archivoDeFoto(PREFIJO + FOTO_A)).toBe(FOTO_A)
  })

  it.each([
    `https://otro.supabase.co/storage/v1/object/public/comunidad-fotos/${FOTO_A}`,
    `https://proyecto.supabase.co.atacante.test/storage/v1/object/public/comunidad-fotos/${FOTO_A}`,
    `https://proyecto.supabase.co/storage/v1/object/public/otro-bucket/${FOTO_A}`,
    `${PREFIJO}../otro-bucket/${FOTO_A}`,
    `${PREFIJO}${FOTO_A}?descarga=1`,
    `${PREFIJO}${FOTO_A}#x`,
    `${PREFIJO}foto.svg`,
    'javascript:alert(1)',
  ])('rechaza %s', (url) => {
    expect(archivoDeFoto(url)).toBeNull()
  })
})

describe('upsertPerfilComunidad — foto', () => {
  it('una foto nueva pierde la aprobación de la anterior, y la anterior se borra', async () => {
    base.filas = [{ ...ALTA, foto_url: PREFIJO + FOTO_A, foto_aprobada: true }]
    await upsertPerfilComunidad({ ...ALTA, fotoUrl: PREFIJO + FOTO_B })

    expect(filaDe(ALTA.email)).toMatchObject({ foto_url: PREFIJO + FOTO_B, foto_aprobada: false })
    expect(base.archivosBorrados).toEqual([FOTO_A])
  })

  it('volver a registrarse sin foto conserva la que ya estaba aprobada', async () => {
    base.filas = [{ ...ALTA, foto_url: PREFIJO + FOTO_A, foto_aprobada: true }]
    await upsertPerfilComunidad({ ...ALTA, nombre: 'Ana María' })

    expect(filaDe(ALTA.email)).toMatchObject({ nombre: 'Ana María', foto_url: PREFIJO + FOTO_A, foto_aprobada: true })
    expect(base.archivosBorrados).toEqual([])
  })

  it('si no se puede borrar la foto vieja, el perfil queda guardado igual', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    base.filas = [{ ...ALTA, foto_url: PREFIJO + FOTO_A, foto_aprobada: true }]
    base.fallaStorage = true
    await upsertPerfilComunidad({ ...ALTA, fotoUrl: PREFIJO + FOTO_B })

    expect(filaDe(ALTA.email)).toMatchObject({ foto_url: PREFIJO + FOTO_B })
  })
})

describe('borrarPerfil', () => {
  it('borra la foto además de la fila', async () => {
    base.filas = [{ ...ALTA, foto_url: PREFIJO + FOTO_A }]
    await borrarPerfil('Ana@Ejemplo.test')

    expect(base.filas).toEqual([])
    expect(base.archivosBorrados).toEqual([FOTO_A])
  })

  it('si la foto no se pudo borrar, no dice que se borró todo: la fila queda para reintentar', async () => {
    base.filas = [{ ...ALTA, foto_url: PREFIJO + FOTO_A }]
    base.fallaStorage = true

    await expect(borrarPerfil(ALTA.email)).rejects.toThrow()
    expect(filaDe(ALTA.email)).toBeDefined()
  })

  it('no borra la foto de otra persona, aunque alguien se haya registrado con ella', async () => {
    const duena = { ...ALTA, email: 'duena@ejemplo.test', foto_url: PREFIJO + FOTO_A }
    base.filas = [duena, { ...ALTA, foto_url: PREFIJO + FOTO_A }]
    await borrarPerfil(ALTA.email)

    expect(base.filas).toEqual([duena])
    expect(base.archivosBorrados).toEqual([])
  })

  it('un perfil sin foto, o con una foto externa de las antiguas, se borra sin tocar Storage', async () => {
    base.filas = [{ ...ALTA, foto_url: 'https://red-social.test/foto.jpg' }]
    await borrarPerfil(ALTA.email)

    expect(base.filas).toEqual([])
    expect(base.archivosBorrados).toEqual([])
  })
})
