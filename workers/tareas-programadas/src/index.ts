/**
 * Tareas programadas de Tu Lugar en Galicia (Cloudflare Cron Triggers).
 * Despliegue, secretos y avisos: ver ../README.md
 */
import { ejecutarTarea, type Env } from './tareas'

const worker = {
  async scheduled(evento: { cron: string }, env: Env): Promise<void> {
    await ejecutarTarea(evento.cron, env)
  },
}

export default worker
