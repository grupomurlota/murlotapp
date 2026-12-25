import type { RolApp } from '../../lib/supabase/roles'

/**
 * Quién revisa los choques de datos entre celulares (RF-CEN-05). La pantalla solo decide qué
 * mostrar; la base lo vuelve a revisar (`conflictos_sincronizacion_revisar` en la migración 0006).
 */
export const ROLES_CONFLICTOS: readonly RolApp[] = ['responsable_centro', 'mvz']

/** Ven las parvadas (política parvadas_ver de 0004). */
export const ROLES_VEN_PARVADAS: readonly RolApp[] = ['direccion', 'mvz', 'responsable_centro', 'campo', 'compras', 'comercial']
/** Dan de alta y editan parvadas (políticas parvadas_crear y parvadas_editar de 0004). */
export const ROLES_PARVADA: readonly RolApp[] = ['responsable_centro', 'mvz']
/** Registran vacunas y las aplazan o aclaran (roles_captura de R-05 y R-27). */
export const ROLES_VACUNA: readonly RolApp[] = ['responsable_centro', 'mvz']
/** Registran movimientos y conteos de la bodega (roles_captura de R-08). */
export const ROLES_INVENTARIO: readonly RolApp[] = ['responsable_centro', 'campo', 'logistica']
/** Registran lotes de incubación (roles_captura de R-04). */
export const ROLES_INCUBACION: readonly RolApp[] = ['responsable_centro', 'campo']
/** Registran movimientos de parvada (roles_captura de R-07). */
export const ROLES_MOVIMIENTO: readonly RolApp[] = ['responsable_centro', 'mvz']
/** Ven los movimientos de todos (puedo_ver_captura de 0007, para R-07). */
export const ROLES_VEN_MOVIMIENTOS: readonly RolApp[] = ['admin_app', 'direccion', 'mvz', 'compras', 'responsable_centro']
/** Manejan caja chica (política movimientos_caja_crear de 0002, sin dirección: lo ve en Mando). */
export const ROLES_CAJA: readonly RolApp[] = ['responsable_centro', 'campo', 'logistica', 'administracion']
/** Leen el informe semanal de su centro (puedo_ver_informe de 0030). */
export const ROLES_VEN_INFORME: readonly RolApp[] = ['responsable_centro', 'campo']
/** Lo firman (roles_captura de R-21). */
export const ROLES_FIRMAN_INFORME: readonly RolApp[] = ['responsable_centro']
