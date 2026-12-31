/**
 * POST /api/admin/instagram/conectar — conexión manual, alternativa al flujo de un clic
 * (/api/admin/instagram/autorizar → callback). Útil para generar el user token a mano desde
 * el Graph API Explorer de Meta (con los permisos pages_show_list, pages_read_engagement,
 * instagram_basic) en vez de que Silvana pase por la pantalla de autorización.
 *
 * Acepta un user access token de Facebook (corto o largo — exchangeLongLivedUserToken extiende
 * cualquiera de los dos sin problema) y hace el mismo resto de la cadena que el callback:
 * long-lived user token → Página con Instagram vinculado → Page Access Token.
 *
 * También acepta `systemUserToken`, el token de un usuario del sistema de Meta, que no vence y es la
 * opción recomendada. Se genera una sola vez en Meta Business Suite → Configuración → Usuarios del
 * sistema: asignarle la Página de Facebook y la app, generar el token para esta app con vencimiento
 * "Nunca" y los mismos tres permisos. Antes de guardarlo hay que correr la migración 0013.
 * Se envía uno de los dos campos, nunca ambos.
 *
 * Protegido igual que el resto de /api/admin/*: Authorization: Bearer INTERNAL_API_SECRET.
 */

import { NextRequest, NextResponse } from 'next/server'
import { isAuthorized } from '@/lib/admin/auth'
import { exchangeLongLivedUserToken, fetchPaginaConInstagram, inspeccionarToken } from '@/lib/instagram/graph'
import { saveInstagramToken } from '@/lib/instagram/tokenRepo'

const LARGO_MINIMO_TOKEN = 10

function leerToken(valor: unknown): string | null {
  return typeof valor === 'string' && valor.trim().length >= LARGO_MINIMO_TOKEN ? valor.trim() : null
}

/** El token de sistema se guarda tal cual; el de usuario se canjea por uno de ~60 días. */
async function prepararToken(
  systemUserToken: string | null,
  userAccessToken: string | null,
): Promise<{ accessToken: string; expiresAt: string | null }> {
  if (!systemUserToken) return exchangeLongLivedUserToken(userAccessToken ?? '')

  const { valido, esDeSistema, expiresAt } = await inspeccionarToken(systemUserToken)
  if (!valido || !esDeSistema) throw new Error('El token no es de un usuario del sistema vigente de esta app')
  return { accessToken: systemUserToken, expiresAt }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Cuerpo de la solicitud inválido.' }, { status: 400 })
  }

  if (typeof body !== 'object' || body === null) {
    return NextResponse.json({ error: 'Datos inválidos.' }, { status: 400 })
  }

  const datos = body as Record<string, unknown>
  const systemUserToken = leerToken(datos.systemUserToken)
  const userAccessToken = leerToken(datos.userAccessToken)
  if (!systemUserToken === !userAccessToken) {
    return NextResponse.json({ error: 'Envía systemUserToken o userAccessToken, uno solo.' }, { status: 400 })
  }

  try {
    const { accessToken, expiresAt } = await prepararToken(systemUserToken, userAccessToken)
    const { pageId, pageAccessToken, igUserId } = await fetchPaginaConInstagram(accessToken)
    await saveInstagramToken({ igUserId, pageId, accessToken: pageAccessToken, userAccessToken: accessToken, expiresAt })
    return NextResponse.json({ ok: true, igUserId, pageId, expiresAt })
  } catch (err) {
    console.error('[instagram/conectar] error:', err instanceof Error ? err.message : 'unknown')
    return NextResponse.json({ error: 'No se pudo conectar la cuenta de Instagram.' }, { status: 500 })
  }
}
