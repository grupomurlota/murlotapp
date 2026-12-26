import { createContext, useContext } from 'react'
import type { TipoCliente } from '../../lib/supabase/tipos'
import type { AvisoPortal, ContactoPortal } from './tiposPortal'

export interface OrganizacionPortal {
  id: string
  nombre: string
  tipo: TipoCliente
  rol: 'cliente_admin' | 'cliente_usuario'
}

export interface Portal {
  /** La que está viendo. Todo lo que se pide a la base lleva su `id`. */
  organizacion: OrganizacionPortal
  /** Todas a las que puede entrar. */
  organizaciones: OrganizacionPortal[]
  elegir(id: string): void
}

/** Lo da `RequierePortal`, ya con el portal abierto. */
export const ContextoPortal = createContext<{
  portal: Portal
  aviso: AvisoPortal | null
  contacto?: ContactoPortal | null
  /** Vuelve a preguntar si el portal sigue abierto. Falso si la base no contestó. */
  revisar: () => Promise<boolean>
} | null>(null)

function useContextoPortal() {
  const valor = useContext(ContextoPortal)
  if (!valor) throw new Error('usePortal debe usarse dentro de <RequierePortal>.')
  return valor
}

export function usePortal(): Portal {
  return useContextoPortal().portal
}

/** El aviso de privacidad vigente, que la persona ya aceptó. */
export function useAvisoAceptado(): AvisoPortal | null {
  return useContextoPortal().aviso
}

/** A dónde llamar; nulo si no hay teléfono. */
export function useContactoPortal(): ContactoPortal | null {
  return useContextoPortal().contacto ?? null
}

/** Para cuando una función `portal_*` contesta que no hay acceso (42501): el portal pudo cerrarse. */
export function useRevisarPortal(): () => Promise<boolean> {
  return useContextoPortal().revisar
}
