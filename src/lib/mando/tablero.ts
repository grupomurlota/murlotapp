/**
 * Los tableros de toda la red (RF-MAN-03, RF-MAN-09). Las cifras por centro y semana las da la base
 * (`indicadores_red`, 0032); aquí se suman entre centros, se dividen y se comparan. Es el único lugar
 * donde se divide: el porcentaje de la red es la suma de los numeradores entre la de los
 * denominadores, nunca el promedio de los porcentajes de cada centro.
 *
 * Nulo es «nadie lo capturó» y nunca se lee como cero.
 */
import { fechaCorta, sumarDiasFecha } from '../dominio/fechas'
import type { CentroResumen } from '../supabase/tipos'
import { cumplimientoDelPeriodo, type CatalogoRed, type TareaServidor } from './cumplimiento'

/* ------------------------------------------------------------------------------------------
 * Lo que manda la base
 * ---------------------------------------------------------------------------------------- */

export interface SemanaRed {
  /** El sábado en que se entrega el informe de esa semana. */
  corte: string
  desde: string
  hasta: string
  semana_iso: number
  en_curso: boolean
  /** Cuántos van de los 7, contando hoy. */
  dias: number
}

/** Lo que se revisa por separado con el rol de la persona en cada centro. */
export type BloqueRed = 'produccion' | 'incubacion' | 'crecimiento' | 'sanidad' | 'bodega' | 'acopio' | 'entregas' | 'vehiculos' | 'informe'

export interface SemanaCentro {
  corte: string
  /** Un bloque nulo: el centro no lo tiene o la persona no lo puede ver (`sin_permiso` dice cuál). */
  produccion: {
    hembras: number | null
    machos: number | null
    mortalidad: number | null
    mortalidad_num: number | null
    /** Aves presentes, en promedio, en los días con bitácora. */
    mortalidad_den: number | null
    huevo_reproductoras: number | null
    postura_num: number | null
    postura_den: number | null
    incubable_num: number | null
    incubable_den: number | null
    huevo_ponedoras: number | null
    alimento_kg: number | null
    dias_bitacora: number
    dias_posibles: number
  } | null
  incubacion: { lotes: number; huevos_cargados: number | null; nacidos: number | null; nacimiento_num: number | null; nacimiento_den: number | null } | null
  crecimiento: { aves: number | null; mortalidad_acumulada_num: number | null; mortalidad_acumulada_den: number | null } | null
  /** Las que tocaban esa semana. Las seis cuentas: tocaban = la suma de las otras cinco. */
  sanidad: { tocaban: number; a_tiempo: number; tarde: number; por_aplicar: number; atrasadas: number; sin_registro: number } | null
  logistica: {
    acopio: { recepciones: number; piezas: number | null; merma_num: number | null; merma_den: number | null } | null
    entregas: { hechas: number; con_incidencia: number } | null
    vehiculos: { salidas: number; km: number | null } | null
  }
  informe: { firmado: boolean; firmado_en: string | null; a_tiempo: boolean | null } | null
}

export interface CentroRed {
  id: string
  codigo: string
  nombre: string
  /** Falso: todavía no usa la app. No tiene semanas y nunca se muestra con ceros. */
  arrancado: boolean
  arranque: string | null
  sin_permiso: BloqueRed[]
  /** De la más vieja a la más reciente, desde que el centro usa la app. */
  semanas: SemanaCentro[]
  /** De hoy, sin importar la semana que se pidió. */
  al_dia: {
    dias_alimento: { existencia_kg: number | null; consumo_diario_kg: number | null } | null
    /** Parvadas en crecimiento que cumplen 12 semanas de hoy a cuatro semanas. */
    cumplen_12_semanas: { parvada_id: string; codigo: string; fecha: string; aves: number }[] | null
  }
}

export interface IndicadoresRed {
  version: number
  hoy: string
  corte: string
  /** De la más vieja a la más reciente. */
  semanas: SemanaRed[]
  centros: CentroRed[]
}

/* ------------------------------------------------------------------------------------------
 * Medidas: lo que se puede sumar entre centros
 * ---------------------------------------------------------------------------------------- */

/** `den` nulo: es una cantidad. Con `den`, un porcentaje (o «2 de 3»). */
export interface Medida {
  num: number
  den: number | null
}

/** Rutinas de una semana. Con `esperadas` en 0 no hay nada que medir. */
export interface RutinasSemana {
  esperadas: number
  aTiempo: number
  tardias: number
  faltantes: number
}

/** Por centro (id) y corte. Un centro que no está es uno cuyas rutinas la persona no puede ver. Sin el mapa: no se leyeron. */
export type RutinasRed = ReadonlyMap<string, ReadonlyMap<string, RutinasSemana>>

export type ClaveIndicador =
  | 'aves'
  | 'huevo'
  | 'postura'
  | 'incubable'
  | 'mortalidad'
  | 'rutinas'
  | 'informes'
  | 'alimento'
  | 'nacidos'
  | 'nacimiento'
  | 'crecimiento'
  | 'mortalidad_acumulada'
  | 'vacunas'
  | 'acopio'
  | 'merma'
  | 'entregas'
  | 'entregas_incidencia'
  | 'km'

export interface Indicador {
  nombre: string
  /** «cantidad» se suma; «porcentaje» se divide; «cuenta» se lee «2 de 3». */
  tipo: 'cantidad' | 'porcentaje' | 'cuenta'
  /** Qué permiso lo cubre. Las rutinas no vienen de la base: van aparte. */
  bloque: BloqueRed | 'rutinas'
  unidad?: string
  decimales: number
}

export const INDICADORES: Record<ClaveIndicador, Indicador> = {
  aves: { nombre: 'Aves', tipo: 'cantidad', bloque: 'produccion', decimales: 0 },
  huevo: { nombre: 'Huevo', tipo: 'cantidad', bloque: 'produccion', decimales: 0 },
  postura: { nombre: 'Postura', tipo: 'porcentaje', bloque: 'produccion', decimales: 1 },
  incubable: { nombre: 'Huevo incubable', tipo: 'porcentaje', bloque: 'produccion', decimales: 1 },
  mortalidad: { nombre: 'Mortalidad', tipo: 'porcentaje', bloque: 'produccion', decimales: 2 },
  rutinas: { nombre: 'Rutinas a tiempo', tipo: 'porcentaje', bloque: 'rutinas', decimales: 0 },
  informes: { nombre: 'Informes firmados', tipo: 'cuenta', bloque: 'informe', decimales: 0 },
  alimento: { nombre: 'Alimento servido', tipo: 'cantidad', bloque: 'produccion', unidad: 'kg', decimales: 0 },
  nacidos: { nombre: 'Aves nacidas', tipo: 'cantidad', bloque: 'incubacion', decimales: 0 },
  nacimiento: { nombre: 'Nacimiento', tipo: 'porcentaje', bloque: 'incubacion', decimales: 1 },
  crecimiento: { nombre: 'Aves en crecimiento', tipo: 'cantidad', bloque: 'crecimiento', decimales: 0 },
  mortalidad_acumulada: { nombre: 'Mortalidad acumulada en crecimiento', tipo: 'porcentaje', bloque: 'crecimiento', decimales: 1 },
  vacunas: { nombre: 'Vacunas a tiempo', tipo: 'cuenta', bloque: 'sanidad', decimales: 0 },
  acopio: { nombre: 'Huevo de acopio', tipo: 'cantidad', bloque: 'acopio', unidad: 'piezas', decimales: 0 },
  merma: { nombre: 'Merma de acopio', tipo: 'porcentaje', bloque: 'acopio', decimales: 1 },
  entregas: { nombre: 'Entregas', tipo: 'cantidad', bloque: 'entregas', decimales: 0 },
  entregas_incidencia: { nombre: 'Entregas con incidencia', tipo: 'cuenta', bloque: 'entregas', decimales: 0 },
  km: { nombre: 'Kilómetros recorridos', tipo: 'cantidad', bloque: 'vehiculos', unidad: 'km', decimales: 0 },
}

const cantidad = (...partes: (number | null | undefined)[]): Medida | null => {
  const hay = partes.filter((p): p is number => p !== null && p !== undefined)
  return hay.length === 0 ? null : { num: hay.reduce((s, p) => s + p, 0), den: null }
}

/** Sin denominador no hay nada que dividir: no es 0 %, es que no se sabe. */
const fraccion = (num: number | null | undefined, den: number | null | undefined): Medida | null =>
  num === null || num === undefined || !den ? null : { num, den }

/** El bloque de donde sale un indicador, o nulo si el centro no lo tiene o no se puede ver. */
export function bloqueDe(clave: ClaveIndicador, s: SemanaCentro): object | null {
  const { bloque } = INDICADORES[clave]
  if (bloque === 'rutinas' || bloque === 'bodega') return null
  if (bloque === 'acopio' || bloque === 'entregas' || bloque === 'vehiculos') return s.logistica[bloque]
  return s[bloque]
}

function leer(clave: ClaveIndicador, s: SemanaCentro): Medida | null {
  const p = s.produccion
  const { acopio, entregas, vehiculos } = s.logistica
  switch (clave) {
    case 'aves':
      return cantidad(p?.hembras, p?.machos)
    case 'huevo':
      return cantidad(p?.huevo_reproductoras, p?.huevo_ponedoras)
    case 'postura':
      return fraccion(p?.postura_num, p?.postura_den)
    case 'incubable':
      return fraccion(p?.incubable_num, p?.incubable_den)
    case 'mortalidad':
      return fraccion(p?.mortalidad_num, p?.mortalidad_den)
    case 'alimento':
      return cantidad(p?.alimento_kg)
    case 'nacidos':
      return cantidad(s.incubacion?.nacidos)
    case 'nacimiento':
      return fraccion(s.incubacion?.nacimiento_num, s.incubacion?.nacimiento_den)
    case 'crecimiento':
      return cantidad(s.crecimiento?.aves)
    case 'mortalidad_acumulada':
      return fraccion(s.crecimiento?.mortalidad_acumulada_num, s.crecimiento?.mortalidad_acumulada_den)
    case 'vacunas':
      // Las que todavía no tocan no cuentan en contra.
      return s.sanidad ? fraccion(s.sanidad.a_tiempo, s.sanidad.tocaban - s.sanidad.por_aplicar) : null
    case 'acopio':
      return cantidad(acopio?.piezas)
    case 'merma':
      return fraccion(acopio?.merma_num, acopio?.merma_den)
    case 'entregas':
      return cantidad(entregas?.hechas)
    case 'entregas_incidencia':
      return fraccion(entregas?.con_incidencia, entregas?.hechas)
    case 'km':
      return cantidad(vehiculos?.km)
    case 'informes':
      return s.informe ? { num: s.informe.firmado ? 1 : 0, den: 1 } : null
    case 'rutinas':
      return null
  }
}

/** La medida de un centro en una semana. Nula si no hay dato, permiso o semana. */
export function medidaDelCentro(red: IndicadoresRed, centro: CentroRed, clave: ClaveIndicador, corte: string, rutinas?: RutinasRed): Medida | null {
  const semana = centro.semanas.find((s) => s.corte === corte)
  if (!semana) return null
  if (clave === 'rutinas') {
    const r = rutinas?.get(centro.id)?.get(corte)
    return r ? fraccion(r.aTiempo, r.esperadas) : null
  }
  // El informe se firma el sábado: el de la semana en curso todavía no se espera.
  if (clave === 'informes' && red.semanas.find((s) => s.corte === corte)?.en_curso) return null
  return leer(clave, semana)
}

/** Suma medidas del mismo indicador. Nulo si ninguna tiene dato. */
export function sumarMedidas(medidas: readonly (Medida | null)[]): Medida | null {
  const hay = medidas.filter((m): m is Medida => m !== null)
  if (hay.length === 0) return null
  return {
    num: hay.reduce((s, m) => s + m.num, 0),
    den: hay.every((m) => m.den === null) ? null : hay.reduce((s, m) => s + (m.den ?? 0), 0),
  }
}

/** El número que se enseña, ya redondeado: la cantidad, el porcentaje o, en una cuenta, cuántos. */
export function valorDe(clave: ClaveIndicador, medida: Medida | null): number | null {
  if (!medida) return null
  const { tipo, decimales } = INDICADORES[clave]
  if (tipo === 'porcentaje' && !medida.den) return null
  const factor = 10 ** decimales
  return Math.round((tipo === 'porcentaje' ? (100 * medida.num) / medida.den! : medida.num) * factor) / factor
}

export interface CifraRed {
  medida: Medida | null
  valor: number | null
  /** Nombres de los centros que entran en la suma. */
  conDato: string[]
  /** Lo tienen y ya usan la app, pero esa semana nadie lo capturó. */
  sinDato: string[]
  /** La persona no puede ver ese dato ahí: la cifra no es de toda la red y hay que decirlo. */
  sinPermiso: string[]
}

/** La cifra de la red en una semana, con qué centros la forman. */
export function cifraDeLaRed(red: IndicadoresRed, clave: ClaveIndicador, corte: string, rutinas?: RutinasRed): CifraRed {
  const { bloque } = INDICADORES[clave]
  const medidas: (Medida | null)[] = []
  const cifra: CifraRed = { medida: null, valor: null, conDato: [], sinDato: [], sinPermiso: [] }
  for (const centro of red.centros) {
    if (!centro.arrancado) continue
    if (bloque === 'rutinas' ? rutinas !== undefined && !rutinas.has(centro.id) : centro.sin_permiso.includes(bloque)) {
      cifra.sinPermiso.push(centro.nombre)
      continue
    }
    const semana = centro.semanas.find((s) => s.corte === corte)
    const medida = medidaDelCentro(red, centro, clave, corte, rutinas)
    medidas.push(medida)
    if (medida) cifra.conDato.push(centro.nombre)
    else if (semana && (bloque === 'rutinas' || bloqueDe(clave, semana))) cifra.sinDato.push(centro.nombre)
  }
  cifra.medida = sumarMedidas(medidas)
  cifra.valor = valorDe(clave, cifra.medida)
  return cifra
}

/* ------------------------------------------------------------------------------------------
 * Contra la semana anterior
 * ---------------------------------------------------------------------------------------- */

const formatos = new Map<number, Intl.NumberFormat>()
function numero(valor: number, decimales: number): string {
  let f = formatos.get(decimales)
  if (!f) formatos.set(decimales, (f = new Intl.NumberFormat('es-MX', { maximumFractionDigits: decimales })))
  return f.format(valor)
}

/** «75.5 %», «4,784», «2 de 3», «917 kg». Sin dato: «Sin dato». */
export function textoDe(clave: ClaveIndicador, medida: Medida | null): string {
  const valor = valorDe(clave, medida)
  if (valor === null) return 'Sin dato'
  const { tipo, decimales, unidad } = INDICADORES[clave]
  if (tipo === 'cuenta') return `${numero(valor, decimales)} de ${numero(medida!.den ?? 0, 0)}`
  return `${numero(valor, decimales)}${tipo === 'porcentaje' ? ' %' : unidad ? ` ${unidad}` : ''}`
}

export interface Comparacion {
  actual: Medida | null
  anterior: Medida | null
  /** Actual menos anterior: en puntos si es porcentaje. Nula si no se pueden comparar. */
  diferencia: number | null
  sentido: 'sube' | 'baja' | 'igual' | null
  /** En palabras, con el motivo si no se comparan. */
  texto: string
}

const enLista = (nombres: readonly string[]) => (nombres.length < 2 ? (nombres[0] ?? '') : `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`)

function comparar(red: IndicadoresRed, clave: ClaveIndicador, corte: string, medidaEn: (corte: string) => Medida | null, faltan: (anterior: string) => string | null): Comparacion {
  const actual = medidaEn(corte)
  const previo = sumarDiasFecha(corte, -7)
  const anterior = medidaEn(previo)
  const sin = (texto: string): Comparacion => ({ actual, anterior, diferencia: null, sentido: null, texto })
  const semana = red.semanas.find((s) => s.corte === corte)
  if (semana?.en_curso) return sin(`En curso, día ${semana.dias} de 7`)
  const ahora = valorDe(clave, actual)
  const antes = valorDe(clave, anterior)
  if (ahora === null) return sin('Sin dato esta semana')
  if (antes === null) return sin('Sin dato de la semana anterior')
  const motivo = faltan(previo)
  if (motivo) return sin(motivo)

  const { tipo, decimales } = INDICADORES[clave]
  if (tipo === 'cuenta') {
    // «2 de 3» contra «2 de 2» no sube ni baja: se dicen las dos.
    return { ...sin(`La semana anterior, ${textoDe(clave, anterior)}`), diferencia: anterior!.den === actual!.den ? ahora - antes : null }
  }
  const factor = 10 ** decimales
  // Se restan las que se enseñan: la resta siempre cuadra con lo que se lee.
  const diferencia = Math.round((ahora - antes) * factor) / factor
  if (diferencia === 0) return { ...sin('Igual que la semana anterior'), diferencia, sentido: 'igual' }
  const cuanto = numero(Math.abs(diferencia), decimales)
  const sube = diferencia > 0
  const texto =
    tipo === 'porcentaje'
      ? `${sube ? 'Subió' : 'Bajó'} ${cuanto} ${Math.abs(diferencia) === 1 ? 'punto' : 'puntos'}; la semana anterior, ${textoDe(clave, anterior)}`
      : `${cuanto} ${sube ? 'más' : 'menos'} que la semana anterior (${textoDe(clave, anterior)})`
  return { actual, anterior, diferencia, sentido: sube ? 'sube' : 'baja', texto }
}

/**
 * La red contra la semana anterior. Solo si las dos cifras son de los mismos centros: si uno dejó de
 * capturar, la suma baja sin que nada haya bajado. La semana en curso no se compara.
 */
export function compararRed(red: IndicadoresRed, clave: ClaveIndicador, corte: string, rutinas?: RutinasRed): Comparacion {
  const actual = cifraDeLaRed(red, clave, corte, rutinas)
  return comparar(red, clave, corte, (c) => cifraDeLaRed(red, clave, c, rutinas).medida, (previo) => {
    const antes = cifraDeLaRed(red, clave, previo, rutinas).conDato
    const nuevos = actual.conDato.filter((c) => !antes.includes(c))
    const ausentes = antes.filter((c) => !actual.conDato.includes(c))
    if (nuevos.length > 0) return `Sin comparar: la semana anterior no tiene datos de ${enLista(nuevos)}`
    if (ausentes.length > 0) return `Sin comparar: esta semana no tiene datos de ${enLista(ausentes)}`
    return null
  })
}

/** Un centro contra su semana anterior. */
export function compararCentro(red: IndicadoresRed, centro: CentroRed, clave: ClaveIndicador, corte: string, rutinas?: RutinasRed): Comparacion {
  return comparar(red, clave, corte, (c) => medidaDelCentro(red, centro, clave, c, rutinas), () => null)
}

export interface PuntoTendencia {
  corte: string
  /** Nulo: sin dato. La línea se corta; no baja a cero. */
  valor: number | null
  en_curso: boolean
}

/** Un punto por semana, de un centro o de la red (`centro` nulo), con sus huecos. */
export function tendencia(red: IndicadoresRed, clave: ClaveIndicador, centro: CentroRed | null, rutinas?: RutinasRed): PuntoTendencia[] {
  return red.semanas.map((s) => ({
    corte: s.corte,
    valor: valorDe(clave, centro ? medidaDelCentro(red, centro, clave, s.corte, rutinas) : cifraDeLaRed(red, clave, s.corte, rutinas).medida),
    en_curso: s.en_curso,
  }))
}

/** La última semana completa: la que se abre por omisión. Nula si solo se pidió la que va en curso. */
export function ultimaCompleta(red: IndicadoresRed): SemanaRed | null {
  return red.semanas.filter((s) => !s.en_curso).at(-1) ?? null
}

/** Los que todavía no usan la app. */
export const centrosSinArrancar = (red: IndicadoresRed): CentroRed[] => red.centros.filter((c) => !c.arrancado)

/** Cuántos días de bitácora hay de los que tocaban en la red: con pocos, las cifras engañan. */
export function diasDeBitacora(red: IndicadoresRed, corte: string): { dias: number; posibles: number } {
  const suyas = red.centros.flatMap((c) => c.semanas.filter((s) => s.corte === corte).map((s) => s.produccion))
  return { dias: suyas.reduce((t, p) => t + (p?.dias_bitacora ?? 0), 0), posibles: suyas.reduce((t, p) => t + (p?.dias_posibles ?? 0), 0) }
}

/* ------------------------------------------------------------------------------------------
 * Rutinas a tiempo
 * ---------------------------------------------------------------------------------------- */

/**
 * Las rutinas de un centro agrupadas por semana del informe, con el mismo motor que Red. Hoy no cuenta:
 * sigue en curso y bajaría la cifra cada mañana.
 */
export function rutinasPorCorte(
  catalogo: CatalogoRed,
  centro: CentroResumen,
  semanas: readonly Pick<SemanaRed, 'corte' | 'desde' | 'hasta'>[],
  hoy: string,
  tareas: readonly TareaServidor[],
  arranque: string | null,
  tardias?: ReadonlySet<string>,
): Map<string, RutinasSemana> {
  const resultado = new Map<string, RutinasSemana>()
  if (semanas.length === 0) return resultado
  const ayer = sumarDiasFecha(hoy, -1)
  const suyas = tareas.filter((t) => t.centro_id === centro.id)
  for (const s of semanas) {
    const dias = cumplimientoDelPeriodo(catalogo, centro, s.hasta, suyas.filter((t) => t.fecha >= s.desde && t.fecha <= s.hasta), arranque, 7, tardias).filter((d) => d.fecha <= ayer)
    resultado.set(s.corte, {
      esperadas: dias.reduce((t, d) => t + d.esperadas, 0),
      // La misma cuenta de porcentajeCumplimiento().
      aTiempo: dias.reduce((t, d) => t + Math.min(d.hechas - d.tardias, d.esperadas), 0),
      tardias: dias.reduce((t, d) => t + d.tardias, 0),
      faltantes: dias.reduce((t, d) => t + d.faltantes, 0),
    })
  }
  return resultado
}

/* ------------------------------------------------------------------------------------------
 * La frase y la tabla para descargar
 * ---------------------------------------------------------------------------------------- */

/** Lo que se necesita de una alerta de `useDatosMando`. */
export interface AlertaTablero {
  centro_id: string
  fecha: string
  severidad: string
  estado: string
}

/**
 * Lo más importante de la semana, en una frase. Primero el centro con más alertas críticas abiertas de
 * esos días (umbrales ya configurados); si no hay, la postura o, sin ella, la mortalidad y el huevo.
 */
export function fraseDeLaRed(red: IndicadoresRed, corte: string, alertas: readonly AlertaTablero[] = []): string {
  const semana = red.semanas.find((s) => s.corte === corte)
  if (!semana) return 'No hay datos de esa semana.'
  const criticas = red.centros
    .map((c) => ({
      nombre: c.nombre,
      cuantas: alertas.filter((a) => a.centro_id === c.id && a.severidad === 'critica' && a.estado === 'abierta' && a.fecha >= semana.desde && a.fecha <= semana.hasta).length,
    }))
    .filter((c) => c.cuantas > 0)
    .sort((a, b) => b.cuantas - a.cuantas || a.nombre.localeCompare(b.nombre, 'es'))
  if (criticas.length > 0) {
    const [peor] = criticas
    return `${peor!.nombre} necesita atención: ${peor!.cuantas} ${peor!.cuantas === 1 ? 'alerta crítica abierta' : 'alertas críticas abiertas'} de esa semana.`
  }
  for (const clave of ['postura', 'mortalidad', 'huevo'] as const) {
    const c = compararRed(red, clave, corte)
    const texto = textoDe(clave, c.actual)
    if (c.actual === null) continue
    const sujeto = { postura: 'La postura', mortalidad: 'La mortalidad', huevo: 'El huevo' }[clave]
    if (semana.en_curso) return `En el día ${semana.dias} de 7, ${sujeto.toLowerCase()} va en ${texto}.`
    if (c.sentido === 'igual') return `${sujeto} sigue igual que la semana anterior: ${texto}.`
    if (c.sentido === null) return `${sujeto} de la semana fue de ${texto}.`
    const puntos = INDICADORES[clave].tipo === 'porcentaje' ? (Math.abs(c.diferencia!) === 1 ? ' punto' : ' puntos') : ''
    return `${sujeto} ${c.sentido === 'sube' ? 'subió' : 'bajó'} ${numero(Math.abs(c.diferencia!), INDICADORES[clave].decimales)}${puntos} contra la semana anterior: ${texto}.`
  }
  return semana.en_curso ? 'Todavía no hay datos de esta semana.' : 'No hay datos de esa semana.'
}

export const NOMBRE_BLOQUE: Record<BloqueRed, string> = {
  produccion: 'producción',
  incubacion: 'incubación',
  crecimiento: 'crecimiento',
  sanidad: 'vacunas',
  bodega: 'bodega',
  acopio: 'acopio',
  entregas: 'entregas',
  vehiculos: 'vehículos',
  informe: 'informe',
}

/** Una celda. Un texto que empieza como fórmula se guarda como texto: la hoja no debe calcularlo. */
function celda(valor: string | number | null): string {
  if (valor === null) return ''
  if (typeof valor === 'number') return String(valor)
  const texto = /^[=+\-@\t\r]/.test(valor) ? `'${valor}` : valor
  return /[",\r\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto
}

/**
 * La tabla para la hoja de cálculo (RF-MAN-09): un renglón por semana y centro, y uno de toda la red.
 * Un dato que falta va vacío, nunca en cero. Sin montos: la caja chica no pasa por aquí.
 */
export function csvDelTablero(red: IndicadoresRed, rutinas?: RutinasRed, cortes: readonly string[] = red.semanas.map((s) => s.corte)): string {
  const claves = Object.keys(INDICADORES) as ClaveIndicador[]
  const columnas = claves.flatMap((clave) => {
    const { nombre, tipo, unidad } = INDICADORES[clave]
    return tipo === 'cuenta' ? [nombre, `${nombre}: de cuántos`] : [tipo === 'porcentaje' ? `${nombre} (%)` : unidad ? `${nombre} (${unidad})` : nombre]
  })
  const valores = (medidaDe: (clave: ClaveIndicador) => Medida | null) =>
    claves.flatMap((clave) => {
      const m = medidaDe(clave)
      return INDICADORES[clave].tipo === 'cuenta' ? [valorDe(clave, m), m?.den ?? null] : [valorDe(clave, m)]
    })
  const filas: (string | number | null)[][] = [['Desde', 'Hasta', 'Semana', 'Centro', ...columnas, 'Días con bitácora', 'Días que tocaban', 'Notas']]
  for (const s of red.semanas.filter((x) => cortes.includes(x.corte))) {
    const estado = s.en_curso ? `En curso, día ${s.dias} de 7` : 'Completa'
    for (const c of red.centros) {
      const semana = c.semanas.find((x) => x.corte === s.corte)
      const notas = [
        !c.arrancado ? 'Todavía no usa la app' : !semana ? 'Todavía no usaba la app' : '',
        c.sin_permiso.length > 0 ? `Tu rol no incluye: ${c.sin_permiso.map((b) => NOMBRE_BLOQUE[b]).join(', ')}` : '',
      ].filter(Boolean)
      filas.push([
        s.desde, s.hasta, estado, c.nombre,
        ...valores((clave) => medidaDelCentro(red, c, clave, s.corte, rutinas)),
        semana?.produccion?.dias_bitacora ?? null, semana?.produccion?.dias_posibles ?? null, notas.join('. '),
      ])
    }
    const cifras = new Map(claves.map((clave) => [clave, cifraDeLaRed(red, clave, s.corte, rutinas)]))
    const incompleta = claves.some((clave) => cifras.get(clave)!.sinPermiso.length > 0)
    const dias = diasDeBitacora(red, s.corte)
    const hayProduccion = red.centros.some((c) => c.semanas.some((x) => x.corte === s.corte && x.produccion))
    filas.push([
      s.desde, s.hasta, estado, 'Toda la red',
      ...valores((clave) => cifras.get(clave)!.medida),
      hayProduccion ? dias.dias : null, hayProduccion ? dias.posibles : null, incompleta ? 'Solo suma lo que tu rol puede ver' : '',
    ])
  }
  // La marca del principio (BOM) hace que Excel lea bien los acentos.
  return `\uFEFF${filas.map((f) => f.map(celda).join(',')).join('\r\n')}\r\n`
}

/** «Indicadores de la red, 5 dic a 11 dic.csv». */
export function nombreDelCsv(red: IndicadoresRed): string {
  const [primera, ultima] = [red.semanas[0], red.semanas.at(-1)]
  return primera && ultima ? `Indicadores de la red, ${fechaCorta(primera.desde)} a ${fechaCorta(ultima.hasta)}.csv` : 'Indicadores de la red.csv'
}
