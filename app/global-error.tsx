'use client'

import './globals.css'
import { clasesDeFuentes } from './fuentes'
import { Button } from '@/components/ui/Button'
import { PaginaDeAviso } from '@/components/ui/PaginaDeAviso'

interface ErrorGlobalProps {
  error: unknown
  retry: () => void
}

/**
 * Último recurso: lo que falló está en el marco común (menú, pie, Gina), así que esta página
 * reemplaza también al layout y por eso trae su propio <html>, sus estilos y sus fuentes.
 */
export default function ErrorGlobal({ retry }: ErrorGlobalProps) {
  return (
    <html lang="es" className={`${clasesDeFuentes} h-full antialiased`}>
      <body>
        <title>Algo falló | Tu Lugar en Galicia</title>
        <main>
          <PaginaDeAviso
            etiqueta="Algo falló"
            titulo="No pudimos mostrar la web"
            texto="El fallo es nuestro, no tuyo. Prueba otra vez. Si sigue igual, vuelve a entrar dentro de unos minutos."
          >
            <Button type="button" onClick={retry}>
              Probar otra vez
            </Button>
          </PaginaDeAviso>
        </main>
      </body>
    </html>
  )
}
