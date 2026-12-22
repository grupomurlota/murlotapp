import type { ReactNode } from 'react'
import { Navigate } from 'react-router'
import { tieneAlgunRol, type RolApp } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'

/** Solo muestra la página a estos roles; a los demás los regresa a `otraRuta`. La base vuelve a revisar. */
export function RequiereRol({ roles, otraRuta, children }: { roles: readonly RolApp[]; otraRuta: string; children: ReactNode }) {
  const sesion = useSesion()
  if (!tieneAlgunRol(sesion.roles, roles)) return <Navigate to={otraRuta} replace />
  return children
}
