# CLAUDE.md — Reglas del proyecto "Tu Lugar en Galicia"

> Este archivo lo lee Claude Code automáticamente al iniciar cualquier sesión en este repo.
> Define el proyecto, el stack bloqueado, qué agente puede tocar qué, y las reglas para que
> los agentes NO se pisen entre sí. **Leer esto y `/docs/roadmap.md` antes de actuar.**

---

## 1. Qué es este proyecto

Web de **Tu Lugar en Galicia**: el primer servicio de relocation especializado en Galicia
(fundadora: Silvana Lorenzo). El sitio capta familias emigrantes —principalmente de
Latinoamérica— que necesitan alquiler antes de llegar, las cualifica y agenda videollamadas.

Contexto completo del negocio, marca, competencia y producto en:
- `/docs/roadmap.md` — fases y orden de ejecución
- `/docs/ARCHITECTURE.md` — stack y decisiones técnicas
- `/docs/PRD-fase-1.md` — requisitos de la fase actual
- `/docs/design-system.md` — identidad visual y componentes
- `/docs/gina-flujo.md` — flujo conversacional de Gina (fuente de verdad del cuestionario)
- `/docs/gina-barandas.md` — reglas de control del system prompt y arquitectura del widget de Gina
- `/docs/contexto-estrategico.md` — contexto de negocio, marca y competencia
- `/docs/gina-recursos-preparacion.md` — material de apoyo y recursos del asistente Gina
- `/docs/legal-terminos-privacidad.md` — fuente de la política de privacidad real (datos fiscales pendientes de completar)
- `/docs/servicios-y-vencimientos.md` — qué se apaga, se borra o vence en cada servicio, y cómo evitarlo
- `/docs/login-admin.md` — qué hacer si no se puede entrar a `/admin`
- `/docs/comunidad-de-acogida.md` — 🟢 **Implementado y verificado end-to-end (2026-07-10)**. Mapa de comunidad (Fase 5): registro → geocoding → upsert en Supabase → mapa con clustering → tooltip condicional → mensaje privado por email, probado con datos reales contra la infraestructura real y confirmado funcionando (incluye entrega de email confirmada por Resend). Corregidos 4 bugs reales encontrados en la verificación (detalle en el doc §8.3). Desplegado y verificado también en producción (`docs/arranque.md` §5.22). Pendiente: revisión RGPD de `Legal Compliance Checker` antes de anunciar la sección públicamente.

---

## 2. Stack BLOQUEADO (no proponer alternativas sin un ADR)

- **Framework:** Next.js (App Router) + TypeScript + Tailwind CSS
- **Deploy:** Vercel (auto-deploy desde GitHub `main`)
- **DNS / SSL / CDN / cron del scraper:** Cloudflare (free)
- **Leads / CRM:** **Supabase/Postgres** (tabla `leads`) — migrado desde Airtable el 2026-07-12,
  ver `docs/crm-supabase-fase0.md`. El proyecto ya no usa Airtable en ningún código: el puente de
  Comunidad (`lib/comunidad/airtable.ts`) también se eliminó, el 2026-07-16 (Fase 5 de retiro de
  Airtable, ver `docs/crm-supabase-fase0.md` §3).
- **IA (Gina):** **ninguna**. Gina es un motor de reglas (`lib/gina/flowEngine.ts` + `lib/gina/flow.json`).
  Se descartó usar un modelo de IA para que nunca invente una respuesta sobre visados o documentación
  (ADR-008, 2026-07-16). Sumar una IA requiere un ADR nuevo.
- **Base de datos:** Supabase/Postgres — en producción desde la migración de leads (2026-07-12) y
  desde Comunidad (Fase 5, ver más abajo). La idea original de "sin base de datos hasta Fase 5"
  quedó superada por la decisión de negocio de abandonar Airtable por completo.
- **Agenda:** Cal.com embebido — **Pagos:** Stripe (Fase 6)
- **Comunidad (Fase 5):** **Supabase** — dependencia sumada al stack (`@supabase/supabase-js`,
  `leaflet`, `react-leaflet`, `leaflet.markercluster`), implementada y verificada end-to-end
  según `/docs/comunidad-de-acogida.md` (2026-07-10), y en producción el 2026-08-11
  (`docs/arranque.md` §5.22).

> ⛔ **No usar PHP / Laravel / Livewire / Filament.** Vercel es nativo de JS/Next.js.
> Si un agente sugiere PHP, está mal asignado.

---

## 3. El escuadrón (usar SOLO estos agentes)

La colección instalada tiene +200 agentes genéricos. En este repo se usan únicamente:

| Rol | Agente | Carril (carpetas que puede tocar) |
|---|---|---|
| Coordinador (UNO solo) | `Agents Orchestrator` | ninguno (reparte tareas, no escribe código) |
| Producto | `Product Manager` | `/docs` |
| Priorización | `Sprint Prioritizer` | `/docs` |
| Arquitectura | `Software Architect` | `/docs` (ADR), config raíz |
| API / datos | `Backend Architect` | `/app/api`, `/lib` |
| Base de datos (Fase 5) | `Database Optimizer` | `/lib/db`, migraciones |
| Marca | `Brand Guardian` | `/docs/design-system.md` |
| Diseño UI | `UI Designer` | `/docs/design-system.md`, `tailwind.config.ts`, `app/globals.css` (solo tokens) |
| Animación/interacción | `Motion Designer` | solo props de animación en componentes ya construidos (`variants`, `transition`, `className` `animate-*`, `ScrollTrigger`) — nunca estructura, lógica de negocio ni fetching |
| Builder principal | `Frontend Developer` | `/app`, `/components` (excepto `/app/api`) |
| IA | `AI Engineer` | `/app/api/gina`, `/lib/ai` |
| Scraping | `Data Engineer` | `/workers/scraper` |
| Infra / deploy | `DevOps Automator` | `vercel.json`, `/.github`, config raíz, Cloudflare |
| Git | `Git Workflow Master` | define convención de ramas (no toca features) |
| SEO | `SEO Specialist` | `app/sitemap.ts`, `app/robots.ts`, `/lib/seo`, metadata |
| Contenido | `Content Creator` | `/content` |
| Seguridad | `Security Engineer` | solo revisa — no tiene carril propio |
| Legal / RGPD | `Legal Compliance Checker` | solo revisa — no tiene carril propio |
| Calidad (puerta) | `Code Reviewer`, `Reality Checker`, `Accessibility Auditor`, `Performance Benchmarker` | solo revisan — no escriben features |

> ⛔ **NO usar a la vez** (se solapan): `Studio Producer`, `Project Shepherd`,
> `Studio Operations`, `Senior Project Manager` — su rol lo cubre `Agents Orchestrator`.
> ⛔ **NO usar** `Senior Developer` (es Laravel/PHP) ni `Rapid Prototyper` para producción.

---

## 4. Las 7 reglas anti-superposición

1. **Un solo coordinador.** Manda `Agents Orchestrator` o manda el humano. Nunca dos.
2. **Una responsabilidad por invocación.** Un agente = una tarea = un entregable. Luego para.
3. **Carriles de propiedad.** Cada agente escribe SOLO en las carpetas de su carril (tabla §3).
   Si una tarea necesita tocar dos carriles, se divide en dos tareas para dos agentes.
4. **Relevo por artefacto.** La salida de un agente es la entrada del siguiente (un archivo en
   `/docs` o código ya fusionado). El archivo es el "testigo de la carrera".
5. **Una rama por tarea.** `feature/<fase>-<tarea-corta>`. El `Code Reviewer` revisa antes de
   fusionar a `main`. El merge detecta cualquier choque antes de romper nada.
6. **Definición de hecho.** Ninguna tarea termina sin cumplir sus criterios (ver PRD de la fase).
7. **`Reality Checker` cierra cada fase.** No se avanza de fase sin su certificación.

---

## 5. Cómo invocar a un agente (fórmula fija)

> "Activá el **[agente]**, hacé **[una tarea concreta]**, según **`/docs/[archivo]`**,
> tocando solo **`/[carpeta del carril]`**. Cuando termines, resumí qué cambiaste y para."

Ejemplo real:
> "Activá el **Frontend Developer**, construí la página de Vigo, según `/docs/PRD-fase-1.md`
> y `/docs/design-system.md`, tocando solo `app/ciudades/vigo` y componentes ya existentes
> en `/components`. Cuando termines, resumí qué cambiaste y para."

---

## 6. Convenciones de código

- Componentes en TypeScript (`.tsx`), nombres en inglés, copy de cara al usuario en español.
- Estilos solo con clases de Tailwind y los tokens de `/docs/design-system.md`. Nada de CSS suelto.
- Commits: Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`).
- Variables de entorno (claves) nunca en el código ni en el cliente: solo en `.env.local` y
  en las variables de entorno de Vercel.

### 6.1. Voz de marca

Todo texto publicado: aplicar skill `voz-tu-lugar-en-galicia`. Cliente = **"tú" neutro**. Nunca "vos" con el cliente.

- Idioma del sitio: español (futuro: + portugués + inglés en Fase 6).

---

## 7. Privacidad y RGPD (obligatorio, estás en la UE)

- Todo formulario que capta datos requiere consentimiento explícito y enlace a política de privacidad.
- El mapa de familias (Fase 5) solo muestra a quien dio permiso explícito; nunca calle ni número exacto.
- El scraping de supermercados (Fase 3) debe revisar términos de uso de cada sitio antes de activarse.
- Ante cualquier duda de datos personales, invocar al `Legal Compliance Checker`.

---

## 8. Inicio de sesión

Al abrir cada sesión, el hook `SessionStart` inyecta automáticamente el estado de `docs/` y la memoria.
Ante ese mensaje `[inicio-sesion]`: invocar `anthropic-skills:consolidate-memory` y reportar en ≤3 líneas qué cambió.

---

## 9. Auditoría permanente (2026-06-28)

El 2026-06-28 se realizó la primera auditoría total del proyecto (código, seguridad, RGPD, WCAG, env vars, Airtable, Lighthouse). Las incidencias críticas identificadas y sus estados:

### Pendientes de corrección (abrir issue por cada uno antes de siguiente deploy):

| ID | Severidad | Descripción | Archivo |
|---|---|---|---|
| A01 | ✅ Resuelto | `/api/plan/[recordId]/pdf` — auth implementada con `verifyAdminToken` (token HMAC-SHA256 en query param) | `app/api/plan/[recordId]/pdf/route.ts` |
| A02 | ✅ Resuelto | Logs de error saneados en 5 puntos (calcom webhook ×3, gina retry ×1) — se reemplazó el volcado de `err`/body crudo por status HTTP + timestamp + recordId, para que ningún log pueda arrastrar el email del cliente vía mensajes de error de Airtable/Resend (sesión 2026-07-04) | `app/api/webhooks/calcom/route.ts`, `app/api/gina/route.ts` |
| A03 | ✅ Resuelto (parcial) | Rate limiting con Upstash por IP: 230 peticiones cada 10 min (46 por conversación × 5). **Si faltan las env vars, fail-closed:** responde 503. **Si las env vars están pero Upstash falla, fail-open** desde `4b2711f` (2026-10-22): registra el error y deja pasar la solicitud, así que Gina sigue funcionando **sin límite** hasta que Upstash vuelva. Decisión deliberada para que una caída de Redis no deje a los usuarios sin servicio; verificado en local el 2026-12-31 con el host de Upstash caído. Desde la auditoría del 2026-12-31 hay además topes por correo de destino y por IP para lo que guarda o envía algo (`lib/seguridad/topes.ts`), con el mismo comportamiento | `app/api/gina/route.ts` |
| A04 | 🔴 Crítico | Política de Privacidad con TODO sin completar en producción | `app/politica-de-privacidad/page.tsx` |
| A05 | ✅ Resuelto (parcial) | CSP implementada en `middleware.ts` con un nonce por solicitud y un solo hash SHA-256, el del script del tema, en `script-src` (sin `unsafe-inline`). `style-src` mantiene `unsafe-inline` porque el proyecto usa `style={{}}` inline de forma masiva — decisión documentada en el propio archivo (mismo tema que A3 de la auditoría 2026-07-04) | `middleware.ts` |
| A06 | ✅ Resuelto | HSTS ya configurado (`Strict-Transport-Security: max-age=63072000; includeSubDomains` para todas las rutas) | `vercel.json:32-35` |
| A07 | ✅ Resuelto | `consentimientoRGPD` se lee de `sesion.respuestas['rgpd'] === 'acepto'`, respuesta real de un paso de opt-in del usuario en `flow.json`. Desde el 2026-12-31, "ver política" vuelve a la pregunta del consentimiento y el servidor no guarda nada si falta | `app/api/gina/route.ts`, `lib/gina/flow.json` |
| A08 | ✅ Resuelto | WhatsApp ya no existe (reemplazado por formulario de contacto en toda la web, commit `a19e4a7`). La URL de Cal.com ya no es placeholder: `CALCOM_URL = "https://cal.com/tu-lugar-en-galicia/reunion"`, verificada el 2026-08-01 con HTTP 200 y `<title>` "Reunión \| Tu Lugar en Galicia \| Cal.com" (control: una ruta inventada del mismo perfil da 404, así que el 200 significa algo) | `lib/config/site.ts:3` |
| A09 | 🟢 Aceptado | Evaluado en sesión 2026-07-04: riesgo residual bajo (destinatario único conocido, `no-referrer` activo en rutas admin, TTL ya en 24h desde A15, sin analytics de terceros instalado). Se decidió no tocar el esquema de tokens — ver razonamiento completo en `docs/arranque.md` | `lib/admin/tokens.ts` |
| A11 | ✅ Resuelto | `UPSTASH_REDIS_REST_URL` y `UPSTASH_REDIS_REST_TOKEN` añadidas al example el 2026-08-01. Hoy **15** endpoints dependen de ellas (verificado en el código el 2026-12-31). **Si faltan las env vars, los 15 son fail-closed** (503). **Si están pero Upstash falla:** (a) *fail-closed*, solo el login de admin (`auth/[...nextauth]`), que responde 503 también ante timeout; (b) *rate limit fail-open* en 13: `gina`, `contacto`, `lead`, `plan/[recordId]/pdf`, `admin/habilitar-agenda/[recordId]` y los 8 de `comunidad/`; (c) `admin/salud` no tiene rate limit y responde 503 nombrando a `upstash` en `fallas`. Aparte, `admin/resumen-diario` anota ahí su última ejecución, pero funciona igual si Upstash falla. Los topes de `lib/seguridad/topes.ts` siguen la misma regla: 503 sin las variables, dejan pasar si Upstash falla. Ojo: 6 de los 8 de Comunidad (`registro`, `confirmar`, `mensaje`, `mensaje/confirmar`, `gestionar/solicitar`, `gestionar/aplicar`) además guardan o leen sus enlaces firmados en Redis, así que pasan el rate limit pero no completan la operación; `foto` y `[id]/contacto` sí funcionan | `.env.local.example`, `app/api/**` |
| A12 | ✅ Resuelto | `OPENWEATHER_API_KEY` ya se había eliminado. `CALCOM_API_KEY` eliminada del example el 2026-08-01 tras confirmar por grep que no aparece en ningún `.ts/.tsx/.js/.jsx` | `.env.local.example` |
| A13 | 🟢 Aceptado | Ya no hay ningún embed de terceros (Windy u otro): el componente es un placeholder estático "Próximamente" sin autorización legal pendiente — comentario del archivo actualizado al estado real en commit `4b54856`. Pendiente real: decisión de producto sobre qué cámara mostrar | `components/ciudad/VistaEnVivo.tsx` |
| A14 | 🟡 Medio | Imágenes placeholder en producción (Testimonios, Silvana, MuroLlaves) | múltiples |
| A15 | ✅ Resuelto | TTL token admin reducido de 72h a 24h para acción de alta sensibilidad | `lib/admin/tokens.ts:3` |

### Reglas de auditoría para sesiones futuras:
- Ante cualquier endpoint nuevo: verificar auth, rate limiting y que no devuelva más PII de lo necesario.
- Ante cualquier log nuevo: nunca loguear emails, nombres ni datos personales — usar hash/ID.
- El `Security Engineer` debe revisar todos los cambios en `/app/api/admin/` antes de merge.
- La `Política de Privacidad` debe estar completa (sin TodoBlock) antes del lanzamiento público.

### Auditoría integral (2026-12-31)

Informe, arreglos y pendientes: `docs/auditoria-integral-2026-12-31.md`. Cubrió las **33 rutas** de `app/api`
(`find app/api -name route.ts`), incluidas las 22 que nunca se habían auditado y `auth/[...nextauth]`. Se
borró `admin/expirar-codigos`: nadie la llamaba, y el vencimiento de los códigos ahora se calcula por fecha
en `lib/admin/agenda.ts`.

- **Origen:** usar `esMismoOrigen()` (`lib/seguridad/origen.ts`) en toda ruta nueva que reciba un
  formulario. No volver a copiar una lista de dominios.
- **Si manda un correo a una dirección sin verificar:** sumar un tope en `lib/seguridad/topes.ts`.

### Auditoría de seguridad — Fase 1 (2026-07-04)

> Foto histórica. Lo que esta sección da por "sin auditar" se revisó el 2026-12-31.

Auditoría completa de los 11 endpoints `/api/*` **que existían en esa fecha**: secretos, auth/autorización, validación de inputs, rate limiting, CORS/headers, dependencias, webhooks, manejo de errores.

> ⚠️ **Corregido el 2026-08-16 — la corrección del 2026-08-11 arregló el conteo pero introdujo
> un error de clasificación.** Decía que las restantes eran "todo el CRM de admin, todo Comunidad,
> y los endpoints de Instagram". **"Todo el CRM de admin" es falso:** 4 rutas de `admin/` sí se
> auditaron ese día, y una de ellas —`admin/recordatorio-silvana`— figura corregida en el hallazgo
> **C2 de la tabla que está tres párrafos más abajo**. La etiqueta contradecía a su propia tabla.
>
> Números verificados el 2026-08-16 contra el árbol real (`git ls-tree` sobre `3b840b8`, último
> commit del 2026-07-04), no contra etiquetas: **33 rutas hoy · 11 auditadas · 22 sin auditar**.
> Cero borrados en `app/api` desde el 2026-07-04 (`git log --diff-filter=D`), así que las 11
> auditadas siguen existiendo todas. El salto de 21 a 22 es una sola ruta: `comunidad/foto`,
> agregada en `d09c017` el 2026-08-12.
>
> ⚠️ Un conteo se pudre solo. Las listas de abajo no — usar esas, y si se re-verifica, dejar
> asentado el comando y la fecha.

**Las 11 auditadas el 2026-07-04** (era el árbol completo de `app/api` ese día):

`admin/expirar-codigos` · `admin/habilitar-agenda/[recordId]` · `admin/recordatorio-silvana` ·
`admin/resumen-diario` · `clima/[ciudad]` · `contacto` · `gina` · `lead` · `marcador` ·
`plan/[recordId]/pdf` · `webhooks/calcom`

**Las 22 sin auditar** (todas creadas después de esa fecha):

| Grupo | n | Rutas |
|---|---|---|
| CRM admin (post-auditoría) | 8 | `admin/campos-custom`, `admin/leads/[id]`, `admin/leads/[id]/campos-custom`, `admin/leads/[id]/etapa`, `admin/leads/[id]/notas`, `admin/leads/[id]/notas/[notaId]`, `admin/pipeline/etapas`, `admin/pipeline/etapas/[id]` |
| Comunidad | 8 | `comunidad/registro`, `comunidad/confirmar`, `comunidad/foto`, `comunidad/[id]/contacto`, `comunidad/mensaje`, `comunidad/mensaje/confirmar`, `comunidad/gestionar/aplicar`, `comunidad/gestionar/solicitar` |
| Instagram | 5 | `admin/instagram/autorizar`, `admin/instagram/callback`, `admin/instagram/conectar`, `admin/instagram/refrescar-token`, `instagram/posts` |
| **Auth** | 1 | **`auth/[...nextauth]`** — no entraba en ninguno de los tres grupos que listaba la versión anterior de esta nota, y es la autenticación de todo `/admin`. Ver M4 sobre el *fail-open* de `next-auth` ya parcheado en `bc67141` |

> ✅ **`auth/[...nextauth]` revisada el 2026-12-31**, junto con las otras 21: sin problemas graves. Tiene
> límite por IP, bloqueo por cuenta (`lib/admin/loginAttempts.ts`) y responde 503 si Upstash falla.

| ID | Severidad | Estado |
|---|---|---|
| C1 | 🔴 Crítico | ✅ Resuelto — IDOR en `/api/gina`: el cliente controlaba `sesion.airtableRecordId` sin verificación, permitiendo sobrescribir el lead de otra persona. Fix: firma HMAC del recordId (`generateAdminToken`/`verifyAdminToken`), verificada en cada request (commit `b8a2327`) |
| C2 | 🔴 Crítico | ✅ Resuelto — HTML sin escapar en templates de mail (`buildContactoEmail`, `buildAgendaEmail`, `buildConfirmacionEmail` de Cal.com). Fix: `escapeHtml()` en `lib/admin/email.ts` (commit `c960296`). El caso que había quedado pendiente (`recordatorio-silvana/route.ts` interpolaba `plataforma` sin escape) también fue corregido — ya usa `escapeHtml()` |
| A1-A4 | 🟠 Alto | A1 (rate limit `/api/contacto`), A2 (rate limit fail-open en `/api/lead`) y A4 (límite de tamaño en respuestas array de Gina) resueltos en `c873534`. Pendiente: A3 — CSP con `unsafe-inline` en `style-src` (ver A05 de la tabla de arriba). Detalle en `docs/arranque.md` |
| M1-M4 | 🟡 Medio | M1 (rate limit en endpoints de token admin), M2 (conflicto de precedencia del header Referrer-Policy) y M3 (mensajes de error internos expuestos en `/api/gina`) resueltos en `4b54856`. **M4 al 2026-12-31: cero vulnerabilidades en lo que se publica.** Quedan moderadas, todas en herramientas de desarrollo (Storybook), que piden un cambio de versión mayor. **Histórico, 2026-07-31 — la descripción anterior ("2 moderadas, tooling de build no servido al usuario") había quedado obsoleta:** el gate pre-merge encontró **13 vulnerabilidades, 2 críticas y 6 altas**, entre ellas el *fail-open* de `next-auth` (pegaba en `/admin/**`) y el bypass de middleware de `next` (anulaba de un golpe la protección de `/admin` y la CSP, que viven en el mismo archivo). Parcheado en `bc67141` (`next` 16.2.12, `next-auth` beta.32) → **0 críticas**. Quedaban **3 altas** (`postcss@8.4.31` y `sharp@0.34.5` que `next` empaqueta dentro de `node_modules/next/node_modules/`; las de nivel superior sí están parcheadas) **sin fix publicado** — npm propone bajar a `next@9.3.3`, siete majors atrás, así que depende de un release de Vercel; y **3 moderadas** (`@storybook/addon-mcp`, `valibot`) en devDependencies que no se sirven al usuario | `docs/arranque.md` |

### Auditoría UX/UI completa (2026-07-04)

Recorrido de las 17 páginas públicas (contraste medido, no estimado; claro y oscuro). Hallazgo más grave: **texto invisible en 28 archivos** por una sintaxis de Tailwind v4 rota (`text-[var(--color-*)]` no genera regla CSS) — ya resuelto en 3 commits por severidad (`2d08a6e`, `b43640b`, `e1ebaff`). Hallazgo pendiente de decisión de producto: **divergencia tipográfica en titulares** — `docs/design-system.md` especifica Fraunces para titulares editoriales, pero el código real usa Cormorant Garamond (`app/layout.tsx`). La tercera familia no documentada (Mulish) que existía en 20+ archivos ya fue consolidada en Plus Jakarta Sans —hoy documentada como `--font-ui`— en el commit `153960d`. Detalle completo en `docs/arranque.md`.

### Auditoría diseño/UX de las 6 páginas (2026-07-31)

6 páginas (`/`, `/ciudades`, `/comunidad`, `/sobre-silvana`, `/apps-utiles`, `/faq`) × 3 anchos (375/768/1512) × 2 temas = **36 mediciones** sobre el DOM real. `/como-funciona` quedó fuera del lote.

**Sin un solo hallazgo:** desborde horizontal, fuentes por debajo de 12px, jerarquía de encabezados (un `h1` por página en todas), `img` sin `alt`, errores de consola.

**Corregido en esta auditoría:** contraste del acento como color de texto en Inicio — `CTAFinal` 2,19→4,52:1 y el monograma de `Testimonios` 3,70→7,35:1 (commit `d046455`); y las 6 superficies del acento en la capa chrome, 3,44→7,35:1 (commit `4d95b74`).

| ID | Severidad | Descripción | Archivo |
|---|---|---|---|
| U01 | 🟡 Medio | Botones "Editar" del historial de Gina: **38×19px**, por debajo del mínimo de 24×24 de WCAG 2.2 AA (2.5.8). Van apilados, así que tampoco los salva la excepción de espaciado. No son inline en una frase, así que no aplica esa otra excepción. **Anotado, sin corregir por decisión del usuario (2026-07-31).** | `components/gina/GinaMessages.tsx:140` |
| U02 | 🟢 Decisión de producto | Tarjetas de `/ciudades`: título y descripción en blanco sobre foto. Hay scrim, pero la descripción cae sobre la zona clara del agua y queda marginal. **No es medible numéricamente** (el fondo es una fotografía distinta por ciudad) — se resuelve reforzando el degradado o acotando el texto a la franja oscura. Pendiente de decisión de diseño. | `app/ciudades/page.tsx` |

> ⚠️ **Antes de repetir esta auditoría, leer `DESIGN.md` §14.** De 12 hallazgos numéricos brutos, **7 eran falsos positivos del método de medición**, no defectos del sitio. Las dos causas (poda de `--color-*` por Tailwind v4, y medir el tema oscuro togglear la clase en vez de cargarla) están documentadas ahí con la forma correcta de medir. Ojo que la poda de §14.1 es un problema **distinto** del `text-[var(--color-*)]` de la auditoría de 2026-07-04 de arriba, aunque los dos vengan de Tailwind v4.

### Decisión de arquitectura — nonce de CSP vs. cacheo estático (2026-07-31)

**No es un bug. Es un trade-off consciente, y conviene conocerlo antes de "optimizar" performance.**

`app/layout.tsx:101` hace `await headers()` para leer el `x-nonce` que inyecta `middleware.ts`. Leer headers **fuerza render dinámico en todas las páginas**: el build las marca `ƒ (Dynamic) server-rendered on demand` y el documento sale con `Cache-Control: private, no-cache, no-store, max-age=0, must-revalidate`. Consecuencias medidas: sin caché de CDN para el HTML, **bf-cache deshabilitado** (Lighthouse lo reporta explícitamente) y cada visita re-renderizada en servidor — incluso `/aviso-legal`, que es texto estático.

**Es el techo real del score de performance**, clavado en **77** (rango 73–78 en las 19 rutas). Lo demás está sano y medido: FCP 0,9 s, **CLS 0,0000**, **TBT 0 ms**, toda la red termina en 365 ms. En la auditoría se sospechó de las animaciones infinitas y **se descartó empíricamente**: se les agregó pausa fuera de viewport y el score no se movió ni un punto.

Un nonce por request y HTML estático son **mutuamente excluyentes**. Si algún día el score pasa a ser un objetivo, la palanca es esta, y la discusión es *seguridad vs. caché* — no una optimización de paso. Alternativa a evaluar en ese caso: CSP por hashes sin nonce (permite estático, pero obliga a recalcular hashes ante cada cambio de script inline, que es lo que §14.1 ya documenta como frágil).

### Gate pre-merge a `main` (2026-07-31) — qué se encontró y qué se descartó

Auditoría completa del repo antes de mergear `design/radical-explore` (39 commits). Herramientas: `tsc`, `eslint`, `next build`, `npm audit`, Unlighthouse sobre 19 rutas contra **build de producción**, y axe vía Lighthouse. Veredicto: mergeable tras parchear dependencias. Mergeado en `f1826a9`.

**Estado sano y medido, para no volver a auditarlo desde cero:** `tsc` 0 · `eslint` 0 · `build` exit 0 · **cero `any`** en las 200 fuentes `.ts/.tsx` · cero `console.log` en `app`/`components`/`lib` · **SEO 100/100** y **Best Practices 100/100** en las 19 rutas · metadata en las 20 páginas públicas · canonical **hoy sí en 20 de 20**, pero ojo: cuando se escribió esta línea eran 13 de 20 y la afirmación era falsa — se completó el 2026-08-09 (SEO-03, `docs/arranque.md` §5.5) · **a11y 100/100** (tras corregir A1) · CLS 0,0000 y TBT 0 ms.

**Lo que se corrigió:** las 2 vulnerabilidades críticas (`bc67141`), el `aria-hidden` con descendiente enfocable de `CiudadLayout.tsx` que bajaba las 5 páginas de ciudad a 96, la fuente única de `pasos.ts` que había quedado huérfana, y limpieza de código muerto (`c30dddf`).

#### Descartes — cinco cosas que PARECÍAN hallazgos y no lo eran

Vale más que la lista de hallazgos: son las trampas en las que volvería a caer quien repita esto.

1. **"Sitemap appears to be missing"** (aviso de Unlighthouse) — falso. `robots.txt` apunta correctamente a `https://tulugarengalicia.com/sitemap.xml` y el escaneo corría contra `localhost`. Ambos responden 200. Config de producción correcta.
2. **`lib/gsap/index.ts` "sin importar"** — falso. Se importa como directorio (`from "@/lib/gsap"`); el detector buscaba el nombre de archivo. **Cualquier barrido de huérfanos tiene que contemplar imports de directorio.**
3. **32 tokens `--color-*` "rotos en runtime"** — falso. Tailwind v4 los poda (ver `DESIGN.md` §14.1), pero **ningún componente los consume**: son declaraciones muertas, no rotura. Son 31 defaults de shadcn más `--color-laton-invertido`.
4. **Los 4 checkboxes de `/comunidad` bajo 24×24** — falso. Se midió el `<input>` (16×16) en vez del `<label>`, que es el objetivo real de click: 672×24 los tres de actividad y 24×24 el de RGPD, que ya había arreglado `0f01b8f`. **Para WCAG 2.5.8 se mide el objetivo, no el control.**
5. **Las animaciones infinitas como causa del score 77** — falso, y se descartó midiendo: se les agregó pausa fuera de viewport y el score no se movió (77 → 77). Además **5 de las 6 ya respetaban `prefers-reduced-motion`**. La causa real es el nonce (ver subsección anterior).

Sumados a los 7 falsos positivos de la auditoría de diseño/UX del mismo día: **la mayoría de lo que reporta una herramienta automática sobre este repo no es un defecto.** Verificar antes de tocar.

#### Una regresión de copy que casi se publica

Al reconectar `lib/como-funciona/pasos.ts` como fuente única se descubrió que las dos copias **ya habían divergido** en el paso 01: `pasos.ts` decía *"te devolvemos un primer diagnóstico"* y el Stepper *"un Plan Estratégico"*. El Stepper era lo publicado, y su texto es el correcto — corresponde al envío automático del Plan Estratégico (`16d3657`). **Un reconectado mecánico habría revertido copy en producción sin que nadie lo notara.** Se conservó el texto del Stepper y se actualizó `pasos.ts`.

Moraleja para cualquier deduplicación futura: cuando dos copias de un dato llevan tiempo separadas, **primero comparar cuál está viva**, después unificar.

---

## Simplificación automática post-implementación

Después de cada feature o refactor significativo, invocar `/simplify` sobre los archivos modificados para:
- Eliminar código innecesario
- Reducir abstracciones prematuras
- Asegurar que cada línea justifica su existencia

Esto aplica automáticamente — sin que el usuario lo pida.

---

## 10. Orquestación permanente de recursos — Orquestador siempre activo

### Activación automática de herramientas
El orquestador está SIEMPRE activo. Antes de ejecutar cualquier tarea evaluar:

**Diseño y UI:**
- Leer `DESIGN.md` antes de crear o modificar cualquier componente visual
- Consultar `components/ui/` antes de crear componentes nuevos — reutilizar siempre
- Aplicar paleta mediterránea (sal, piedra, arena, tierra, dorado) — nunca inventar colores
- Verificar modo claro y oscuro en todo componente nuevo

**Agentes disponibles (~/.claude/agents/):**
- UI Designer, Brand Guardian → cualquier tarea visual o de componentes
- Frontend Developer → componentes React/Next.js
- Backend Architect → APIs, rutas, middleware
- Security Engineer → cualquier endpoint nuevo
- SEO Specialist → páginas nuevas o cambios de metadata
- Accessibility Auditor → verificación WCAG en componentes nuevos
- Code Reviewer → antes de commitear
- Reality Checker → verificación final antes de push

**Skills globales (~/.claude/skills/):**
- `search-first` → buscar antes de escribir cualquier código nuevo
- `security-review` → todo endpoint o dato sensible
- `verification-loop` → después de cada feature grande
- `eval-harness` → gates de calidad antes de commits
- `continuous-learning-v2` → extraer patrones al cerrar sesión
- `frontend-patterns` → componentes React/Next.js
- `backend-patterns` → APIs y rutas

**Skills de proyecto (.claude/skills/):**
- `voz-tu-lugar-en-galicia` → TODO el copy que se escribe — sin excepción
- `motion-tu-lugar-en-galicia` → toda animación/transición nueva (easing de marca, duraciones
  máximas, `prefers-reduced-motion` obligatorio, prohibido animar layout shift)

**Rules activas (~/.claude/rules/ecc/):**
- `common/security.md` → endpoints y datos
- `common/testing.md` → cobertura mínima
- `common/git-workflow.md` → commits y branches
- `typescript/patterns.md` → código TypeScript

**MCP servers del proyecto (`.mcp.json`, versionado, scope de proyecto):**
- `playwright` (`@playwright/mcp`, Microsoft, gratis) → `Accessibility Auditor`/`Reality Checker`
  verifican transiciones reales con capturas antes/después, no solo revisión de código estático.
- `chrome-devtools` (`chrome-devtools-mcp`, Google, gratis) → `Performance Benchmarker` mide
  CLS/INP en vivo tras cada animación nueva, en vez de depender solo de Lighthouse estático.
- `context7` (`@upstash/context7-mcp`, gratis, rate limit ampliable con API key) → todos los
  agentes consultan documentación actualizada de `motion`/gsap/shadcn en vez de memoria vieja.
- **Figma MCP (Dev Mode) NO está configurado** — requiere plan de Figma con asiento Dev o Full;
  preguntar antes de intentar conectarlo.

### Flujo obligatorio por tipo de tarea

**Feature nueva:**
search-first → plan → agentes especializados → DESIGN.md → voz skill → verification-loop → eval-harness → commit

**Componente visual:**
DESIGN.md → UI Designer + Brand Guardian → frontend-patterns → Accessibility Auditor → modo claro/oscuro → commit

**Endpoint o API:**
search-first → backend-patterns → security-review → Security Engineer → tsc → commit

**Copy o texto:**
voz-tu-lugar-en-galicia SIEMPRE → nunca escribir copy sin esta skill

**Commit:**
Code Reviewer → Reality Checker → tsc 0 → lint 0 → build exit 0 → push

---

## 11. Aviso de contexto — obligatorio al inicio de cada respuesta

Al inicio de cada respuesta, estimá el uso de contexto actual:

- Si supera el **70%**: incluí al inicio de la respuesta:
  `⚠️ CONTEXTO AL XX% — Recomendado abrir sesión nueva antes de continuar.`
- Si supera el **85%**: el aviso es **obligatorio** y va en negrita:
  **⚠️ CONTEXTO AL XX% — Abrí una sesión nueva antes de continuar.**

El porcentaje se calcula sobre la ventana de contexto del modelo activo.
