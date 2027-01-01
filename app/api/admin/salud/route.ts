/**
 * GET /api/admin/salud — comprueba Supabase, Upstash, el token de Instagram (si hay cuenta
 * conectada), que el resumen diario no esté atrasado y que la clave de AEMET no esté por vencer.
 *
 * Lo llama cada hora el Worker de Cloudflare (workers/tareas-programadas), que avisa por email.
 * 200 si todo responde; 503 con los nombres de los servicios en `fallas` si algo no. Las claves que
 * hay que renovar a mano van en `porRenovar` y no cambian el estado. Nunca devuelve datos de
 * clientes ni mensajes de error internos.
 */

import { NextRequest, NextResponse } from 'next/server'
import { isAuthorizedTarea } from '@/lib/admin/auth'
import { controlarSalud } from '@/lib/admin/salud'

export async function GET(req: NextRequest): Promise<NextResponse> {
  if (!isAuthorizedTarea(req)) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
  }

  const informe = await controlarSalud()
  return NextResponse.json(informe, {
    status: informe.ok ? 200 : 503,
    headers: { 'Cache-Control': 'no-store' },
  })
}
