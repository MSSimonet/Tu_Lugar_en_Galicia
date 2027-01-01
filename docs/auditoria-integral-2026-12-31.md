# Auditoría integral — 2026-12-31

Se revisó todo el proyecto: las 33 rutas de la API, las 31 páginas (celular, tablet y computadora, en
claro y en oscuro), el panel, Gina, el Plan Estratégico en PDF, los correos, la agenda y los documentos.

**Resultado.** Los errores graves que dependían del código están corregidos y se publicaron el
2027-01-01 (rama `fix/auditoria-integral`, integrada en `main`). Lo que queda abierto necesita una
cuenta, un dato o una decisión (puntos 3 y 4), o es menor (punto 5).

## 1. Comprobaciones

| Control | Resultado |
|---|---|
| Tipos, reglas de código y compilación | Sin errores |
| Pruebas automáticas | 294, todas bien (al empezar había 141) |
| Recorridos en el navegador | Gina, diagnóstico, contacto, comunidad, agenda, login y panel: sin fallos |
| Accesibilidad (axe) | 0 problemas en 186 mediciones: 93 en claro y 93 en oscuro |
| Plan Estratégico | 56 planes distintos, 348 páginas: ningún título suelto ni página casi vacía |
| Librerías | 0 alertas en lo que se publica (había 3). Quedan 13 moderadas en herramientas de desarrollo |
| Peso de las páginas | `/como-funciona` pasó de 12,8 a 0,7 MB en computadora. Las demás bajaron entre un 10 % y un 40 % |

**Lo que no se probó:** los recorridos se hicieron en local, con copias simuladas de Supabase, Upstash,
Resend, Cal.com, AEMET y Google Sheets, para no tocar datos reales. Una reserva real y un correo real
quedan por comprobar.

## 2. Errores graves corregidos

### Privacidad y seguridad

| Qué pasaba | Ahora |
|---|---|
| En Gina, tocar "ver política" seguía la conversación sin aceptar el consentimiento | Vuelve a la pregunta, y el servidor no guarda nada sin consentimiento |
| El formulario de contacto anotaba "aceptó" sin comprobarlo | El servidor lo exige |
| Gina confiaba en la conversación que mandaba el navegador, que se puede alterar | El servidor la rearma y valida cada respuesta (`lib/gina/sesionSegura.ts`) |
| Solo había límite por IP: desde varias conexiones se podía llenar de correos la casilla de otra persona | Además hay un tope por destinatario (`lib/seguridad/topes.ts`) |
| En Comunidad, cambiar una foto aprobada publicaba la nueva sin revisarla | La foto nueva vuelve a quedar pendiente |
| Al darse de baja de Comunidad, la foto seguía guardada | Se borra primero la foto y después el perfil |
| Con el dominio propio y sin `NEXT_PUBLIC_SITE_URL` cargada, los formularios se habrían rechazado | `esMismoOrigen()` acepta el dominio desde el que se abrió la página |

### Funcionamiento

| Qué pasaba | Ahora |
|---|---|
| Quien decía que no a las preguntas extra de Gina leía "Acabamos de enviar tu Plan Estratégico", pero el plan nunca salía | Se envía. Si falla, el mensaje lo dice |
| Si Gina no podía guardar, la persona perdía sus respuestas | Puede reintentar, y tiene un enlace a contacto |
| El formulario de diagnóstico decía "Recibimos tu consulta" aunque no se hubiera guardado | Avisa del error y conserva lo escrito |
| Los códigos de agenda no vencían nunca: nadie llamaba a la tarea que los vencía | Vencen solos a los 7 días (`lib/admin/agenda.ts`) |
| Si alguien cambiaba o cancelaba su cita en Cal.com, el panel no se enteraba | Se actualiza y avisa a Silvana. Falta un paso en Cal.com (punto 3) |
| Un error de AEMET quedaba guardado 6 horas, y las páginas de ciudad seguían sin clima aunque AEMET ya respondiera | El error no se guarda. Si AEMET falla, se muestra la última predicción de menos de 24 horas |
| El viento mostrado era el de la primera hora del pronóstico, no el de la hora actual | Es el de la hora actual |
| En la portada, "3,5 semanas" se leía "4". Si la hoja de Google fallaba, aparecían ceros como dato real | Muestra 3,5. Sin dato muestra "—" |
| El plan de quien tramita la nacionalidad desde fuera de España tenía pasos que no le correspondían | Pasos propios. **Hay que validarlos** (punto 4) |

### Uso y diseño

| Qué pasaba | Ahora |
|---|---|
| En el celular, el menú no se podía desplazar y el muro de llaves atrapaba el dedo | Los dos se desplazan |
| No había páginas propias de error ni de "no encontrado" | Las hay, para la web y para el panel |
| Textos con poco contraste, botones sin nombre y campos sin etiqueta en la web y el panel | 0 problemas en las dos vistas |
| Los errores de los formularios quedaban lejos del botón | Aparecen junto al botón, y el foco va al primer campo con error |

### Textos, enlaces y archivos que cambiaron

Conviene darles una mirada:

- **Plan Estratégico:** las frases de los trámites 44 y 45 ya no afirman si el país tiene convenio de canje de licencias ("Si tu país tiene convenio…", "Si no lo tiene…"). El organismo de discapacidad ahora es "Consellería de Política Social e Igualdade".
- **Apps útiles:** cada app abre su propia tienda según el teléfono. Renfe apunta a la app nueva, porque la anterior deja de mostrar viajes el 25/01/2027. Pontevedra apunta a la web del Concello. Endesa y Naturgy son dos tarjetas separadas.
- **Muro de llaves:** las descripciones para lectores de pantalla tenían apellidos que no están en las fotos. Ahora dicen los nombres escritos en cada una.
- **Ruta borrada:** `app/api/admin/expirar-codigos`. Nadie la llamaba.
- **Reglas del proyecto:** se corrigieron `CLAUDE.md`, `DESIGN.md` y la regla 3 de la skill `motion-tu-lugar-en-galicia`.
- **Librerías:** `package-lock.json` actualizado. Storybook agregó `.storybook/storybook.lock`, que pide guardar en el repositorio.

## 3. Qué hay que hacer fuera del código

| # | Qué | Por qué |
|---|---|---|
| 1 | **Renovar la clave de AEMET, ya** | Es de junio de 2026 y AEMET rechaza las claves antiguas desde el 15/10/2026. Se pide gratis en <https://opendata.aemet.es> y se cambia en Vercel, en `AEMET_API_KEY`. Las nuevas duran 3 meses; desde 15 días antes avisan el resumen diario, a Silvana, y la alarma `aemet` |
| 2 | Abrir `scripts\robot.cmd` después de cambiar esa clave | Activa el aviso `aemet` y vuelve a publicar la web con la clave nueva |
| 3 | En Cal.com, marcar "Booking rescheduled" y "Booking cancelled" en el webhook | Sin eso, Cal.com no avisa de los cambios ni de las cancelaciones |
| 4 | Completar los datos legales de Silvana (A04) | Faltan en la política de privacidad. Además, los términos, el aviso legal y la política de cookies siguen "en construcción" |
| 5 | Comprar el dominio | `hola@tulugarengalicia.com` no existe, y los correos solo llegan a la cuenta dueña de Resend. Antes de apuntar el DNS: cargar `NEXT_PUBLIC_SITE_URL`. En Cloudflare, la nube tiene que quedar **gris**: con la naranja, los límites por IP bloquearían a personas reales |
| 6 | Hacer una reserva real y un plan real | Es lo único que no se pudo probar |
| 7 | Actualizar todos los meses la hoja de El Marcador | La portada dice "este mes" |
| 8 | Borrar `AUDIT_ADMIN_PASSWORD` de Vercel | Ningún código la usa |

## 4. Decisiones pendientes

**Comunidad**
- Nadie recibe un aviso cuando alguien sube una foto, y no hay pantalla para aprobarla.
- Las fotos de altas que nunca se confirmaron quedan guardadas. Falta decidir cuándo borrarlas.
- `/comunidad/mapa` es pública y está en el sitemap, pero los documentos dicen que solo la ve quien se registró.

**Contenido que tiene que ser cierto**
- Testimonios (Valentina Rojas, Martín y Lucía Ferreira, Diego Castillo) y cifras ("+200 familias", "57 en 2025", "4 años"). Ojo: Rojas, Ferreira y Castillo eran también los apellidos equivocados de las tres primeras fotos del muro.
- Las fotos de entregas de llaves necesitan el permiso de quienes aparecen. Esas fotos y la de Vigo llevan la marca de imagen hecha con IA.
- Los alquileres dicen "2025". La página de A Coruña la presenta como más cara que Vigo, pero su tabla es más barata. En Vigo, los barrios recomendados no coinciden con los de la lista.

**Para consultar con un abogado**
- Cobrar honorarios al inquilino (art. 20.1 de la LAU) y pedir garantías de 6 a 12 meses (art. 36.5 de la LAU).
- "No los compartimos con nadie", cuando los datos pasan por Supabase, Resend, Vercel y Cal.com.
- La política promete guardar los datos 5 años como máximo, pero nada los borra.

**Plan y Gina**
- Validar el texto del plan para quien tramita la nacionalidad desde fuera (trámites 46 y 47, `lib/plan/armador.ts`).
- "Nacionalidad en trámite" siempre califica bajo, aunque los ingresos sean altos (`lib/gina/scoring.ts`).
- En `/conocernos` se puede elegir "Me gustaría que me lo expliquen mejor", pero después hay que marcar "Entiendo que…".
- Si el correo del plan falla o se llega al tope de envíos, lo tiene que enviar una persona. No hay reintento automático ni se avisa a nadie: solo queda en los registros de Vercel.

## 5. Menores, sin corregir

**Panel y datos**
- Los listados leen hasta 1.000 leads (hoy hay 6).
- Mover una tarjeta del kanban solo se puede arrastrando: falta una alternativa.
- Los meses del dashboard se cortan en hora UTC. Algunas etiquetas miden 10 u 11 px.
- Seis rutas del panel responden 500, y no 400, si reciben un cuerpo `null`.
- Un código de agenda ya usado abre `/agenda` hasta que vence. El recordatorio de una cita puede salir dos veces.
- Si Cal.com repite un aviso, se repite el correo. El tiempo de respuesta del login permite deducir el correo del administrador.

**Comunidad**
- Alguien puede gastar los 5 envíos diarios del correo de otra persona y, por ese día, impedirle gestionar su perfil o darse de baja.
- Si alguien se registra con la foto pública de otra persona, esa foto no se borra cuando la dueña se da de baja. La comprobación evita algo peor: que cualquiera pueda borrar fotos ajenas.

**Web**
- Los aviones del fondo no tienen botón de pausa (WCAG 2.2.2). Los videos de portada, de 0,8 a 3,5 MB, también se cargan en el celular.
- El contraste de los textos sobre video está explicado en `app/globals.css`.
- La tarjeta del clima muestra un sol también de noche.
- En la hoja de El Marcador, los miles van sin punto: "1.250" se mostraría como 1,25.
- Gina y el formulario piden "habitaciones mínimas" a quien busca solo una habitación. Gina acepta "viajan menores: sí" con cero menores.
- Después de mandar un mensaje privado, para mandarle otro a la misma persona hay que recargar.
- Las tres páginas legales no tienen datos para compartir en redes, y varios títulos pasan de 60 caracteres.
- En `public/` hay archivos de ejemplo sin usar: `file.svg`, `globe.svg`, `next.svg`, `vercel.svg`, `window.svg` y `linkedin.png`.
- 11 de los 55 trámites del catálogo no dependen de ninguna respuesta (9, 10, 13, 14, 15, 29, 30, 31, 32, 36 y 55).

**Mantenimiento**
- Las 13 alertas moderadas de desarrollo piden cambiar de versión mayor Storybook y Vitest.
- `X-XSS-Protection`, en `vercel.json`, ya no sirve para nada.
- `.env.local.example` lista `DATABASE_URL`, `STRIPE_SECRET_KEY` y `NEXTAUTH_URL`, que ningún código usa.

## 6. Falsas alarmas

Para no volver a investigarlas:

- **Texto que "no entra"** en la tarjeta del clima y en el consentimiento de `/conocernos` a 320 px: es texto oculto para lectores de pantalla.
- **Casilla sin etiqueta** (`label-title-only`) en el formulario de Comunidad: la etiqueta existe y se lee completa.
- **Rendimiento cerca de 77** en Lighthouse: es el costo aceptado de la política de seguridad por solicitud (`CLAUDE.md` §9).
- **Consulta vencida que "no se renueva"** en la caché de Next: la fecha está dentro del archivo guardado, no en la fecha del archivo.
