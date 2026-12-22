/**
 * Reglas de la administración de cuentas (RF-ACC-05, docs/07 §4). Sin dependencias: lo usan la
 * Edge Function `admin-usuarios` (Deno), su gemelo del modo demostración y las pruebas.
 *
 * - Solo `admin_app` llama a la función (lo revisa la función con la llave de servicio).
 * - Nunca se borra a una persona: se desactiva. Las membresías que se quitan se cierran con `hasta`.
 * - La contraseña temporal la genera el servidor, se muestra una sola vez a quien administra y la
 *   persona debe cambiarla al entrar (`must_change_password`). Nunca se guarda en claro.
 */

export const DOMINIO_USUARIOS = 'equipo.grupomurlota.com'

/** Roles que se pueden dar en el piloto (personal interno; los de cliente llegan con el portal). */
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

/** Igual que public.es_rol_de_red: pueden ir sin centro (toda la red). */
export const ROLES_DE_RED: readonly string[] = ['direccion', 'mvz', 'compras', 'comercial', 'administracion', 'admin_app']

export interface MembresiaPedida {
  rol: RolInterno
  /** Nulo = toda la red (solo roles de red). */
  centro_id: string | null
}

export type SolicitudUsuarios =
  | { accion: 'crear'; usuario: string; nombre: string; membresias: MembresiaPedida[] }
  | { accion: 'membresias'; persona_id: string; membresias: MembresiaPedida[] }
  | { accion: 'desactivar'; persona_id: string }
  | { accion: 'reactivar'; persona_id: string }
  | { accion: 'restablecer'; persona_id: string }

export class ErrorSolicitud extends Error {
  readonly status: number
  constructor(mensaje: string, status = 400) {
    super(mensaje)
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

function validarMembresias(lista: unknown): MembresiaPedida[] {
  if (!Array.isArray(lista) || lista.length === 0) throw new ErrorSolicitud('Elige al menos un rol.')
  const vistas = new Set<string>()
  return lista.map((m) => {
    const rol = (m as { rol?: unknown })?.rol
    const centro = (m as { centro_id?: unknown })?.centro_id ?? null
    if (typeof rol !== 'string' || !(ROLES_INTERNOS as readonly string[]).includes(rol)) throw new ErrorSolicitud('Hay un rol que no existe.')
    if (centro !== null && (typeof centro !== 'string' || !RE_UUID.test(centro))) throw new ErrorSolicitud('Hay un centro que no es válido.')
    if (centro === null && !ROLES_DE_RED.includes(rol)) throw new ErrorSolicitud('Ese rol necesita un centro.')
    const clave = `${rol}|${centro ?? ''}`
    if (vistas.has(clave)) throw new ErrorSolicitud('Hay un rol repetido.')
    vistas.add(clave)
    return { rol: rol as RolInterno, centro_id: centro as string | null }
  })
}

function validarId(valor: unknown): string {
  if (typeof valor !== 'string' || !RE_UUID.test(valor)) throw new ErrorSolicitud('Falta la persona.')
  return valor
}

/** Revisa y normaliza lo que manda la pantalla. Lanza ErrorSolicitud con un mensaje para la persona. */
export function validarSolicitud(cuerpo: unknown): SolicitudUsuarios {
  const c = (cuerpo ?? {}) as Record<string, unknown>
  switch (c.accion) {
    case 'crear': {
      const correo = normalizarUsuario(String(c.usuario ?? ''))
      if (!RE_CORREO.test(correo)) throw new ErrorSolicitud('Escribe un correo o un usuario como maria.veranda.')
      const nombre = String(c.nombre ?? '').trim().replace(/\s+/g, ' ')
      if (nombre.length < 3) throw new ErrorSolicitud('Escribe el nombre completo.')
      return { accion: 'crear', usuario: correo, nombre, membresias: validarMembresias(c.membresias) }
    }
    case 'membresias':
      return { accion: 'membresias', persona_id: validarId(c.persona_id), membresias: validarMembresias(c.membresias) }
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

export interface MembresiaLeida {
  rol: string
  centro_id: string | null
  desde: string
  hasta: string | null
}

const vigente = (m: MembresiaLeida, hoy: string) => m.desde <= hoy && (m.hasta === null || m.hasta >= hoy)

/** ¿Tiene `admin_app` vigente? (filas de membresías de quien llama). */
export function esAdminApp(membresias: readonly MembresiaLeida[], hoy: string): boolean {
  return membresias.some((m) => m.rol === 'admin_app' && vigente(m, hoy))
}

/** Roles que ven la caja chica: solo Dirección de toda la red decide sobre esas cuentas (0001). */
const ROLES_RESERVADOS: readonly string[] = ['direccion', 'administracion']

function esDireccionDeRed(membresias: readonly MembresiaLeida[], hoy: string): boolean {
  return membresias.some((m) => m.rol === 'direccion' && m.centro_id === null && vigente(m, hoy))
}

/** Antes de crear la cuenta: la base también lo impide, pero ya con la cuenta creada. */
export function revisarRolesPedidos(propias: readonly MembresiaLeida[], pedidas: readonly MembresiaPedida[], hoy: string): void {
  if (pedidas.some((m) => ROLES_RESERVADOS.includes(m.rol)) && !esDireccionDeRed(propias, hoy)) {
    throw new ErrorSolicitud('Dirección o Administración solo los asigna Dirección.', 403)
  }
}

/**
 * Quien administra recibe la contraseña temporal: si fuera la de Dirección o Administración, podría
 * entrar con esa cuenta y ver la caja chica. Cuenta cualquier rol que no haya terminado.
 */
export function revisarRestablecer(propias: readonly MembresiaLeida[], deLaPersona: readonly MembresiaLeida[], hoy: string): void {
  const reservada = deLaPersona.some((m) => ROLES_RESERVADOS.includes(m.rol) && (m.hasta === null || m.hasta >= hoy))
  if (reservada && !esDireccionDeRed(propias, hoy)) {
    throw new ErrorSolicitud('La contraseña de Dirección o Administración solo la restablece Dirección.', 403)
  }
}

/** Lo mínimo del cliente de Supabase que usa aplicarMembresias (supabase-js o el de demostración). */
type Resultado = PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>
interface ClienteTablas {
  from(tabla: string): {
    select(columnas: string): { eq(columna: string, valor: string): Resultado }
    update(valores: Record<string, unknown>): { eq(columna: string, valor: string): Resultado }
    insert(filas: Record<string, unknown>[]): Resultado
  }
}

function ayerDe(hoy: string): string {
  const [a, m, d] = hoy.split('-').map(Number)
  return new Date(Date.UTC(a!, m! - 1, d! - 1)).toISOString().slice(0, 10)
}

function revisar(error: { code?: string; message?: string } | null): void {
  if (!error) return
  if (error.code === '42501') {
    throw new ErrorSolicitud('No puedes hacer ese cambio: nadie cambia sus propios roles, y Dirección o Administración solo los asigna Dirección.', 403)
  }
  throw new Error(error.message ?? 'Error de la base')
}

/**
 * Cierra las membresías vigentes que ya no se piden y agrega las nuevas (nunca borra). Se llama con
 * el cliente DE QUIEN ADMINISTRA (no con la llave de servicio): así aplican las reglas por fila
 * de 0001 (nadie toca sus propios roles; Dirección y Administración solo los da Dirección) y la
 * auditoría guarda quién hizo el cambio.
 * SUPUESTO: una membresía dada hoy y quitada hoy (corrección del mismo día) queda con desde y hasta
 * de ayer; las demás terminan ayer.
 */
export async function aplicarMembresias(cliente: ClienteTablas, personaId: string, pedidas: readonly MembresiaPedida[], hoy: string): Promise<void> {
  const r = await cliente.from('membresias').select('id, rol, centro_id, desde, hasta').eq('persona_id', personaId)
  revisar(r.error)
  const ayer = ayerDe(hoy)
  const actuales = ((r.data ?? []) as { id: string; rol: string; centro_id: string | null; desde: string; hasta: string | null }[]).filter(
    (m) => m.hasta === null || String(m.hasta) >= hoy,
  )
  const clave = (m: { rol: string; centro_id: string | null }) => `${m.rol}|${m.centro_id ?? ''}`
  const pedidasPorClave = new Set(pedidas.map(clave))
  const actualesPorClave = new Set(actuales.map(clave))
  for (const m of actuales) {
    if (pedidasPorClave.has(clave(m))) continue
    const cambio = String(m.desde) >= hoy ? { desde: ayer, hasta: ayer } : { hasta: ayer }
    revisar((await cliente.from('membresias').update(cambio).eq('id', m.id)).error)
  }
  const nuevas = pedidas.filter((m) => !actualesPorClave.has(clave(m))).map((m) => ({ persona_id: personaId, rol: m.rol, centro_id: m.centro_id, desde: hoy }))
  if (nuevas.length) revisar((await cliente.from('membresias').insert(nuevas)).error)
}

/** Cambia `activa` (o crea la persona) con el cliente de quien administra, por la misma razón. */
export async function guardarPersona(
  cliente: { from(tabla: string): { insert(f: Record<string, unknown>[]): Resultado; update(v: Record<string, unknown>): { eq(c: string, v: string): Resultado } } },
  persona: { id: string; nombre?: string; correo?: string; activa: boolean },
  nueva: boolean,
): Promise<void> {
  const r = nueva
    ? await cliente.from('personas').insert([{ id: persona.id, nombre: persona.nombre, correo: persona.correo, activa: persona.activa }])
    : await cliente.from('personas').update({ activa: persona.activa }).eq('id', persona.id)
  revisar(r.error)
}
