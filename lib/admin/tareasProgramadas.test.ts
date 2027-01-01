import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  listRecordsPorCalificacion: vi.fn(async () => []),
  sendEmail: vi.fn(async () => {}),
  registrarLatido: vi.fn(async () => {}),
  leerInstagramToken: vi.fn(),
  saveInstagramToken: vi.fn(async () => {}),
}))
vi.mock('@/lib/admin/leadsRepo', () => ({
  listRecordsPorCalificacion: mocks.listRecordsPorCalificacion,
  listarCodigosVencidos: vi.fn(async () => []),
  contarNoCalificanEstaSemana: vi.fn(async () => 0),
}))
vi.mock('@/lib/admin/email', () => ({ sendEmail: mocks.sendEmail }))
vi.mock('@/lib/admin/latidos', () => ({ registrarLatido: mocks.registrarLatido }))
vi.mock('@/lib/instagram/tokenRepo', async (original) => ({
  ...(await original<typeof import('@/lib/instagram/tokenRepo')>()),
  leerInstagramToken: mocks.leerInstagramToken,
  saveInstagramToken: mocks.saveInstagramToken,
}))

const { GET: resumenDiario } = await import('@/app/api/admin/resumen-diario/route')
const { GET: refrescarToken } = await import('@/app/api/admin/instagram/refrescar-token/route')
const { POST: conectar } = await import('@/app/api/admin/instagram/conectar/route')

const fetchMock = vi.fn<typeof fetch>()
const pedido = (bearer: string, body?: unknown) =>
  new NextRequest('http://localhost/api', {
    headers: { authorization: `Bearer ${bearer}` },
    ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }),
  })
const enDias = (dias: number) => Math.floor(Date.now() / 1000) + dias * 86_400

/** Simula la Graph API: lo que informa debug_token y una Página con Instagram vinculado. */
function meta(token: { is_valid: boolean; type: string; expires_at: number }) {
  fetchMock.mockImplementation(async (entrada) => {
    const url = String(entrada)
    if (url.includes('/debug_token')) return Response.json({ data: { app_id: 'app', ...token } })
    if (url.includes('/oauth/access_token')) return Response.json({ access_token: 'renovado', expires_in: 5_184_000 })
    return Response.json({ data: [{ id: 'pagina', access_token: 'token-pagina', instagram_business_account: { id: 'ig' } }] })
  })
}
const urls = () => fetchMock.mock.calls.map(([url]) => String(url))

beforeEach(() => {
  vi.stubEnv('INTERNAL_API_SECRET', 'secreto-interno')
  vi.stubEnv('CRON_SECRET', 'secreto-cron\n')
  vi.stubEnv('WORKER_API_SECRET', 'secreto-worker')
  vi.stubEnv('SILVANA_EMAIL', 'prueba@example.com')
  vi.stubEnv('INSTAGRAM_APP_ID', 'app')
  vi.stubEnv('INSTAGRAM_APP_SECRET', 'clave')
  vi.stubGlobal('fetch', fetchMock)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  fetchMock.mockReset()
})

describe('resumen diario', () => {
  it('corre con lo que manda Vercel Cron: CRON_SECRET, sin x-vercel-cron', async () => {
    const res = await resumenDiario(pedido('secreto-cron'))
    expect(res.status).toBe(200)
    expect(mocks.listRecordsPorCalificacion).toHaveBeenCalledOnce()
    expect(mocks.registrarLatido).toHaveBeenCalledWith('resumen-diario')
  })

  it('no deja la marca de ejecución si el email falla', async () => {
    mocks.sendEmail.mockRejectedValueOnce(new Error('Resend error 500'))
    expect((await resumenDiario(pedido('secreto-cron'))).status).toBe(500)
    expect(mocks.registrarLatido).not.toHaveBeenCalled()
  })

  it('no acepta el secreto del Worker, que no llama a este endpoint', async () => {
    expect((await resumenDiario(pedido('secreto-worker'))).status).toBe(401)
  })
})

describe('Instagram con token de usuario del sistema', () => {
  it('guarda sin vencimiento un token que no vence, sin canjearlo', async () => {
    meta({ is_valid: true, type: 'SYSTEM_USER', expires_at: 0 })
    const res = await conectar(pedido('secreto-interno', { systemUserToken: 'token-de-sistema' }))
    expect(res.status).toBe(200)
    expect(mocks.saveInstagramToken).toHaveBeenCalledWith({
      igUserId: 'ig',
      pageId: 'pagina',
      accessToken: 'token-pagina',
      userAccessToken: 'token-de-sistema',
      expiresAt: null,
    })
    expect(urls().every((u) => u.startsWith('https://graph.facebook.com/v27.0/'))).toBe(true)
    expect(urls().some((u) => u.includes('/oauth/access_token'))).toBe(false)
  })

  it.each([
    ['anulado', { is_valid: false, type: 'SYSTEM_USER', expires_at: 0 }],
    ['de una persona', { is_valid: true, type: 'USER', expires_at: enDias(60) }],
  ])('rechaza un token %s', async (_caso, token) => {
    meta(token)
    const res = await conectar(pedido('secreto-interno', { systemUserToken: 'token-de-sistema' }))
    expect(res.status).toBe(500)
    expect(mocks.saveInstagramToken).not.toHaveBeenCalled()
  })

  it.each([{}, { systemUserToken: 'token-de-sistema', userAccessToken: 'token-de-usuario' }])(
    'exige exactamente un token',
    async (cuerpo) => {
      expect((await conectar(pedido('secreto-interno', cuerpo))).status).toBe(400)
    },
  )

  it.each([
    [true, 200],
    [false, 500],
  ])('la tarea horaria no lo renueva y comprueba que siga vigente (%s)', async (vigente, status) => {
    meta({ is_valid: vigente, type: 'SYSTEM_USER', expires_at: 0 })
    mocks.leerInstagramToken.mockResolvedValue({ userAccessToken: 'token-de-sistema', expiresAt: null })
    expect((await refrescarToken(pedido('secreto-worker'))).status).toBe(status)
    expect(mocks.saveInstagramToken).not.toHaveBeenCalled()
  })

  it.each([
    ['SYSTEM_USER', true],
    ['USER', false],
  ])('renueva un token %s que está por vencer', async (type, pide60Dias) => {
    meta({ is_valid: true, type, expires_at: enDias(3) })
    mocks.leerInstagramToken.mockResolvedValue({
      userAccessToken: 'token-viejo',
      expiresAt: new Date(enDias(3) * 1000).toISOString(),
    })
    expect((await refrescarToken(pedido('secreto-worker'))).status).toBe(200)
    expect(mocks.saveInstagramToken).toHaveBeenCalledOnce()
    const canje = urls().find((u) => u.includes('/oauth/access_token'))
    expect(canje?.includes('set_token_expires_in_60_days=true')).toBe(pide60Dias)
  })

  it('si la base no responde, falla en vez de decir que no hay cuenta', async () => {
    mocks.leerInstagramToken.mockRejectedValue(new Error('caida'))
    expect((await refrescarToken(pedido('secreto-worker'))).status).toBe(500)
  })
})
