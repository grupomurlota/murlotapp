import type { SupabaseClient } from '@supabase/supabase-js'
import type { RolApp } from '../../lib/supabase/roles'
import type {
  BloqueCentro,
  AvisoPrivacidad as FilaAviso,
  ClientePortal,
  EstadoGranja,
  GranjaCliente,
  Membresia,
  ModalidadVisita,
  Organizacion,
  PaqueteGranja,
  PortalConfig,
  SeguimientoGranja,
  TipoCliente,
  TipoSeguimiento,
} from '../../lib/supabase/tipos'
import { plural } from '../../components/trenteraConteo'
import { leerTodo } from '../../../supabase/functions/_shared/paginas'
import { leerPorGrupos } from '../../lib/leerPorGrupos'
import { siExiste } from '../../lib/offline/operacion'
import { exigirCambio, filas } from '../admin/datosCatalogos'
import { mensajeErrorCatalogo } from '../admin/errores'
import { ROLES_VEN_CASOS } from './datosCasos'
import type { ContactoPortal } from '../portal/tiposPortal'

/**
 * Consultas de Mando → Clientes: organizaciones, granjas, visitas y capacitaciones, y la apertura del portal.
 * Todo va con la sesión de quien entró; quién ve y quién cambia lo decide la base.
 */

export type Cliente = Pick<Organizacion, 'id' | 'nombre' | 'municipio' | 'estado' | 'contacto_principal' | 'activa'> & { tipo: TipoCliente }
export type DatosCliente = Omit<Cliente, 'id'>

export const TIPOS_CLIENTE: Record<TipoCliente, string> = {
  productor: 'Productor',
  socio_ciidenna: 'Socio de CIIDENNA',
  empresa: 'Empresa',
  gobierno: 'Gobierno',
  fundacion: 'Fundación',
}

/** Los datos de su centro que Dirección le puede enseñar a un socio, en el orden en que los ve. */
export const BLOQUES_CENTRO: Record<BloqueCentro, { nombre: string; incluye: string }> = {
  aves: { nombre: 'aves', incluye: 'Aves: hembras, machos y muertas' },
  postura: { nombre: 'postura', incluye: 'Postura' },
  incubacion: { nombre: 'incubación', incluye: 'Incubación: nacimiento' },
  sanidad: { nombre: 'sanidad', incluye: 'Sanidad: vacunas a tiempo y atrasadas' },
  bitacoras: { nombre: 'bitácoras', incluye: 'Bitácoras hechas' },
}

export const PAQUETES: Record<PaqueteGranja, string> = {
  autoconsumo: 'Autoconsumo',
  microempresarial: 'Microempresarial',
  miniempresarial: 'Miniempresarial',
  empresarial: 'Empresarial',
}

export const ESTADOS_GRANJA: Record<EstadoGranja, string> = { activa: 'Activa', en_riesgo: 'En riesgo', inactiva: 'Inactiva' }
export const TIPOS_SEGUIMIENTO: Record<TipoSeguimiento, string> = { visita: 'Visita', capacitacion: 'Capacitación' }
export const MODALIDADES: Record<ModalidadVisita, string> = { presencial: 'Presencial', remota: 'Remota' }

export type Granja = Pick<
  GranjaCliente,
  | 'id'
  | 'organizacion_id'
  | 'nombre'
  | 'paquete'
  | 'aves_entregadas'
  | 'fecha_entrega'
  | 'fecha_nacimiento_aves'
  | 'centro_id'
  | 'municipio'
  | 'estado'
  | 'estado_granja'
>
export type DatosGranja = Omit<Granja, 'id' | 'organizacion_id'>

export type Seguimiento = Pick<
  SeguimientoGranja,
  'id' | 'granja_id' | 'tipo' | 'fecha' | 'modalidad' | 'tema' | 'aves_vivas' | 'aves_en_postura' | 'recomendaciones'
>
export type DatosSeguimiento = Omit<Seguimiento, 'id' | 'granja_id'>

export type AvisoPrivacidad = Pick<FilaAviso, 'version' | 'texto' | 'publicado_en'>
/** Sin renglón, el portal de ese cliente está cerrado. */
type AperturaCliente = Pick<ClientePortal, 'organizacion_id' | 'abierto'> & { bloques_centro: BloqueCentro[] }

export interface DatosClientes {
  clientes: Cliente[]
  /** El último aviso publicado; nulo si todavía no hay ninguno. */
  aviso: AvisoPrivacidad | null
  portalAbierto: boolean
  /** A dónde llaman los clientes. Sin definir si la base es anterior a la app; nulo si todavía no hay teléfono. */
  contacto: ContactoPortal | null | undefined
  /** El MVZ aprobó que los clientes vean las próximas vacunas. */
  vacunasAprobadas: boolean
  aperturas: AperturaCliente[]
}

/** Lo que ofrece la pantalla. SUPUESTO: aquí solo cuentan los roles de toda la red, no los de un centro. */
export function permisosClientes(membresias: readonly Pick<Membresia, 'rol' | 'centro_id'>[]) {
  const tengo = (...roles: RolApp[]) => membresias.some((m) => !m.centro_id && roles.includes(m.rol))
  return {
    /** Organizaciones y granjas. */
    editar: tengo('comercial', 'admin_app'),
    seguimientos: tengo('comercial', 'admin_app', 'mvz'),
    /** Aviso de privacidad, portal, clientes y qué ve cada socio. */
    apertura: tengo('direccion'),
    /** Si los clientes ven sus próximas vacunas. */
    vacunas: tengo('mvz'),
    /** Compras no ve los casos. */
    casos: tengo(...ROLES_VEN_CASOS),
  }
}

export function mensajeErrorClientes(error: unknown): string {
  const e = error as { code?: string; message?: string } | null
  // 22023: la función de la base explica qué falta, en español.
  return e?.code === '22023' && e.message ? e.message : mensajeErrorCatalogo(error)
}

// Lecturas ----------------------------------------------------------------------

const COLUMNAS_CLIENTE = 'id, nombre, tipo, municipio, estado, contacto_principal, activa'
const COLUMNAS_GRANJA =
  'id, organizacion_id, nombre, paquete, aves_entregadas, fecha_entrega, fecha_nacimiento_aves, centro_id, municipio, estado, estado_granja'
const COLUMNAS_SEGUIMIENTO = 'id, granja_id, tipo, fecha, modalidad, tema, aves_vivas, aves_en_postura, recomendaciones'

export async function listarClientes(cliente: SupabaseClient): Promise<Cliente[]> {
  return filas<Cliente>(
    await cliente.from('organizaciones').select(COLUMNAS_CLIENTE).neq('tipo', 'murlota').is('archivado_en', null).order('nombre'),
  )
}

async function ultimoAviso(cliente: SupabaseClient): Promise<AvisoPrivacidad | null> {
  const avisos = filas<AvisoPrivacidad>(
    await cliente.from('avisos_privacidad').select('version, texto, publicado_en').order('version', { ascending: false }).limit(1),
  )
  return avisos[0] ?? null
}

export async function cargarClientes(cliente: SupabaseClient): Promise<DatosClientes> {
  const [clientes, aviso, config, aperturas] = await Promise.all([
    listarClientes(cliente),
    ultimoAviso(cliente),
    cliente.from('portal_config').select('*').then(filas<PortalConfig>),
    cliente.from('clientes_portal').select('organizacion_id, abierto, bloques_centro').then(filas<AperturaCliente>),
  ])
  const telefono = config[0]?.telefono_atencion
  return {
    clientes,
    aviso,
    portalAbierto: config[0]?.abierto ?? false,
    contacto: telefono ? { telefono, horario: config[0]?.horario_atencion ?? null } : telefono === undefined ? undefined : null,
    vacunasAprobadas: config[0]?.vacunas_aprobadas ?? false,
    aperturas,
  }
}

/** En qué va una cuenta de cliente. Vale lo primero que se cumpla, en este orden. */
export type EstadoCuentaCliente = 'desactivada' | 'equipo' | 'vencida' | 'temporal' | 'por_aceptar' | 'lista'

/** Cada renglón de `preparacion_del_portal()`. */
export interface Preparacion {
  organizacion_id: string
  /** Ya hay algo que enseñar en su primera pantalla. */
  inicio: boolean
  documentos: number
  productos: number
  /** `vence_en`: solo la contraseña temporal; nulo si no tiene fecha. */
  cuentas: { persona_id: string; estado: EstadoCuentaCliente; vence_en: string | null }[]
}

/** Qué tiene ya cada cliente. Nulo si la base es anterior a la app: las pantallas siguen sin este dato. */
export const cargarPreparacion = (cliente: SupabaseClient): Promise<Preparacion[] | null> =>
  siExiste(Promise.resolve(cliente.rpc('preparacion_del_portal')).then(filas<Preparacion>), null)

const FALTA_EN_INICIO: Record<TipoCliente, string> = {
  productor: 'registrar su granja',
  empresa: 'un pedido activo',
  gobierno: 'su programa',
  fundacion: 'su programa',
  socio_ciidenna: 'su centro y qué ve de él',
}

/** Lo que le falta a un cliente antes de abrirle el portal, en palabras. Vacío: no le falta nada. */
export function queLeFalta(tipo: TipoCliente, { inicio, documentos, productos, cuentas }: Preparacion): string[] {
  const vencidas = cuentas.filter((c) => c.estado === 'vencida').length
  return [
    cuentas.every((c) => c.estado === 'desactivada' || c.estado === 'equipo') ? 'una cuenta para entrar' : null,
    vencidas > 0 ? `otra contraseña temporal para ${plural(vencidas, 'persona', 'personas')}` : null,
    inicio ? null : FALTA_EN_INICIO[tipo],
    documentos > 0 ? null : 'documentos en su biblioteca',
    productos > 0 ? null : 'productos para pedir',
  ].filter((x) => x !== null)
}

/** Alguien de ese cliente puede entrar en cuanto se le abra, aunque antes cambie su contraseña o acepte el aviso. */
export const puedeEntrar = ({ cuentas }: Preparacion) => cuentas.some((c) => ['temporal', 'por_aceptar', 'lista'].includes(c.estado))

/** Una vacuna del plan, como la ven los clientes. */
export interface VacunaPlan {
  nombre: string
  semana_edad: number
}

/** Lo que el portal enseña del plan: las activas que son para todas las líneas (`portal_mi_granja`, 0037). */
export async function cargarPlanPortal(cliente: SupabaseClient): Promise<VacunaPlan[]> {
  return filas<VacunaPlan>(
    await cliente.from('planes_vacunacion').select('nombre, semana_edad').eq('activo', true).is('linea_id', null).order('semana_edad').order('nombre'),
  )
}

export async function cargarGranjas(cliente: SupabaseClient, organizacionId: string): Promise<{ granjas: Granja[]; seguimientos: Seguimiento[] }> {
  const granjas = await leerTodo<Granja>((de, a) =>
    cliente.from('granjas_cliente').select(COLUMNAS_GRANJA).eq('organizacion_id', organizacionId).order('nombre').order('id').range(de, a),
  )
  const seguimientos = await leerPorGrupos<Seguimiento>(granjas.map((g) => g.id), (ids, de, a) =>
    cliente.from('seguimientos_granja').select(COLUMNAS_SEGUIMIENTO).in('granja_id', ids).order('fecha', { ascending: false }).order('id').range(de, a),
  )
  seguimientos.sort((a, b) => b.fecha.localeCompare(a.fecha))
  return { granjas, seguimientos }
}

// Guardar -----------------------------------------------------------------------

/**
 * Alta (con `alCrear`, lo que ya no cambia después) o cambio de un renglón. El identificador lo pone el
 * formulario: si el primer intento sí se guardó y la respuesta se perdió, volver a guardar no lo repite.
 */
export async function guardar<T>(cliente: SupabaseClient, tabla: string, columnas: string, id: string, datos: object, alCrear: object | null): Promise<T> {
  if (alCrear) {
    const alta = await cliente.from(tabla).insert({ id, ...alCrear, ...datos }).select(columnas)
    if (alta.error?.code !== '23505') return exigirCambio(alta) as T
  }
  return exigirCambio(await cliente.from(tabla).update(datos).eq('id', id).select(columnas)) as T
}

export const guardarCliente = (cliente: SupabaseClient, id: string, datos: DatosCliente, esNuevo: boolean) =>
  guardar<Cliente>(cliente, 'organizaciones', COLUMNAS_CLIENTE, id, datos, esNuevo ? {} : null)

export const guardarGranja = (cliente: SupabaseClient, id: string, organizacionId: string, datos: DatosGranja, esNueva: boolean) =>
  guardar<Granja>(cliente, 'granjas_cliente', COLUMNAS_GRANJA, id, datos, esNueva ? { organizacion_id: organizacionId } : null)

export const guardarSeguimiento = (cliente: SupabaseClient, id: string, granjaId: string, datos: DatosSeguimiento, esNuevo: boolean) =>
  guardar<Seguimiento>(cliente, 'seguimientos_granja', COLUMNAS_SEGUIMIENTO, id, datos, esNuevo ? { granja_id: granjaId } : null)

// Apertura del portal -------------------------------------------------------------

async function llamar(cliente: SupabaseClient, funcion: string, parametros: object): Promise<void> {
  const { error } = await cliente.rpc(funcion, parametros)
  if (error) throw error
}

/** Si ese texto ya es el último publicado (la respuesta anterior se perdió), no crea otra versión. */
export async function publicarAviso(cliente: SupabaseClient, texto: string): Promise<void> {
  if ((await ultimoAviso(cliente))?.texto === texto) return
  await llamar(cliente, 'publicar_aviso_privacidad', { p_texto: texto })
}

export const cambiarPortal = (cliente: SupabaseClient, abrir: boolean) => llamar(cliente, 'cambiar_portal', { p_abrir: abrir })

/** Sin teléfono, la base también quita el horario. */
export const fijarContacto = (cliente: SupabaseClient, telefono: string, horario: string) =>
  llamar(cliente, 'fijar_contacto_portal', { p_telefono: telefono, p_horario: horario })

export const aprobarVacunas = (cliente: SupabaseClient, aprobar: boolean) => llamar(cliente, 'aprobar_vacunas_portal', { p: aprobar })

/** Abre o cierra a un cliente. Con los bloques nulos, la base los deja como están. */
export const abrirCliente = (cliente: SupabaseClient, organizacionId: string, abierto: boolean) =>
  llamar(cliente, 'abrir_cliente', { p_org: organizacionId, p_abierto: abierto, p_bloques: null })

/** Cambia lo que un socio ve de su centro. Si está abierto o cerrado se lee en ese momento, para dejarlo igual. */
export async function guardarBloques(cliente: SupabaseClient, organizacionId: string, bloques: BloqueCentro[]): Promise<void> {
  const actual = filas<{ abierto: boolean }>(await cliente.from('clientes_portal').select('abierto').eq('organizacion_id', organizacionId))
  await llamar(cliente, 'abrir_cliente', { p_org: organizacionId, p_abierto: actual[0]?.abierto ?? false, p_bloques: bloques })
}

// Formularios ---------------------------------------------------------------------

/** Entero de cero en adelante, con o sin comas; nulo si no lo es. */
export function aEntero(texto: string): number | null {
  const limpio = texto.replace(/[\s,]/g, '')
  return /^\d{1,7}$/.test(limpio) ? Number(limpio) : null
}

/** Una fecha a medio escribir llega vacía, como si no la hubieran puesto: el campo sí sabe la diferencia. */
export function fechaMal(formulario: HTMLFormElement, nombre: string): boolean {
  const campo = formulario.elements.namedItem(nombre)
  if (!(campo instanceof HTMLInputElement)) return false
  const { badInput, rangeUnderflow, rangeOverflow } = campo.validity
  return badInput || rangeUnderflow || rangeOverflow
}

const COMUNES = new Set('granja granjas avicola rancho grupo sociedad cooperativa sa cv sc rl spr sapi de del la las el los y'.split(' '))

function palabras(nombre: string): string[] {
  const todas = nombre.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\./g, '').split(/[^a-z0-9]+/).filter(Boolean)
  const propias = todas.filter((p) => !COMUNES.has(p))
  return propias.length > 0 ? propias : todas
}

/** Mismo nombre sin acentos ni palabras comunes, o uno dentro del otro («Granja Los Pinos» y «Pinos, S.A.»). */
export function nombresParecidos<T extends { nombre: string }>(nombre: string, lista: readonly T[]): T[] {
  const igual = (a: string, b: string) => a === b || (a.length >= 4 && b.length >= 4 && a.slice(0, 4) === b.slice(0, 4))
  const nuevas = palabras(nombre)
  return lista.filter((c) => {
    const [corta, larga] = [nuevas, palabras(c.nombre)].sort((a, b) => a.length - b.length)
    return corta.length > 0 && corta.every((p) => larga.some((q) => igual(p, q)))
  })
}
