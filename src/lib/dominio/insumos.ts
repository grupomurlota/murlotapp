/**
 * Productos de la bodega: reconocer un producto por lo que se escribió y llevar su cantidad a una sola unidad.
 * Lógica pura (sirve sin señal). La base hace lo mismo en `clave_insumo`, `insumo_de_nombre`, `base_de_unidad` y
 * `a_unidad_base`: si cambia una, cambia la otra (tests/insumos.test.ts las compara).
 */
import { KG_POR_UNIDAD } from '../routines/calcular'

export type UnidadBase = 'kg' | 'litros' | 'frascos' | 'piezas'

export type EtapaAlimento = 'iniciador' | 'crecimiento' | 'desarrollo' | 'prepostura' | 'postura' | 'reproductora' | 'macho'

/** Un producto del catálogo. Lo opcional falta si la base o la copia del celular son de antes. */
export interface Insumo {
  id: string
  nombre: string
  categoria: string
  unidad_base: string
  etapa_alimento?: EtapaAlimento | null
  unidad_habitual?: string | null
  activo?: boolean
  creado_en?: string
}

/** Otro nombre con que se captura un producto. */
export interface InsumoNombre {
  id: string
  nombre: string
  clave: string
  insumo_id: string
  /** Falso = desligado. */
  activo: boolean
}

/** El texto sin espacios de más, mayúsculas ni acentos. La ñ sí es otra letra. */
export function claveInsumo(texto: string): string {
  return texto
    .normalize('NFC')
    .toLowerCase()
    .replace(/[áàäâãåéèëêíìïîóòöôõúùüû]/g, (letra) => letra.normalize('NFD').charAt(0))
    .replace(/[ \t\n\r\f\v\u00a0]+/g, ' ')
    .replace(/^ | $/g, '')
}

/** Primero el activo, luego el más antiguo. */
function antes(a: Insumo, b: Insumo): number {
  const activos = Number(b.activo ?? true) - Number(a.activo ?? true)
  if (activos !== 0) return activos
  const [x, y] = a.creado_en === b.creado_en ? [a.id, b.id] : [a.creado_en ?? '', b.creado_en ?? '']
  return x < y ? -1 : x > y ? 1 : 0
}

/** El producto que corresponde a lo escrito: primero por su nombre y luego por otro nombre activo. */
export function buscarInsumo<T extends Insumo>(texto: string, insumos: readonly T[], nombres: readonly InsumoNombre[]): T | null {
  const clave = claveInsumo(texto)
  if (clave === '') return null
  const [porNombre] = insumos.filter((i) => claveInsumo(i.nombre) === clave).sort(antes)
  if (porNombre) return porNombre
  const ligado = nombres.find((n) => n.activo && claveInsumo(n.nombre) === clave)
  return insumos.find((i) => i.id === ligado?.insumo_id) ?? null
}

function baseDeUnidad(unidad: string, insumo: Pick<Insumo, 'unidad_base' | 'categoria'> | null): UnidadBase | null {
  // SUPUESTO: 1 litro = 1 kilo, solo en ingredientes (aceite); nunca en gas ni nitrógeno.
  const ingrediente = insumo?.categoria === 'ingrediente'
  if (Object.keys(KG_POR_UNIDAD).includes(unidad)) return ingrediente && insumo.unidad_base === 'litros' ? 'litros' : 'kg'
  if (unidad === 'litros') return ingrediente && insumo.unidad_base === 'kg' ? 'kg' : 'litros'
  if (unidad === 'piezas') return insumo?.categoria === 'vacuna' ? 'frascos' : 'piezas'
  return unidad === 'frascos' ? 'frascos' : null
}

/**
 * La cantidad en la unidad en que se lleva su existencia, a 3 decimales. `insumo` nulo: no está en la lista.
 * Nulo si no se conoce la unidad.
 */
export function enUnidadBase(
  cantidad: number,
  unidad: string,
  insumo: Pick<Insumo, 'unidad_base' | 'categoria'> | null,
): { cantidad: number; base: UnidadBase } | null {
  const base = baseDeUnidad(unidad, insumo)
  if (base === null) return null
  // «1.0005» × 1000 da 1000.4999… en binario: se quita ese ruido para redondear como la base.
  const milesimas = Number((cantidad * (KG_POR_UNIDAD[unidad] ?? 1) * 1000).toPrecision(14))
  return { cantidad: Math.round(milesimas) / 1000, base }
}

const PESO = Object.keys(KG_POR_UNIDAD)
const UNIDADES_DE_BASE: Record<string, readonly string[]> = {
  kg: PESO,
  litros: ['litros', 'kg'],
  frascos: ['frascos'],
  piezas: ['piezas'],
}

/**
 * De las unidades que ofrece la rutina, las que van con el producto. Sin reconocerlo, o si no queda ninguna (una
 * versión de la rutina que todavía no tiene «frascos»), todas.
 */
export function unidadesDe(insumo: Pick<Insumo, 'unidad_base'> | null, opciones: readonly string[]): string[] {
  const suyas = insumo ? opciones.filter((u) => UNIDADES_DE_BASE[insumo.unidad_base]?.includes(u)) : []
  return suyas.length > 0 ? suyas : [...opciones]
}
