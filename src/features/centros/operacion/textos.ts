import { fechaCorta as corta } from '../../../lib/dominio/fechas'
import type { LotesPorAtender, PasoLote } from '../../../lib/dominio/incubacion'
import type { EstadoLote, VacunaCalendario } from '../../../lib/offline/operacion'
import { numero } from './formato'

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

/** Lo contado contra lo que calculaba la app: «3 más que lo calculado». Sin dato, nulo. */
export function textoDiferencia(diferencia: number | null | undefined): string | null {
  if (diferencia === null || diferencia === undefined) return null
  if (diferencia === 0) return 'igual que lo calculado'
  return `${numero(Math.abs(diferencia))} ${diferencia > 0 ? 'más' : 'menos'} que lo calculado`
}

/** «Pasa a nacedora el 24 mar», «Nace hoy», «Debía nacer el 26 mar»: lo que sigue para un lote. */
export function textoPasoLote({ paso, fecha, faltan }: PasoLote): string {
  const nacedora = paso === 'nacedora'
  if (faltan === 0) return nacedora ? 'Pasa hoy a nacedora' : 'Nace hoy'
  if (faltan < 0) return `${nacedora ? 'Debía pasar a nacedora' : 'Debía nacer'} el ${fechaCorta(fecha)}`
  return `${nacedora ? 'Pasa a nacedora' : 'Nace'} el ${fechaCorta(fecha)}`
}

/** «Por enviar: paso a nacedora»: lo último del lote que ya se capturó en este celular. */
export function textoPorEnviar(estado: EstadoLote): string {
  return `Por enviar: ${estado === 'eclosionado' ? 'eclosión' : 'paso a nacedora'}`
}

/** Lo que se avisa en Hoy de los lotes, primero lo atrasado: «1 lote pasa hoy a nacedora». Vacío si no toca nada. */
export function avisosLotes({ nacedora, nacimiento, atrasados }: LotesPorAtender): string[] {
  const frase = (n: number, uno: string, varios: string) => (n === 0 ? null : n === 1 ? `1 lote ${uno}` : `${n} lotes ${varios}`)
  return [
    frase(atrasados.nacedora, 'ya debía pasar a nacedora', 'ya debían pasar a nacedora'),
    frase(atrasados.nacimiento, 'ya debía nacer', 'ya debían nacer'),
    frase(nacedora - atrasados.nacedora, 'pasa hoy a nacedora', 'pasan hoy a nacedora'),
    frase(nacimiento - atrasados.nacimiento, 'nace hoy', 'nacen hoy'),
  ].filter((t) => t !== null)
}
