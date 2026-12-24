/**
 * Lógica pura de incubación (sin React ni base de datos): sirve igual en el celular sin señal.
 */
import { plantillaPorId, type CatalogoCentro } from '../offline/cache'
import type { CapturaLocal, PlantillaGuardada } from '../offline/db'
import type { LoteIncubacion, Operacion } from '../offline/operacion'
import { aNumero } from '../routines/calcular'
import type { ValorCampo } from '../routines/tipos'
import { diasEntreFechas, sumarDiasFecha } from './fechas'

/**
 * Versión de R-04 con la que se completa un lote: la misma con la que se creó, porque la base no acepta
 * que una captura cambie de plantilla. Nulo si esa versión no está en el celular.
 *
 * SUPUESTO: un lote que no dice su versión es de la primera (se creó cuando solo había una).
 */
export function plantillaDelLote(catalogo: CatalogoCentro, lote: LoteIncubacion): PlantillaGuardada | null {
  if (lote.plantilla_id) return plantillaPorId(catalogo, lote.plantilla_id)
  return [...catalogo.plantillas, ...catalogo.plantillasAnteriores]
    .filter((p) => p.codigo === 'R-04')
    .reduce<PlantillaGuardada | null>((primera, p) => (primera && primera.version <= p.version ? primera : p), null)
}

/** Nombre de la línea del lote («Domi»), con las opciones de su versión de R-04. Nulo si no se sabe: el valor guardado no se enseña. */
export function etiquetaLinea(catalogo: CatalogoCentro, lote: LoteIncubacion): string | null {
  if (!lote.linea) return null
  const opciones = plantillaDelLote(catalogo, lote)?.campos?.find((c) => c.id === 'linea')?.opciones
  const elegida = opciones?.find((o) => (typeof o === 'string' ? o : o.valor) === lote.linea)
  return (typeof elegida === 'string' ? elegida : elegida?.etiqueta) ?? null
}

/**
 * SUPUESTO: día en que el lote pasa a nacedora, contado desde el ingreso. El catálogo de rutinas (R-04) dice
 * que se carga en jueves y se pasa en martes: 19 días. Falta que lo confirmen el centro y el MVZ.
 */
export const DIA_NACEDORA = 19
/** SUPUESTO: día en que nacen los pollitos. Falta confirmarlo igual que el anterior. */
export const DIA_NACIMIENTO = 21
/** SUPUESTO: después de este día el lote ya no avisa en Hoy; lo más probable es que nadie lo cerró en la app. */
export const DIA_LIMITE_AVISO = 30

export interface PasoLote {
  paso: 'nacedora' | 'nacimiento'
  /** Cuándo toca, `AAAA-MM-DD`. */
  fecha: string
  /** Días que faltan: 0 es hoy y negativo es que ya pasó. */
  faltan: number
}

const fechaBase = (lote: LoteIncubacion) => lote.fecha_ingreso ?? lote.fecha

/** Lo que sigue para el lote y cuándo; nulo si ya nació. */
export function pasoSiguiente(lote: LoteIncubacion, hoy: string): PasoLote | null {
  if (lote.estado === 'eclosionado') return null
  const paso = lote.estado === 'cargado' ? 'nacedora' : 'nacimiento'
  const fecha = sumarDiasFecha(fechaBase(lote), paso === 'nacedora' ? DIA_NACEDORA : DIA_NACIMIENTO)
  return { paso, fecha, faltan: diasEntreFechas(hoy, fecha) }
}

export interface Nacimiento {
  /** Sobre qué huevos se calcula: los que pasaron a nacedora o, si no se sabe cuántos, los que entraron. */
  base: 'nacedora' | 'ingresados'
  huevos: number | null
  porcentaje: number | null
}

/**
 * El porcentaje de nacimiento de un lote y su base, con la misma regla que `v_lotes_incubacion`. Se decide con los
 * huevos y no con lo que dice la base, porque en este celular puede haber datos que la descarga no trae.
 */
export function nacimientoDelLote(lote: LoteIncubacion): Nacimiento {
  const aNacedora = aNumero((lote.huevos_a_nacedora ?? lote.datos.huevos_a_nacedora) as ValorCampo)
  if (aNacedora) return { base: 'nacedora', huevos: aNacedora, porcentaje: lote.porcentaje_nacimiento }
  return { base: 'ingresados', huevos: lote.huevos_ingresados, porcentaje: lote.porcentaje_sobre_ingresados ?? lote.porcentaje_nacimiento }
}

/** Lo que cambia del lote al pasar de paso: el campo de la captura y su columna en `v_lotes_incubacion`. */
const COLUMNAS_DEL_PASO = {
  nacedora: 'nacedora_area_id',
  fecha_nacedora: 'fecha_nacedora',
  fecha_eclosion: 'fecha_eclosion',
  huevos_a_nacedora: 'huevos_a_nacedora',
  nacidos_vivos: 'nacidos_vivos',
  porcentaje_nacimiento: 'porcentaje_nacimiento',
  porcentaje_sobre_ingresados: 'porcentaje_sobre_ingresados',
} as const satisfies Record<string, keyof LoteIncubacion>

/**
 * Cómo queda el lote con lo capturado en este celular (`datos`). Mismas reglas que la base: con nacidos
 * vivos ya eclosionó; con nacedora o su fecha está en la nacedora. Nunca regresa de paso.
 */
export function loteAlEnviar(lote: LoteIncubacion, datos: Readonly<Record<string, unknown>> | undefined): LoteIncubacion {
  if (!datos) return lote
  const columnas = Object.fromEntries(
    Object.entries(COLUMNAS_DEL_PASO).flatMap(([campo, columna]) => (campo in datos ? [[columna, datos[campo]]] : [])),
  ) as Partial<LoteIncubacion>
  const enNacedora = lote.estado === 'cargado' && ('nacedora' in datos || 'fecha_nacedora' in datos)
  return { ...lote, ...columnas, estado: 'nacidos_vivos' in datos ? 'eclosionado' : enNacedora ? 'en_nacedora' : lote.estado }
}

/**
 * Lo de una captura que el servidor ya confirmó y que la última descarga (`sincronizadoEn`) puede no traer.
 * Si después de enviarla se volvió a abrir, lo que se cambió desde entonces no cuenta.
 */
export function datosSinDescargar(captura: CapturaLocal | undefined, sincronizadoEn: string | null): Record<string, unknown> | undefined {
  const enviadaEn = captura?.enviadaEn
  if (!captura || !enviadaEn || !sincronizadoEn || enviadaEn < sincronizadoEn) return undefined
  return Object.fromEntries(Object.entries(captura.datos).filter(([campo]) => (captura.camposActualizadosEn[campo] ?? '') <= enviadaEn))
}

/**
 * El lote según este celular: `actual` es lo que ya tiene el servidor, aunque falte descargarlo, y `alEnviar`,
 * cómo queda cuando se envíe lo que espera. Lo que está a medias o con error no cuenta: alguien tiene que
 * terminarlo.
 */
export function loteEnElCelular(
  lote: LoteIncubacion,
  captura: CapturaLocal | undefined,
  sincronizadoEn: string | null,
): { actual: LoteIncubacion; alEnviar: LoteIncubacion } {
  const actual = loteAlEnviar(lote, datosSinDescargar(captura, sincronizadoEn))
  const espera = captura?.estado === 'pendiente' || captura?.estado === 'enviando'
  return { actual, alEnviar: loteAlEnviar(actual, espera ? captura.datos : undefined) }
}

/** Lo que se le pide a un lote al abrirlo. */
export interface PasoPedido {
  /** Los campos sin los que ese paso no queda registrado. En la rutina son opcionales: la carga se envía sin ellos. */
  campos: readonly string[]
  /** Ya es el día, o ya pasó. */
  toca: boolean
  /** Lo principal del paso que va después: solo se pide si ya se empezó, para no cerrar el lote sin su fecha. */
  despues: readonly string[]
}

/** Con los primeros de cada lista la base cambia el lote de paso (`v_lotes_incubacion`); la fecha dice cuándo fue. */
const CAMPOS_DEL_PASO: Record<PasoLote['paso'], readonly string[]> = {
  nacedora: ['nacedora', 'fecha_nacedora'],
  nacimiento: ['nacidos_vivos', 'fecha_eclosion'],
}

/** Una carga nueva no pide pasos, pero si trae la eclosión tampoco se cierra sin su fecha. */
export const PASO_DE_CARGA_NUEVA: PasoPedido = { campos: [], toca: false, despues: CAMPOS_DEL_PASO.nacimiento }

/**
 * El paso que hay que registrar en la captura de un lote: el mismo que dice su botón en Incubación. Sale de lo
 * guardado en el celular y no del botón, para que sea igual desde Por enviar o al recargar. Nulo si el servidor
 * todavía no tiene el lote (una carga nueva se envía sola), si ya nació o si ese paso ya espera enviarse.
 */
export function pasoPedido(operacion: Operacion, captura: CapturaLocal, hoy: string): PasoPedido | null {
  const lote = operacion.lotes.find((l) => l.id === captura.id)
  if (!lote) return null
  const { actual, alEnviar } = loteEnElCelular(lote, captura, operacion.sincronizadoEn)
  const siguiente = alEnviar.estado === actual.estado ? pasoSiguiente(actual, hoy) : null
  return (
    siguiente && {
      campos: CAMPOS_DEL_PASO[siguiente.paso],
      toca: siguiente.faltan <= 0,
      despues: siguiente.paso === 'nacedora' ? CAMPOS_DEL_PASO.nacimiento : [],
    }
  )
}

/**
 * La incubadora de un lote que el servidor ya tiene; nulo si todavía no lo tiene. Es el lugar de la captura y la
 * base no acepta que una captura cambie de lugar: con otra incubadora rechazaría también el paso que se registre.
 */
export function incubadoraFija(operacion: Operacion, captura: CapturaLocal): string | null {
  const lote = operacion.lotes.find((l) => l.id === captura.id)
  if (lote) return lote.incubadora_area_id
  const { incubadora } = captura.datos
  return captura.enviadaEn && typeof incubadora === 'string' && incubadora ? incubadora : null
}

export interface LotesPorAtender {
  /** Lotes a los que ya les tocó pasar a nacedora, hoy o antes. */
  nacedora: number
  /** Lotes a los que ya les tocó nacer, hoy o antes. */
  nacimiento: number
  /** De los anteriores, los que tocaban antes de hoy. */
  atrasados: { nacedora: number; nacimiento: number }
}

/** Cuántos lotes hay que atender hoy. No cuenta los que pasan de `DIA_LIMITE_AVISO`. */
export function lotesPorAtender(lotes: readonly LoteIncubacion[], hoy: string): LotesPorAtender {
  const cuenta: LotesPorAtender = { nacedora: 0, nacimiento: 0, atrasados: { nacedora: 0, nacimiento: 0 } }
  for (const lote of lotes) {
    const siguiente = pasoSiguiente(lote, hoy)
    if (!siguiente || siguiente.faltan > 0 || diasEntreFechas(fechaBase(lote), hoy) > DIA_LIMITE_AVISO) continue
    cuenta[siguiente.paso] += 1
    if (siguiente.faltan < 0) cuenta.atrasados[siguiente.paso] += 1
  }
  return cuenta
}
