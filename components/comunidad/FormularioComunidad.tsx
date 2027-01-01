'use client'

import { useRef, useState, type FormEvent } from 'react'
import { llevarFocoA } from '@/lib/forms/llevarFocoA'
import { useValidacionHibrida } from '@/lib/forms/useValidacionHibrida'
import Link from 'next/link'
import { prepararFoto } from '@/lib/comunidad/prepararFoto'
import {
  ACTIVIDADES, MAX_CALLE, MAX_CONTACTO, MAX_NOMBRE, type Actividad, type ComunidadRegistroInput,
} from '@/lib/comunidad/types'
import { esEmailValido, MAX_TEXTO } from '@/lib/validation'

type Status = 'idle' | 'loading' | 'success' | 'error'
type EstadoFoto = 'idle' | 'subiendo' | 'listo'

const CIUDADES = ['Vigo', 'A Coruña', 'Santiago de Compostela', 'Pontevedra', 'Lugo']

const inputBase =
  'w-full rounded border px-4 py-3 [font-size:var(--text-sm)] '
  // El placeholder NO se deja al alfa por defecto: Tailwind v4 aplica
  // color-mix(currentcolor 50%) en su preflight, y ese 50% sobre --dz-ink mide 3,88:1,
  // por debajo del 4,5:1 que WCAG 1.4.3 exige para texto. Antes era peor: `placeholder:opacity-50`
  // multiplicaba OTRO 0,5 y lo dejaba en 1,82:1 — y en estos formularios el placeholder es lo
  // unico que explica que escribir. Con --dz-muted mide 5,31:1 en claro y 5,84:1 en oscuro.
  + 'placeholder:[color:var(--dz-muted)] '
  // Sin `transition-colors` a propósito: si no, el borde coral de error no se pinta nunca.
  // El porqué, con las medidas, está en components/contacto/FormularioContacto.tsx.
  + 'focus:outline-none focus:ring-1'

const inputStyle: React.CSSProperties = {
  fontFamily: 'var(--font-dz-ui)',
  borderRadius: 'var(--dz-radius-input)',
  // --dz-borde-input y no --dz-borde: el segundo mide 1.28:1 en claro y 1.19:1 en oscuro
  // sobre este mismo fondo, o sea que el recuadro del campo no se veía. Ver globals.css.
  borderColor: 'var(--dz-borde-input)',
  backgroundColor: 'var(--dz-luz)',
  color: 'var(--dz-ink)',
}

const inputErrorStyle: React.CSSProperties = {
  ...inputStyle,
  borderColor: 'var(--color-coral)',
}

const labelClass = '[font-size:var(--text-sm)] font-medium'
const labelStyle: React.CSSProperties = { fontFamily: 'var(--font-dz-ui)', color: 'var(--dz-ink)' }
const helperStyle: React.CSSProperties = {
  fontFamily: 'var(--font-dz-ui)',
  fontSize: 'var(--text-xs)',
  color: 'var(--dz-muted)',
}
const errorClass = 'mt-1 [font-size:var(--text-xs)]'
const errorStyle: React.CSSProperties = { fontFamily: 'var(--font-dz-ui)', color: 'var(--color-coral)' }
const requiredMark = (
  <span aria-hidden="true" style={{ color: 'var(--color-coral)' }}>
    {' '}*
  </span>
)

interface FormErrors {
  email?: string
  nombre?: string
  calle1?: string
  calle2?: string
  ciudad?: string
  disponibilidad?: string
  rgpd?: string
}

export function FormularioComunidad() {
  const [email, setEmail] = useState('')
  const [calle1, setCalle1] = useState('')
  const [calle2, setCalle2] = useState('')
  const [ciudad, setCiudad] = useState('')
  const [nombre, setNombre] = useState('')
  const [fotoUrl, setFotoUrl] = useState('')
  const [disponibilidad, setDisponibilidad] = useState<Actividad[]>([])
  const [contacto, setContacto] = useState('')
  // Arranca en false a propósito: el opt-in es explícito (PII-01). Nadie publica su teléfono
  // por no haber mirado una casilla ya marcada.
  const [mostrarContacto, setMostrarContacto] = useState(false)
  const [rgpd, setRgpd] = useState(false)

  const [status, setStatus] = useState<Status>('idle')
  const [errorUbicacion, setErrorUbicacion] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  const [estadoFoto, setEstadoFoto] = useState<EstadoFoto>('idle')
  const [errorFoto, setErrorFoto] = useState('')
  const inputFotoRef = useRef<HTMLInputElement>(null)

  // La foto se sube en cuanto se elige, no al enviar el formulario. Así el error de una imagen
  // rechazada (formato, tamaño) aparece al lado del campo y no después de mandar todo lo demás,
  // que es donde más molesta.
  async function subirFoto(archivo: File | undefined) {
    if (!archivo) return
    setErrorFoto('')
    setEstadoFoto('subiendo')

    try {
      const datos = new FormData()
      datos.append('foto', await prepararFoto(archivo), 'foto')
      const res = await fetch('/api/comunidad/foto', { method: 'POST', body: datos })
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string }
      if (!res.ok || !data.url) {
        setErrorFoto(data.error ?? 'No pudimos subir la imagen. Intenta de nuevo.')
        setEstadoFoto('idle')
        // Se limpia el input para que volver a elegir el MISMO archivo dispare un change nuevo:
        // si no, el navegador considera que el valor no cambió y no vuelve a intentarlo.
        if (inputFotoRef.current) inputFotoRef.current.value = ''
        return
      }
      setFotoUrl(data.url)
      setEstadoFoto('listo')
    } catch {
      setErrorFoto('Error de conexión al subir la imagen.')
      setEstadoFoto('idle')
      if (inputFotoRef.current) inputFotoRef.current.value = ''
    }
  }

  function quitarFoto() {
    setFotoUrl('')
    setEstadoFoto('idle')
    setErrorFoto('')
    if (inputFotoRef.current) inputFotoRef.current.value = ''
  }

  function toggleActividad(id: Actividad) {
    setDisponibilidad(prev =>
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    )
    // Se limpia al tocar y no al salir del grupo: en un grupo de casillas, "salir" no es un
    // gesto que la persona haga a propósito, y dejar el error en rojo mientras ya está
    // marcando opciones es ruido.
    limpiarError('disponibilidad')
  }

  function handleCalle1Change(value: string) {
    setCalle1(value)
    limpiarError('calle1')
    if (errorUbicacion) setErrorUbicacion('')
  }

  function handleCalle2Change(value: string) {
    setCalle2(value)
    limpiarError('calle2')
    if (errorUbicacion) setErrorUbicacion('')
  }

  /**
   * Orden visual de los campos. NO es el orden de las claves de FormErrors: ese es el orden
   * en que `validate()` las escribe, y con `Object.keys` bastaría reordenar una línea de
   * validación para que el foco saltara al campo equivocado. Acá el orden está atado a cómo
   * se ve el formulario, que es lo que la persona espera.
   */
  const ORDEN_DE_CAMPOS: (keyof FormErrors)[] = [
    'email', 'calle1', 'calle2', 'ciudad', 'nombre', 'disponibilidad', 'rgpd',
  ]

  /**
   * Lleva el foco al primer campo con error tras un envío fallido.
   *
   * Sin esto el foco se quedaba en el `<body>` (medido: `document.activeElement` = BODY): se
   * pintaban cinco errores más abajo y quien navega con teclado o lector de pantalla no
   * recibía ninguna señal de que el envío no salió. Desde su punto de vista, pulsar "Enviar"
   * no hacía nada.
   *
   * El `role="alert"` de cada mensaje no alcanza para este caso: anuncia el texto del error,
   * pero no deja el cursor donde hay que corregir, así que había que recorrer el formulario a
   * ciegas para encontrarlo.
   */
  function moverFocoAlPrimerError(errores: FormErrors) {
    const primero = ORDEN_DE_CAMPOS.find((campo) => errores[campo])
    if (!primero) return
    // 'disponibilidad' no es un input: el error es del grupo, así que el foco va al primer
    // checkbox del fieldset, que es el control real que hay que tocar para resolverlo.
    const id = primero === 'disponibilidad' ? `actividad-${ACTIVIDADES[0].id}` : primero
    llevarFocoA(document.getElementById(id))
  }

  function validate(): FormErrors {
    const next: FormErrors = {}
    if (!email.trim()) next.email = 'Indica tu email.'
    else if (!esEmailValido(email.trim())) next.email = 'Ese email no parece tener el formato correcto (ej: nombre@correo.com).'
    if (nombre.trim().length < 2) next.nombre = 'Indica tu nombre o alias, con al menos dos letras.'
    // Las calles son opcionales, pero van de a dos: con una sola no hay intersección que
    // ubicar. Solo se reclama la que falta cuando la otra ya está escrita.
    if (calle1.trim() && !calle2.trim()) next.calle2 = 'Indica también la segunda calle, o deja las dos vacías.'
    if (calle2.trim() && !calle1.trim()) next.calle1 = 'Indica también la primera calle, o deja las dos vacías.'
    if (!ciudad) next.ciudad = 'Selecciona una ciudad.'
    if (disponibilidad.length === 0) next.disponibilidad = 'Selecciona al menos una opción.'
    if (!rgpd) next.rgpd = 'Debes aceptar la política de privacidad para continuar.'
    return next
  }

  // Validación híbrida: callada hasta el primer envío, reactiva onBlur después.
  // Ver lib/forms/useValidacionHibrida.ts. Va DESPUÉS de validate() a propósito: aunque las
  // declaraciones de función se elevan, leerla antes de su definición oculta de qué estado
  // depende.
  const { errores: errors, validarParaEnviar, validarCampo, limpiarError } =
    useValidacionHibrida<FormErrors>(validate)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setErrorUbicacion('')
    setErrorMsg('')

    // validarParaEnviar además ENCIENDE el modo reactivo: desde el primer envío fallido,
    // cada campo que se abandone se revalida solo.
    const validation = validarParaEnviar()
    if (Object.keys(validation).length > 0) {
      moverFocoAlPrimerError(validation)
      return
    }
    setStatus('loading')

    const body: ComunidadRegistroInput = {
      email,
      nombre,
      fotoUrl: fotoUrl.trim() || undefined,
      calle1: calle1.trim() || undefined,
      calle2: calle2.trim() || undefined,
      ciudad,
      disponibilidad,
      contacto: contacto.trim() || undefined,
      mostrarContacto,
      rgpd,
    }

    try {
      const res = await fetch('/api/comunidad/registro', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })

      if (res.ok) {
        // Ya no se redirige al mapa: el perfil todavía no existe. El alta se completa
        // recién cuando la persona abre el enlace del correo (§5.6 de docs/arranque.md).
        setStatus('success')
        return
      }

      const data = (await res.json().catch(() => ({}))) as { error?: string }

      if (res.status === 422) {
        setErrorUbicacion(
          data.error ?? 'No pudimos ubicar esa intersección. Revisa las dos calles e inténtalo de nuevo.'
        )
        // El campo a corregir quedó varias pantallas más arriba que el botón.
        llevarFocoA(document.getElementById('calle1'))
      } else {
        setErrorMsg(data.error ?? 'Error al enviar. Intenta de nuevo.')
      }
      setStatus('error')
    } catch {
      setErrorMsg('Error de conexión. Intenta de nuevo.')
      setStatus('error')
    }
  }

  // El formulario se reemplaza entero: dejarlo visible invitaría a reenviarlo pensando que
  // no funcionó, y cada reenvío es otro correo. Lo único que falta ahora está en la casilla.
  if (status === 'success') {
    return (
      <div
        ref={llevarFocoA}
        tabIndex={-1}
        className="flex flex-col gap-4 p-6 outline-none"
        style={{
          borderRadius: 'var(--dz-radius-card)',
          backgroundColor: 'var(--dz-papel)',
          border: '1px solid var(--dz-borde)',
          boxShadow: 'var(--dz-shadow-sm)',
        }}
        role="status"
      >
        <h2
          style={{
            fontFamily: 'var(--font-dz-display)',
            fontWeight: 700,
            fontSize: 'var(--text-lg)',
            color: 'var(--dz-ink)',
          }}
        >
          Revisa tu correo
        </h2>
        <p className="leading-[var(--leading-cuerpo)]" style={{ ...helperStyle, fontSize: 'var(--text-sm)' }}>
          Te enviamos un enlace a <strong style={{ color: 'var(--dz-ink)' }}>{email.trim()}</strong>.
          Ábrelo y tu perfil aparece en el mapa.
        </p>
        <p className="leading-[var(--leading-cuerpo)]" style={helperStyle}>
          El enlace vale 24 horas. Si no lo ves, mira en la carpeta de spam.
        </p>
      </div>
    )
  }

  return (
    <form method="post" onSubmit={handleSubmit} noValidate className="flex flex-col gap-10">

      {/* Bloque 1: Email */}
      <div className="flex flex-col gap-2">
        <label htmlFor="email" className={labelClass} style={labelStyle}>
          Email{requiredMark}
        </label>
        <input
          id="email"
          type="email"
          required
          autoComplete="email"
          maxLength={MAX_TEXTO}
          value={email}
          onChange={e => { setEmail(e.target.value); limpiarError('email') }}
          onBlur={() => validarCampo('email')}
          className={inputBase}
          style={errors.email ? inputErrorStyle : inputStyle}
          placeholder="maria@ejemplo.com"
          aria-invalid={errors.email ? true : undefined}
          aria-describedby={errors.email ? 'email-error' : undefined}
        />
        {errors.email && (
          <p id="email-error" className={errorClass} style={errorStyle} role="alert">{errors.email}</p>
        )}
      </div>

      {/* Bloque 2: Ubicación con privacidad */}
      <div
        className="flex flex-col gap-4 p-6"
        style={{ borderRadius: 'var(--dz-radius-card)', backgroundColor: 'var(--dz-papel)', border: '1px solid var(--dz-borde)', boxShadow: 'var(--dz-shadow-sm)' }}
      >
        <div className="flex flex-col gap-1">
          <h2
            style={{ fontFamily: 'var(--font-dz-display)', fontWeight: 700, fontSize: 'var(--text-lg)', color: 'var(--dz-ink)' }}
          >
            Tu ubicación, con privacidad
          </h2>
          <p className="leading-[var(--leading-cuerpo)]" style={helperStyle}>
            No te pedimos tu dirección exacta ni el número de tu casa. Con el cruce de dos calles
            creamos un círculo de privacidad de unos 200 metros alrededor de tu zona — así
            apareces en el mapa sin revelar dónde vives exactamente.
          </p>
          <p className="leading-[var(--leading-cuerpo)]" style={helperStyle}>
            Si prefieres no indicarlas, déjalas vacías: tu perfil aparece igual en la lista de la
            comunidad, sin marca en el mapa, y quien quiera puede escribirte lo mismo.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <label htmlFor="calle1" className={labelClass} style={labelStyle}>
              Primera calle <span className="font-normal opacity-60">(opcional)</span>
            </label>
            <input
              id="calle1"
              type="text"
              maxLength={MAX_CALLE}
              value={calle1}
              onChange={e => handleCalle1Change(e.target.value)}
              onBlur={() => validarCampo('calle1')}
              className={inputBase}
              style={errors.calle1 || errorUbicacion ? inputErrorStyle : inputStyle}
              placeholder="Rúa do Príncipe"
              aria-invalid={errors.calle1 || errorUbicacion ? true : undefined}
              aria-describedby={errors.calle1 ? 'calle1-error' : errorUbicacion ? 'ubicacion-error' : undefined}
            />
            {errors.calle1 && (
              <p id="calle1-error" className={errorClass} style={errorStyle} role="alert">{errors.calle1}</p>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <label htmlFor="calle2" className={labelClass} style={labelStyle}>
              Segunda calle <span className="font-normal opacity-60">(opcional)</span>
            </label>
            <input
              id="calle2"
              type="text"
              maxLength={MAX_CALLE}
              value={calle2}
              onChange={e => handleCalle2Change(e.target.value)}
              onBlur={() => validarCampo('calle2')}
              className={inputBase}
              style={errors.calle2 || errorUbicacion ? inputErrorStyle : inputStyle}
              placeholder="Rúa Urzáiz"
              aria-invalid={errors.calle2 || errorUbicacion ? true : undefined}
              aria-describedby={errors.calle2 ? 'calle2-error' : errorUbicacion ? 'ubicacion-error' : undefined}
            />
            {errors.calle2 && (
              <p id="calle2-error" className={errorClass} style={errorStyle} role="alert">{errors.calle2}</p>
            )}
          </div>
        </div>

        {errorUbicacion && (
          <p id="ubicacion-error" className={errorClass} style={errorStyle} role="alert">{errorUbicacion}</p>
        )}

        <div className="flex flex-col gap-2">
          <label htmlFor="ciudad" className={labelClass} style={labelStyle}>
            Ciudad{requiredMark}
          </label>
          <select
            id="ciudad"
            required
            value={ciudad}
            onChange={e => { setCiudad(e.target.value); limpiarError('ciudad') }}
            onBlur={() => validarCampo('ciudad')}
            className={inputBase}
            style={errors.ciudad ? inputErrorStyle : inputStyle}
            aria-invalid={errors.ciudad ? true : undefined}
            aria-describedby={errors.ciudad ? 'ciudad-error' : undefined}
          >
            <option value="" disabled>Selecciona una ciudad</option>
            {CIUDADES.map(nombreCiudad => (
              <option key={nombreCiudad} value={nombreCiudad}>{nombreCiudad}</option>
            ))}
          </select>
          {errors.ciudad && (
            <p id="ciudad-error" className={errorClass} style={errorStyle} role="alert">{errors.ciudad}</p>
          )}
        </div>
      </div>

      {/* Bloque 3: Perfil y disponibilidad */}
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <label htmlFor="nombre" className={labelClass} style={labelStyle}>
            Nombre o alias{requiredMark}
          </label>
          <input
            id="nombre"
            type="text"
            required
            autoComplete="name"
            maxLength={MAX_NOMBRE}
            value={nombre}
            onChange={e => { setNombre(e.target.value); limpiarError('nombre') }}
            onBlur={() => validarCampo('nombre')}
            className={inputBase}
            style={errors.nombre ? inputErrorStyle : inputStyle}
            placeholder="Marta"
            aria-invalid={errors.nombre ? true : undefined}
            aria-describedby={errors.nombre ? 'nombre-error' : undefined}
          />
          {errors.nombre && (
            <p id="nombre-error" className={errorClass} style={errorStyle} role="alert">{errors.nombre}</p>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <span className={labelClass} style={labelStyle}>
            Foto <span className="font-normal opacity-60">(opcional)</span>
          </span>
          <div className="flex flex-wrap items-center gap-3">
            {/* El <input type="file"> nativo no se puede estilar y su texto ("Sin archivos
                seleccionados") no se puede traducir ni cambiar. Se oculta de la vista —no de
                los lectores de pantalla, que siguen viendo un campo de archivo con su label— y
                el <label> hace de botón. Es la misma técnica que usa el checkbox de RGPD de
                más abajo para agrandar su área de click. */}
            <input
              id="foto"
              ref={inputFotoRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={e => subirFoto(e.target.files?.[0])}
              className="sr-only"
            />
            <label
              htmlFor="foto"
              className="inline-flex cursor-pointer items-center px-5 py-3 font-semibold [font-size:var(--text-sm)] transition-colors duration-150 focus-within:outline-2 focus-within:outline-offset-2"
              style={{
                fontFamily: 'var(--font-dz-ui)',
                borderRadius: 'var(--dz-radius-input)',
                border: '1px solid var(--dz-borde)',
                backgroundColor: 'var(--dz-luz)',
                color: 'var(--dz-ink)',
                opacity: estadoFoto === 'subiendo' ? 0.6 : 1,
              }}
            >
              {fotoUrl ? 'Cambiar foto' : 'Elegir una foto'}
            </label>

            {estadoFoto === 'subiendo' && (
              <span style={helperStyle} aria-live="polite">Subiendo…</span>
            )}
            {estadoFoto === 'listo' && fotoUrl && (
              <span className="flex items-center gap-3" aria-live="polite">
                {/* eslint-disable-next-line @next/next/no-img-element -- previsualización de un archivo recién subido, fuera del pipeline de <Image>. */}
                <img
                  src={fotoUrl}
                  alt="Vista previa de tu foto"
                  width={44}
                  height={44}
                  className="h-11 w-11 rounded-full object-cover"
                  style={{ border: '1px solid var(--dz-borde)' }}
                />
                <button
                  type="button"
                  onClick={quitarFoto}
                  className="underline underline-offset-2 [font-size:var(--text-xs)]"
                  style={{ fontFamily: 'var(--font-dz-ui)', color: 'var(--dz-accent-text)', cursor: 'pointer' }}
                >
                  Quitar
                </button>
              </span>
            )}
          </div>

          {errorFoto && (
            <p className={errorClass} style={errorStyle} role="alert">{errorFoto}</p>
          )}

          <p className="leading-[var(--leading-cuerpo)]" style={helperStyle}>
            JPG, PNG o WebP. Le borramos los datos ocultos que traen las fotos del
            móvil —entre ellos el GPS del lugar donde se tomó— antes de guardarla. La revisamos
            a mano antes de publicarla, así que tarda un poco en aparecer en tu perfil.
          </p>
        </div>

        {/* Los dos atributos van en sitios distintos, y a propósito:

            · aria-describedby en el FIELDSET. El error es del grupo ("selecciona al menos
              una"), no de una casilla concreta. Puesto en cada input, un lector de pantalla
              releería el mensaje entero tres veces, una por opción. Era el único de los
              cinco errores del formulario sin `id` y sin nadie que lo referenciara: se
              anunciaba por su role="alert" al aparecer, pero después quedaba huérfano — al
              tabular hasta las casillas no había forma de volver a oírlo.

            · aria-invalid en CADA CASILLA, no en el fieldset. Un <fieldset> mapea a
              role="group", y ARIA no admite aria-invalid en ese rol (sí en role="radiogroup",
              que es otra cosa): ahí el atributo lo ignora el lector de pantalla. En un
              checkbox sí está soportado. No contradice al punto anterior — aria-invalid se
              anuncia como un estado corto ("no válido") al entrar en cada opción, no
              releyendo el mensaje, así que repetirlo por casilla no molesta como sí lo haría
              con describedby. Mismo criterio que CheckboxGroup en
              components/conocernos/form-fields.tsx. */}
        <fieldset
          className="flex flex-col gap-2"
          aria-describedby={errors.disponibilidad ? 'disponibilidad-error' : undefined}
        >
          <legend className={labelClass} style={labelStyle}>
            ¿Cómo te gustaría ayudar?{requiredMark}
          </legend>
          <div className="flex flex-col gap-2 mt-1">
            {ACTIVIDADES.map(actividad => (
              <label
                key={actividad.id}
                htmlFor={`actividad-${actividad.id}`}
                className="flex items-center gap-3 cursor-pointer"
              >
                <input
                  id={`actividad-${actividad.id}`}
                  type="checkbox"
                  checked={disponibilidad.includes(actividad.id)}
                  onChange={() => toggleActividad(actividad.id)}
                  aria-invalid={errors.disponibilidad ? true : undefined}
                  className="h-4 w-4 shrink-0 cursor-pointer"
                  style={{ accentColor: 'var(--dz-accent)' }}
                />
                <span style={{ fontFamily: 'var(--font-dz-ui)', fontSize: 'var(--text-sm)', color: 'var(--dz-ink)' }}>
                  {actividad.label}
                </span>
              </label>
            ))}
          </div>
          {errors.disponibilidad && (
            <p id="disponibilidad-error" className={errorClass} style={errorStyle} role="alert">
              {errors.disponibilidad}
            </p>
          )}
        </fieldset>
      </div>

      {/* Bloque 4: Contacto */}
      <div className="flex flex-col gap-2">
        <label htmlFor="contacto" className={labelClass} style={labelStyle}>
          Teléfono / WhatsApp <span className="font-normal opacity-60">(opcional)</span>
        </label>
        <input
          id="contacto"
          type="tel"
          autoComplete="tel"
          maxLength={MAX_CONTACTO}
          value={contacto}
          onChange={e => setContacto(e.target.value)}
          className={inputBase}
          style={inputStyle}
          placeholder="+34 600 123 456"
        />
        {/* Historial de este texto, para no volver atrás sin querer:
            (1) decía que dejar el campo vacío era lo que evitaba exponer el número — falso
                desde la migración 0010 (PII-01), corregido en 3a13a97;
            (2) decía "escríbenos y lo activamos" — cierto hasta que existió la casilla de
                abajo, que es la que decide la visibilidad. */}
        <p className="leading-[var(--leading-cuerpo)]" style={helperStyle}>
          Quien te vea podrá escribirte aunque no dejes tu número: verá un botón para enviarte
          un mensaje privado, que te llega por email.
        </p>

        <label
          htmlFor="mostrarContacto"
          className="flex items-center gap-3 cursor-pointer mt-1"
        >
          <input
            id="mostrarContacto"
            type="checkbox"
            checked={mostrarContacto}
            onChange={e => setMostrarContacto(e.target.checked)}
            className="h-4 w-4 shrink-0 cursor-pointer"
            style={{ accentColor: 'var(--dz-accent)' }}
          />
          <span style={{ fontFamily: 'var(--font-dz-ui)', fontSize: 'var(--text-sm)', color: 'var(--dz-ink)' }}>
            Mostrar mi teléfono en mi perfil del mapa
          </span>
        </label>
        <p className="leading-[var(--leading-cuerpo)]" style={helperStyle}>
          Si no la marcas, tu número no se muestra a nadie. Puedes cambiarlo cuando quieras
          desde{' '}
          <Link
            href="/comunidad/gestionar"
            className="underline underline-offset-2"
            style={{ color: 'var(--dz-accent-text)' }}
          >
            gestionar tu perfil
          </Link>
          .
        </p>
      </div>

      {/* RGPD */}
      <div className="flex items-start gap-2">
        {/* El input mide 16x16, por debajo del minimo de 24x24 de WCAG 2.2 AA
            (criterio 2.5.8), y a diferencia del resto de los checkboxes del sitio
            no esta envuelto por su label, asi que ese cuadradito era el unico
            objetivo compacto (auditoria responsive 2026-07-26). Este label
            envolvente le da 24x24 de area clickeable sin agrandar el visual.
            Va vacio a proposito: el nombre accesible lo sigue aportando el label
            de texto de abajo, asociado al mismo id. */}
        <label
          htmlFor="rgpd"
          className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center"
        >
          <input
            id="rgpd"
            type="checkbox"
            required
            checked={rgpd}
            onChange={e => { setRgpd(e.target.checked); limpiarError('rgpd') }}
            className="h-4 w-4 cursor-pointer"
            style={{ accentColor: 'var(--dz-accent)' }}
            aria-invalid={errors.rgpd ? true : undefined}
            aria-describedby={errors.rgpd ? 'rgpd-error' : undefined}
          />
        </label>
        <div className="flex flex-col gap-1">
          <label
            htmlFor="rgpd"
            className="[font-size:var(--text-xs)] leading-[var(--leading-cuerpo)] cursor-pointer"
            style={{ fontFamily: 'var(--font-dz-ui)', color: 'var(--dz-muted)' }}
          >
            {/* Una sola cadena: con el espacio aparte, los lectores de pantalla decían «lapolítica». */}
            {'He leído y acepto la '}
            <Link
              href="/politica-de-privacidad"
              className="underline underline-offset-2 transition-colors"
              style={{ color: 'var(--dz-accent-text)' }}
              target="_blank"
            >
              política de privacidad
            </Link>
            . Mis datos, incluida mi ubicación aproximada, serán tratados únicamente para
            conectarme con la comunidad.
          </label>
          {errors.rgpd && (
            <p id="rgpd-error" className={errorClass} style={errorStyle} role="alert">{errors.rgpd}</p>
          )}
        </div>
      </div>

      {/* Junto al botón y no arriba del todo: es donde está mirando quien acaba de pulsarlo. */}
      {status === 'error' && errorMsg && (
        <div
          className="p-4 [font-size:var(--text-sm)]"
          style={{ borderRadius: '8px', border: '1px solid var(--color-coral)', backgroundColor: 'var(--dz-luz)', color: 'var(--color-coral)' }}
          role="alert"
        >
          {errorMsg}
        </div>
      )}

      <button
        type="submit"
        disabled={status === 'loading' || estadoFoto === 'subiendo'}
        className="self-start inline-flex items-center justify-center px-8 py-4 font-bold [font-size:var(--text-sm)] tracking-[0.10em] uppercase disabled:opacity-60 disabled:cursor-not-allowed transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2"
        style={{
          fontFamily: 'var(--font-dz-ui)',
          borderRadius: '999px',
          backgroundColor: 'var(--dz-accent)',
          color: '#1A1410',
          outlineColor: 'var(--dz-ink)',
          boxShadow: 'var(--dz-shadow-md)',
        }}
      >
        {estadoFoto === 'subiendo'
          ? 'Subiendo tu foto…'
          : status === 'loading'
            ? 'Enviando…'
            : 'Unirme al mapa de la comunidad'}
      </button>
    </form>
  )
}
