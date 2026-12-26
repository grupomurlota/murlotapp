/**
 * Reglas de la administración de cuentas (RF-ACC-05, docs/07 §4). Sin dependencias: lo usan la
 * Edge Function `admin-usuarios` (Deno), su gemelo del modo demostración y las pruebas.
 *
 * - Quién administra a quién lo decide la base (migración 0011): la función pregunta con el cliente
 *   de quien llama. La llave de servicio nunca decide permisos.
 * - Nunca se borra a una persona: se desactiva. Las membresías que se quitan se cierran con `hasta`.
 * - La contraseña temporal la genera el servidor, se muestra una sola vez a quien administra y la
 *   persona debe cambiarla al entrar (`must_change_password`). Nunca se guarda en claro.
 */

export const DOMINIO_USUARIOS = 'equipo.grupomurlota.com'

/** Roles del equipo. Los de cliente van ligados a su organización: ver ROLES_CLIENTE. */
export const ROLES_INTERNOS = [
  'direccion',
  'mvz',
  'responsable_centro',
  'campo',
  'logistica',
  'compras',
  'comercial',
  'administracion',
  'formacion',
  'admin_app',
] as const
export type RolInterno = (typeof ROLES_INTERNOS)[number]

/** Roles de una cuenta de cliente (RF-POR-02). */
export const ROLES_CLIENTE = ['cliente_admin', 'cliente_usuario'] as const
export type RolCliente = (typeof ROLES_CLIENTE)[number]

/** Igual que public.es_rol_de_red: pueden ir sin centro (toda la red). */
export const ROLES_DE_RED: readonly string[] = ['direccion', 'mvz', 'compras', 'comercial', 'administracion', 'admin_app']

/** Igual que public.cuenta_reservada (0011): estos roles solo los da o quita Dirección. */
export const ROLES_RESERVADOS: readonly string[] = ['direccion', 'administracion', 'admin_app']

export interface MembresiaPedida {
  rol: RolInterno
  /** Nulo = toda la red (solo roles de red). */
  centro_id: string | null
}

export type SolicitudUsuarios =
  | { accion: 'crear'; usuario: string; nombre: string; membresias: MembresiaPedida[] }
  /** Cuenta de un cliente: correo completo y un rol en su organización (RF-POR-02). */
  | { accion: 'crear_cliente'; usuario: string; nombre: string; organizacion_id: string; rol: RolCliente }
  /** `mostradas`: los roles que la pantalla tenía al empezar a editar. Nulo = versión anterior de la app. */
  | { accion: 'membresias'; persona_id: string; membresias: MembresiaPedida[]; mostradas: MembresiaPedida[] | null }
  | { accion: 'desactivar'; persona_id: string }
  | { accion: 'reactivar'; persona_id: string }
  | { accion: 'restablecer'; persona_id: string }

export class ErrorSolicitud extends Error {
  readonly status: number
  constructor(mensaje: string, status = 400, opciones?: { cause?: unknown }) {
    super(mensaje, opciones)
    this.name = 'ErrorSolicitud'
    this.status = status
  }
}

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const RE_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** `maria.veranda` → `maria.veranda@equipo.grupomurlota.com` (igual que la pantalla Entrar). */
export function normalizarUsuario(texto: string): string {
  const limpio = (texto ?? '').replace(/\s+/g, '').toLowerCase()
  if (limpio === '') return ''
  return limpio.includes('@') ? limpio : `${limpio}@${DOMINIO_USUARIOS}`
}

/** Nulo = toda la red, pero la clave debe venir: su ausencia no cuenta como toda la red (igual que 0011). */
function validarCentro(centro: unknown): string | null {
  if (centro !== null && (typeof centro !== 'string' || !RE_UUID.test(centro))) throw new ErrorSolicitud('Hay un centro que no es válido.')
  return centro
}

function validarMembresias(lista: unknown): MembresiaPedida[] {
  if (!Array.isArray(lista) || lista.length === 0) throw new ErrorSolicitud('Elige al menos un rol.')
  const vistas = new Set<string>()
  return lista.map((m) => {
    const rol = (m as { rol?: unknown })?.rol
    if (typeof rol !== 'string' || !(ROLES_INTERNOS as readonly string[]).includes(rol)) throw new ErrorSolicitud('Hay un rol que no existe.')
    const centro = validarCentro((m as { centro_id?: unknown }).centro_id)
    if (rol === 'admin_app' && centro !== null) throw new ErrorSolicitud('El rol Administrador de la app es de toda la red: no lleva centro.')
    if (centro === null && !ROLES_DE_RED.includes(rol)) throw new ErrorSolicitud('Ese rol necesita un centro.')
    const clave = `${rol}|${centro ?? ''}`
    if (vistas.has(clave)) throw new ErrorSolicitud('Hay un rol repetido.')
    vistas.add(clave)
    return { rol: rol as RolInterno, centro_id: centro }
  })
}

/** Solo la forma: si coinciden con los roles vigentes lo revisa la base. Sin lista, nulo: ella pide actualizar la app. */
function validarMostradas(lista: unknown): MembresiaPedida[] | null {
  if (lista === undefined || lista === null) return null
  if (!Array.isArray(lista)) throw new ErrorSolicitud('La lista de roles no es válida.')
  return lista.map((m) => {
    const rol = (m as { rol?: unknown } | null)?.rol
    if (typeof rol !== 'string') throw new ErrorSolicitud('La lista de roles no es válida.')
    return { rol: rol as RolInterno, centro_id: validarCentro((m as { centro_id?: unknown }).centro_id) }
  })
}

function validarId(valor: unknown): string {
  if (typeof valor !== 'string' || !RE_UUID.test(valor)) throw new ErrorSolicitud('Falta la persona.')
  return valor
}

function validarNombre(valor: unknown): string {
  const nombre = String(valor ?? '').trim().replace(/\s+/g, ' ')
  if (nombre.length < 3) throw new ErrorSolicitud('Escribe el nombre completo.')
  return nombre
}

/** El correo de un cliente, en minúsculas y sin espacios; nulo si le falta algo o es del equipo. No se completa. */
export function correoDeCliente(texto: string): string | null {
  const correo = (texto ?? '').replace(/\s+/g, '').toLowerCase()
  if (!RE_CORREO.test(correo) || correo.endsWith('.')) return null
  return correo.endsWith(`@${DOMINIO_USUARIOS}`) ? null : correo
}
export const CORREO_DE_CLIENTE = 'Escribe el correo completo del cliente. No puede ser uno del equipo.'

/** Revisa y normaliza lo que manda la pantalla. Lanza ErrorSolicitud con un mensaje para la persona. */
export function validarSolicitud(cuerpo: unknown): SolicitudUsuarios {
  const c = (cuerpo ?? {}) as Record<string, unknown>
  switch (c.accion) {
    case 'crear': {
      const correo = normalizarUsuario(String(c.usuario ?? ''))
      if (!RE_CORREO.test(correo)) throw new ErrorSolicitud('Escribe un correo o un usuario como maria.veranda.')
      return { accion: 'crear', usuario: correo, nombre: validarNombre(c.nombre), membresias: validarMembresias(c.membresias) }
    }
    case 'crear_cliente': {
      const correo = correoDeCliente(String(c.usuario ?? ''))
      if (!correo) throw new ErrorSolicitud(CORREO_DE_CLIENTE)
      const nombre = validarNombre(c.nombre)
      if (typeof c.organizacion_id !== 'string' || !RE_UUID.test(c.organizacion_id)) throw new ErrorSolicitud('Falta la organización.')
      const rol = ROLES_CLIENTE.find((r) => r === c.rol)
      if (!rol) throw new ErrorSolicitud('Elige qué puede hacer en el portal.')
      return { accion: 'crear_cliente', usuario: correo, nombre, organizacion_id: c.organizacion_id, rol }
    }
    case 'membresias':
      return {
        accion: 'membresias',
        persona_id: validarId(c.persona_id),
        membresias: validarMembresias(c.membresias),
        mostradas: validarMostradas(c.mostradas),
      }
    case 'desactivar':
    case 'reactivar':
    case 'restablecer':
      return { accion: c.accion, persona_id: validarId(c.persona_id) }
    default:
      throw new ErrorSolicitud('Acción no válida.')
  }
}

const LETRAS = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'

/**
 * Contraseña temporal de 12 caracteres sin letras que se confunden (l, 1, O, 0), con al menos una
 * minúscula, una mayúscula y un número. `aleatorio` llena un arreglo de bytes (crypto.getRandomValues).
 */
export function generarContrasenaTemporal(aleatorio: (b: Uint8Array<ArrayBuffer>) => unknown): string {
  for (;;) {
    const bytes = new Uint8Array(12)
    aleatorio(bytes)
    const texto = Array.from(bytes, (b) => LETRAS[b % LETRAS.length]).join('')
    if (/[a-z]/.test(texto) && /[A-Z]/.test(texto) && /\d/.test(texto)) return texto
  }
}

/** Antes de crear la cuenta: la base también lo impide, pero ya con la cuenta creada. */
export function revisarRolesPedidos(esDireccionDeRed: boolean, pedidas: readonly MembresiaPedida[]): void {
  if (!esDireccionDeRed && pedidas.some((m) => ROLES_RESERVADOS.includes(m.rol))) {
    throw new ErrorSolicitud('Dirección, Administración y Administrador de la app solo los asigna Dirección.', 403)
  }
}

type ErrorBase = { code?: string; message?: string }
/** Lo mínimo del cliente de Supabase que se usa aquí (supabase-js o el de demostración). */
type Resultado = PromiseLike<{ data: unknown; error: ErrorBase | null }>
export interface ClienteRpc {
  rpc(funcion: string, args?: Record<string, unknown>): Resultado
}
export interface ClientePersonas {
  from(tabla: string): {
    insert(filas: Record<string, unknown>[]): Resultado
    update(valores: Record<string, unknown>): { eq(columna: string, valor: string): { select(columnas: string): Resultado } }
  }
}

const SIN_PERMISO = 'No puedes hacer ese cambio en esta cuenta.'
const NO_SE_PUDO = 'No se pudo completar. Inténtalo de nuevo.'

/**
 * Convierte un error de la base en la respuesta para la persona. Los mensajes propios (en español)
 * se muestran tal cual; los que escribe PostgreSQL en inglés se cambian por uno en español.
 * Para el registro quedan en `cause` el código y el mensaje, sin los detalles (pueden traer datos de la persona).
 */
export function errorDeBase(error: ErrorBase): ErrorSolicitud {
  const mensaje = error.message ?? ''
  const opciones = { cause: { code: error.code, message: error.message } }
  switch (error.code) {
    case '42501':
      return new ErrorSolicitud(mensaje === '' || /row-level security|permission denied/i.test(mensaje) ? SIN_PERMISO : mensaje, 403, opciones)
    case 'MU010': // versión anterior de la app
    case 'MU011': // los roles cambiaron desde que se abrió la pantalla
      return new ErrorSolicitud(mensaje, 409, opciones)
    case 'MU012': // la persona aún tiene contraseña temporal; 422 para que la pantalla conserve lo escrito
      return new ErrorSolicitud(mensaje, 422, opciones)
    case '22023':
      return new ErrorSolicitud(mensaje, 400, opciones)
    case '22P02':
    case '23503':
    case '23514':
      return new ErrorSolicitud('Hay un rol o un centro que no es válido.', 400, opciones)
    default:
      return new ErrorSolicitud(NO_SE_PUDO, 500, opciones)
  }
}

/**
 * Pregunta de sí o no a la base, con el cliente DE QUIEN LLAMA. Sin error, solo `true` es «sí»; sin
 * permiso para preguntar (42501) es «no». Cualquier otro error, o una llamada que se corta, es que no
 * se pudo preguntar: error 500 con la causa para el registro.
 */
export async function preguntarALaBase(cliente: ClienteRpc, funcion: string, args?: Record<string, unknown>): Promise<boolean> {
  let causa: unknown
  try {
    const { data, error } = await cliente.rpc(funcion, args)
    if (!error) return data === true
    if (error.code === '42501') return false
    causa = { code: error.code, message: error.message }
  } catch (e) {
    causa = e
  }
  throw new ErrorSolicitud(NO_SE_PUDO, 500, { cause: causa })
}

/** Antes de tocar la cuenta de alguien con la llave de servicio. */
export async function exigirPoderAdministrar(cliente: ClienteRpc, personaId: string): Promise<void> {
  if (!(await preguntarALaBase(cliente, 'puedo_administrar_cuenta', { persona: personaId }))) throw new ErrorSolicitud(SIN_PERMISO, 403)
}

export const SIN_ALTA_DE_CLIENTES =
  'Todavía no se pueden dar cuentas en esta organización. Revisa que el aviso de privacidad esté publicado y que la organización siga activa.'

/** Antes de crear la cuenta de un cliente: la base también lo impide, pero ya con la cuenta creada. */
export async function exigirPoderCrearCliente(cliente: ClienteRpc, organizacionId: string): Promise<void> {
  if (!(await preguntarALaBase(cliente, 'puedo_crear_cliente', { p_org: organizacionId }))) throw new ErrorSolicitud(SIN_ALTA_DE_CLIENTES, 403)
}

/** Lo que se responde cuando la contraseña ya cambió y no se entrega. */
const SIN_ENTREGA = {
  restablecer: {
    no: 'La contraseña de esta cuenta cambió, pero ya no puedes administrarla. Pide a Dirección que le dé una contraseña temporal nueva.',
    sinRespuesta: 'La contraseña cambió, pero no se pudo confirmar tu permiso. Vuelve a tocar «Nueva contraseña temporal».',
    sinMarca: 'La contraseña cambió, pero no se pudo marcar como temporal y no se entregó. Vuelve a tocar «Nueva contraseña temporal».',
  },
  crear: {
    no: 'La cuenta se creó, pero no se pudo entregar su contraseña. Pide a Dirección que le dé una contraseña temporal nueva.',
    sinRespuesta: 'La cuenta se creó, pero no se pudo entregar su contraseña. Búscala en la lista y toca «Nueva contraseña temporal».',
    sinMarca: 'La cuenta se creó, pero no se pudo entregar su contraseña. Búscala en la lista y toca «Nueva contraseña temporal».',
  },
}

/** Lo que se responde si la cuenta de acceso no contestó bien: el cambio pudo hacerse. */
export const CAMBIO_EN_DUDA = {
  restablecer: 'No supimos si la contraseña cambió. La anterior puede ya no servir: vuelve a tocar «Nueva contraseña temporal».',
  crear: 'Quizá la cuenta sí se creó: búscala en la lista antes de repetir.',
}

/** Un error de Auth que no dice si el cambio se hizo: se puede reintentar, es del servidor o no se entiende. */
export function authEnDuda(error: unknown): boolean {
  const { name, status } = error as { name?: string; status?: number }
  return name === 'AuthRetryableFetchError' || name === 'AuthUnknownError' || (status ?? 0) >= 500
}

async function intentarAnular(personaId: string, anular: () => Promise<void>): Promise<void> {
  try {
    await anular()
  } catch (causa) {
    console.error('admin-usuarios: no se pudo anular la contraseña temporal', personaId, causa)
  }
}

/**
 * Marca como temporal la contraseña recién puesta. Si falla, la cuenta ya existe o ya cambió: `anular`
 * intenta poner otra, que no se devuelve, y la respuesta (500) dice qué pasó.
 */
export async function exigirMarcaTemporal(
  personaId: string,
  marcar: () => Promise<void>,
  anular: () => Promise<void>,
  accion: keyof typeof SIN_ENTREGA,
): Promise<void> {
  try {
    await marcar()
  } catch (causa) {
    await intentarAnular(personaId, anular)
    throw new ErrorSolicitud(SIN_ENTREGA[accion].sinMarca, 500, { cause: causa })
  }
}

/**
 * Se llama después de marcar la contraseña como temporal y antes de entregarla: se vuelve a preguntar,
 * y si no se pudo preguntar, una vez más. Con «no» (403) o sin respuesta (500), `anular` pone otra
 * contraseña, que no se devuelve, y sale el error. `alta` son los roles internos de una cuenta recién
 * creada (vacía si es de un cliente):
 * si hay uno reservado se repite la pregunta que permitió crearla, porque `puedo_administrar_cuenta`
 * pide además que Dirección no tenga fecha de fin.
 */
export async function exigirPoderEntregar(
  cliente: ClienteRpc,
  personaId: string,
  anular: () => Promise<void>,
  alta?: readonly MembresiaPedida[],
): Promise<void> {
  const preguntar = alta?.some((m) => ROLES_RESERVADOS.includes(m.rol))
    ? async () =>
        (await preguntarALaBase(cliente, 'es_admin_app')) && (await preguntarALaBase(cliente, 'tengo_rol_de_red', { roles: ['direccion'] }))
    : () => preguntarALaBase(cliente, 'puedo_administrar_cuenta', { persona: personaId })
  let puede = false
  let sinRespuesta: ErrorSolicitud | null = null
  try {
    puede = await preguntar().catch(preguntar)
  } catch (e) {
    sinRespuesta = e as ErrorSolicitud
  }
  if (puede) return
  await intentarAnular(personaId, anular)
  const texto = SIN_ENTREGA[alta ? 'crear' : 'restablecer']
  if (sinRespuesta) throw new ErrorSolicitud(texto.sinRespuesta, 500, { cause: sinRespuesta.cause })
  throw new ErrorSolicitud(texto.no, 403)
}

/**
 * Deja a la persona con los roles pedidos, todo o nada (public.guardar_membresias, 0011). Se llama con
 * el cliente DE QUIEN ADMINISTRA (no con la llave de servicio): así la base decide si puede y la
 * auditoría guarda quién hizo el cambio.
 */
export async function guardarMembresias(
  cliente: ClienteRpc,
  personaId: string,
  pedidas: readonly MembresiaPedida[],
  mostradas: readonly MembresiaPedida[] | null,
): Promise<void> {
  const { error } = await cliente.rpc('guardar_membresias', { persona: personaId, membresias: pedidas, mostradas })
  if (error) throw errorDeBase(error)
}

/** Da a la persona su rol de cliente, también con el cliente de quien administra: la base revisa y audita. */
export async function guardarMembresiaCliente(cliente: ClientePersonas, personaId: string, organizacionId: string, rol: RolCliente): Promise<void> {
  const { error } = await cliente.from('membresias').insert([{ persona_id: personaId, organizacion_id: organizacionId, rol }])
  if (error) throw errorDeBase(error)
}

/**
 * Cambia `activa` (o crea la persona) con el cliente de quien administra, por la misma razón. Al
 * actualizar pide la fila de vuelta: si las reglas por fila la ocultan, la base no da error y no cambia nada.
 */
export async function guardarPersona(
  cliente: ClientePersonas,
  persona: { id: string; nombre?: string; correo?: string; activa: boolean },
  nueva: boolean,
): Promise<void> {
  if (nueva) {
    const { error } = await cliente.from('personas').insert([{ id: persona.id, nombre: persona.nombre, correo: persona.correo, activa: persona.activa }])
    if (error) throw errorDeBase(error)
    return
  }
  const { data, error } = await cliente.from('personas').update({ activa: persona.activa }).eq('id', persona.id).select('id')
  if (error) throw errorDeBase(error)
  if (!Array.isArray(data) || data.length === 0) throw new ErrorSolicitud(SIN_PERMISO, 403)
}
