/** El mismo enlace para todo el mundo, o uno por tienda cuando la app está en las dos. */
export type EnlaceApp = string | { ios: string; android: string }

export type AppUtil = {
  nombre: string
  descripcion: string
  plataformas: string
  icono: string
  link: EnlaceApp
}

const tiendas = (idApple: string, paqueteAndroid: string): EnlaceApp => ({
  ios: `https://apps.apple.com/es/app/id${idApple}`,
  android: `https://play.google.com/store/apps/details?id=${paqueteAndroid}`,
})

/**
 * La tienda que le sirve a quien mira: App Store desde un aparato de Apple, Google Play desde
 * cualquier otro. Con un solo enlace por tarjeta, media audiencia llegaba a una tienda desde la
 * que no podía instalar nada.
 */
export function enlaceParaDispositivo(enlace: EnlaceApp, userAgent: string): string {
  if (typeof enlace === 'string') return enlace
  // "Macintosh" cubre también al iPad, que se presenta como un Mac.
  return /iPhone|iPad|iPod|Macintosh/.test(userAgent) ? enlace.ios : enlace.android
}

export type CiudadKey = 'vigo' | 'coruna' | 'santiago' | 'lugo' | 'pontevedra'

export const CIUDADES: { key: CiudadKey; label: string; imagen: string }[] = [
  { key: 'vigo', label: 'Vigo', imagen: '/images/apps%20ciudades/vigo1.jpg' },
  { key: 'coruna', label: 'A Coruña', imagen: '/images/apps%20ciudades/coruna1.jpg' },
  { key: 'santiago', label: 'Santiago', imagen: '/images/apps%20ciudades/santiago1.jpg' },
  { key: 'lugo', label: 'Lugo', imagen: '/images/apps%20ciudades/lugo1.jpg' },
  { key: 'pontevedra', label: 'Pontevedra', imagen: '/images/apps%20ciudades/pontevedra1.jpg' },
]

export type NumeroEmergencia = { numero: string; servicio: string }

export const NUMEROS_EMERGENCIA: NumeroEmergencia[] = [
  { numero: '112', servicio: 'Emergencias generales' },
  { numero: '091', servicio: 'Policía Nacional' },
  { numero: '062', servicio: 'Guardia Civil' },
  { numero: '092', servicio: 'Policía Local' },
  { numero: '061', servicio: 'Emergencias sanitarias' },
  { numero: '080', servicio: 'Bomberos' },
]

// Apps compartidas entre varias ciudades — misma referencia de objeto en cada LOCAL_APPS
// donde corresponda, igual que en el diseño de referencia.
const MOBT: AppUtil = {
  nombre: 'MoBT',
  descripcion: 'paga con el móvil el bus interurbano de la Xunta (QR, descuentos automáticos)',
  plataformas: 'iOS · Android',
  icono: '🎫',
  link: tiendas('6503000458', 'gal.xunta.maas'),
}

const VIAQUA: AppUtil = {
  nombre: 'Viaqua',
  descripcion: 'factura y lecturas del agua',
  plataformas: 'iOS · Android · Web',
  icono: '🚰',
  link: tiendas('6445989114', 'com.synectic.synectic_agbar'),
}

const AQUALIA: AppUtil = {
  nombre: 'Aqualia',
  descripcion: 'factura y gestión del suministro de agua',
  plataformas: 'iOS · Android · Web',
  icono: '🌊',
  link: tiendas('1434522746', 'com.cmc.aqualiacontact.fcc'),
}

const EMALCSA: AppUtil = {
  nombre: 'Emalcsa',
  descripcion: 'factura y consumo de agua (A Coruña)',
  plataformas: 'Web',
  icono: '💧',
  link: 'https://www.emalcsa.es',
}

const ESPINA_DELFIN: AppUtil = {
  nombre: 'Espina & Delfín',
  descripcion: 'consumos y lecturas de agua',
  plataformas: 'Web',
  icono: '🪣',
  link: 'https://www.espinaydelfin.com/',
}

export const LOCAL_APPS: Record<CiudadKey, AppUtil[]> = {
  vigo: [
    {
      nombre: 'Passvigo',
      descripcion: 'tarjeta monedero del bus urbano (Vitrasa)',
      plataformas: 'iOS · Android · Web',
      icono: '🚌',
      link: 'https://passvigo.vigo.org/',
    },
    MOBT,
    {
      nombre: 'GasAll',
      descripcion: 'gasolineras más baratas cerca de ti',
      plataformas: 'iOS · Android',
      icono: '⛽',
      link: tiendas('296739784', 'com.gasall'),
    },
    AQUALIA,
    VIAQUA,
    ESPINA_DELFIN,
  ],
  coruna: [
    {
      nombre: 'App Coruña',
      descripcion: 'trámites municipales y bus urbano',
      plataformas: 'iOS · Android · Web',
      icono: '🚏',
      link: tiendas('1672232972', 'org.coruna.appcoruna'),
    },
    MOBT,
    EMALCSA,
    VIAQUA,
    AQUALIA,
  ],
  santiago: [
    {
      nombre: 'Concello de Santiago',
      descripcion: 'sede electrónica y bus urbano',
      plataformas: 'iOS · Android',
      icono: '🏢',
      link: tiendas('6502519284', 'com.concello.santiago'),
    },
    MOBT,
    VIAQUA,
    AQUALIA,
    EMALCSA,
  ],
  lugo: [
    {
      nombre: 'Concello de Lugo',
      descripcion: 'trámites municipales y bus urbano',
      plataformas: 'iOS · Android · Web',
      icono: '🧱',
      link: 'https://www.lugo.gal/portal/',
    },
    MOBT,
    AQUALIA,
    VIAQUA,
  ],
  pontevedra: [
    {
      nombre: 'Concello de Pontevedra',
      descripcion: 'actividades municipales y avisos de servicios',
      plataformas: 'Web',
      icono: '📅',
      link: 'https://www.pontevedra.gal/',
    },
    MOBT,
    VIAQUA,
    AQUALIA,
    ESPINA_DELFIN,
  ],
}

export type CategoriaNacional = {
  key: string
  label: string
  apps: AppUtil[]
}

export const NATIONAL_CATEGORIES: CategoriaNacional[] = [
  {
    key: 'identidad',
    label: 'Identidad y Trámites',
    apps: [
      { nombre: 'Cl@ve', descripcion: 'identificación digital ante la Administración', plataformas: 'iOS · Android · Web', icono: '🔑', link: tiendas('842624380', 'es.aeat.pin24h') },
      { nombre: 'Carpeta Ciudadana', descripcion: 'documentos y trámites con el Estado', plataformas: 'iOS · Android · Web', icono: '🗂️', link: tiendas('1555943725', 'es.gob.carpeta') },
      { nombre: 'AEAT', descripcion: 'declaración de la Renta y datos fiscales', plataformas: 'iOS · Android · Web', icono: '🧾', link: tiendas('737744527', 'es.aeat.dgc.mobile') },
      { nombre: 'Importass', descripcion: 'vida laboral y afiliación a la Seg. Social', plataformas: 'iOS · Android · Web', icono: '🗄️', link: tiendas('6502392871', 'gov.es.segsocial.importass.android') },
      { nombre: 'miDGT', descripcion: 'permiso de conducir y canje de licencia', plataformas: 'iOS · Android · Web', icono: '🚘', link: tiendas('1463054197', 'com.dgt.midgt') },
      { nombre: 'MiDNI', descripcion: 'DNI digitalizado en el móvil', plataformas: 'iOS · Android · Web', icono: '🪪', link: tiendas('6477598076', 'es.gob.interior.policia.midni') },
      { nombre: 'Extranjería Cita Previa', descripcion: 'cita para la TIE y el NIE', plataformas: 'Web · Android', icono: '🛂', link: 'https://sede.administracionespublicas.gob.es/icpplus/index.html' },
    ],
  },
  {
    key: 'salud',
    label: 'Salud',
    apps: [
      { nombre: 'ÉSaúde', descripcion: 'cita médica e informes del SERGAS', plataformas: 'iOS · Android · Web', icono: '🩺', link: tiendas('1154478913', 'es.sergas.appbox') },
    ],
  },
  {
    key: 'empleo',
    label: 'Empleo',
    apps: [
      { nombre: 'InfoJobs', descripcion: 'ofertas de empleo en toda España', plataformas: 'iOS · Android · Web', icono: '💼', link: tiendas('382581206', 'net.infojobs.mobile.android') },
      { nombre: 'LinkedIn', descripcion: 'red profesional y networking', plataformas: 'iOS · Android · Web', icono: '🔗', link: tiendas('288429040', 'com.linkedin.android') },
      { nombre: 'Emprego Galicia', descripcion: 'servicio público de empleo de la Xunta', plataformas: 'iOS · Android · Web', icono: '📋', link: tiendas('660198858', 'es.xunta.emprego.mobem') },
    ],
  },
  {
    key: 'movilidad',
    label: 'Viajes y Transporte',
    apps: [
      // "Nueva Renfe": desde el 25 de enero de 2027 los viajes solo salen en esta app, no en la anterior.
      { nombre: 'Renfe', descripcion: 'billetes de tren y asistencia de viaje', plataformas: 'iOS · Android · Web', icono: '🚆', link: tiendas('6830144423', 'com.renfeviajeros.ticket.nsv') },
      { nombre: 'BlaBlaCar', descripcion: 'viaje compartido en coche', plataformas: 'iOS · Android · Web', icono: '🚗', link: tiendas('341329033', 'com.comuto') },
      { nombre: 'Skyscanner', descripcion: 'comparar tarifas de vuelos', plataformas: 'iOS · Android · Web', icono: '✈️', link: tiendas('415458524', 'net.skyscanner.android.main') },
    ],
  },
  {
    key: 'hogar',
    label: 'Clima y Hogar',
    apps: [
      { nombre: 'MeteoGalicia', descripcion: 'pronóstico oficial para Galicia', plataformas: 'iOS · Android · Web', icono: '🌦', link: tiendas('895754916', 'es.xunta.meteogalicia') },
      { nombre: 'Endesa', descripcion: 'alta de luz y gas del hogar', plataformas: 'iOS · Android · Web', icono: '⚡', link: tiendas('602095382', 'es.awg.movilidadEOL') },
      { nombre: 'Naturgy', descripcion: 'alta de luz y gas del hogar', plataformas: 'iOS · Android · Web', icono: '🔥', link: tiendas('1053505418', 'com.gnf.apm') },
      { nombre: 'Correos', descripcion: 'seguimiento de paquetes y correo', plataformas: 'iOS · Android · Web', icono: '📦', link: tiendas('6478281790', 'es.correos.app') },
    ],
  },
  {
    key: 'telco',
    label: 'Telefonía, Fibra y TV',
    apps: [
      { nombre: 'Mi Movistar', descripcion: 'gestiona tu línea, factura y datos móviles', plataformas: 'iOS · Android · Web', icono: '📱', link: tiendas('1246644017', 'com.movistar.android.mimovistar.es') },
      { nombre: 'Mi Vodafone', descripcion: 'gestiona tu línea, factura y datos móviles', plataformas: 'iOS · Android · Web', icono: '📶', link: tiendas('455655421', 'es.vodafone.mobile.mivodafone') },
      { nombre: 'Mi R', descripcion: 'gestiona tu línea de fibra y móvil (R)', plataformas: 'iOS · Android · Web', icono: '📡', link: tiendas('969471182', 'com.mundor.apps.cliente.autenticacion') },
      { nombre: 'Mi Digi', descripcion: 'gestiona tu línea, factura y datos móviles', plataformas: 'iOS · Android · Web', icono: '🌐', link: tiendas('1520048638', 'es.digimobil.micuenta') },
      { nombre: 'Mi Yoigo', descripcion: 'gestiona tu línea, factura y datos móviles', plataformas: 'iOS · Android', icono: '☎️', link: tiendas('1055643389', 'com.yoigo.miyoigo') },
      { nombre: 'Mi Orange', descripcion: 'gestiona tu línea, factura y datos móviles', plataformas: 'iOS · Android · Web', icono: '🍊', link: tiendas('379866108', 'com.orange.miorange') },
      { nombre: 'Mi Jazztel', descripcion: 'gestiona tu línea de fibra y factura', plataformas: 'iOS · Android · Web', icono: '🎷', link: tiendas('1264689297', 'com.orange.bluu.jazztel') },
      { nombre: 'MasOrange', descripcion: 'portal del grupo Orange · MasMóvil', plataformas: 'Web', icono: '🧡', link: 'https://masorange.es/' },
      { nombre: 'Movistar Plus+', descripcion: 'televisión y streaming de Movistar', plataformas: 'iOS · Android · Web', icono: '▶️', link: tiendas('540674767', 'es.plus.yomvi') },
      { nombre: 'Orange TV', descripcion: 'televisión y streaming de Orange', plataformas: 'iOS · Android · Web', icono: '📺', link: tiendas('690042828', 'com.orange.es.orangetv') },
      { nombre: 'TV comigo (R)', descripcion: 'televisión y streaming de R', plataformas: 'iOS · Android · Web', icono: '🎬', link: tiendas('6476142628', 'com.agilecontent.ottplatform.tvcomigo.mobile') },
      { nombre: 'Vodafone TV', descripcion: 'televisión y streaming de Vodafone', plataformas: 'iOS · Android · Web', icono: '📹', link: tiendas('1043023087', 'es.vodafone.tvonline') },
    ],
  },
]
