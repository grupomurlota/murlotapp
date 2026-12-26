import { idiomaActual, m, t } from '../idioma/idioma.ts'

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
  aves: m('Aves'),
  insumo: m('Insumos'),
  aminoacido: m('Aminoácidos'),
  empaque: m('Empaque'),
  equipo: m('Equipo'),
  capacitacion: m('Capacitación'),
  huevo: m('Huevo'),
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
const UNIDADES: readonly (readonly [una: string, varias: string])[] = [
  [m('ave'), m('aves')],
  [m('bolsa'), m('bolsas')],
  [m('bulto'), m('bultos')],
  [m('caja'), m('cajas')],
  [m('charola'), m('charolas')],
  [m('costal'), m('costales')],
  [m('frasco'), m('frascos')],
  [m('kilo'), m('kilos')],
  [m('litro'), m('litros')],
  [m('paquete'), m('paquetes')],
  [m('pieza'), m('piezas')],
]
const SINGULAR: Readonly<Record<string, string>> = Object.fromEntries(UNIDADES.map(([una, varias]) => [varias, una]))

/** «sacks of 40 kg». Si hay una palabra que no se conoce, la unidad se queda entera como la escribieron. */
function unidadEnIngles(unidad: string, cantidad: number): string {
  const traducir = (palabra: string, n: number) => {
    const par = UNIDADES.find((p) => p.includes(palabra.toLowerCase()))
    return par && t(par[n === 1 ? 0 : 1])
  }
  const [, palabra = '', numero, medida = ''] = /^\s*(\p{L}+)(?:\s+de\s+([\d.,]+)\s*(\p{L}+))?\s*$/u.exec(unidad) ?? []
  const nombre = traducir(palabra, cantidad)
  if (!nombre || !numero) return nombre ?? unidad
  const contenido = /^(kg|g|l|ml)$/i.test(medida) ? medida : traducir(medida, Number(numero))
  return contenido ? t('{unidad} de {contenido}', { unidad: nombre, contenido: `${numero} ${contenido}` }) : unidad
}

/** La unidad sola, junto a un campo: como la escribió Comercial o, en inglés, traducida si se conoce. */
export const unidadParaLeer = (unidad: string): string => (idiomaActual() === 'en' ? unidadEnIngles(unidad, 2) : unidad)

/** «5 costales de 40 kg», «1 costal de 40 kg» */
export function cantidadConUnidad(cantidad: number, unidad: string): string {
  if (idiomaActual() === 'en') return `${formato.format(cantidad)} ${unidadEnIngles(unidad, cantidad)}`.trim()
  const texto = cantidad === 1 ? unidad.replace(/^\s*(\p{L}+)/u, (p) => SINGULAR[p.trim().toLowerCase()] ?? p) : unidad
  return `${formato.format(cantidad)} ${texto}`.trim()
}

/** «Alimento, Cajas y 2 más» */
export function resumenProductos(nombres: readonly string[]): string {
  // Por uno no vale la pena decir «y 1 más».
  if (nombres.length <= 3) return nombres.join(', ')
  return t('{nombres} y {n} más', { nombres: nombres.slice(0, 2).join(', '), n: nombres.length - 2 })
}

const pesos = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' })
const pesosEnIngles = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'MXN' })

/** «$1.00». En inglés, «MX$1.00»: quien lo lee puede estar en un país con otros pesos o dólares. */
export const enPesos = (monto: number): string => (idiomaActual() === 'en' ? pesosEnIngles : pesos).format(monto)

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
