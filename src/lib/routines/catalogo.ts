/**
 * Lectura del Catálogo de rutinas (`routines/catalogo.csv`) y su combinación con las definiciones de
 * campos (`routines/campos/R-XX.json`). Lógica pura: el script `scripts/importar-catalogo.ts` hace la
 * lectura de archivos y escribe la migración; las pruebas revisan que lo generado siga al día.
 */
import type { RolApp } from '../supabase/roles.ts'
import {
  CODIGOS_CENTRO,
  MODULOS_GENERALES,
  TIPOS_MODULO,
  type Campo,
  type CodigoCentro,
  type FotoPlantilla,
  type Frecuencia,
  type Plantilla,
  type PorPlantilla,
  type TipoModulo,
  type Validacion,
} from './tipos.ts'

/* ------------------------------------------------------------------------------------------
 * CSV
 * ---------------------------------------------------------------------------------------- */

/**
 * Parser de CSV (RFC 4180): comas como separador, comillas dobles para campos con comas o saltos
 * de línea y `""` para una comilla dentro de un campo. Acepta saltos `\n` y `\r\n` y quita el BOM.
 */
export function parsearCsv(texto: string): string[][] {
  const filas: string[][] = []
  let fila: string[] = []
  let campo = ''
  let entreComillas = false
  const t = texto.charCodeAt(0) === 0xfeff ? texto.slice(1) : texto

  for (let i = 0; i < t.length; i++) {
    const ch = t[i]
    if (entreComillas) {
      if (ch === '"') {
        if (t[i + 1] === '"') {
          campo += '"'
          i++
        } else {
          entreComillas = false
        }
      } else {
        campo += ch
      }
      continue
    }
    if (ch === '"') {
      entreComillas = true
    } else if (ch === ',') {
      fila.push(campo)
      campo = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && t[i + 1] === '\n') i++
      fila.push(campo)
      filas.push(fila)
      fila = []
      campo = ''
    } else {
      campo += ch
    }
  }
  if (entreComillas) throw new Error('El CSV tiene una comilla sin cerrar.')
  if (campo !== '' || fila.length > 0) {
    fila.push(campo)
    filas.push(fila)
  }
  // Sin filas vacías (por ejemplo, un salto de línea al final).
  return filas.filter((f) => !(f.length === 1 && f[0].trim() === ''))
}

/** Convierte el CSV en objetos con los encabezados como llaves. */
export function csvAObjetos(texto: string): Array<Record<string, string>> {
  const [encabezados, ...filas] = parsearCsv(texto)
  if (!encabezados) return []
  return filas.map((f, n) => {
    if (f.length !== encabezados.length) {
      throw new Error(`La fila ${n + 2} del CSV tiene ${f.length} columnas y el encabezado ${encabezados.length}.`)
    }
    return Object.fromEntries(encabezados.map((e, i) => [e.trim(), (f[i] ?? '').trim()]))
  })
}

/** Columnas de routines/catalogo.csv que usa el importador. */
export interface FilaCatalogo {
  ID: string
  Rutina: string
  'Módulo': string
  Centros: string
  Frecuencia: string
  'Cuándo': string
  'Quién captura': string
  'Campos (unidad)': string
  'Validaciones y alertas': string
  Foto: string
  SOP: string
  'Indicador que alimenta': string
  'Fuente actual': string
  Fase: string
}

export const COLUMNAS_CATALOGO: Array<keyof FilaCatalogo> = [
  'ID',
  'Rutina',
  'Módulo',
  'Centros',
  'Frecuencia',
  'Cuándo',
  'Quién captura',
  'Campos (unidad)',
  'Validaciones y alertas',
  'Foto',
  'SOP',
  'Indicador que alimenta',
  'Fuente actual',
  'Fase',
]

export function leerCatalogo(texto: string): FilaCatalogo[] {
  const objetos = csvAObjetos(texto)
  if (objetos.length > 0) {
    const faltan = COLUMNAS_CATALOGO.filter((c) => !(c in objetos[0]))
    if (faltan.length > 0) throw new Error(`Al catálogo le faltan columnas: ${faltan.join(', ')}.`)
  }
  return objetos as unknown as FilaCatalogo[]
}

/* ------------------------------------------------------------------------------------------
 * Centros, módulos y foto
 * ---------------------------------------------------------------------------------------- */

/** Nombre del centro en el catálogo → código en la base. */
export const CODIGO_POR_NOMBRE_CENTRO: Record<string, CodigoCentro> = {
  Veranda: 'VER',
  CDMX: 'CDMX',
  Veracruz: 'VCZ',
  Tetela: 'TET',
  Colmena: 'COL',
}

/** Centros del piloto (docs/07 §5). */
export const CENTROS_PILOTO: readonly CodigoCentro[] = ['VER', 'CDMX']

/**
 * «Veranda, Veracruz, Tetela» → ['VER', 'VCZ', 'TET']; «Todos» → los cinco.
 * Se ignora lo que no es un nombre de centro («(y centros con vehículo)»).
 * Orden: el de `CODIGOS_CENTRO`, para que el resultado no dependa de cómo se escribió.
 */
export function centrosDesdeTexto(texto: string): CodigoCentro[] {
  if (/\btodos\b/i.test(texto)) return [...CODIGOS_CENTRO]
  const encontrados = new Set<CodigoCentro>()
  for (const [nombre, codigo] of Object.entries(CODIGO_POR_NOMBRE_CENTRO)) {
    if (new RegExp(`\\b${nombre}\\b`).test(texto)) encontrados.add(codigo)
  }
  return CODIGOS_CENTRO.filter((c) => encontrados.has(c))
}

const MODULO_POR_PALABRA: Array<[RegExp, string]> = [
  [/planta de alimentos/i, 'planta_alimentos'],
  [/reproductora/i, 'reproductora'],
  [/incubaci[oó]n/i, 'incubacion'],
  [/crecedora/i, 'crecedora'],
  [/ponedora/i, 'ponedora'],
  [/empaque/i, 'empaque'],
  [/capacitaci[oó]n/i, 'capacitacion'],
  [/acopio/i, 'acopio'],
  [/bodega/i, 'bodega'],
  [/log[ií]stica/i, 'logistica'],
  [/administraci[oó]n/i, 'administracion'],
  [/abasto/i, 'abasto'],
  [/todas las [aá]reas|centro|insumos del centro/i, 'centro'],
]

/**
 * Texto de la columna «Módulo» → códigos separados por coma (`crecedora,reproductora`).
 * «Todas las áreas», «Centro» y semejantes → `centro` (aplica en cualquier centro).
 */
export function moduloDesdeTexto(texto: string): string {
  const codigos: string[] = []
  for (const parte of texto.split(',')) {
    const encontrado = MODULO_POR_PALABRA.find(([re]) => re.test(parte))
    const codigo = encontrado ? encontrado[1] : 'centro'
    if (!codigos.includes(codigo)) codigos.push(codigo)
  }
  return codigos.join(',')
}

/** `crecedora,reproductora` → los códigos uno por uno. */
export function codigosDeModulo(modulo: string): string[] {
  return modulo
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean)
}

/**
 * Módulos de la base que exige la plantilla para aplicar en un centro.
 * Lista vacía = aplica en cualquier centro (incluye un módulo general como `centro` o `bodega`).
 */
export function modulosDePlantilla(plantilla: Pick<Plantilla, 'modulo'>): TipoModulo[] {
  const codigos = codigosDeModulo(plantilla.modulo)
  if (codigos.length === 0 || codigos.some((c) => (MODULOS_GENERALES as readonly string[]).includes(c))) return []
  return codigos.filter((c): c is TipoModulo => (TIPOS_MODULO as readonly string[]).includes(c))
}

const ETIQUETA_MODULO: Record<string, string> = {
  planta_alimentos: 'Planta de alimentos',
  reproductora: 'Reproductora',
  incubacion: 'Incubación',
  crecedora: 'Crecedora',
  ponedora: 'Ponedora',
  empaque: 'Empaque',
  capacitacion: 'Capacitación',
  acopio: 'Acopio',
  centro: 'Centro',
  bodega: 'Bodega',
  logistica: 'Logística',
  administracion: 'Administración',
  abasto: 'Abasto',
}

/** `crecedora,reproductora` → «Crecedora y reproductora». */
export function etiquetaModulo(modulo: string): string {
  const nombres = codigosDeModulo(modulo).map((c, i) => {
    const e = ETIQUETA_MODULO[c] ?? c
    return i === 0 ? e : e.toLowerCase()
  })
  if (nombres.length <= 1) return nombres[0] ?? ''
  return `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`
}

/** «Obligatoria (frasco con lote)» → obligatoria; «Opcional (...)» → opcional; «No» → no. */
export function fotoDesdeTexto(texto: string): FotoPlantilla {
  const t = texto.trim().toLowerCase()
  if (t.startsWith('obligatoria')) return 'obligatoria'
  if (t.startsWith('opcional')) return 'opcional'
  return 'no'
}

function textoONulo(t: string | undefined): string | null {
  const limpio = (t ?? '').trim()
  return limpio === '' || limpio === '—' ? null : limpio
}

/* ------------------------------------------------------------------------------------------
 * Combinación CSV + JSON
 * ---------------------------------------------------------------------------------------- */

/** Contenido de `routines/campos/R-XX.json`. */
export interface DefinicionCampos {
  codigo: string
  version: number
  vigente?: boolean
  por: PorPlantilla
  frecuencia: Frecuencia
  rolesCaptura: RolApp[]
  campos: Campo[]
  validaciones?: Validacion[]
  /** Si se omite, sale de la columna Foto del catálogo. */
  foto?: FotoPlantilla
  /** Si se omite, sale de la columna Módulo del catálogo (normalizada con `moduloDesdeTexto`). */
  modulo?: string
  destino?: string
  /** Notas para quien mantiene la plantilla (no van a la base). */
  notas?: string[]
  /** Lo que se decidió sin confirmación (rangos inventados, opciones, ...). No va a la base. */
  supuestos?: string[]
}

/** ¿La rutina es de fase 1 y aplica a Veranda o CDMX? */
export function aplicaAlPiloto(fila: FilaCatalogo): boolean {
  return fila.Fase.trim() === '1' && centrosDesdeTexto(fila.Centros).some((c) => CENTROS_PILOTO.includes(c))
}

/** Une los metadatos del catálogo con la definición de campos. */
export function combinarPlantilla(fila: FilaCatalogo, def: DefinicionCampos): Plantilla {
  if (fila.ID.trim() !== def.codigo) throw new Error(`El JSON ${def.codigo} no corresponde a la fila ${fila.ID}.`)
  const frecuenciaTexto = [textoONulo(fila.Frecuencia), textoONulo(fila['Cuándo'])].filter(Boolean).join(' · ')
  const plantilla: Plantilla = {
    codigo: def.codigo,
    version: def.version,
    vigente: def.vigente ?? true,
    nombre: fila.Rutina.trim(),
    modulo: def.modulo ?? moduloDesdeTexto(fila['Módulo']),
    centros: centrosDesdeTexto(fila.Centros),
    frecuencia: def.frecuencia,
    frecuenciaTexto: frecuenciaTexto || null,
    por: def.por,
    quienCaptura: textoONulo(fila['Quién captura']),
    rolesCaptura: def.rolesCaptura,
    campos: def.campos,
    validaciones: def.validaciones ?? [],
    foto: def.foto ?? fotoDesdeTexto(fila.Foto),
    sop: textoONulo(fila.SOP),
    indicador: textoONulo(fila['Indicador que alimenta']),
    fase: Number(fila.Fase),
  }
  if (def.destino) plantilla.destino = def.destino
  return plantilla
}

export interface ResultadoCombinacion {
  plantillas: Plantilla[]
  /** Problemas que impiden generar (falta un JSON, código repetido, ...). */
  errores: string[]
  /** Cosas que conviene revisar pero no impiden generar. */
  avisos: string[]
}

/**
 * Combina todas las rutinas de fase 1 del piloto con sus JSON. Ordenadas por código.
 * No valida la estructura (eso lo hace `validarPlantilla`).
 */
export function combinarCatalogo(filas: FilaCatalogo[], definiciones: DefinicionCampos[]): ResultadoCombinacion {
  const errores: string[] = []
  const avisos: string[] = []
  const porCodigo = new Map<string, DefinicionCampos>()
  for (const d of definiciones) {
    if (porCodigo.has(d.codigo)) errores.push(`Hay dos definiciones de campos para ${d.codigo}.`)
    porCodigo.set(d.codigo, d)
  }
  const aplicables = filas.filter(aplicaAlPiloto)
  const plantillas: Plantilla[] = []
  for (const fila of aplicables) {
    const def = porCodigo.get(fila.ID)
    if (!def) {
      errores.push(`Falta routines/campos/${fila.ID}.json (rutina de fase 1 del piloto).`)
      continue
    }
    plantillas.push(combinarPlantilla(fila, def))
  }
  const codigosAplicables = new Set(aplicables.map((f) => f.ID))
  for (const d of definiciones) {
    if (!codigosAplicables.has(d.codigo)) avisos.push(`${d.codigo}.json existe pero la rutina no es de fase 1 del piloto: no se importa.`)
  }
  plantillas.sort((a, b) => a.codigo.localeCompare(b.codigo, 'es', { numeric: true }))
  return { plantillas, errores, avisos }
}

/* ------------------------------------------------------------------------------------------
 * Fila de la base (snake_case) ↔ Plantilla
 * ---------------------------------------------------------------------------------------- */

/** Columnas de `public.plantillas_rutina` que escribe el importador (en este orden). */
export interface FilaPlantilla {
  codigo: string
  version: number
  vigente: boolean
  nombre: string
  modulo: string
  centros: string[]
  frecuencia: Frecuencia
  frecuencia_texto: string | null
  por: PorPlantilla
  quien_captura: string | null
  roles_captura: string[]
  campos: Campo[]
  validaciones: Validacion[]
  foto: FotoPlantilla
  sop: string | null
  indicador: string | null
  fase: number
}

export function plantillaAFila(p: Plantilla): FilaPlantilla {
  return {
    codigo: p.codigo,
    version: p.version,
    vigente: p.vigente,
    nombre: p.nombre,
    modulo: p.modulo,
    centros: [...p.centros],
    frecuencia: p.frecuencia,
    frecuencia_texto: p.frecuenciaTexto,
    por: p.por,
    quien_captura: p.quienCaptura,
    roles_captura: [...p.rolesCaptura],
    campos: p.campos,
    validaciones: p.validaciones,
    foto: p.foto,
    sop: p.sop,
    indicador: p.indicador,
    fase: p.fase,
  }
}

/**
 * Fila de `plantillas_rutina` tal como llega de Supabase o de la caché del celular → `Plantilla`.
 * El destino de la plantilla (que no tiene columna) se recupera de sus campos.
 */
export function filaAPlantilla(fila: FilaPlantilla): Plantilla {
  const plantilla: Plantilla = {
    codigo: fila.codigo,
    version: fila.version,
    vigente: fila.vigente,
    nombre: fila.nombre,
    modulo: fila.modulo,
    centros: fila.centros as CodigoCentro[],
    frecuencia: fila.frecuencia,
    frecuenciaTexto: fila.frecuencia_texto ?? null,
    por: fila.por,
    quienCaptura: fila.quien_captura ?? null,
    rolesCaptura: fila.roles_captura as RolApp[],
    campos: Array.isArray(fila.campos) ? fila.campos : [],
    validaciones: Array.isArray(fila.validaciones) ? fila.validaciones : [],
    foto: fila.foto,
    sop: fila.sop ?? null,
    indicador: fila.indicador ?? null,
    fase: fila.fase,
  }
  const destino = plantilla.campos.find((c) => c.destino)?.destino
  if (destino) plantilla.destino = destino
  return plantilla
}
