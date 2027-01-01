/**
 * lib/admin/leadsRepo.ts — Operaciones sobre `leads` en Supabase para el panel de admin.
 *
 * Reemplaza lib/admin/airtable.ts (migración a Supabase, ver docs/crm-supabase-fase0.md).
 * Trabaja con `fields` en camelCase — mismo shape que ya consumían los templates de email
 * (recordatorio-silvana, resumen-diario, webhook de Cal.com) y
 * app/admin/lead/[recordId]/page.tsx — para no tener que reescribirlos. El mapeo a las
 * columnas snake_case reales de `leads` vive únicamente en este archivo.
 *
 * `plataformaVideollamada` y `horaCita` no tienen columna propia en el schema aprobado:
 * se guardan dentro de la columna jsonb `campos_custom` (pensada para campos ad-hoc sin
 * migración) y se exponen de vuelta al mismo nivel que el resto de `fields` al leer.
 */

import { getSupabaseServerClient } from '@/lib/supabase/serverClient'
import { limiteVigencia } from '@/lib/admin/agenda'

/**
 * Se llamaba `AirtableRecord` hasta 2026-08-12: era el último rastro literal de Airtable en el
 * código, ya sin ninguna llamada detrás. El nombre importaba porque hacía creer que este repo
 * seguía hablando con Airtable — de hecho fue parte de lo que motivó un pedido de "migrar Gina
 * a Supabase" cuando Gina ya estaba en Supabase desde el 2026-07-12.
 *
 * La FORMA sí se conserva a propósito (`id` + `createdTime` + `fields`): es la que consumen los
 * templates de email y el panel de admin. Cambiarla sería un refactor de otra escala.
 */
export interface LeadRecord {
  id: string
  createdTime: string
  fields: Record<string, unknown>
}

// camelCase (fields) → snake_case (columna real de `leads`). Exportado para que
// lib/admin/camposCustomRepo.ts pueda rechazar una `clave` de campo custom que
// colisione con una columna real — si no, patchRecord() la trataría como columna
// real en vez de guardarla en campos_custom, pisando el dato verdadero en silencio.
export const COLUMN_MAP: Record<string, string> = {
  nombreCompleto: 'nombre_completo',
  email: 'email',
  telefono: 'telefono',
  paisResidencia: 'pais_residencia',
  personas: 'personas',
  adultos: 'adultos',
  ninos: 'ninos',
  adolescentes: 'adolescentes',
  mascotas: 'mascotas',
  detalleMascotas: 'detalle_mascotas',
  mascotaTipo: 'mascota_tipo',
  cantidadPerros: 'cantidad_perros',
  cantidadGatos: 'cantidad_gatos',
  mascotaPeso: 'mascota_peso',
  documentacion: 'documentacion',
  situacionLaboral: 'situacion_laboral',
  ingresosMensuales: 'ingresos_mensuales',
  garantias: 'garantias',
  ciudadDestino: 'ciudad_destino',
  tipoInmueble: 'tipo_inmueble',
  presupuestoMensual: 'presupuesto_mensual',
  habitacionesMinimas: 'habitaciones_minimas',
  amueblado: 'amueblado',
  estacionamiento: 'estacionamiento',
  comodidades: 'comodidades',
  necesidadesEspeciales: 'necesidades_especiales',
  profesion: 'profesion',
  imprescindibles: 'imprescindibles',
  fechaLlegada: 'fecha_llegada',
  comoNosConociste: 'como_nos_conociste',
  calificacion: 'calificacion',
  etiqueta: 'etiqueta',
  notasContacto: 'notas_contacto',
  modalidad: 'modalidad',
  cuentaBancaria: 'cuenta_bancaria',
  comprendeHonorarios: 'comprende_honorarios',
  tipoLicencia: 'tipo_licencia',
  ciudadActual: 'ciudad_actual',
  tiempoEnEspana: 'tiempo_en_espana',
  objetivoBusqueda: 'objetivo_busqueda',
  nivelEstudios: 'nivel_estudios',
  comprendeServicio: 'comprende_servicio',
  consentimientoRGPD: 'consentimiento_rgpd',
  consentimientoRGPDAt: 'consentimiento_rgpd_at',
  consentimientoRGPDPrimeraVez: 'consentimiento_rgpd_primera_vez',
  fuenteLead: 'fuente_lead',
  codigoAgenda: 'codigo_agenda',
  fechaHabilitacion: 'fecha_habilitacion',
  citaAgendada: 'cita_agendada',
  fechaCita: 'fecha_cita',
  etapaId: 'etapa_id',
  comunidadEmail: 'comunidad_email',
}

const REVERSE_COLUMN_MAP: Record<string, string> = Object.fromEntries(
  Object.entries(COLUMN_MAP).map(([camel, snake]) => [snake, camel]),
)

/** Convierte una fila de Supabase (snake_case + campos_custom) al shape {id, createdTime, fields} camelCase. */
function rowToRecord(row: Record<string, unknown>): LeadRecord {
  const fields: Record<string, unknown> = {}
  for (const [snakeKey, value] of Object.entries(row)) {
    if (snakeKey === 'id' || snakeKey === 'created_at' || snakeKey === 'updated_at') continue
    if (snakeKey === 'campos_custom') {
      if (value && typeof value === 'object') Object.assign(fields, value as Record<string, unknown>)
      continue
    }
    const camelKey = REVERSE_COLUMN_MAP[snakeKey] ?? snakeKey
    fields[camelKey] = value
  }
  return {
    id: String(row.id),
    createdTime: typeof row.created_at === 'string' ? row.created_at : '',
    fields,
  }
}

/** Separa un objeto `fields` en camelCase (input de patchRecord) en columnas conocidas + resto (campos_custom). */
function splitFields(
  fields: Record<string, unknown>,
): { columns: Record<string, unknown>; custom: Record<string, unknown> } {
  const columns: Record<string, unknown> = {}
  const custom: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(fields)) {
    const snakeKey = COLUMN_MAP[key]
    if (snakeKey) columns[snakeKey] = value
    else custom[key] = value
  }
  return { columns, custom }
}

/** Lee todos los campos de un lead por su id (uuid). Incluye `_createdTime` (ISO string) como campo especial de metadata. */
export async function getRecord(leadId: string): Promise<Record<string, unknown>> {
  const supabase = getSupabaseServerClient()
  const { data, error } = await supabase.from('leads').select('*').eq('id', leadId).maybeSingle()
  if (error) throw new Error(`Supabase getRecord: ${error.message}`)
  if (!data) throw new Error(`Registro ${leadId} no encontrado`)
  const { fields, createdTime } = rowToRecord(data as Record<string, unknown>)
  return { ...fields, _createdTime: createdTime }
}

/**
 * Lista leads filtrados por calificación, del más antiguo al más nuevo (usado por resumen-diario).
 * Reemplaza al listAllRecords(filterByFormula) de Airtable — PostgREST no tiene el
 * límite de 100/página de Airtable, no hace falta paginar manualmente.
 */
export async function listRecordsPorCalificacion(calificaciones: string[]): Promise<LeadRecord[]> {
  const supabase = getSupabaseServerClient()
  const { data, error } = await supabase
    .from('leads')
    .select('*')
    .in('calificacion', calificaciones)
    .order('created_at', { ascending: true })
  if (error) throw new Error(`Supabase listRecordsPorCalificacion: ${error.message}`)
  return (data as Record<string, unknown>[]).map(rowToRecord)
}

/** Días que un código vencido sin reserva sigue apareciendo en el mail diario. */
const DIAS_DE_SEGUIMIENTO = 7

/** Leads cuyo código venció hace poco sin que reservaran: el "Seguimiento pendiente" del mail diario. */
export async function listarCodigosVencidos(): Promise<LeadRecord[]> {
  const supabase = getSupabaseServerClient()
  const { data, error } = await supabase
    .from('leads')
    .select('*')
    .not('codigo_agenda', 'is', null)
    .eq('cita_agendada', false)
    .lt('fecha_habilitacion', limiteVigencia().toISOString())
    .gte('fecha_habilitacion', limiteVigencia(DIAS_DE_SEGUIMIENTO).toISOString())
    .order('fecha_habilitacion', { ascending: true })
  if (error) throw new Error(`Supabase listarCodigosVencidos: ${error.message}`)
  return (data as Record<string, unknown>[]).map(rowToRecord)
}

/** Cuántas personas consultaron en los últimos 7 días y no califican de momento. */
export async function contarNoCalificanEstaSemana(): Promise<number> {
  const supabase = getSupabaseServerClient()
  const haceUnaSemana = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
  const { count, error } = await supabase
    .from('leads')
    .select('id', { count: 'exact', head: true })
    .eq('calificacion', 'bajo')
    .gte('created_at', haceUnaSemana.toISOString())
  if (error) throw new Error(`Supabase contarNoCalificanEstaSemana: ${error.message}`)
  return count ?? 0
}

/**
 * Verifica si un código de agenda es válido: existe en Supabase y no venció.
 * Devuelve false si el código tiene formato inválido, no existe, venció, o si
 * Supabase falla (fail-closed).
 */
export async function validateCodigoAgenda(code: string): Promise<boolean> {
  // Solo alfanumérico A-Z 0-9, longitud razonable
  if (!code || !/^[A-Z0-9]{1,20}$/i.test(code)) return false

  try {
    const supabase = getSupabaseServerClient()
    // generateAgendaCode() (lib/admin/codes.ts) siempre genera en mayúsculas — comparación exacta.
    const { data, error } = await supabase
      .from('leads')
      .select('id')
      .eq('codigo_agenda', code.toUpperCase())
      .gte('fecha_habilitacion', limiteVigencia().toISOString())
      .limit(1)
    if (error) throw new Error(error.message)
    return (data?.length ?? 0) > 0
  } catch {
    return false
  }
}

/**
 * Busca un lead por su email (case-insensitive). Devuelve null si no existe.
 * Una misma persona puede tener varios (cada conversación con Gina crea uno): se elige el último
 * al que se le habilitó la agenda y, si no hay ninguno, el más reciente.
 */
export async function findLeadByEmail(email: string): Promise<LeadRecord | null> {
  const supabase = getSupabaseServerClient()
  // Escapa los wildcards de ILIKE (%, _) y el propio backslash de escape — sin esto, un email
  // con esos caracteres se interpreta como patrón en vez de texto literal.
  const emailEscapado = email.replace(/[\\%_]/g, '\\$&')
  const { data, error } = await supabase
    .from('leads')
    .select('*')
    .ilike('email', emailEscapado)
    .order('fecha_habilitacion', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false })
    .limit(1)
  if (error) throw new Error(`Supabase findLeadByEmail: ${error.message}`)
  const row = data?.[0]
  return row ? rowToRecord(row as Record<string, unknown>) : null
}

/**
 * Devuelve leads con cita confirmada cuya fechaCita cae entre ahora y ahora + 75 minutos.
 * Usado por el recordatorio horario.
 */
export async function getLeadsConCitaProxima(): Promise<LeadRecord[]> {
  const supabase = getSupabaseServerClient()
  const ahora = Date.now()
  const limite = ahora + 75 * 60 * 1000
  const { data, error } = await supabase
    .from('leads')
    .select('*')
    .eq('cita_agendada', true)
    .gte('fecha_cita', new Date(ahora).toISOString())
    .lte('fecha_cita', new Date(limite).toISOString())
    .order('fecha_cita')
  if (error) throw new Error(`Supabase getLeadsConCitaProxima: ${error.message}`)
  return (data as Record<string, unknown>[]).map(rowToRecord)
}

/**
 * Actualiza solo los campos indicados de un lead existente (fields en camelCase).
 * Los campos sin columna propia (ej. plataformaVideollamada, horaCita) se guardan en la
 * columna jsonb `campos_custom`, fusionados con lo que ya hubiera ahí vía la función SQL
 * merge_campos_custom() (migración 0006) — la fusión ocurre en una sola sentencia dentro de
 * Postgres (operador `||`), no con un read-merge-write desde la app, para que dos PATCH
 * concurrentes a campos custom distintos del mismo lead no se pisen entre sí.
 */
export async function patchRecord(leadId: string, fields: Record<string, unknown>): Promise<void> {
  const supabase = getSupabaseServerClient()
  const { columns, custom } = splitFields(fields)

  if (Object.keys(columns).length > 0) {
    const { error } = await supabase.from('leads').update(columns).eq('id', leadId)
    if (error) throw new Error(`Supabase patchRecord: ${error.message}`)
  }

  if (Object.keys(custom).length > 0) {
    const { error } = await supabase.rpc('merge_campos_custom', { p_lead_id: leadId, p_patch: custom })
    if (error) throw new Error(`Supabase patchRecord (merge_campos_custom): ${error.message}`)
  }
}

/**
 * Borra un lead (derecho al olvido RGPD). El ON DELETE CASCADE de las migraciones
 * 0004/0005 se encarga de notas_tareas, lead_actividad y gina_transcripciones —
 * no hace falta borrar nada más a mano.
 */
export async function deleteRecord(leadId: string): Promise<void> {
  const supabase = getSupabaseServerClient()
  const { error } = await supabase.from('leads').delete().eq('id', leadId)
  if (error) throw new Error(`Supabase deleteRecord: ${error.message}`)
}
