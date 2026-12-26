import { fechaConAnio } from '../../lib/dominio/fechas'
import type { CategoriaCatalogo, ConceptoCotizacion, EstadoSolicitud } from '../../lib/dominio/solicitudes'

/** Cada renglón de `portal_solicitudes(p_org)`. */
export interface SolicitudPortal {
  id: string
  folio: string
  estado: EstadoSolicitud
  fecha_deseada: string | null
  fecha_programada: string | null
  creada_en: string
  productos: string[]
}

/** Lo que contesta `portal_solicitud(p_id)`. Sin montos. */
export interface SolicitudCompletaPortal extends SolicitudPortal {
  /** Nombre de la granja, si es para una. No viene si la base es anterior a la app. */
  granja?: string | null
  lugar_entrega: string | null
  notas: string | null
  se_puede_cancelar: boolean
  lineas: { nombre: string; cantidad: number; unidad: string; vende_murlota: boolean; proveedor_recomendado: string | null }[]
}

/** Lo que contesta `portal_cotizacion(p_solicitud)`, solo al administrador de la organización. */
export interface CotizacionPortal {
  id: string
  numero: string
  conceptos: ConceptoCotizacion[]
  total: number
  vigente_hasta: string
  aceptada_en: string | null
}

/** Cada renglón de `portal_catalogo(p_org)`. */
export interface ProductoPortal {
  id: string
  nombre: string
  categoria: CategoriaCatalogo
  unidad: string
  vende_murlota: boolean
  proveedor_recomendado: string | null
}

/** En qué va y qué sigue, en una línea. La cotización solo la ve y la acepta el administrador. */
export function textoEstado({ estado, fecha_programada }: Pick<SolicitudPortal, 'estado' | 'fecha_programada'>, esAdministrador: boolean): string {
  switch (estado) {
    case 'recibida':
      return 'Recibida. Falta la cotización.'
    case 'cotizada':
      return esAdministrador ? 'Su cotización está lista. Revísela.' : 'Cotizada. Falta que la acepte el administrador de su organización.'
    case 'confirmada':
      return 'Confirmada. Falta la fecha de entrega.'
    case 'programada':
      return fecha_programada ? `Entrega programada para el ${fechaConAnio(fecha_programada)}.` : 'Entrega programada.'
    case 'entregada':
      return 'Entregada.'
    case 'cancelada':
      return 'Cancelada.'
  }
}

/** Quién lo vende, si no es Murlota. */
export function textoProveedor(proveedor: string | null): string {
  return `Murlota no lo vende y no va en la cotización.${proveedor ? ` Le recomendamos: ${proveedor}.` : ''}`
}
