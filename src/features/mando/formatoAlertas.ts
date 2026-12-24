import type { Alerta, Indicador } from './useDatosMando'

export const NOMBRE_INDICADOR: Record<Indicador, string> = {
  mortalidad_diaria: 'Mortalidad del día',
  postura_minima: 'Postura baja',
  caida_postura: 'Caída de postura',
  nacimiento_minimo: 'Nacimiento bajo',
  dias_alimento_minimo: 'Pocos días de alimento',
  falta_captura: 'Rutinas sin capturar',
}

/**
 * ¿Esta versión de la app sabe mostrar el indicador? La base puede traer uno nuevo antes de que la app
 * se actualice: sus alertas y sus límites se dejan fuera en lugar de romper la pantalla.
 */
export function esIndicadorConocido(x: string): x is Indicador {
  return Object.hasOwn(NOMBRE_INDICADOR, x)
}

/** Qué mide cada umbral, en palabras (Administración → Umbrales). */
export const DESCRIPCION_INDICADOR: Record<Indicador, string> = {
  mortalidad_diaria: 'Alerta si las aves muertas en un día pasan este % de las presentes.',
  postura_minima: 'Alerta si la postura del día queda por debajo de este %.',
  caida_postura: 'Alerta si la postura del día baja más de estos puntos contra el promedio de los 7 días anteriores de la misma parvada.',
  nacimiento_minimo: 'Alerta si un lote nace por debajo de este % de los huevos que pasaron a nacedora. Si no se anotaron, cuenta los que entraron.',
  dias_alimento_minimo: 'Alerta si al centro le quedan menos de estos días de alimento.',
  falta_captura: 'Alerta si en un día quedan sin capturar estas rutinas o más.',
}

export const UNIDAD_INDICADOR: Record<Indicador, string> = {
  mortalidad_diaria: '%',
  postura_minima: '%',
  caida_postura: 'puntos',
  nacimiento_minimo: '%',
  dias_alimento_minimo: 'días',
  falta_captura: 'rutinas',
}

const n1 = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 })

/** La cifra y su unidad van con espacio duro: «1.99 %» no se parte entre renglones. */
export function conUnidad(valor: number, indicador: Indicador): string {
  const u = UNIDAD_INDICADOR[indicador]
  if (u === '%') return `${n1.format(valor)}\u00a0%`
  const singular = valor === 1 ? u.replace(/s$/, '') : u
  return `${n1.format(valor)}\u00a0${singular}`
}

/**
 * «2.59 %, el límite es 1 %», «5 días, el mínimo es 7 días», «Faltó 1 de 3 rutinas» o «Bajó 15 puntos:
 * 60 % contra 75 % de promedio».
 */
export function textoMedicion(a: Pick<Alerta, 'indicador' | 'valor' | 'umbral' | 'lugar' | 'referencia'>): string {
  if (a.indicador === 'falta_captura') return `${a.valor === 1 ? 'Faltó' : 'Faltaron'} ${a.lugar ?? conUnidad(a.valor, a.indicador)}`
  if (a.indicador === 'caida_postura') {
    const bajo = `Bajó ${conUnidad(a.valor, a.indicador)}`
    if (typeof a.referencia !== 'number') return `${bajo}, el límite es ${conUnidad(a.umbral, a.indicador)}`
    return `${bajo}: ${n1.format(a.referencia - a.valor)}\u00a0% contra ${n1.format(a.referencia)}\u00a0% de promedio`
  }
  return `${conUnidad(a.valor, a.indicador)}, el ${palabraLimite(a.indicador)} es ${conUnidad(a.umbral, a.indicador)}`
}

/** En la mortalidad y en la caída de postura se avisa al pasar un límite; en lo demás, al quedar debajo de un mínimo. */
export function palabraLimite(indicador: Indicador): 'límite' | 'mínimo' {
  return indicador === 'mortalidad_diaria' || indicador === 'caida_postura' ? 'límite' : 'mínimo'
}
