'use client'

import { ErrorPage, EnlaceAlPanel } from '@/components/admin/ui/AdminPrimitives'

interface ErrorDelPanelProps {
  error: unknown
  retry: () => void
}

export default function ErrorDelPanel({ retry }: ErrorDelPanelProps) {
  return (
    <ErrorPage
      titulo="No se pudo cargar esta pantalla"
      mensaje="Casi siempre es la base de datos, que no contestó. Probá de nuevo en un minuto. Si sigue igual, avisá a quien mantiene la web."
    >
      <button
        type="button"
        onClick={retry}
        style={{
          fontSize: '14px', fontFamily: 'var(--font-ui)', cursor: 'pointer', marginRight: '16px',
          padding: '8px 16px', borderRadius: '6px', border: '1px solid var(--color-arena)',
          background: 'var(--color-niebla)', color: 'var(--color-granito)',
        }}
      >
        Probar de nuevo
      </button>
      <EnlaceAlPanel />
    </ErrorPage>
  )
}
