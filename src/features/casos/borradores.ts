/**
 * Respuestas del equipo escritas y todavía sin enviar, guardadas en ese celular por persona y caso. Al salir se quedan
 * ahí: solo las ve esa persona cuando vuelve a entrar, y no se envían solas.
 */
export const PREFIJO_BORRADOR_CASO = 'murlotapp.borradorCaso.'

/** El último intento de envío: si se repite igual, sale con el mismo identificador y no se duplica. */
export interface Intento {
  firma: string
  id: string
  /** Ese identificador ya se había mandado con otro texto: al terminar se revisa cuál quedó. */
  reusado?: true
}

export interface BorradorCaso {
  texto: string
  intento: Intento | null
}

export const claveBorrador = (uid: string, casoId: string) => `${PREFIJO_BORRADOR_CASO}${uid}.${casoId}`

export function leerBorrador(clave: string | undefined): BorradorCaso | null {
  if (!clave) return null
  try {
    const b = JSON.parse(localStorage.getItem(clave) ?? 'null') as BorradorCaso | null
    return typeof b?.texto === 'string' ? b : null
  } catch {
    return null
  }
}

/** Falso si el celular no lo guardó. */
export function guardarBorrador(clave: string | undefined, borrador: BorradorCaso | null): boolean {
  if (!clave) return false
  try {
    if (borrador?.texto.trim()) localStorage.setItem(clave, JSON.stringify(borrador))
    else localStorage.removeItem(clave)
    return true
  } catch {
    return false
  }
}
