'use client'

import { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { FormMensajePrivado } from './FormMensajePrivado'

interface DialogoMensajeProps {
  /** uuid del perfil destinatario — nunca su email, ver docs/comunidad-de-acogida.md §4. */
  destinatarioId: string
  destinatarioNombre: string
  abierto: boolean
  onCerrar: () => void
}

/**
 * El formulario de mensaje, en una ventana propia y no dentro de la tarjeta.
 *
 * Dentro del popup del mapa no funcionaba: al desaparecer el botón pulsado, Leaflet lo tomaba por
 * un clic en el mapa y cerraba la tarjeta; y en el celular, donde el mapa mide 320px de alto, el
 * formulario no entraba. Va en un portal para que no lo alcance el CSS de Leaflet.
 *
 * Cerrar no lo desmonta: si alguien pulsa Escape sin querer, lo que escribió sigue ahí.
 */
export function DialogoMensaje({ destinatarioId, destinatarioNombre, abierto, onCerrar }: DialogoMensajeProps) {
  const dialogoRef = useRef<HTMLDialogElement>(null)
  const tituloId = useId()

  useEffect(() => {
    const dialogo = dialogoRef.current
    if (!abierto || !dialogo || dialogo.open) return
    dialogo.showModal()
    dialogo.querySelector('input')?.focus()
  }, [abierto])

  return createPortal(
    <dialog
      ref={dialogoRef}
      onClose={onCerrar}
      aria-labelledby={tituloId}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto overscroll-contain p-[var(--space-6)] backdrop:bg-[rgba(0,0,0,0.45)]"
      style={{
        backgroundColor: 'var(--dz-luz)',
        color: 'var(--dz-ink)',
        border: '1px solid var(--dz-borde)',
        borderRadius: 'var(--dz-radius-card)',
        boxShadow: 'var(--dz-shadow-lg)',
      }}
    >
      <div className="mb-[var(--space-4)] flex items-start justify-between gap-[var(--space-4)]">
        <h2
          id={tituloId}
          className="[font-size:var(--text-md)] leading-[var(--leading-titulo)]"
          style={{ fontFamily: 'var(--font-dz-display)', fontWeight: 700 }}
        >
          Escríbele a {destinatarioNombre}
        </h2>
        <button
          type="button"
          onClick={() => dialogoRef.current?.close()}
          aria-label="Cerrar"
          className="-m-2 shrink-0 cursor-pointer rounded p-2 [color:var(--dz-muted)] transition-colors duration-150 hover:[color:var(--dz-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dz-ink)]"
        >
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      <FormMensajePrivado destinatarioId={destinatarioId} />
    </dialog>,
    document.body,
  )
}
