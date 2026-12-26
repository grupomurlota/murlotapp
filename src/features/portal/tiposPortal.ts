import type { ModalidadVisita, PaqueteGranja, TipoSeguimiento } from '../../lib/supabase/tipos'
import type { OrganizacionPortal } from './contextoPortal'

export interface AvisoPortal {
  version: number
  texto: string
}

/** A dónde llamar. */
export interface ContactoPortal {
  /** 10 números, sin espacios. */
  telefono: string
  horario: string | null
}

/** Lo que contesta `portal_inicio()`. */
export interface InicioPortal {
  estado: 'cerrado' | 'aviso' | 'abierto'
  organizaciones: OrganizacionPortal[]
  aviso: AvisoPortal | null
  /** También con el portal cerrado. Nulo si Dirección no ha puesto teléfono. No viene si la base, o lo guardado, es anterior a la app. */
  contacto?: ContactoPortal | null
  /** Los ids de todas las suyas, abiertas o no. Nulo con la cuenta en pausa; no viene si la base es anterior a la app. */
  suyas?: string[] | null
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

export interface SeguimientoPortal {
  tipo: TipoSeguimiento
  fecha: string
  modalidad: ModalidadVisita | null
  tema: string | null
  recomendaciones: string | null
}

/** Cada renglón de `portal_mi_granja(p_org)`. */
export interface GranjaPortal {
  id: string
  nombre: string
  paquete: PaqueteGranja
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

/** Lo que Dirección puede encender para que un socio lo vea de su centro. */
export type BloqueCentro = 'aves' | 'postura' | 'incubacion' | 'sanidad' | 'bitacoras'

type Cifras<Campo extends string> = Record<Campo, number | null> | null

/**
 * Una semana de `portal_mi_centro`. Un bloque apagado no viene; uno encendido va nulo si la semana no está
 * firmada o si el centro no tiene esa parte.
 */
export interface SemanaCentroPortal {
  /** El sábado en que se entrega el informe: la semana va del sábado anterior al viernes. */
  corte: string
  firmado: boolean
  aves?: Cifras<'hembras' | 'machos' | 'mortalidad'>
  postura?: Cifras<'postura_num' | 'postura_den'>
  incubacion?: Cifras<'nacimiento_num' | 'nacimiento_den'>
  /** `a_tiempo` y `atrasadas` no siempre suman `tocaban`. */
  sanidad?: Cifras<'tocaban' | 'a_tiempo' | 'atrasadas'>
  bitacoras?: Cifras<'dias_bitacora' | 'dias_posibles'>
}

/** Lo que contesta `portal_mi_centro(p_org, p_semanas)`. */
export interface MiCentroPortal {
  centros: {
    id: string
    nombre: string
    bloques: BloqueCentro[]
    /** De la más vieja a la más reciente. */
    semanas: SemanaCentroPortal[]
  }[]
}
