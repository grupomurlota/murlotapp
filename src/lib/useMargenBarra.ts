import { useLayoutEffect, type RefObject } from 'react'

/** Una barra más alta que esta parte de la pantalla (letra muy grande, «Sin señal») taparía lo que se captura. */
export const PARTE_MAXIMA = 0.4
/** Aire entre la barra y lo que recibe el foco. */
const AIRE = 8
const MARGEN = { arriba: 'scrollPaddingTop', abajo: 'scrollPaddingBottom' } as const

/**
 * Le dice a la página cuánto tapa una barra fija. Así, lo que recibe el foco (un campo, un renglón, una
 * confirmación) queda siempre a la vista, aunque la barra crezca con «Sin señal» o con letra grande.
 * La que quedaría demasiado alta se marca con `data-alta`, para que su clase la suelte y se desplace con la página.
 * Si la barra no siempre está, `presente` dice cuándo sí.
 */
export function useMargenBarra(barra: RefObject<HTMLElement | null>, lado: keyof typeof MARGEN = 'arriba', presente = true): void {
  useLayoutEffect(() => {
    const elemento = barra.current
    if (!elemento || !presente) return
    const margen = MARGEN[lado]
    const raiz = document.documentElement
    const anterior = raiz.style[margen]
    const medir = () => {
      elemento.toggleAttribute('data-alta', elemento.offsetHeight > window.innerHeight * PARTE_MAXIMA)
      // Con el celular acostado la barra se desplaza con la página, y en pantallas anchas no se dibuja.
      const fija = ['sticky', 'fixed'].includes(getComputedStyle(elemento).position) && elemento.offsetHeight > 0
      raiz.style[margen] = fija ? `${elemento.offsetHeight + AIRE}px` : ''
    }
    medir()
    const observador = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(medir)
    observador?.observe(elemento)
    window.addEventListener('resize', medir)
    return () => {
      observador?.disconnect()
      window.removeEventListener('resize', medir)
      raiz.style[margen] = anterior
    }
  }, [barra, lado, presente])
}
