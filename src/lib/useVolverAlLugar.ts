import { useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router'

/** Si en este tiempo la pantalla no volvió a tener su altura, se queda donde está. */
const ESPERA_MS = 3_000
/** Lo que dice que la persona ya está usando la pantalla. */
export const DE_LA_PERSONA = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const

/**
 * Al volver, `ScrollRestoration` pone la pantalla donde estaba, pero aquí las listas se leen del celular
 * y en ese momento todavía no están: la página es corta y se queda arriba. Esto espera a que crezca y
 * entonces la acomoda, salvo que la persona ya la haya movido.
 */
export function useVolverAlLugar(): void {
  const { key } = useLocation()
  const tipo = useNavigationType()
  const lugares = useRef(new Map<string, number>())
  // `useLayoutEffect`: el cambio de pantalla mueve la página y ese aviso no debe anotarse en la anterior.
  useLayoutEffect(() => {
    const lugar = tipo === 'POP' ? (lugares.current.get(key) ?? 0) : 0
    let esperando = lugar > window.scrollY
    const anotar = () => {
      if (!esperando) lugares.current.set(key, window.scrollY)
    }
    const soltar = () => {
      esperando = false
    }
    window.addEventListener('scroll', anotar, { passive: true })
    if (!esperando) return () => window.removeEventListener('scroll', anotar)

    const crece = new ResizeObserver(() => {
      if (!esperando || document.documentElement.scrollHeight - window.innerHeight < lugar) return
      soltar()
      window.scrollTo(0, lugar)
    })
    crece.observe(document.body)
    const reloj = setTimeout(soltar, ESPERA_MS)
    for (const evento of DE_LA_PERSONA) window.addEventListener(evento, soltar, { passive: true })
    return () => {
      window.removeEventListener('scroll', anotar)
      for (const evento of DE_LA_PERSONA) window.removeEventListener(evento, soltar)
      clearTimeout(reloj)
      crece.disconnect()
    }
  }, [key, tipo])
}
