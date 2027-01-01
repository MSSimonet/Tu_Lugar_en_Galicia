/**
 * Lleva el foco a un elemento y lo deja en el centro de la pantalla.
 *
 * Sirve para el primer campo con error y también como `ref` del aviso que reemplaza a un
 * formulario ya enviado: el botón desaparece con el formulario, así que el foco caía en <body>
 * y, si el formulario era largo, la vista quedaba en el pie de página sin señal de que se envió.
 */
export function llevarFocoA(elemento: HTMLElement | null | undefined): void {
  if (!elemento) return
  const menosMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  elemento.focus({ preventScroll: true })
  elemento.scrollIntoView({ block: 'center', behavior: menosMovimiento ? 'auto' : 'smooth' })
}
