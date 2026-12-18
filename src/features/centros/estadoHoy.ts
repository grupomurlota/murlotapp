/**
 * Estado de cada rutina de Hoy combinando lo del servidor (caché de `tareas_rutina`) con lo
 * capturado en este celular (tabla `capturas` de Dexie). Lógica pura.
 */
import type { EstadoHuevo } from '../../components/trenteraConteo'
import type { EstadoCaptura } from '../../lib/offline/db'
import type { EstadoTareaRutina } from '../../lib/supabase/tipos'

/** Lo que muestra la tarjeta: los estados de la tarea más «Por enviar» (guardada en el celular, sin llegar). */
export type EstadoTarjeta = EstadoTareaRutina | 'por_enviar'

/**
 * Gana lo más avanzado: si el servidor ya la tiene enviada o revisada, eso; si no, lo del celular
 * (borrador → «En borrador»; pendiente, enviando o con error → «Por enviar»; enviada → «Enviada»).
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
 * Huevo de la trentera. SUPUESTO: lo guardado en el celular que falta por enviar ya cuenta como
 * hecho (se envía solo); una captura con avisos de validación (por ejemplo, «igual que ayer») se
 * pinta yema (alerta). SUPUESTO: una rutina omitida no llena su huevo.
 */
export function huevoDe(estado: EstadoTarjeta, conAvisos: boolean): EstadoHuevo {
  switch (estado) {
    case 'pendiente':
    case 'omitida':
      return 'vacio'
    case 'borrador':
      return 'borrador'
    case 'por_enviar':
    case 'enviada':
    case 'revisada':
      return conAvisos ? 'alerta' : 'enviado'
  }
}
