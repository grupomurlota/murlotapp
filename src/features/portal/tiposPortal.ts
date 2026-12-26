import type { TipoOrganizacion } from '../../lib/supabase/tipos'
import type { OrganizacionPortal } from './contextoPortal'

export type TipoCliente = Exclude<TipoOrganizacion, 'murlota'>

export interface AvisoPortal {
  version: number
  texto: string
}

/** Lo que contesta `portal_inicio()`. */
export interface InicioPortal {
  estado: 'cerrado' | 'aviso' | 'abierto'
  organizaciones: OrganizacionPortal[]
  aviso: AvisoPortal | null
}

export const TIPOS_DOCUMENTO = {
  manual: 'Manual',
  carpeta: 'Carpeta Murlota',
  formato: 'Formato',
  sop_cliente: 'Procedimiento',
  video: 'Video',
  faq: 'Pregunta frecuente',
} as const
export type TipoDocumento = keyof typeof TIPOS_DOCUMENTO

/** Cada renglón de `portal_biblioteca(p_org)`. De `archivo`, `texto` y `enlace` viene uno. */
export interface DocumentoPortal {
  id: string
  titulo: string
  resumen: string | null
  tipo: TipoDocumento
  version: number
  publicado_en: string
  /** Ruta del PDF en el bucket «biblioteca». Cambia con cada versión. */
  archivo: string | null
  texto: string | null
  enlace: string | null
}

export type PaqueteGranja = 'autoconsumo' | 'microempresarial' | 'miniempresarial' | 'empresarial'

export interface SeguimientoPortal {
  tipo: 'visita' | 'capacitacion'
  fecha: string
  modalidad: 'remota' | 'presencial' | null
  tema: string | null
  recomendaciones: string | null
}

/** Cada renglón de `portal_mi_granja(p_org)`. */
export interface GranjaPortal {
  id: string
  nombre: string
  paquete: PaqueteGranja | null
  aves_entregadas: number | null
  fecha_entrega: string | null
  semanas_edad: number | null
  centro: string | null
  municipio: string | null
  estado: string | null
  seguimientos: SeguimientoPortal[]
  /** Nulo mientras no haya un plan de vacunas aprobado para clientes: no se muestra nada. */
  proximas_vacunas: { nombre: string; fecha: string }[] | null
}
