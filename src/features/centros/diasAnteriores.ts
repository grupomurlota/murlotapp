/**
 * Rutinas de los últimos días que todavía se pueden capturar (lógica pura, sin React ni red).
 *
 * Qué tocaba cada día lo decide el mismo motor que Hoy y Mando, con el id de tarea de ese día: capturarla
 * después cuenta para su fecha y nunca se duplica.
 */
import { fechaLarga, sumarDiasFecha } from '../../lib/dominio/fechas'
import { DIAS_ATRAS, type CatalogoCentro } from '../../lib/offline/cache'
import type { CapturaLocal } from '../../lib/offline/db'
import { fechaHoyMexico, type CentroResumen } from '../../lib/supabase/tipos'
import { combinarEstado, compararCapturas } from './estadoHoy'
import { buscarRutinaDeHoy, rutinasDeHoy, type RutinaDeHoy } from './rutinasCentro'

export { DIAS_ATRAS }

const REPORTE_SEMANAL = 'R-21'

export interface DiaConFaltantes {
  /** `AAAA-MM-DD` */
  fecha: string
  /** Solo las que faltan: pendientes o a medias. */
  rutinas: RutinaDeHoy[]
}

/** Los días que se pueden capturar antes de `hoy`, del más reciente al más antiguo. */
export function diasAtras(hoy: string): string[] {
  return Array.from({ length: DIAS_ATRAS }, (_, i) => sumarDiasFecha(hoy, -1 - i))
}

/**
 * Desde qué día espera rutinas el centro: su arranque o, si no está puesto, la tarea más antigua que tiene el
 * celular. Nulo si no hay ninguna: no se inventan faltantes.
 */
function desdeCuando(catalogo: CatalogoCentro, centro: CentroResumen): string | null {
  if (catalogo.centro?.fecha_arranque) return catalogo.centro.fecha_arranque.slice(0, 10)
  const fechas = catalogo.tareas.filter((t) => t.centro_id === centro.id).map((t) => t.fecha.slice(0, 10))
  return fechas.sort()[0] ?? null
}

/** Lo que tocaba ese día, igual que lo cuenta Mando: una parvada no espera nada antes de nacer. */
function rutinasDelDia(catalogo: CatalogoCentro, centro: CentroResumen, fecha: string, roles?: readonly string[]): RutinaDeHoy[] {
  const parvadas = catalogo.parvadas.filter((p) => !p.fecha_nacimiento || p.fecha_nacimiento.slice(0, 10) <= fecha)
  return rutinasDeHoy({ ...catalogo, parvadas }, centro, fecha, roles).map((r) =>
    r.codigo === REPORTE_SEMANAL ? { ...r, nombre: `Reporte del ${fechaLarga(fecha)}` } : r,
  )
}

/**
 * Días anteriores con rutinas sin capturar, solo las que le tocan a los roles de la persona. Lo que ya está en el
 * servidor, en la cola o con error no falta: lo que tiene error se corrige desde Por enviar. Una omitida con
 * motivo tampoco, igual que en Mando.
 */
export function diasConFaltantes(
  catalogo: CatalogoCentro,
  centro: CentroResumen,
  hoy: string,
  roles: readonly string[] | undefined,
  locales: readonly CapturaLocal[],
): DiaConFaltantes[] {
  const desde = desdeCuando(catalogo, centro)
  if (!desde) return []
  const porTarea = new Map<string, CapturaLocal>()
  for (const c of [...locales].sort(compararCapturas)) if (c.tareaId && !porTarea.has(c.tareaId)) porTarea.set(c.tareaId, c)
  return diasAtras(hoy)
    .filter((fecha) => fecha >= desde)
    .map((fecha) => ({
      fecha,
      rutinas: rutinasDelDia(catalogo, centro, fecha, roles).flatMap((r) => {
        const estado = combinarEstado(r.estado, porTarea.get(r.id)?.estado)
        return estado === 'pendiente' || estado === 'borrador' ? [{ ...r, estado }] : []
      }),
    }))
    .filter((d) => d.rutinas.length > 0)
}

/** La rutina de esa tarea y su día, si es de hoy o de los días que todavía se pueden capturar. */
export function buscarRutinaReciente(
  catalogo: CatalogoCentro,
  centro: CentroResumen,
  hoy: string,
  tareaId: string,
  roles?: readonly string[],
): { rutina: RutinaDeHoy; fecha: string } | null {
  const deHoy = buscarRutinaDeHoy(catalogo, centro, hoy, tareaId, roles)
  if (deHoy) return { rutina: deHoy, fecha: hoy }
  const desde = desdeCuando(catalogo, centro)
  if (!desde) return null
  for (const fecha of diasAtras(hoy)) {
    if (fecha < desde) break
    const rutina = rutinasDelDia(catalogo, centro, fecha, roles).find((r) => r.id === tareaId)
    if (rutina) return { rutina, fecha }
  }
  return null
}

/**
 * ¿Lo que se capture en este momento para ese día queda como capturado después?
 * SUPUESTO: desde las 4:00 del día siguiente, para no contar a quien empieza de noche y termina pasada la medianoche.
 */
export function quedaDespues(fecha: string, ahora: Date = new Date()): boolean {
  return fechaHoyMexico(new Date(ahora.getTime() - 4 * 60 * 60 * 1000)) > fecha
}
