import NextAuth from 'next-auth'
import Credentials from 'next-auth/providers/credentials'
import {
  segundosDeBloqueo,
  registrarFalloDeLogin,
  limpiarFallosDeLogin,
} from '@/lib/admin/loginAttempts'
import {
  esHashBcrypt,
  normalizarEmail,
  normalizarHash,
  passwordCoincide,
} from '@/lib/admin/credencialesAdmin'

// Sesión de admin: 12 horas. Es un panel interno de un solo usuario (Silvana),
// no hace falta la duración larga de un producto consumer.
const SESSION_MAX_AGE_SECONDS = 12 * 60 * 60

export const { handlers, signIn, signOut, auth } = NextAuth({
  // Vercel expone el deploy en varias URLs (producción + previews) — Auth.js
  // ya detecta VERCEL=1 y confía en el host automáticamente, pero lo dejamos
  // explícito para que también funcione en despliegues previos/manuales.
  trustHost: true,
  session: {
    strategy: 'jwt',
    maxAge: SESSION_MAX_AGE_SECONDS,
  },
  pages: {
    signIn: '/admin/login',
  },
  providers: [
    Credentials({
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Contraseña', type: 'password' },
      },
      async authorize(credentials) {
        const adminEmail = normalizarEmail(process.env.ADMIN_EMAIL ?? '')
        const adminPasswordHash = normalizarHash(process.env.ADMIN_PASSWORD_HASH ?? '')

        // Fail-closed: si las variables de entorno no están configuradas,
        // no se autentica a nadie.
        if (!adminEmail || !adminPasswordHash) {
          console.error('[auth] FALLO: env faltante (ADMIN_EMAIL o ADMIN_PASSWORD_HASH)')
          return null
        }
        // Un hash mal copiado nunca coincide y se confunde con una contraseña incorrecta.
        if (!esHashBcrypt(adminPasswordHash)) {
          console.error('[auth] FALLO: ADMIN_PASSWORD_HASH no tiene formato bcrypt')
          return null
        }

        const emailRecibido = credentials?.email
        const password = credentials?.password
        if (typeof emailRecibido !== 'string' || typeof password !== 'string') return null
        const email = normalizarEmail(emailRecibido)
        if (email !== adminEmail) return null

        // Límite de intentos por CUENTA, además del rate limit por IP del route handler.
        // El de arriba se diluye con un ataque distribuido; este no, porque no depende de
        // ningún valor derivado de la red. Ver lib/admin/loginAttempts.ts.
        //
        // Fail-closed a propósito: si el contador no está disponible no se autentica a
        // nadie, igual que el route handler cuando faltan las variables de Upstash (A03).
        // Tampoco se distingue el motivo hacia afuera — bloqueado y contraseña incorrecta
        // devuelven lo mismo, para no confirmarle a un atacante que dio con la cuenta.
        try {
          const espera = await segundosDeBloqueo(email)
          if (espera > 0) {
            console.warn('[auth] cuenta bloqueada por intentos fallidos', { segundos: espera })
            return null
          }

          const isValid = await passwordCoincide(password, adminPasswordHash)
          if (!isValid) {
            await registrarFalloDeLogin(email)
            return null
          }

          await limpiarFallosDeLogin(email)
        } catch {
          console.error('[auth] FALLO: no se pudo consultar Upstash (fail-closed)')
          return null
        }

        return { id: 'admin', email: adminEmail }
      },
    }),
  ],
})
