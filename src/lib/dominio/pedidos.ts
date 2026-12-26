import { enLista } from '../../components/trenteraConteo'
import { m, t } from '../idioma/idioma'
import { cantidadConUnidad } from './solicitudes'

/** Pedidos recurrentes de huevo (RF-POR-10): lo que comparten el portal, el Mando y Centros. */

export type FrecuenciaPedido = 'semanal' | 'quincenal' | 'mensual'
export type EstadoPedido = 'activo' | 'pausado' | 'terminado'
export type EstadoEntrega = 'programada' | 'entregada' | 'cancelada'

export interface LineaEntrega {
  nombre: string
  cantidad: number
  unidad: string
}

export interface LugarOrigen {
  comunidad: string
  municipio: string
  estado: string
}

export const NOMBRE_FRECUENCIA: Record<FrecuenciaPedido, string> = {
  semanal: m('Cada semana'),
  quincenal: m('Cada dos semanas'),
  mensual: m('Cada mes'),
}

/** 1 es lunes y 7 es domingo, como en `pedidos_huevo.dias`. */
export const DIAS_PEDIDO = [m('lunes'), m('martes'), m('miércoles'), m('jueves'), m('viernes'), m('sábado'), m('domingo')] as const

/** «Cada lunes y jueves», «Cada dos semanas: martes» o «El día 15 de cada mes». */
export function frecuenciaEnPalabras({ frecuencia, dias, inicio }: { frecuencia: FrecuenciaPedido; dias: readonly number[]; inicio: string }): string {
  if (frecuencia === 'mensual') {
    const dia = Number(inicio.slice(8, 10))
    return dia > 28 ? t('El día {dia} de cada mes, o el último', { dia }) : t('El día {dia} de cada mes', { dia })
  }
  const nombres = enLista([...dias].sort((a, b) => a - b).map((d) => t(DIAS_PEDIDO[d - 1] ?? '')))
  if (frecuencia === 'quincenal') return t('Cada dos semanas: {dias}', { dias: nombres })
  return dias.length === DIAS_PEDIDO.length ? t('Todos los días') : t('Cada {dias}', { dias: nombres })
}

/** «Huevo rojo: 30 cajas; Huevo azul: 5 cajas» */
export const resumenLineas = (lineas: readonly LineaEntrega[]) => lineas.map((l) => `${l.nombre}: ${cantidadConUnidad(l.cantidad, l.unidad)}`).join('; ')

/** «San Ejemplo, Municipio Inventado, Puebla» */
export const lugarEnPalabras = ({ comunidad, municipio, estado }: LugarOrigen) => [comunidad, municipio, estado].filter(Boolean).join(', ')

// Entregas, como las lee el equipo ------------------------------------------------

/**
 * Cuánto se ve hacia atrás y hacia adelante. La base contesta hasta 92 días, y no deja cambiar una entrega a un día
 * más lejano que `DIAS_ADELANTE`: saldría de la lista.
 */
export const DIAS_ATRAS = 60
export const DIAS_ADELANTE = 14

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
  /** Su último cambio guardado; nulo si nadie la ha tocado. Una base sin 0045 no lo trae. */
  actualizado_en?: string | null
  /** Lo que se entregó. Mientras no se entrega, lo que pide el pedido. */
  lineas: LineaEntrega[]
  /** Lo que pide el pedido hoy. */
  pedidas: LineaEntrega[]
  nota_cliente: string | null
  nota_interna: string | null
  fotos: string[]
  origenes: Origen[]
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

/** Distingue una entrega de otra, también las que todavía no se guardan. */
export const claveEntrega = (e: Pick<Entrega, 'pedido_id' | 'fecha'>) => `${e.pedido_id}/${e.fecha}`
