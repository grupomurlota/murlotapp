/**
 * Lógica pura de parvadas (sin React ni base de datos): sirve igual en el celular sin señal.
 */
import type { EtapaParvada } from '../supabase/tipos'

const FECHA = /^(\d{4})-(\d{2})-(\d{2})$/
const MS_DIA = 86_400_000

/** Convierte `AAAA-MM-DD` a días desde 1970 (en UTC, para que el horario de verano no mueva la cuenta). */
function diaJuliano(fecha: string, nombre: string): number {
  const m = FECHA.exec((fecha ?? '').slice(0, 10))
  if (!m) throw new Error(`La ${nombre} no es una fecha válida (AAAA-MM-DD): «${fecha}».`)
  const [anio, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const ms = Date.UTC(anio, mes - 1, dia)
  const comprobada = new Date(ms)
  if (comprobada.getUTCFullYear() !== anio || comprobada.getUTCMonth() !== mes - 1 || comprobada.getUTCDate() !== dia) {
    throw new Error(`La ${nombre} no existe en el calendario: «${fecha}».`)
  }
  return Math.round(ms / MS_DIA)
}

export interface EdadParvada {
  /** Semanas cumplidas */
  semanas: number
  /** Días después de las semanas cumplidas (0 a 6) */
  dias: number
  /** Días totales de vida */
  diasTotales: number
}

/**
 * Edad de una parvada en semanas y días cumplidos.
 * El día de nacimiento es el día 0 (0 semanas y 0 días).
 * Lanza un error claro si la fecha de nacimiento es posterior a hoy o alguna fecha no es válida.
 */
export function edadEnSemanasYDias(fechaNacimiento: string, hoy: string): EdadParvada {
  const nacimiento = diaJuliano(fechaNacimiento, 'fecha de nacimiento')
  const actual = diaJuliano(hoy, 'fecha de hoy')
  const diasTotales = actual - nacimiento
  if (diasTotales < 0) {
    throw new Error(`La fecha de nacimiento (${fechaNacimiento}) es posterior a hoy (${hoy}). Revisa la fecha de la parvada.`)
  }
  return { semanas: Math.floor(diasTotales / 7), dias: diasTotales % 7, diasTotales }
}

/** «12 semanas y 3 días», «1 semana», «5 días». */
export function textoEdad({ semanas, dias }: Pick<EdadParvada, 'semanas' | 'dias'>): string {
  const s = semanas === 1 ? '1 semana' : `${semanas} semanas`
  const d = dias === 1 ? '1 día' : `${dias} días`
  if (semanas === 0) return d
  if (dias === 0) return s
  return `${s} y ${d}`
}

/** Edad lista para mostrar; si la fecha está mal, lo dice en lugar de romper la pantalla. */
export function textoEdadSeguro(fechaNacimiento: string, hoy: string): string {
  try {
    return textoEdad(edadEnSemanasYDias(fechaNacimiento, hoy))
  } catch {
    return 'Revisa la fecha de nacimiento'
  }
}

export const ETIQUETAS_ETAPA: Record<EtapaParvada, string> = {
  iniciacion: 'Iniciación',
  crecimiento: 'Crecimiento',
  desarrollo: 'Desarrollo',
  prepostura: 'Prepostura',
  postura: 'Postura',
  reproductora: 'Reproductora',
}

export function etiquetaEtapa(etapa: string): string {
  return ETIQUETAS_ETAPA[etapa as EtapaParvada] ?? etapa
}
