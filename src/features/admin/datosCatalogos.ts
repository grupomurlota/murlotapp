import type { SupabaseClient } from '@supabase/supabase-js'
import { siExiste } from '../../lib/offline/operacion'
import { ErrorSinPermiso } from './errores'
import type {
  Area,
  CentroCatalogo,
  DatosArea,
  DatosCentro,
  DatosLinea,
  DiaPlan,
  LineaGenetica,
  ModuloCentro,
  SocioCentro,
  TipoModulo,
} from './tipos'

/**
 * Consultas de los catálogos de Mando → Administración (RF-ADM-01).
 * Todo pasa por el cliente de Supabase con la sesión de quien entró: los permisos los decide
 * la base con sus permisos por fila (RLS). Aquí no se revisan roles.
 *
 * Nunca se borran áreas ni centros: se archivan (`archivado_en`) o se desactivan.
 */

const COLUMNAS_CENTRO = 'id, codigo, nombre, estado, municipio, zona_horaria, activo, fecha_arranque, socio_id, archivado_en'
const COLUMNAS_CENTRO_CON_CONTEO = `${COLUMNAS_CENTRO}, dia_conteo`
const COLUMNAS_AREA = 'id, centro_id, modulo_id, nombre, tipo_area, capacidad, activa, archivado_en'
const COLUMNAS_LINEA = 'id, nombre, color_huevo, origen, notas'

interface Respuesta<T> {
  data: T | null
  error: unknown
}

export function filas<T>({ data, error }: Respuesta<T[]>): T[] {
  if (error) throw error
  return data ?? []
}

/** Para `update`: si la base no devolvió ninguna fila, el permiso por fila no dejó cambiarla. */
export function exigirCambio<T>(respuesta: Respuesta<T[]>): T {
  const cambiadas = filas(respuesta)
  if (cambiadas.length === 0) throw new ErrorSinPermiso()
  return cambiadas[0]
}

/** Texto recortado; vacío se guarda como nulo. */
export function textoONulo(valor: string): string | null {
  const limpio = valor.trim()
  return limpio === '' ? null : limpio
}

// Centros ---------------------------------------------------------------------

export async function listarCentros(cliente: SupabaseClient): Promise<CentroCatalogo[]> {
  return filas(await cliente.from('centros').select(COLUMNAS_CENTRO).order('nombre'))
}

export async function obtenerCentro(cliente: SupabaseClient, centroId: string): Promise<CentroCatalogo | null> {
  const leer = async (columnas: string): Promise<CentroCatalogo | null> => {
    const { data, error } = await cliente.from('centros').select(columnas).eq('id', centroId).maybeSingle()
    if (error) throw error
    return (data as CentroCatalogo | null) ?? null
  }
  // Si la base todavía no tiene el día de conteo, el centro se lee sin él y la pantalla no lo ofrece.
  const centro = await siExiste<CentroCatalogo | null | undefined>(leer(COLUMNAS_CENTRO_CON_CONTEO), undefined)
  return centro === undefined ? leer(COLUMNAS_CENTRO) : centro
}

export async function actualizarCentro(cliente: SupabaseClient, centroId: string, datos: DatosCentro): Promise<CentroCatalogo> {
  const columnas = datos.dia_conteo === undefined ? COLUMNAS_CENTRO : COLUMNAS_CENTRO_CON_CONTEO
  const respuesta = await cliente.from('centros').update(datos).eq('id', centroId).select(columnas)
  return exigirCambio(respuesta as unknown as Respuesta<CentroCatalogo[]>)
}

/** Los socios de CIIDENNA que se pueden asignar a un centro. Se dan de alta en Mando → Clientes. */
export async function listarSocios(cliente: SupabaseClient): Promise<SocioCentro[]> {
  return filas(
    await cliente.from('organizaciones').select('id, nombre, activa').eq('tipo', 'socio_ciidenna').is('archivado_en', null).order('nombre'),
  )
}

// Módulos ---------------------------------------------------------------------

export async function listarModulos(cliente: SupabaseClient, centroId: string): Promise<ModuloCentro[]> {
  return filas(await cliente.from('modulos_centro').select('id, centro_id, tipo, activo').eq('centro_id', centroId))
}

/**
 * Activa o desactiva un módulo del centro.
 * SUPUESTO: si el centro todavía no tiene fila para ese tipo de módulo, se considera inactivo
 * y al activarlo se crea la fila. Nunca se borra un módulo: se desactiva.
 */
export async function cambiarModulo(
  cliente: SupabaseClient,
  centroId: string,
  tipo: TipoModulo,
  activo: boolean,
  existente: ModuloCentro | undefined,
): Promise<ModuloCentro> {
  if (existente) {
    return exigirCambio(
      await cliente.from('modulos_centro').update({ activo }).eq('id', existente.id).select('id, centro_id, tipo, activo'),
    )
  }
  return exigirCambio(
    await cliente.from('modulos_centro').insert({ centro_id: centroId, tipo, activo }).select('id, centro_id, tipo, activo'),
  )
}

// Áreas -----------------------------------------------------------------------

/** Todas las áreas del centro, incluidas las archivadas (la pantalla las separa). */
export async function listarAreas(cliente: SupabaseClient, centroId: string): Promise<Area[]> {
  return filas(await cliente.from('areas').select(COLUMNAS_AREA).eq('centro_id', centroId).order('nombre'))
}

export async function crearArea(cliente: SupabaseClient, centroId: string, datos: DatosArea): Promise<Area> {
  return exigirCambio(await cliente.from('areas').insert({ centro_id: centroId, ...datos }).select(COLUMNAS_AREA))
}

export async function editarArea(cliente: SupabaseClient, areaId: string, datos: DatosArea): Promise<Area> {
  return exigirCambio(await cliente.from('areas').update(datos).eq('id', areaId).select(COLUMNAS_AREA))
}

/** Archiva un área (nunca se borra: sus registros siguen apuntando a ella). */
export async function archivarArea(cliente: SupabaseClient, areaId: string, ahora: Date = new Date()): Promise<Area> {
  return exigirCambio(
    await cliente.from('areas').update({ archivado_en: ahora.toISOString() }).eq('id', areaId).select(COLUMNAS_AREA),
  )
}

// Plan semanal ----------------------------------------------------------------

export async function listarPlanSemanal(cliente: SupabaseClient, centroId: string): Promise<DiaPlan[]> {
  return filas(await cliente.from('plan_semanal').select('centro_id, dia_semana, actividad').eq('centro_id', centroId))
}

/**
 * Guarda solo los días que cambiaron. Cada día se identifica por (centro, día de la semana).
 * - Día con fila y actividad nueva → update.
 * - Día sin fila y con actividad → insert.
 * - Día con fila y actividad borrada → delete de esa fila.
 * SUPUESTO: dejar un día en blanco quita su fila del plan (el plan es configuración, no un
 * registro de operación; el disparador de auditoría guarda el antes). Si la base no permite
 * borrar, se muestra «No tienes permiso para este cambio».
 */
export async function guardarPlanSemanal(
  cliente: SupabaseClient,
  centroId: string,
  anterior: readonly DiaPlan[],
  nuevo: Readonly<Record<number, string>>,
): Promise<void> {
  for (const [diaTexto, valor] of Object.entries(nuevo)) {
    const dia = Number(diaTexto)
    const actividad = textoONulo(valor)
    const existente = anterior.find((d) => d.dia_semana === dia)
    const antes = existente ? textoONulo(existente.actividad ?? '') : null
    if (actividad === antes) continue

    if (existente && actividad !== null) {
      exigirCambio(
        await cliente
          .from('plan_semanal')
          .update({ actividad })
          .eq('centro_id', centroId)
          .eq('dia_semana', dia)
          .select('centro_id, dia_semana, actividad'),
      )
    } else if (existente) {
      exigirCambio(
        await cliente
          .from('plan_semanal')
          .delete()
          .eq('centro_id', centroId)
          .eq('dia_semana', dia)
          .select('centro_id, dia_semana, actividad'),
      )
    } else if (actividad !== null) {
      exigirCambio(
        await cliente
          .from('plan_semanal')
          .insert({ centro_id: centroId, dia_semana: dia, actividad })
          .select('centro_id, dia_semana, actividad'),
      )
    }
  }
}

// Líneas genéticas ------------------------------------------------------------

export async function listarLineas(cliente: SupabaseClient): Promise<LineaGenetica[]> {
  return filas(await cliente.from('lineas_geneticas').select(COLUMNAS_LINEA).order('nombre'))
}

export async function crearLinea(cliente: SupabaseClient, datos: DatosLinea): Promise<LineaGenetica> {
  return exigirCambio(await cliente.from('lineas_geneticas').insert(datos).select(COLUMNAS_LINEA))
}

export async function editarLinea(cliente: SupabaseClient, lineaId: string, datos: DatosLinea): Promise<LineaGenetica> {
  return exigirCambio(await cliente.from('lineas_geneticas').update(datos).eq('id', lineaId).select(COLUMNAS_LINEA))
}
