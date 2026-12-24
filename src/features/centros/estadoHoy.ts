/**
 * Estado de cada rutina de Hoy combinando lo del servidor (caché de `tareas_rutina`) con lo
 * capturado en este celular (tabla `capturas` de Dexie). Lógica pura.
 */
import type { EstadoHuevoDia } from '../../components/trenteraConteo'
import type { CapturaLocal, EstadoCaptura } from '../../lib/offline/db'
import type { EstadoTareaRutina } from '../../lib/supabase/tipos'
import type { CapturaDelDia } from './useCapturasDelDia'

/**
 * Lo que muestra la tarjeta: los estados de la tarea más «Por enviar» (guardada en el celular, se envía
 * sola) y «Con error» (guardada, pero no se envía hasta que alguien la revise).
 */
export type EstadoTarjeta = EstadoTareaRutina | 'por_enviar' | 'con_error'

/**
 * Lo que sigue en el celular sin llegar gana siempre (error → «Con error»; pendiente o enviando → «Por
 * enviar»): una rutina puede tener varias capturas en el día, y que el servidor ya tenga una no quiere decir
 * que tenga todas. Después, lo que el servidor tiene enviado o revisado: ni un borrador ni lo enviado desde
 * este celular se lo bajan. Si no lo tiene, lo del celular (enviada → «Enviada»; borrador → «A medias»).
 */
export function combinarEstado(servidor: EstadoTareaRutina, local: EstadoCaptura | undefined): EstadoTarjeta {
  if (local === 'error') return 'con_error'
  if (local === 'pendiente' || local === 'enviando') return 'por_enviar'
  if (servidor === 'enviada' || servidor === 'revisada') return servidor
  if (local === 'enviada') return 'enviada'
  if (local === 'borrador' && servidor !== 'omitida') return 'borrador'
  return servidor
}

const ORDEN_CAPTURA: Record<EstadoCaptura, number> = { error: 0, pendiente: 1, enviando: 1, enviada: 2, borrador: 3 }

/**
 * Cuál de las capturas de una rutina dice cómo va (puede haber varias en el día, una por área): la que no
 * se pudo enviar, luego lo que está por enviar, lo enviado y al final un borrador, porque empezar otra área
 * no deshace lo ya enviado. Entre iguales, la más nueva. Lo usan Hoy y la rutina al abrirla, para decir lo mismo.
 */
export function compararCapturas(a: CapturaLocal, b: CapturaLocal): number {
  return ORDEN_CAPTURA[a.estado] - ORDEN_CAPTURA[b.estado] || b.capturadoEn.localeCompare(a.capturadoEn)
}

/** La primera según `compararCapturas`. */
export function elegirCapturaDeTarea(lista: readonly CapturaDelDia[]): CapturaDelDia | undefined {
  return [...lista].sort((a, b) => compararCapturas(a.captura, b.captura))[0]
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
    case 'con_error':
      return estado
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

const TURNO: Record<EstadoTarjeta, number> = {
  con_error: 0,
  borrador: 1,
  pendiente: 2,
  omitida: 3,
  por_enviar: 4,
  enviada: 5,
  revisada: 5,
}

/**
 * Orden de la lista de Hoy: lo que no se pudo enviar, lo que quedó a medias, lo que falta (por hora
 * sugerida) y al final lo ya hecho. Con la misma hora se respeta el orden en que venían.
 */
export function ordenarRutinas<T extends { estadoTarjeta: EstadoTarjeta; horaSugerida: string | null }>(rutinas: readonly T[]): T[] {
  return [...rutinas].sort(
    (a, b) => TURNO[a.estadoTarjeta] - TURNO[b.estadoTarjeta] || minutosSugeridos(a.horaSugerida) - minutosSugeridos(b.horaSugerida),
  )
}
