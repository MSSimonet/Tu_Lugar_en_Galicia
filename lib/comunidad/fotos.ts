import { getSupabaseServerClient } from '@/lib/supabase/serverClient'

export const BUCKET_FOTOS = 'comunidad-fotos'

/** Los nombres los pone /api/comunidad/foto: un uuid y la extensión del formato detectado. */
const NOMBRE_DE_ARCHIVO = /^[0-9a-f-]{36}\.(jpg|png|webp)$/

/**
 * Nombre del archivo dentro de nuestro bucket, o `null` si la URL apunta a cualquier otro sitio.
 *
 * Aceptar un host ajeno convertiría el campo "foto" en un redireccionador: quien lo controla ve
 * la IP de todo el que abra el mapa y puede cambiar la imagen después de aprobada.
 */
export function archivoDeFoto(url: string): string | null {
  const base = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!base) return null

  const prefijo = `${new URL(base).origin}/storage/v1/object/public/${BUCKET_FOTOS}/`
  if (!url.startsWith(prefijo)) return null

  const archivo = url.slice(prefijo.length)
  return NOMBRE_DE_ARCHIVO.test(archivo) ? archivo : null
}

/**
 * Borra del bucket la foto que deja de usar un perfil.
 *
 * Antes comprueba que no la use otro: las URL de las fotos aprobadas son públicas, así que
 * alguien podría registrarse con la foto de otra persona y borrársela al darse de baja.
 */
export async function borrarFotoDePerfil(email: string, fotoUrl: string | null | undefined): Promise<void> {
  const archivo = fotoUrl ? archivoDeFoto(fotoUrl) : null
  if (!archivo) return

  const supabase = getSupabaseServerClient()
  const { count, error: errorDeUso } = await supabase
    .from('comunidad')
    .select('id', { count: 'exact', head: true })
    .eq('foto_url', fotoUrl)
    .neq('email', email)
  if (errorDeUso) throw new Error(`Supabase select: ${errorDeUso.message}`)
  if (count) return

  const { error } = await supabase.storage.from(BUCKET_FOTOS).remove([archivo])
  if (error) throw new Error(`Supabase storage: ${error.message}`)
}
