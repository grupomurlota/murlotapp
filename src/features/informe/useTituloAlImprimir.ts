import { useEffect } from 'react'

/** El navegador propone el título de la página como nombre del PDF. También si se imprime desde su menú. */
export function useTituloAlImprimir(titulo: string) {
  useEffect(() => {
    let previo: string | null = null
    const antes = () => {
      previo ??= document.title
      document.title = titulo
    }
    const despues = () => {
      if (previo !== null) document.title = previo
      previo = null
    }
    window.addEventListener('beforeprint', antes)
    window.addEventListener('afterprint', despues)
    return () => {
      window.removeEventListener('beforeprint', antes)
      window.removeEventListener('afterprint', despues)
      despues()
    }
  }, [titulo])
}
