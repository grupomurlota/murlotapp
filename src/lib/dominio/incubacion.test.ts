import type { CatalogoCentro } from '../offline/cache'
import type { PlantillaGuardada } from '../offline/db'
import type { LoteIncubacion } from '../offline/operacion'
import { etiquetaLinea, loteAlEnviar, lotesPorAtender, pasoSiguiente, plantillaDelLote } from './incubacion'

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

describe('Línea del lote', () => {
  const conLineas = (id: string, version: number, opciones: unknown) =>
    ({ id, codigo: 'R-04', version, campos: [{ id: 'linea', etiqueta: 'Línea', tipo: 'opcion', opciones }] }) as unknown as PlantillaGuardada
  const conDos = catalogo([conLineas('v2', 2, [{ valor: 'domi', etiqueta: 'Domi nueva' }])], [conLineas('v1', 1, [{ valor: 'domi', etiqueta: 'Domi' }, 'Suelta'])])

  it('sale con la etiqueta de la versión del lote', () => {
    expect(etiquetaLinea(conDos, lote({ linea: 'domi' }))).toBe('Domi')
    expect(etiquetaLinea(conDos, lote({ linea: 'domi', plantilla_id: 'v2' }))).toBe('Domi nueva')
    expect(etiquetaLinea(conDos, lote({ linea: 'Suelta' }))).toBe('Suelta')
  })

  it('nunca enseña el valor guardado: sin etiqueta, nulo', () => {
    expect(etiquetaLinea(conDos, lote({ linea: 'coral' }))).toBeNull()
    expect(etiquetaLinea(conDos, lote({ linea: null }))).toBeNull()
    expect(etiquetaLinea(catalogo([]), lote({ linea: 'domi' }))).toBeNull()
  })
})

describe('Lo que sigue para cada lote', () => {
  const cargado = lote({ fecha: '2026-03-06', fecha_ingreso: '2026-03-05', estado: 'cargado' })

  it('de la incubadora pasa a nacedora el día 19: lo que entra en jueves pasa en martes', () => {
    expect(pasoSiguiente(cargado, '2026-03-23')).toEqual({ paso: 'nacedora', fecha: '2026-03-24', faltan: 1 })
    expect(pasoSiguiente(cargado, '2026-03-24')?.faltan).toBe(0)
    expect(pasoSiguiente(cargado, '2026-03-26')?.faltan).toBe(-2)
  })

  it('de la nacedora sigue el nacimiento, el día 21; ya eclosionado no sigue nada', () => {
    expect(pasoSiguiente({ ...cargado, estado: 'en_nacedora' }, '2026-03-25')).toEqual({ paso: 'nacimiento', fecha: '2026-03-26', faltan: 1 })
    expect(pasoSiguiente({ ...cargado, estado: 'eclosionado' }, '2026-03-25')).toBeNull()
  })

  it('sin fecha de ingreso cuenta desde la fecha de la captura', () => {
    expect(pasoSiguiente({ ...cargado, fecha_ingreso: null }, '2026-03-22')?.fecha).toBe('2026-03-25')
  })

  it('cuenta los que ya tocan y, de esos, los atrasados', () => {
    const nada = { nacedora: 0, nacimiento: 0, atrasados: { nacedora: 0, nacimiento: 0 } }
    const enNacedora = { ...cargado, estado: 'en_nacedora' as const }
    expect(lotesPorAtender([cargado, enNacedora], '2026-03-23')).toEqual(nada)
    expect(lotesPorAtender([cargado, enNacedora], '2026-03-24')).toEqual({ ...nada, nacedora: 1 })
    expect(lotesPorAtender([cargado, enNacedora], '2026-03-26')).toEqual({ nacedora: 1, nacimiento: 1, atrasados: { nacedora: 1, nacimiento: 0 } })
    expect(lotesPorAtender([{ ...cargado, estado: 'eclosionado' }], '2026-03-26')).toEqual(nada)
  })

  it('después de 30 días un lote ya no cuenta', () => {
    expect(lotesPorAtender([cargado], '2026-04-04').nacedora).toBe(1)
    expect(lotesPorAtender([cargado, { ...cargado, estado: 'en_nacedora' }], '2026-04-05')).toMatchObject({ nacedora: 0, nacimiento: 0 })
  })
})

describe('Lote con algo que espera enviarse en este celular', () => {
  const cargado = lote({ fecha: '2026-03-05', fecha_ingreso: '2026-03-05', estado: 'cargado' })
  const enNacedora = lote({ ...cargado, estado: 'en_nacedora' })
  const carga = { huevos_ingresados: 900 }

  it.each([
    ['la nacedora', { ...carga, nacedora: 'a1' }, 'en_nacedora'],
    ['la fecha a nacedora', { ...carga, fecha_nacedora: '2026-03-24' }, 'en_nacedora'],
    ['los nacidos vivos, aunque sean cero', { ...carga, nacidos_vivos: 0 }, 'eclosionado'],
    ['solo la carga', carga, 'cargado'],
    ['nada', undefined, 'cargado'],
  ] as const)('cargado, si lo que espera trae %s', (_, datos, estado) => {
    expect(loteAlEnviar(cargado, datos).estado).toBe(estado)
  })

  it('de la nacedora solo pasa a eclosionado, con los nacidos vivos; nunca regresa', () => {
    expect(loteAlEnviar(enNacedora, { ...carga, nacidos_vivos: 700 }).estado).toBe('eclosionado')
    expect(loteAlEnviar(enNacedora, { ...carga, fecha_eclosion: '2026-03-26' }).estado).toBe('en_nacedora')
    expect(loteAlEnviar(enNacedora, carga).estado).toBe('en_nacedora')
    expect(loteAlEnviar({ ...cargado, estado: 'eclosionado' }, { nacedora: 'a1' }).estado).toBe('eclosionado')
  })

  it('con el paso a nacedora por enviar, el nacimiento sí cuenta cuando le toca', () => {
    const lotes = [loteAlEnviar(cargado, { nacedora: 'a1' })]
    expect(lotesPorAtender(lotes, '2026-03-25')).toMatchObject({ nacedora: 0, nacimiento: 0 })
    expect(lotesPorAtender(lotes, '2026-03-26')).toMatchObject({ nacedora: 0, nacimiento: 1 })
  })
})
