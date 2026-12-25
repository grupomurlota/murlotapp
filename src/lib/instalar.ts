import { useSyncExternalStore } from 'react'

/** Cómo se instala la app aquí: ya está, con el botón del navegador, desde Safari o con el menú. */
export type ModoInstalar = 'instalada' | 'boton' | 'iphone' | 'pasos'

/** El aviso con el que Chrome y Edge ofrecen instalar. TypeScript no lo trae: no es de todos los navegadores. */
interface AvisoInstalar extends Event {
  prompt: () => Promise<unknown>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let aviso: AvisoInstalar | null = null
const oyentes = new Set<() => void>()

function cambiarAviso(nuevo: AvisoInstalar | null) {
  aviso = nuevo
  oyentes.forEach((avisar) => avisar())
}

function guardarAviso(evento: Event) {
  // La app lo ofrece con su propio botón.
  evento.preventDefault()
  cambiarAviso(evento as AvisoInstalar)
}

function olvidarAviso() {
  cambiarAviso(null)
}

/**
 * Guarda el aviso `beforeinstallprompt` y lo olvida con `appinstalled`. Se llama antes de dibujar la app:
 * el navegador lo manda una vez, al abrir.
 */
export function escucharInstalacion(): void {
  window.addEventListener('beforeinstallprompt', guardarAviso)
  window.addEventListener('appinstalled', olvidarAviso)
}

function estaInstalada(): boolean {
  // Safari de iPhone lo dice con `navigator.standalone`.
  if ((navigator as Navigator & { standalone?: boolean }).standalone === true) return true
  return typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches
}

function esIphone(): boolean {
  if (/iPhone|iPad|iPod/.test(navigator.userAgent)) return true
  // El iPad se presenta como una Mac; las Mac no tienen pantalla táctil.
  return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1
}

/** App instalada en un iPhone o iPad. */
export const iphoneInstalado = () => estaInstalada() && esIphone()

function leerModo(): ModoInstalar {
  if (estaInstalada()) return 'instalada'
  if (aviso) return 'boton'
  return esIphone() ? 'iphone' : 'pasos'
}

function suscribir(avisar: () => void) {
  oyentes.add(avisar)
  return () => void oyentes.delete(avisar)
}

/** Abre la ventana del navegador para instalar y espera la respuesta. */
async function instalar(): Promise<'aceptada' | 'rechazada'> {
  const usado = aviso
  if (!usado) return 'rechazada'
  try {
    await usado.prompt()
    const { outcome } = await usado.userChoice
    return outcome === 'accepted' ? 'aceptada' : 'rechazada'
  } catch {
    // Ese aviso ya no sirve: sin él quedan los pasos en palabras, en lugar de un botón que no hace nada.
    if (aviso === usado) olvidarAviso()
    return 'rechazada'
  }
}

export function useInstalacion(): { modo: ModoInstalar; instalar: () => Promise<'aceptada' | 'rechazada'> } {
  return { modo: useSyncExternalStore(suscribir, leerModo), instalar }
}
