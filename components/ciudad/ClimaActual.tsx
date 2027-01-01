'use client'

import { useEffect, useState } from 'react'

interface ClimaData {
  temperatura: number | null
  tempMin: number | null
  tempMax: number | null
  descripcion: string | null
  precipitacion: number | null
  viento: number | null
  humedad: number | null
}

type Estado = 'cargando' | 'ok' | 'error'

/**
 * AEMET junta el cielo y la lluvia en una sola frase ("Cubierto con tormenta y lluvia escasa"), así
 * que el orden importa: gana lo que más cambia los planes.
 */
const EMOJIS: ReadonlyArray<readonly [RegExp, string]> = [
  [/tormenta/, '⛈️'],
  [/nieve/, '❄️'],
  [/lluvia/, '🌧️'],
  [/niebla|bruma|calima/, '🌫️'],
  [/cubierto|muy nuboso/, '☁️'],
  [/nub/, '⛅'],
  [/despejado/, '☀️'],
]

function emojiClima(descripcion: string | null): string {
  const d = descripcion?.toLowerCase() ?? ''
  return EMOJIS.find(([patron]) => patron.test(d))?.[1] ?? '🌡️'
}

export function ClimaActual({ slug }: { slug: string }) {
  const [data, setData] = useState<ClimaData | null>(null)
  const [estado, setEstado] = useState<Estado>('cargando')

  useEffect(() => {
    const controller = new AbortController()

    fetch(`/api/clima/${slug}`, { signal: controller.signal })
      .then(r => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.json() as Promise<ClimaData>
      })
      .then(d => {
        setData(d)
        setEstado('ok')
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setEstado('error')
      })

    return () => controller.abort()
  }, [slug])

  if (estado === 'cargando') {
    return (
      <div className="rounded-2xl border border-[var(--dz-borde)] bg-[var(--dz-papel)] p-5 space-y-3 animate-pulse" aria-hidden="true">
        <div className="h-10 w-24 rounded-lg bg-[var(--dz-borde)]" />
        <div className="h-4 w-32 rounded bg-[var(--dz-borde)]" />
        <div className="flex gap-2">
          <div className="h-6 w-16 rounded-full bg-[var(--dz-borde)]" />
          <div className="h-6 w-16 rounded-full bg-[var(--dz-borde)]" />
        </div>
        <div className="h-px bg-[var(--dz-borde)]" />
        <div className="h-4 w-40 rounded bg-[var(--dz-borde)]" />
      </div>
    )
  }

  if (estado === 'error' || data?.temperatura == null) {
    return (
      <div
        className="rounded-2xl border border-[var(--dz-borde)] bg-[var(--dz-papel)] p-5 flex items-center justify-center min-h-[120px]"
        role="status"
      >
        <p className="font-[family-name:var(--font-dz-ui)] [font-size:var(--text-xs)] [color:var(--dz-muted)]">
          Clima no disponible
        </p>
      </div>
    )
  }

  const { temperatura, tempMin, tempMax, descripcion, precipitacion, viento, humedad } = data
  const emoji = emojiClima(descripcion)

  return (
    <div
      className="rounded-2xl border border-[var(--dz-borde)] bg-[var(--dz-papel)] p-5 space-y-4"
      role="group"
      aria-label="Clima actual"
    >
      {/* Temperatura principal + emoji */}
      <div className="flex items-start justify-between">
        <div>
          {/* lining-nums: las cifras normales de Cormorant hacen que "10" se lea "IO". */}
          <span className="font-[family-name:var(--font-cormorant)] text-[3rem] leading-none font-semibold lining-nums [color:var(--dz-ink)]">
            {temperatura}°
          </span>
          {descripcion && (
            <p className="font-[family-name:var(--font-dz-ui)] [font-size:var(--text-xs)] [color:var(--dz-muted)] mt-1 leading-snug">
              {descripcion}
            </p>
          )}
        </div>
        <span className="text-4xl leading-none mt-1" aria-hidden="true">{emoji}</span>
      </div>

      {/* Pills mín / máx */}
      {(tempMin != null || tempMax != null) && (
        <div className="flex gap-2">
          {tempMin != null && (
            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full border border-[var(--dz-borde)] bg-[var(--color-blanco)] font-[family-name:var(--font-dz-ui)] [font-size:var(--text-xs)] [color:var(--dz-muted)]">
              mín · {tempMin}°
            </span>
          )}
          {tempMax != null && (
            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full border border-[var(--dz-borde)] bg-[var(--color-blanco)] font-[family-name:var(--font-dz-ui)] [font-size:var(--text-xs)] [color:var(--dz-muted)]">
              máx · {tempMax}°
            </span>
          )}
        </div>
      )}

      {/* Datos secundarios */}
      {(precipitacion != null || viento != null || humedad != null) && (
        <>
          <div className="h-px bg-[var(--dz-borde)]" />
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {precipitacion != null && (
              <span className="font-[family-name:var(--font-dz-ui)] [font-size:var(--text-xs)] [color:var(--dz-muted)] flex items-center gap-1">
                <span aria-hidden="true">💧</span><span className="sr-only">Lluvia:</span> {precipitacion} mm
              </span>
            )}
            {viento != null && (
              <span className="font-[family-name:var(--font-dz-ui)] [font-size:var(--text-xs)] [color:var(--dz-muted)] flex items-center gap-1">
                <span aria-hidden="true">💨</span><span className="sr-only">Viento:</span> {viento} km/h
              </span>
            )}
            {humedad != null && (
              <span className="font-[family-name:var(--font-dz-ui)] [font-size:var(--text-xs)] [color:var(--dz-muted)] flex items-center gap-1">
                <span aria-hidden="true">💦</span><span className="sr-only">Humedad:</span> {humedad}%
              </span>
            )}
          </div>
        </>
      )}

      {/* Footer */}
      <p className="font-[family-name:var(--font-dz-ui)] [color:var(--dz-muted)] leading-none" style={{ fontSize: '12px' }}>
        AEMET · actualizado cada 6h
      </p>
    </div>
  )
}
