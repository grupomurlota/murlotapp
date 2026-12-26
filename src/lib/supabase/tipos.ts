import type { RolApp } from './roles'

/**
 * Tipos de las tablas base (docs/04, secciones 1 y 2), alineados con supabase/migrations/0001_base.sql.
 * Si la migración cambia, se ajustan aquí y en `sesion.tsx`.
 */

interface ColumnasComunes {
  id: string
  creado_en: string
  creado_por: string | null
  actualizado_en: string | null
  actualizado_por: string | null
}

export type TipoOrganizacion = 'murlota' | 'productor' | 'empresa' | 'gobierno' | 'fundacion' | 'socio_ciidenna'

/** Las organizaciones de clientes: todas menos Grupo Murlota. */
export type TipoCliente = Exclude<TipoOrganizacion, 'murlota'>

export interface Organizacion extends ColumnasComunes {
  nombre: string
  tipo: TipoOrganizacion
  rfc: string | null
  municipio: string | null
  estado: string | null
  contacto_principal: string | null
  activa: boolean
  archivado_en: string | null
}

/** La persona usa el mismo UUID que `auth.users` (`personas.id = auth.uid()`). */
export interface Persona extends ColumnasComunes {
  nombre: string
  correo: string | null
  celular: string | null
  idioma: string
  preferencias_aviso: Record<string, unknown>
  /** Nunca se borra a una persona: se desactiva (RF-ACC-05). */
  activa: boolean
  aviso_privacidad_aceptado_en: string | null
}

export interface Centro extends ColumnasComunes {
  /** CDMX, VER, VCZ, TET, COL */
  codigo: string
  nombre: string
  estado: string | null
  municipio: string | null
  socio_id: string | null
  responsable_id: string | null
  zona_horaria: string
  activo: boolean
  archivado_en: string | null
}

/** Datos mínimos de un centro que la app guarda para trabajar sin señal. */
export type CentroResumen = Pick<Centro, 'id' | 'codigo' | 'nombre' | 'activo'> & {
  /** Fecha `AAAA-MM-DD` en que empezó a usar la app. Ausente si no se descargó; nula si no está puesta. */
  fecha_arranque?: string | null
  /** Día en que se cuenta la bodega, 0 domingo a 6 sábado. Ausente si la base todavía no lo manda. */
  dia_conteo?: number
}

export interface Membresia extends ColumnasComunes {
  persona_id: string
  rol: RolApp
  /** Nulo en los roles de red: ven todos los centros. */
  centro_id: string | null
  organizacion_id: string | null
  /** Fecha `AAAA-MM-DD` */
  desde: string
  /** Fecha `AAAA-MM-DD` o nulo si no tiene fin */
  hasta: string | null
}

/** Zona horaria de los centros del piloto. La base usa la misma en `public.hoy_mx()`. */
export const ZONA_HORARIA_MEXICO = 'America/Mexico_City'

const formatoFechaMexico = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONA_HORARIA_MEXICO,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/**
 * Fecha de hoy en la Ciudad de México, `AAAA-MM-DD`, sin importar la zona del celular
 * ni la del servidor (UTC). Igual que `public.hoy_mx()` en la base.
 */
export function fechaHoyMexico(fecha: Date = new Date()): string {
  const partes = Object.fromEntries(formatoFechaMexico.formatToParts(fecha).map((p) => [p.type, p.value]))
  return `${partes.year}-${partes.month}-${partes.day}`
}

/** Membresía vigente: `desde <= hoy` y (`hasta` nulo o `hasta >= hoy`), con «hoy» de México. Igual que en la base. */
export function esMembresiaVigente(membresia: Pick<Membresia, 'desde' | 'hasta'>, hoy: string = fechaHoyMexico()): boolean {
  const desde = (membresia.desde ?? '').slice(0, 10)
  const hasta = membresia.hasta ? membresia.hasta.slice(0, 10) : null
  return desde <= hoy && (hasta === null || hasta >= hoy)
}

/* ------------------------------------------------------------------------------------------
 * Bloque 1 · Red de centros y producción (docs/04, secciones 2 y 3; migración 0004).
 * Filas tal como las devuelve Supabase (snake_case). La app las guarda igual en Dexie.
 * ---------------------------------------------------------------------------------------- */

/** Módulos de un centro (RF-CEN-01). */
export type TipoModulo =
  | 'planta_alimentos'
  | 'reproductora'
  | 'incubacion'
  | 'crecedora'
  | 'ponedora'
  | 'empaque'
  | 'capacitacion'
  | 'acopio'

export interface ModuloCentro {
  id: string
  centro_id: string
  tipo: TipoModulo
  activo: boolean
}

/** Casetas, corrales, cuartos de incubación, bodegas. */
export interface Area {
  id: string
  centro_id: string
  modulo_id: string | null
  /** Caseta 1, Corral 5A, Incubadora INC3 */
  nombre: string
  tipo_area: string | null
  capacidad: number | null
  activa: boolean
}

export interface LineaGenetica {
  id: string
  /** Por ejemplo Domi, Tetra, Coral */
  nombre: string
  color_huevo: string | null
}

/** Actividad principal de cada día de la semana por centro (R-20). */
export interface PlanSemanal {
  centro_id: string
  /** 0 = domingo … 6 = sábado (igual que `Date.getDay()` y `extract(dow)` de PostgreSQL). */
  dia_semana: number
  actividad: string
}

export type EtapaParvada = 'iniciacion' | 'crecimiento' | 'desarrollo' | 'prepostura' | 'postura' | 'reproductora'

export interface Parvada {
  id: string
  centro_id: string
  area_id: string | null
  linea_id: string | null
  codigo: string
  lote_origen: string | null
  /** Fecha `AAAA-MM-DD` */
  fecha_nacimiento: string
  hembras_iniciales: number
  machos_iniciales: number
  etapa: EtapaParvada
  /** propia | cliente */
  destino: string | null
  activa: boolean
  creado_en?: string | null
  // Ausentes si la base todavía no las manda.
  /** Fecha `AAAA-MM-DD` desde la que está en la app. Nula en las parvadas de antes de esta columna. */
  fecha_alta?: string | null
  /** Fecha `AAAA-MM-DD` en que salió la última ave y se cerró. */
  cerrada_en?: string | null
  motivo_cierre?: string | null
  /** Parvada de la que se separó. */
  origen_parvada_id?: string | null
}

export type EstadoTareaRutina = 'pendiente' | 'borrador' | 'enviada' | 'revisada' | 'omitida'

/** La rutina que toca un día en un centro (RF-CEN-02). El id coincide con el que calcula el celular. */
export interface TareaRutina {
  id: string
  centro_id: string
  plantilla_id: string
  plantilla_version: number
  /** Fecha `AAAA-MM-DD` */
  fecha: string
  area_id: string | null
  parvada_id: string | null
  estado: EstadoTareaRutina
  motivo_omision: string | null
}

export type FotoPlantilla = 'no' | 'opcional' | 'obligatoria'
export type TipoFrecuencia = 'diaria' | 'semanal' | 'por_evento' | 'calendario' | 'trimestral'

/** Campo de una plantilla tal como viene en `plantillas_rutina.campos` (docs/TECNICO-PILOTO.md §6). */
export interface CampoPlantillaFila {
  id: string
  etiqueta: string
  tipo: string
  unidad?: string
  min?: number
  max?: number
  obligatorio?: boolean
  /** `{ valor, etiqueta }` (formato de `src/lib/routines`); se aceptan también textos sueltos. */
  opciones?: Array<string | { valor: string; etiqueta: string }>
  formula?: string
  paso?: string
  ayuda?: string
}

/** Fila de `plantillas_rutina` (migración 0004). Una versión nueva es una fila nueva. */
export interface PlantillaRutinaFila {
  id: string
  codigo: string
  version: number
  vigente: boolean
  nombre: string
  modulo: string
  /** Códigos de centro donde aplica ('VER', 'CDMX', ...). */
  centros: string[]
  frecuencia: { tipo: TipoFrecuencia; dias?: number[]; momento?: string }
  frecuencia_texto: string | null
  /** Una tarea por centro, por área o por parvada. */
  por: 'centro' | 'area' | 'parvada'
  quien_captura: string | null
  roles_captura: string[]
  campos: CampoPlantillaFila[]
  validaciones: unknown[]
  foto: FotoPlantilla
  sop: string | null
  indicador: string | null
  fase: number
  /** Primer día (`AAAA-MM-DD`) en que se espera la rutina. Vacío o ausente = siempre. */
  esperada_desde?: string | null
  /** Primer día en que se usa esta versión, y la que se usaba antes (0050). Ver `plantillasDelDia`. */
  vigente_desde?: string | null
  anterior_id?: string | null
}

/* ------------------------------------------------------------------------------------------
 * Portal de clientes (docs/04, sección 6; migraciones 0036 y 0037). Las lee el equipo: un cliente no lee
 * tablas, recibe lo suyo de las funciones `portal_*` (`src/features/portal/tiposPortal.ts`).
 * ---------------------------------------------------------------------------------------- */

/** Una sola fila: el interruptor general del portal, el de las próximas vacunas y a dónde llaman los clientes. */
export interface PortalConfig {
  id: true
  abierto: boolean
  vacunas_aprobadas: boolean
  /** 10 números; nulo si no hay. */
  telefono_atencion: string | null
  horario_atencion: string | null
  cambiado_por: string | null
  cambiado_en: string | null
}

/** Partes de su centro que ve un socio. */
export type BloqueCentro = 'aves' | 'postura' | 'incubacion' | 'sanidad' | 'bitacoras'

/** Interruptor de cada organización. Sin renglón, está cerrada. */
export interface ClientePortal extends Omit<ColumnasComunes, 'id'> {
  organizacion_id: string
  abierto: boolean
  bloques_centro: BloqueCentro[]
}

/** Vale la última versión. No se editan ni se borran. */
export interface AvisoPrivacidad {
  version: number
  texto: string
  publicado_en: string
  publicado_por: string | null
}

export interface AceptacionAviso {
  persona_id: string
  version: number
  aceptado_en: string
}

export type PaqueteGranja = 'autoconsumo' | 'microempresarial' | 'miniempresarial' | 'empresarial'
export type EstadoGranja = 'activa' | 'en_riesgo' | 'inactiva'

export interface GranjaCliente extends ColumnasComunes {
  /** No cambia después del alta. */
  organizacion_id: string
  nombre: string
  paquete: PaqueteGranja
  aves_entregadas: number | null
  /** Fecha `AAAA-MM-DD` */
  fecha_entrega: string | null
  /** Fecha `AAAA-MM-DD`. Sin ella no hay edad ni próximas vacunas. */
  fecha_nacimiento_aves: string | null
  /** El centro que la atiende. */
  centro_id: string | null
  municipio: string | null
  estado: string | null
  /** Solo para el equipo: el cliente no lo ve. */
  estado_granja: EstadoGranja
}

export type TipoSeguimiento = 'visita' | 'capacitacion'
export type ModalidadVisita = 'remota' | 'presencial'

export interface SeguimientoGranja extends ColumnasComunes {
  granja_id: string
  tipo: TipoSeguimiento
  /** Fecha `AAAA-MM-DD` */
  fecha: string
  /** Nula en una capacitación. */
  modalidad: ModalidadVisita | null
  tema: string | null
  /** Solo para el equipo, igual que `aves_en_postura`. */
  aves_vivas: number | null
  aves_en_postura: number | null
  /** Las lee el cliente. */
  recomendaciones: string | null
}
