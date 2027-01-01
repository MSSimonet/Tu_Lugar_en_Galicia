'use client'

import { useSyncExternalStore } from 'react'

const CONSULTA = '(prefers-reduced-motion: reduce)'

function suscribir(avisar: () => void): () => void {
  const medios = window.matchMedia(CONSULTA)
  medios.addEventListener('change', avisar)
  return () => medios.removeEventListener('change', avisar)
}

/**
 * Igual que el de `motion/react`, pero sin romper la hidratación. Aquel ya devuelve `true` en el
 * primer render del navegador, cuando el servidor respondió `false`: en los componentes que cambian
 * su markup según ese valor, React descartaba el HTML recibido y rearmaba la página entera (error
 * 418) justo a quien tiene activado "reducir movimiento".
 */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    suscribir,
    () => window.matchMedia(CONSULTA).matches,
    () => false,
  )
}
