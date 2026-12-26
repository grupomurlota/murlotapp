import type { EstadoIncidencia, Incidencia, LeTocaA } from '../../lib/dominio/incidencias'

/** Lo escrito en un pendiente y todavía sin guardar. Solo lleva lo que la persona tocó. */
export interface BorradorCambio {
  nota: string
  le_toca_a?: LeTocaA
  urgente?: boolean
}

/** Cómo va el guardado. Lo lleva la página: el renglón puede cerrarse antes de que termine. */
export interface EnvioPendiente {
  /** Qué botón se tocó. */
  guardando: EstadoIncidencia | 'datos' | null
  error: string | null
  /**
   * El último intento: si se repite igual, sale con el mismo identificador y no se duplica. Si cambió, también lo lleva
   * (`reusado`): así no quedan los dos aunque el anterior llegue tarde.
   */
  intento?: { firma: string; id: string; hecho_en: string; reusado?: true }
  /** Un intento anterior, con otro texto, sí se había guardado: lo de ahora no. */
  anterior?: true
}

export const SIN_ENVIO: EnvioPendiente = { guardando: null, error: null }
export const SIN_BORRADOR: BorradorCambio = { nota: '' }

/** ¿Hay algo sin guardar? Regresar un dato a como estaba no cuenta. */
export function hayCambios(b: BorradorCambio | undefined, p: Incidencia): boolean {
  if (!b) return false
  return b.nota.trim() !== '' || (b.le_toca_a ?? p.le_toca_a) !== p.le_toca_a || (b.urgente ?? p.prioridad === 'urgente') !== (p.prioridad === 'urgente')
}
