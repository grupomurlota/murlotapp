import { fechaCorta as corta } from '../../../lib/dominio/fechas'
import type { VacunaCalendario } from '../../../lib/offline/operacion'

/** «18 dic», sin partirse entre dos renglones. */
export function fechaCorta(fecha: string | null | undefined): string {
  return corta(fecha).replace(' ', '\u00a0')
}

/** Pega cada número a su palabra: «57 semanas y 2 días» baja de renglón en la «y», no entre «2» y «días». */
export function numerosPegados(texto: string): string {
  return texto.replace(/(\d) (?=\p{L}{2})/gu, '$1\u00a0')
}

/** Junta lo que haya con comas y empieza con mayúscula: «Semana 8, punción en el ala». */
export function unir(...partes: (string | null | undefined)[]): string {
  const texto = partes.filter(Boolean).join(', ')
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

/** «Vencida desde el 14 dic», «Tocaba el 14 nov» (sin registro), «Toca hoy», «Toca el 28 dic». */
export function cuandoToca(v: Pick<VacunaCalendario, 'estado' | 'fecha_programada'>): string {
  if (v.estado === 'vencida') return `Vencida desde el ${fechaCorta(v.fecha_programada)}`
  if (v.estado === 'sin_registro') return `Tocaba el ${fechaCorta(v.fecha_programada)}`
  if (v.estado === 'hoy') return 'Toca hoy'
  return `Toca el ${fechaCorta(v.fecha_programada)}`
}

/** Lo que se avisa en el renglón de una parvada, o nulo si no tiene vacunas vencidas. */
export function avisoVacunas(vacunas: readonly Pick<VacunaCalendario, 'estado' | 'nombre'>[]): string | null {
  const vencidas = vacunas.filter((v) => v.estado === 'vencida')
  if (vencidas.length === 0) return null
  return vencidas.length === 1 ? `Vacuna vencida: ${vencidas[0]?.nombre}` : `${vencidas.length} vacunas vencidas`
}

/** «Vacuna hoy: Triple»: lo que toca hoy en esa parvada. Sin nada, nulo. */
export function recordatorioVacunas(vacunas: readonly Pick<VacunaCalendario, 'estado' | 'nombre'>[]): string | null {
  const deHoy = vacunas.filter((v) => v.estado === 'hoy')
  if (deHoy.length === 0) return null
  return deHoy.length === 1 ? `Vacuna hoy: ${deHoy[0]?.nombre}` : `${deHoy.length} vacunas tocan hoy`
}
