import type { RolApp } from '../../lib/supabase/roles'

/**
 * Quién revisa los choques de datos entre celulares (RF-CEN-05). La pantalla solo decide qué
 * mostrar; la base lo vuelve a revisar (`conflictos_sincronizacion_revisar` en la migración 0006).
 */
export const ROLES_CONFLICTOS: readonly RolApp[] = ['responsable_centro', 'mvz']
