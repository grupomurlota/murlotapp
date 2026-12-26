/**
 * Pendientes del centro: lo que falta, lo que hay que enviar y lo que hay que arreglar.
 * Lógica pura (sirve sin señal). La base hace lo mismo en `dias_abierta` y `aplicar_cambio_de_incidencia`:
 * si cambia una, cambia la otra.
 */
import { fechaHoyMexico } from '../supabase/tipos'
import { diasEntreFechas } from './fechas'

export type CategoriaIncidencia = 'equipo' | 'mantenimiento' | 'abasto' | 'envio' | 'sanitaria' | 'seguridad' | 'otra'
export type EstadoIncidencia = 'abierta' | 'en_atencion' | 'resuelta' | 'cancelada'
export type PrioridadIncidencia = 'normal' | 'urgente'
export type LeTocaA = 'centro' | 'compras' | 'logistica' | 'direccion' | 'mvz'

/** Fila de `incidencias`. Las fechas van en `AAAA-MM-DD`, de México. */
export interface Incidencia {
  id: string
  centro_id: string
  area_id: string | null
  categoria: CategoriaIncidencia
  texto: string
  cantidad: string | null
  para_el: string | null
  prioridad: PrioridadIncidencia
  le_toca_a: LeTocaA
  estado: EstadoIncidencia
  foto_ruta: string | null
  abierta_el: string
  cerrada_el: string | null
  creado_por: string | null
}

/** Fila de `incidencias_cambios`: lo que no cambió va nulo. */
export interface CambioIncidencia {
  id: string
  incidencia_id: string
  centro_id: string
  estado: EstadoIncidencia | null
  prioridad: PrioridadIncidencia | null
  le_toca_a: LeTocaA | null
  nota: string | null
  /** Hora ISO en que se hizo, no en que se envió. */
  hecho_en: string
  creado_por: string | null
}

/** SUPUESTO: a quién se le propone cada categoría; quien captura puede cambiarlo. */
export const LE_TOCA_POR_CATEGORIA: Record<CategoriaIncidencia, LeTocaA> = {
  equipo: 'centro',
  mantenimiento: 'centro',
  abasto: 'compras',
  envio: 'logistica',
  sanitaria: 'mvz',
  seguridad: 'centro',
  otra: 'centro',
}

/** Resuelta o cancelada. */
export function estaCerrada(estado: EstadoIncidencia): boolean {
  return estado === 'resuelta' || estado === 'cancelada'
}

/** Días desde que se anotó hasta el cierre, o hasta hoy si sigue abierta. Nunca menos de cero. */
export function diasAbierta(abierta: string, cierre: string | null, hoy: string): number {
  return Math.max(0, diasEntreFechas(abierta, cierre ?? hoy))
}

const NOMBRES_GENERALES: Record<EstadoIncidencia, string> = {
  abierta: 'Abierto',
  en_atencion: 'En atención',
  resuelta: 'Resuelto',
  cancelada: 'Cancelado',
}

const NOMBRES_POR_CATEGORIA: Partial<Record<CategoriaIncidencia, Record<EstadoIncidencia, string>>> = {
  abasto: { abierta: 'Por pedir', en_atencion: 'En camino', resuelta: 'Recibido', cancelada: 'Cancelado' },
  envio: { abierta: 'Por enviar al destino', en_atencion: 'En camino', resuelta: 'Entregado', cancelada: 'Cancelado' },
}

/** El estado como se lee en pantalla, según lo que se pidió. */
export function nombreEstado(categoria: CategoriaIncidencia, estado: EstadoIncidencia): string {
  return (NOMBRES_POR_CATEGORIA[categoria] ?? NOMBRES_GENERALES)[estado]
}

/** Del más viejo al más nuevo. Compara la hora y no su texto: el servidor la escribe con `+00:00` y el celular con `Z`. */
function porHora(a: CambioIncidencia, b: CambioIncidencia): number {
  return Date.parse(a.hecho_en) - Date.parse(b.hecho_en) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
}

/** El pendiente con sus cambios: en cada campo queda el último valor. No importa el orden en que lleguen. */
export function aplicarCambios(i: Incidencia, cambios: CambioIncidencia[]): Incidencia {
  const resultado = { ...i }
  for (const c of cambios.filter((x) => x.incidencia_id === i.id).sort(porHora)) {
    if (c.prioridad) resultado.prioridad = c.prioridad
    if (c.le_toca_a) resultado.le_toca_a = c.le_toca_a
    if (c.estado) {
      resultado.estado = c.estado
      resultado.cerrada_el = estaCerrada(c.estado) ? fechaHoyMexico(new Date(c.hecho_en)) : null
    }
  }
  return resultado
}

/**
 * Lo del servidor y lo del celular en una sola lista, sin repetir: si el servidor ya tiene el pendiente, manda su fila.
 * Encima van los cambios que el servidor todavía no devuelve.
 */
export function combinarIncidencias(
  servidor: Incidencia[],
  altasLocales: Incidencia[],
  cambiosLocales: CambioIncidencia[],
): Incidencia[] {
  const porId = new Map<string, Incidencia>()
  for (const i of [...servidor, ...altasLocales]) if (!porId.has(i.id)) porId.set(i.id, i)
  return [...porId.values()].map((i) => aplicarCambios(i, cambiosLocales))
}

/** La lista principal, sin los cerrados: urgentes, con fecha vencida, con más días abiertos y por texto. */
export function ordenarIncidencias(lista: Incidencia[], hoy: string): Incidencia[] {
  const urgente = (i: Incidencia) => Number(i.prioridad === 'urgente')
  const vencida = (i: Incidencia) => Number(i.para_el !== null && i.para_el < hoy)
  const dias = (i: Incidencia) => diasAbierta(i.abierta_el, i.cerrada_el, hoy)
  return lista
    .filter((i) => !estaCerrada(i.estado))
    .sort(
      (a, b) =>
        urgente(b) - urgente(a) || vencida(b) - vencida(a) || dias(b) - dias(a) || a.texto.localeCompare(b.texto, 'es-MX'),
    )
}
