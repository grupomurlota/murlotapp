import { yaVisto } from '../../lib/recorrido/memoria'
import type { MemoriaRecorrido, PasoEnCurso } from '../../lib/recorrido/memoria'
import type { DefRecorrido } from './pasos'

export type Decision =
  | { tipo: 'nada' }
  /** Puede empezar solo, pero la cuenta no ha contestado. */
  | { tipo: 'esperar' }
  /** El paso guardado ya no sirve: hay que soltarlo y volver a decidir. */
  | { tipo: 'descartar' }
  /** Hay que guardar el paso 0. Con `repetir`, quien llama también quita el `state` de la ruta. */
  | { tipo: 'empezar'; motivo: 'repetir' | 'solo' }
  | { tipo: 'mostrar'; paso: number }

interface Situacion {
  def: DefRecorrido | null
  pathname: string
  memoria: MemoriaRecorrido
  /** La pantalla ya tiene `[data-recorrido-lista]`. */
  lista: boolean
  /** `location.state` trae `ESTADO_REPETIR`. */
  repetir: boolean
  /** `ContextoRecorridoSolo`. */
  solo: boolean
  /** `useSesion().destinoAcceso`. */
  destino: string | null
  cuenta: 'esperando' | 'contesto' | 'sin_senal' | 'vencio'
  /** La persona ya tocó la pantalla en esta visita, antes de que el recorrido se abriera. */
  tocada: boolean
}

const NADA: Decision = { tipo: 'nada' }

/** Es de este espacio, pero de otro recorrido, de otra versión o de un paso que no existe. */
function yaNoSirve({ clave, version, paso }: PasoEnCurso, def: DefRecorrido): boolean {
  if (!clave.startsWith(`${def.espacio}.`)) return false
  const existe = Number.isInteger(paso) && paso >= 0 && paso < def.pasos.length
  return clave !== def.clave || version !== def.version || !existe
}

/** Qué hacer con el recorrido según lo que se sabe. El orden importa: gana la primera regla que aplique. */
export function decidir(p: Situacion): Decision {
  const { def, memoria } = p
  const { enCurso } = memoria

  if (!def || p.pathname !== def.ruta) return NADA
  // Va antes de revisar lo guardado: con la cuenta en pausa, el paso se conserva.
  if (p.destino !== null) return NADA
  if (enCurso && yaNoSirve(enCurso, def)) return { tipo: 'descartar' }
  if (p.repetir) return { tipo: 'empezar', motivo: 'repetir' }
  if (!p.lista) return NADA
  if (enCurso?.clave === def.clave) return { tipo: 'mostrar', paso: enCurso.paso }
  if (p.solo && !p.tocada && !yaVisto(memoria, def.clave, def.version)) {
    return p.cuenta === 'esperando' ? { tipo: 'esperar' } : { tipo: 'empezar', motivo: 'solo' }
  }
  return NADA
}
