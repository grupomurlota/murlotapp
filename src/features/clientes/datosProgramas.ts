import type { MouseEvent, RefObject } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { leerTodo } from '../../../supabase/functions/_shared/paginas'
import { ROLES_DE_RED, type RolApp } from '../../lib/supabase/roles'
import type { Membresia } from '../../lib/supabase/tipos'
import { exigirCambio, filas } from '../admin/datosCatalogos'
import type { AvanceDePrograma, MedicionGranjas, TipoDocumentoPrograma } from '../portal/programasPortal'
import { guardar } from './datosClientes'

/** Consultas de Mando → Clientes → Programas (RF-POR-11, RF-MAN-07). Quién ve y quién cambia lo decide la base. */

/** Cada renglón de `avance_programas()`: conteos completos, sin juntar municipios. */
export interface ProgramaEquipo extends AvanceDePrograma {
  organizacion_id: string
}

/** Lo que contesta `seguimiento_de_la_red()`, de todas las granjas de clientes. */
export interface SeguimientoRed {
  granjas_entregadas: number
  granjas_visitadas: number
  visitas: number
  capacitaciones: number
  meses_6: MedicionGranjas | null
  meses_12: MedicionGranjas | null
}

export interface DatosPrograma {
  nombre: string
  convenio: string | null
  inicio: string
  fin: string | null
  estado: AvanceDePrograma['estado']
  meta_granjas: number | null
  meta_aves: number | null
  meta_capacitaciones: number | null
}

/** Solo la clave del padrón: ningún dato de la persona. */
export interface DatosBeneficiario {
  clave: string
  municipio: string
  granja_id: string | null
}
export type Beneficiario = DatosBeneficiario & { id: string; baja_en: string | null }

export interface DatosCapacitacion {
  fecha: string
  tema: string
  municipio: string
  asistentes: number
}
export type Capacitacion = DatosCapacitacion & { id: string }

export interface DatosDocumentoPrograma {
  titulo: string
  tipo: TipoDocumentoPrograma
}
export interface ArchivoPrograma {
  version: number
  archivo: string
}
export type DocumentoPrograma = DatosDocumentoPrograma & ArchivoPrograma & { id: string; publicado_en: string | null; retirado_en: string | null }

export interface GranjaLigable {
  id: string
  organizacion_id: string
  nombre: string
  municipio: string | null
  fecha_entrega: string | null
}

export interface FichaDePrograma {
  /** Nulo si no existe o no se puede ver. */
  programa: ProgramaEquipo | null
  beneficiarios: Beneficiario[]
  capacitaciones: Capacitacion[]
  documentos: DocumentoPrograma[]
  granjas: GranjaLigable[]
}

/** Lo que está abierto en la ficha. Una cosa a la vez: un solo botón amarillo y nada escrito se pierde. */
export interface Edicion {
  /** «beneficiario:<id>», «documento:nuevo»… Nulo: nada. */
  abierto: string | null
  abrir: (clave: string) => (evento: MouseEvent<HTMLButtonElement>) => void
  cerrar: () => void
  /** Se guardó: cierra, lo dice y vuelve a leer. */
  listo: (mensaje: string) => void
  disparador: RefObject<HTMLElement | null>
}

/** Lo mismo que las políticas de la base. Además, para escribir hace falta un aviso de privacidad publicado. */
export function permisosProgramas(membresias: readonly Pick<Membresia, 'rol' | 'centro_id'>[]) {
  const tengo = (...roles: RolApp[]) => membresias.some((m) => !m.centro_id && roles.includes(m.rol))
  return {
    ver: tengo(...ROLES_DE_RED),
    /** Programas y beneficiarios. */
    editar: tengo('comercial', 'admin_app'),
    capacitaciones: tengo('comercial', 'admin_app', 'mvz'),
    documentos: tengo('comercial', 'admin_app', 'direccion'),
  }
}

// Lecturas ----------------------------------------------------------------------

const COLUMNAS_BENEFICIARIO = 'id, clave, municipio, granja_id, baja_en'
const COLUMNAS_CAPACITACION = 'id, fecha, tema, municipio, asistentes'
const COLUMNAS_DOCUMENTO = 'id, titulo, tipo, version, archivo, publicado_en, retirado_en'

async function llamar<T>(cliente: SupabaseClient, funcion: string, parametros?: object): Promise<T | null> {
  const { data, error } = await cliente.rpc(funcion, parametros)
  if (error) throw error
  return data as T | null
}

export async function cargarProgramas(cliente: SupabaseClient): Promise<{ programas: ProgramaEquipo[]; red: SeguimientoRed | null }> {
  const [programas, red] = await Promise.all([
    llamar<ProgramaEquipo[]>(cliente, 'avance_programas', { p_programa: null }),
    llamar<SeguimientoRed>(cliente, 'seguimiento_de_la_red'),
  ])
  return { programas: programas ?? [], red }
}

const listarBeneficiarios = (cliente: SupabaseClient, programaId: string) =>
  leerTodo<Beneficiario>((de, a) => cliente.from('beneficiarios').select(COLUMNAS_BENEFICIARIO).eq('programa_id', programaId).order('id').range(de, a))

export async function cargarPrograma(cliente: SupabaseClient, id: string): Promise<FichaDePrograma> {
  const [programas, beneficiarios, capacitaciones, documentos, granjas] = await Promise.all([
    llamar<ProgramaEquipo[]>(cliente, 'avance_programas', { p_programa: id }),
    listarBeneficiarios(cliente, id),
    leerTodo<Capacitacion>((de, a) =>
      cliente.from('capacitaciones_programa').select(COLUMNAS_CAPACITACION).eq('programa_id', id).order('fecha', { ascending: false }).order('id').range(de, a),
    ),
    cliente.from('documentos_programa').select(COLUMNAS_DOCUMENTO).eq('programa_id', id).order('titulo').then(filas<DocumentoPrograma>),
    leerTodo<GranjaLigable>((de, a) => cliente.from('granjas_cliente').select('id, organizacion_id, nombre, municipio, fecha_entrega').order('id').range(de, a)),
  ])
  return {
    programa: programas?.[0] ?? null,
    beneficiarios: beneficiarios.sort((a, b) => a.clave.localeCompare(b.clave, 'es-MX', { numeric: true })),
    capacitaciones,
    documentos,
    granjas: granjas.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es-MX')),
  }
}

// Guardar -----------------------------------------------------------------------

/** Con `organizacionId` es un alta: después no cambia. */
export const guardarPrograma = (cliente: SupabaseClient, id: string, datos: DatosPrograma, organizacionId: string | null) =>
  guardar<{ id: string }>(cliente, 'programas', 'id', id, datos, organizacionId ? { organizacion_id: organizacionId } : null)

/** Con el código que `mensajeErrorClientes` enseña tal cual. */
const problema = (mensaje: string) => Object.assign(new Error(mensaje), { code: '22023' })
const misma = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

/** Antes de guardar lee los que ya hay: otra persona pudo usar la clave o la granja. */
export async function guardarBeneficiario(cliente: SupabaseClient, programaId: string, id: string, datos: DatosBeneficiario, esNuevo: boolean): Promise<void> {
  const otros = (await listarBeneficiarios(cliente, programaId)).filter((b) => b.id !== id)
  if (otros.some((b) => misma(b.clave, datos.clave))) throw problema(`La clave ${datos.clave} ya está en este programa.`)
  const conGranja = datos.granja_id && otros.find((b) => b.granja_id === datos.granja_id)
  if (conGranja) throw problema(`Esa granja ya está ligada a la clave ${conGranja.clave}.`)
  await guardar(cliente, 'beneficiarios', COLUMNAS_BENEFICIARIO, id, datos, esNuevo ? { programa_id: programaId } : null)
}

export type RenglonBeneficiario = Pick<DatosBeneficiario, 'clave' | 'municipio'>

/**
 * Agrega todos o ninguno. Los que ya están se saltan, así que volver a mandar la lista no repite nada.
 * Dice cuántos agregó.
 */
export async function agregarBeneficiarios(cliente: SupabaseClient, programaId: string, renglones: RenglonBeneficiario[]): Promise<number> {
  const estan = new Set((await listarBeneficiarios(cliente, programaId)).map((b) => b.clave.toLowerCase()))
  const nuevos = renglones.filter((r) => !estan.has(r.clave.toLowerCase()))
  if (nuevos.length === 0) return 0
  const { error } = await cliente.from('beneficiarios').insert(nuevos.map((r) => ({ programa_id: programaId, ...r })))
  if (error?.code === '23505') throw problema('Alguien más agregó una de estas claves al mismo tiempo. Intenta de nuevo.')
  if (error) throw error
  return nuevos.length
}

export async function cambiarBaja(cliente: SupabaseClient, id: string, dar: boolean): Promise<void> {
  exigirCambio(
    await cliente
      .from('beneficiarios')
      .update({ baja_en: dar ? new Date().toISOString() : null })
      .eq('id', id)
      .select('id'),
  )
}

export const guardarCapacitacion = (cliente: SupabaseClient, programaId: string, id: string, datos: DatosCapacitacion, esNueva: boolean) =>
  guardar<Capacitacion>(cliente, 'capacitaciones_programa', COLUMNAS_CAPACITACION, id, datos, esNueva ? { programa_id: programaId } : null)

/** Sin `archivo`, se queda la versión que tenía. Uno nuevo queda en borrador. */
export const guardarDocumentoPrograma = (
  cliente: SupabaseClient,
  programaId: string,
  id: string,
  datos: DatosDocumentoPrograma,
  archivo: ArchivoPrograma | null,
  esNuevo: boolean,
) => guardar<DocumentoPrograma>(cliente, 'documentos_programa', COLUMNAS_DOCUMENTO, id, { ...datos, ...archivo }, esNuevo ? { programa_id: programaId } : null)

/** La base pone su propia hora en lugar de la que se manda. */
export async function cambiarPublicacionPrograma(
  cliente: SupabaseClient,
  id: string,
  cambio: Partial<Pick<DocumentoPrograma, 'publicado_en' | 'retirado_en'>>,
): Promise<void> {
  exigirCambio(await cliente.from('documentos_programa').update(cambio).eq('id', id).select('id'))
}

// Claves y municipios -------------------------------------------------------------

const CLAVE = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,39}$/
/** Una CURP cabe en la forma de la clave, pero es un dato de la persona. */
const CURP = /^[A-Z]{4}\d{6}[HMX][A-Z]{5}[A-Z\d]\d$/i

export function problemaClave(clave: string): string | null {
  if (clave === '') return 'Escribe la clave.'
  if (CURP.test(clave)) return 'Esa clave parece una CURP. Usa la clave del padrón.'
  if (/[\s@]/.test(clave)) return 'La clave no lleva espacios ni @. No pongas nombres ni correos.'
  if (clave.length > 40) return 'La clave lleva hasta 40 caracteres.'
  return CLAVE.test(clave) ? null : 'La clave solo lleva letras sin acento, números, punto, diagonal y guiones, y empieza con letra o número.'
}

/** Un número o un correo aquí es otra columna del padrón, no un municipio. */
export function problemaMunicipio(municipio: string): string | null {
  if (municipio === '') return 'Escribe el municipio.'
  if (/[\d@]/.test(municipio)) return 'El municipio no lleva números ni @. Deja solo la clave y el municipio.'
  return municipio.length > 80 ? 'El municipio lleva hasta 80 letras.' : null
}

export const MAXIMO_RENGLONES = 500

/**
 * Lo pegado, una persona por renglón: clave y municipio, separados por coma, punto y coma o tabulador (dos columnas de
 * una hoja de cálculo). Los errores dicen el renglón sin repetir lo que traía.
 */
export function leerRenglones(texto: string): { renglones: RenglonBeneficiario[]; errores: string[] } {
  const renglones: RenglonBeneficiario[] = []
  const errores: string[] = []
  const vistas = new Set<string>()
  texto.split(/\r?\n/).forEach((linea, i) => {
    if (linea.trim() === '') return
    const [clave = '', municipio = '', ...sobra] = linea
      .trim()
      .split(/[\t,;]/)
      .map((t) => t.trim())
    // Los títulos de la hoja de cálculo.
    if (renglones.length === 0 && errores.length === 0 && /^clave\b/i.test(clave) && /^municipio$/i.test(municipio)) return
    const mal =
      problemaClave(clave) ??
      problemaMunicipio(municipio) ??
      (sobra.some(Boolean) ? 'Trae más de dos columnas. Deja solo la clave y el municipio.' : vistas.has(clave.toLowerCase()) ? 'Esa clave ya está en otro renglón.' : null)
    vistas.add(clave.toLowerCase())
    if (mal) errores.push(`Renglón ${i + 1}: ${mal}`)
    else renglones.push({ clave, municipio })
  })
  return { renglones, errores }
}
