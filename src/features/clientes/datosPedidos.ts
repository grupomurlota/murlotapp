import type { SupabaseClient } from '@supabase/supabase-js'
import { leerTodo } from '../../../supabase/functions/_shared/paginas'
import { sumarDiasFecha } from '../../lib/dominio/fechas'
import type { EstadoEntrega, EstadoPedido, FrecuenciaPedido, LineaEntrega, LugarOrigen } from '../../lib/dominio/pedidos'
import { guardarConFolio } from '../../lib/dominio/solicitudes'
import type { RolApp } from '../../lib/supabase/roles'
import { fechaHoyMexico, type Membresia } from '../../lib/supabase/tipos'
import { esErrorDeRed } from '../admin/errores'
import { subirFotos, type FotoNueva } from '../casos/enviar'
import { nuevoId } from '../centros/captura/logica'

/**
 * Pedidos recurrentes de las empresas y sus entregas, como los lee el equipo en Mando y en Centros. Sin montos. Todo va
 * con la sesión de quien entró: quién ve y quién cambia lo decide la base.
 */

/** Lo que ofrece la pantalla. Con `centroId`, también lo que da un rol en ese centro. */
export function permisosPedidos(membresias: readonly Pick<Membresia, 'rol' | 'centro_id'>[], centroId?: string) {
  const deRed = (...roles: RolApp[]) => membresias.some((m) => !m.centro_id && roles.includes(m.rol))
  const delCentro = (...roles: RolApp[]) => centroId !== undefined && membresias.some((m) => m.centro_id === centroId && roles.includes(m.rol))
  return {
    ver: deRed('direccion', 'compras', 'comercial', 'administracion', 'admin_app') || delCentro('responsable_centro', 'logistica'),
    /** Crear y cambiar pedidos. */
    editar: deRed('comercial', 'admin_app'),
    /** Registrar una entrega, cambiarla de fecha o cancelarla. */
    registrar: deRed('comercial', 'compras') || delCentro('logistica'),
  }
}

// Pedidos -------------------------------------------------------------------------

export interface LineaPedido extends LineaEntrega {
  producto_id: string
}
export interface DatosPedido {
  organizacion_id: string
  /** Lugar que recibe. Es lo que ve el centro. */
  nombre: string
  /** El que entrega; nulo si lo lleva Comercial. */
  centro_id: string | null
  frecuencia: FrecuenciaPedido
  /** 1 lunes a 7 domingo; vacío si es mensual. */
  dias: number[]
  inicio: string
  fin: string | null
  estado: EstadoPedido
  lugar_entrega: string | null
  indicaciones: string | null
}
export type Pedido = DatosPedido & { id: string; folio: string; lineas: LineaPedido[] }

const leerLineas = (cliente: SupabaseClient) =>
  leerTodo<LineaPedido & { pedido_id: string }>((de, a) =>
    cliente.from('lineas_pedido').select('pedido_id, producto_id, nombre, unidad, cantidad').order('pedido_id').order('producto_id').range(de, a),
  )

export async function cargarPedidos(cliente: SupabaseClient): Promise<Pedido[]> {
  const [pedidos, lineas] = await Promise.all([
    leerTodo<Omit<Pedido, 'lineas'>>((de, a) =>
      cliente
        .from('pedidos_huevo')
        .select('id, folio, organizacion_id, nombre, centro_id, frecuencia, dias, inicio, fin, estado, lugar_entrega, indicaciones')
        .order('nombre')
        .order('id')
        .range(de, a),
    ),
    leerLineas(cliente),
  ])
  return pedidos.map((p) => ({ ...p, lineas: lineas.filter((l) => l.pedido_id === p.id) }))
}

/** `id` guarda el identificador del alta: si se pierde la respuesta, volver a guardar no crea otro pedido. */
export async function guardarPedido(
  cliente: SupabaseClient,
  id: { current: string },
  datos: DatosPedido & { lineas: { producto_id: string; cantidad: number }[] },
  esNuevo: boolean,
): Promise<void> {
  const guardar = async (suyo: string) => {
    const { error } = await cliente.rpc('guardar_pedido', { p: { id: suyo, ...datos } })
    if (error) throw error
  }
  await (esNuevo ? guardarConFolio(id, nuevoId, guardar) : guardar(id.current))
}

// Entregas ------------------------------------------------------------------------

/**
 * Cuánto se ve hacia atrás y hacia adelante. La base contesta hasta 92 días, y no deja cambiar una entrega a un día
 * más lejano que `DIAS_ADELANTE`: saldría de la lista.
 */
export const DIAS_ATRAS = 60
export const DIAS_ADELANTE = 14
/** La base deja corregir una entrega registrada durante estos días. */
const DIAS_PARA_CORREGIR = 7

export interface Origen extends LugarOrigen {
  /** La recepción de acopio (R-16) de donde salió; nula si se escribió a mano. */
  captura_id: string | null
  /** Solo lo ve el equipo. */
  productor: string
}

export interface Entrega {
  /** Nulo si es una fecha del plan que nadie ha tocado. */
  entrega_id: string | null
  pedido_id: string
  /** `<organización>/<pedido>`: donde van sus fotos. */
  carpeta: string
  folio: string
  nombre: string
  lugar_entrega: string | null
  indicaciones: string | null
  centro_id: string | null
  /** La del plan: con el pedido, dice cuál entrega es. */
  fecha: string
  fecha_efectiva: string
  estado: EstadoEntrega
  /** Cuándo se registró como entregada. */
  entregada_en: string | null
  /** Lo que se entregó. Mientras no se entrega, lo que pide el pedido. */
  lineas: LineaEntrega[]
  /** Lo que pide el pedido hoy. */
  pedidas: LineaEntrega[]
  nota_cliente: string | null
  nota_interna: string | null
  fotos: string[]
  origenes: Origen[]
}

type EntregaDeLaBase = Omit<Entrega, 'pedidas' | 'fecha_efectiva' | 'lineas' | 'fotos' | 'origenes'> & {
  [K in 'fecha_efectiva' | 'lineas' | 'fotos' | 'origenes']: Entrega[K] | null
}

/** Las guardadas y las del plan, de la más antigua a la más nueva. Con `centroId`, solo las que entrega ese centro. */
export async function cargarEntregas(cliente: SupabaseClient, centroId: string | null): Promise<Entrega[]> {
  const hoy = fechaHoyMexico()
  const [entregas, lineas] = await Promise.all([
    cliente.rpc('entregas_del_equipo', { p_centro: centroId, p_desde: sumarDiasFecha(hoy, -DIAS_ATRAS), p_hasta: sumarDiasFecha(hoy, DIAS_ADELANTE) }),
    leerLineas(cliente),
  ])
  if (entregas.error) throw entregas.error
  return ((entregas.data ?? []) as EntregaDeLaBase[])
    .map((e) => {
      const suyas = e.lineas ?? []
      const delPedido = lineas.filter((l) => l.pedido_id === e.pedido_id).map(({ nombre, cantidad, unidad }) => ({ nombre, cantidad, unidad }))
      const pedidas = delPedido.length > 0 ? delPedido : suyas
      return {
        ...e,
        fecha_efectiva: e.fecha_efectiva ?? e.fecha,
        lineas: e.estado === 'entregada' ? suyas : pedidas,
        pedidas,
        fotos: e.fotos ?? [],
        origenes: e.origenes ?? [],
      }
    })
    .sort((a, b) => a.fecha_efectiva.localeCompare(b.fecha_efectiva) || a.nombre.localeCompare(b.nombre, 'es-MX'))
}

/** Distingue una entrega de otra, también las que todavía no se guardan. */
export const claveEntrega = (e: Pick<Entrega, 'pedido_id' | 'fecha'>) => `${e.pedido_id}/${e.fecha}`

/**
 * Qué se puede hacer con ella: una entregada solo se corrige, y una cancelada solo se vuelve a programar. Los días
 * para corregir se cuentan desde que se registró, como en la base.
 */
export function opcionesDeEntrega(e: Pick<Entrega, 'estado' | 'entregada_en'>): EstadoEntrega[] {
  if (e.estado === 'cancelada') return ['programada']
  if (e.estado === 'entregada') return Date.now() - Date.parse(e.entregada_en ?? '') <= DIAS_PARA_CORREGIR * 86_400_000 ? ['entregada'] : []
  return ['entregada', 'programada', 'cancelada']
}

export interface Recepcion {
  captura_id: string
  fecha: string
  productor: string
  piezas: number | null
  comunidad: string | null
  municipio: string | null
  estado: string | null
}

/** Lo que el centro del pedido recibió de productores en los últimos 30 días. */
export async function cargarRecepciones(cliente: SupabaseClient, pedidoId: string): Promise<Recepcion[]> {
  const { data, error } = await cliente.rpc('recepciones_para_origen', { p_pedido: pedidoId })
  if (error) throw error
  return (data ?? []) as Recepcion[]
}

export interface CambioEntrega {
  estado: EstadoEntrega
  fecha_efectiva: string
  lineas: LineaEntrega[]
  nota_cliente: string | null
  nota_interna: string | null
  /** Rutas de las que ya estaban y se quedan. */
  fotos: string[]
  origenes: Origen[]
}

/** Primero sube las fotos nuevas. Repetirlo no duplica nada: la entrega se reconoce por su pedido y su fecha. */
export async function registrarEntrega(cliente: SupabaseClient, id: string, entrega: Entrega, cambio: CambioEntrega, nuevas: FotoNueva[]): Promise<void> {
  const [organizacion = '', pedido = ''] = entrega.carpeta.split('/')
  const rutas = await subirFotos(cliente, organizacion, pedido, nuevas).catch((e: unknown) => {
    if (esErrorDeRed(e)) throw e
    // Con 22023 la pantalla dice el texto tal cual.
    throw Object.assign(new Error('No pudimos subir las fotos. Intenta otra vez, o quítalas para guardar sin ellas.'), { code: '22023' })
  })
  const { error } = await cliente.rpc('registrar_entrega', {
    p: { id, pedido_id: entrega.pedido_id, fecha: entrega.fecha, ...cambio, fotos: [...cambio.fotos, ...rutas] },
  })
  if (error) throw error
}
