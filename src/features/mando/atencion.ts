import type { RolApp } from '../../lib/supabase/roles'

/** Quién atiende alertas (política alertas_atencion_crear de 0008; la base lo vuelve a revisar). */
export const ROLES_ATIENDEN: readonly RolApp[] = ['responsable_centro', 'mvz', 'direccion']
