/**
 * Fechas `AAAA-MM-DD` (siempre de la Ciudad de México, ver `fechaHoyMexico`) en palabras.
 * Se arman a mano en lugar de con Intl para que el texto sea igual en todos los celulares.
 */

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'] as const
const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
] as const

function partes(fecha: string): { anio: number; mes: number; dia: number } {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(fecha ?? '')
  if (!m) throw new Error(`Fecha no válida (AAAA-MM-DD): «${fecha}».`)
  return { anio: Number(m[1]), mes: Number(m[2]), dia: Number(m[3]) }
}

/** 0 = domingo … 6 = sábado, como `plan_semanal.dia_semana`. */
export function diaDeLaSemana(fecha: string): number {
  const { anio, mes, dia } = partes(fecha)
  return new Date(Date.UTC(anio, mes - 1, dia)).getUTCDay()
}

/** «jueves 18 de diciembre» (en minúsculas, como se escribe en español). */
export function fechaLarga(fecha: string): string {
  const { mes, dia } = partes(fecha)
  return `${DIAS[diaDeLaSemana(fecha)]} ${dia} de ${MESES[mes - 1]}`
}

/** «18 de diciembre de 2026» */
export function fechaConAnio(fecha: string): string {
  const { anio, mes, dia } = partes(fecha)
  return `${dia} de ${MESES[mes - 1]} de ${anio}`
}
