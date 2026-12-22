import type { NombreIcono } from '../../../components/Icono'

/**
 * SUPUESTO: semáforo de días de alimento con 14 y 7 días, hasta que Murlota defina los suyos
 * (el bloque 4 los vuelve editables en Administración).
 */
export const DIAS_SUFICIENTE = 14
export const DIAS_POCOS = 7

export interface Semaforo {
  palabra: string
  icono: NombreIcono
  clases: string
}

export function semaforoDias(dias: number | null): Semaforo {
  if (dias === null) return { palabra: 'Sin dato', icono: 'pendiente', clases: 'bg-costal text-tinta border-2 border-tinta-2' }
  if (dias >= DIAS_SUFICIENTE) return { palabra: 'Suficiente', icono: 'completo', clases: 'bg-verde-huevo text-tinta' }
  if (dias >= DIAS_POCOS) return { palabra: 'Pocos días', icono: 'pendiente', clases: 'bg-yema text-yema-texto' }
  return { palabra: 'Se acaba', icono: 'alertas', clases: 'bg-granate text-white' }
}

/** Días de alimento que quedan (con decimales hacia abajo) o nulo si no se puede calcular. */
export function diasDeAlimento(existenciaKg: number | null | undefined, consumoKg: number | null | undefined): number | null {
  if (existenciaKg === null || existenciaKg === undefined || !consumoKg || consumoKg <= 0) return null
  return Math.floor(existenciaKg / consumoKg)
}

