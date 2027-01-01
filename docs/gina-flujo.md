# Gina — Flujo conversacional (fuente de verdad)

> **Este documento refleja el `flow.json` y `flowEngine.ts` actuales.**
> Actualizar cada vez que se modifique el flujo. En caso de conflicto, el código manda.

---

## Arquitectura general

| Elemento | Detalle |
|---|---|
| Motor | `lib/gina/flowEngine.ts` — puro, sin side effects |
| Flujo | `lib/gina/flow.json` — array de pasos en JSON |
| API | `app/api/gina/route.ts` — procesa respuesta, decide guardado |
| Widget | `components/gina/GinaWidget.tsx` — gestiona estado y mensajes |
| CRM | **Supabase/Postgres — tabla `leads`** (`lib/leads.ts`, migración `0004_leads_schema.sql`) |

**Tipos de paso:**
- `botones` — opciones fijas (puede ser multiselect, puede tener excluyente)
- `input` — texto libre con validación por regex (`texto`, `email`, `telefono`)
- `llm` — texto libre con IA; **no se usa actualmente** (reservado para upgrade futuro; hoy todo texto libre va como `input`)

**Pasos virtuales:** pasos con `texto: ""` y `opciones: []`. El widget los detecta y llama a `avanzarPasoVirtual` automáticamente. El motor resuelve su transición dentro del `flowEngine` sin mostrarlos al usuario.

---

## Guardado en Supabase

> **Esta sección decía "Airtable" hasta 2026-08-12 y era falsa desde el 2026-07-12**, cuando los
> leads migraron a Supabase (`docs/crm-supabase-fase0.md`). El código nunca dejó de funcionar —
> lo que estaba mal era el documento, que es justamente el que CLAUDE.md declara "fuente de
> verdad del cuestionario". Corregido tras verificar los tres guardados end-to-end contra la
> base real.

| Evento | Acción | Cuándo | Qué guarda |
|---|---|---|---|
| `guardar_nivel1` | **insert** — crea fila nueva | Al procesar `p15_telefono` | `nombreCompleto`, `email`, `telefono` |
| `guardar_lead_parcial` | **update** — actualiza la misma fila | Al procesar `p11_lead_preparacion` | Todo lo capturado hasta ese punto (sin campos de nivel 2) |
| `guardar_lead_completo` | **update** — actualiza la misma fila | Al procesar `atribucion` | Todos los campos del flujo completo |
| *(sin `accion`: lo decide `guardadoDelPaso`)* | **update** — actualiza la misma fila | Al responder "No deseo continuar" en `transicion_nivel2` | Todo lo capturado hasta ese punto |

- `guardar_nivel1` es **bloqueante** (await): el insert devuelve el `id` (uuid) de la fila, que se
  almacena en la sesión como `leadId`.
- Ese `leadId` viaja al cliente **firmado con HMAC** (`leadIdSig`). El servidor solo lo acepta de
  vuelta si la firma valida; si no, lo descarta y trata la sesión como nueva. Sin eso, cualquiera
  podría inyectar el `leadId` de otra persona y sobrescribirle los datos (hallazgo C1 de la
  auditoría de seguridad, `app/api/gina/route.ts`).
- Los updates posteriores usan ese `leadId` para actualizar la misma fila.
- Si `guardar_nivel1` falla, el guardado final hace **insert** como fallback — el lead no se
  pierde. Verificado el 2026-08-12 simulando la caída: sin `leadId` en sesión, el guardado
  completo insertó la fila entera con sus campos de nivel 2.
- Los guardados van con **3 reintentos**. Si aun así fallan, la respuesta al cliente lleva
  `guardado: false`: el widget lo dice, ofrece reintentar y enlaza a `/contacto`.
- `consentimientoRGPD` sale de la respuesta real al paso `rgpd`. Sin ese "sí" el servidor no guarda
  ni envía nada: vuelve a mostrar `rgpd` (`faltaConsentimiento`, en `lib/gina/sesionSegura.ts`).
- `comprendeServicio: true` se añade automáticamente en el mapper de `route.ts`; no hay paso que lo
  pregunte.

### Envío del Plan Estratégico

El PDF sale por correo al terminar el cuestionario **y también** al responder "No deseo continuar" en
`transicion_nivel2`: las preguntas extra solo afinan el Plan, no lo condicionan. La rama
`lead-en-preparacion` no lo recibe.

Si el correo no sale (falla el envío, la dirección no es válida o se alcanzó un tope), la conversación
termina en `despedida_plan_pendiente` en vez de `despedida`, para no decirle "acabamos de enviar tu
Plan" a quien no lo recibió. Si lo que falló fue el envío, además sale un aviso a `SILVANA_EMAIL`.

### Qué no se le cree al navegador

La sesión vive en el navegador, así que el servidor la reconstruye en cada petición
(`normalizarSesion` y `limpiarRespuesta`): solo acepta pasos, opciones y textos que `flow.json`
permite. Los textos libres pasan por la misma validación en el widget y en el servidor
(`lib/gina/validarTexto.ts`).

| Tope | Por | Cuánto |
|---|---|---|
| Peticiones | IP | 230 cada 10 min (46 por conversación × 5) |
| Leads nuevos | IP | 10 por hora |
| Planes enviados | IP | 10 cada 24 h |
| Planes enviados | dirección de correo | 3 cada 24 h |

Los tres últimos viven en `lib/seguridad/topes.ts`.

**Nombres de columna:** el flujo y el tipo `LeadData` usan camelCase; la tabla usa snake_case
(`nombreCompleto` → `nombre_completo`). La traducción vive en `toRow()`/`fromRow()` de
`lib/leads.ts`, los dos únicos puntos del proyecto que conocen los nombres reales de columna. Los
nombres que figuran en cada paso de este documento son los del **campo del flujo**, no los de la
columna.

---

## Flujo completo — paso a paso

### Bienvenida y consentimiento

---

#### `bienvenida` · `botones` · sin campo en `leads`

> "¡Hola! Soy Gina, tu asistente virtual del equipo de Tu Lugar en Galicia.
>
> En unos minutos te hago unas preguntas para entender tu situación y saber si podemos ayudarte a encontrar tu vivienda en Galicia. Nada de formularios aburridos: esto es una conversación.
>
> ¿Empezamos?"

| Label | Value | Siguiente |
|---|---|---|
| Sí, empecemos | `empecemos` | → `rgpd` |

---

#### `rgpd` · `botones` · campo: `rgpd` → `consentimientoRGPD`

> "Antes de continuar, quiero ser transparente contigo desde el principio: para poder ayudarte, voy a guardar las respuestas que me des (como tu nombre, tu contacto y lo que me cuentes de tu situación). Las usamos solo para preparar tu plan y para que el equipo de Tu Lugar en Galicia pueda contactarte. No se las damos a nadie más, y puedes pedirnos ver o borrar tus datos cuando quieras. ¿Te parece bien?"

| Label | Value | Siguiente |
|---|---|---|
| Sí, me parece bien | `acepto` | → `p1_nombre` |
| Ver más detalles | `ver_politica` | → `rgpd_politica` |

---

#### `rgpd_politica` · `botones` · sin campo en `leads`

> "Aquí tienes nuestra política de privacidad: qué guardamos, para qué y cómo pedirnos que lo borremos. Léela con calma y, cuando quieras, volvemos."

Debajo del mensaje va un enlace real (campo `enlace` del paso): **Leer la política de privacidad** → `/politica-de-privacidad`.

| Label | Value | Siguiente |
|---|---|---|
| Volver | `volver` | → `rgpd` |

- Vuelve a `rgpd`, no a `p1_nombre`: leer la política no es aceptarla.

---

### Nivel 1 — Datos básicos de contacto

---

#### `p1_nombre` · `input` · campo: `nombreCompleto`

> "Para empezar, ¿cómo te llamas? (nombre y apellido)"

- Validación: `texto`
- Efecto especial: extrae el primer token como `sesion.nombre` para personalizar `{{nombre}}` en pasos siguientes
- → `p2_email`

---

#### `p2_email` · `input` · campo: `email`

> "Encantada, {{nombre}}. ¿Me dejas un email que uses a menudo?"

- Validación: `email`
- → `p15_telefono`

---

#### `p15_telefono` · `input` · campo: `telefono` · **`guardar_nivel1` ← PRIMER GUARDADO**

> "Perfecto, {{nombre}}. ¿Me dejas también un teléfono de contacto con el prefijo de tu país?"

- Validación: `telefono`
- Al procesar esta respuesta: **insert en Supabase** (crea fila con `nombreCompleto`, `email`, `telefono`). Guarda `leadId` (uuid) firmado en sesión.
- → `p3_origen`

---

### Nivel 1 — Diagnóstico (todos los usuarios)

---

#### `p3_origen` · `botones` · campo: `paisResidencia` (guarda el value)

> "Para darte la guía adecuada, ¿ya vives en España, o estás planificando tu llegada desde otro país?"

| Label | Value | Siguiente |
|---|---|---|
| Ya vivo en España | `en_espana` | → `p4_plazo` |
| Vengo de fuera | `fuera` | → `p3b_pais` |

- Efecto especial: establece `sesion.origenResidencia` (`en_espana` o `fuera`) para la rama del Nivel 2.

---

#### `p3b_pais` · `input` · campo: `paisResidencia` *(solo si eligió "Vengo de fuera")*

> "¿Desde qué país nos escribes?"

- Validación: `texto`
- Sobreescribe `paisResidencia` con el texto del país. En la tabla se guarda ese texto, o `España` si eligió "Ya vivo en España"; nunca `en_espana` ni `fuera`
- → `p4_plazo`

---

#### `p4_plazo` · `botones` · campo: `fechaLlegada`

> "¿En qué plazo necesitas tener resuelta tu vivienda en Galicia?"

| Label | Value |
|---|---|
| En menos de 1 mes | `menos-1-mes` |
| En 1 a 3 meses | `1-3-meses` |
| En 3 a 6 meses | `3-6-meses` |
| En más de 6 meses | `mas-6-meses` |
| Aún no tengo fecha | `sin-fecha` |

- → `p5_ciudad`

---

#### `p5_ciudad` · `botones` · campo: `ciudadDestino`

> "¿A qué ciudad de Galicia te diriges? Nuestro foco principal es Vigo y A Coruña."

| Label | Value |
|---|---|
| Vigo | `vigo` |
| A Coruña | `a-coruna` |
| Santiago | `santiago` |
| Pontevedra | `pontevedra` |
| Lugo | `lugo` |
| Indiferente | `indiferente` |

- → `p6a_adultos`

---

#### `p6a_adultos` · `botones` · campo: `adultos`

> "¿Cuántos adultos se mudan? (incluyéndote)"

| Label | Value |
|---|---|
| 1 | `1` |
| 2 | `2` |
| 3 | `3` |
| 4 o más | `4+` |

- → `p6b_menores`

---

#### `p6b_menores` · `botones` · sin campo en `leads` (solo enrutamiento)

> "¿Viajan menores de edad contigo?"

| Label | Value | Siguiente |
|---|---|---|
| No | `no` | → `p7_mascotas` |
| Sí | `si` | → `p6c_ninos` |

---

#### `p6c_ninos` · `botones` · campo: `ninos` *(solo si hay menores)*

> "¿Cuántos niños de 0 a 12 años?"

| Label | Value |
|---|---|
| 0 | `0` |
| 1 | `1` |
| 2 | `2` |
| 3 o más | `3+` |

- → `p6d_adolescentes`

---

#### `p6d_adolescentes` · `botones` · campo: `adolescentes` *(solo si hay menores)*

> "¿Y adolescentes de 13 a 17 años?"

| Label | Value |
|---|---|
| 0 | `0` |
| 1 | `1` |
| 2 | `2` |
| 3 o más | `3+` |

- → `p7_mascotas`

---

#### `p7_mascotas` · `botones` · campo: `mascotas`

> "Te pregunto por las mascotas porque cerca del 80% de los propietarios no las admite. ¿Viajas con alguna mascota?"

| Label | Value | Siguiente |
|---|---|---|
| No | `no` | → `p8_documentacion` |
| Sí | `si` | → `p7b_tipo` |

---

#### `p7b_tipo` · `botones` · **multiselect** · campo: `mascotaTipo` *(solo si hay mascotas)*

> "¿Qué tipo de mascota tienes? Puedes marcar más de una."

| Label | Value |
|---|---|
| Perro | `perro` |
| Gato | `gato` |
| Otro | `otro` |

- Condicional en `flowEngine`:
  - incluye `perro` → `p7c_cant_perros`
  - incluye `gato` (sin perro) → `p7c_cant_gatos`
  - solo `otro` → `p8_documentacion`

---

#### `p7c_cant_perros` · `botones` · campo: `cantidadPerros` *(solo si mascotaTipo incluye "perro")*

> "¿Cuántos perros tienes?"

| Label | Value |
|---|---|
| 1 | `1` |
| 2 | `2` |
| 3+ | `3+` |

- Condicional en `flowEngine`: si mascotaTipo también incluye `gato` → `p7c_cant_gatos`; si no → `p7b_peso`

---

#### `p7c_cant_gatos` · `botones` · campo: `cantidadGatos` *(solo si mascotaTipo incluye "gato")*

> "¿Cuántos gatos tienes?"

| Label | Value |
|---|---|
| 1 | `1` |
| 2 | `2` |
| 3+ | `3+` |

- Condicional en `flowEngine`: si mascotaTipo incluye `perro` → `p7b_peso`; si no → `p8_documentacion`

---

#### `p7b_peso` · `botones` · campo: `mascotaPeso` *(solo si mascotaTipo incluye "perro")*

> "¿Cuánto pesa aproximadamente tu perro?"

| Label | Value |
|---|---|
| Menos de 5 kg | `0-5 kg` |
| Entre 5 y 10 kg | `5-10 kg` |
| Más de 10 kg | `+10 kg` |

- → `p8_documentacion`

---

#### `p8_documentacion` · `botones` · campo: `documentacion`

> "¿Cuál es tu situación para residir legalmente en España?"

| Label | Value |
|---|---|
| Soy español/a (pasaporte español) | `espanol` |
| Soy de otro país de la UE / EEE / Suiza | `ue-otro` |
| Residencia / TIE / NIE ya aprobado | `residencia-aprobada` |
| En trámite de visado o residencia | `en-tramite` |
| Tengo o estoy tramitando la nacionalidad española | `nacionalidad-en-tramite` |
| Entraré como turista | `turista` |

- → `p9_laboral`

---

#### `p9_laboral` · `botones` · campo: `situacionLaboral`

> "¿Cuál es o será tu situación laboral en España?"

| Label | Value |
|---|---|
| Cuenta ajena con nómina en España | `cuenta-ajena` |
| Autónomo registrado en España | `autonomo` |
| Teletrabajo para empresa extranjera | `teletrabajo-extranjero` |
| Rentista / fondos propios | `rentista` |
| Jubilado/a | `jubilado` |
| Estudiante | `estudiante` |
| Otra / por el momento sin empleo | `busca-empleo` |

- → `p10_ingresos`

---

#### `p10_ingresos` · `botones` · campo: `ingresosMensuales`

> "Para orientarte mejor y proponerte opciones realistas para tu búsqueda, ¿en qué rango de ingresos mensuales del hogar te ubicas?"

| Label | Value | Siguiente |
|---|---|---|
| Menos de 1.500 € | `menos-1500` | → `p11_garantias` |
| 1.500 – 2.500 € | `1500-2500` | → `p11_garantias` |
| 2.500 – 4.000 € | `2500-4000` | → `p11_garantias` |
| Más de 4.000 € | `mas-4000` | → `p11_garantias` |
| No tengo ingresos en España aún | `sin-ingresos` | → `p10_sin_ingresos_msg` |

---

#### `p10_sin_ingresos_msg` · `botones` · **sin campo en `leads`** *(solo si eligió `sin-ingresos`)*

> "Sin problema, {{nombre}}: muchas familias llegan así y la solvencia se resuelve con otro tipo de respaldo (ahorros, aval o seguro). Lo vemos en la siguiente pregunta."

| Label | Value | Siguiente |
|---|---|---|
| Continuar | `continuar` | → `p11_garantias` |

---

#### `p11_garantias` · `botones` · **multiselect** · exclusivo: `ninguna` · campo: `garantias`

> "En España es habitual pedir garantías extra a perfiles internacionales. Marca las que podrías asumir:"

| Label | Value |
|---|---|
| Aportes de meses de garantía adicional (6–12) | `garantia-adicional` |
| Aval bancario | `aval-bancario` |
| Avalista con ingresos en España | `avalista` |
| Contratar un seguro de impago | `seguro-impago` |
| Ninguna de las anteriores *(excluyente)* | `ninguna` |

**Lógica de descalificación** (resuelta en `flowEngine`):

| Condición | Siguiente |
|---|---|
| `garantias` incluye `ninguna` **Y** `ingresosMensuales` es `menos-1500` o `sin-ingresos` | → `p11_lead_preparacion` |
| Cualquier otra combinación | → `p12_presupuesto` |

> *Nota técnica:* El flow.json define `"siguiente": "p11_check"` pero ese paso es **virtual** (texto vacío, sin opciones). El motor `flowEngine.ts` lo cortocircuita: la transición real se resuelve directamente en `procesarRespuesta` al procesar `p11_garantias`, sin pasar por `p11_check`.

---

#### `p11_lead_preparacion` · `botones` · etiqueta: `lead-en-preparacion` · **`guardar_lead_parcial`** *(rama de descalificación)*

> "Gracias por la sinceridad, {{nombre}}. Hoy el mercado en Galicia pide bastante respaldo para alquilar. Podemos enviarte recursos para irlo armando y, en cuanto lo tengas encaminado, retomamos encantados tu plan."

| Label | Value | Siguiente |
|---|---|---|
| Sí, gracias | `gracias` | → `despedida_preparacion` |

- **update en Supabase** con todo lo capturado hasta aquí.
- Etiqueta CRM: `lead-en-preparacion`

---

#### `despedida_preparacion` · `botones` · **`fin`** *(rama de descalificación)*

> "¡Un saludo, {{nombre}}! Cuando estés listo/a, aquí estaremos."

| Label | Value |
|---|---|
| Cerrar | `cerrar` |

- Cierra el widget. Fin del flujo.

---

#### `p12_presupuesto` · `botones` · campo: `presupuestoMensual`

> "¿Cuál es tu presupuesto mensual máximo para el alquiler? Como referencia: un piso familiar adecuado suele partir de 700–800 €, suministros aparte."

| Label | Value |
|---|---|
| Menos de 700 € | `menos-700` |
| 700 – 1.000 € | `700-1000` |
| 1.000 – 1.400 € | `1000-1400` |
| Más de 1.400 € | `mas-1400` |

- → `p13_banco`

---

#### `p13_banco` · `botones` · campo: `cuentaBancaria`

> "¿Ya tienes cuenta bancaria operativa en España?"

| Label | Value | Siguiente |
|---|---|---|
| Sí | `si` | → `p14_servicio` |
| No | `no` | → `p14_servicio` |

---

#### `p14_servicio` · `botones` · campo: `comprendeHonorarios` (+ `comprendeServicio` automático)

> "¿Entiendes que somos un servicio de consultoría y búsqueda personalizada, con honorarios propios, aparte del alquiler y la fianza?"

| Label | Value | Siguiente |
|---|---|---|
| Sí, lo entiendo perfectamente | `entiende` | → `transicion_nivel2` |
| Me gustaría que me lo expliquen mejor | `pide-explicacion` | → `p14_explicacion` |

- La respuesta literal (`entiende` / `pide-explicacion`) se guarda en `comprendeHonorarios`.
- Además, el campo `comprendeServicio` (checkbox) se fija siempre en `true` en el mapper de `route.ts`, porque al llegar a este punto el usuario ha comprendido el servicio (se le haya explicado o no).

---

#### `p14_explicacion` · `botones` · **sin campo en `leads`** *(solo si eligió "pide-explicacion")*

> "Claro, con gusto te explico. Somos una agencia de relocalización: nuestro trabajo es encontrar la vivienda adecuada para ti, gestionar la comunicación con propietarios, preparar tu candidatura y acompañarte en todo el proceso. Cobramos honorarios por ese servicio —separados del alquiler y la fianza—, igual que cualquier profesional. ¿Seguimos?"

| Label | Value | Siguiente |
|---|---|---|
| Continuar con las preguntas | `continuar` | → `transicion_nivel2` |

---

#### `transicion_nivel2` · `botones` · **sin campo en `leads`**

> "¡Estupendo! Si tienes un par de minutos más, con unas preguntas extra el equipo podrá afinar tu Plan Estratégico. ¿Te animas?"

| Label | Value | Siguiente |
|---|---|---|
| Sí, continuemos | `si` | → `p16_accesibilidad` (Nivel 2) |
| No deseo continuar | `no` | → `despedida` (guarda y envía el Plan) |

---

### Nivel 2 — Perfil de búsqueda (opcional)

---

#### `p16_accesibilidad` · `botones` · campo: `necesidadesEspeciales`

> "¿Algún miembro del hogar tiene necesidades especiales o alguna discapacidad? (Lo veremos en detalle más adelante.)"

| Label | Value |
|---|---|
| No | `no` |
| Sí | `si` |

- → `p17_licencia`

---

#### `p17_licencia` · `botones` · campo: `tipoLicencia`

> "¿Tienes licencia de conducir?"

| Label | Value | Siguiente (resuelto en flowEngine) |
|---|---|---|
| Española | `espanola` | → `p18a_ciudad` (en España) / `p21_tipo_inmueble` (fuera) |
| Europea | `europea` | → `p18a_ciudad` (en España) / `p21_tipo_inmueble` (fuera) |
| De mi país de origen | `origen` | → `p17b_canje` |
| No tengo | `no-tiene` | → `p18a_ciudad` (en España) / `p21_tipo_inmueble` (fuera) |

> *Nota técnica:* El flow.json apunta a `p18_check_origen` (paso virtual). El motor lo cortocircuita directamente al procesar `p17_licencia`: si `sesion.origenResidencia === 'en_espana'` → `p18a_ciudad`; si no → `p21_tipo_inmueble`.

---

#### `p17b_canje` · `botones` · **sin campo en `leads`** *(solo si eligió "origen")*

> "Si tu país tiene convenio con España, puedes canjear tu licencia. Te orientamos sobre los requisitos."

| Label | Value | Siguiente |
|---|---|---|
| Entendido, seguimos | `entendido` | → `p18a_ciudad` (en España) / `p21_tipo_inmueble` (fuera) |

---

### Rama según origen de residencia (`sesion.origenResidencia`)

---

#### **Rama "ya vive en España"** (`origenResidencia === 'en_espana'`)

##### `p18a_ciudad` · `input` · campo: `ciudadActual`

> "¿En qué ciudad o provincia vives actualmente?"

- Validación: `texto`
- → `p19a_tiempo`

---

##### `p19a_tiempo` · `botones` · campo: `tiempoEnEspana`

> "¿Cuánto tiempo llevas viviendo en España?"

| Label | Value |
|---|---|
| Menos de 1 año | `menos-1-ano` |
| Entre 1 y 5 años | `1-5-anos` |
| Más de 5 años | `mas-5-anos` |

- → `p20a_objetivo`

---

##### `p20a_objetivo` · `botones` · campo: `objetivoBusqueda`

> "¿Estás buscando vivienda en Galicia, o ya tienes dónde vivir y buscas orientación para integrarte?"

| Label | Value | Siguiente |
|---|---|---|
| Busco vivienda | `busca-vivienda` | → `p21_tipo_inmueble` |
| Ya tengo vivienda, quiero integrarme | `integrarse` | → `p26_profesion` (salta vivienda) |

---

#### **Rama "viene de fuera"** (`origenResidencia === 'fuera'`)

*Fluye directamente a `p21_tipo_inmueble` sin pasos intermedios.*

---

### Vivienda (quienes buscan; se salta si eligió "integrar" en p20a)

---

#### `p21_tipo_inmueble` · `botones` · campo: `tipoInmueble`

> "¿Qué tipo de vivienda buscas?"

| Label | Value | Siguiente |
|---|---|---|
| Habitación en piso compartido | `habitacion` | → `p22_habitaciones` |
| Estudio / Loft | `estudio` | → `p23_amueblado` *(salta habitaciones)* |
| Piso / Apartamento | `piso` | → `p22_habitaciones` |
| Casa | `casa` | → `p22_habitaciones` |

> *Nota:* `co-living` existe en `LeadData` y en el formulario web pero **no está en Gina** en este flujo.

---

#### `p22_habitaciones` · `botones` · campo: `habitacionesMinimas` *(no aplica a estudio)*

> "¿Cuántas habitaciones mínimas necesitas?"

| Label | Value |
|---|---|
| 1 | `1` |
| 2 | `2` |
| 3 | `3` |
| 4 o más | `4+` |

- → `p23_amueblado`

---

#### `p23_amueblado` · `botones` · campo: `amueblado`

> "¿Prefieres la vivienda amueblada?"

| Label | Value |
|---|---|
| Sí, completamente amueblada | `si` |
| Sin muebles | `no` |
| Indiferente | `indiferente` |

- → `p24_imprescindibles`

---

#### `p24_imprescindibles` · `botones` · **multiselect** · exclusivo: `no` · campo: `imprescindibles`

> "¿Hay algo que sea imprescindible para la vivienda?"

| Label | Value |
|---|---|
| Ascensor | `ascensor` |
| Plaza de garaje | `garaje` |
| Calefacción central o gas | `calefaccion` |
| Terraza / exterior | `terraza` |
| Ninguno en particular *(excluyente)* | `no` |

- → `p24b_comodidades`

---

#### `p24b_comodidades` · `botones` · **multiselect** · exclusivo: `ninguna` · campo: `comodidades`

> "¿Hay alguna comodidad que sea imprescindible para tu día a día?"

| Label | Value |
|---|---|
| Cerca del transporte público | `transporte` |
| Zona tranquila / residencial | `zona-tranquila` |
| Cerca de colegios | `cerca-colegios` |
| Fibra óptica / buen internet | `internet` |
| Ninguna en particular *(excluyente)* | `ninguna` |

- → `p26_profesion`

---

### Perfil profesional (todos los que llegan a Nivel 2)

---

#### `p26_profesion` · `input` · campo: `profesion`

> "Para completar tu perfil, ¿a qué te dedicas o cuál es tu profesión?"

- Validación: `texto`
- Texto libre: se guarda tal cual lo escribe el usuario, sin llamada a IA.
- **Upgrade futuro (opcional):** este paso podría usar una API de IA (p. ej. Gemini) para normalizar/interpretar la profesión. No implementado por ahora.
- → `p27_estudios`

---

#### `p27_estudios` · `botones` · campo: `nivelEstudios`

> "¿Cuál es tu nivel de estudios?"

| Label | Value |
|---|---|
| Sin estudios superiores | `sin-estudios` |
| Bachillerato o equivalente | `bachillerato` |
| Técnico / FP / Terciario | `tecnico` |
| Universitario / Grado | `universitario` |
| Posgrado / Máster / Doctorado | `posgrado` |

- → `atribucion`

---

### Cierre y guardado final

---

#### `atribucion` · `botones` · campo: `comoNosConociste` · **`guardar_lead_completo` ← GUARDADO FINAL**

> "Una última, muy rápida, que nos ayuda a mejorar: ¿cómo nos conociste?"

| Label | Value |
|---|---|
| Instagram | `instagram` |
| Facebook | `facebook` |
| TikTok | `tiktok` |
| Google | `google` |
| Recomendación | `recomendacion` |
| Otro | `otro` |

- **update en Supabase** con todos los campos del flujo completo, y envío del Plan por correo.
- → `despedida`, o `despedida_plan_pendiente` si el correo no salió

---

#### `despedida` · `botones` · **`fin`**

> "¡Perfecto, {{nombre}}! Acabamos de enviar tu Plan Estratégico personalizado a tu correo ({{email}}). Te recomendamos revisarlo con calma — ahí encontrarás, paso a paso, todo lo que necesitas para tu mudanza a Galicia. Nuestro equipo queda a tu disposición para cualquier duda, y también puedes visitar nuestra sección de ¿Tienes dudas? para más información. ¡Mucho ánimo, que este ya es un gran paso hacia Galicia!"

| Label | Value |
|---|---|
| Cerrar | `cerrar` |

- Cierra el widget. Fin del flujo principal. Al volver a abrirlo empieza una conversación nueva.

---

#### `despedida_plan_pendiente` · `botones` · **`fin`** *(solo si el correo del Plan no salió)*

> "¡Perfecto, {{nombre}}! Ya tenemos tus respuestas. Estamos terminando de preparar tu Plan Estratégico y te lo enviaremos a tu correo ({{email}}). Mientras tanto, puedes visitar nuestra sección de ¿Tienes dudas? para más información. ¡Mucho ánimo, que este ya es un gran paso hacia Galicia!"

| Label | Value |
|---|---|
| Cerrar | `cerrar` |

- Ningún paso apunta aquí en `flow.json`: lo elige `route.ts` en lugar de `despedida`.
- **Ese Plan lo tiene que enviar una persona**: no hay reintento automático.

---

## Mapa de campos → Supabase

> Migrado desde Airtable el 2026-07-12 (ver `docs/crm-supabase-fase0.md`). La columna "Campo
> Airtable" de antes pasa a ser la columna real de la tabla `leads` en Postgres (`snake_case`);
> el mapeo completo camelCase↔snake_case vive en `lib/leads.ts` (`toRow()`/`fromRow()`) y
> `lib/admin/leadsRepo.ts` (`COLUMN_MAP`).

| Columna `leads` (Supabase) | Paso | Tipo Postgres | Notas |
|---|---|---|---|
| `nombre_completo` | `p1_nombre` | `text` | Guardado en nivel1 |
| `email` | `p2_email` | `text` | Guardado en nivel1 |
| `telefono` | `p15_telefono` | `text` | Guardado en nivel1 |
| `pais_residencia` | `p3_origen` o `p3b_pais` | `text` | `España` o el texto del país |
| `fecha_llegada` | `p4_plazo` | `text` | `menos-1-mes` \| `1-3-meses` \| `3-6-meses` \| `mas-6-meses` \| `sin-fecha` (bucket categórico, no fecha real) |
| `ciudad_destino` | `p5_ciudad` | `text` | `vigo` \| `a-coruna` \| `santiago` \| `pontevedra` \| `lugo` \| `indiferente` |
| `adultos` | `p6a_adultos` | `text` | `1` \| `2` \| `3` \| `4+` |
| `ninos` | `p6c_ninos` | `text` | `0` \| `1` \| `2` \| `3+` (solo si hay menores) |
| `adolescentes` | `p6d_adolescentes` | `text` | `0` \| `1` \| `2` \| `3+` (solo si hay menores) |
| `mascotas` | `p7_mascotas` | `text` | `si` \| `no` |
| `mascota_tipo` | `p7b_tipo` | `text[]` | `perro` \| `gato` \| `otro` (solo si mascotas=si) |
| `cantidad_perros` | `p7c_cant_perros` | `text` | `1` \| `2` \| `3+` (solo si mascotaTipo incluye perro) |
| `cantidad_gatos` | `p7c_cant_gatos` | `text` | `1` \| `2` \| `3+` (solo si mascotaTipo incluye gato) |
| `mascota_peso` | `p7b_peso` | `text` | `0-5 kg` \| `5-10 kg` \| `+10 kg` (solo si mascotaTipo incluye perro) |
| `documentacion` | `p8_documentacion` | `text` | 6 opciones |
| `situacion_laboral` | `p9_laboral` | `text` | 7 opciones |
| `ingresos_mensuales` | `p10_ingresos` | `text` | 5 opciones |
| `garantias` | `p11_garantias` | `text[]` | `garantia-adicional` \| `aval-bancario` \| `avalista` \| `seguro-impago` \| `ninguna` |
| `presupuesto_mensual` | `p12_presupuesto` | `text` | `menos-700` \| `700-1000` \| `1000-1400` \| `mas-1400` |
| `cuenta_bancaria` | `p13_banco` | `text` | `si` \| `no` |
| `comprende_honorarios` | `p14_servicio` | `text` | `entiende` \| `pide-explicacion` |
| `necesidades_especiales` | `p16_accesibilidad` | `text` | `si` \| `no` |
| `tipo_licencia` | `p17_licencia` | `text` | `espanola` \| `europea` \| `origen` \| `no-tiene` |
| `ciudad_actual` | `p18a_ciudad` | `text` | Texto libre *(solo rama "ya vive en España")* |
| `tiempo_en_espana` | `p19a_tiempo` | `text` | `menos-1-ano` \| `1-5-anos` \| `mas-5-anos` *(solo rama España)* |
| `objetivo_busqueda` | `p20a_objetivo` | `text` | `busca-vivienda` \| `integrarse` *(solo rama España)* |
| `tipo_inmueble` | `p21_tipo_inmueble` | `text` | `habitacion` \| `estudio` \| `piso` \| `casa` |
| `habitaciones_minimas` | `p22_habitaciones` | `text` | `1` \| `2` \| `3` \| `4+` (no aplica a estudio) |
| `amueblado` | `p23_amueblado` | `text` | `si` \| `no` \| `indiferente` |
| `imprescindibles` | `p24_imprescindibles` | `text[]` | `ascensor` \| `garaje` \| `calefaccion` \| `terraza` \| `no` |
| `comodidades` | `p24b_comodidades` | `text[]` | `transporte` \| `zona-tranquila` \| `cerca-colegios` \| `internet` \| `ninguna` |
| `profesion` | `p26_profesion` | `text` | Texto libre |
| `nivel_estudios` | `p27_estudios` | `text` | `sin-estudios` \| `bachillerato` \| `tecnico` \| `universitario` \| `posgrado` |
| `como_nos_conociste` | `atribucion` | `text` | `instagram` \| `facebook` \| `tiktok` \| `google` \| `recomendacion` \| `otro` |
| `comprende_servicio` | *(automático)* | `boolean` | Siempre `true` — se añade en el mapper de `route.ts` |
| `consentimiento_rgpd` | `rgpd` | `boolean` | `true` si eligió "Sí, me parece bien"; sin eso no se guarda nada |

**Campos en Supabase que Gina NO pregunta** (presentes en el formulario web `/conocernos`):
- `co-living` como opción de `tipo_inmueble` — solo disponible en el formulario web.

**Campos que Gina pregunta pero NO se guardan en Supabase** (enrutamiento puro):
- Respuesta a `p6b_menores` (si/no menores) — solo enruta (el conteo real queda en `ninos`/`adolescentes`)
- Respuesta a `p14_explicacion` (mensaje informativo, solo "continuar")
- Respuesta a `p17b_canje` (orientación de canje de licencia — solo informa, no se guarda)

---

## Pasos virtuales (resumen técnico)

| Paso | Comportamiento |
|---|---|
| `p11_check` | Definido en `flow.json` pero **nunca alcanzado en runtime**. `flowEngine` resuelve la transición directamente al procesar `p11_garantias`. |
| `p18_check_origen` | Definido en `flow.json` con texto vacío y sin opciones. Si el widget lo recibe, llama a `avanzarPasoVirtual` con respuesta `""`. `flowEngine` lo resuelve según `sesion.origenResidencia`. Sin embargo, el motor también cortocircuita este paso al procesar `p17_licencia` y `p17b_canje`, por lo que normalmente tampoco llega al widget. |

---

## Diagrama simplificado del flujo principal

```
bienvenida → rgpd → p1_nombre → p2_email → p15_telefono [SAVE-1]
              ↕
        rgpd_politica (vuelve a rgpd)
  ↓
p3_origen ──── en_espana ──────────────────────────────┐
  └── fuera → p3b_pais                                  │
  ↓ (ambas ramas convergen)                             │
p4_plazo → p5_ciudad → p6a_adultos → p6b_menores        │
  ├── si → p6c_ninos → p6d_adolescentes ─┐             │
  └── no ─────────────────────────────────┤             │
  ↓                                       │             │
p7_mascotas ←───────────────────────────-┘             │
  ├── si → p7b_tipo ──── perro → p7c_cant_perros ─┐  │
  │         ├── gato (sin perro) → p7c_cant_gatos  │  │
  │         │    └── (si perro también) ──────────→┤  │
  │         │         └── p7b_peso ──────────────→ p8 │
  │         └── solo otro → p8                        │
  └── no ─────────────────────────────────────→ p8   │
  ↓                                                    │
p8_doc → p9_laboral → p10_ingresos                    │
  ├── sin-ingresos → p10_sin_ingresos_msg ─┐          │
  └── otros ────────────────────────────────┤          │
  ↓                                         │          │
p11_garantias ←──────────────────────────-┘          │
  ├── ninguna + ingresos riesgo → p11_lead → despedida_preparacion [FIN]
  └── resto → p12_presupuesto → p13_banco → p14_servicio
                ↓                                      │
         transicion_nivel2                             │
         ├── no → [SAVE + PLAN] → despedida [FIN]     │
         └── si → p16_accesibilidad → p17_licencia    │
                    ↓ (via flowEngine)                 │
               origenResidencia ←─────────────────────┘
               ├── en_espana → p18a_ciudad → p19a → p20a_objetivo
               │                              ├── integrar → p26_profesion
               │                              └── busco → p21_tipo_inmueble
               └── fuera → p21_tipo_inmueble
                              ↓
                      p21_tipo_inmueble
                      ├── estudio → p23_amueblado
                      └── resto → p22_habitaciones → p23_amueblado
                          ↓
                      p24_imprescindibles → p24b_comodidades
                          ↓
                      p26_profesion → p27_estudios → atribucion [SAVE + PLAN]
                          ↓
                      despedida [FIN]   (o despedida_plan_pendiente si el correo no salió)
```
