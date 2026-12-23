const entero = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 })
const decimal = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 1 })

/** «1,234» */
export function numero(n: number | null | undefined): string {
  return n === null || n === undefined ? 'Sin dato' : entero.format(n)
}

/** «12.5» */
export function numero1(n: number | null | undefined): string {
  return n === null || n === undefined ? 'Sin dato' : decimal.format(n)
}

/** «84 %» */
export function porciento(n: number | null | undefined): string {
  return n === null || n === undefined ? 'Sin dato' : `${decimal.format(n)}\u00a0%`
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

export const NOMBRE_MOVIMIENTO: Record<string, string> = {
  traslado: 'Traslado',
  salida_cliente: 'Salida a cliente',
  descarte: 'Descarte',
  sexado: 'Sexado',
  entrada: 'Entrada',
  salida: 'Salida',
  consumo: 'Consumo',
  conteo: 'Conteo',
}
