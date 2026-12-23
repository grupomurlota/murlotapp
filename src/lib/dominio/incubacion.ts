/**
 * Lógica pura de incubación (sin React ni base de datos): sirve igual en el celular sin señal.
 */
import { plantillaPorId, type CatalogoCentro } from '../offline/cache'
import type { PlantillaGuardada } from '../offline/db'
import type { LoteIncubacion } from '../offline/operacion'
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

/**
 * Cómo queda el lote cuando se envíe lo que ya se capturó en este celular (`datos`). Mismas reglas que la
 * base: con nacidos vivos ya eclosionó; con nacedora o su fecha está en la nacedora. Nunca regresa de paso.
 */
export function loteAlEnviar(lote: LoteIncubacion, datos: Readonly<Record<string, unknown>> | undefined): LoteIncubacion {
  if (!datos) return lote
  if ('nacidos_vivos' in datos) return { ...lote, estado: 'eclosionado' }
  if (lote.estado === 'cargado' && ('nacedora' in datos || 'fecha_nacedora' in datos)) return { ...lote, estado: 'en_nacedora' }
  return lote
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
