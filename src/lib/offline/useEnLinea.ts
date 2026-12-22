import { useSyncExternalStore } from 'react'

function suscribir(aviso: () => void): () => void {
  window.addEventListener('online', aviso)
  window.addEventListener('offline', aviso)
  return () => {
    window.removeEventListener('online', aviso)
    window.removeEventListener('offline', aviso)
  }
}

function leer(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine
}

/** true si el navegador dice que hay conexión (`navigator.onLine` y eventos online/offline). */
export function useEnLinea(): boolean {
  return useSyncExternalStore(suscribir, leer, () => true)
}
