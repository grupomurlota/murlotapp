import type { EstadoInsignia } from '../../../components/Insignia'
import type { Existencia } from '../../../lib/offline/operacion'

/**
 * SUPUESTO: semáforo de días de alimento con 14 y 7 días, hasta que Murlota defina los suyos
 * (el bloque 4 los vuelve editables en Administración).
 */
export const DIAS_SUFICIENTE = 14
export const DIAS_POCOS = 7

export interface Semaforo {
  palabra: string
  estado: EstadoInsignia
}

export function semaforoDias(dias: number | null): Semaforo {
  if (dias === null) return { palabra: 'Sin dato', estado: 'pendiente' }
  if (dias >= DIAS_SUFICIENTE) return { palabra: 'Suficiente', estado: 'completo' }
  if (dias >= DIAS_POCOS) return { palabra: 'Pocos días', estado: 'aviso' }
  return { palabra: 'Se acaba', estado: 'alerta' }
}

/** Días de alimento que quedan (con decimales hacia abajo) o nulo si no se puede calcular. */
export function diasDeAlimento(existenciaKg: number | null | undefined, consumoKg: number | null | undefined): number | null {
  if (existenciaKg === null || existenciaKg === undefined || !consumoKg || consumoKg <= 0) return null
  return Math.floor(existenciaKg / consumoKg)
}


export interface CuentaAlimento {
  /** Kilos según el conteo y los movimientos: la suma de lo que dice «Existencias». */
  enExistencias: number
  /** Kilos servidos según las bitácoras desde el último conteo. */
  servido: number
  quedan: number
}

/**
 * De dónde sale lo que queda, en kilos cerrados: «Existencias» no descuenta lo que comen las aves y los
 * días de alimento sí (v_dias_alimento). Nulo si no hay nada que explicar o la resta no cuadra (el
 * servidor nunca baja de cero).
 */
export function cuentaDeAlimento(existencias: readonly Existencia[], quedanKg: number | null | undefined): CuentaAlimento | null {
  if (!quedanKg || quedanKg <= 0) return null
  const enExistencias = Math.round(existencias.filter((e) => e.categoria === 'alimento' && e.unidad_base === 'kg').reduce((suma, e) => suma + e.existencia, 0))
  const quedan = Math.round(quedanKg)
  return enExistencias > quedan ? { enExistencias, servido: enExistencias - quedan, quedan } : null
}
