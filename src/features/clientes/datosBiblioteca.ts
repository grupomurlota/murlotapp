import type { SupabaseClient } from '@supabase/supabase-js'
import type { RolApp } from '../../lib/supabase/roles'
import type { Membresia, TipoCliente } from '../../lib/supabase/tipos'
import { exigirCambio, filas } from '../admin/datosCatalogos'
import { BUCKET_BIBLIOTECA } from '../portal/guardados'
import type { TipoDocumento } from '../portal/tiposPortal'
import { guardar, type PAQUETES } from './datosClientes'

/** Consultas de Mando → Clientes → Biblioteca (RF-POR-03). Quién ve y quién cambia lo decide la base. */

export interface DatosDocumento {
  titulo: string
  resumen: string | null
  tipo: TipoDocumento
  audiencia: TipoCliente[]
  /** Solo filtra a los productores. Vacío: todos los paquetes. */
  paquetes: (keyof typeof PAQUETES)[]
}

/** Una sola fuente por versión; las otras dos van nulas. */
export interface Contenido {
  version: number
  archivo: string | null
  texto: string | null
  enlace: string | null
}

export type DocumentoBiblioteca = DatosDocumento & Contenido & { id: string; publicado_en: string | null; retirado_en: string | null }

const TABLA = 'documentos_biblioteca'
const COLUMNAS = 'id, titulo, resumen, tipo, audiencia, paquetes, version, archivo, texto, enlace, publicado_en, retirado_en'

/** Lo mismo que `puedo_editar_biblioteca()` en la base. */
export function puedeEditarBiblioteca(membresias: readonly Pick<Membresia, 'rol' | 'centro_id'>[]): boolean {
  const editan: RolApp[] = ['direccion', 'mvz', 'comercial', 'admin_app']
  return membresias.some((m) => !m.centro_id && editan.includes(m.rol))
}

export async function listarDocumentos(cliente: SupabaseClient): Promise<DocumentoBiblioteca[]> {
  return filas<DocumentoBiblioteca>(await cliente.from(TABLA).select(COLUMNAS).order('titulo'))
}

/** El máximo de los buckets de PDF. */
const BYTES_MAXIMOS = 10 * 1024 * 1024

export function problemaPdf(pdf: File | null): string | null {
  if (!pdf) return 'Elige el PDF.'
  if (pdf.type !== 'application/pdf' && !/\.pdf$/i.test(pdf.name)) return 'Ese archivo no es un PDF. Elige otro.'
  if (pdf.size === 0) return 'Ese PDF está vacío. Elige otro.'
  return pdf.size > BYTES_MAXIMOS ? 'Ese PDF pesa más de 10 MB. Elige uno más ligero.' : null
}

/**
 * Sube el PDF a la carpeta `id`, en la primera versión libre desde `desde`, y dice cuál fue. Si la ruta ya está ocupada puede ser
 * otro PDF (de otra persona, o de un intento cuya respuesta se perdió): nunca se toma como subido.
 */
export async function subirPdf(cliente: SupabaseClient, id: string, desde: number, pdf: File, bucket = BUCKET_BIBLIOTECA): Promise<number> {
  for (let version = desde; version < desde + 20; version += 1) {
    const { error } = await cliente.storage.from(bucket).upload(rutaPdf(id, version), pdf, { upsert: false, contentType: 'application/pdf' })
    if (!error) return version
    if (String((error as { statusCode?: unknown }).statusCode) !== '409' && !/already exists/i.test(error.message)) throw error
  }
  throw new Error('No se encontró una versión libre para el PDF.')
}

export const rutaPdf = (id: string, version: number) => `${id}/${version}.pdf`

/** Sin `contenido`, la versión y su fuente se quedan como estaban. Uno nuevo queda en borrador. */
export const guardarDocumento = (cliente: SupabaseClient, id: string, datos: DatosDocumento, contenido: Contenido | null, esNuevo: boolean) =>
  guardar<DocumentoBiblioteca>(cliente, TABLA, COLUMNAS, id, { ...datos, ...contenido }, esNuevo ? {} : null)

/** La base pone su propia hora en lugar de la que se manda. */
export async function cambiarPublicacion(
  cliente: SupabaseClient,
  id: string,
  cambio: Partial<Pick<DocumentoBiblioteca, 'publicado_en' | 'retirado_en'>>,
): Promise<DocumentoBiblioteca> {
  return exigirCambio(await cliente.from(TABLA).update(cambio).eq('id', id).select(COLUMNAS)) as DocumentoBiblioteca
}
