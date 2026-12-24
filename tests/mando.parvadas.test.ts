// @vitest-environment node
/**
 * El cumplimiento de días pasados no cambia al separar o cerrar una parvada (RF-MAN-02): cada una
 * cuenta solo entre su alta y su cierre. Datos inventados.
 */
import { describe, expect, it } from 'vitest'
import { cumplimientoDelPeriodo, porcentajeCumplimiento, type CatalogoRed, type TareaServidor } from '../src/lib/mando/cumplimiento'
import { PLANTILLAS_FASE_1 } from '../src/lib/routines/plantillasFase1'
import { idTarea, type ParvadaParaTareas } from '../src/lib/routines/tareas'
import type { Parvada, PlantillaRutinaFila } from '../src/lib/supabase/tipos'

const HOY = '2026-05-20'
const VER = { id: '00000000-0000-4000-8000-00000000c001', codigo: 'VER', nombre: 'Veranda', activo: true }

type ParvadaConFechas = Parvada & Pick<ParvadaParaTareas, 'fecha_alta' | 'cerrada_en' | 'origen_parvada_id' | 'creado_en'>

const parvada = (id: string, cambios: Partial<ParvadaConFechas> = {}): ParvadaConFechas => ({
  id, centro_id: VER.id, area_id: null, linea_id: null, codigo: id, lote_origen: null, fecha_nacimiento: '2026-03-01',
  hembras_iniciales: 100, machos_iniciales: 0, etapa: 'crecimiento', destino: null, activa: true, ...cambios,
})

const catalogo = (parvadas: Parvada[]): CatalogoRed => ({
  centros: [VER],
  modulos: [{ id: 'm-cre', centro_id: VER.id, tipo: 'crecedora', activo: true }],
  areas: [],
  parvadas,
  planSemanal: [],
  plantillas: PLANTILLAS_FASE_1.filter((p) => p.codigo === 'R-02') as unknown as PlantillaRutinaFila[],
})

const bitacora = (id: string, fecha: string): TareaServidor => ({ id: idTarea(VER.id, 'R-02', fecha, id), centro_id: VER.id, fecha, estado: 'enviada' })

/** Del 11 al 20 de mayo. */
const periodo = (parvadas: Parvada[], tareas: TareaServidor[]) => cumplimientoDelPeriodo(catalogo(parvadas), VER, HOY, tareas, '2026-05-01', 10)
const entre = (dias: ReturnType<typeof periodo>, desde: string, hasta: string) => dias.filter((d) => d.fecha >= desde && d.fecha <= hasta)

describe('cumplimiento de parvadas separadas y cerradas', () => {
  // La original se capturó todos los días; la otra faltó el 12 y el 15.
  const dias = ['2026-05-11', '2026-05-12', '2026-05-13', '2026-05-14', '2026-05-15', '2026-05-16', '2026-05-17', '2026-05-18', '2026-05-19']
  const tareas = [
    ...dias.map((f) => bitacora('p-una', f)),
    ...dias.filter((f) => f !== '2026-05-12' && f !== '2026-05-15').map((f) => bitacora('p-otra', f)),
  ]
  const antes = periodo([parvada('p-una'), parvada('p-otra')], tareas)

  it('cerrar hoy una parvada con fecha de hace 3 días no cambia el % de los días anteriores', () => {
    const despues = periodo([parvada('p-una'), parvada('p-otra', { activa: false, cerrada_en: '2026-05-17' })], tareas)
    const previos = entre(despues, '2026-05-11', '2026-05-16')
    expect(previos).toEqual(entre(antes, '2026-05-11', '2026-05-16'))
    // 10 de 12: no sube a 100 por borrar los días que le faltaron.
    expect(porcentajeCumplimiento(previos)).toBe(83)
    expect(entre(despues, '2026-05-17', HOY).map((d) => d.esperadas)).toEqual([1, 1, 1, 1])
  })

  it('separar hoy con fecha de hace 3 días no crea días faltantes', () => {
    const nueva = parvada('p-nueva', { fecha_alta: '2026-05-17', origen_parvada_id: 'p-una', creado_en: '2026-05-20T15:00:00Z' })
    const despues = periodo([parvada('p-una'), parvada('p-otra'), nueva], tareas)
    expect(entre(despues, '2026-05-11', '2026-05-19')).toEqual(entre(antes, '2026-05-11', '2026-05-19'))
    expect(entre(despues, HOY, HOY)[0]?.esperadas).toBe(3)
  })

  it('dar de alta hoy una parvada que nació hace meses no abre días faltantes', () => {
    const despues = periodo([parvada('p-una'), parvada('p-otra'), parvada('p-alta', { fecha_alta: HOY })], tareas)
    expect(entre(despues, '2026-05-11', '2026-05-19')).toEqual(entre(antes, '2026-05-11', '2026-05-19'))
    expect(entre(despues, HOY, HOY)[0]?.esperadas).toBe(3)
  })
})
