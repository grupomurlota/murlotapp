import type { CatalogoCentro } from '../offline/cache'
import type { PlantillaGuardada } from '../offline/db'
import type { LoteIncubacion } from '../offline/operacion'
import { plantillaDelLote } from './incubacion'

/* Datos INVENTADOS. */
const version = (codigo: string, numero: number) => ({ id: `${codigo}-v${numero}`, codigo, version: numero }) as PlantillaGuardada
const catalogo = (plantillas: PlantillaGuardada[], plantillasAnteriores: PlantillaGuardada[] = []) =>
  ({ plantillas, plantillasAnteriores }) as CatalogoCentro
const lote = (datos: Partial<LoteIncubacion> = {}) => ({ id: 'l1', ...datos }) as LoteIncubacion

describe('Versión de R-04 con la que se completa un lote', () => {
  const conTres = catalogo([version('R-04', 3), version('R-01', 1)], [version('R-04', 2), version('R-04', 1)])

  it('es la del lote, si el servidor la dice', () => {
    expect(plantillaDelLote(conTres, lote({ plantilla_id: 'R-04-v2' }))?.version).toBe(2)
    expect(plantillaDelLote(conTres, lote({ plantilla_id: 'R-04-v3' }))?.version).toBe(3)
  })

  it('sin ese dato, es la primera que hubo', () => {
    expect(plantillaDelLote(conTres, lote())?.id).toBe('R-04-v1')
    expect(plantillaDelLote(conTres, lote({ plantilla_id: null }))?.id).toBe('R-04-v1')
  })

  it('no se abre con otra: nulo si su versión no está en el celular o no hay R-04', () => {
    expect(plantillaDelLote(conTres, lote({ plantilla_id: 'R-04-v9' }))).toBeNull()
    expect(plantillaDelLote(catalogo([version('R-01', 1)]), lote())).toBeNull()
  })
})
