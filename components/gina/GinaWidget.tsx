'use client'

/**
 * GinaWidget.tsx — Shell del widget flotante del asistente Gina.
 *
 * Gestiona apertura/cierre, estado de sesión, persistencia en localStorage
 * y el markup del panel (cabecera + diálogo). El flujo de conversación y la
 * lógica de edición viven en GinaConversation y useGinaEditor respectivamente.
 */

import { useState, useEffect, useRef, useId, useCallback } from 'react'
import { GinaConversation } from './GinaConversation'
import { type Mensaje } from './GinaMessages'
import { crearSesion, type GinaSession } from '@/lib/gina/session'
import { obtenerPaso, personalizarTexto, type Paso } from '@/lib/gina/flowEngine'
import { guardarSesionLocal, cargarSesionLocal, limpiarSesionLocal } from '@/lib/gina/sessionStorage'

// ── Helpers ────────────────────────────────────────────────────────────────

function generarId(): string {
  return crypto.randomUUID()
}

/** Busca el primer paso del flujo (siempre "bienvenida") */
function obtenerPrimerPaso(): Paso {
  return obtenerPaso('bienvenida')
}

function mensajesIniciales(): Mensaje[] {
  const primerPaso = obtenerPrimerPaso()
  return [
    {
      id: generarId(),
      de: 'gina',
      texto: personalizarTexto(primerPaso.texto, ''),
      pasoId: primerPaso.id,
    },
  ]
}

// ── Componente ─────────────────────────────────────────────────────────────

export function GinaWidget() {
  const dialogId = useId()
  const [abierto, setAbierto] = useState(false)
  const [sesion, setSesion] = useState<GinaSession>(crearSesion)
  const [pasoActual, setPasoActual] = useState<Paso>(obtenerPrimerPaso)
  // Inicializar con el primer mensaje de Gina (lazy initializer — evita useEffect innecesario)
  const [mensajes, setMensajes] = useState<Mensaje[]>(mensajesIniciales)
  /** Cambia al empezar de cero: como `key`, descarta también el estado interno del chat. */
  const [conversacion, setConversacion] = useState(0)

  const botonCerrarRef = useRef<HTMLButtonElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  /** Quién tenía el foco antes de abrir, para devolvérselo al cerrar (§5.13). */
  const disparadorRef = useRef<HTMLElement | null>(null)

  // ── Apertura mediante evento global (permite abrirlo desde cualquier componente) ──

  useEffect(() => {
    function handleOpen() {
      // La anterior ya terminó y se guardó: se empieza una nueva en vez de reabrir la despedida.
      if (sesion.completado) {
        setSesion(crearSesion())
        setPasoActual(obtenerPrimerPaso())
        setMensajes(mensajesIniciales())
        setConversacion((n) => n + 1)
      }
      setAbierto(true)
    }
    window.addEventListener('gina:open', handleOpen)
    return () => window.removeEventListener('gina:open', handleOpen)
  }, [sesion.completado])

  // ── Gestión de foco al abrir/cerrar ──
  //
  // Al abrir, el foco entra al diálogo. Al cerrar, VUELVE a quien lo abrió.
  //
  // Sin esa vuelta, el foco se quedaba sobre el botón de cerrar — que en ese mismo momento
  // pasa a estar dentro de un contenedor `inert` + `aria-hidden`. Para quien navega por
  // teclado, cerrar el widget dejaba el foco en el limbo y el siguiente Tab arrancaba desde
  // un lugar impredecible. El patrón ARIA de diálogo exige devolverlo (medido 2026-08-09:
  // `volvioAlTrigger: false`).
  useEffect(() => {
    if (abierto) {
      // `document.activeElement` en el momento de abrir es el elemento que lo disparó —sea el
      // botón del Hero, el del Header, o el que dispare el evento global `gina:open`—, así que
      // no hace falta que cada llamador se acuerde de pasar una referencia.
      disparadorRef.current = document.activeElement as HTMLElement | null
      const t = setTimeout(() => botonCerrarRef.current?.focus(), 100)
      return () => clearTimeout(t)
    }

    // Se devuelve el foco solo si nadie más lo reclamó.
    //
    // El caso de `<body>` NO es un detalle: al cerrar, el contenedor recibe `inert` y el
    // navegador desenfoca su contenido en el acto, así que para cuando corre este efecto el
    // foco YA cayó en body — nunca sigue "dentro del diálogo". Comprobar solo `contains()`
    // hacía que la restauración no se disparara jamás (medido: `volvioAlTrigger: false`).
    //
    // Si en cambio la persona movió el foco a otro control real, `activeElement` es ese
    // control y no se toca: robárselo de vuelta sería peor que no hacer nada.
    const activo = document.activeElement
    const nadieLoReclamo = !activo || activo === document.body || dialogRef.current?.contains(activo)
    if (nadieLoReclamo) disparadorRef.current?.focus()
    disparadorRef.current = null
  }, [abierto])

  // ── Persistencia en localStorage ──────────────────────────────────────────

  // Restaura la sesión al montar si hay una guardada de menos de 24 h.
  // Corre solo en el cliente (useEffect no ejecuta en SSR), lo que evita
  // discrepancias de hidratación con el HTML renderizado en servidor.
  useEffect(() => {
    const guardada = cargarSesionLocal()
    if (!guardada) return
    try {
      const paso = obtenerPaso(guardada.pasoActualId)
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSesion(guardada.sesion)
      setPasoActual(paso)
      setMensajes([
        ...guardada.mensajes,
        { id: generarId(), de: 'gina' as const, texto: 'Retomamos donde lo dejaste.' },
      ])
    } catch {
      // El paso guardado ya no existe en flow.json (actualización del flujo) → empezar limpio
      limpiarSesionLocal()
    }
  }, [])

  // Guarda el estado tras cada paso respondido.
  // Se omite si sesion.respuestas está vacío (estado inicial antes de responder).
  // guardarSesionLocal elimina automáticamente la entrada cuando sesion.completado === true.
  useEffect(() => {
    if (Object.keys(sesion.respuestas).length === 0) return
    guardarSesionLocal(sesion, mensajes, pasoActual.id)
  }, [sesion, mensajes, pasoActual])

  // ── Trap de foco dentro del diálogo ──

  const onKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      setAbierto(false)
      return
    }
    if (e.key === 'Tab') {
      const el = dialogRef.current
      if (!el) return
      const focusable = Array.from(
        el.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      )
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (e.shiftKey) {
        if (document.activeElement === first) {
          e.preventDefault()
          last.focus()
        }
      } else {
        if (document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }
  }, [])

  // ── Render ──

  return (
    <>
      {/* Panel del chat */}
      <div
        ref={dialogRef}
        id={dialogId}
        role="dialog"
        aria-label="Asistente Gina — Tu Lugar en Galicia"
        // Solo mientras está abierto. Declararlo con el panel cerrado es incorrecto —
        // `aria-modal` describe un diálogo activo— y aunque Chrome no lo penaliza (medido: con
        // el widget cerrado la página entera sigue en el árbol de accesibilidad), hay lectores
        // de pantalla que restringen el cursor virtual por este atributo. Cuesta un ternario.
        aria-modal={abierto ? 'true' : undefined}
        aria-hidden={!abierto}
        inert={!abierto}
        onKeyDown={onKeyDown}
        className={`
          fixed bottom-6 right-6 z-50
          flex flex-col
          bg-[color:var(--color-blanco)] rounded-2xl shadow-[var(--dz-shadow-lg)] overflow-hidden
          transition-all duration-300 ease-in-out
          ${abierto
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : 'opacity-0 translate-y-4 pointer-events-none'
          }
        `}
        style={{
          width: 'min(400px, 92vw)',
          height: 'min(640px, 88vh)',
          // Único punto de inyección de tipografía: cascada por herencia CSS a
          // GinaConversation/GinaMessages/GinaInput/GinaButtons — cero cambios de lógica
          // en esos archivos (NO-TOCAR.md §3: forma/color/animación sí, funcionamiento no).
          fontFamily: 'var(--font-dz-ui)',
        }}
      >
        {/* Cabecera */}
        <div
          className="shrink-0 flex items-center justify-between px-4 py-3"
          style={{ backgroundColor: 'var(--color-header-bg)' }}
        >
          <div className="flex items-center gap-3">
            {/* Avatar cuadrado-redondeado con sparkles — transmite IA, no persona */}
            <div
              className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'var(--color-laton-oscuro)' }}
              aria-hidden="true"
            >
              <svg
                className="w-5 h-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={1.5}
                style={{ color: 'var(--color-laton-claro)' }}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09ZM18.259 8.715 18 9.75l-.259-1.035a3.375 3.375 0 0 0-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 0 0 2.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 0 0 2.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 0 0-2.456 2.456ZM16.894 20.567 16.5 21.75l-.394-1.183a2.25 2.25 0 0 0-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 0 0 1.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 0 0 1.423 1.423l1.183.394-1.183.394a2.25 2.25 0 0 0-1.423 1.423Z"
                />
              </svg>
            </div>
            <div>
              <p
                className="text-sm font-bold leading-none tracking-wide"
                style={{ color: 'var(--color-laton-claro)' }}
              >
                Gina
              </p>
              <p
                className="text-xs leading-tight mt-0.5"
                style={{ color: 'var(--color-header-subtle)', opacity: 0.8 }}
              >
                Asistente virtual · Tu Lugar en Galicia
              </p>
            </div>
          </div>

          <button
            ref={botonCerrarRef}
            type="button"
            onClick={() => setAbierto(false)}
            aria-label="Cerrar asistente Gina"
            className="transition-brand cursor-pointer p-1 rounded"
            style={{ color: 'var(--color-header-subtle)', opacity: 0.7 }}
            onMouseEnter={(e) => (e.currentTarget.style.opacity = '1')}
            onMouseLeave={(e) => (e.currentTarget.style.opacity = '0.7')}
          >
            <svg
              className="w-5 h-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Conversación — historial, flujo y lógica de edición */}
        <GinaConversation
          key={conversacion}
          sesion={sesion}
          setSesion={setSesion}
          pasoActual={pasoActual}
          setPasoActual={setPasoActual}
          mensajes={mensajes}
          setMensajes={setMensajes}
          onCerrar={() => setAbierto(false)}
        />
      </div>
    </>
  )
}
