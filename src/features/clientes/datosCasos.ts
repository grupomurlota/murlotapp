import type { SupabaseClient } from '@supabase/supabase-js'
import { leerTodo } from '../../../supabase/functions/_shared/paginas'
import { CATEGORIAS_CASO, type CategoriaCaso, type EstadoCaso, type MensajeCaso, type UrgenciaCaso } from '../../lib/dominio/casos'
import type { Medio } from '../../lib/dominio/medios'
import type { RolApp } from '../../lib/supabase/roles'
import { esMembresiaVigente } from '../../lib/supabase/tipos'
import { filas } from '../admin/datosCatalogos'

/**
 * Casos de clientes como los lee el equipo, en Mando y en Centros. Todo va con la sesión de quien entró: la base
 * decide qué casos ve y cuáles atiende.
 */

/** Ven la bandeja del Mando (`puedo_ver_incidencia`, 0039). MVZ y Administración, solo sus categorías. */
export const ROLES_VEN_CASOS: readonly RolApp[] = ['direccion', 'comercial', 'mvz', 'administracion', 'admin_app']

export interface Caso {
  id: string
  folio: string
  organizacion_id: string
  granja_id: string | null
  categoria: CategoriaCaso
  urgencia: UrgenciaCaso
  estado: EstadoCaso
  asignada_a: string | null
  primera_respuesta_en: string | null
  cerrada_en: string | null
  calificacion: number | null
  creado_en: string
  /** Cómo llegó, si lo registró el equipo; nulo, lo abrió el cliente en su portal. */
  medio: Medio | null
  creado_por: string | null
  /** Lo último que se escribió es del cliente. */
  espera_respuesta: boolean
  /** Hora de ese último mensaje. */
  ultimo_en: string
}

export interface PersonaCaso {
  id: string
  nombre: string
  activa: boolean
}

export interface GranjaCaso {
  id: string
  nombre: string
  centro_id: string | null
}

export interface Bandeja {
  /** Sin contestar primero (`ordenarCasos`); los cerrados, al final y solo los más recientes. */
  casos: Caso[]
  granjas: Map<string, GranjaCaso>
  /** Las del equipo que esta sesión puede leer. */
  personas: Map<string, PersonaCaso>
  /** Horas para la primera respuesta, por categoría. Solo las que Dirección ya definió. */
  objetivos: Map<CategoriaCaso, number>
}

export interface MensajeEquipo extends MensajeCaso {
  creado_por: string | null
}
export interface NotaCaso {
  id: string
  texto: string
  creado_en: string
  creado_por: string | null
}
export interface DetalleCaso {
  puedeAtender: boolean
  mensajes: MensajeEquipo[]
  notas: NotaCaso[]
  /** Quiénes pueden recibir el caso, por su rol (ids de personas). */
  atienden: Set<string>
}

export const CERRADOS_QUE_SE_VEN = 50
const COLUMNAS_CASO =
  'id, folio, organizacion_id, granja_id, categoria, urgencia, estado, asignada_a, primera_respuesta_en, cerrada_en, calificacion, creado_en, medio, creado_por'

type CasoBase = Omit<Caso, 'espera_respuesta' | 'ultimo_en'>

/** Ni resuelto ni cerrado. */
export const estaAbierto = ({ estado }: Pick<Caso, 'estado'>) => estado !== 'resuelta' && estado !== 'cerrada'

/** Sin contestar nunca, luego los que esperan otra respuesta, luego los demás. En cada grupo, lo urgente y lo más viejo. */
export function ordenarCasos(casos: Caso[]): Caso[] {
  const grupo = (c: Caso) => (c.estado === 'cerrada' ? 4 : c.estado === 'resuelta' ? 3 : !c.primera_respuesta_en ? 0 : c.espera_respuesta ? 1 : 2)
  return [...casos].sort(
    (a, b) =>
      grupo(a) - grupo(b) ||
      (a.estado === 'cerrada' ? (b.cerrada_en ?? '').localeCompare(a.cerrada_en ?? '') : 0) ||
      Number(b.urgencia === 'urgente') - Number(a.urgencia === 'urgente') ||
      a.ultimo_en.localeCompare(b.ultimo_en),
  )
}

export async function cargarBandeja(cliente: SupabaseClient): Promise<Bandeja> {
  const [abiertos, cerrados, granjas, personas, objetivos] = await Promise.all([
    leerTodo<CasoBase>((de, a) => cliente.from('incidencias_cliente').select(COLUMNAS_CASO).neq('estado', 'cerrada').order('id').range(de, a)),
    cliente
      .from('incidencias_cliente')
      .select(COLUMNAS_CASO)
      .eq('estado', 'cerrada')
      .order('cerrada_en', { ascending: false })
      .limit(CERRADOS_QUE_SE_VEN)
      .then(filas<CasoBase>),
    leerTodo<GranjaCaso>((de, a) => cliente.from('granjas_cliente').select('id, nombre, centro_id').order('id').range(de, a)),
    leerTodo<PersonaCaso>((de, a) => cliente.from('personas').select('id, nombre, activa').order('id').range(de, a)),
    cliente.from('objetivos_respuesta').select('categoria, horas').then(filas<{ categoria: CategoriaCaso; horas: number | null }>),
  ])
  const desde = abiertos.reduce<string | null>((min, c) => (min === null || c.creado_en < min ? c.creado_en : min), null)
  // El último de cada caso, sin traer los textos.
  const ultimos = new Map<string, { del_cliente: boolean; creado_en: string }>()
  if (desde) {
    const mensajes = await leerTodo<{ incidencia_id: string; del_cliente: boolean; creado_en: string }>((de, a) =>
      cliente.from('mensajes_incidencia').select('incidencia_id, del_cliente, creado_en').gte('creado_en', desde).order('creado_en').order('id').range(de, a),
    )
    for (const m of mensajes) ultimos.set(m.incidencia_id, m)
  }
  const casos = [...abiertos, ...cerrados].map((c): Caso => {
    const ultimo = ultimos.get(c.id)
    return { ...c, espera_respuesta: estaAbierto(c) && (ultimo?.del_cliente ?? !c.primera_respuesta_en), ultimo_en: ultimo?.creado_en ?? c.creado_en }
  })
  return {
    casos: ordenarCasos(casos),
    granjas: new Map(granjas.map((g) => [g.id, g])),
    personas: new Map(personas.map((p) => [p.id, p])),
    objetivos: new Map(objetivos.flatMap((o) => (o.horas ? [[o.categoria, o.horas] as const] : []))),
  }
}

interface MembresiaLeida {
  rol: RolApp
  centro_id: string | null
  desde: string
  hasta: string | null
}

/** La misma regla que `atiende_incidencia` (0039). Si alguien no puede por otra causa, la base lo dice al guardar. */
function atiende(m: MembresiaLeida, categoria: CategoriaCaso, centroId: string | null): boolean {
  if (!esMembresiaVigente(m)) return false
  if (m.rol === 'logistica') return categoria === 'entrega' && centroId !== null && m.centro_id === centroId
  if (m.centro_id !== null) return false
  if (m.rol === 'mvz') return categoria === 'sanitaria' || categoria === 'produccion'
  return m.rol === 'comercial' || (m.rol === 'administracion' && categoria === 'administrativa')
}

/** Las que esta persona puede registrar a petición de un cliente: las que atiende en toda la red (`registrar_incidencia`, 0046). */
export const categoriasQueRegistra = (membresias: readonly MembresiaLeida[]) => CATEGORIAS_CASO.filter((c) => membresias.some((m) => atiende(m, c, null)))

export async function cargarCaso(cliente: SupabaseClient, casoId: string, categoria: CategoriaCaso, centroId: string | null): Promise<DetalleCaso> {
  const [permiso, mensajes, notas, membresias] = await Promise.all([
    cliente.rpc('puedo_atender_incidencia', { p_id: casoId }),
    leerTodo<Omit<MensajeEquipo, 'enviado_en'> & { creado_en: string }>((de, a) =>
      cliente
        .from('mensajes_incidencia')
        .select('id, del_cliente, texto, fotos, creado_en, creado_por')
        .eq('incidencia_id', casoId)
        .order('creado_en')
        .order('id')
        .range(de, a),
    ),
    leerTodo<NotaCaso>((de, a) =>
      cliente.from('notas_incidencia').select('id, texto, creado_en, creado_por').eq('incidencia_id', casoId).order('creado_en').order('id').range(de, a),
    ),
    leerTodo<MembresiaLeida & { persona_id: string }>((de, a) => cliente.from('membresias').select('persona_id, rol, centro_id, desde, hasta').order('id').range(de, a)),
  ])
  if (permiso.error) throw permiso.error
  return {
    puedeAtender: permiso.data === true,
    mensajes: mensajes.map(({ creado_en, ...m }) => ({ ...m, enviado_en: creado_en })),
    notas,
    atienden: new Set(membresias.filter((m) => atiende(m, categoria, centroId)).map((m) => m.persona_id)),
  }
}

/** Lo que no viene se queda igual. */
export async function atenderCaso(cliente: SupabaseClient, casoId: string, cambio: { estado?: EstadoCaso; asignada_a?: string | null }): Promise<void> {
  const { error } = await cliente.rpc('atender_incidencia', { p: { incidencia_id: casoId, ...cambio } })
  if (error) throw error
}

export async function responderCaso(cliente: SupabaseClient, mensaje: { id: string; incidencia_id: string; texto: string; fotos: string[] }): Promise<void> {
  const { error } = await cliente.rpc('responder_incidencia', { p: mensaje })
  if (error) throw error
}

/** El identificador lo pone el formulario: si ya estaba guardada y la respuesta se perdió, no se repite. */
export async function guardarNota(cliente: SupabaseClient, nota: { id: string; incidencia_id: string; texto: string }): Promise<void> {
  const { error } = await cliente.from('notas_incidencia').insert(nota)
  if (error && error.code !== '23505') throw error
}

export async function guardarObjetivos(cliente: SupabaseClient, objetivos: { categoria: CategoriaCaso; horas: number | null }[]): Promise<void> {
  const { error } = await cliente.from('objetivos_respuesta').upsert(objetivos, { onConflict: 'categoria' })
  if (error) throw error
}

// En palabras -------------------------------------------------------------------

const HORA = 3_600_000

/** «menos de 1 hora», «5 horas», «3 días». Sin `hasta`, hasta ahora. */
export function duracion(desde: string, hasta?: string): string {
  const horas = Math.floor(((hasta ? Date.parse(hasta) : Date.now()) - Date.parse(desde)) / HORA)
  if (horas < 1) return 'menos de 1 hora'
  if (horas < 48) return horas === 1 ? '1 hora' : `${horas} horas`
  return `${Math.floor(horas / 24)} días`
}

/** Todavía nadie contesta y ya pasó el tiempo que definió Dirección para esa categoría. */
export function pasoElObjetivo(caso: Caso, objetivos: Bandeja['objetivos'], ahora = Date.now()): boolean {
  const horas = objetivos.get(caso.categoria)
  return horas !== undefined && !caso.primera_respuesta_en && estaAbierto(caso) && ahora - Date.parse(caso.creado_en) > horas * HORA
}

/** Quién contesta ese tipo de caso, para quien solo lo puede ver. SUPUESTO: Comercial atiende lo que no tiene otro dueño. */
export function quienAtiende(categoria: CategoriaCaso, centroId: string | null): string {
  if (categoria === 'sanitaria' || categoria === 'produccion') return 'el MVZ o Comercial'
  if (categoria === 'administrativa') return 'Administración o Comercial'
  return categoria === 'entrega' && centroId ? 'Logística del centro o Comercial' : 'Comercial'
}
