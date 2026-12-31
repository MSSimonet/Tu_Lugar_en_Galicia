/**
 * GET /api/admin/instagram/refrescar-token — mantiene viva la conexión: extiende el long-lived
 * user token (expira a los ~60 días; Meta exige refrescarlo con el token ya emitido, no desde
 * cero, vía fb_exchange_token) y re-deriva el Page Access Token desde /me/accounts (Meta no
 * expone un refresh directo de este último). Disparado cada hora por el Worker de Cloudflare
 * (workers/tareas-programadas) — hora de más no rompe nada (el token solo se toca cuando faltan
 * REFRESH_ANTES_DE_DIAS o menos para que expire), y así el margen queda cubierto incluso si
 * alguna corrida horaria falla.
 *
 * Un token de usuario del sistema que no vence no se renueva: se comprueba que Meta no lo haya
 * anulado, para enterarse por el aviso y no por un feed vacío.
 *
 * No-op silencioso si todavía no hay ninguna cuenta conectada (leerInstagramToken() → null) —
 * es el estado esperado hasta que Silvana apruebe la conexión vía /api/admin/instagram/autorizar.
 */

import { NextRequest, NextResponse } from 'next/server'
import { isAuthorizedTarea } from '@/lib/admin/auth'
import {
  exchangeLongLivedUserToken,
  fetchPaginaConInstagram,
  inspeccionarToken,
  renovarTokenDeSistema,
} from '@/lib/instagram/graph'
import { diasHasta, leerInstagramToken, saveInstagramToken } from '@/lib/instagram/tokenRepo'

const REFRESH_ANTES_DE_DIAS = 10

export async function GET(req: NextRequest): Promise<NextResponse> {
  if (!isAuthorizedTarea(req)) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
  }

  try {
    const token = await leerInstagramToken()
    if (!token) {
      return NextResponse.json({ ok: true, accion: 'sin-cuenta-conectada' })
    }

    const diasParaExpirar = token.expiresAt === null ? null : diasHasta(token.expiresAt)
    if (diasParaExpirar !== null && diasParaExpirar >= REFRESH_ANTES_DE_DIAS) {
      return NextResponse.json({ ok: true, accion: 'todavia-no-hace-falta', diasParaExpirar })
    }

    const { valido, esDeSistema } = await inspeccionarToken(token.userAccessToken)
    if (!valido) throw new Error('Meta informa que el token ya no es válido')
    if (diasParaExpirar === null) {
      return NextResponse.json({ ok: true, accion: 'no-vence' })
    }

    const renovar = esDeSistema ? renovarTokenDeSistema : exchangeLongLivedUserToken
    const { accessToken: userAccessToken, expiresAt } = await renovar(token.userAccessToken)
    const { pageId, pageAccessToken, igUserId } = await fetchPaginaConInstagram(userAccessToken)
    await saveInstagramToken({ igUserId, pageId, accessToken: pageAccessToken, userAccessToken, expiresAt })
    return NextResponse.json({ ok: true, accion: 'refrescado', expiresAt })
  } catch (err) {
    console.error('[instagram/refrescar-token] error:', err instanceof Error ? err.message : 'unknown')
    return NextResponse.json({ error: 'No se pudo refrescar el token de Instagram.' }, { status: 500 })
  }
}
