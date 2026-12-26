import { idiomaActual, t } from '../idioma/idioma.ts'

/**
 * Fechas `AAAA-MM-DD` (siempre de la Ciudad de México, ver `fechaHoyMexico`) en palabras.
 * Se arman a mano en lugar de con Intl para que el texto sea igual en todos los celulares.
 * En inglés (solo en el portal) el día va antes del mes, con el mes escrito: así no se confunden 3/4 y 4/3.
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
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const
const enIngles = () => idiomaActual() === 'en'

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
  if (enIngles()) return `${DAYS[diaDeLaSemana(fecha)]}, ${dia} ${MONTHS[mes - 1]}`
  return `${DIAS[diaDeLaSemana(fecha)]} ${dia} de ${MESES[mes - 1]}`
}

/** «18 de diciembre de 2026» */
export function fechaConAnio(fecha: string): string {
  const { anio, mes, dia } = partes(fecha)
  if (enIngles()) return `${dia} ${MONTHS[mes - 1]} ${anio}`
  return `${dia} de ${MESES[mes - 1]} de ${anio}`
}

/** «18 dic» (corta, para listas). Si la fecha no es válida, la regresa tal cual. */
export function fechaCorta(fecha: string | null | undefined): string {
  if (!fecha) return t('Sin fecha')
  try {
    const { mes, dia } = partes(fecha)
    return `${dia} ${(enIngles() ? MONTHS : MESES)[mes - 1]?.slice(0, 3) ?? ''}`
  } catch {
    return fecha
  }
}

/** Días de `a` a `b` (b − a), las dos `AAAA-MM-DD`. */
export function diasEntreFechas(a: string, b: string): number {
  const x = partes(a)
  const y = partes(b)
  return Math.round((Date.UTC(y.anio, y.mes - 1, y.dia) - Date.UTC(x.anio, x.mes - 1, x.dia)) / 86_400_000)
}

/** `fecha` más `dias` días (puede ser negativo), en `AAAA-MM-DD`. */
export function sumarDiasFecha(fecha: string, dias: number): string {
  const { anio, mes, dia } = partes(fecha)
  return new Date(Date.UTC(anio, mes - 1, dia + dias)).toISOString().slice(0, 10)
}
