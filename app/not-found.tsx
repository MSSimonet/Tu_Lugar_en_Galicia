import type { Metadata } from 'next'
import Link from 'next/link'
import { PaginaDeAviso } from '@/components/ui/PaginaDeAviso'

export const metadata: Metadata = {
  title: 'Página no encontrada',
}

export default function PaginaNoEncontrada() {
  return (
    <PaginaDeAviso
      etiqueta="Página no encontrada"
      titulo="Esta página no existe"
      texto="Quizá el enlace está incompleto o cambiamos la página de lugar. Empieza por el inicio y, si no encuentras lo que buscas, escríbenos y te ayudamos."
    >
      <Link
        href="/"
        className="inline-flex items-center justify-center px-[var(--space-6)] py-[var(--space-3)] [font-size:var(--text-sm)] font-medium uppercase tracking-[var(--tracking-ui)] transition-brand hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2"
        style={{
          borderRadius: 'var(--radius-pill)',
          backgroundColor: 'var(--dz-accent)',
          color: 'var(--dz-accent-ink)',
          outlineColor: 'var(--dz-accent)',
        }}
      >
        Ir al inicio
      </Link>
      <Link href="/contacto" className="underline underline-offset-2" style={{ color: 'var(--dz-accent-text)' }}>
        Escríbenos
      </Link>
    </PaginaDeAviso>
  )
}
