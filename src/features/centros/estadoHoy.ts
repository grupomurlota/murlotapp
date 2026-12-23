/**
 * Estado de cada rutina de Hoy combinando lo del servidor (caché de `tareas_rutina`) con lo
 * capturado en este celular (tabla `capturas` de Dexie). Lógica pura.
 */
import type { EstadoHuevoDia } from '../../components/trenteraConteo'
import type { EstadoCaptura } from '../../lib/offline/db'
import type { EstadoTareaRutina } from '../../lib/supabase/tipos'

/** Lo que muestra la tarjeta: los estados de la tarea más «Por enviar» (guardada en el celular, sin llegar). */
export type EstadoTarjeta = EstadoTareaRutina | 'por_enviar'

/**
 * Gana lo más avanzado: si el servidor ya la tiene enviada o revisada, eso; si no, lo del celular
 * (borrador → «A medias»; pendiente, enviando o con error → «Por enviar»; enviada → «Enviada»).
 */
export function combinarEstado(servidor: EstadoTareaRutina, local: EstadoCaptura | undefined): EstadoTarjeta {
  if (servidor === 'enviada' || servidor === 'revisada') return servidor
  switch (local) {
    case 'enviada':
      return 'enviada'
    case 'pendiente':
    case 'enviando':
    case 'error':
      return 'por_enviar'
    case 'borrador':
      return servidor === 'omitida' ? servidor : 'borrador'
    default:
      return servidor
  }
}

/**
 * Huevo de la trentera. Lo guardado en el celular que falta por enviar tiene su propio huevo: ya no
 * hay que hacerlo, pero tampoco ha llegado. SUPUESTO: el aviso de validación («igual que ayer») pinta
 * el huevo solo cuando ya se envió, y una rutina omitida no llena su hueco.
 */
export function huevoDe(estado: EstadoTarjeta, conAvisos: boolean): EstadoHuevoDia {
  switch (estado) {
    case 'pendiente':
    case 'omitida':
      return 'vacio'
    case 'borrador':
      return 'borrador'
    case 'por_enviar':
      return 'por_enviar'
    case 'enviada':
    case 'revisada':
      return conAvisos ? 'alerta' : 'enviado'
  }
}

/** ¿Todavía hay que capturarla? */
export function faltaCapturar(estado: EstadoTarjeta): boolean {
  return estado === 'pendiente' || estado === 'borrador' || estado === 'omitida'
}

const DIA_SUELTO = /^(lunes|martes|miércoles|jueves|viernes|sábado|domingo)$/i

/**
 * Momento sugerido que se entiende en un renglón: una hora o una frase corta («Cierre del día»). Las
 * notas del catálogo («Lunes equipo y nidos; viernes corrales») no dicen cuándo toca hoy: no se muestran.
 */
export function momentoCorto(hora: string | null): string | null {
  if (!hora || /[;(]/.test(hora) || DIA_SUELTO.test(hora.trim())) return null
  return hora
}

/** Primero las que tienen hora, luego las que no la dicen y al final las del cierre del día. */
function minutosSugeridos(hora: string | null): number {
  const reloj = /^(\d{1,2}):(\d{2})/.exec(hora ?? '')
  if (reloj) return Number(reloj[1]) * 60 + Number(reloj[2])
  return /^cierre/i.test(hora ?? '') ? 25 * 60 : 24 * 60
}

const TURNO: Record<EstadoTarjeta, number> = { borrador: 0, pendiente: 1, omitida: 2, por_enviar: 3, enviada: 4, revisada: 4 }

/**
 * Orden de la lista de Hoy: lo que quedó a medias, lo que falta (por hora sugerida) y al final lo ya
 * hecho. La primera es la que sigue. Con la misma hora se respeta el orden en que venían.
 */
export function ordenarRutinas<T extends { estadoTarjeta: EstadoTarjeta; horaSugerida: string | null }>(rutinas: readonly T[]): T[] {
  return [...rutinas].sort(
    (a, b) => TURNO[a.estadoTarjeta] - TURNO[b.estadoTarjeta] || minutosSugeridos(a.horaSugerida) - minutosSugeridos(b.horaSugerida),
  )
}
