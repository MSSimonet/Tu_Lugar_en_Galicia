'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'

/**
 * Hook compartido para las mutaciones chicas de la ficha 360° (completar tarea,
 * agregar nota/tarea): dispara un fetch, maneja loading/error, y en éxito refresca
 * la ruta con router.refresh() en vez de duplicar estado local — la página vuelve
 * a pedir los datos server-side y React reconcilia lo que cambió.
 */
export function useAdminAction() {
  const router = useRouter()
  const [enviando, setEnviando] = useState(false)
  // Sigue pendiente hasta que llegan los datos nuevos, y ahí el control se vuelve a habilitar.
  const [refrescando, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  async function run(fetcher: () => Promise<Response>, errorMensaje: string): Promise<boolean> {
    setEnviando(true)
    setError(null)
    try {
      const res = await fetcher()
      if (!res.ok) {
        setError(errorMensaje)
        return false
      }
      startTransition(() => router.refresh())
      return true
    } catch {
      setError('Error de conexión. Reintentá.')
      return false
    } finally {
      setEnviando(false)
    }
  }

  return { run, loading: enviando || refrescando, error }
}
