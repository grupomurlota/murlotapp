/**
 * Cuándo se recarga la app al llegar una versión nueva.
 *
 * El service worker se actualiza solo y la página se recarga para usar la versión nueva. Si alguien
 * tiene algo sin guardar (lo que escribió, una foto en camino), la recarga espera: se hace en cuanto lo
 * guarda o sale de esa pantalla. La versión nueva ya quedó instalada, así que también entra si se cierra
 * y se vuelve a abrir la app: nadie se queda con la anterior.
 *
 * SUPUESTO: se pospone la recarga en lugar de guardar un borrador de cada formulario. Sirve igual para
 * todos, y no deja montos ni contraseñas a medias en un celular compartido.
 */

/** Tiempo entre guardar o salir y la recarga: alcanza para leer «Guardado» y para empezar otra captura. */
export const ESPERA_RECARGA_MS = 4_000

const retenciones = new Set<symbol>()
let recargaPendiente: (() => void) | null = null
let reloj: ReturnType<typeof setTimeout> | undefined

function recargarSiSePuede(): void {
  if (!recargaPendiente || retenciones.size > 0) return
  const recargar = recargaPendiente
  recargaPendiente = null
  recargar()
}

/** Hay algo sin guardar: la recarga espera hasta que se llame a la función que regresa. */
export function retenerActualizacion(): () => void {
  const retencion = Symbol('sin guardar')
  retenciones.add(retencion)
  clearTimeout(reloj)
  return () => {
    if (!retenciones.delete(retencion) || retenciones.size > 0 || !recargaPendiente) return
    clearTimeout(reloj)
    reloj = setTimeout(recargarSiSePuede, ESPERA_RECARGA_MS)
  }
}

/** Llegó una versión nueva: recarga ya o, si hay algo sin guardar, cuando se pueda. */
export function recargarSinPerder(recargar: () => void = () => window.location.reload()): void {
  recargaPendiente = recargar
  recargarSiSePuede()
}
