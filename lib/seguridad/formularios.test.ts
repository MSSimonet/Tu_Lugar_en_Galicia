import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { describe, it, expect } from 'vitest'

/**
 * Ningún <form> puede enviarse por GET si el JavaScript no llega a ejecutarse.
 *
 * Un <form> sin `method` usa GET: si React no hidrata, `preventDefault()` nunca corre y el
 * navegador pone los campos en la URL, que queda en el historial y en los logs del servidor.
 * Pasó con el email y la contraseña de /admin/login. Con POST viajan en el cuerpo.
 */

const RAIZ = process.cwd()
const CARPETAS = ['app', 'components']

function archivosTsx(): string[] {
  return CARPETAS.flatMap(carpeta =>
    readdirSync(path.join(RAIZ, carpeta), { recursive: true, encoding: 'utf8' })
      .filter(archivo => archivo.endsWith('.tsx'))
      .map(archivo => path.join(carpeta, archivo)),
  )
}

function atributo(etiqueta: ts.JsxOpeningLikeElement, nombre: string): string | undefined {
  for (const prop of etiqueta.attributes.properties) {
    if (!ts.isJsxAttribute(prop) || prop.name.getText() !== nombre) continue
    return prop.initializer && ts.isStringLiteral(prop.initializer)
      ? prop.initializer.text.toLowerCase()
      : 'no-literal'
  }
  return undefined
}

function revisar(codigo: string, archivo: string) {
  const fuente = ts.createSourceFile(archivo, codigo, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const problemas: string[] = []
  let formularios = 0

  const visitar = (nodo: ts.Node): void => {
    if (ts.isJsxOpeningElement(nodo) || ts.isJsxSelfClosingElement(nodo)) {
      const linea = fuente.getLineAndCharacterOfPosition(nodo.getStart()).line + 1
      if (nodo.tagName.getText() === 'form') {
        formularios += 1
        if (atributo(nodo, 'method') !== 'post') problemas.push(`${archivo}:${linea} <form> sin method="post"`)
      }
      // formMethod en un botón pisa el method del formulario.
      const formMethod = atributo(nodo, 'formMethod')
      if (formMethod !== undefined && formMethod !== 'post') {
        problemas.push(`${archivo}:${linea} formMethod distinto de "post"`)
      }
    }
    ts.forEachChild(nodo, visitar)
  }
  visitar(fuente)

  return { formularios, problemas }
}

describe('formularios sin JavaScript', () => {
  it('todos los <form> de la web declaran method="post"', () => {
    // Act
    const resultados = archivosTsx().map(archivo =>
      revisar(readFileSync(path.join(RAIZ, archivo), 'utf8'), archivo),
    )

    // Assert — el conteo evita que la prueba pase por no haber encontrado ninguno
    expect(resultados.reduce((total, r) => total + r.formularios, 0)).toBeGreaterThan(0)
    expect(resultados.flatMap(r => r.problemas)).toEqual([])
  })

  it.each([
    ['sin method', '<form onSubmit={f} />'],
    ['con method="get"', '<form method="get" />'],
    ['con un botón que fuerza GET', '<form method="post"><button formMethod="get" /></form>'],
  ])('detecta un formulario %s', (_caso, jsx) => {
    expect(revisar(`const x = ${jsx}`, 'ejemplo.tsx').problemas).toHaveLength(1)
  })
})
