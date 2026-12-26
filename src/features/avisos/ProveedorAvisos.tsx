import type { ReactNode } from 'react'
import { ContextoAvisos, useBandejaAvisos } from '../../lib/offline/avisos'
import type { Espacio } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'

/** Pone la bandeja del espacio para la campana y la página Avisos: se pide una sola vez para las dos. */
export function ProveedorAvisos({ espacio, children }: { espacio: Espacio; children: ReactNode }) {
  const { centroActivo } = useSesion()
  return <ContextoAvisos value={useBandejaAvisos(espacio, centroActivo?.id ?? null)}>{children}</ContextoAvisos>
}
