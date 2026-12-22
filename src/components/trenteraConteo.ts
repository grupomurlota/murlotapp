/** Conteos y resúmenes en palabras de la trentera (lógica pura, sin React). */

export type EstadoHuevo = 'vacio' | 'borrador' | 'enviado' | 'alerta'
export type EstadoDiaMes = 'completo' | 'parcial' | 'faltante' | 'sin_dato'

export const HUEVOS_POR_TRENTERA = 30

export function plural(n: number, uno: string, varios: string): string {
  return `${n} ${n === 1 ? uno : varios}`
}

export interface ConteoDia {
  total: number
  /** Enviadas, con o sin alerta. */
  enviadas: number
  alertas: number
  borradores: number
  pendientes: number
}

export function contarDia(huevos: EstadoHuevo[]): ConteoDia {
  const cuenta = (e: EstadoHuevo) => huevos.filter((h) => h === e).length
  const alertas = cuenta('alerta')
  return {
    total: huevos.length,
    enviadas: cuenta('enviado') + alertas,
    alertas,
    borradores: cuenta('borrador'),
    pendientes: cuenta('vacio'),
  }
}

/** «4 de 9 rutinas enviadas, 1 con alerta, 2 en borrador». */
export function resumenDia(huevos: EstadoHuevo[]): string {
  const c = contarDia(huevos)
  if (c.total === 0) return 'Sin rutinas para hoy'
  const partes = [`${c.enviadas} de ${c.total} ${c.total === 1 ? 'rutina enviada' : 'rutinas enviadas'}`]
  if (c.alertas > 0) partes.push(`${c.alertas} con alerta`)
  if (c.borradores > 0) partes.push(`${c.borradores} en borrador`)
  return partes.join(', ')
}

/** «Últimos 30 días: 20 completos, 5 parciales, 3 faltantes, 2 sin dato». */
export function resumenMes(dias: EstadoDiaMes[]): string {
  const cuenta = (e: EstadoDiaMes) => dias.filter((d) => d === e).length
  const partes = [
    plural(cuenta('completo'), 'completo', 'completos'),
    plural(cuenta('parcial'), 'parcial', 'parciales'),
    plural(cuenta('faltante'), 'faltante', 'faltantes'),
    `${cuenta('sin_dato')} sin dato`,
  ]
  return `Últimos ${dias.length} días: ${partes.join(', ')}`
}

/** true si hay rutinas y todas están enviadas (con o sin alerta). */
export function trenteraLlena(huevos: EstadoHuevo[]): boolean {
  return huevos.length > 0 && huevos.every((h) => h === 'enviado' || h === 'alerta')
}
