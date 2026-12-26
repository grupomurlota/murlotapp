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
