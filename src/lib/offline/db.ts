import Dexie, { type EntityTable } from 'dexie'
import type {
  Area,
  CentroResumen,
  LineaGenetica,
  ModuloCentro,
  Parvada,
  PlanSemanal,
  PlantillaRutinaFila,
  TareaRutina,
} from '../supabase/tipos'

/**
 * Base local del celular (IndexedDB con Dexie), docs/TECNICO-PILOTO.md §5.
 *
 * - Cachés de lectura (centros, módulos, áreas, líneas, plan semanal, parvadas, plantillas y tareas):
 *   copia de lo que la persona puede ver, para abrir Centros sin señal. Las filas se guardan igual
 *   que las devuelve Supabase (snake_case).
 * - `cola` y `fotos`: solo el esquema. La lógica de envío con reintentos la pone el bloque 2.
 *
 * Nunca guarda contraseñas ni montos de finanzas.
 */

export type EstadoCola = 'pendiente' | 'enviando' | 'error' | 'enviado'

/** Un envío pendiente. El `id` es el UUID creado en el celular (el servidor es idempotente). */
export interface EnvioCola {
  id: string
  /** Qué se envía, por ejemplo 'captura' o 'movimiento_parvada'. Lo define el bloque 2. */
  tipo: string
  payload: unknown
  intentos: number
  estado: EstadoCola
  ultimoError: string | null
  /** Marca de tiempo ISO del siguiente reintento (espera exponencial). */
  siguienteIntento: string | null
  /** Marca de tiempo ISO de cuando se guardó en el celular. */
  creadoEn: string
}

/** Foto comprimida en el celular, en espera de subir a Storage (bucket privado `evidencias`). */
export interface FotoLocal {
  id: string
  /** Envío de la cola al que pertenece, si ya se ligó a uno. */
  colaId: string | null
  centroId: string
  /** JPEG comprimido (lado mayor 1600 px, ~200 KB). */
  blob: Blob
  tipoMime: string
  tamanoBytes: number
  /** Fecha y hora en que se tomó (ISO). */
  tomadaEn: string
  /** `personas.id` de quien la tomó. */
  autorId: string | null
  /** Ruta en Storage (`centro/AAAA-MM/uuid.jpg`) una vez decidida. */
  ruta: string | null
  estado: 'pendiente' | 'subida' | 'error'
}

/** Plantilla guardada en el celular: la fila de `plantillas_rutina` tal cual (solo las vigentes). */
export type PlantillaGuardada = PlantillaRutinaFila

/** Cuándo se descargó por última vez el catálogo de un centro. */
export interface SincronizacionCentro {
  centroId: string
  /** Marca de tiempo ISO */
  sincronizadoEn: string
  /** Fecha `AAAA-MM-DD` (México) de las tareas descargadas. */
  fechaTareas: string
}

export class BaseMurlotApp extends Dexie {
  centros!: EntityTable<CentroResumen, 'id'>
  modulos!: EntityTable<ModuloCentro, 'id'>
  areas!: EntityTable<Area, 'id'>
  lineas!: EntityTable<LineaGenetica, 'id'>
  planSemanal!: Dexie.Table<PlanSemanal, [string, number]>
  parvadas!: EntityTable<Parvada, 'id'>
  plantillas!: EntityTable<PlantillaGuardada, 'id'>
  tareas!: EntityTable<TareaRutina, 'id'>
  cola!: EntityTable<EnvioCola, 'id'>
  fotos!: EntityTable<FotoLocal, 'id'>
  // SUPUESTO: tabla extra para saber si el centro ya se descargó alguna vez (mensaje «necesitas señal la primera vez»).
  sincronizaciones!: EntityTable<SincronizacionCentro, 'centroId'>

  constructor(nombre = 'murlotapp') {
    super(nombre)
    this.version(1).stores({
      centros: 'id',
      modulos: 'id, centro_id',
      areas: 'id, centro_id',
      lineas: 'id',
      planSemanal: '[centro_id+dia_semana], centro_id',
      parvadas: 'id, centro_id',
      plantillas: 'id, codigo',
      tareas: 'id, centro_id, fecha, [centro_id+fecha]',
      cola: 'id, estado, siguienteIntento, creadoEn',
      fotos: 'id, colaId, estado',
      sincronizaciones: 'centroId',
    })
  }
}

/** Base única de la app. */
export const db = new BaseMurlotApp()
