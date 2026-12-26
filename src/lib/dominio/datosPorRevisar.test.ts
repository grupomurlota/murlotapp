import { describe, expect, it } from 'vitest'
import { agruparPorRevisar, describirPorRevisar, puedeRevisar, type DatoPorRevisar } from './datosPorRevisar'

/* Cómo se dicen los datos por revisar (RF-CEN-07). Todo inventado. */
let n = 0
const dato = (cambios: Partial<DatoPorRevisar>): DatoPorRevisar => ({
  clave: `k${(n += 1)}`, regla: 'km', tipo: 'cero', centro_id: 'c1', lugar: 'Camioneta 1', captura_id: 'x', desde: '2026-03-11', hasta: '2026-03-11', cuantas: 1,
  km_antes: null, km_despues: null, motivo: null, revisado_por: null, revisado_en: null, ...cambios,
})
const decir = (...datos: Partial<DatoPorRevisar>[]) => agruparPorRevisar(datos.map(dato)).map((g) => Object.values(describirPorRevisar(g)).join(' | '))

describe('datos por revisar', () => {
  it('cada hallazgo, en palabras', () => {
    const REP = { lugar: 'REP-01' }
    expect(decir({ ...REP, regla: 'repite', tipo: 'repite', cuantas: 4, desde: '2026-03-08' })).toEqual(['REP-01: los mismos números 4 días | Del 8 al 11 de marzo. Si nada cambió, está bien.'])
    expect(decir({ ...REP, regla: 'repite', tipo: 'repite', cuantas: 3, desde: '2026-02-27', hasta: '2026-03-01' })[0]).toContain('Del 27 de febrero al 1 de marzo.')
    expect(decir({ ...REP, regla: 'vacia', tipo: 'aves' })).toEqual(['REP-01: bitácora con 0 aves | 11 de marzo. Si ya no hay aves, cierra la parvada.'])
    expect(decir({ lugar: 'Caseta 1', regla: 'incompleta', tipo: 'incompleta' })).toEqual(['Caseta 1: faltan datos | 11 de marzo.'])
    expect(decir({ tipo: 'atras', km_antes: 45300, km_despues: 45120 })).toEqual(['Camioneta 1: el kilometraje va para atrás | 11 de marzo. Iba en 45,300 y el siguiente viaje empezó en 45,120.'])
    expect(decir({ tipo: 'salto', km_antes: 45300, km_despues: 57300 })).toEqual(['Camioneta 1: 12,000 km de un jalón | 11 de marzo. De 45,300 a 57,300. Puede sobrar un número o faltar un viaje.'])
    expect(decir({ tipo: 'sin_regreso' })).toEqual(['Camioneta 1: falta el kilometraje de regreso | Viaje del 11 de marzo.'])
    expect(decir({})).toEqual(['Camioneta 1: viaje de 0 km | 11 de marzo.'])
  })

  it('las vacías del mismo lugar se juntan; las de otro lugar, tipo o centro no', () => {
    const sin = { regla: 'vacia', tipo: 'alimento', lugar: 'REP-01' } as const
    expect(decir({ ...sin, hasta: '2026-03-09' }, sin, { ...sin, hasta: '2026-03-10' })).toEqual(['REP-01: sin alimento anotado | En 3 días.'])
    expect(decir(sin, { ...sin, lugar: 'REP-02' }, { ...sin, tipo: 'aves' }, { ...sin, centro_id: 'c2' })).toHaveLength(4)
  })

  it('en un renglón no caben más claves de las que acepta la base', () => {
    const muchos = Array.from({ length: 90 }, () => dato({ regla: 'incompleta', tipo: 'incompleta' }))
    const grupos = agruparPorRevisar(muchos)
    expect(Math.max(...grupos.map((g) => g.length))).toBeLessThanOrEqual(40)
    expect(new Set(grupos.flat().map((d) => d.clave)).size).toBe(90)
  })

  it('logística solo revisa kilometraje, el MVZ solo bitácoras y campo nada', () => {
    const [bitacora, km] = [{ regla: 'repite' }, { regla: 'km' }] as const
    const de = (rol: 'logistica' | 'mvz' | 'campo' | 'responsable_centro' | 'direccion') => [puedeRevisar(bitacora, [rol]), puedeRevisar(km, [rol])]
    expect(de('logistica')).toEqual([false, true])
    expect(de('mvz')).toEqual([true, false])
    expect(de('campo')).toEqual([false, false])
    expect(de('responsable_centro')).toEqual([true, true])
    expect(de('direccion')).toEqual([true, true])
  })
})
