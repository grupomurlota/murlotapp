import { fechaConAnio } from '../../lib/dominio/fechas'
import { t } from '../../lib/idioma/idioma'
import { fechaHoyMexico, ZONA_HORARIA_MEXICO } from '../../lib/supabase/tipos'

const formatoHora = new Intl.DateTimeFormat('es-MX', {
  timeZone: ZONA_HORARIA_MEXICO,
  hour: 'numeric',
  minute: '2-digit',
  hour12: false,
})

/** «08:10», con la hora de la Ciudad de México. Vacío si la marca no es válida. */
export function horaDe(iso: string | null | undefined): string {
  const fecha = new Date(iso ?? '')
  return Number.isNaN(fecha.getTime()) ? '' : formatoHora.format(fecha)
}

/** «9 de enero de 2027 a las 21:30», con la hora de la Ciudad de México. Vacío si la marca no es válida. */
export function fechaYHora(iso: string | null | undefined): string {
  const fecha = new Date(iso ?? '')
  if (Number.isNaN(fecha.getTime())) return ''
  return t('{dia} a las {hora}', { dia: fechaConAnio(fechaHoyMexico(fecha)), hora: formatoHora.format(fecha) })
}

/**
 * Marca ISO en palabras, con la hora de la Ciudad de México: «hoy a las 14:05», «ayer a las 9:30»
 * o «16 de diciembre de 2026 a las 18:00». Vacío si la marca no es válida.
 */
export function cuandoFue(iso: string | null | undefined, ahora: Date = new Date()): string {
  if (!iso) return ''
  const fecha = new Date(iso)
  if (Number.isNaN(fecha.getTime())) return ''
  const dia = fechaHoyMexico(fecha)
  const hoy = fechaHoyMexico(ahora)
  const ayer = fechaHoyMexico(new Date(ahora.getTime() - 24 * 60 * 60 * 1000))
  const hora = formatoHora.format(fecha)
  if (dia === hoy) return t('hoy a las {hora}', { hora })
  if (dia === ayer) return t('ayer a las {hora}', { hora })
  return fechaYHora(iso)
}
