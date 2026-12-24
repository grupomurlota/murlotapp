import { db as baseLocal, type BaseMurlotApp, type CapturaLocal } from './db'

/**
 * Qué captura debe llegar primero al servidor. La parvada que nace al separar aves tiene como id el de la
 * captura que la separó: mientras esa captura no llegue, el servidor rechaza todo lo de la parvada nueva.
 */

const CODIGO_MOVIMIENTOS = 'R-07'

/** Parvadas que la captura menciona, sin la que ella misma crea. */
export function dependeDe(c: CapturaLocal): string[] {
  const ids = [c.parvadaId, c.datos.parvada, c.datos.parvada_destino].filter(
    (id): id is string => typeof id === 'string' && id !== '' && id !== c.id,
  )
  return [...new Set(ids)]
}

/**
 * ¿Es una separación que el servidor nunca ha confirmado? Con `resultado` la parvada nueva ya existe, aunque
 * la captura se haya vuelto a encolar para corregirla o anularla.
 */
export function faltaCrear(c: CapturaLocal): boolean {
  return c.plantillaCodigo === CODIGO_MOVIMIENTOS && c.datos.tipo === 'separar' && !c.datos.anulado && c.estado !== 'enviada' && !c.resultado
}

/**
 * Ids de las parvadas nuevas que todavía no existen en el servidor, las haya separado quien sea en este celular.
 * Una que ya viene en el catálogo descargado sí existe: se perdió la respuesta de su separación.
 */
export async function parvadasSinCrear(base: BaseMurlotApp = baseLocal): Promise<Set<string>> {
  const filas = await base.capturas.where('plantillaCodigo').equals(CODIGO_MOVIMIENTOS).filter(faltaCrear).toArray()
  const descargadas = await base.parvadas.bulkGet(filas.map((c) => c.id))
  return new Set(filas.filter((_, i) => !descargadas[i]).map((c) => c.id))
}

/**
 * ¿Es una anulación y hay otra anterior por enviar? Salen en el orden en que se hicieron: la base no deja anular una
 * separación mientras la parvada nueva tenga movimientos vigentes. La que se rechazó ya no detiene a las demás.
 */
export function esperaOtraAnulacion(c: CapturaLocal, pendientes: readonly CapturaLocal[]): boolean {
  return c.datos.anulado === true && pendientes.some((x) => x.datos.anulado === true && x.capturadoEn < c.capturadoEn)
}

/** ¿La captura tiene que esperar a que se cree una de esas parvadas? */
export function esperaParvada(c: CapturaLocal, sinCrear: ReadonlySet<string>): boolean {
  return dependeDe(c).some((id) => sinCrear.has(id))
}
