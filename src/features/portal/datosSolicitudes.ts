import { fechaConAnio } from '../../lib/dominio/fechas'
import type { Medio } from '../../lib/dominio/medios'
import type { CategoriaCatalogo, ConceptoCotizacion, EstadoSolicitud } from '../../lib/dominio/solicitudes'
import { t } from '../../lib/idioma/idioma'

/** Cada renglón de `portal_solicitudes(p_org)`. */
export interface SolicitudPortal {
  id: string
  folio: string
  estado: EstadoSolicitud
  fecha_deseada: string | null
  fecha_programada: string | null
  creada_en: string
  productos: string[]
  /** Cómo llegó, si la registró Murlota a petición del cliente. Los dos no vienen si la base es anterior a la app. */
  medio?: Medio | null
  /** Solo mientras espera al cliente: si su cotización sigue vigente y, si no, si ya pidió otra. */
  cotizacion?: 'vigente' | 'vencida' | 'nueva_pedida' | null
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

/** `state` con el que «Nueva solicitud» abre la que se acaba de mandar: el texto en español y su folio. */
export interface AvisoAlLlegar {
  aviso: string
  folio?: string
}

/** En qué va y qué sigue, en una línea. La cotización solo la ve y la acepta el administrador. */
export function textoEstado({ estado, fecha_programada, cotizacion }: Pick<SolicitudPortal, 'estado' | 'fecha_programada' | 'cotizacion'>, esAdministrador: boolean): string {
  switch (estado) {
    case 'recibida':
      return t('Recibida. Falta la cotización.')
    case 'cotizada':
      if (cotizacion === 'nueva_pedida')
        return esAdministrador
          ? t('Pidió una cotización nueva. Aquí la verá cuando esté lista.')
          : t('El administrador de su organización pidió una cotización nueva.')
      if (cotizacion === 'vencida')
        return esAdministrador
          ? t('La cotización ya no está vigente. Puede pedir una nueva.')
          : t('La cotización ya no está vigente. El administrador de su organización puede pedir una nueva.')
      return esAdministrador ? t('Su cotización está lista. Revísela.') : t('Cotizada. Falta que la acepte el administrador de su organización.')
    case 'confirmada':
      return t('Confirmada. Falta la fecha de entrega.')
    case 'programada':
      return fecha_programada ? t('Entrega programada para el {fecha}.', { fecha: fechaConAnio(fecha_programada) }) : t('Entrega programada.')
    case 'entregada':
      return t('Entregada.')
    case 'cancelada':
      return t('Cancelada.')
  }
}

/** Quién lo vende, si no es Murlota. */
export function textoProveedor(proveedor: string | null): string {
  return proveedor
    ? t('Murlota no lo vende y no va en la cotización. Le recomendamos: {proveedor}.', { proveedor })
    : t('Murlota no lo vende y no va en la cotización.')
}
