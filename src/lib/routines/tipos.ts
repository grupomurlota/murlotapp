/**
 * Tipos del motor de plantillas de rutina (RF-CEN-03, docs/TECNICO-PILOTO.md §6).
 *
 * Una plantilla es una fila de `public.plantillas_rutina` (migración 0004). Las definiciones de
 * campos viven en `routines/campos/R-XX.json`; `scripts/importar-catalogo.ts` las combina con
 * `routines/catalogo.csv` y genera `supabase/migrations/0005_plantillas_fase1.sql` y
 * `src/lib/routines/plantillasFase1.ts`.
 *
 * Este módulo y los demás de `src/lib/routines` (salvo `tareas.ts`) los importa también el script
 * de Node: por eso usan extensiones `.ts` en sus importaciones y no dependen de React ni de Vite.
 */
import type { RolApp } from '../supabase/roles.ts'

/** Códigos de los cinco CIIDENNA (`public.centros.codigo`). */
export const CODIGOS_CENTRO = ['CDMX', 'VER', 'VCZ', 'TET', 'COL'] as const
export type CodigoCentro = (typeof CODIGOS_CENTRO)[number]

/** Módulos de un centro (`public.tipo_modulo`, RF-CEN-01). */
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

/**
 * Áreas de trabajo que no son un módulo de la base: una plantilla con alguna de ellas aplica en
 * cualquier centro (no exige un módulo activo).
 */
export const MODULOS_GENERALES = ['centro', 'bodega', 'logistica', 'administracion', 'abasto'] as const
export type ModuloGeneral = (typeof MODULOS_GENERALES)[number]

export const TIPOS_CAMPO = [
  'entero',
  'decimal',
  'texto',
  'opcion',
  'opciones',
  'fecha',
  'hora',
  'booleano',
  'foto',
  'parvada',
  'area',
  'centro',
  'calculado',
] as const
export type TipoCampo = (typeof TIPOS_CAMPO)[number]

export interface OpcionCampo {
  /** Lo que se guarda (sin acentos ni espacios: `salida_cliente`). */
  valor: string
  /** Lo que ve la persona (`Salida a cliente`). */
  etiqueta: string
}

/** Se cumple si otro campo visible tiene ese valor (o uno de esos valores). */
export interface CondicionVisible {
  campo: string
  igual: string | number | boolean | Array<string | number | boolean>
}

export interface Campo {
  /** Identificador en minúsculas y guiones bajos (`hembras_presentes`). Es la llave en los datos guardados. */
  id: string
  etiqueta: string
  tipo: TipoCampo
  /** Unidad que se muestra junto al número (`aves`, `kg`, `L`, `°C`, `piezas`, `%`). */
  unidad?: string
  /** Límite duro: por debajo es error. Los rangos «razonables» van como validación `rango` con aviso. */
  min?: number
  /** Límite duro: por encima es error. */
  max?: number
  obligatorio?: boolean
  /** Obligatorio solo con esa condición (el motivo: opcional en un conteo, obligatorio al cerrar). */
  obligatorioSi?: CondicionVisible
  /**
   * Para `opcion` (una) y `opciones` (varias).
   * SUPUESTO: se guarda `valor` y se muestra `etiqueta` (TECNICO-PILOTO §6 no fija la forma).
   */
  opciones?: OpcionCampo[]
  /**
   * Solo para `calculado`: función registrada por nombre con sus argumentos (ids de campo o números),
   * por ejemplo `porcentaje(total_huevo, hembras_presentes)`. Nunca se evalúa como código.
   * Ver `FUNCIONES_CALCULO` en `calcular.ts`.
   */
  formula?: string
  /**
   * Solo para `texto`: el nombre se elige de un catálogo o se escribe si no está (`insumos`, los productos de la
   * bodega). Lo que se guarda sigue siendo el nombre. Una app anterior lo ignora y dibuja un cuadro de texto.
   */
  catalogo?: 'insumos'
  /**
   * Solo para `opcion`: propone lo que se eligió en la captura anterior, a la vista y editable. Nunca en cantidades:
   * repetirlas sin contar escondería un problema.
   */
  recordar?: boolean
  /**
   * El dato lo pone la app si lo sabe (`valoresApp` de `FormularioCaptura`) y entonces no se pregunta. Si no lo sabe, o
   * en una app anterior, se pregunta como cualquier otro.
   */
  llenaLaApp?: true
  /** Solo para `booleano`: con «No» no se puede enviar (una firma). */
  debeSerSi?: true
  /** Bloque de captura (un paso por pantalla: `Aves`, `Mortalidad`, `Alimento`, ...). */
  paso?: string
  /** Texto corto de ayuda debajo del campo. */
  ayuda?: string
  /** El campo solo se muestra (y solo se exige) con esa condición. */
  visibleSi?: CondicionVisible
  /** Si el dato no se guarda en la captura general sino en otra tabla (por ejemplo, montos en finanzas). */
  destino?: string
}

export const TIPOS_FRECUENCIA = ['diaria', 'semanal', 'por_evento', 'calendario', 'trimestral'] as const
export type TipoFrecuencia = (typeof TIPOS_FRECUENCIA)[number]

export interface Frecuencia {
  tipo: TipoFrecuencia
  /** Para `semanal`: días de la semana, 0 = domingo … 6 = sábado (igual que `plan_semanal.dia_semana`). */
  dias?: number[]
  /** Cuándo se captura: texto libre, o `HH:MM` si hay una hora sugerida (se muestra en Hoy). */
  momento?: string
  /** Aclaración para quien mantiene la plantilla (no se muestra en la captura). */
  nota?: string
}

export type Severidad = 'error' | 'aviso'

/**
 * Referencia a un dato que no captura la persona sino que da la app (por ejemplo, las aves presentes
 * de la parvada o el último kilometraje del vehículo): `contexto.aves_presentes`.
 * Si la app no lo da, la validación no se evalúa.
 */
export const PREFIJO_CONTEXTO = 'contexto.'
/** El día de la captura: la única referencia que es una fecha y no un número. */
export const CONTEXTO_FECHA = 'contexto.fecha'

interface ValidacionBase {
  /** Mensaje para la persona (español de México, de «tú»). Si falta se arma uno genérico. */
  mensaje?: string
}

/** La suma de `campos` debe ser igual a `total`. */
export interface ValidacionSumaIgual extends ValidacionBase {
  tipo: 'suma_igual'
  campos: string[]
  total: string
  severidad?: Severidad
}

/**
 * `campo` no puede ser mayor que `otro` (cualquiera de los dos puede ser `contexto.*`). También compara dos
 * fechas (campos de fecha o `contexto.fecha`, el día de la captura); entonces el mensaje es obligatorio.
 */
export interface ValidacionNoMayorQue extends ValidacionBase {
  tipo: 'no_mayor_que'
  campo: string
  otro: string
  severidad?: Severidad
  /** La regla se revisa solo con esa condición. */
  si?: CondicionVisible
}

/** Aviso si todos estos campos son idénticos a la captura de ayer (RF-CEN-07). Siempre es aviso. */
export interface ValidacionRepiteAyer extends ValidacionBase {
  tipo: 'repite_ayer'
  campos: string[]
}

/** Rango razonable de un campo (por lo general, aviso). */
export interface ValidacionRango extends ValidacionBase {
  tipo: 'rango'
  campo: string
  min?: number
  max?: number
  severidad: Severidad
  /** La regla se revisa solo con esa condición. */
  si?: CondicionVisible
}

/**
 * Alerta por umbral del MVZ (postura, mortalidad, merma, ...). No se evalúa al capturar:
 * la evalúa el bloque 4 con los umbrales editables en Administración.
 */
export interface ValidacionUmbral extends ValidacionBase {
  tipo: 'umbral'
  indicador: string
  /** Campo de la captura que alimenta el indicador, si aplica. */
  campo?: string
}

export type Validacion =
  | ValidacionSumaIgual
  | ValidacionNoMayorQue
  | ValidacionRepiteAyer
  | ValidacionRango
  | ValidacionUmbral

export const TIPOS_VALIDACION = ['suma_igual', 'no_mayor_que', 'repite_ayer', 'rango', 'umbral'] as const

export type FotoPlantilla = 'no' | 'opcional' | 'obligatoria'
export type PorPlantilla = 'centro' | 'area' | 'parvada'

export interface Plantilla {
  /** `R-01` */
  codigo: string
  /** Entero desde 1. Una versión nueva es una fila nueva; cada captura guarda su versión. */
  version: number
  vigente: boolean
  nombre: string
  /**
   * Módulo(s) donde se hace la rutina, en códigos separados por coma (`crecedora,reproductora`).
   * Si incluye un módulo general (`centro`, `bodega`, ...) aplica en cualquier centro.
   * Ver `modulosDePlantilla` y `etiquetaModulo` en `catalogo.ts`.
   * SUPUESTO: la columna `modulo` (texto) guarda códigos y no el texto del catálogo, para poder
   * saber si el módulo está activo en el centro; la pantalla muestra `etiquetaModulo(modulo)`.
   */
  modulo: string
  /** Centros donde aplica (`VER`, `CDMX`, ...). */
  centros: CodigoCentro[]
  frecuencia: Frecuencia
  /** Texto del catálogo (`Diaria · Cierre del día`). */
  frecuenciaTexto: string | null
  /** Granularidad de la tarea del día: una por centro, por área o por parvada. */
  por: PorPlantilla
  /** Texto del catálogo (`Personal de campo`). */
  quienCaptura: string | null
  rolesCaptura: RolApp[]
  campos: Campo[]
  validaciones: Validacion[]
  foto: FotoPlantilla
  sop: string | null
  indicador: string | null
  fase: number
  /** Si la captura completa no va a la tabla general de capturas (R-17 → `finanzas.movimientos_caja`). */
  destino?: string
}

/** Valor capturado de un campo. Las fotos se guardan como id (o lista de ids) de la foto local. */
export type ValorCampo = string | number | boolean | string[] | null | undefined

export type ValoresCaptura = Record<string, ValorCampo>

export interface ContextoCaptura {
  /** Captura de ayer de la misma tarea (misma plantilla y misma área o parvada), si existe. */
  ayer?: ValoresCaptura
  /** La captura no es de hoy: «ayer» se dice «el día anterior». */
  deOtroDia?: boolean
  /** Día de la captura, `AAAA-MM-DD` (se usa como `contexto.fecha`). */
  fecha?: string
  /** Datos que da la app: `aves_presentes`, `km_anterior`, ... (se usan como `contexto.aves_presentes`). */
  referencias?: Record<string, number | null | undefined>
}

export interface Problema {
  campo: string
  mensaje: string
}

export interface ResultadoCaptura {
  errores: Problema[]
  avisos: Problema[]
  /** Valores de los campos calculados (nulo si faltan datos para calcularlos). */
  calculados: Record<string, number | null>
}

export interface ResultadoPlantilla {
  valida: boolean
  errores: string[]
}
