import { useCallback, useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { leerTodo } from '../../../supabase/functions/_shared/paginas'
import { sumarDiasFecha } from '../../lib/dominio/fechas'
import {
  cumplimientoDelPeriodo,
  lunesDeLaSemana,
  porcentajeCumplimiento,
  type CatalogoRed,
  type CumplimientoDia,
  type TareaServidor,
} from '../../lib/mando/cumplimiento'
import { siExiste } from '../../lib/offline/operacion'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { fechaHoyMexico, type Centro, type CentroResumen } from '../../lib/supabase/tipos'
import { esIndicadorConocido } from './formatoAlertas'

export type Indicador = 'mortalidad_diaria' | 'postura_minima' | 'caida_postura' | 'nacimiento_minimo' | 'dias_alimento_minimo' | 'falta_captura'

export interface Alerta {
  clave: string
  indicador: Indicador
  centro_id: string
  parvada_id: string | null
  lugar: string | null
  fecha: string
  valor: number
  umbral: number
  /** Con qué se compara: el promedio de 7 días en `caida_postura`. Nula o ausente en lo demás. */
  referencia?: number | null
  severidad: 'aviso' | 'critica'
  por_definir: boolean
  roles_aviso: string[]
  estado: 'abierta' | 'atendida' | 'cerrada'
  accion: string | null
  atendida_por: string | null
  atendida_en: string | null
  /** Nombre de quien la atendió, si la persona lo puede ver. */
  atendio?: string | null
}

export interface Umbral {
  id: string
  indicador: Indicador
  etapa: string | null
  centro_id: string | null
  severidad: 'aviso' | 'critica'
  valor: number
  por_definir: boolean
  activo: boolean
  /** Apagado: aquí no se avisa, y tampoco se usa el límite de la red. Ausente si la base va atrás. */
  apagado?: boolean
  /** Mortalidad: desde cuántas aves muertas en 3 días se avisa. 0 o ausente = desde la primera. */
  minimo_aves?: number
  notas: string | null
}

/** Con su estado y municipio, que lo ubican en el mapa de la red. */
export type CentroRed = CentroResumen & Partial<Pick<Centro, 'estado' | 'municipio'>>

export interface ResumenCentro {
  centro: CentroRed
  /** Falso si los permisos de la persona no le dejan ver las rutinas de este centro. */
  veRutinas: boolean
  /** Primer día en que se esperan rutinas; nulo si el centro todavía no arranca (o si no las ve). */
  arranque: string | null
  dias: CumplimientoDia[]
  hoy: CumplimientoDia
  /** Rutinas hechas a tiempo en la semana, hasta ayer (hoy sigue en curso y bajaría la cifra cada mañana). */
  porcentajeSemana: number | null
  /** En esos mismos días, cuántas se capturaron después de su día. */
  tardiasSemana: number
  alertasAbiertas: Alerta[]
}

export interface DatosMando {
  hoy: string
  centros: ResumenCentro[]
  alertas: Alerta[]
  umbrales: Umbral[]
  /** Los lunes todavía no hay días de esta semana: `porcentajeSemana` es de la semana pasada. */
  semanaPasada: boolean
  /** Centros inactivos que todavía no capturan: «sin usar la app todavía». */
  sinUsar: CentroRed[]
  /** Con lo que se sabe qué rutinas tocaban cada día. */
  catalogo: CatalogoRed
  /** Cuándo se leyeron los datos (marca ISO). */
  leido: string
}

/** Días hacia atrás en los que se busca falta de captura (sin contar hoy, que sigue en curso). */
const DIAS_FALTA_CAPTURA = 7

export function filas<T>(r: { data: unknown; error: unknown }): T[] {
  if (r.error) throw r.error
  return (r.data ?? []) as T[]
}

const num = (v: unknown) => (v === null || v === undefined ? NaN : Number(v))

/**
 * Umbral que aplica a un centro para una severidad: el del centro gana sobre el de la red. Si el que
 * gana está apagado, ahí no se avisa y no se baja al de la red (igual que `v_alertas`).
 */
function umbralDe(umbrales: readonly Umbral[], indicador: Indicador, severidad: Umbral['severidad'], centroId: string): Umbral | undefined {
  const candidatos = umbrales.filter((u) => u.activo && u.indicador === indicador && u.severidad === severidad && (!u.centro_id || u.centro_id === centroId))
  const elegido = candidatos.find((u) => u.centro_id === centroId) ?? candidatos.find((u) => !u.centro_id)
  return elegido?.apagado ? undefined : elegido
}

/**
 * Alertas de «falta de captura» (RF-MAN-04): días recientes con rutinas sin capturar, contra el
 * umbral de Administración. La clave es la misma que usa la atención guardada en la base.
 */
export function alertasFaltaCaptura(
  centro: CentroResumen,
  dias: readonly CumplimientoDia[],
  hoy: string,
  umbrales: readonly Umbral[],
  atencion: ReadonlyMap<string, { estado: string; accion: string; atendida_por: string | null; atendida_en: string | null }>,
): Alerta[] {
  const critica = umbralDe(umbrales, 'falta_captura', 'critica', centro.id)
  const aviso = umbralDe(umbrales, 'falta_captura', 'aviso', centro.id)
  const desde = sumarDiasFecha(hoy, -DIAS_FALTA_CAPTURA)
  const resultado: Alerta[] = []
  for (const d of dias) {
    if (d.fecha >= hoy || d.fecha < desde || d.esperadas === 0) continue
    const u = critica && d.faltantes >= critica.valor ? critica : aviso && d.faltantes >= aviso.valor ? aviso : undefined
    if (!u) continue
    const clave = `falta_captura:${centro.id}:${d.fecha}`
    const a = atencion.get(clave)
    resultado.push({
      clave,
      indicador: 'falta_captura',
      centro_id: centro.id,
      parvada_id: null,
      lugar: `${d.faltantes} de ${d.esperadas} rutinas`,
      fecha: d.fecha,
      valor: d.faltantes,
      umbral: u.valor,
      severidad: u.severidad,
      por_definir: u.por_definir,
      roles_aviso: ['responsable_centro', 'direccion'],
      estado: (a?.estado as Alerta['estado']) ?? 'abierta',
      accion: a?.accion ?? null,
      atendida_por: a?.atendida_por ?? null,
      atendida_en: a?.atendida_en ?? null,
    })
  }
  return resultado
}

/** Los centros, qué rutinas les tocan y desde cuándo. Lo comparten todas las pantallas del Mando. */
async function leerCentros(cliente: SupabaseClient) {
  const [todos, modulos, areas, parvadas, planSemanal, plantillas, arranques] = await Promise.all([
    cliente.from('centros').select('id, codigo, nombre, activo, estado, municipio').order('codigo').then(filas<CentroRed>),
    cliente.from('modulos_centro').select('*').then(filas<CatalogoRed['modulos'][number]>),
    cliente.from('areas').select('*').is('archivado_en', null).then(filas<CatalogoRed['areas'][number]>),
    cliente.from('parvadas').select('*').is('archivado_en', null).then(filas<CatalogoRed['parvadas'][number]>),
    cliente.from('plan_semanal').select('*').then(filas<CatalogoRed['planSemanal'][number]>),
    cliente.from('plantillas_rutina').select('*').eq('vigente', true).then(filas<CatalogoRed['plantillas'][number]>),
    // SUPUESTO: sin fecha de arranque, la primera captura marca el inicio (0010). Una captura de
    // prueba también cuenta; se corrige poniendo la fecha en Administración.
    cliente.rpc('arranque_centros').then(filas<{ centro_id: string; ve_rutinas: boolean; arranque: string | null }>),
  ])
  const catalogo: CatalogoRed = { centros: todos.filter((c) => c.activo !== false), modulos, areas, parvadas, planSemanal, plantillas }
  const delCentro = (id: string): { veRutinas: boolean; arranque: string | null } => {
    const inicio = arranques.find((a) => a.centro_id === id)
    const veRutinas = inicio?.ve_rutinas ?? false
    return { veRutinas, arranque: veRutinas && inicio?.arranque ? String(inicio.arranque).slice(0, 10) : null }
  }
  return { todos, catalogo, delCentro }
}

/** Lo que necesita Reportes. Sin alertas ni los 30 días de rutinas de la red: cada hoja lee las de su semana. */
export type DatosReportes = Pick<DatosMando, 'hoy' | 'catalogo' | 'leido'> & { centros: Pick<ResumenCentro, 'centro' | 'veRutinas' | 'arranque'>[] }

export async function cargarDatosReportes(cliente: SupabaseClient, hoy: string = fechaHoyMexico()): Promise<DatosReportes> {
  const { catalogo, delCentro } = await leerCentros(cliente)
  return { hoy, catalogo, centros: catalogo.centros.map((centro) => ({ centro, ...delCentro(centro.id) })), leido: new Date().toISOString() }
}

export async function cargarDatosMando(cliente: SupabaseClient, hoy: string = fechaHoyMexico()): Promise<DatosMando> {
  const desde = sumarDiasFecha(hoy, -29)
  const [{ todos: todosLosCentros, catalogo, delCentro }, tareas, alertasServidor, umbrales, atenciones, tardias] = await Promise.all([
    leerCentros(cliente),
    leerTodo<TareaServidor>((de, a) => cliente.from('tareas_rutina').select('id, centro_id, fecha, estado').gte('fecha', desde).order('id').range(de, a)),
    leerTodo<Record<string, unknown>>((de, a) => cliente.from('v_alertas').select('*').order('clave').range(de, a)),
    cliente.from('umbrales_alerta').select('*').then(filas<Record<string, unknown>>),
    leerTodo<{ clave: string; estado: string; accion: string; atendida_por: string | null; atendida_en: string | null }>((de, a) =>
      cliente.from('alertas_atencion').select('clave, estado, accion, atendida_por, atendida_en').like('clave', 'falta_captura:%').order('clave').range(de, a),
    ),
    siExiste(
      leerTodo<{ tarea_id: string }>((de, a) => cliente.from('v_tareas_tardias').select('tarea_id, centro_id, fecha').gte('fecha', desde).order('tarea_id').range(de, a)),
      [],
    ),
  ])

  const { centros } = catalogo
  const listaUmbrales: Umbral[] = umbrales.filter((u) => esIndicadorConocido(String(u.indicador))).map((u) => ({ ...(u as unknown as Umbral), valor: num(u.valor) }))
  const tareasNormales = tareas.map((t) => ({ ...t, fecha: String(t.fecha).slice(0, 10) }))
  const idsTardias = new Set(tardias.map((t) => t.tarea_id))
  const atencion = new Map(atenciones.map((a) => [a.clave, a]))
  const alertas: Alerta[] = alertasServidor.filter((a) => esIndicadorConocido(String(a.indicador))).map((a) => ({
    ...(a as unknown as Alerta),
    fecha: String(a.fecha).slice(0, 10),
    valor: num(a.valor),
    umbral: num(a.umbral),
    referencia: a.referencia === null || a.referencia === undefined ? null : num(a.referencia),
    roles_aviso: Array.isArray(a.roles_aviso) ? (a.roles_aviso as string[]) : String(a.roles_aviso ?? '').replace(/[{}]/g, '').split(',').filter(Boolean),
  }))

  // SUPUESTO: la semana se cuenta hasta ayer; en lunes se muestra la semana pasada completa.
  const lunesActual = lunesDeLaSemana(hoy)
  const semanaPasada = lunesActual === hoy
  const lunes = semanaPasada ? sumarDiasFecha(hoy, -7) : lunesActual
  const resumenes: ResumenCentro[] = centros.map((centro) => {
    const { veRutinas, arranque } = delCentro(centro.id)
    const dias = cumplimientoDelPeriodo(catalogo, centro, hoy, tareasNormales, arranque, 30, idsTardias)
    const semana = dias.filter((d) => d.fecha >= lunes && d.fecha < hoy)
    alertas.push(...alertasFaltaCaptura(centro, dias, hoy, listaUmbrales, atencion))
    return {
      centro,
      veRutinas,
      arranque,
      dias,
      hoy: dias[dias.length - 1]!,
      porcentajeSemana: porcentajeCumplimiento(semana),
      tardiasSemana: semana.reduce((s, d) => s + d.tardias, 0),
      alertasAbiertas: [],
    }
  })
  alertas.sort((a, b) => (a.severidad === b.severidad ? b.fecha.localeCompare(a.fecha) : a.severidad === 'critica' ? -1 : 1))
  for (const r of resumenes) r.alertasAbiertas = alertas.filter((a) => a.centro_id === r.centro.id && a.estado === 'abierta')
  const nombres = await nombresDe(cliente, alertas.map((a) => a.atendida_por))
  for (const a of alertas) a.atendio = (a.atendida_por && nombres.get(a.atendida_por)) || null
  // Solo si la persona ve las rutinas de ese centro; si no, no se sabe y no se dice.
  const sinUsar = todosLosCentros.filter((c) => {
    if (c.activo !== false) return false
    const { veRutinas, arranque } = delCentro(c.id)
    return veRutinas && (!arranque || arranque > hoy)
  })
  return { hoy, centros: resumenes, alertas, umbrales: listaUmbrales, semanaPasada, sinUsar, catalogo, leido: new Date().toISOString() }
}

/** Quién lo hizo, por id de persona. Es un dato de apoyo: si no se puede leer, se muestra sin el nombre. */
export async function nombresDe(cliente: SupabaseClient, personas: readonly (string | null)[]): Promise<Map<string, string>> {
  const ids = [...new Set(personas.filter((id): id is string => Boolean(id)))]
  if (ids.length === 0) return new Map()
  try {
    const filasPersonas = await cliente.from('personas').select('id, nombre').in('id', ids).then(filas<{ id: string; nombre: string }>)
    return new Map(filasPersonas.map((p) => [p.id, p.nombre]))
  } catch {
    return new Map()
  }
}

export type EstadoCarga<T = DatosMando> = { estado: 'cargando' } | { estado: 'error'; mensaje: string } | { estado: 'listo'; datos: T }

export interface DatosEnPantalla<T = DatosMando> {
  carga: EstadoCarga<T>
  recargar: () => void
  /** Se pidieron otra vez y todavía no llegan. */
  actualizando: boolean
  /** La última vez no se pudieron leer. Si ya había datos, siguen en la pantalla. */
  fallo: boolean
}

export const useDatosMando = (): DatosEnPantalla => useLectura(cargarDatosMando)
export const useDatosReportes = (): DatosEnPantalla<DatosReportes> => useLectura(cargarDatosReportes)

/** Datos del Mando en línea (el Mando es de oficina: no se guarda en el celular). `cargar`: una función fija. */
export function useLectura<T>(cargar: (cliente: SupabaseClient) => Promise<T>): DatosEnPantalla<T> {
  const { cliente } = useSesion()
  const [carga, setCarga] = useState<EstadoCarga<T>>({ estado: 'cargando' })
  const [vuelta, setVuelta] = useState(0)
  const [actualizando, setActualizando] = useState(false)
  const [fallo, setFallo] = useState(false)
  useEffect(() => {
    if (!cliente) return
    let activo = true
    const terminar = (salioMal: boolean, siguiente: (previa: EstadoCarga<T>) => EstadoCarga<T>) => {
      if (!activo) return
      setCarga(siguiente)
      setFallo(salioMal)
      setActualizando(false)
    }
    cargar(cliente).then(
      (datos) => terminar(false, () => ({ estado: 'listo', datos })),
      // Con datos en la pantalla no se quitan: ahí puede haber algo a medio escribir.
      () => terminar(true, (previa) => (previa.estado === 'listo' ? previa : { estado: 'error', mensaje: 'Revisa tu conexión e inténtalo de nuevo.' })),
    )
    return () => {
      activo = false
    }
  }, [cliente, vuelta, cargar])
  const recargar = useCallback(() => {
    setActualizando(true)
    setVuelta((v) => v + 1)
  }, [])
  return { carga: cliente ? carga : { estado: 'error', mensaje: 'Falta configurar la conexión con la base.' }, recargar, actualizando: actualizando && cliente !== null, fallo }
}
