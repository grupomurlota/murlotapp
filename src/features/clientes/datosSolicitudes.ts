import type { SupabaseClient } from '@supabase/supabase-js'
import { leerTodo } from '../../../supabase/functions/_shared/paginas'
import { fechaCorta } from '../../lib/dominio/fechas'
import type { Medio } from '../../lib/dominio/medios'
import { NOMBRE_ESTADO_SOLICITUD, type CategoriaCatalogo, type ConceptoCotizacion, type EstadoSolicitud } from '../../lib/dominio/solicitudes'
import type { RolApp } from '../../lib/supabase/roles'
import { fechaHoyMexico, type Membresia, type TipoCliente } from '../../lib/supabase/tipos'
import { filas } from '../admin/datosCatalogos'
import { guardar } from './datosClientes'

/**
 * Consultas del equipo sobre solicitudes, catálogo y cotizaciones. Todo va con la sesión de quien entró; quién ve
 * y quién cambia lo decide la base. Los montos solo se piden en las funciones de cotizaciones.
 */

/** Lo que ofrece la pantalla. Con `centroId`, también lo que da un rol en ese centro. */
export function permisosSolicitudes(membresias: readonly Pick<Membresia, 'rol' | 'centro_id'>[], centroId?: string) {
  const deRed = (...roles: RolApp[]) => membresias.some((m) => !m.centro_id && roles.includes(m.rol))
  const delCentro = (...roles: RolApp[]) => centroId !== undefined && membresias.some((m) => m.centro_id === centroId && roles.includes(m.rol))
  return {
    ver: deRed('direccion', 'compras', 'comercial', 'administracion', 'admin_app') || delCentro('responsable_centro', 'logistica'),
    /** Programar, marcar como entregada y cancelar. */
    avanzar: deRed('comercial', 'compras') || delCentro('logistica'),
    /** A petición de un cliente. */
    registrar: deRed('comercial', 'compras'),
    verMontos: deRed('direccion', 'administracion'),
    cotizar: deRed('administracion'),
    editarCatalogo: deRed('comercial', 'admin_app'),
  }
}

// Solicitudes ---------------------------------------------------------------------

interface Solicitud {
  id: string
  folio: string
  organizacion_id: string
  granja_id: string | null
  estado: EstadoSolicitud
  fecha_deseada: string | null
  fecha_programada: string | null
  lugar_entrega: string | null
  notas_cliente: string | null
  creado_en: string
  /** Cómo llegó, si la registró el equipo; nulo, la hizo el cliente en su portal. */
  medio: Medio | null
}

export interface LineaSolicitud {
  solicitud_id: string
  producto_id: string
  nombre: string
  cantidad: number
  unidad: string
  vende_murlota: boolean
  proveedor_recomendado: string | null
}

export interface SolicitudEquipo extends Solicitud {
  /** Nulo en Centros: ahí se ve el nombre de la granja, no el de la organización. */
  cliente: string | null
  granja: string | null
  lineas: LineaSolicitud[]
}

/** Las que la persona puede ver, la más antigua primero. Con `centroId`, solo las de granjas que atiende ese centro. */
export async function cargarSolicitudes(cliente: SupabaseClient, centroId?: string): Promise<SolicitudEquipo[]> {
  const granjas = () => {
    const consulta = cliente.from('granjas_cliente').select('id, nombre').order('id')
    return centroId ? consulta.eq('centro_id', centroId) : consulta
  }
  const [solicitudes, lineas, suyas, clientes] = await Promise.all([
    leerTodo<Solicitud>((de, a) =>
      cliente
        .from('solicitudes')
        .select('id, folio, organizacion_id, granja_id, estado, fecha_deseada, fecha_programada, lugar_entrega, notas_cliente, creado_en, medio')
        .order('creado_en')
        .order('id')
        .range(de, a),
    ),
    leerTodo<LineaSolicitud>((de, a) =>
      cliente
        .from('lineas_solicitud')
        .select('solicitud_id, producto_id, nombre, cantidad, unidad, vende_murlota, proveedor_recomendado')
        .order('solicitud_id')
        .order('producto_id')
        .range(de, a),
    ),
    leerTodo<{ id: string; nombre: string }>((de, a) => granjas().range(de, a)),
    centroId ? [] : leerTodo<{ id: string; nombre: string }>((de, a) => cliente.from('organizaciones').select('id, nombre').order('id').range(de, a)),
  ])
  const nombreGranja = new Map(suyas.map((g) => [g.id, g.nombre]))
  const nombreCliente = new Map(clientes.map((c) => [c.id, c.nombre]))
  const lineasDe = new Map<string, LineaSolicitud[]>(solicitudes.map((s) => [s.id, []]))
  for (const l of lineas) lineasDe.get(l.solicitud_id)?.push(l)
  return solicitudes
    .filter((s) => !centroId || (s.granja_id !== null && nombreGranja.has(s.granja_id)))
    .map((s) => ({
      ...s,
      cliente: nombreCliente.get(s.organizacion_id) ?? null,
      granja: s.granja_id ? (nombreGranja.get(s.granja_id) ?? null) : null,
      lineas: lineasDe.get(s.id) ?? [],
    }))
}

/** La cotización ya no está vigente, o además el cliente ya pidió otra. */
export type PorRenovar = 'vencida' | 'nueva_pedida'

/** Las solicitudes que esperan una cotización nueva, sin montos ni fechas. */
export async function cotizacionesPorRenovar(cliente: SupabaseClient): Promise<Map<string, PorRenovar>> {
  const lista = filas<{ solicitud_id: string; estado: PorRenovar }>(await cliente.rpc('cotizaciones_por_renovar'))
  return new Map(lista.map((c) => [c.solicitud_id, c.estado]))
}

export async function avanzarSolicitud(cliente: SupabaseClient, id: string, estado: 'programada' | 'entregada' | 'cancelada', fecha: string | null = null) {
  const { error } = await cliente.rpc('avanzar_solicitud', { p_id: id, p_estado: estado, p_fecha: fecha })
  if (error) throw error
}

/** «Entrega: 3 ene», «La quiere para el 3 ene» o «Llegó el 26 dic». */
export function cuandoEs(s: SolicitudEquipo): string {
  if (s.estado === 'programada') return `Entrega: ${fechaCorta(s.fecha_programada)}`
  if (s.estado === 'entregada' || s.estado === 'cancelada') return NOMBRE_ESTADO_SOLICITUD[s.estado]
  if (s.fecha_deseada) return `La quiere para el ${fechaCorta(s.fecha_deseada)}`
  return `Llegó el ${fechaCorta(fechaHoyMexico(new Date(s.creado_en)))}`
}

/** «Murlota no lo vende. Le recomendamos: …» */
export const noLoVende = (proveedor: string | null) => `Murlota no lo vende${proveedor ? `. Le recomendamos: ${proveedor}` : ''}`

/** Lo que pasó con un cambio. La pantalla lo dice arriba y vuelve a leer. */
export interface AvisoCambio {
  exito?: string
  error?: string
}

// Catálogo ------------------------------------------------------------------------

export interface DatosProducto {
  nombre: string
  categoria: CategoriaCatalogo
  unidad: string
  /** Tipos de cliente que lo ven. */
  visible_para: TipoCliente[]
  vende_murlota: boolean
  proveedor_recomendado: string | null
  activo: boolean
}
export type Producto = DatosProducto & { id: string }

const COLUMNAS_PRODUCTO = 'id, nombre, categoria, unidad, visible_para, vende_murlota, proveedor_recomendado, activo'

export const listarProductos = (cliente: SupabaseClient) =>
  leerTodo<Producto>((de, a) => cliente.from('productos_catalogo').select(COLUMNAS_PRODUCTO).order('nombre').order('id').range(de, a))

export const guardarProducto = (cliente: SupabaseClient, id: string, datos: DatosProducto, esNuevo: boolean) =>
  guardar<Producto>(cliente, 'productos_catalogo', COLUMNAS_PRODUCTO, id, datos, esNuevo ? {} : null)

// Cotizaciones: solo Dirección y Administración --------------------------------------

export interface DatosCotizacion {
  conceptos: ConceptoCotizacion[]
  total: number
  vigente_hasta: string
  /** Solo para Dirección y Administración: el cliente no la ve. */
  nota_interna: string | null
}
export interface Cotizacion extends DatosCotizacion {
  id: string
  numero: string
  retirada_en: string | null
  aceptada_en: string | null
}

/** Las de una solicitud, la más nueva primero. A lo más una está sin retirar. */
export const cargarCotizaciones = async (cliente: SupabaseClient, solicitudId: string) =>
  filas<Cotizacion>(
    await cliente
      .schema('finanzas')
      .from('cotizaciones')
      .select('id, numero, conceptos, total, vigente_hasta, nota_interna, retirada_en, aceptada_en')
      .eq('solicitud_id', solicitudId)
      .order('enviada_en', { ascending: false }),
  )

export async function enviarCotizacion(cliente: SupabaseClient, id: string, solicitudId: string, datos: DatosCotizacion): Promise<{ id: string; numero: string }> {
  const { data, error } = await cliente.rpc('enviar_cotizacion', { p: { id, solicitud_id: solicitudId, ...datos } })
  if (error) throw error
  return data as { id: string; numero: string }
}

export async function retirarCotizacion(cliente: SupabaseClient, id: string): Promise<void> {
  const { error } = await cliente.rpc('retirar_cotizacion', { p_id: id })
  if (error) throw error
}
