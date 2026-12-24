import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import type { SupabaseClient } from '@supabase/supabase-js'
import { descargarParaCelular } from '../supabase/estadoAcceso'
import { useSesion } from '../supabase/sesionContexto'
import { db } from './db'
import { useEnLinea } from './useEnLinea'

/**
 * Operación diaria de un centro (bloque 3, RF-CEN-08 a 13), guardada en el celular.
 *
 * Son las vistas de la migración 0007 (aves actuales, calendario de vacunas, lotes, existencias,
 * días de alimento, vehículos, entregas y acopio). Cada vista ya filtra por permisos (RLS): lo que
 * a la persona no le toca llega vacío. Se descargan juntas con señal y se leen de Dexie sin señal.
 */

export interface AvesParvada {
  parvada_id: string
  hembras_actuales: number
  machos_actuales: number
  mortalidad_hembras_acumulada: number
  mortalidad_machos_acumulada: number
  salidas_acumuladas: number
  ultima_bitacora: string | null
  // Del libro de aves. Ausentes si la base todavía no las manda; nulas si la persona no las ve.
  entradas_acumuladas?: number | null
  traspasos_acumulados?: number | null
  aves_alojadas?: number | null
  porcentaje_mortalidad_acumulada?: number | null
  /** Último conteo, sexado con cantidades o cierre: lo que fijó las aves. */
  ultimo_conteo_fecha?: string | null
  ultimo_conteo_orden?: string | null
  ultimo_conteo_diferencia?: number | null
  ultimo_evento_fecha?: string | null
  ultimo_evento_orden?: string | null
  /** Aves que faltaron: se registraron más salidas o muertas de las que había. */
  sin_cuadrar?: number
  /** Aves por sexo sin tope: pueden ser negativas. */
  saldo_hembras?: number
  saldo_machos?: number
}

export interface MovimientoParvada {
  id: string
  parvada_id: string | null
  fecha: string
  tipo: string | null
  de_area_id: string | null
  a_area_id: string | null
  aves: number | null
  cliente_granja: string | null
}

export type EstadoVacuna = 'aplicada' | 'vencida' | 'hoy' | 'proxima' | 'futura' | 'sin_registro'

export interface VacunaCalendario {
  parvada_id: string
  parvada_codigo: string
  plan_id: string
  vacuna: string
  nombre: string
  via: string | null
  semana_edad: number
  fecha_programada: string
  fecha_aplicada: string | null
  estado: EstadoVacuna
}

export type EstadoLote = 'cargado' | 'en_nacedora' | 'eclosionado'

export interface LoteIncubacion {
  id: string
  fecha: string
  incubadora_area_id: string | null
  fecha_ingreso: string | null
  linea: string | null
  huevos_ingresados: number | null
  descartados: number | null
  nacedora_area_id: string | null
  fecha_nacedora: string | null
  fecha_eclosion: string | null
  nacidos_vivos: number | null
  porcentaje_nacimiento: number | null
  estado: EstadoLote
  /** Versión de R-04 con la que se creó el lote; ausente si el servidor todavía no la manda. */
  plantilla_id?: string | null
  plantilla_version?: number | null
  datos: Record<string, unknown>
}

export interface Existencia {
  producto_clave: string
  producto: string
  unidad_base: 'kg' | 'piezas'
  categoria: string | null
  existencia: number
  ultimo_conteo_fecha: string | null
  ultimo_movimiento_fecha: string | null
}

export interface DiasAlimento {
  existencia_kg: number | null
  consumo_diario_kg: number | null
  ultimo_conteo: string | null
}

export interface MovimientoInventario {
  id: string
  fecha: string
  producto: string
  tipo: string
  cantidad: number | null
  unidad: string | null
  cantidad_base: number | null
  unidad_base: string
}

export interface Vehiculo {
  id: string
  nombre: string
  placas: string | null
  activo: boolean
}

export interface UltimoKm {
  vehiculo: string
  km: number
  fecha: string
}

export interface SalidaVehiculo {
  id: string
  fecha: string
  vehiculo: string | null
  chofer: string | null
  km_inicial: number | null
  km_final: number | null
  km_recorridos: number | null
  destino: string | null
}

export interface Entrega {
  id: string
  fecha: string
  destino_tipo: string | null
  destino: string | null
  productos: string | null
  recibio: string | null
  incidencias: string | null
}

export interface RecepcionAcopio {
  id: string
  fecha: string
  productor: string | null
  total_piezas: number | null
  merma: number | null
  porcentaje_merma: number | null
}

export interface Insumo {
  id: string
  nombre: string
  categoria: string
  unidad_base: string
}

export interface Operacion {
  centroId: string
  /** Cuándo empezó la descarga: lo que se envió después puede no venir aquí. Nulo si nunca se descargó. */
  sincronizadoEn: string | null
  aves: AvesParvada[]
  movimientos: MovimientoParvada[]
  calendario: VacunaCalendario[]
  lotes: LoteIncubacion[]
  existencias: Existencia[]
  diasAlimento: DiasAlimento | null
  inventario: MovimientoInventario[]
  vehiculos: Vehiculo[]
  ultimoKm: UltimoKm[]
  salidas: SalidaVehiculo[]
  entregas: Entrega[]
  acopio: RecepcionAcopio[]
  insumos: Insumo[]
}

export function operacionVacia(centroId: string): Operacion {
  return {
    centroId,
    sincronizadoEn: null,
    aves: [],
    movimientos: [],
    calendario: [],
    lotes: [],
    existencias: [],
    diasAlimento: null,
    inventario: [],
    vehiculos: [],
    ultimoKm: [],
    salidas: [],
    entregas: [],
    acopio: [],
    insumos: [],
  }
}

/** PostgREST manda los numeric como texto: aquí se vuelven número (o nulo). */
function num(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : null
}

function conNumeros<T>(filas: unknown[], campos: readonly string[]): T[] {
  return filas.map((f) => {
    const fila = { ...(f as Record<string, unknown>) }
    for (const c of campos) fila[c] = num(fila[c])
    return fila as T
  })
}

async function filas(consulta: PromiseLike<{ data: unknown; error: unknown }>): Promise<unknown[]> {
  const { data, error } = await consulta
  if (error) throw error
  return (data ?? []) as unknown[]
}

/** Días de historial que se guardan de movimientos, salidas, entregas y acopio. */
export const DIAS_HISTORIAL_OPERACION = 45

function haceDias(hoy: string, dias: number): string {
  const [a, m, d] = hoy.split('-').map(Number)
  return new Date(Date.UTC(a ?? 2026, (m ?? 1) - 1, (d ?? 1) - dias)).toISOString().slice(0, 10)
}

/**
 * Descarga la operación del centro y la guarda en el celular. Si una consulta falla o la cuenta está
 * en pausa, no toca lo guardado (sigue la copia anterior).
 */
export async function sincronizarOperacion(centroId: string, cliente: SupabaseClient, hoy: string): Promise<Operacion> {
  // La hora de antes de preguntar: algo puede enviarse a media descarga y no alcanzar a venir en ella.
  const sincronizadoEn = new Date().toISOString()
  const desde = haceDias(hoy, DIAS_HISTORIAL_OPERACION)
  const [aves, movimientos, calendario, lotes, existencias, dias, inventario, vehiculos, ultimoKm, salidas, entregas, acopio, insumos] =
    await descargarParaCelular(cliente, () => Promise.all([
      filas(cliente.from('v_aves_parvada').select('*').eq('centro_id', centroId)),
      filas(cliente.from('v_movimientos_parvada').select('*').eq('centro_id', centroId).order('capturado_en', { ascending: false }).limit(200)),
      filas(cliente.from('v_calendario_vacunas').select('*').eq('centro_id', centroId).order('fecha_programada')),
      filas(cliente.from('v_lotes_incubacion').select('*').eq('centro_id', centroId).gte('fecha', haceDias(hoy, 120)).order('fecha', { ascending: false })),
      filas(cliente.from('v_existencias').select('*').eq('centro_id', centroId)),
      filas(cliente.from('v_dias_alimento').select('*').eq('centro_id', centroId)),
      filas(cliente.from('v_movimientos_inventario').select('*').eq('centro_id', centroId).gte('fecha', desde).order('capturado_en', { ascending: false }).limit(200)),
      filas(cliente.from('vehiculos').select('id, nombre, placas, activo').eq('centro_id', centroId).order('nombre')),
      filas(cliente.from('v_ultimo_km').select('*').eq('centro_id', centroId)),
      filas(cliente.from('v_salidas_vehiculo').select('*').eq('centro_id', centroId).gte('fecha', desde).order('capturado_en', { ascending: false }).limit(200)),
      filas(cliente.from('v_entregas').select('*').eq('centro_id', centroId).gte('fecha', desde).order('capturado_en', { ascending: false }).limit(200)),
      filas(cliente.from('v_recepciones_acopio').select('*').eq('centro_id', centroId).gte('fecha', desde).order('capturado_en', { ascending: false }).limit(300)),
      filas(cliente.from('insumos').select('id, nombre, categoria, unidad_base').eq('activo', true).order('nombre')),
    ]))
  const operacion: Operacion = {
    centroId,
    sincronizadoEn,
    aves: conNumeros(aves, ['hembras_actuales', 'machos_actuales', 'mortalidad_hembras_acumulada', 'mortalidad_machos_acumulada', 'salidas_acumuladas']),
    movimientos: conNumeros(movimientos, ['aves']),
    calendario: conNumeros(calendario, ['semana_edad']),
    lotes: conNumeros(lotes, ['huevos_ingresados', 'descartados', 'nacidos_vivos', 'porcentaje_nacimiento']),
    existencias: conNumeros(existencias, ['existencia']),
    diasAlimento: conNumeros<DiasAlimento>(dias, ['existencia_kg', 'consumo_diario_kg'])[0] ?? null,
    inventario: conNumeros(inventario, ['cantidad', 'cantidad_base']),
    vehiculos: vehiculos as Vehiculo[],
    ultimoKm: conNumeros(ultimoKm, ['km']),
    salidas: conNumeros(salidas, ['km_inicial', 'km_final', 'km_recorridos']),
    entregas: entregas as Entrega[],
    acopio: conNumeros(acopio, ['total_piezas', 'merma', 'porcentaje_merma']),
    insumos: insumos as Insumo[],
  }
  await db.operacion.put({ ...operacion, sincronizadoEn })
  return operacion
}

export async function leerOperacion(centroId: string): Promise<Operacion> {
  const guardada = await db.operacion.get(centroId)
  return guardada ? { ...operacionVacia(centroId), ...(guardada as unknown as Partial<Operacion>) } : operacionVacia(centroId)
}

export interface EstadoOperacion {
  /** Lo guardado (vacío mientras se lee o si nunca se descargó). */
  operacion: Operacion | null
  sincronizando: boolean
  error: boolean
  reintentar: () => void
}

/** Operación del centro: lo guardado al instante y, con señal, se refresca en segundo plano. */
export function useOperacionCentro(centroId: string | null, hoy: string): EstadoOperacion {
  const { cliente } = useSesion()
  const enLinea = useEnLinea()
  const [lectura, setLectura] = useState<{ de: string; operacion: Operacion } | null>(null)
  const [terminada, setTerminada] = useState<{ clave: string; ok: boolean } | null>(null)
  const [intento, setIntento] = useState(0)

  useEffect(() => {
    if (!centroId) return
    const s = liveQuery(() => leerOperacion(centroId)).subscribe({
      next: (operacion) => setLectura({ de: centroId, operacion }),
      error: () => undefined,
    })
    return () => s.unsubscribe()
  }, [centroId])

  const clave = `${centroId ?? ''}|${hoy}|${intento}`
  useEffect(() => {
    if (!centroId || !cliente || !enLinea) return
    let activo = true
    sincronizarOperacion(centroId, cliente, hoy)
      .then(() => activo && setTerminada({ clave, ok: true }))
      .catch(() => activo && setTerminada({ clave, ok: false }))
    return () => {
      activo = false
    }
  }, [centroId, cliente, enLinea, hoy, clave])

  return {
    operacion: centroId && lectura?.de === centroId ? lectura.operacion : null,
    sincronizando: Boolean(centroId && cliente && enLinea) && terminada?.clave !== clave,
    error: terminada?.clave === clave && !terminada.ok,
    reintentar: () => setIntento((n) => n + 1),
  }
}

/* ------------------------------------------------------------------------------------------
 * Referencias para validar la captura sin señal (RF-CEN-07)
 * ---------------------------------------------------------------------------------------- */

/**
 * Números que da la app para revisar la captura: aves presentes de la parvada elegida, último
 * kilometraje del vehículo y existencia del producto antes de una salida o consumo. Lo que no se
 * sabe no se manda (y no se revisa).
 */
export function referenciasDeCaptura(
  operacion: Operacion | null,
  codigo: string,
  valores: Record<string, unknown>,
  parvadaFija: string | null,
): Record<string, number> {
  const refs: Record<string, number> = {}
  if (!operacion) return refs
  const parvada = parvadaFija ?? (typeof valores.parvada === 'string' ? valores.parvada : typeof valores._parvada === 'string' ? valores._parvada : null)
  if (parvada) {
    const a = operacion.aves.find((x) => x.parvada_id === parvada)
    if (a) {
      refs.aves_presentes = a.hembras_actuales + a.machos_actuales
      refs.hembras_actuales = a.hembras_actuales
      refs.machos_actuales = a.machos_actuales
    }
  }
  if (codigo === 'R-14' && typeof valores.vehiculo === 'string' && valores.vehiculo.trim()) {
    const v = valores.vehiculo.trim().toLowerCase()
    const k = operacion.ultimoKm.find((x) => x.vehiculo.trim().toLowerCase() === v)
    if (k) refs.km_anterior = k.km
  }
  if (codigo === 'R-08' && typeof valores.producto === 'string' && (valores.tipo_movimiento === 'salida' || valores.tipo_movimiento === 'consumo')) {
    const e = operacion.existencias.find((x) => x.producto_clave === (valores.producto as string).trim().toLowerCase())
    if (e && e.unidad_base === 'kg') refs.existencia_kg = e.existencia
  }
  return refs
}
