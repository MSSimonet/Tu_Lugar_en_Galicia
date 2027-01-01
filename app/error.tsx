'use client'

import Link from 'next/link'
import { Button } from '@/components/ui/Button'
import { PaginaDeAviso } from '@/components/ui/PaginaDeAviso'

interface ErrorDePaginaProps {
  error: unknown
  retry: () => void
}

/** Lo que se ve cuando una página falla al cargarse o al usarse. El menú y el pie siguen ahí. */
export default function ErrorDePagina({ retry }: ErrorDePaginaProps) {
  return (
    <PaginaDeAviso
      etiqueta="Algo falló"
      titulo="No pudimos mostrar esta página"
      texto="El fallo es nuestro, no tuyo. Prueba otra vez en un momento. Si sigue igual, escríbenos y lo vemos contigo."
    >
      <Button type="button" onClick={retry}>
        Probar otra vez
      </Button>
      <Link href="/contacto" className="underline underline-offset-2" style={{ color: 'var(--dz-accent-text)' }}>
        Escríbenos
      </Link>
    </PaginaDeAviso>
  )
}
