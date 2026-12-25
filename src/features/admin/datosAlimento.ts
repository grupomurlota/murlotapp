import type { SupabaseClient } from '@supabase/supabase-js'
import { siExiste } from '../../lib/offline/operacion'
import { exigirCambio, filas } from './datosCatalogos'

/**
 * Productos de la bodega (RF-CEN-10) para Mando → Administración: el catálogo (`insumos`), los otros nombres
 * con que se reconocen (`insumos_nombres`) y lo capturado que todavía no se reconoce (`v_nombres_por_ligar`).
 * Los permisos los decide la base: ve el personal interno; cambian Compras y admin_app.
 */

export const ETIQUETAS_CATEGORIA = {
  alimento: 'Alimento',
  ingrediente: 'Ingrediente',
  vacuna: 'Vacuna',
  empaque: 'Empaque',
  servicio: 'Servicio',
  otro: 'Otro',
} as const
export type CategoriaInsumo = keyof typeof ETIQUETAS_CATEGORIA
export const CATEGORIAS = Object.keys(ETIQUETAS_CATEGORIA) as CategoriaInsumo[]

export const ETIQUETAS_BASE = { kg: 'Kilos', litros: 'Litros', piezas: 'Piezas', frascos: 'Frascos', m3: 'Metros cúbicos' } as const
export type UnidadBaseInsumo = keyof typeof ETIQUETAS_BASE
export const UNIDADES_BASE = Object.keys(ETIQUETAS_BASE) as UnidadBaseInsumo[]

export const ETIQUETAS_HABITUAL = {
  kg: 'Kilos',
  bulto_20: 'Bultos de 20 kg',
  bulto_25: 'Bultos de 25 kg',
  bulto_40: 'Bultos de 40 kg',
  bulto_50: 'Bultos de 50 kg',
  litros: 'Litros',
  frascos: 'Frascos',
  piezas: 'Piezas',
} as const
export type UnidadHabitual = keyof typeof ETIQUETAS_HABITUAL

export const ETIQUETAS_ETAPA = {
  iniciador: 'Iniciador',
  crecimiento: 'Crecimiento',
  desarrollo: 'Desarrollo',
  prepostura: 'Prepostura',
  postura: 'Postura',
  reproductora: 'Reproductora',
  macho: 'Macho',
} as const
export type EtapaAlimento = keyof typeof ETIQUETAS_ETAPA
export const ETAPAS_ALIMENTO = Object.keys(ETIQUETAS_ETAPA) as EtapaAlimento[]

/** En qué se puede capturar un producto sin que deje de sumarse con su unidad base. */
export function habitualesDe(base: UnidadBaseInsumo, categoria: CategoriaInsumo): UnidadHabitual[] {
  if (base === 'kg') return ['kg', 'bulto_20', 'bulto_25', 'bulto_40', 'bulto_50']
  // SUPUESTO: un litro cuenta como un kilo solo en ingredientes (aceite).
  if (base === 'litros') return categoria === 'ingrediente' ? ['litros', 'kg'] : ['litros']
  return base === 'm3' ? [] : [base]
}

export interface InsumoCatalogo {
  id: string
  nombre: string
  categoria: CategoriaInsumo
  unidad_base: UnidadBaseInsumo
  unidad_habitual: UnidadHabitual | null
  etapa_alimento: EtapaAlimento | null
  activo: boolean
}
export type DatosInsumo = Omit<InsumoCatalogo, 'id'>

/** Otro nombre de un producto. Al desligarlo queda inactivo, nunca se borra. */
export interface NombreLigado {
  id: string
  nombre: string
  insumo_id: string
}

/** Un nombre capturado que no está en el catálogo. */
export interface NombrePorLigar {
  producto_clave: string
  producto: string
  /** Cuántas capturas lo usan y en cuántos centros. */
  veces: number
  centros: number
  ultima_fecha: string | null
}

export interface DatosProductos {
  insumos: InsumoCatalogo[]
  nombres: NombreLigado[]
  porLigar: NombrePorLigar[]
}

const COLUMNAS_INSUMO = 'id, nombre, categoria, unidad_base, unidad_habitual, etapa_alimento, activo'
const COLUMNAS_NOMBRE = 'id, nombre, insumo_id'

export async function leerNombresPorLigar(cliente: SupabaseClient): Promise<NombrePorLigar[]> {
  const nombres = filas<NombrePorLigar>(
    await cliente.from('v_nombres_por_ligar').select('producto_clave, producto, veces, centros, ultima_fecha'),
  ).map((n) => ({ ...n, veces: Number(n.veces), centros: Number(n.centros) }))
  // Primero el que más capturas cambia.
  return nombres.sort((a, b) => b.veces - a.veces || a.producto.localeCompare(b.producto, 'es-MX'))
}

/** Todo lo de la pantalla, o nulo si a la base todavía le falta esta parte. */
export async function leerProductos(cliente: SupabaseClient): Promise<DatosProductos | null> {
  const leer = async (): Promise<DatosProductos> => {
    const [insumos, nombres, porLigar] = await Promise.all([
      cliente.from('insumos').select(COLUMNAS_INSUMO).order('nombre'),
      cliente.from('insumos_nombres').select(COLUMNAS_NOMBRE).eq('activo', true).order('nombre'),
      leerNombresPorLigar(cliente),
    ])
    return { insumos: filas<InsumoCatalogo>(insumos), nombres: filas<NombreLigado>(nombres), porLigar }
  }
  return siExiste<DatosProductos | null>(leer(), null)
}

/** Alta (sin `id`) o cambio de un producto. */
export async function guardarInsumo(cliente: SupabaseClient, datos: DatosInsumo, id?: string): Promise<InsumoCatalogo> {
  const tabla = cliente.from('insumos')
  return exigirCambio<InsumoCatalogo>(
    id ? await tabla.update(datos).eq('id', id).select(COLUMNAS_INSUMO) : await tabla.insert(datos).select(COLUMNAS_INSUMO),
  )
}

/** ¿Hay capturas de inventario de este producto? */
export async function tieneMovimientos(cliente: SupabaseClient, insumoId: string): Promise<boolean> {
  return filas<{ id: string }>(await cliente.from('v_movimientos_inventario').select('id').eq('insumo_id', insumoId).limit(1)).length > 0
}

/** El producto al que ya está ligado un nombre, si alguien lo ligó después de abrir la pantalla. */
export async function leerLiga(cliente: SupabaseClient, clave: string): Promise<NombreLigado | null> {
  return filas<NombreLigado>(await cliente.from('insumos_nombres').select(COLUMNAS_NOMBRE).eq('clave', clave).eq('activo', true))[0] ?? null
}

/**
 * Un nombre que se había desligado se vuelve a ligar en su misma fila (`clave` es única). También cambia el que ya
 * está ligado a otro producto: antes hay que revisar `leerLiga` y preguntar.
 */
export async function ligarNombre(cliente: SupabaseClient, nombre: string, insumoId: string): Promise<NombreLigado> {
  return exigirCambio<NombreLigado>(
    await cliente
      .from('insumos_nombres')
      .upsert({ nombre, insumo_id: insumoId, activo: true }, { onConflict: 'clave' })
      .select(COLUMNAS_NOMBRE),
  )
}

export async function desligarNombre(cliente: SupabaseClient, id: string): Promise<NombreLigado> {
  return exigirCambio<NombreLigado>(await cliente.from('insumos_nombres').update({ activo: false }).eq('id', id).select(COLUMNAS_NOMBRE))
}
