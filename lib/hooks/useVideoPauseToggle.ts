'use client'

import { useEffect, useRef, useState, type RefObject } from 'react'
import { useReducedMotion } from '@/lib/motion/useReducedMotion'

interface UseVideoPauseToggle {
  videoRef: RefObject<HTMLVideoElement | null>
  isPlaying: boolean
  toggle: () => void
}

/**
 * WCAG 2.2.2: video autoplay/loop necesita un mecanismo de pausa visible.
 * Arranca pausado si el usuario tiene activado prefers-reduced-motion.
 */
export function useVideoPauseToggle(): UseVideoPauseToggle {
  const videoRef = useRef<HTMLVideoElement>(null)
  const menosMovimiento = useReducedMotion()
  /** `null` mientras nadie tocó el botón: ahí manda la preferencia del sistema. */
  const [eleccion, setEleccion] = useState<boolean | null>(null)
  const isPlaying = eleccion ?? !menosMovimiento

  // El <video> arranca solo por `autoPlay`; si no corresponde que se mueva, se lo detiene.
  useEffect(() => {
    if (!isPlaying) videoRef.current?.pause()
  }, [isPlaying])

  function toggle() {
    const video = videoRef.current
    if (!video) return
    if (video.paused) {
      void video.play()
      setEleccion(true)
    } else {
      video.pause()
      setEleccion(false)
    }
  }

  return { videoRef, isPlaying, toggle }
}
