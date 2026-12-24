import { encolarCaptura, leerCapturaLocal } from '../../../lib/offline/cola'
import type { CapturaLocal } from '../../../lib/offline/db'
import type { MovimientoParvada } from '../../../lib/offline/operacion'

/**
 * Anular un movimiento de parvada (RF-CEN-08): se envía otra vez la misma captura con `anulado` y su motivo. El
 * formulario no conoce esos dos campos y los borraría, así que una anulación nunca se abre en él.
 */
export function esAnulacion(c: Pick<CapturaLocal, 'datos'>): boolean {
  return c.datos.anulado === true
}

/** Por qué no se aceptó: el motivo que dio la base, sin el «revísala y vuelve a enviarla» de las demás capturas. */
export function porQueNoSeAnulo(c: Pick<CapturaLocal, 'ultimoError'>): string {
  return c.ultimoError?.split(' Detalle: ')[1] ?? c.ultimoError ?? 'No se pudo enviar.'
}

type MovimientoAnulable = MovimientoParvada & Required<Pick<MovimientoParvada, 'plantilla_id' | 'plantilla_version' | 'fecha_captura'>>

/** ¿El renglón trae lo que la base compara antes de aceptar la anulación, y el servidor ya tiene el movimiento? */
export function sePuedeEnviarAnulacion(m: MovimientoParvada): m is MovimientoAnulable {
  return Boolean(!m.sinEnviar && !m.anulado && m.plantilla_id && m.plantilla_version && m.fecha_captura)
}

/**
 * Pone la anulación en la cola. Rutina, versión, fecha, área y parvada van como están en el servidor: si una no
 * coincide, la rechaza. Lo que ya estaba en este celular se conserva; si el movimiento es de otro, viajan solo los
 * dos campos nuevos y la base no toca los demás.
 */
export async function encolarAnulacion(m: MovimientoAnulable, motivo: string, centroId: string, autorId: string | null): Promise<void> {
  const local = await leerCapturaLocal(m.id)
  // La hora de ahora y no la del movimiento: lo que se anula después también se envía después.
  const ahora = new Date().toISOString()
  await encolarCaptura({
    id: m.id,
    // SUPUESTO: un movimiento es por evento, nunca de una tarea del día; la lista descargada no trae la tarea.
    tareaId: local?.tareaId ?? null,
    centroId,
    plantillaId: m.plantilla_id,
    plantillaVersion: m.plantilla_version,
    plantillaCodigo: 'R-07',
    fecha: m.fecha_captura,
    areaId: m.area_id ?? null,
    parvadaId: m.parvada_id,
    datos: { ...local?.datos, anulado: true, motivo_anulacion: motivo },
    camposActualizadosEn: { ...local?.camposActualizadosEn, anulado: ahora, motivo_anulacion: ahora },
    fotoIds: local?.fotoIds ?? [],
    autorId,
    capturadoEn: ahora,
  })
}
