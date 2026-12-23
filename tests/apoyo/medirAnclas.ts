import { vi } from 'vitest'

interface Medida {
  top: number
  height: number
  left?: number
  width?: number
}

/**
 * jsdom no acomoda nada. Hace que cada elemento con `data-recorrido` mida lo que diga el mapa (`null`: 0 × 0,
 * como oculto). Lo que no esté en el mapa mide 360 × 80 en `top: 137`. Pone `window.innerHeight`, el alto de la
 * tarjeta (`scrollHeight` del diálogo) y un `scrollIntoView` espiado. Regresa cómo deshacerlo y el espía.
 */
export function medirAnclas(
  medidas: Record<string, Medida | null>,
  { innerHeight = 740, altoTarjeta = 316 }: { innerHeight?: number; altoTarjeta?: number } = {},
) {
  const prototipo = Element.prototype
  const medir = prototipo.getBoundingClientRect
  const alto = Object.getOwnPropertyDescriptor(prototipo, 'scrollHeight')
  const mover = Object.getOwnPropertyDescriptor(prototipo, 'scrollIntoView')
  const ventana = window.innerHeight
  const desplazo = vi.fn<(opciones?: ScrollIntoViewOptions) => void>()

  prototipo.getBoundingClientRect = function (this: Element) {
    const nombre = this.getAttribute('data-recorrido')
    if (nombre === null) return medir.call(this)
    const medida = nombre in medidas ? medidas[nombre] : { top: 137, height: 80 }
    if (!medida) return new DOMRect(0, 0, 0, 0)
    return new DOMRect(medida.left ?? 0, medida.top, medida.width ?? 360, medida.height)
  }
  Object.defineProperty(prototipo, 'scrollHeight', {
    configurable: true,
    get(this: Element) {
      return this.getAttribute('role') === 'dialog' ? altoTarjeta : 0
    },
  })
  Object.defineProperty(prototipo, 'scrollIntoView', { configurable: true, writable: true, value: desplazo })
  window.innerHeight = innerHeight

  const deshacer = () => {
    prototipo.getBoundingClientRect = medir
    if (alto) Object.defineProperty(prototipo, 'scrollHeight', alto)
    if (mover) Object.defineProperty(prototipo, 'scrollIntoView', mover)
    else Reflect.deleteProperty(prototipo, 'scrollIntoView')
    window.innerHeight = ventana
  }
  return { deshacer, desplazo }
}
