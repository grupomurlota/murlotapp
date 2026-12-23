import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router'

/**
 * Al cambiar de pantalla, el enlace que se tocó suele desaparecer y el foco se pierde. Lo lleva al
 * contenido nuevo; si sigue en la barra o la pantalla ya lo puso en otro lado, no lo mueve.
 */
export function useFocoAlNavegar() {
  const contenido = useRef<HTMLElement>(null)
  const { pathname } = useLocation()
  const anterior = useRef(pathname)
  useEffect(() => {
    if (anterior.current === pathname) return
    anterior.current = pathname
    if (document.activeElement === document.body) contenido.current?.focus({ preventScroll: true })
  }, [pathname])
  return contenido
}
