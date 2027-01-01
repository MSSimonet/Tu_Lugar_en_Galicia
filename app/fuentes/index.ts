import localFont from 'next/font/local'

/**
 * Fuentes de la web, servidas desde el repo.
 *
 * Antes venían de next/font/google, que las descarga de Google en CADA build: si esa descarga
 * fallaba, fallaba el despliegue. Son los mismos archivos que ya se servían (subconjuntos latin
 * y latin-ext de Google Fonts), así que la web se ve igual. Licencia en ./OFL.txt.
 *
 * CÓMO ESTÁ ARMADO. Cada familia son dos llamadas, una por subconjunto. next/font llama a la
 * familia como a la constante (`inter`), y la llamada `…Ext` se suma a ella con el mismo
 * font-family: si se renombra una constante, hay que cambiar también ese valor. El unicode-range
 * hace que el navegador use latin-ext solo para los caracteres que latin no trae. next/font exige
 * literales en cada llamada: por eso los rangos se repiten y no pueden salir a una constante.
 *
 * En los componentes, usar siempre var(--font-*): el nombre real ('Inter', 'Cormorant Garamond')
 * ya no existe como familia.
 *
 * preload: false en las tres familias que solo existen como fallback dentro de un token y en todos
 * los latin-ext: sin él se descargarían en cada visita para no usarse (auditoría 2026-07-25, I6).
 * Un nombre con un carácter que latin no trae ("Łukasz") pide su latin-ext en ese momento.
 */

// Plus Jakarta Sans. Solo fallback de --font-ui.
const plusJakarta = localFont({
  src: [
    { path: './plus-jakarta-sans-latin.woff2', weight: '300 700', style: 'normal' },
  ],
  variable: '--font-plus-jakarta',
  display: 'swap',
  preload: false,
  adjustFontFallback: 'Arial',
  declarations: [
    { prop: 'unicode-range', value: 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD' },
  ],
})
const plusJakartaExt = localFont({
  src: [
    { path: './plus-jakarta-sans-latin-ext.woff2', weight: '300 700', style: 'normal' },
  ],
  variable: '--font-plus-jakarta-ext',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: 'font-family', value: 'plusJakarta' },
    { prop: 'unicode-range', value: 'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF' },
  ],
})

// Cormorant Garamond. Firma y acentos editoriales: primaria de --font-titular.
const cormorant = localFont({
  src: [
    { path: './cormorant-garamond-latin.woff2', weight: '400 500', style: 'normal' },
    { path: './cormorant-garamond-latin-italic.woff2', weight: '400 500', style: 'italic' },
  ],
  variable: '--font-cormorant',
  display: 'swap',
  preload: true,
  adjustFontFallback: 'Times New Roman',
  declarations: [
    { prop: 'unicode-range', value: 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD' },
  ],
})
const cormorantExt = localFont({
  src: [
    { path: './cormorant-garamond-latin-ext.woff2', weight: '400 500', style: 'normal' },
    { path: './cormorant-garamond-latin-ext-italic.woff2', weight: '400 500', style: 'italic' },
  ],
  variable: '--font-cormorant-ext',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: 'font-family', value: 'cormorant' },
    { prop: 'unicode-range', value: 'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF' },
  ],
})

// Jost. Solo fallback de --font-dz-display.
const jost = localFont({
  src: [
    { path: './jost-latin.woff2', weight: '600 900', style: 'normal' },
  ],
  variable: '--font-jost',
  display: 'swap',
  preload: false,
  adjustFontFallback: 'Arial',
  declarations: [
    { prop: 'unicode-range', value: 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD' },
  ],
})
const jostExt = localFont({
  src: [
    { path: './jost-latin-ext.woff2', weight: '600 900', style: 'normal' },
  ],
  variable: '--font-jost-ext',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: 'font-family', value: 'jost' },
    { prop: 'unicode-range', value: 'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF' },
  ],
})

// Unbounded. Display de Deslumbrante: primaria de --font-dz-display.
const unbounded = localFont({
  src: [
    { path: './unbounded-latin.woff2', weight: '500 800', style: 'normal' },
  ],
  variable: '--font-unbounded',
  display: 'swap',
  preload: true,
  adjustFontFallback: 'Arial',
  declarations: [
    { prop: 'unicode-range', value: 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD' },
  ],
})
const unboundedExt = localFont({
  src: [
    { path: './unbounded-latin-ext.woff2', weight: '500 800', style: 'normal' },
  ],
  variable: '--font-unbounded-ext',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: 'font-family', value: 'unbounded' },
    { prop: 'unicode-range', value: 'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF' },
  ],
})

// Inter. UI y cuerpo de toda la web: primaria de --font-dz-ui y --font-ui.
const inter = localFont({
  src: [
    { path: './inter-latin.woff2', weight: '400 700', style: 'normal' },
  ],
  variable: '--font-inter',
  display: 'swap',
  preload: true,
  adjustFontFallback: 'Arial',
  declarations: [
    { prop: 'unicode-range', value: 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD' },
  ],
})
const interExt = localFont({
  src: [
    { path: './inter-latin-ext.woff2', weight: '400 700', style: 'normal' },
  ],
  variable: '--font-inter-ext',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: 'font-family', value: 'inter' },
    { prop: 'unicode-range', value: 'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF' },
  ],
})

// Playfair Display. Itálicas reales de acento.
const playfair = localFont({
  src: [
    { path: './playfair-display-latin.woff2', weight: '700 900', style: 'normal' },
    { path: './playfair-display-latin-italic.woff2', weight: '700 900', style: 'italic' },
  ],
  variable: '--font-playfair',
  display: 'swap',
  preload: true,
  adjustFontFallback: 'Times New Roman',
  declarations: [
    { prop: 'unicode-range', value: 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD' },
  ],
})
const playfairExt = localFont({
  src: [
    { path: './playfair-display-latin-ext.woff2', weight: '700 900', style: 'normal' },
    { path: './playfair-display-latin-ext-italic.woff2', weight: '700 900', style: 'italic' },
  ],
  variable: '--font-playfair-ext',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: 'font-family', value: 'playfair' },
    { prop: 'unicode-range', value: 'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF' },
  ],
})

// Lato. Solo fallback de --font-dz-ui. No es variable: un archivo por peso.
const lato = localFont({
  src: [
    { path: './lato-latin-400.woff2', weight: '400', style: 'normal' },
    { path: './lato-latin-700.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-lato',
  display: 'swap',
  preload: false,
  adjustFontFallback: 'Arial',
  declarations: [
    { prop: 'unicode-range', value: 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD' },
  ],
})
const latoExt = localFont({
  src: [
    { path: './lato-latin-ext-400.woff2', weight: '400', style: 'normal' },
    { path: './lato-latin-ext-700.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-lato-ext',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: 'font-family', value: 'lato' },
    { prop: 'unicode-range', value: 'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF' },
  ],
})

/** Clases para <html>: definen las variables --font-* que usan los tokens de globals.css. */
export const clasesDeFuentes = [
  plusJakarta, plusJakartaExt,
  cormorant, cormorantExt,
  jost, jostExt,
  unbounded, unboundedExt,
  inter, interExt,
  playfair, playfairExt,
  lato, latoExt,
].map(fuente => fuente.variable).join(' ')
