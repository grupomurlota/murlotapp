import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import type { SupabaseClient } from '@supabase/supabase-js'
import { leerTodo } from '../../../supabase/functions/_shared/paginas'
import type { DatoPorRevisar } from '../dominio/datosPorRevisar'
import type { EtapaAlimento, Insumo, InsumoNombre, UnidadBase } from '../dominio/insumos'
import { buscarInsumo, claveInsumo, enUnidadBase } from '../dominio/insumos'
import { KG_POR_UNIDAD } from '../routines/calcular'
import { descargarParaCelular } from '../supabase/estadoAcceso'
import { useSesion } from '../supabase/sesionContexto'
import { leerCatalogo, type CatalogoCentro } from './cache'
import { aplicarCapasLocales, enviadoSinDescargar, marcasDeEnvio, RUTINAS_CON_CAPA } from './capasLocales'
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
  // Nulas para quien solo ve las aves de hoy (comercial).
  mortalidad_hembras_acumulada: number | null
  mortalidad_machos_acumulada: number | null
  salidas_acumuladas: number | null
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
  /** Lo pone el celular: con lo que hay sin enviar no puede saber el número exacto. Se recalcula al enviar. */
  aproximado?: true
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
  capturado_en?: string
  // Ausentes si la base todavía no las manda.
  hembras?: number | null
  machos?: number | null
  /** En una junta, la parvada que recibe. */
  parvada_destino_id?: string | null
  centro_destino_id?: string | null
  motivo?: string | null
  anulado?: boolean
  /** En un conteo, sexado o cierre: lo contado menos lo que calculaba la app. */
  diferencia?: number | null
  plantilla_id?: string
  plantilla_version?: number
  area_id?: string | null
  /** Día de la captura; `fecha` es la del movimiento. */
  fecha_captura?: string
  /** Hora de la primera captura: corregir no la cambia. */
  capturado_inicial_en?: string | null
  /** Lo pone el celular: el movimiento, o su anulación, todavía no llega al servidor. */
  sinEnviar?: true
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
  // Ausentes si la base todavía no las manda o si la copia del celular es de antes.
  /** Cuándo toca de verdad: la nueva fecha si se aplazó; si no, la programada. */
  fecha_efectiva?: string
  aplazada_motivo?: string | null
  aplazada_nota?: string | null
  /** El centro dijo que ya se aplicó, sin registro ni foto. */
  declarada?: boolean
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
  // Ausentes si la base todavía no las manda o si la copia del celular es de antes.
  huevos_a_nacedora?: number | null
  porcentaje_sobre_ingresados?: number | null
  estado: EstadoLote
  /** Versión de R-04 con la que se creó el lote; ausente si el servidor todavía no la manda. */
  plantilla_id?: string | null
  plantilla_version?: number | null
  datos: Record<string, unknown>
}

/** Una por producto y unidad: lo contado en litros no se suma con lo contado en kilos. */
export interface Existencia {
  producto_clave: string
  producto: string
  unidad_base: UnidadBase
  categoria: string | null
  existencia: number
  ultimo_conteo_fecha: string | null
  ultimo_movimiento_fecha: string | null
  // Ausentes si la base todavía no las manda o si la copia del celular es de antes.
  /** Producto del catálogo; nulo si lo escrito no se reconoce. */
  insumo_id?: string | null
  etapa_alimento?: EtapaAlimento | null
  /** Lo que debería dar un conteo hecho hoy. Nulo si no se puede saber completo. */
  esperado_hoy?: number | null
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
  /** Cuándo se capturó por primera vez. Ausente en una copia del celular de antes. */
  capturado_en?: string | null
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

/** Un centro de la red, para una salida a otro centro. */
export interface CentroRed {
  id: string
  codigo: string
  nombre: string
}

export interface Operacion {
  centroId: string
  /** Cuándo empezó la descarga: lo que se envió después puede no venir aquí. Nulo si nunca se descargó. */
  sincronizadoEn: string | null
  /** Lo que ya se había enviado al empezar esa descarga (ver `marcasDeEnvio`). */
  enviadas?: string[]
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
  /** Todos, también los inactivos: su historial se sigue reconociendo. */
  insumos: Insumo[]
  insumosNombres: InsumoNombre[]
  centrosRed: CentroRed[]
  /** Los que nadie ha aclarado; nulo si no se han podido leer. Como todo aquí, lo comparten las personas del celular: se filtra con `puedeRevisar`. */
  porRevisar: DatoPorRevisar[] | null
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
    insumosNombres: [],
    centrosRed: [],
    porRevisar: null,
  }
}

/** PostgREST manda los numeric como texto: aquí se vuelven número (o nulo). */
function num(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : null
}

/** `siVienen`: columnas que la base puede no tener todavía; si faltan, siguen faltando. */
function conNumeros<T>(filas: unknown[], campos: readonly string[], siVienen: readonly string[] = []): T[] {
  return filas.map((f) => {
    const fila = { ...(f as Record<string, unknown>) }
    for (const c of campos) fila[c] = num(fila[c])
    for (const c of siVienen) if (c in fila) fila[c] = num(fila[c])
    return fila as T
  })
}

async function filas(consulta: PromiseLike<{ data: unknown; error: unknown }>): Promise<unknown[]> {
  const { data, error } = await consulta
  if (error) throw error
  return (data ?? []) as unknown[]
}

/** Lo que contesta PostgREST cuando a la base le falta una tabla, vista, columna o función. */
const FALTA_EN_LA_BASE = ['42P01', '42703', 'PGRST202', 'PGRST204', 'PGRST205']

/**
 * Para lo que se acaba de agregar: la app puede publicarse antes que su migración. Si la base todavía no lo tiene,
 * regresa `previo`; cualquier otro error se lanza.
 */
export async function siExiste<T>(consulta: PromiseLike<T>, previo: T): Promise<T> {
  try {
    return await consulta
  } catch (error) {
    if (FALTA_EN_LA_BASE.includes((error as { code?: string } | null)?.code ?? '')) return previo
    throw error
  }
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
  const enviadas = await marcasDeEnvio(centroId)
  const desde = haceDias(hoy, DIAS_HISTORIAL_OPERACION)
  const { centrosRed: centrosPrevios } = await leerOperacion(centroId)
  const [aves, movimientos, calendario, lotes, existencias, dias, inventario, vehiculos, ultimoKm, salidas, entregas, acopio, insumos, insumosNombres, centrosRed, porRevisar] =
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
      // Completas: la pantalla de Acopio las suma. Las demás listas solo enseñan lo último.
      leerTodo<unknown>((de, a) =>
        cliente.from('v_recepciones_acopio').select('*').eq('centro_id', centroId).gte('fecha', desde).order('capturado_en', { ascending: false }).order('id').range(de, a),
      ),
      filas(cliente.from('insumos').select('*').order('nombre')),
      siExiste(filas(cliente.from('insumos_nombres').select('*')), []),
      siExiste(filas(cliente.rpc('centros_de_la_red')) as Promise<CentroRed[]>, centrosPrevios),
      siExiste(filas(cliente.from('v_datos_por_revisar').select('*').eq('centro_id', centroId).is('motivo', null)), null),
    ]))
  const operacion: Operacion = {
    centroId,
    sincronizadoEn,
    enviadas,
    aves: conNumeros(
      aves,
      ['hembras_actuales', 'machos_actuales', 'mortalidad_hembras_acumulada', 'mortalidad_machos_acumulada', 'salidas_acumuladas'],
      ['entradas_acumuladas', 'traspasos_acumulados', 'aves_alojadas', 'porcentaje_mortalidad_acumulada', 'ultimo_conteo_diferencia', 'sin_cuadrar', 'saldo_hembras', 'saldo_machos'],
    ),
    movimientos: conNumeros(movimientos, ['aves'], ['hembras', 'machos', 'diferencia']),
    calendario: conNumeros(calendario, ['semana_edad']),
    lotes: conNumeros(
      lotes,
      ['huevos_ingresados', 'descartados', 'nacidos_vivos', 'porcentaje_nacimiento'],
      ['huevos_a_nacedora', 'porcentaje_sobre_ingresados', 'plantilla_version'],
    ),
    existencias: conNumeros(existencias, ['existencia', 'esperado_hoy']),
    diasAlimento: conNumeros<DiasAlimento>(dias, ['existencia_kg', 'consumo_diario_kg'])[0] ?? null,
    inventario: conNumeros(inventario, ['cantidad', 'cantidad_base']),
    vehiculos: vehiculos as Vehiculo[],
    ultimoKm: conNumeros(ultimoKm, ['km']),
    salidas: conNumeros(salidas, ['km_inicial', 'km_final', 'km_recorridos']),
    entregas: entregas as Entrega[],
    acopio: conNumeros(acopio, ['total_piezas', 'merma', 'porcentaje_merma']),
    insumos: insumos as Insumo[],
    insumosNombres: insumosNombres as InsumoNombre[],
    centrosRed,
    porRevisar: porRevisar && conNumeros(porRevisar, ['cuantas', 'km_antes', 'km_despues']),
  }
  await db.operacion.put({ ...operacion, sincronizadoEn })
  return operacion
}

export async function leerOperacion(centroId: string): Promise<Operacion> {
  const guardada = await db.operacion.get(centroId)
  return guardada ? { ...operacionVacia(centroId), ...(guardada as unknown as Partial<Operacion>) } : operacionVacia(centroId)
}

export interface CentroConCapas {
  catalogo: CatalogoCentro
  operacion: Operacion
  /** Lo que va en una capa (aves y vacunas aplazadas), ya se envió y puede faltar en cada descarga (ver `enviadoSinDescargar`). */
  sinDescargar: { catalogo: string; operacion: string }
}

/**
 * Catálogo y operación guardados, con lo que la persona capturó y el servidor todavía no confirma. Es lo que
 * leen las pantallas: todas ven las mismas aves.
 */
export async function leerConCapas(centroId: string, personaId: string | null | undefined, opciones?: { sinCaptura?: string; hoy?: string }): Promise<CentroConCapas> {
  const [catalogo, operacion, capturas] = await Promise.all([
    leerCatalogo(centroId),
    leerOperacion(centroId),
    // Por estado y sin los borradores: así escribir en un formulario no vuelve a leer todo.
    db.capturas
      .where('estado')
      .anyOf('pendiente', 'enviando', 'error', 'enviada')
      .filter((c) => c.centroId === centroId && RUTINAS_CON_CAPA.includes(c.plantillaCodigo))
      .toArray(),
  ])
  return {
    ...aplicarCapasLocales(catalogo, operacion, capturas, personaId, opciones),
    sinDescargar: { catalogo: enviadoSinDescargar(capturas, catalogo), operacion: enviadoSinDescargar(capturas, operacion) },
  }
}

/** Lo que se espera después de un envío antes de descargar: si salen varias capturas seguidas, se descarga una vez. */
const ESPERA_TRAS_ENVIO_MS = 1_000

interface DescargaTrasEnvio {
  /** Al iniciar cada descarga. */
  alEmpezar: () => void
  /** Al terminarla, si no se canceló. */
  alTerminar: (ok: boolean) => void
  /** Cada vez que se lee el celular, con lo enviado que falta descargar. */
  revisar: (sinDescargar: string) => void
}

/**
 * Vuelve a descargar después de enviar algo que cambia las aves o el calendario de vacunas. No mira la hora: por los mismos envíos pide una sola
 * descarga, y si falla no insiste hasta que haya otro envío o vuelva la señal.
 */
export function useDescargaTrasEnvio(pedir: () => void): DescargaTrasEnvio {
  const [estado] = useState(() => {
    let descargando = false
    let falta = ''
    let atendido = ''
    let alInicio = ''
    let reloj: ReturnType<typeof setTimeout> | undefined
    const programar = () => {
      clearTimeout(reloj)
      if (descargando || !falta || falta === atendido) return
      reloj = setTimeout(() => {
        atendido = falta
        pedir()
      }, ESPERA_TRAS_ENVIO_MS)
    }
    return {
      alEmpezar: () => {
        descargando = true
        alInicio = falta
        clearTimeout(reloj)
      },
      alTerminar: (ok: boolean) => {
        descargando = false
        // Lo enviado a media descarga no se da por atendido: pide otra.
        if (!ok) atendido = alInicio
        programar()
      },
      revisar: (sinDescargar: string) => {
        falta = sinDescargar
        programar()
      },
      detener: () => clearTimeout(reloj),
    }
  })
  useEffect(() => estado.detener, [estado])
  return estado
}

export interface EstadoOperacion {
  /** Lo guardado, con lo que falta por enviar (vacío mientras se lee o si nunca se descargó). */
  operacion: Operacion | null
  sincronizando: boolean
  error: boolean
  reintentar: () => void
}

/**
 * Operación del centro: lo guardado al instante y, con señal, se refresca en segundo plano.
 * `sinCaptura`: la que se está corrigiendo (ver `aplicarCapasLocales`).
 */
export function useOperacionCentro(centroId: string | null, hoy: string, { sinCaptura }: { sinCaptura?: string } = {}): EstadoOperacion {
  const { cliente, sesion, persona } = useSesion()
  const personaId = sesion?.user?.id ?? persona?.id
  const enLinea = useEnLinea()
  const [lectura, setLectura] = useState<{ de: string; operacion: Operacion } | null>(null)
  const [terminada, setTerminada] = useState<{ clave: string; ok: boolean } | null>(null)
  const [intento, setIntento] = useState(0)
  const { alEmpezar, alTerminar, revisar } = useDescargaTrasEnvio(() => setIntento((n) => n + 1))

  useEffect(() => {
    if (!centroId) return
    const s = liveQuery(() => leerConCapas(centroId, personaId, { sinCaptura, hoy })).subscribe({
      next: ({ operacion, sinDescargar }) => {
        setLectura({ de: centroId, operacion })
        revisar(sinDescargar.operacion)
      },
      error: () => undefined,
    })
    return () => s.unsubscribe()
  }, [centroId, personaId, sinCaptura, hoy, revisar])

  const clave = `${centroId ?? ''}|${hoy}|${intento}`
  useEffect(() => {
    if (!centroId || !cliente || !enLinea) return
    let activo = true
    alEmpezar()
    const terminar = (ok: boolean) => {
      if (!activo) return
      setTerminada({ clave, ok })
      alTerminar(ok)
    }
    sincronizarOperacion(centroId, cliente, hoy).then(
      () => terminar(true),
      () => terminar(false),
    )
    return () => {
      activo = false
    }
  }, [centroId, cliente, enLinea, hoy, clave, alEmpezar, alTerminar])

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
 * La existencia del producto, comparable con los kilos de la captura. Se busca por producto reconocido y por la unidad
 * en que se lleva (el aceite, en litros: 1 a 1). Nulo si no hay o si la unidad no es de peso.
 */
function existenciaEnKilos(operacion: Operacion, producto: string, unidad: string): number | null {
  if (KG_POR_UNIDAD[unidad] === undefined) return null
  const { insumos, insumosNombres } = operacion
  const insumo = buscarInsumo(producto, insumos, insumosNombres)
  const base = enUnidadBase(0, unidad, insumo)?.base
  const clave = claveInsumo(producto)
  const suya = operacion.existencias.find((e) => {
    if (e.unidad_base !== base) return false
    return insumo ? buscarInsumo(e.producto, insumos, insumosNombres)?.id === insumo.id : claveInsumo(e.producto) === clave
  })
  return suya?.existencia ?? null
}

/**
 * Números que da la app para revisar la captura: aves presentes de la parvada elegida, último
 * kilometraje del vehículo y existencia del producto antes de una salida o consumo. Lo que no se
 * sabe no se manda (y no se revisa). `conAves: false` en una captura de otro día: las aves guardadas son las de hoy.
 */
export function referenciasDeCaptura(
  operacion: Operacion | null,
  codigo: string,
  valores: Record<string, unknown>,
  parvadaFija: string | null,
  { conAves = true }: { conAves?: boolean } = {},
): Record<string, number> {
  const refs: Record<string, number> = {}
  if (!operacion) return refs
  const parvada = parvadaFija ?? (typeof valores.parvada === 'string' ? valores.parvada : typeof valores._parvada === 'string' ? valores._parvada : null)
  if (parvada && conAves) {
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
    const existencia = existenciaEnKilos(operacion, valores.producto, typeof valores.unidad === 'string' && valores.unidad ? valores.unidad : 'kg')
    if (existencia !== null) refs.existencia_kg = existencia
  }
  return refs
}
