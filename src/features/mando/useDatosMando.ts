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
import { useSesion } from '../../lib/supabase/sesionContexto'
import { fechaHoyMexico, type CentroResumen } from '../../lib/supabase/tipos'

export type Indicador = 'mortalidad_diaria' | 'postura_minima' | 'nacimiento_minimo' | 'dias_alimento_minimo' | 'falta_captura'

export interface Alerta {
  clave: string
  indicador: Indicador
  centro_id: string
  parvada_id: string | null
  lugar: string | null
  fecha: string
  valor: number
  umbral: number
  severidad: 'aviso' | 'critica'
  por_definir: boolean
  roles_aviso: string[]
  estado: 'abierta' | 'atendida' | 'cerrada'
  accion: string | null
  atendida_por: string | null
  atendida_en: string | null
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
  notas: string | null
}

export interface ResumenCentro {
  centro: CentroResumen
  /** Falso si los permisos de la persona no le dejan ver las rutinas de este centro. */
  veRutinas: boolean
  /** Primer día en que se esperan rutinas; nulo si el centro todavía no arranca (o si no las ve). */
  arranque: string | null
  dias: CumplimientoDia[]
  hoy: CumplimientoDia
  porcentajeSemana: number | null
  alertasAbiertas: Alerta[]
}

export interface DatosMando {
  hoy: string
  centros: ResumenCentro[]
  alertas: Alerta[]
  umbrales: Umbral[]
}

/** Días hacia atrás en los que se busca falta de captura (sin contar hoy, que sigue en curso). */
const DIAS_FALTA_CAPTURA = 7

function filas<T>(r: { data: unknown; error: unknown }): T[] {
  if (r.error) throw r.error
  return (r.data ?? []) as T[]
}

const num = (v: unknown) => (v === null || v === undefined ? NaN : Number(v))

/** Umbral que aplica a un centro para una severidad: el del centro gana sobre el de la red. */
function umbralDe(umbrales: readonly Umbral[], indicador: Indicador, severidad: Umbral['severidad'], centroId: string): Umbral | undefined {
  const candidatos = umbrales.filter((u) => u.activo && u.indicador === indicador && u.severidad === severidad && (!u.centro_id || u.centro_id === centroId))
  return candidatos.find((u) => u.centro_id === centroId) ?? candidatos.find((u) => !u.centro_id)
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

export async function cargarDatosMando(cliente: SupabaseClient, hoy: string = fechaHoyMexico()): Promise<DatosMando> {
  const desde = sumarDiasFecha(hoy, -29)
  const [centros, modulos, areas, parvadas, planSemanal, plantillas, tareas, alertasServidor, umbrales, atenciones, arranques] = await Promise.all([
    cliente.from('centros').select('id, codigo, nombre, activo').eq('activo', true).order('codigo').then(filas<CentroResumen>),
    cliente.from('modulos_centro').select('*').then(filas<CatalogoRed['modulos'][number]>),
    cliente.from('areas').select('*').is('archivado_en', null).then(filas<CatalogoRed['areas'][number]>),
    cliente.from('parvadas').select('*').is('archivado_en', null).then(filas<CatalogoRed['parvadas'][number]>),
    cliente.from('plan_semanal').select('*').then(filas<CatalogoRed['planSemanal'][number]>),
    cliente.from('plantillas_rutina').select('*').eq('vigente', true).then(filas<CatalogoRed['plantillas'][number]>),
    leerTodo<TareaServidor>((de, a) => cliente.from('tareas_rutina').select('id, centro_id, fecha, estado').gte('fecha', desde).order('id').range(de, a)),
    leerTodo<Record<string, unknown>>((de, a) => cliente.from('v_alertas').select('*').order('clave').range(de, a)),
    cliente.from('umbrales_alerta').select('*').then(filas<Record<string, unknown>>),
    leerTodo<{ clave: string; estado: string; accion: string; atendida_por: string | null; atendida_en: string | null }>((de, a) =>
      cliente.from('alertas_atencion').select('clave, estado, accion, atendida_por, atendida_en').like('clave', 'falta_captura:%').order('clave').range(de, a),
    ),
    // SUPUESTO: sin fecha de arranque, la primera captura marca el inicio (0010). Una captura de
    // prueba también cuenta; se corrige poniendo la fecha en Administración.
    cliente.rpc('arranque_centros').then(filas<{ centro_id: string; ve_rutinas: boolean; arranque: string | null }>),
  ])

  const listaUmbrales: Umbral[] = umbrales.map((u) => ({ ...(u as unknown as Umbral), valor: num(u.valor) }))
  const catalogo: CatalogoRed = { centros, modulos, areas, parvadas, planSemanal, plantillas }
  const tareasNormales = tareas.map((t) => ({ ...t, fecha: String(t.fecha).slice(0, 10) }))
  const atencion = new Map(atenciones.map((a) => [a.clave, a]))
  const alertas: Alerta[] = alertasServidor.map((a) => ({
    ...(a as unknown as Alerta),
    fecha: String(a.fecha).slice(0, 10),
    valor: num(a.valor),
    umbral: num(a.umbral),
    roles_aviso: Array.isArray(a.roles_aviso) ? (a.roles_aviso as string[]) : String(a.roles_aviso ?? '').replace(/[{}]/g, '').split(',').filter(Boolean),
  }))

  const lunes = lunesDeLaSemana(hoy)
  const resumenes: ResumenCentro[] = centros.map((centro) => {
    const inicio = arranques.find((a) => a.centro_id === centro.id)
    const veRutinas = inicio?.ve_rutinas ?? false
    const arranque = veRutinas && inicio?.arranque ? String(inicio.arranque).slice(0, 10) : null
    const dias = cumplimientoDelPeriodo(catalogo, centro, hoy, tareasNormales, arranque, 30)
    alertas.push(...alertasFaltaCaptura(centro, dias, hoy, listaUmbrales, atencion))
    return {
      centro,
      veRutinas,
      arranque,
      dias,
      hoy: dias[dias.length - 1]!,
      porcentajeSemana: porcentajeCumplimiento(dias.filter((d) => d.fecha >= lunes)),
      alertasAbiertas: [],
    }
  })
  alertas.sort((a, b) => (a.severidad === b.severidad ? b.fecha.localeCompare(a.fecha) : a.severidad === 'critica' ? -1 : 1))
  for (const r of resumenes) r.alertasAbiertas = alertas.filter((a) => a.centro_id === r.centro.id && a.estado === 'abierta')
  return { hoy, centros: resumenes, alertas, umbrales: listaUmbrales }
}

export type EstadoCarga = { estado: 'cargando' } | { estado: 'error'; mensaje: string } | { estado: 'listo'; datos: DatosMando }

/** Datos del Mando en línea (el Mando es de oficina: no se guarda en el celular). */
export function useDatosMando(): { carga: EstadoCarga; recargar: () => void } {
  const { cliente } = useSesion()
  const [carga, setCarga] = useState<EstadoCarga>({ estado: 'cargando' })
  const [vuelta, setVuelta] = useState(0)
  useEffect(() => {
    if (!cliente) return
    let activo = true
    cargarDatosMando(cliente)
      .then((datos) => activo && setCarga({ estado: 'listo', datos }))
      .catch(() => activo && setCarga({ estado: 'error', mensaje: 'No se pudieron cargar los datos. Revisa tu conexión e inténtalo de nuevo.' }))
    return () => {
      activo = false
    }
  }, [cliente, vuelta])
  const recargar = useCallback(() => setVuelta((v) => v + 1), [])
  return { carga: cliente ? carga : { estado: 'error', mensaje: 'Falta configurar la conexión con la base.' }, recargar }
}
