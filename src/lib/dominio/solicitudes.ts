/** Solicitudes de clientes (RF-POR-06 a RF-POR-08): lo que comparten el portal, el Mando y Centros. */

export type EstadoSolicitud = 'recibida' | 'cotizada' | 'confirmada' | 'programada' | 'entregada' | 'cancelada'

export const NOMBRE_ESTADO_SOLICITUD: Record<EstadoSolicitud, string> = {
  recibida: 'Recibida',
  cotizada: 'Cotizada',
  confirmada: 'Confirmada',
  programada: 'Programada',
  entregada: 'Entregada',
  cancelada: 'Cancelada',
}

export const estaTerminada = (estado: EstadoSolicitud) => estado === 'entregada' || estado === 'cancelada'

export const CATEGORIAS_CATALOGO = {
  aves: 'Aves',
  insumo: 'Insumos',
  aminoacido: 'Aminoácidos',
  empaque: 'Empaque',
  equipo: 'Equipo',
  capacitacion: 'Capacitación',
  huevo: 'Huevo',
} as const
export type CategoriaCatalogo = keyof typeof CATEGORIAS_CATALOGO

/** Lo que lee el cliente en su cotización: la base no acepta otra clave. */
export interface ConceptoCotizacion {
  descripcion: string
  cantidad: number
  unidad: string
  importe: number
}

const formato = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 })

// La unidad la escribe Comercial y puede ser cualquier texto: solo cambian las palabras conocidas.
const SINGULAR: Readonly<Record<string, string>> = {
  aves: 'ave',
  bolsas: 'bolsa',
  bultos: 'bulto',
  cajas: 'caja',
  charolas: 'charola',
  costales: 'costal',
  frascos: 'frasco',
  kilos: 'kilo',
  litros: 'litro',
  paquetes: 'paquete',
  piezas: 'pieza',
}

/** «5 costales de 40 kg», «1 costal de 40 kg» */
export function cantidadConUnidad(cantidad: number, unidad: string): string {
  const texto = cantidad === 1 ? unidad.replace(/^\s*(\p{L}+)/u, (p) => SINGULAR[p.trim().toLowerCase()] ?? p) : unidad
  return `${formato.format(cantidad)} ${texto}`.trim()
}

/** «Alimento, Cajas y 2 más» */
export function resumenProductos(nombres: readonly string[]): string {
  // Por uno no vale la pena decir «y 1 más».
  if (nombres.length <= 3) return nombres.join(', ')
  return `${nombres.slice(0, 2).join(', ')} y ${nombres.length - 2} más`
}

/** Hasta dos decimales, como lo guarda la base. */
export const conDosDecimales = (n: number) => Math.round(n * 100) / 100 === n

export const codigoError = (error: unknown): string | undefined => (error as { code?: string } | null)?.code || undefined

/**
 * Guarda con el identificador que puso la app. El folio sale de él: si choca con otro (23505), intenta con uno
 * nuevo, que se queda en `id` para que un reenvío no duplique.
 */
export async function guardarConFolio<T>(id: { current: string }, crearId: () => string, guardar: (id: string) => Promise<T>): Promise<T> {
  for (let vuelta = 0; ; vuelta++) {
    id.current ||= crearId()
    try {
      return await guardar(id.current)
    } catch (e) {
      if (codigoError(e) !== '23505' || vuelta === 2) throw e
      id.current = ''
    }
  }
}
