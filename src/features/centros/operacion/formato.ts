import { t } from '../../../lib/idioma/idioma'

const entero = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 })
const decimal = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 1 })

/** «1,234» */
export function numero(n: number | null | undefined): string {
  return n === null || n === undefined ? t('Sin dato') : entero.format(n)
}

/** «12.5» */
export function numero1(n: number | null | undefined): string {
  return n === null || n === undefined ? t('Sin dato') : decimal.format(n)
}

/** «84 %» */
export function porciento(n: number | null | undefined): string {
  return n === null || n === undefined ? t('Sin dato') : t('{n}\u00a0%', { n: decimal.format(n) })
}

export const NOMBRE_VIA: Record<string, string> = {
  ocular: 'Ocular',
  nasal: 'Nasal',
  agua: 'En el agua',
  aspersion: 'Aspersión',
  puncion_ala: 'Punción en el ala',
  subcutanea: 'Subcutánea',
  intramuscular: 'Intramuscular',
}

/** Por qué se aplazó una vacuna (R-27), para seguir la frase «Aplazada al 20 mar, …». Con «otro» se lee la nota. */
export const NOMBRE_MOTIVO_APLAZADA: Record<string, string> = {
  falta_biologico: 'no llegó el biológico',
  indicacion_mvz: 'lo indicó el MVZ',
  clima: 'por el clima',
  manejo: 'por manejo de la parvada',
}

export { NOMBRE_MOVIMIENTO } from '../../../lib/dominio/aves'
