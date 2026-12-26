import { fechaConAnio } from '../../lib/dominio/fechas'
import { m, t } from '../../lib/idioma/idioma'

/** Programas de gobiernos y fundaciones (RF-POR-11): lo que contesta la base y cómo se dice, en el portal y en el Mando. */

/** Bucket privado de los PDF de cada programa. */
export const BUCKET_PROGRAMAS = 'programas'

export const TIPOS_DOCUMENTO_PROGRAMA = { convenio: m('Convenio'), informe: m('Informe'), constancia: m('Constancia'), otro: m('Otro documento') } as const
export type TipoDocumentoPrograma = keyof typeof TIPOS_DOCUMENTO_PROGRAMA

/** Granjas que siguen con aves a los 6 o 12 meses. Las aves solo suman donde se contaron en esa visita. */
export interface MedicionGranjas {
  /** Las que ya cumplieron esos meses. */
  cumplen: number
  medidas: number
  activas: number
  aves_vivas: number
  aves_entregadas: number
}

export interface AvanceDePrograma {
  id: string
  nombre: string
  convenio: string | null
  inicio: string
  fin: string | null
  estado: 'activo' | 'cerrado'
  metas: { granjas: number | null; aves: number | null; capacitaciones: number | null }
  avance: {
    beneficiarios: number
    granjas_entregadas: number
    aves_entregadas: number
    granjas_visitadas: number
    visitas: number
    capacitaciones: number
    asistentes: number
  }
  /** Sin nombre: los municipios con pocos beneficiarios, juntos (solo en el portal). */
  municipios: { municipio: string | null; beneficiarios: number; granjas_entregadas: number }[]
  /** Nulo: todavía son pocas granjas medidas para mostrarlo (solo en el portal). */
  meses_6: MedicionGranjas | null
  meses_12: MedicionGranjas | null
}

/** Cada renglón de `portal_mi_programa(p_org)`. */
export interface ProgramaPortal extends AvanceDePrograma {
  capacitaciones: { fecha: string; tema: string; municipio: string | null; asistentes: number }[]
  documentos: {
    id: string
    titulo: string
    tipo: TipoDocumentoPrograma
    version: number
    publicado_en: string
    /** Ruta del PDF en el bucket «programas». */
    archivo: string
  }[]
}

/** «Convenio AB-1. Del 1 de enero de 2026 al 31 de diciembre de 2026» */
export function vigencia({ convenio, inicio, fin }: Pick<AvanceDePrograma, 'convenio' | 'inicio' | 'fin'>): string {
  const fechas = fin ? t('Del {inicio} al {fin}', { inicio: fechaConAnio(inicio), fin: fechaConAnio(fin) }) : t('Desde el {inicio}', { inicio: fechaConAnio(inicio) })
  return convenio ? t('Convenio {convenio}. {fechas}', { convenio, fechas }) : fechas
}
