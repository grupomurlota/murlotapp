import type { SupabaseClient } from '@supabase/supabase-js'
import { leerTodo } from '../../../supabase/functions/_shared/paginas'
import { sumarDiasFecha } from '../../lib/dominio/fechas'
import type { CambioIncidencia, Incidencia } from '../../lib/dominio/incidencias'
import { siExiste } from '../../lib/offline/operacion'
import { fechaHoyMexico, type CentroResumen } from '../../lib/supabase/tipos'
import { filas, nombresDe, useLectura, type DatosEnPantalla } from './useDatosMando'

/** Los cerrados se siguen viendo estos días. */
export const DIAS_CERRADOS = 14

export interface AreaPendiente {
  id: string
  centro_id: string
  nombre: string
}

export interface DatosPendientesRed {
  hoy: string
  centros: CentroResumen[]
  areas: AreaPendiente[]
  /** Los abiertos de todos los centros y los que se cerraron en los últimos días. */
  pendientes: Incidencia[]
  /** Falso si la base todavía no tiene los pendientes. */
  disponible: boolean
  /** Cuándo se leyeron los datos (marca ISO). */
  leido: string
}

export async function cargarPendientesRed(cliente: SupabaseClient): Promise<DatosPendientesRed> {
  const hoy = fechaHoyMexico()
  const consulta = () => cliente.from('v_incidencias').select('*')
  const [centros, areas, pendientes] = await Promise.all([
    cliente.from('centros').select('id, codigo, nombre, activo').order('codigo').then(filas<CentroResumen>),
    cliente.from('areas').select('id, centro_id, nombre').is('archivado_en', null).order('nombre').then(filas<AreaPendiente>),
    siExiste<Incidencia[] | null>(
      Promise.all([
        leerTodo<Incidencia>((de, a) => consulta().is('cerrada_el', null).order('id').range(de, a)),
        leerTodo<Incidencia>((de, a) => consulta().gte('cerrada_el', sumarDiasFecha(hoy, -DIAS_CERRADOS)).order('id').range(de, a)),
        // Uno que se cierra entre las dos lecturas viene en ambas.
      ]).then((partes) => [...new Map(partes.flat().map((p) => [p.id, p])).values()]),
      null,
    ),
  ])
  return { hoy, centros, areas, pendientes: pendientes ?? [], disponible: pendientes !== null, leido: new Date().toISOString() }
}

export const usePendientesRed = (): DatosEnPantalla<DatosPendientesRed> => useLectura(cargarPendientesRed)

export interface CambioConNombre extends CambioIncidencia {
  /** Quién lo hizo, si la persona lo puede ver. */
  nombre: string | null
}

/** La historia de un pendiente, de lo más nuevo a lo más viejo. */
export async function cargarHistoria(cliente: SupabaseClient, incidenciaId: string): Promise<CambioConNombre[]> {
  const cambios = await leerTodo<CambioIncidencia>((de, a) =>
    cliente
      .from('incidencias_cambios')
      .select('id, incidencia_id, centro_id, estado, prioridad, le_toca_a, nota, hecho_en, creado_por')
      .eq('incidencia_id', incidenciaId)
      .order('id')
      .range(de, a),
  )
  const nombres = await nombresDe(cliente, cambios.map((c) => c.creado_por))
  return cambios
    .map((c) => ({ ...c, nombre: (c.creado_por && nombres.get(c.creado_por)) || null }))
    .sort((a, b) => Date.parse(b.hecho_en) - Date.parse(a.hecho_en) || (a.id < b.id ? 1 : -1))
}

export type NuevoPendiente = Omit<Incidencia, 'estado' | 'foto_ruta' | 'cerrada_el' | 'creado_por'>
export type NuevoCambio = Omit<CambioIncidencia, 'creado_por'>

/** El identificador ya estaba guardado con lo que decía un intento anterior. */
export const LLEGO_EL_ANTERIOR = Symbol('llegó el anterior')

/** Lo que se le dice a la persona si no se guardó; nulo si se guardó. */
type Resultado = Promise<string | typeof LLEGO_EL_ANTERIOR | null>

/**
 * Se guarda con el identificador que trae: si se reintenta algo que sí había llegado, la base contesta que ya lo
 * tiene (23505) y cuenta como guardado. Con un identificador reusado para algo distinto, lo guardado es lo anterior.
 */
async function insertar(cliente: SupabaseClient, tabla: 'incidencias' | 'incidencias_cambios', fila: NuevoPendiente | NuevoCambio, reusado = false): Resultado {
  const { error } = await cliente.from(tabla).insert({ ...fila } as Record<string, unknown>)
  if (!error) return null
  if (error.code === '23505') return reusado ? LLEGO_EL_ANTERIOR : null
  if (error.code === '42501') return 'Tu usuario no puede cambiar los pendientes de este centro. Lo que escribiste sigue aquí.'
  if (/^2[23]/.test(error.code ?? '')) return 'Hay un dato que no se aceptó. Revísalo e inténtalo de nuevo. Lo que escribiste sigue aquí.'
  return 'Revisa tu conexión e inténtalo de nuevo. Lo que escribiste sigue aquí.'
}

/** El pendiente nunca se edita: cada cambio es una fila nueva y la base calcula cómo queda. */
export const registrarCambio = (cliente: SupabaseClient, cambio: NuevoCambio, reusado?: boolean): Resultado => insertar(cliente, 'incidencias_cambios', cambio, reusado)
export const registrarPendiente = (cliente: SupabaseClient, pendiente: NuevoPendiente, reusado?: boolean): Resultado => insertar(cliente, 'incidencias', pendiente, reusado)
