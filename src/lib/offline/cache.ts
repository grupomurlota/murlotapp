import type { SupabaseClient } from '@supabase/supabase-js'
import { sumarDiasFecha } from '../dominio/fechas'
import { supabase as clientePorDefecto } from '../supabase/cliente'
import { descargarParaCelular } from '../supabase/estadoAcceso'
import {
  fechaHoyMexico,
  type Area,
  type CentroResumen,
  type LineaGenetica,
  type ModuloCentro,
  type Parvada,
  type PlanSemanal,
  type TareaRutina,
} from '../supabase/tipos'
import { marcasDeEnvio } from './capasLocales'
import { db, type PlantillaGuardada } from './db'

/**
 * Caché de lectura del espacio Centros.
 *
 * `sincronizarCatalogo` descarga de Supabase lo que la persona puede ver de un centro (los
 * permisos por fila filtran) y lo guarda en Dexie; `leerCatalogo` lo lee de Dexie y sirve sin señal.
 */

/** Cuántos días antes de hoy se puede capturar una rutina que faltó. */
export const DIAS_ATRAS = 7

export interface CatalogoCentro {
  centroId: string
  centro: CentroResumen | null
  modulos: ModuloCentro[]
  areas: Area[]
  lineas: LineaGenetica[]
  planSemanal: PlanSemanal[]
  parvadas: Parvada[]
  /** Solo las vigentes: con ellas empieza todo lo nuevo. */
  plantillas: PlantillaGuardada[]
  /** Versiones que ya no están vigentes. Lo ya capturado se abre con la suya: ver `plantillaPorId`. */
  plantillasAnteriores: PlantillaGuardada[]
  tareas: TareaRutina[]
  /** Cuándo empezó la última descarga (ISO): lo enviado después puede no venir aquí. Nulo si nunca se descargó en este celular. */
  sincronizadoEn: string | null
  /** Lo que ya se había enviado al empezar esa descarga (ver `marcasDeEnvio`). */
  enviadas?: string[]
}

export class ErrorSinConexion extends Error {
  constructor() {
    super('No hay conexión con el servidor.')
    this.name = 'ErrorSinConexion'
  }
}

/** Separa las versiones vigentes de las anteriores. */
function separarVersiones(todas: PlantillaGuardada[]): Pick<CatalogoCentro, 'plantillas' | 'plantillasAnteriores'> {
  return { plantillas: todas.filter((p) => p.vigente), plantillasAnteriores: todas.filter((p) => !p.vigente) }
}

/**
 * La versión exacta de una rutina, esté vigente o no. Es la forma de abrir algo ya capturado: el
 * servidor no acepta que una captura cambie de plantilla. Nulo si no está en el celular.
 */
export function plantillaPorId(catalogo: CatalogoCentro, id: string): PlantillaGuardada | null {
  return catalogo.plantillas.find((p) => p.id === id) ?? catalogo.plantillasAnteriores.find((p) => p.id === id) ?? null
}

async function filas<T>(consulta: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const { data, error } = await consulta
  if (error) throw error
  return (data ?? []) as T[]
}

/**
 * Descarga el catálogo de un centro y lo guarda en Dexie (reemplaza lo anterior de ese centro).
 * Si una consulta falla o la cuenta está en pausa, no toca lo guardado: el celular sigue con la
 * copia anterior.
 */
export async function sincronizarCatalogo(
  centroId: string,
  cliente: SupabaseClient | null = clientePorDefecto,
  hoy: string = fechaHoyMexico(),
): Promise<CatalogoCentro> {
  if (!cliente) throw new ErrorSinConexion()

  // La hora de antes de preguntar: algo puede enviarse a media descarga y no alcanzar a venir en ella.
  const sincronizadoEn = new Date().toISOString()
  const enviadas = await marcasDeEnvio(centroId)
  const [centros, modulos, areas, lineas, planSemanal, parvadas, filasPlantillas, tareas] = await descargarParaCelular(cliente, () => Promise.all([
    filas<CentroResumen>(cliente.from('centros').select('*').eq('id', centroId)),
    filas<ModuloCentro>(cliente.from('modulos_centro').select('*').eq('centro_id', centroId)),
    filas<Area>(cliente.from('areas').select('*').eq('centro_id', centroId).is('archivado_en', null)),
    filas<LineaGenetica>(cliente.from('lineas_geneticas').select('*')),
    filas<PlanSemanal>(cliente.from('plan_semanal').select('*').eq('centro_id', centroId)),
    filas<Parvada>(cliente.from('parvadas').select('*').eq('centro_id', centroId).is('archivado_en', null)),
    // Todas las versiones: un borrador o un lote se termina con la versión con la que empezó.
    filas<PlantillaGuardada>(cliente.from('plantillas_rutina').select('*')),
    // SUPUESTO: las de hoy y las de los días que todavía se pueden capturar; la trentera del mes (bloque 4) las consulta en línea.
    filas<TareaRutina>(cliente.from('tareas_rutina').select('*').eq('centro_id', centroId).gte('fecha', sumarDiasFecha(hoy, -DIAS_ATRAS)).lte('fecha', hoy)),
  ]))

  // Se descartan filas incompletas para que una plantilla mal cargada no rompa la pantalla Hoy.
  const plantillas = filasPlantillas.filter((p) => p && typeof p.codigo === 'string' && Array.isArray(p.campos))

  await db.transaction(
    'rw',
    [db.centros, db.modulos, db.areas, db.lineas, db.planSemanal, db.parvadas, db.plantillas, db.tareas, db.sincronizaciones],
    async () => {
      await Promise.all([
        db.modulos.where('centro_id').equals(centroId).delete(),
        db.areas.where('centro_id').equals(centroId).delete(),
        db.planSemanal.where('centro_id').equals(centroId).delete(),
        db.parvadas.where('centro_id').equals(centroId).delete(),
        db.tareas.where('centro_id').equals(centroId).delete(),
      ])
      // Plantillas y líneas son de toda la red: se reemplazan completas.
      await Promise.all([db.plantillas.clear(), db.lineas.clear()])
      await Promise.all([
        db.centros.bulkPut(centros),
        db.modulos.bulkPut(modulos),
        db.areas.bulkPut(areas),
        db.lineas.bulkPut(lineas),
        db.planSemanal.bulkPut(planSemanal),
        db.parvadas.bulkPut(parvadas),
        db.plantillas.bulkPut(plantillas),
        db.tareas.bulkPut(tareas),
        db.sincronizaciones.put({ centroId, sincronizadoEn, fechaTareas: hoy, enviadas }),
      ])
    },
  )

  return {
    centroId,
    centro: centros[0] ?? null,
    modulos,
    areas,
    lineas,
    planSemanal,
    parvadas,
    ...separarVersiones(plantillas),
    tareas,
    sincronizadoEn,
    enviadas,
  }
}

/** Lee de Dexie el catálogo de un centro (sin red). */
export async function leerCatalogo(centroId: string): Promise<CatalogoCentro> {
  return db.transaction(
    'r',
    [db.centros, db.modulos, db.areas, db.lineas, db.planSemanal, db.parvadas, db.plantillas, db.tareas, db.sincronizaciones],
    async () => {
      const [centro, modulos, areas, lineas, planSemanal, parvadas, plantillas, tareas, sincronizacion] = await Promise.all([
        db.centros.get(centroId),
        db.modulos.where('centro_id').equals(centroId).toArray(),
        db.areas.where('centro_id').equals(centroId).toArray(),
        db.lineas.toArray(),
        db.planSemanal.where('centro_id').equals(centroId).toArray(),
        db.parvadas.where('centro_id').equals(centroId).toArray(),
        db.plantillas.toArray(),
        db.tareas.where('centro_id').equals(centroId).toArray(),
        db.sincronizaciones.get(centroId),
      ])
      return {
        centroId,
        centro: centro ?? null,
        modulos,
        areas,
        lineas,
        planSemanal,
        parvadas,
        ...separarVersiones(plantillas),
        tareas,
        sincronizadoEn: sincronizacion?.sincronizadoEn ?? null,
        enviadas: sincronizacion?.enviadas,
      }
    },
  )
}
