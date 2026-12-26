import type { AjusteAbasto } from '../../lib/mando/abasto'

/** Lo escrito y todavía sin guardar, tal cual. Solo lleva lo que la persona tocó. */
export interface BorradorAbasto {
  cantidad?: string
  enCamino?: string
  nota?: string
}

/** ¿Hay algo sin guardar? Regresar un dato a como estaba no cuenta. */
export function haySinGuardar(b: BorradorAbasto | undefined, a: AjusteAbasto | undefined): boolean {
  if (!b) return false
  const antes = { cantidad: String(a?.cantidad ?? ''), enCamino: String(a?.en_camino ?? ''), nota: a?.nota ?? '' }
  return (['cantidad', 'enCamino', 'nota'] as const).some((campo) => b[campo] !== undefined && b[campo]!.trim() !== antes[campo])
}
