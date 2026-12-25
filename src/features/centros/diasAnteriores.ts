/**
 * Rutinas de los últimos días que todavía se pueden capturar (lógica pura, sin React ni red).
 *
 * Qué tocaba cada día lo decide el mismo motor que Hoy y Mando, con el id de tarea de ese día: capturarla
 * después cuenta para su fecha y nunca se duplica.
 */
import { sumarDiasFecha } from '../../lib/dominio/fechas'
import { DIAS_ATRAS, type CatalogoCentro } from '../../lib/offline/cache'
import type { CapturaLocal } from '../../lib/offline/db'
import { idOtraBitacora } from '../../lib/routines/tareas'
import type { CentroResumen } from '../../lib/supabase/tipos'
import { combinarEstado, compararCapturas, type EstadoTarjeta } from './estadoHoy'
import { RUTINA_INFORME } from './firmaInforme'
import { buscarRutinaDeHoy, rutinasDeHoy, type RutinaDeHoy } from './rutinasCentro'

export { DIAS_ATRAS }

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
export function desdeCuando(catalogo: CatalogoCentro, centro: CentroResumen): string | null {
  if (catalogo.centro?.fecha_arranque) return catalogo.centro.fecha_arranque.slice(0, 10)
  const fechas = catalogo.tareas.filter((t) => t.centro_id === centro.id).map((t) => t.fecha.slice(0, 10))
  return fechas.sort()[0] ?? null
}

/** Lo que tocaba ese día, igual que lo cuenta Mando: una parvada no espera nada antes de nacer. */
function rutinasDelDia(catalogo: CatalogoCentro, centro: CentroResumen, fecha: string, roles?: readonly string[]): RutinaDeHoy[] {
  const parvadas = catalogo.parvadas.filter((p) => !p.fecha_nacimiento || p.fecha_nacimiento.slice(0, 10) <= fecha)
  return rutinasDeHoy({ ...catalogo, parvadas }, centro, fecha, roles)
}

const falta = (estado: EstadoTarjeta) => estado === 'pendiente' || estado === 'borrador'

/**
 * ¿Ese día la parvada ya tiene su otra bitácora diaria? Pasa cuando se movió de crecedora a reproductora: pedir
 * también la de hoy restaría dos veces las mismas muertes.
 */
export function cubiertaPorLaOtra(centro: Pick<CentroResumen, 'id'>, fecha: string, r: Pick<RutinaDeHoy, 'codigo' | 'parvadaId'>, estadoDe: (tareaId: string) => EstadoTarjeta): boolean {
  const otra = idOtraBitacora(centro.id, r.codigo, fecha, r.parvadaId)
  return otra !== null && !falta(estadoDe(otra))
}

/**
 * Días anteriores con rutinas sin capturar, solo las que le tocan a los roles de la persona. Lo que ya está en el
 * servidor, en la cola o con error no falta: lo que tiene error se corrige desde Por enviar. Una omitida con
 * motivo tampoco, igual que en Mando. El informe semanal no va aquí: lo recuerda su propio aviso en Hoy.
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
  const enServidor = new Map(catalogo.tareas.map((t) => [t.id, t.estado]))
  const estadoDe = (id: string) => combinarEstado(enServidor.get(id) ?? 'pendiente', porTarea.get(id)?.estado)
  return diasAtras(hoy)
    .filter((fecha) => fecha >= desde)
    .map((fecha) => ({
      fecha,
      rutinas: rutinasDelDia(catalogo, centro, fecha, roles).flatMap((r) => {
        const estado = estadoDe(r.id)
        return r.codigo !== RUTINA_INFORME && (estado === 'pendiente' || estado === 'borrador') && !cubiertaPorLaOtra(centro, fecha, r, estadoDe) ? [{ ...r, estado }] : []
      }),
    }))
    .filter((d) => d.rutinas.length > 0)
}

/** El catálogo y la operación se piden a la vez, pero no en el mismo instante. */
const MISMA_DESCARGA_MS = 5_000

/**
 * Hoy y los días anteriores en que a alguna parvada le falta su bitácora diaria, del más reciente al más antiguo: lo
 * que comió ese día no se sabe. No mira roles, y una omitida también falta. Nulo si no se puede saber: con el catálogo
 * más nuevo que la operación (`operacionEn`), una bitácora puede venir en las tareas y no en lo que se sirvió.
 */
export function diasSinBitacora(
  catalogo: CatalogoCentro,
  centro: CentroResumen,
  hoy: string,
  locales: readonly Pick<CapturaLocal, 'tareaId' | 'estado'>[],
  operacionEn: string | null,
): string[] | null {
  if (!operacionEn || (catalogo.sincronizadoEn && Date.parse(catalogo.sincronizadoEn) - Date.parse(operacionEn) > MISMA_DESCARGA_MS)) return null
  const capturadas = new Set([
    ...catalogo.tareas.filter((t) => t.estado === 'enviada' || t.estado === 'revisada').map((t) => t.id),
    ...locales.filter((c) => c.estado !== 'borrador').map((c) => c.tareaId),
  ])
  return [hoy, ...diasAtras(hoy)].filter((fecha) =>
    rutinasDelDia(catalogo, centro, fecha).some((r) => {
      const otra = idOtraBitacora(centro.id, r.codigo, fecha, r.parvadaId)
      return otra !== null && !capturadas.has(r.id) && !capturadas.has(otra)
    }),
  )
}

/** La rutina de esa tarea y su día, si es de hoy o de los días que todavía se pueden capturar. */
export function buscarRutinaReciente(
  catalogo: CatalogoCentro,
  centro: CentroResumen,
  hoy: string,
  tareaId: string,
  roles?: readonly string[],
): { rutina: RutinaDeHoy; fecha: string } | null {
  const enServidor = (id: string) => catalogo.tareas.find((t) => t.id === id)?.estado ?? 'pendiente'
  const siFalta = (rutina: RutinaDeHoy, fecha: string) =>
    falta(rutina.estado) && cubiertaPorLaOtra(centro, fecha, rutina, enServidor) ? null : { rutina, fecha }
  const deHoy = buscarRutinaDeHoy(catalogo, centro, hoy, tareaId, roles)
  if (deHoy) return siFalta(deHoy, hoy)
  const desde = desdeCuando(catalogo, centro)
  if (!desde) return null
  for (const fecha of diasAtras(hoy)) {
    if (fecha < desde) break
    const rutina = rutinasDelDia(catalogo, centro, fecha, roles).find((r) => r.id === tareaId)
    if (rutina) return siFalta(rutina, fecha)
  }
  return null
}
