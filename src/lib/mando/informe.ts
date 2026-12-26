/**
 * El informe semanal en la app (RF-CEN-15). Las cifras las calcula la base (`informe_semanal`, 0030); aquí van sus
 * tipos y lo que la base no sabe: qué rutinas faltaron y qué cambió después de la firma.
 */
import { NOMBRE_MOVIMIENTO } from '../dominio/aves'
import { fechaCorta, sumarDiasFecha } from '../dominio/fechas'
import { rangoDelInforme } from '../dominio/informe'
import { fechaHoyMexico, type CentroResumen } from '../supabase/tipos'
import { idQueCuenta, tareasEsperadas, type CatalogoRed } from './cumplimiento'

/* ------------------------------------------------------------------------------------------
 * Lo que manda la base. Nulo = nadie capturó ese dato; nunca se lee como cero.
 * ---------------------------------------------------------------------------------------- */

export interface ParvadaInforme {
  parvada_id: string
  codigo: string
  etapa: string
  /** Al cerrar el viernes. */
  hembras: number | null
  machos: number | null
  mortalidad: number | null
  mortalidad_anterior: number | null
  salidas: number
  huevo: number | null
  huevo_anterior: number | null
  postura: number | null
  postura_anterior: number | null
  incubable: number | null
  incubable_anterior: number | null
  dias_bitacora: number
  dias_bitacora_anterior: number
}

export interface LaborInforme {
  captura_id: string
  fecha: string
  /** Ya en palabras. */
  tipo: string | null
  producto: string | null
}

export interface ObservacionInforme {
  fecha: string
  codigo: string
  texto: string
}

export interface AreaInforme {
  /** Nulo: «Sin área». */
  area_id: string | null
  nombre: string
  modulo: string | null
  tipo_area: string | null
  parvadas: ParvadaInforme[]
  huevo_area: number | null
  huevo_area_anterior: number | null
  dias_huevo_area: number
  dias_huevo_area_anterior: number
  labores: LaborInforme[]
  observaciones: ObservacionInforme[]
  foto: { ruta: string; fecha: string } | null
}

export interface LoteInforme {
  captura_id: string
  /** Ya en palabras. */
  linea: string | null
  huevos_ingresados: number | null
  fecha_ingreso: string | null
  fecha_nacedora: string | null
  fecha_eclosion: string | null
  nacidos_vivos: number | null
  porcentaje_nacimiento: number | null
  base_nacimiento: 'nacedora' | 'ingresados' | null
  estado: 'cargado' | 'en_nacedora' | 'eclosionado'
}

export interface ProductoInforme {
  /** El id del producto o, si no está en el catálogo, su nombre sin acentos: no cambia aunque se escriba de otro modo. */
  clave: string
  producto: string
  unidad: string
  entradas: number | null
  salidas: number | null
  consumos: number | null
  conteo: number | null
  conteo_fecha: string | null
}

export interface VacunaInforme {
  parvada_id: string
  parvada_codigo: string
  vacuna: string
  nombre: string
  fecha: string
  aves_vacunadas: number | null
  /** La dijeron aplicada, sin registro con foto. */
  declarada: boolean
}

export interface MovimientoInforme {
  captura_id: string
  parvada_id: string | null
  parvada_codigo: string | null
  fecha: string
  tipo: string
  hembras: number | null
  machos: number | null
  aves: number | null
  de_area_id: string | null
  de_area: string | null
  a_area_id: string | null
  a_area: string | null
  parvada_destino_id: string | null
  parvada_destino_codigo: string | null
}

export type ApartadoLogistica = 'acopio' | 'entregas' | 'vehiculos'

/** Llave ausente: el rol no lo ve, y no se menciona. Nula: el centro no lo tiene. */
export interface LogisticaInforme {
  acopio?: {
    recepciones: number
    piezas: number | null
    piezas_anterior: number | null
    por_clase: { clase: 'primera' | 'jumbo' | 'segunda'; piezas: number }[]
    merma_piezas: number | null
    merma_porcentaje: number | null
  } | null
  entregas?: { hechas: number; hechas_anterior: number; con_incidencia: number } | null
  vehiculos?: { salidas: number; km: number | null } | null
}

export interface VacunaPendienteInforme {
  parvada_id: string
  parvada_codigo: string
  vacuna: string
  nombre: string
  fecha_programada: string
  fecha_efectiva: string
  aplazada_motivo: string | null
  estado: 'sin_registro' | 'vencida' | 'proxima'
}

export interface ContenidoInforme {
  version: number
  centro: { id: string; codigo: string; nombre: string }
  corte: string
  desde: string
  hasta: string
  semana_iso: number
  calculado_en: string
  /** Los que tiene el centro: los demás no se mencionan. */
  apartados: ('aves' | 'incubacion' | 'bodega' | 'vacunas' | 'movimientos')[]
  semana: {
    areas: AreaInforme[]
    observaciones_centro: ObservacionInforme[]
    incubacion: LoteInforme[]
    bodega: ProductoInforme[]
    vacunas: VacunaInforme[]
    movimientos: MovimientoInforme[]
    logistica: LogisticaInforme
  }
  /** Cómo está todo al calcular. No se compara con otro informe. */
  al_dia: {
    existencias: { producto: string; unidad: string; existencia: number }[]
    dias_alimento: { existencia_kg: number; consumo_diario_kg: number } | null
    vacunas_pendientes: VacunaPendienteInforme[]
  }
}

export interface FirmaInforme {
  nombre: string | null
  firmado_en: string
  comentario: string | null
  motivo_faltantes: string | null
  rutinas_faltantes: number | null
  /** Capturas de la semana que entraron o cambiaron después de lo que vio quien firmó. */
  llegaron_despues: number
  /** Nulo si se firmó sin copia. */
  contenido: ContenidoInforme | null
}

export interface TareaInforme {
  id: string
  fecha: string
  codigo: string
  estado: string
  motivo_omision: string | null
}

export interface InformeSemanal {
  actual: ContenidoInforme
  firma: FirmaInforme | null
  /** Lo que ya lleva escrito si se envió con «No» en la firma. Las bases anteriores a 0052 no lo mandan. */
  sin_firmar?: { nombre: string | null; comentario: string | null; motivo_faltantes: string | null } | null
  tareas: TareaInforme[]
  /** Desde qué día se esperan rutinas. Nulo: el centro todavía no arranca. */
  arranque: string | null
  oculto: ApartadoLogistica[]
}

/* ------------------------------------------------------------------------------------------
 * Rutinas faltantes
 * ---------------------------------------------------------------------------------------- */

export interface RutinaFaltante {
  tareaId: string
  fecha: string
  codigo: string
  nombre: string
  /** «REP-01, Caseta 1». Nulo si es de todo el centro. */
  lugar: string | null
  /** Por qué no se hizo, en las omitidas. */
  motivo?: string
}

export interface FaltantesSemana {
  faltan: RutinaFaltante[]
  /** No se hicieron y se dijo por qué: no cuentan como faltantes. */
  omitidas: RutinaFaltante[]
  /** Capturadas en este celular, sin llegar todavía. */
  porEnviar: RutinaFaltante[]
  /** La semana no ha terminado: lo que falta de hoy no está en `faltan`. */
  hoySinContar: boolean
}

/** El informe no se cuenta a sí mismo. */
const INFORME = 'R-21'
const ENTREGADAS = new Set(['enviada', 'revisada'])

/**
 * Las rutinas de la semana del informe que no están hechas, con el mismo motor de Hoy y Red.
 *
 * @param tareas las de `informe_semanal`.
 * @param porEnviar ids de tarea (no de captura) de lo que sigue en la cola del celular.
 * @param hoy todavía se puede capturar: ni ese día ni los que siguen cuentan como faltantes.
 *
 * SUPUESTO heredado de Red: las áreas de días pasados son las de hoy.
 */
export function faltantesDeLaSemana(
  catalogo: CatalogoRed,
  centro: CentroResumen,
  corte: string,
  tareas: readonly TareaInforme[],
  arranque: string | null,
  porEnviar: ReadonlySet<string> = new Set(),
  hoy: string = fechaHoyMexico(),
): FaltantesSemana {
  const resultado: FaltantesSemana = { faltan: [], omitidas: [], porEnviar: [], hoySinContar: false }
  if (arranque === null) return resultado
  const enServidor = new Map(tareas.map((t) => [t.id, t]))
  const areas = new Map(catalogo.areas.map((a) => [a.id, a.nombre]))
  const parvadas = new Map(catalogo.parvadas.map((p) => [p.id, p]))
  const estado = (id: string) => enServidor.get(id)?.estado ?? ''
  const { desde, hasta } = rangoDelInforme(corte)
  resultado.hoySinContar = hoy >= desde && hoy >= arranque && hoy <= hasta

  for (let fecha = desde < arranque ? arranque : desde; fecha <= hasta; fecha = sumarDiasFecha(fecha, 1)) {
    for (const t of tareasEsperadas(catalogo, centro, fecha)) {
      if (t.plantilla.codigo === INFORME) continue
      const cual = (cumple: (id: string) => boolean) => {
        const id = idQueCuenta(centro.id, t, cumple)
        return cumple(id) ? id : null
      }
      if (cual((id) => ENTREGADAS.has(estado(id)))) continue
      const parvada = t.parvadaId ? parvadas.get(t.parvadaId) : undefined
      const area = areas.get(t.areaId ?? parvada?.area_id ?? '')
      const renglon: RutinaFaltante = {
        tareaId: t.id,
        fecha,
        codigo: t.plantilla.codigo,
        nombre: t.plantilla.nombre,
        lugar: [parvada?.codigo, area].filter(Boolean).join(', ') || null,
      }
      const omitida = cual((id) => estado(id) === 'omitida')
      if (cual((id) => porEnviar.has(id))) resultado.porEnviar.push(renglon)
      else if (omitida) {
        const motivo = enServidor.get(omitida)?.motivo_omision?.trim()
        resultado.omitidas.push(motivo ? { ...renglon, motivo } : renglon)
      } else if (fecha < hoy) resultado.faltan.push(renglon)
    }
  }
  return resultado
}

/* ------------------------------------------------------------------------------------------
 * Qué cambió después de la firma
 * ---------------------------------------------------------------------------------------- */

export interface DiferenciaInforme {
  /** Dónde, con el nombre de hoy. */
  lugar: string
  dato: string
  /** Nulo: no estaba. */
  antes: number | string | null
  ahora: number | string | null
  /** `%`, `kg`, `km`. */
  unidad?: string
}

/** Una cifra o una fecha del informe: su llave, cómo se lee y su unidad. */
type Cifra<T> = readonly [llave: keyof T, etiqueta: string, unidad?: string]

const ANTERIOR = 'semana anterior'

const CIFRAS_PARVADA: readonly Cifra<ParvadaInforme>[] = [
  ['hembras', 'Hembras'],
  ['machos', 'Machos'],
  ['mortalidad', 'Mortalidad'],
  ['mortalidad_anterior', `Mortalidad, ${ANTERIOR}`],
  ['salidas', 'Salidas de aves'],
  ['huevo', 'Huevo'],
  ['huevo_anterior', `Huevo, ${ANTERIOR}`],
  ['postura', 'Postura', '%'],
  ['postura_anterior', `Postura, ${ANTERIOR}`, '%'],
  ['incubable', 'Huevo incubable', '%'],
  ['incubable_anterior', `Huevo incubable, ${ANTERIOR}`, '%'],
  ['dias_bitacora', 'Días con bitácora'],
  ['dias_bitacora_anterior', `Días con bitácora, ${ANTERIOR}`],
]

const CIFRAS_AREA: readonly Cifra<AreaInforme>[] = [
  ['huevo_area', 'Huevo'],
  ['huevo_area_anterior', `Huevo, ${ANTERIOR}`],
  ['dias_huevo_area', 'Días con registro de huevo'],
  ['dias_huevo_area_anterior', `Días con registro de huevo, ${ANTERIOR}`],
]

const CIFRAS_LOTE: readonly Cifra<LoteInforme>[] = [
  ['huevos_ingresados', 'Huevos cargados'],
  ['fecha_ingreso', 'Fecha de carga'],
  ['fecha_nacedora', 'Paso a la nacedora'],
  ['fecha_eclosion', 'Fecha de nacimiento'],
  ['nacidos_vivos', 'Nacidos vivos'],
  ['porcentaje_nacimiento', 'Nacimiento', '%'],
]

const CIFRAS_PRODUCTO: readonly Cifra<ProductoInforme>[] = [
  ['entradas', 'entradas'],
  ['salidas', 'salidas'],
  ['consumos', 'consumo'],
  ['conteo', 'conteo'],
  ['conteo_fecha', 'fecha del conteo'],
]

const CIFRAS_ACOPIO: readonly Cifra<NonNullable<LogisticaInforme['acopio']>>[] = [
  ['recepciones', 'Recepciones'],
  ['piezas', 'Piezas'],
  ['piezas_anterior', `Piezas, ${ANTERIOR}`],
  ['merma_piezas', 'Merma, piezas'],
  ['merma_porcentaje', 'Merma', '%'],
]
const CIFRAS_ENTREGAS: readonly Cifra<NonNullable<LogisticaInforme['entregas']>>[] = [
  ['hechas', 'Entregas hechas'],
  ['hechas_anterior', `Entregas hechas, ${ANTERIOR}`],
  ['con_incidencia', 'Entregas con incidencia'],
]
const CIFRAS_VEHICULOS: readonly Cifra<NonNullable<LogisticaInforme['vehiculos']>>[] = [
  ['salidas', 'Salidas de vehículo'],
  ['km', 'Recorrido', 'km'],
]
const NOMBRE_CLASE = { primera: 'Primera', jumbo: 'Jumbo', segunda: 'Segunda' }

const ES_FECHA = /^\d{4}-\d{2}-\d{2}$/

function legible(v: unknown): number | string | null {
  if (typeof v === 'string') return ES_FECHA.test(v) ? fechaCorta(v) : v
  return typeof v === 'number' ? v : null
}

/** Las cifras que no son iguales. Si algo no estaba de un lado, sus ceros no son un cambio. */
function cifrasDistintas<T>(lugar: string, cifras: readonly Cifra<T>[], firmado: T | null | undefined, actual: T | null | undefined): DiferenciaInforme[] {
  return cifras.flatMap(([llave, dato, unidad]) => {
    const [a, b] = [firmado?.[llave] ?? null, actual?.[llave] ?? null]
    if (a === b || ((!firmado || !actual) && !a && !b)) return []
    return [{ lugar, dato, antes: legible(a), ahora: legible(b), ...(unidad ? { unidad } : {}) }]
  })
}

/** Empareja por su clave, nunca por posición: primero lo de hoy, en su orden, y al final lo que ya no está. */
function emparejar<T>(firmado: readonly T[], actual: readonly T[], clave: (x: T) => string): [firmado: T | undefined, actual: T | undefined][] {
  const antes = new Map(firmado.map((x) => [clave(x), x]))
  const ahora = new Set(actual.map(clave))
  return [
    ...actual.map((x): [T | undefined, T | undefined] => [antes.get(clave(x)), x]),
    ...firmado.filter((x) => !ahora.has(clave(x))).map((x): [T | undefined, T | undefined] => [x, undefined]),
  ]
}

/** Un hecho completo en un renglón (un movimiento, una limpieza): cambia si se lee distinto. */
function hechosDistintos<T>(firmado: readonly T[], actual: readonly T[], clave: (x: T) => string, lugar: (x: T) => string, dato: (x: T) => string, leer: (x: T) => string): DiferenciaInforme[] {
  return emparejar(firmado, actual, clave).flatMap(([a, b]) => {
    const [antes, ahora] = [a ? leer(a) : null, b ? leer(b) : null]
    const cual = (b ?? a)!
    return antes === ahora ? [] : [{ lugar: lugar(cual), dato: dato(cual), antes, ahora }]
  })
}

const frase = (...partes: (string | null | false | undefined)[]) => partes.filter(Boolean).join(', ')
const aves = (n: number) => (n === 1 ? '1 ave' : `${n} aves`)

function leerMovimiento(m: MovimientoInforme, conAreas: boolean): string {
  const numero = m.hembras !== null && m.machos !== null ? `${m.hembras} hembras y ${m.machos} machos` : m.aves !== null && aves(m.aves)
  const areas = conAreas && [m.de_area && `de ${m.de_area}`, m.a_area && `a ${m.a_area}`].filter(Boolean).join(' ')
  return frase(NOMBRE_MOVIMIENTO[m.tipo] ?? m.tipo, numero, areas, fechaCorta(m.fecha))
}

/**
 * Lo que dice hoy el informe y no decía la copia firmada. Solo los hechos de la semana (`al_dia` cambia solo), y solo
 * cifras y fechas: que un área, una parvada o un producto cambie de nombre, o que la parvada se mueva de área, no
 * cambia lo que se firmó. Por eso todo se empareja por su id. La logística, solo si viene en los dos.
 *
 * Los textos de las observaciones no se comparan: `firma.llegaron_despues` ya dice cuántas capturas llegaron.
 */
export function diferenciasInforme(firmado: ContenidoInforme, actual: ContenidoInforme): DiferenciaInforme[] {
  const [f, a] = [firmado.semana, actual.semana]
  const areasFirmadas = f.areas
  const areasDeHoy = ordenarAreas(a.areas)

  const conArea = (areas: readonly AreaInforme[]) => areas.flatMap((area) => area.parvadas.map((parvada) => ({ parvada, area })))
  const deParvadas = emparejar(conArea(areasFirmadas), conArea(areasDeHoy), (x) => x.parvada.parvada_id).flatMap(([x, y]) => {
    const { parvada, area } = (y ?? x)!
    return cifrasDistintas(frase(parvada.codigo, area.area_id !== null && area.nombre), CIFRAS_PARVADA, x?.parvada, y?.parvada)
  })

  const deAreas = emparejar(areasFirmadas, areasDeHoy, (x) => x.area_id ?? '').flatMap(([x, y]) => {
    const lugar = (y ?? x)!.nombre
    const [fotoAntes, fotoAhora] = [x?.foto ?? null, y?.foto ?? null]
    const otraFoto = fotoAntes?.ruta !== fotoAhora?.ruta
    return [
      ...cifrasDistintas(lugar, CIFRAS_AREA, x, y),
      ...(otraFoto
        ? [{ lugar, dato: 'Foto de limpieza', antes: fotoAntes && fechaCorta(fotoAntes.fecha), ahora: fotoAhora && frase(fechaCorta(fotoAhora.fecha), fotoAntes?.fecha === fotoAhora.fecha && 'otra foto') }]
        : []),
    ]
  })

  const conLabores = (areas: readonly AreaInforme[]) => areas.flatMap((area) => area.labores.map((labor) => ({ labor, area })))
  const [laboresFirmadas, laboresDeHoy] = [conLabores(areasFirmadas), conLabores(areasDeHoy)]
  // El área de una limpieza la escribe quien captura: si se corrigió, eso sí es otro hecho.
  const cambioDeArea = new Set(
    emparejar(laboresFirmadas, laboresDeHoy, (x) => x.labor.captura_id).flatMap(([x, y]) => (x && y && x.area.area_id !== y.area.area_id ? [y.labor.captura_id] : [])),
  )
  const deLabores = hechosDistintos(
    laboresFirmadas,
    laboresDeHoy,
    (x) => x.labor.captura_id,
    (x) => x.area.nombre,
    () => 'Limpieza',
    ({ labor, area }) => frase(labor.tipo ?? 'Sin tipo', labor.producto, cambioDeArea.has(labor.captura_id) && area.nombre, fechaCorta(labor.fecha)),
  )

  const deLotes = emparejar(f.incubacion, a.incubacion, (l) => l.captura_id).flatMap(([x, y]) => {
    const lote = (y ?? x)!
    return cifrasDistintas(frase('Incubación', lote.linea, lote.fecha_ingreso && `carga del ${fechaCorta(lote.fecha_ingreso)}`), CIFRAS_LOTE, x, y)
  })

  const deBodega = emparejar(f.bodega, a.bodega, (p) => `${p.clave}|${p.unidad}`).flatMap(([x, y]) => {
    const { producto, unidad } = (y ?? x)!
    return cifrasDistintas(
      'Bodega',
      CIFRAS_PRODUCTO.map(([llave, dato]): Cifra<ProductoInforme> => [llave, `${producto}, ${dato}`, llave === 'conteo_fecha' ? undefined : unidad]),
      x,
      y,
    )
  })

  const deVacunas = hechosDistintos(
    f.vacunas,
    a.vacunas,
    (v) => `${v.parvada_id}|${v.vacuna}|${v.fecha}`,
    (v) => v.parvada_codigo,
    (v) => `Vacuna ${v.nombre}`,
    (v) => frase(fechaCorta(v.fecha), v.aves_vacunadas !== null && aves(v.aves_vacunadas), v.declarada && 'sin registro con foto'),
  )

  // Igual con los corrales de un movimiento: otro nombre no cambia nada, otro corral sí.
  const otroCorral = new Set(
    emparejar(f.movimientos, a.movimientos, (m) => m.captura_id).flatMap(([x, y]) => (x && y && (x.de_area_id !== y.de_area_id || x.a_area_id !== y.a_area_id) ? [y.captura_id] : [])),
  )
  const deMovimientos = hechosDistintos(
    f.movimientos,
    a.movimientos,
    (m) => m.captura_id,
    (m) => m.parvada_codigo ?? 'Sin parvada',
    () => 'Movimiento',
    (m) => leerMovimiento(m, otroCorral.has(m.captura_id)),
  )

  return [...deParvadas, ...deAreas, ...deLabores, ...deLotes, ...deBodega, ...deVacunas, ...deMovimientos, ...deLogistica(f.logistica, a.logistica)]
}

/** Un apartado que falta en alguno de los dos está oculto para quien lee (o es de una copia sin él): no se menciona. */
function deLogistica(f: LogisticaInforme | undefined, a: LogisticaInforme | undefined): DiferenciaInforme[] {
  if (!f || !a) return []
  const viene = (llave: ApartadoLogistica) => f[llave] !== undefined && a[llave] !== undefined
  const clases = (acopio: LogisticaInforme['acopio']) => acopio?.por_clase ?? []
  return [
    ...(viene('acopio')
      ? [
          ...cifrasDistintas('Acopio', CIFRAS_ACOPIO, f.acopio, a.acopio),
          ...emparejar(clases(f.acopio), clases(a.acopio), (c) => c.clase).flatMap(([x, y]) =>
            cifrasDistintas('Acopio', [['piezas', `${NOMBRE_CLASE[(y ?? x)!.clase]}, piezas`]], x, y),
          ),
        ]
      : []),
    ...(viene('entregas') ? cifrasDistintas('Entregas', CIFRAS_ENTREGAS, f.entregas, a.entregas) : []),
    ...(viene('vehiculos') ? cifrasDistintas('Vehículos', CIFRAS_VEHICULOS, f.vehiculos, a.vehiculos) : []),
  ]
}

/* ------------------------------------------------------------------------------------------
 * Orden de las áreas
 * ---------------------------------------------------------------------------------------- */

const ORDEN_MODULO = ['reproductora', 'crecedora', 'ponedora', 'incubacion', 'planta_alimentos']
/** Para un área sin módulo. */
const MODULO_DE_TIPO: Record<string, string> = { incubadora: 'incubacion', nacedora: 'incubacion', planta: 'planta_alimentos', bodega: 'planta_alimentos' }

/** Reproductoras, crecimiento, ponedoras, incubación, planta y bodegas, y lo demás; «Sin área» al final. */
export function ordenarAreas<A extends Pick<AreaInforme, 'area_id' | 'nombre' | 'modulo' | 'tipo_area'>>(areas: readonly A[]): A[] {
  const lugar = (a: A) => {
    if (a.area_id === null) return ORDEN_MODULO.length + 1
    const i = ORDEN_MODULO.indexOf(a.modulo ?? MODULO_DE_TIPO[a.tipo_area ?? ''] ?? '')
    return i === -1 ? ORDEN_MODULO.length : i
  }
  return [...areas].sort((a, b) => lugar(a) - lugar(b) || a.nombre.localeCompare(b.nombre, 'es-MX', { numeric: true }))
}
