/**
 * Tipos de los catálogos que se administran en Mando → Administración (RF-ADM-01).
 * Alineados con docs/04 §2 y con la migración 0004 (centros, módulos, áreas, líneas genéticas
 * y plan semanal). Si la migración cambia un nombre de columna, se ajusta aquí y en `datosCatalogos.ts`.
 *
 * Se definen aquí (y no en src/lib/supabase/tipos.ts) para no chocar con el espacio Centros;
 * cuando ambos se estabilicen se pueden unir.
 */

export const TIPOS_MODULO = [
  'planta_alimentos',
  'reproductora',
  'incubacion',
  'crecedora',
  'ponedora',
  'empaque',
  'capacitacion',
  'acopio',
] as const

export type TipoModulo = (typeof TIPOS_MODULO)[number]

export const ETIQUETAS_MODULO: Record<TipoModulo, string> = {
  planta_alimentos: 'Planta de alimentos',
  reproductora: 'Reproductora',
  incubacion: 'Incubación',
  crecedora: 'Crecedora',
  ponedora: 'Ponedora',
  empaque: 'Empaque y embalaje',
  capacitacion: 'Capacitación',
  acopio: 'Acopio',
}

export const TIPOS_AREA = ['caseta', 'corral', 'incubadora', 'nacedora', 'bodega', 'planta', 'otro'] as const

export type TipoArea = (typeof TIPOS_AREA)[number]

export const ETIQUETAS_AREA: Record<TipoArea, string> = {
  caseta: 'Caseta',
  corral: 'Corral',
  incubadora: 'Incubadora',
  nacedora: 'Nacedora',
  bodega: 'Bodega',
  planta: 'Planta',
  otro: 'Otro',
}

/**
 * Días de la semana con el número que guarda `plan_semanal.dia_semana`.
 * SUPUESTO: 0 = domingo … 6 = sábado, igual que `Date.getDay()` de JavaScript y `extract(dow ...)` de PostgreSQL.
 * Se muestran de lunes a domingo, que es como se organiza la semana en los centros.
 */
export const DIAS_SEMANA: readonly { valor: number; nombre: string }[] = [
  { valor: 1, nombre: 'Lunes' },
  { valor: 2, nombre: 'Martes' },
  { valor: 3, nombre: 'Miércoles' },
  { valor: 4, nombre: 'Jueves' },
  { valor: 5, nombre: 'Viernes' },
  { valor: 6, nombre: 'Sábado' },
  { valor: 0, nombre: 'Domingo' },
]

/** Actividades sugeridas para el plan semanal (docs/04 §2). Se puede escribir otra. */
export const ACTIVIDADES_SUGERIDAS = ['Limpieza', 'Vacunación', 'Incubadora', 'Nacedora', 'Informes', 'Recolección'] as const

/** Colores de huevo sugeridos para las líneas genéticas. Se puede escribir otro. */
export const COLORES_HUEVO_SUGERIDOS = ['Blanco', 'Café', 'Rosado', 'Azul', 'Verde'] as const

export interface CentroCatalogo {
  id: string
  codigo: string
  nombre: string
  estado: string | null
  municipio: string | null
  zona_horaria: string
  activo: boolean
  /** Desde qué día el Mando espera rutinas; nula = desde la primera capturada (0010). */
  fecha_arranque: string | null
  /** Qué día se cuenta la bodega (0 domingo … 6 sábado). Falta si la base todavía no lo guarda. */
  dia_conteo?: number
  /** La organización que ve este centro en su portal. Solo la cambia Dirección de red (0041). */
  socio_id: string | null
  archivado_en: string | null
}

export interface ModuloCentro {
  id: string
  centro_id: string
  tipo: TipoModulo
  activo: boolean
}

export interface Area {
  id: string
  centro_id: string
  modulo_id: string | null
  nombre: string
  tipo_area: TipoArea
  capacidad: number | null
  activa: boolean
  archivado_en: string | null
}

export interface DiaPlan {
  centro_id: string
  dia_semana: number
  actividad: string | null
}

export interface LineaGenetica {
  id: string
  nombre: string
  color_huevo: string | null
  origen: string | null
  notas: string | null
}

/** Datos que se capturan en el formulario de área (sin id ni centro). */
export interface DatosArea {
  nombre: string
  tipo_area: TipoArea
  modulo_id: string | null
  capacidad: number | null
  activa: boolean
}

export type DatosLinea = Omit<LineaGenetica, 'id'>

/** `socio_id` va solo si cambió: a quien no es de Dirección, la base le rechaza ese cambio. */
export type DatosCentro = Pick<CentroCatalogo, 'nombre' | 'estado' | 'municipio' | 'activo' | 'fecha_arranque' | 'dia_conteo'> &
  Partial<Pick<CentroCatalogo, 'socio_id'>>

/** Una organización que puede ser el socio de un centro. */
export interface SocioCentro {
  id: string
  nombre: string
  activa: boolean
}

export function esTipoArea(valor: unknown): valor is TipoArea {
  return typeof valor === 'string' && (TIPOS_AREA as readonly string[]).includes(valor)
}
