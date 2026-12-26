/** Conteos y resúmenes en palabras de la trentera (lógica pura, sin React). */

import { t } from '../lib/idioma/idioma'

export type EstadoHuevo = 'vacio' | 'borrador' | 'enviado' | 'alerta'
/**
 * `por_enviar`: guardada en el celular, espera señal. `con_error`: guardada, pero no se pudo enviar y no
 * se reintenta sola. Las dos se cuentan aparte de lo enviado.
 */
export type EstadoHuevoDia = EstadoHuevo | 'por_enviar' | 'con_error'
export type EstadoDiaMes = 'completo' | 'parcial' | 'faltante' | 'sin_dato'

export const HUEVOS_POR_TRENTERA = 30

export function plural(n: number, uno: string, varios: string): string {
  return `${n} ${n === 1 ? uno : varios}`
}

/** «a», «a y b», «a, b y c». */
export function enLista(partes: string[]): string {
  if (partes.length < 2) return partes.join('')
  const ultimo = partes[partes.length - 1]!
  return partes.length === 2 ? t('{uno} y {otro}', { uno: partes[0]!, otro: ultimo }) : t('{lista} y {ultimo}', { lista: partes.slice(0, -1).join(', '), ultimo })
}

export interface ConteoDia {
  total: number
  /** Enviadas, con o sin aviso. */
  enviadas: number
  alertas: number
  borradores: number
  /** Guardadas en el celular que esperan señal. */
  porEnviar: number
  /** Guardadas en el celular que alguien tiene que revisar para que se envíen. */
  conError: number
  pendientes: number
}

export function contarDia(huevos: EstadoHuevoDia[]): ConteoDia {
  const cuenta = (e: EstadoHuevoDia) => huevos.filter((h) => h === e).length
  const alertas = cuenta('alerta')
  return {
    total: huevos.length,
    enviadas: cuenta('enviado') + alertas,
    alertas,
    borradores: cuenta('borrador'),
    porEnviar: cuenta('por_enviar'),
    conError: cuenta('con_error'),
    pendientes: cuenta('vacio'),
  }
}

/** Para el lector de pantalla: «4 de 9 rutinas enviadas, 1 con aviso, 2 a medias». */
export function resumenDia(huevos: EstadoHuevoDia[]): string {
  const c = contarDia(huevos)
  if (c.total === 0) return 'Sin rutinas para hoy'
  const partes = [`${c.enviadas} de ${c.total} ${c.total === 1 ? 'rutina enviada' : 'rutinas enviadas'}`]
  if (c.alertas > 0) partes.push(`${c.alertas} con aviso`)
  if (c.conError > 0) partes.push(`${c.conError} con error`)
  if (c.porEnviar > 0) partes.push(`${c.porEnviar} por enviar`)
  if (c.borradores > 0) partes.push(`${c.borradores} a medias`)
  return partes.join(', ')
}

/** Debajo de la charola: «1 enviada, 1 a medias y 3 por hacer» (solo lo que hay). */
export function resumenDiaCorto(huevos: EstadoHuevoDia[]): string {
  const c = contarDia(huevos)
  if (c.total === 0) return 'Sin rutinas para hoy'
  return enLista(
    [
      c.enviadas > 0 ? plural(c.enviadas, 'enviada', 'enviadas') : '',
      c.conError > 0 ? `${c.conError} con error` : '',
      c.porEnviar > 0 ? `${c.porEnviar} por enviar` : '',
      c.borradores > 0 ? `${c.borradores} a medias` : '',
      c.pendientes > 0 ? `${c.pendientes} por hacer` : '',
    ].filter(Boolean),
  )
}

const contarMes = (dias: EstadoDiaMes[]) => {
  const cuenta = (e: EstadoDiaMes) => dias.filter((d) => d === e).length
  return { completos: cuenta('completo'), aMedias: cuenta('parcial'), faltantes: cuenta('faltante'), sinDato: cuenta('sin_dato') }
}

/** Para el lector de pantalla: «Últimos 30 días: 20 completos, 5 a medias, 3 sin capturar, 2 sin dato». */
export function resumenMes(dias: EstadoDiaMes[]): string {
  const c = contarMes(dias)
  return `Últimos ${dias.length} días: ${plural(c.completos, 'completo', 'completos')}, ${c.aMedias} a medias, ${c.faltantes} sin capturar, ${c.sinDato} sin dato`
}

/** Debajo de la charola: «Últimos 30 días: 19 completos y 11 a medias» (solo lo que hay). */
export function resumenMesCorto(dias: EstadoDiaMes[]): string {
  const c = contarMes(dias)
  const partes = [
    c.completos > 0 ? plural(c.completos, 'completo', 'completos') : '',
    c.aMedias > 0 ? `${c.aMedias} a medias` : '',
    c.faltantes > 0 ? `${c.faltantes} sin capturar` : '',
    c.sinDato > 0 ? `${c.sinDato} sin dato` : '',
  ].filter(Boolean)
  return partes.length > 0 ? `Últimos ${dias.length} días: ${enLista(partes)}` : 'Aún no hay días registrados'
}

/** true si hay rutinas y todas están enviadas (con o sin aviso). */
export function trenteraLlena(huevos: EstadoHuevoDia[]): boolean {
  return huevos.length > 0 && huevos.every((h) => h === 'enviado' || h === 'alerta')
}
