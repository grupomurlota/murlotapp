/**
 * Roles de la app (tipo `public.rol_app` en la base). Igual que docs/TECNICO-PILOTO.md, sección 3.
 * La pantalla usa estos roles solo para decidir qué mostrar; quien decide qué se ve
 * y qué se edita es la base de datos con sus permisos por fila.
 */
export const ROLES = [
  'direccion',
  'mvz',
  'responsable_centro',
  'campo',
  'logistica',
  'compras',
  'comercial',
  'administracion',
  'formacion',
  'cliente_admin',
  'cliente_usuario',
  'agente',
  'admin_app',
] as const

export type RolApp = (typeof ROLES)[number]

/**
 * Roles de red: su membresía tiene `centro_id` nulo y ven todos los centros.
 * SUPUESTO (docs/TECNICO-PILOTO.md): en el piloto estos roles son de toda la red.
 */
export const ROLES_DE_RED: readonly RolApp[] = [
  'direccion',
  'mvz',
  'compras',
  'comercial',
  'administracion',
  'admin_app',
]

/**
 * Roles que trabajan en el espacio Centros.
 * SUPUESTO: Centros es para quien opera un centro (responsable, campo, logística y formación).
 * Los roles de red entran a Mando; si además tienen uno de estos roles, pueden cambiar de espacio.
 */
export const ROLES_DE_CENTRO: readonly RolApp[] = ['responsable_centro', 'campo', 'logistica', 'formacion']

/**
 * Quién entra a Administración del Mando. Catálogos y Usuarios: Dirección y admin_app (matriz de
 * docs/02: "Usuarios y permisos"); Umbrales: también el MVZ, que los define (RF-ADM-04); Productos: también
 * Compras. Cada quien ve solo sus secciones (`SECCIONES_ADMIN`).
 */
export const ROLES_ADMINISTRACION: readonly RolApp[] = ['direccion', 'admin_app', 'mvz', 'compras']
/** Catálogos y lista de usuarios. */
export const ROLES_CATALOGOS: readonly RolApp[] = ['direccion', 'admin_app']
/** Altas, roles, bajas y contraseñas: solo admin_app (lo vuelve a revisar la Edge Function). */
export const ROLES_CUENTAS: readonly RolApp[] = ['admin_app']
/** Cambian umbrales de alerta (política umbrales_alerta de 0008). */
export const ROLES_UMBRALES: readonly RolApp[] = ['mvz', 'admin_app']
/** Ven los umbrales de alerta. */
export const ROLES_VEN_UMBRALES: readonly RolApp[] = ['direccion', 'admin_app', 'mvz']
/**
 * Cambian los productos de la bodega y ligan nombres (política insumos_editar de 0007).
 * SUPUESTO: Compras entra a Administración solo a esto; la base ya le permitía editar insumos.
 */
export const ROLES_INSUMOS: readonly RolApp[] = ['compras', 'admin_app']
/** Ven los productos; Dirección, sin cambiarlos. */
export const ROLES_VEN_INSUMOS: readonly RolApp[] = ['direccion', 'admin_app', 'compras']

/** Leen el informe semanal en Reportes (`puedo_ver_informe`, 0030). En Centros lo leen responsable y campo. */
export const ROLES_REPORTES: readonly RolApp[] = ['direccion', 'mvz', 'compras', 'admin_app']

/**
 * Ven los pendientes de todos los centros en el Mando (permisos por fila de `incidencias`).
 * SUPUESTO: Comercial y Administración no los ven.
 */
export const ROLES_PENDIENTES_RED: readonly RolApp[] = ['direccion', 'mvz', 'compras', 'admin_app']
/** Los agregan y los cambian desde el Mando; `admin_app` solo los ve. */
export const ROLES_CAMBIAN_PENDIENTES_RED: readonly RolApp[] = ['direccion', 'mvz', 'compras']

/** Ven Abasto en el Mando (`abasto_de_la_red`, 0047). SUPUESTO: Comercial no (matriz de docs/02 §9). */
export const ROLES_ABASTO: readonly RolApp[] = ['direccion', 'mvz', 'compras', 'administracion', 'admin_app']
/** Cambian cuánto pedir, la nota y lo que va en camino. */
export const ROLES_CAMBIAN_ABASTO: readonly RolApp[] = ['compras']
/** De las vacunas, los frascos y la nota (`guardar_abasto`): también el MVZ. */
export const ROLES_CAMBIAN_FRASCOS: readonly RolApp[] = ['compras', 'mvz']

export const ETIQUETAS_ROL: Record<RolApp, string> = {
  direccion: 'Dirección',
  mvz: 'MVZ',
  responsable_centro: 'Responsable de centro',
  campo: 'Personal de campo',
  logistica: 'Acopio y logística',
  compras: 'Compras',
  comercial: 'Comercial',
  administracion: 'Administración',
  formacion: 'Formación',
  cliente_admin: 'Cliente (administrador)',
  cliente_usuario: 'Cliente',
  agente: 'Agente',
  admin_app: 'Administrador de la app',
}

export function esRol(valor: unknown): valor is RolApp {
  return typeof valor === 'string' && (ROLES as readonly string[]).includes(valor)
}

export function esRolDeRed(rol: RolApp): boolean {
  return ROLES_DE_RED.includes(rol)
}

export function tieneRolDeRed(roles: readonly RolApp[]): boolean {
  return roles.some(esRolDeRed)
}

export function tieneAlgunRol(roles: readonly RolApp[], buscados: readonly RolApp[]): boolean {
  return roles.some((rol) => buscados.includes(rol))
}

export type Espacio = 'centros' | 'mando'

/**
 * A quién le puede llegar algún aviso (`mis_avisos`, 0035 y 0040): a los demás no se les pone la campana.
 * Comercial y Administración reciben los de clientes.
 * SUPUESTO: Formación y quien solo administra la app no reciben ninguno.
 */
export const ROLES_AVISOS: Record<Espacio, readonly RolApp[]> = {
  centros: ['direccion', 'mvz', 'compras', 'responsable_centro', 'campo', 'logistica'],
  mando: ['direccion', 'mvz', 'compras', 'comercial', 'administracion'],
}

/** Espacios a los que puede entrar una persona según sus roles vigentes. */
export function espaciosPermitidos(roles: readonly RolApp[]): Espacio[] {
  const espacios: Espacio[] = []
  if (tieneAlgunRol(roles, ROLES_DE_CENTRO)) espacios.push('centros')
  if (tieneRolDeRed(roles)) espacios.push('mando')
  return espacios
}

const ROLES_DE_CLIENTE: readonly RolApp[] = ['cliente_admin', 'cliente_usuario']

/** Tiene un rol de cliente y ninguno interno: usa el portal. Con uno interno, gana lo interno. */
export function esSoloCliente(roles: readonly RolApp[]): boolean {
  return tieneAlgunRol(roles, ROLES_DE_CLIENTE) && espaciosPermitidos(roles).length === 0
}

/**
 * Ruta de inicio tras entrar: roles de red → Mando; de centro → Centros (docs/TECNICO-PILOTO.md, sección 4);
 * clientes → portal. Sin un rol vigente → pantalla "sin acceso".
 */
export function rutaInicio(roles: readonly RolApp[]): string {
  const espacios = espaciosPermitidos(roles)
  if (espacios.includes('mando')) return '/mando/red'
  if (espacios.includes('centros')) return '/centros/hoy'
  if (esSoloCliente(roles)) return '/portal'
  return '/sin-acceso'
}
