/** En el mapa la foto se ve a 48 px: con esto sobra incluso en pantallas de alta densidad. */
const LADO_MAXIMO = 512

/**
 * Endereza y achica la foto en el navegador, antes de subirla.
 *
 * Los móviles guardan las fotos verticales acostadas y anotan en el EXIF cómo girarlas. El
 * servidor borra el EXIF por privacidad, así que sin este paso se publicaban de lado. De paso
 * entran las fotos de cámara, que suelen superar los 4 MB que admite la subida.
 *
 * Si el navegador no puede procesarla se devuelve tal cual, y decide el servidor.
 */
export async function prepararFoto(archivo: File): Promise<Blob> {
  const url = URL.createObjectURL(archivo)
  try {
    const imagen = new Image()
    imagen.src = url
    await imagen.decode()

    // naturalWidth y drawImage ya aplican el giro del EXIF.
    const escala = Math.min(1, LADO_MAXIMO / Math.max(imagen.naturalWidth, imagen.naturalHeight))
    const lienzo = document.createElement('canvas')
    lienzo.width = Math.round(imagen.naturalWidth * escala)
    lienzo.height = Math.round(imagen.naturalHeight * escala)

    const contexto = lienzo.getContext('2d')
    if (!contexto) return archivo
    contexto.imageSmoothingQuality = 'high'
    // JPEG no tiene transparencia: sin este fondo, un PNG recortado saldría sobre negro.
    contexto.fillStyle = 'white'
    contexto.fillRect(0, 0, lienzo.width, lienzo.height)
    contexto.drawImage(imagen, 0, 0, lienzo.width, lienzo.height)

    const reducida = await new Promise<Blob | null>((resolver) => {
      lienzo.toBlob(resolver, 'image/jpeg', 0.85)
    })
    return reducida ?? archivo
  } catch {
    return archivo
  } finally {
    URL.revokeObjectURL(url)
  }
}
