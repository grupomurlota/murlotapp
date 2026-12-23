/**
 * Lógica pura de incubación (sin React ni base de datos): sirve igual en el celular sin señal.
 */
import { plantillaPorId, type CatalogoCentro } from '../offline/cache'
import type { PlantillaGuardada } from '../offline/db'
import type { LoteIncubacion } from '../offline/operacion'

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
