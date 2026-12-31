// Entrada por terminal compartida por los scripts de contraseña de /admin.
// Todo lo que se muestra va a stderr: stdout queda libre para el resultado.

// Node avisa que el .ts compartido con el login no declara tipo de módulo. Es inofensivo, pero
// el aviso se imprime en medio de la pregunta por la contraseña.
process.removeAllListeners('warning')

export function salirConError(mensaje) {
  console.error(mensaje)
  process.exit(1)
}

/** Pide un valor sin mostrarlo. Los espacios, tildes y ñ se conservan tal como se escriben. */
export function pedirOculto(etiqueta) {
  const { stdin } = process
  return new Promise((resolve) => {
    let valor = ''
    process.stderr.write(etiqueta)
    stdin.setEncoding('utf8')
    stdin.setRawMode(true)
    stdin.resume()

    const terminar = () => {
      stdin.off('data', alRecibir)
      stdin.setRawMode(false)
      stdin.pause()
      process.stderr.write('\n')
    }

    const alRecibir = (texto) => {
      if (texto.startsWith('\u001b')) return // flechas y otras teclas especiales
      for (const c of texto) {
        if (c === '\u0003') {
          terminar()
          salirConError('Cancelado.')
        }
        if (c === '\r' || c === '\n') {
          terminar()
          resolve(valor)
          return
        }
        if (c === '\u007f' || c === '\b') valor = [...valor].slice(0, -1).join('')
        else if (c >= ' ') valor += c
      }
    }
    stdin.on('data', alRecibir)
  })
}
