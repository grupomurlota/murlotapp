// @vitest-environment node
/**
 * Las migraciones de plantillas (0005_plantillas_fase1.sql y las versiones nuevas que genere el
 * importador) se aplican en PostgreSQL (PGlite) sobre 0001–0004, dejan vigentes las mismas
 * plantillas que usa la app sin señal y se pueden volver a correr en orden sin duplicar.
 * Las tareas del día calculadas en el celular caben tal cual en public.tareas_rutina (la base
 * comprueba que su id sea el mismo UUID v5).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { leerMigracionesDePlantillas } from '../../../scripts/importar-catalogo.ts'
import { crearBaseDePrueba, type BaseDePrueba } from '../../../supabase/tests/harness'
import { filaAPlantilla, type FilaPlantilla } from './catalogo'
import { PLANTILLAS_FASE_1 } from './plantillasFase1'
import { generarTareasDelDia, type AreaParaTareas, type ModuloParaTareas, type ParvadaParaTareas, type PlanSemanalParaTareas } from './tareas'

let base: BaseDePrueba

beforeAll(async () => {
  base = await crearBaseDePrueba({ demo: true })
})

afterAll(async () => {
  await base?.cerrar()
})

/** Plantillas vigentes en la base (una por código). */
async function filas(): Promise<Array<FilaPlantilla & { id: string }>> {
  const r = await base.db.query<FilaPlantilla & { id: string }>(
    `select id, codigo, version, vigente, nombre, modulo, centros, frecuencia, frecuencia_texto, por,
            quien_captura, roles_captura::text[] as roles_captura, campos, validaciones, foto, sop, indicador, fase
       from public.plantillas_rutina where vigente order by codigo`,
  )
  return r.rows
}

describe('migraciones de plantillas', () => {
  it('dejan vigentes las plantillas de fase 1, iguales a las de la app', async () => {
    const enBase = await filas()
    expect(enBase.map((f) => f.codigo)).toEqual(PLANTILLAS_FASE_1.map((p) => p.codigo))
    for (const fila of enBase) {
      const esperada = PLANTILLAS_FASE_1.find((p) => p.codigo === fila.codigo)
      expect(filaAPlantilla(fila)).toEqual(esperada)
    }
  })

  it('R-05 y R-07 tienen versión 2; la anterior se conserva sin vigencia y las demás no cambian', async () => {
    const r = await base.db.query<{ codigo: string; version: number; vigente: boolean }>(
      'select codigo, version, vigente from public.plantillas_rutina order by codigo, version',
    )
    const conDos = r.rows.filter((p) => p.version > 1 || !p.vigente)
    expect(conDos).toEqual([
      { codigo: 'R-05', version: 1, vigente: false },
      { codigo: 'R-05', version: 2, vigente: true },
      { codigo: 'R-07', version: 1, vigente: false },
      { codigo: 'R-07', version: 2, vigente: true },
    ])
    expect(r.rows).toHaveLength(PLANTILLAS_FASE_1.length + 2)
  })

  it('se pueden volver a aplicar en orden sin duplicar ni romper la vigencia', async () => {
    const contar = async () =>
      (
        await base.db.query<{ n: number; vigentes: number }>(
          'select count(*)::int as n, count(*) filter (where vigente)::int as vigentes from public.plantillas_rutina',
        )
      ).rows[0]
    const antes = await contar()
    for (const m of leerMigracionesDePlantillas()) await base.db.exec(m.sql)
    expect(await contar()).toEqual(antes)
    expect(antes?.vigentes).toBe(PLANTILLAS_FASE_1.length)
    expect((await filas()).map((f) => `${f.codigo}@${f.version}`)).toEqual(PLANTILLAS_FASE_1.map((p) => `${p.codigo}@${p.version}`))
  })

  it('las tareas del día de Veranda (datos demo) caben en tareas_rutina con su id determinista', async () => {
    const ver = await base.idCentro('VER')
    const [modulos, areas, parvadas, plan, enBase] = await Promise.all([
      base.db.query<ModuloParaTareas>('select id, centro_id, tipo::text as tipo, activo from public.modulos_centro where centro_id = $1', [ver]),
      base.db.query<AreaParaTareas>('select id, centro_id, modulo_id, activa, archivado_en from public.areas where centro_id = $1 order by nombre', [ver]),
      base.db.query<ParvadaParaTareas>(
        'select id, centro_id, area_id, activa, etapa::text as etapa, archivado_en from public.parvadas where centro_id = $1 order by codigo',
        [ver],
      ),
      base.db.query<PlanSemanalParaTareas>('select centro_id, dia_semana, actividad from public.plan_semanal where centro_id = $1', [ver]),
      filas(),
    ])
    const tareas = generarTareasDelDia({
      centro: { id: ver, codigo: 'VER' },
      fecha: '2026-12-19', // sábado
      plantillas: enBase.map((f) => ({ ...filaAPlantilla(f), id: f.id })),
      planSemanal: plan.rows,
      areas: areas.rows,
      parvadas: parvadas.rows,
      modulos: modulos.rows,
    })
    // 3 reproductoras (R-01), 1 crecedora (R-02), apertura y cierre (R-19) y reporte semanal (R-21).
    expect(tareas.map((t) => t.plantilla.codigo)).toEqual(['R-01', 'R-01', 'R-01', 'R-02', 'R-19', 'R-21'])
    expect(tareas.every((t) => t.actividadDelDia === 'Informes')).toBe(true)

    const insertar = async () => {
      for (const t of tareas) {
        await base.db.query(
          `insert into public.tareas_rutina (id, centro_id, plantilla_id, plantilla_version, fecha, area_id, parvada_id)
           values ($1, $2, $3, $4, $5, $6, $7) on conflict (id) do nothing`,
          [t.id, ver, t.plantilla.id, t.plantilla.version, t.fecha, t.areaId ?? null, t.parvadaId ?? null],
        )
      }
    }
    await insertar()
    await insertar() // reenviar no duplica
    const r = await base.db.query<{ n: number }>("select count(*)::int as n from public.tareas_rutina where fecha = '2026-12-19'")
    expect(r.rows[0].n).toBe(tareas.length)
  })
})
