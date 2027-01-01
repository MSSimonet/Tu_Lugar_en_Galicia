import { estadoCodigo, type DatosAgenda } from '@/lib/admin/agenda'
import { formatFecha } from '@/components/admin/ui/AdminPrimitives'
import { HabilitarAgendaButton } from './HabilitarAgendaButton'

interface Props {
  leadId: string
  /** Token de ámbito 'admin' para este lead: autoriza las dos acciones. */
  token: string
  agenda: DatosAgenda
}

/**
 * Habilitar la agenda y descargar el Plan. La comparten la ficha que se abre desde los mails y la
 * del panel: esta última no tenía ninguna de las dos, así que pasadas las 24 h del enlace del mail
 * no había forma de hacerlas.
 */
export function AccionesLead({ leadId, token, agenda }: Props) {
  const estado = estadoCodigo(agenda)
  const fechaCita = agenda.citaAgendada === true && typeof agenda.fechaCita === 'string' ? agenda.fechaCita : null

  return (
    // "#habilitar" es el destino de los botones del resumen diario.
    <div
      id="habilitar"
      style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '12px', fontFamily: 'var(--font-ui)', fontSize: '13px' }}
    >
      {fechaCita && (
        <p style={{ margin: 0, color: 'var(--color-granito)' }}>Cita agendada: {formatFecha(fechaCita)}</p>
      )}
      {!fechaCita && estado === 'vencido' && (
        <p style={{ margin: 0, color: 'var(--color-pizarra)' }}>
          El código anterior venció sin reserva. Al habilitar se genera otro y se envía por correo.
        </p>
      )}
      <HabilitarAgendaButton
        recordId={leadId}
        token={token}
        codigoExistente={estado === 'vigente' ? String(agenda.codigoAgenda) : undefined}
      />
      <a
        href={`/api/plan/${leadId}/pdf?token=${encodeURIComponent(token)}`}
        target="_blank"
        rel="noopener noreferrer"
        style={{ color: 'var(--color-laton-text)', textDecoration: 'underline' }}
      >
        Ver/descargar plan (PDF)
      </a>
    </div>
  )
}
