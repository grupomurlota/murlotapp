import { act } from '@testing-library/react'
import { vi } from 'vitest'

/**
 * Llega una versión nueva como en el celular: se arranca `src/main.tsx` de verdad (sin la app) y se hace
 * lo mismo que vite-plugin-pwa (`registerType: 'autoUpdate'`) cuando el service worker nuevo toma el
 * control: llama a `onNeedReload` o, si no se le dio, recarga la página en ese momento.
 *
 * El archivo de prueba debe simular `virtual:pwa-register` con `registro.registerSW` y `../src/App`.
 */
export const recargar = vi.fn()

interface OpcionesRegistro {
  onNeedReload?: () => void
}

let opciones: OpcionesRegistro | null = null
export const registerSW = (o: OpcionesRegistro) => {
  opciones = o
}

export async function arrancarApp() {
  vi.stubGlobal('location', { ...window.location, reload: recargar })
  const raiz = document.createElement('div')
  raiz.id = 'root'
  document.body.append(raiz)
  await act(async () => void (await import('../../src/main')))
}

export async function llegaVersionNueva() {
  if (!opciones) throw new Error('src/main.tsx no registró el service worker.')
  const { onNeedReload } = opciones
  await act(async () => (onNeedReload ? onNeedReload() : window.location.reload()))
}
