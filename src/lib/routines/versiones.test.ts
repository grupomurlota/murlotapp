import { describe, expect, it } from 'vitest'
import { diasConFaltantes } from '../../features/centros/diasAnteriores'
import { faltantesEnCentro } from '../../features/centros/firmaInforme'
import { plantillasDelCentro, rutinasDeHoy, rutinasPorEvento } from '../../features/centros/rutinasCentro'
import { cumplimientoDelPeriodo, type CatalogoRed } from '../mando/cumplimiento'
import type { InformeSemanal } from '../mando/informe'
import type { CatalogoCentro } from '../offline/cache'
import type { PlantillaRutinaFila } from '../supabase/tipos'
import { plantillasDelDia } from './versiones'

/* Todo inventado. «Hoy» es el jueves 17 de diciembre de 2026. */
const HOY = '2026-12-17'
const v = (id: string, vigente = false, vigente_desde: string | null = null, anterior_id: string | null = null) => ({ id, vigente, vigente_desde, anterior_id })
const usadas = (todas: ReturnType<typeof v>[], ...fechas: string[]) => fechas.map((f) => plantillasDelDia(todas, f).map((p) => p.id).join())

describe('la versión de cada día', () => {
  it('un cambio que entra mañana no se usa hoy, y ayer se queda como estaba', () => {
    const todas = [v('a'), v('b', true, '2026-12-18', 'a')]
    expect(usadas(todas, '2026-12-16', HOY, '2026-12-18', '2026-12-25')).toEqual(['a', 'a', 'b', 'b'])
    expect(plantillasDelDia(todas, HOY)[0]!.vigente).toBe(true)
  })

  it('dos publicaciones el mismo día: mañana entra la última y hoy sigue la primera de todas', () => {
    expect(usadas([v('a'), v('b', false, '2026-12-18', 'a'), v('c', true, '2026-12-18', 'b')], HOY, '2026-12-18')).toEqual(['a', 'c'])
  })

  it('regresar hoy entra hoy, aunque la que se deshace fuera a entrar mañana', () => {
    expect(usadas([v('a'), v('b', false, '2026-12-18', 'a'), v('c', true, HOY, 'b')], '2026-12-16', HOY, '2026-12-18')).toEqual(['a', 'c', 'c'])
  })

  it('si falta la anterior, o la base todavía no tiene las columnas, da la vigente', () => {
    expect(usadas([v('b', true, '2026-12-18', 'a')], HOY)).toEqual(['b'])
    expect(plantillasDelDia([{ id: 'a', vigente: false }, { id: 'b', vigente: true }], HOY)).toEqual([{ id: 'b', vigente: true }])
  })
})

describe('un cambio de días o de centros no toca lo que ya pasó', () => {
  const CENTROS = [{ id: 'c-ver', codigo: 'VER', nombre: 'Prueba uno', activo: true }, { id: 'c-tet', codigo: 'TET', nombre: 'Prueba dos', activo: true }]
  const rutina = (cambios: Partial<PlantillaRutinaFila>) =>
    ({ codigo: 'R-26', version: 1, vigente: true, nombre: 'Apertura', modulo: 'centro', centros: ['VER'], frecuencia: { tipo: 'diaria' }, por: 'centro', roles_captura: ['responsable_centro'], campos: [], fase: 1, ...cambios }) as PlantillaRutinaFila
  const antes = [rutina({ id: 'v1' })]
  // Desde mañana, sin viernes y también en el otro centro.
  const despues = [
    rutina({ id: 'v1', vigente: false }),
    rutina({ id: 'v101', version: 101, frecuencia: { tipo: 'semanal', dias: [0, 1, 2, 3, 4, 6] }, centros: ['VER', 'TET'], vigente_desde: '2026-12-18', anterior_id: 'v1' }),
  ]
  const red = (plantillas: PlantillaRutinaFila[]) => ({ centros: CENTROS, modulos: [], areas: [], parvadas: [], planSemanal: [], plantillas }) as unknown as CatalogoRed
  const celular = (todas: PlantillaRutinaFila[], centro = CENTROS[0]!) =>
    ({ ...red(todas), centroId: centro.id, centro: { ...centro, fecha_arranque: '2026-12-01' }, tareas: [], plantillas: todas.filter((p) => p.vigente), plantillasAnteriores: todas.filter((p) => !p.vigente), sincronizadoEn: null }) as unknown as CatalogoCentro

  it('el cumplimiento de 30 días da lo mismo en los dos centros', () => {
    for (const centro of CENTROS) {
      const de = (p: PlantillaRutinaFila[]) => cumplimientoDelPeriodo(red(p), centro, HOY, [], '2026-11-01')
      expect(de(despues)).toEqual(de(antes))
    }
    // Y desde mañana, viernes, ya cuenta el cambio.
    expect(cumplimientoDelPeriodo(red(despues), CENTROS[0]!, '2026-12-19', [], '2026-11-01', 3).map((d) => d.esperadas)).toEqual([1, 0, 1])
    expect(cumplimientoDelPeriodo(red(despues), CENTROS[1]!, '2026-12-19', [], '2026-11-01', 3).map((d) => d.esperadas)).toEqual([0, 0, 1])
  })

  it('los faltantes de Hoy y los del informe también, y cada día abre con su versión', () => {
    for (const centro of CENTROS) {
      const faltan = (p: PlantillaRutinaFila[]) => diasConFaltantes(celular(p, centro), centro, HOY, undefined, []).map((d) => [d.fecha, d.rutinas.length])
      expect(faltan(despues)).toEqual(faltan(antes))
      const informe = { arranque: '2026-12-01', tareas: [] } as unknown as InformeSemanal
      const semana = (p: PlantillaRutinaFila[]) => faltantesEnCentro(celular(p, centro), centro, '2026-12-12', informe, []).faltan.map((f) => f.fecha)
      expect(semana(despues)).toEqual(semana(antes))
    }
    const dia = (fecha: string) => rutinasDeHoy(celular(despues), CENTROS[0]!, fecha).map((r) => r.plantilla.id)
    expect([dia('2026-12-11'), dia(HOY), dia('2026-12-18'), dia('2026-12-19')]).toEqual([['v1'], ['v1'], [], ['v101']])
    expect(plantillasDelCentro(celular(despues), CENTROS[1]!, HOY)).toEqual([])
  })

  it('en Capturar, la rutina por evento es la de hoy', () => {
    const manana = '2999-01-01'
    const todas = [rutina({ id: 'v1', vigente: false, frecuencia: { tipo: 'por_evento' } }), rutina({ id: 'v101', version: 101, frecuencia: { tipo: 'por_evento' }, vigente_desde: manana, anterior_id: 'v1' })]
    expect(rutinasPorEvento(celular(todas), CENTROS[0]!).flatMap((g) => g.plantillas.map((p) => p.id))).toEqual(['v1'])
  })
})
