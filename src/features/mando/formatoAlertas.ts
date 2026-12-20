import type { Alerta, Indicador } from './useDatosMando'

export const NOMBRE_INDICADOR: Record<Indicador, string> = {
  mortalidad_diaria: 'Mortalidad del día',
  postura_minima: 'Postura baja',
  nacimiento_minimo: 'Nacimiento bajo',
  dias_alimento_minimo: 'Pocos días de alimento',
  falta_captura: 'Rutinas sin capturar',
}

/** Qué mide cada umbral, en palabras (Administración → Umbrales). */
export const DESCRIPCION_INDICADOR: Record<Indicador, string> = {
  mortalidad_diaria: 'Alerta si las aves muertas en un día pasan este % de las presentes.',
  postura_minima: 'Alerta si la postura del día queda por debajo de este %.',
  nacimiento_minimo: 'Alerta si un lote nace por debajo de este % de los huevos ingresados.',
  dias_alimento_minimo: 'Alerta si al centro le quedan menos de estos días de alimento.',
  falta_captura: 'Alerta si en un día quedan sin capturar estas rutinas o más.',
}

export const UNIDAD_INDICADOR: Record<Indicador, string> = {
  mortalidad_diaria: '%',
  postura_minima: '%',
  nacimiento_minimo: '%',
  dias_alimento_minimo: 'días',
  falta_captura: 'rutinas',
}

const n1 = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 })

export function conUnidad(valor: number, indicador: Indicador): string {
  const u = UNIDAD_INDICADOR[indicador]
  if (u === '%') return `${n1.format(valor)} %`
  const singular = valor === 1 ? u.replace(/s$/, '') : u
  return `${n1.format(valor)} ${singular}`
}

/** «5 % (umbral: más de 1 %)» o «4.2 días (umbral: menos de 7 días)». */
export function textoMedicion(a: Pick<Alerta, 'indicador' | 'valor' | 'umbral'>): string {
  const comparacion = a.indicador === 'mortalidad_diaria' ? 'más de' : a.indicador === 'falta_captura' ? 'desde' : 'menos de'
  return `${conUnidad(a.valor, a.indicador)} (umbral: ${comparacion} ${conUnidad(a.umbral, a.indicador)})`
}

export const TEXTO_POR_DEFINIR = 'Umbral provisional, por definir con el MVZ'
