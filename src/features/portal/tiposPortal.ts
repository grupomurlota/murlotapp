import type { ModalidadVisita, PaqueteGranja, TipoSeguimiento } from '../../lib/supabase/tipos'
import type { OrganizacionPortal } from './contextoPortal'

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
