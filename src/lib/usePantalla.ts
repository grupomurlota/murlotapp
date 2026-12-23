import { createContext, useContext, useLayoutEffect, type Dispatch, type SetStateAction } from 'react'

/** Lo que una pantalla le dice al marco (barra de arriba, título) mientras está abierta. */
export interface DatosPantalla {
  /** Cambia el título de la ruta, por ejemplo por el nombre de la parvada. */
  titulo?: string
  /** La pantalla dibuja su propio h1 y el marco no pone el suyo. */
  tituloPropio?: boolean
  /** Estado corto a la derecha de la barra («Guardado»). Solo en pantallas con flecha para volver. */
  estado?: string
  /** `exito` y `error` llevan ícono además del color. */
  tono?: 'neutro' | 'exito' | 'error'
}

/** Lo da el marco (LayoutCentros, LayoutMando). */
export const ContextoPantalla = createContext<Dispatch<SetStateAction<DatosPantalla | null>> | null>(null)

/** Pone el título y el estado de la barra; al salir de la pantalla se quitan solos. Sin marco no hace nada. */
export function usePantalla({ titulo, tituloPropio, estado, tono }: DatosPantalla): void {
  const fijar = useContext(ContextoPantalla)
  useLayoutEffect(() => {
    if (!fijar) return
    const datos: DatosPantalla = { titulo, tituloPropio, estado, tono }
    fijar(datos)
    return () => fijar((actual) => (actual === datos ? null : actual))
  }, [fijar, titulo, tituloPropio, estado, tono])
}
