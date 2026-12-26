import { enLista } from '../../components/trenteraConteo'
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
  semanal: 'Cada semana',
  quincenal: 'Cada dos semanas',
  mensual: 'Cada mes',
}

/** 1 es lunes y 7 es domingo, como en `pedidos_huevo.dias`. */
export const DIAS_PEDIDO = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'] as const

/** «Cada lunes y jueves», «Cada dos semanas: martes» o «El día 15 de cada mes». */
export function frecuenciaEnPalabras({ frecuencia, dias, inicio }: { frecuencia: FrecuenciaPedido; dias: readonly number[]; inicio: string }): string {
  if (frecuencia === 'mensual') {
    const dia = Number(inicio.slice(8, 10))
    return dia > 28 ? `El día ${dia} de cada mes, o el último` : `El día ${dia} de cada mes`
  }
  const nombres = enLista([...dias].sort((a, b) => a - b).map((d) => DIAS_PEDIDO[d - 1] ?? ''))
  if (frecuencia === 'quincenal') return `Cada dos semanas: ${nombres}`
  return dias.length === DIAS_PEDIDO.length ? 'Todos los días' : `Cada ${nombres}`
}

/** «Huevo rojo: 30 cajas; Huevo azul: 5 cajas» */
export const resumenLineas = (lineas: readonly LineaEntrega[]) => lineas.map((l) => `${l.nombre}: ${cantidadConUnidad(l.cantidad, l.unidad)}`).join('; ')

/** «San Ejemplo, Municipio Inventado, Puebla» */
export const lugarEnPalabras = ({ comunidad, municipio, estado }: LugarOrigen) => [comunidad, municipio, estado].filter(Boolean).join(', ')
