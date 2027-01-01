import type { ReactNode } from 'react'
import { Eyebrow } from '@/components/ui/Eyebrow'

interface PaginaDeAvisoProps {
  etiqueta: string
  titulo: string
  /** Qué pasó y qué puede hacer la persona ahora. */
  texto: string
  /** Por dónde seguir: enlaces o botones. */
  children: ReactNode
}

/** Página entera para cuando no hay contenido que mostrar: dirección inexistente o fallo. */
export function PaginaDeAviso({ etiqueta, titulo, texto, children }: PaginaDeAvisoProps) {
  return (
    <section
      className="px-[var(--space-6)] py-[var(--dz-section-y)]"
      style={{ backgroundColor: 'var(--dz-papel)', minHeight: '70vh' }}
    >
      <div className="mx-auto max-w-2xl">
        <div className="mb-[var(--space-4)]">
          <Eyebrow tone="hero">{etiqueta}</Eyebrow>
        </div>
        <h1
          className="mb-[var(--space-6)]"
          style={{
            fontFamily: 'var(--font-dz-display)',
            fontSize: 'var(--dz-text-h1-compact)',
            fontWeight: 'var(--dz-weight-h1)',
            color: 'var(--dz-ink)',
            lineHeight: 'var(--dz-leading-h1)',
            letterSpacing: '-0.01em',
          }}
        >
          {titulo}
        </h1>
        <p
          className="mb-[var(--space-8)] leading-[var(--leading-cuerpo)]"
          style={{ fontFamily: 'var(--font-dz-ui)', fontSize: 'var(--text-md)', color: 'var(--dz-muted)' }}
        >
          {texto}
        </p>
        <div className="flex flex-wrap items-center gap-x-[var(--space-6)] gap-y-[var(--space-4)]">{children}</div>
      </div>
    </section>
  )
}
