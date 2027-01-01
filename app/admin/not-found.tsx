import { ErrorPage, EnlaceAlPanel } from '@/components/admin/ui/AdminPrimitives'

export default function AdminNoEncontrado() {
  return (
    <ErrorPage titulo="Esta ficha no existe" mensaje="Puede que se haya borrado o que el enlace esté incompleto.">
      <EnlaceAlPanel />
    </ErrorPage>
  )
}
