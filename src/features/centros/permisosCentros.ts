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
/** Ven los pendientes de su centro (política incidencias_ver de 0034). SUPUESTO: comercial, administración y formación no. */
export const ROLES_VEN_PENDIENTES: readonly RolApp[] = ['direccion', 'mvz', 'compras', 'responsable_centro', 'logistica', 'campo', 'admin_app']
/** Agregan pendientes y les ponen notas (incidencias_crear e incidencias_cambios_crear de 0034). SUPUESTO: campo también. */
export const ROLES_CREAN_PENDIENTES: readonly RolApp[] = ['direccion', 'mvz', 'compras', 'responsable_centro', 'logistica', 'campo']
/** Ven los casos de clientes de su centro (`puedo_ver_incidencia` de 0039). Logística, solo los de entregas, y los contesta. */
export const ROLES_CASOS_CENTRO: readonly RolApp[] = ['responsable_centro', 'logistica']
/** Entran a Datos por revisar (`puedo_revisar_datos` de 0049 dice qué ve cada quien) o a los choques, que ahí mismo se ven. */
export const ROLES_DATOS_POR_REVISAR: readonly RolApp[] = ['responsable_centro', 'mvz', 'logistica']
/** Registran las visitas al centro (política visitas_centro_crear de 0049). SUPUESTO: solo el responsable. */
export const ROLES_VISITAS: readonly RolApp[] = ['responsable_centro']
/** Cambian su estado y a quién le toca (incidencias_cambios_crear de 0034). */
export const ROLES_CAMBIAN_PENDIENTES: readonly RolApp[] = ['direccion', 'mvz', 'compras', 'responsable_centro', 'logistica']
