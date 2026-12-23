import { useEffect, useRef, type RefObject } from 'react'

/** Se lee al cerrar, no al abrir: el botón pudo volver a dibujarse o ya no tener que recibir el foco. */
const leer = (ref: RefObject<HTMLElement | null>) => ref.current

/**
 * Para un formulario que se abre con un botón: al abrirlo, el foco pasa a su primer campo; al cerrarlo,
 * regresa al botón (`disparador`) si nadie más lo tiene.
 */
export function useFocoAlAbrir(formulario: RefObject<HTMLFormElement | null>, disparador?: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    if (!disparador) return
    formulario.current?.querySelector<HTMLElement>('input, select, textarea')?.focus()
    return () => {
      if (document.activeElement && document.activeElement !== document.body) return
      const boton = leer(disparador)
      if (boton?.isConnected) boton.focus()
    }
  }, [formulario, disparador])
}

/**
 * Mientras se guarda, los campos se deshabilitan y el navegador suelta el foco. Al terminar vuelve a
 * donde estaba, salvo que la persona ya esté en otra cosa. Llama lo que regresa justo antes de guardar.
 */
export function useConservarFoco(formulario: RefObject<HTMLFormElement | null>, guardando: boolean): () => void {
  const antes = useRef<HTMLElement | null>(null)
  useEffect(() => {
    const destino = antes.current
    if (guardando || !destino) return
    antes.current = null
    const actual = document.activeElement
    if (actual === document.body || formulario.current?.contains(actual)) destino.focus()
  }, [formulario, guardando])
  return () => {
    antes.current = document.activeElement as HTMLElement | null
  }
}
