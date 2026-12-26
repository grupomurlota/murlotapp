import Dexie, { type EntityTable } from 'dexie'
import type { Bandeja } from '../dominio/avisos'
import type { CambioIncidencia, Incidencia } from '../dominio/incidencias'
import type { CambioEntrega, Entrega, EstadoEntrega } from '../dominio/pedidos'
import type { VisitaCentro } from '../dominio/visitasCentro'
import type { InformeSemanal } from '../mando/informe'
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
 * - `capturas` (versión 2): capturas de rutina hechas en el celular, desde el borrador hasta que el
 *   servidor confirma (y 7 días más, para «ayer» y el historial local). La cola de envío de capturas
 *   vive aquí; la lógica está en `cola.ts` y `sincronizar.ts`.
 * - `fotos`: fotos comprimidas en espera de subir a Storage. Tras subir se borra el blob y queda la ruta.
 * - `cola` (versión 1): envíos genéricos de otros tipos (caja chica, pendientes del centro, entregas de pedidos, visitas al centro y datos revisados), mismo esquema que antes.
 * - `candados` (versión 2): marca «una sola pestaña envía a la vez» cuando no existe navigator.locks.
 * - `anteriores` (versión 2): última captura conocida por (rutina, área o parvada), para comparar con «ayer».
 * - `conteos` (versión 4): el conteo de la bodega que cada persona lleva a medias en cada centro.
 * - `informes` (versión 5): los últimos informes semanales de cada centro, uno por persona (ver `informe.ts`).
 * - `pendientesCentro` (versión 6): lo último descargado de los pendientes de cada centro (ver `pendientesCentro.ts`).
 * - `avisos` (versión 7): la última bandeja de avisos de cada centro, una por persona (ver `avisos.ts`).
 * - `entregas` (versión 8): las entregas por hacer de cada centro, una copia por persona (ver `entregasCentro.ts`).
 * - `visitasCentro` (versión 9): las últimas visitas a cada centro, una copia por persona (ver `visitasCentro.ts`).
 *
 * Nunca guarda contraseñas. SUPUESTO: un movimiento de caja chica capturado sin señal guarda su
 * monto en la `cola` solo hasta que el servidor lo confirma; al enviarse se borra el monto del
 * celular (vive solo en finanzas, CLAUDE.md regla 1).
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
  /** Pendientes del centro y entregas: lo que el servidor no aceptó fue una foto, así que se puede enviar sin ellas. */
  fotoRechazada?: boolean
}

/** Tipo de envío de la cola genérica para la caja chica (RF-CEN-14). */
export const TIPO_CAJA_CHICA = 'caja_chica'

/** Lo que guarda la cola para un movimiento de caja chica. */
export interface PayloadCajaLocal {
  movimiento: {
    id: string
    centro_id: string
    fecha: string
    concepto: string
    categoria: string
    tipo: 'ingreso' | 'gasto'
    /** Se borra al confirmar el servidor. */
    monto: number
  }
  /** Foto del comprobante en la tabla `fotos`. */
  fotoId: string
  /** `auth.uid()` de quien lo capturó: solo se envía con su sesión. */
  autorId: string | null
  enviadoEn?: string
}

/** Un pendiente del centro que se agregó. Su `id` en la cola es el del pendiente. */
export const TIPO_INCIDENCIA = 'incidencia'
/** Un cambio a un pendiente: estado, prioridad, a quién le toca o una nota. Sale después de su pendiente. */
export const TIPO_INCIDENCIA_CAMBIO = 'incidencia_cambio'

/** Una visita al centro (RF-CEN-19). Su `id` en la cola es el de la visita. */
export const TIPO_VISITA = 'visita'
/** La salida de una visita. Sale después de su entrada. */
export const TIPO_VISITA_SALIDA = 'visita_salida'
/** «Está bien así» en un dato por revisar (RF-CEN-07). */
export const TIPO_DATO_REVISADO = 'dato_revisado'

/** Lo que se inserta tal cual, y en qué tabla. */
export const TABLA_DE_REGISTRO = {
  [TIPO_INCIDENCIA]: 'incidencias',
  [TIPO_INCIDENCIA_CAMBIO]: 'incidencias_cambios',
  [TIPO_VISITA]: 'visitas_centro',
  [TIPO_VISITA_SALIDA]: 'visitas_centro_salidas',
  [TIPO_DATO_REVISADO]: 'datos_revisados',
} as const
export type TipoRegistro = keyof typeof TABLA_DE_REGISTRO
export type TablaRegistro = (typeof TABLA_DE_REGISTRO)[TipoRegistro]

/** Lo que guarda la cola para un registro: un pendiente del centro, un cambio, una visita, su salida o un dato revisado. */
export interface PayloadRegistro {
  /** `auth.uid()` de quien lo hizo: solo se envía con su sesión. */
  autorId: string | null
  /** La fila como se inserta en su tabla. */
  fila: Record<string, unknown>
  /** Foto en la tabla `fotos`; sube antes que la fila. */
  fotoId?: string | null
  enviadoEn?: string
}

/** ¿Se inserta tal cual en su tabla? */
export function esRegistro(e: Pick<EnvioCola, 'tipo'>): boolean {
  return e.tipo in TABLA_DE_REGISTRO
}

/** Lo que se registró de una entrega de un pedido: se entregó, cambia de fecha o no va (RF-POR-10). */
export const TIPO_ENTREGA = 'entrega_pedido'

/** Lo que guarda la cola para una entrega. */
export interface PayloadEntrega {
  /** `auth.uid()` de quien la registró: solo se envía con su sesión. */
  autorId: string | null
  /**
   * Lo que recibe `registrar_entrega`. En `fotos`, solo las que ya estaban guardadas; al enviarse, todas. `antes` y
   * `visto_en` son su estado y su último cambio cuando la persona la vio: con ellos la base no deja encimar lo de alguien más.
   */
  p: CambioEntrega & { id: string; pedido_id: string; fecha: string; antes: EstadoEntrega; visto_en: string | null }
  /** Fotos nuevas, en orden: están en la tabla `fotos`, ligadas por `colaId`. Suben antes que la entrega. */
  fotoIds: string[]
  /** Como se veía al registrarla: con ella se dibuja aunque ya no venga en la lista. */
  entrega: Entrega
  enviadoEn?: string
}

/** ¿El envío de la cola es de esta persona? (mismo criterio que `esDe` para capturas). */
export function esDeCola(e: Pick<EnvioCola, 'payload'>, personaId: string | null | undefined): boolean {
  const autor = (e.payload as { autorId?: string | null } | null)?.autorId
  if (personaId === undefined || !autor) return true
  return autor === personaId
}

/** Foto comprimida en el celular, en espera de subir a Storage (bucket privado `evidencias`). */
export interface FotoLocal {
  id: string
  /** Envío de la cola al que pertenece, si ya se ligó a uno. */
  colaId: string | null
  centroId: string
  /**
   * JPEG comprimido (lado mayor 1600 px, ~200 KB). Nulo cuando ya subió a Storage: el blob se libera
   * para no llenar el celular y queda `ruta`.
   */
  blob: Blob | null
  tipoMime: string
  tamanoBytes: number
  /** Fecha y hora en que se tomó (ISO). */
  tomadaEn: string
  /** `personas.id` de quien la tomó. */
  autorId: string | null
  /** Campo de la plantilla al que pertenece (por ejemplo, `foto_frasco`). Versión 2; antes no existía. */
  campoId?: string | null
  /** Ruta en Storage (`centro/AAAA-MM/uuid.jpg`) una vez decidida. */
  ruta: string | null
  estado: 'pendiente' | 'subida' | 'error'
}

/** Estado de una captura en el celular. `borrador` no se envía; `enviada` ya la confirmó el servidor. */
export type EstadoCaptura = 'borrador' | 'pendiente' | 'enviando' | 'error' | 'enviada'

/** Respuesta de la RPC `enviar_captura`. */
export interface ResultadoEnvioCaptura {
  id: string
  resultado: 'creada' | 'sin_cambios' | 'fusionada'
  conflictos: number
}

/**
 * Captura de rutina hecha en el celular (contrato del bloque 2, ver `cola.ts`).
 * El `id` es un UUID v4 creado en el celular: el servidor es idempotente y reenviar nunca duplica.
 */
export interface CapturaLocal {
  id: string
  tareaId: string | null
  centroId: string
  plantillaId: string
  plantillaVersion: number
  plantillaCodigo: string
  /** `AAAA-MM-DD` (fecha de México). */
  fecha: string
  areaId: string | null
  parvadaId: string | null
  datos: Record<string, unknown>
  /** Marca de tiempo ISO por campo (gana el último cambio por campo, RF-CEN-05). */
  camposActualizadosEn: Record<string, string>
  /** Ids locales en la tabla `fotos`. */
  fotoIds: string[]
  /**
   * `auth.uid()` (= `personas.id`) de quien capturó. El motor solo la envía con la sesión de esa
   * persona: en un celular compartido, lo de una persona nunca se manda con la sesión de otra.
   * SUPUESTO: una captura sin autor (guardada antes de este campo) se envía con la sesión activa.
   */
  autorId?: string | null
  /** Hora del celular (ISO). */
  capturadoEn: string
  estado: EstadoCaptura
  intentos: number
  ultimoError?: string
  ultimoIntento?: string
  siguienteIntento?: string
  /** Lo agrega el motor al confirmar el servidor. */
  resultado?: ResultadoEnvioCaptura
  /**
   * Marca ISO de la última vez que el servidor confirmó. Se conserva si después se vuelve a editar: así se
   * sabe qué parte ya llegó. Ya enviada, se limpia a los 7 días.
   */
  enviadaEn?: string
  /**
   * Sube cada vez que la captura se guarda o se encola. Si cambia mientras se envía, el motor no la
   * marca «enviada»: la versión nueva se manda en la siguiente vuelta.
   */
  revision?: number
}

/**
 * ¿La captura es de esta persona? Sin autor (capturas viejas) o sin saber quién es la persona
 * (`undefined`), cuenta como suya.
 */
export function esDe(c: Pick<CapturaLocal, 'autorId'>, personaId: string | null | undefined): boolean {
  if (personaId === undefined || !c.autorId) return true
  return c.autorId === personaId
}

/** Marca de «una sola pestaña envía» con caducidad (si no hay navigator.locks). */
export interface CandadoLocal {
  nombre: string
  dueno: string
  /** Milisegundos desde 1970. */
  caduca: number
}

/** Última captura conocida por (rutina, área o parvada), para comparar con «ayer» sin señal. */
export interface CapturaAnteriorGuardada {
  /** `${plantillaCodigo}|${areaId}|${parvadaId}` */
  clave: string
  fecha: string
  capturadoEn: string
  datos: Record<string, unknown>
}

/** Plantilla guardada en el celular: la fila de `plantillas_rutina` tal cual, de todas las versiones. */
export type PlantillaGuardada = PlantillaRutinaFila

/** Foto de la operación diaria de un centro (bloque 3). La define `operacion.ts`. */
export interface OperacionCentro {
  centroId: string
  sincronizadoEn: string
  [vista: string]: unknown
}

/** Un producto del conteo de la bodega. */
export interface FilaConteo {
  /** Será el `id` de su captura: nace con el borrador, así un doble toque no la duplica. */
  capturaId: string
  producto: string
  /** Como se escribió. Vacía = sin contar (no es un cero). */
  cantidad: string
  unidad: string
  /** Marca ISO de cuando se escribió la cantidad o la unidad: será la hora de su captura. */
  contadoEn: string | null
}

/**
 * Conteo de la bodega a medias. Va aparte de `capturas` para que en Por enviar sea un renglón y no uno por
 * producto. Al enviarlo se vuelve una captura por producto (`encolarConteo`).
 */
export interface ConteoBorrador {
  centroId: string
  /** `auth.uid()` de quien cuenta; vacío si no se sabe. Es parte de la llave: cada persona tiene el suyo. */
  autorId: string
  /** `AAAA-MM-DD` en que se empezó. */
  fecha: string
  creadoEn: string
  /** `AAAA-MM-DD` en que se decidió seguirlo, si es de otro día: ese día ya no se vuelve a preguntar. */
  seguidoEl?: string
  filas: FilaConteo[]
}

/** Copia de un informe semanal, para revisarlo y firmarlo sin señal. */
export interface InformeGuardado {
  centroId: string
  /**
   * `auth.uid()` de quien lo descargó; vacío si no se sabe. Es parte de la llave: no todos los roles ven lo mismo, y
   * en un celular compartido nadie debe leer la copia de otra persona.
   */
  personaId: string
  /** Sábado en que se entrega, `AAAA-MM-DD`. */
  corte: string
  informe: InformeSemanal
  /** Marca de tiempo ISO de cuando se pidió. */
  descargadoEn: string
}

/** Los pendientes de un centro como los tenía el servidor en la última descarga. */
export interface PendientesGuardados {
  centroId: string
  /** Marca de tiempo ISO de cuando empezó la descarga. */
  sincronizadoEn: string
  /** Ids de lo que este celular ya había enviado al empezar: todo eso ya está contado en la descarga. */
  enviadas: string[]
  incidencias: Incidencia[]
  cambios: CambioIncidencia[]
}

/** Copia de la bandeja de avisos de un centro. Es de cada persona: cada rol recibe lo suyo. */
export interface AvisosGuardados {
  centroId: string
  /** `auth.uid()` de quien la descargó. */
  personaId: string
  bandeja: Bandeja
  /** Marca de tiempo ISO de cuando se pidió. */
  descargadoEn: string
  /** Hasta cuándo se vio en este celular (hora de la base). Puede faltar por enviar. */
  vistoLocal: string | null
}

/** Las entregas por hacer de un centro, como las tenía el servidor. Son de cada persona: traen datos de clientes. */
export interface EntregasGuardadas {
  centroId: string
  /** `auth.uid()` de quien las descargó; vacío si no se sabe. */
  personaId: string
  /** Marca de tiempo ISO de cuando empezó la descarga. */
  descargadoEn: string
  /** Ids de los envíos que este celular ya había hecho al empezar: ya vienen contados en esta descarga. */
  enviadas: string[]
  entregas: Entrega[]
}

/** Las últimas visitas a un centro. Son de cada persona: traen nombres. */
export interface VisitasGuardadas {
  centroId: string
  /** `auth.uid()` de quien las descargó; vacío si no se sabe. */
  personaId: string
  /** Marca de tiempo ISO de cuando empezó la descarga. */
  descargadoEn: string
  /** Ids de lo que este celular ya había enviado al empezar: ya viene contado en esta descarga. */
  enviadas: string[]
  visitas: VisitaCentro[]
  /** Los días que pide el MVZ desde otra granja con aves. Nulo: sin definir. */
  diasOtraGranja: number | null
}

/** Cuándo se descargó por última vez el catálogo de un centro. */
export interface SincronizacionCentro {
  centroId: string
  /** Marca de tiempo ISO */
  sincronizadoEn: string
  /** Fecha `AAAA-MM-DD` (México) de la última de las tareas descargadas: el día de la descarga. */
  fechaTareas: string
  /** Lo que ya se había enviado al empezar la descarga (ver `marcasDeEnvio`). Falta en las de una versión anterior. */
  enviadas?: string[]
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
  capturas!: EntityTable<CapturaLocal, 'id'>
  candados!: EntityTable<CandadoLocal, 'nombre'>
  anteriores!: EntityTable<CapturaAnteriorGuardada, 'clave'>
  // Bloque 3: lo de operación diaria de cada centro (vistas de 0007), para verlo sin señal.
  operacion!: EntityTable<OperacionCentro, 'centroId'>
  conteos!: Dexie.Table<ConteoBorrador, [string, string]>
  informes!: Dexie.Table<InformeGuardado, [string, string, string]>
  pendientesCentro!: EntityTable<PendientesGuardados, 'centroId'>
  avisos!: Dexie.Table<AvisosGuardados, [string, string]>
  entregas!: Dexie.Table<EntregasGuardadas, [string, string]>
  visitasCentro!: Dexie.Table<VisitasGuardadas, [string, string]>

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
    // Versión 2 (bloque 2): solo agrega tablas; lo guardado en la versión 1 se conserva tal cual.
    this.version(2).stores({
      capturas: 'id, estado, centroId, plantillaCodigo, fecha, capturadoEn, enviadaEn',
      candados: 'nombre',
      anteriores: 'clave',
    })
    this.version(3).stores({
      operacion: 'centroId',
    })
    // Versión 4: solo agrega una tabla; las capturas y los borradores que ya estaban se conservan.
    this.version(4).stores({
      conteos: '[centroId+autorId]',
    })
    // Versión 5: solo agrega una tabla.
    this.version(5).stores({
      informes: '[centroId+personaId+corte], [centroId+personaId]',
    })
    // Versión 6: solo agrega una tabla; la cola y lo demás se conservan.
    this.version(6).stores({
      pendientesCentro: 'centroId',
    })
    // Versión 7: solo agrega una tabla.
    this.version(7).stores({
      avisos: '[centroId+personaId]',
    })
    // Versión 8: solo agrega una tabla; la cola, las fotos y lo demás se conservan.
    this.version(8).stores({
      entregas: '[centroId+personaId]',
    })
    // Versión 9: solo agrega una tabla.
    this.version(9).stores({
      visitasCentro: '[centroId+personaId]',
    })
  }
}

/** Base única de la app. */
export const db = new BaseMurlotApp()
