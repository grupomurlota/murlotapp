import { useEffect } from 'react'

/** Llama a `recargar` (estable) cada vez que la persona regresa a la app. */
export function useAlVolver(recargar: () => void): void {
  useEffect(() => {
    const alVolver = () => {
      if (document.visibilityState === 'visible') recargar()
    }
    document.addEventListener('visibilitychange', alVolver)
    return () => document.removeEventListener('visibilitychange', alVolver)
  }, [recargar])
}
