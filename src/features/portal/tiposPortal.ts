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
