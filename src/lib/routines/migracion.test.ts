// @vitest-environment node
/**
 * Las migraciones de plantillas (0005_plantillas_fase1.sql y las versiones nuevas que genere el
 * importador) se aplican en PostgreSQL (PGlite) sobre 0001–0004, dejan vigentes las mismas
 * plantillas que usa la app sin señal y se pueden volver a correr en orden sin duplicar.
 * Las tareas del día calculadas en el celular caben tal cual en public.tareas_rutina (la base
 * comprueba que su id sea el mismo UUID v5).
 */
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { leerMigracionesDePlantillas } from '../../../scripts/importar-catalogo.ts'
import { crearBaseDePrueba, type BaseDePrueba } from '../../../supabase/tests/harness'
import { filaAPlantilla, type FilaPlantilla } from './catalogo'
import { PLANTILLAS_FASE_1 } from './plantillasFase1'
import { generarTareasDelDia, idTarea, type AreaParaTareas, type ModuloParaTareas, type ParvadaParaTareas, type PlanSemanalParaTareas } from './tareas'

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

  it('R-01, R-02, R-04, R-05, R-07, R-08, R-10, R-19 y R-21 tienen versión 2; la anterior se conserva sin vigencia y las demás no cambian', async () => {
    const r = await base.db.query<{ codigo: string; version: number; vigente: boolean }>(
      'select codigo, version, vigente from public.plantillas_rutina order by codigo, version',
    )
    const conDos = r.rows.filter((p) => p.version > 1 || !p.vigente)
    expect(conDos).toEqual(
      ['R-01', 'R-02', 'R-04', 'R-05', 'R-07', 'R-08', 'R-10', 'R-19', 'R-21'].flatMap((codigo) => [
        { codigo, version: 1, vigente: false },
        { codigo, version: 2, vigente: true },
      ]),
    )
    expect(r.rows).toHaveLength(PLANTILLAS_FASE_1.length + 9)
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
    // 3 reproductoras (R-01), 1 crecedora (R-02), cierre (R-19), informe semanal (R-21) y apertura (R-26).
    expect(tareas.map((t) => t.plantilla.codigo)).toEqual(['R-01', 'R-01', 'R-01', 'R-02', 'R-19', 'R-21', 'R-26'])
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

describe('regresar las rutinas de captura (supabase/emergencia)', () => {
  const REGRESO = readFileSync(new URL('../../../supabase/emergencia/regresar_plantillas_captura.sql', import.meta.url), 'utf8')
  const CODIGOS = ['R-04', 'R-10', 'R-19', 'R-26', 'R-27']
  const AREA_INC1 = 'de000000-0000-4000-8000-000000000107'
  const AREA_NACEDORA = 'de000000-0000-4000-8000-000000000108'
  let otra: BaseDePrueba

  beforeAll(async () => {
    otra = await crearBaseDePrueba({ demo: true })
  })
  afterAll(async () => {
    await otra?.cerrar()
  })
  const vigentes = async () =>
    (await otra.db.query<{ v: string }>(`select codigo || '@' || version as v from public.plantillas_rutina where vigente and codigo = any ($1) order by 1`, [CODIGOS])).rows.map((f) => f.v)

  it('deja vigentes las versiones anteriores, se puede correr dos veces y lo capturado con la nueva sigue y se termina', async () => {
    const campo = await otra.crearUsuarioDePrueba('campo.veranda@ejemplo.test', 'campo', 'VER')
    const centro = await otra.idCentro('VER')
    const lote = (await otra.db.query<{ id: string }>(`select id from public.plantillas_rutina where codigo = 'R-04' and version = 2`)).rows[0]!.id
    const id = randomUUID()
    const enviar = async (datos: Record<string, unknown>) => {
      const ahora = new Date().toISOString()
      const captura = {
        id, tarea_id: null, centro_id: centro, plantilla_id: lote, plantilla_version: 2, fecha: '2026-03-10', area_id: AREA_INC1, datos,
        campos_actualizados_en: Object.fromEntries(Object.keys(datos).map((k) => [k, ahora])), capturado_en: ahora, dispositivo: 'prueba',
      }
      return otra.comoUsuario(campo, async (tx) => (await tx.query<{ r: { resultado: string } }>('select public.enviar_captura($1::jsonb) as r', [JSON.stringify(captura)])).rows[0]?.r.resultado)
    }
    expect(await enviar({ incubadora: AREA_INC1, huevos_ingresados: 1000 })).toBe('creada')
    expect(await vigentes()).toEqual(['R-04@2', 'R-10@2', 'R-19@2', 'R-26@1', 'R-27@1'])
    const demas = async () => (await otra.db.query('select codigo, version, vigente from public.plantillas_rutina where not codigo = any ($1) order by 1, 2', [CODIGOS])).rows
    const antes = await demas()

    for (let vez = 0; vez < 2; vez += 1) {
      await otra.db.exec(REGRESO)
      expect(await vigentes()).toEqual(['R-04@1', 'R-10@1', 'R-19@1'])
    }
    expect(await demas()).toEqual(antes)

    expect(await enviar({ nacedora: AREA_NACEDORA, huevos_a_nacedora: 900 })).toBe('fusionada')
    expect(await enviar({ nacidos_vivos: 720 })).toBe('fusionada')
    const fin = await otra.db.query('select plantilla_version, huevos_a_nacedora, porcentaje_nacimiento::float as nacimiento from public.v_lotes_incubacion where id = $1', [id])
    expect(fin.rows).toEqual([{ plantilla_version: 2, huevos_a_nacedora: 900, nacimiento: 80 }])
  })

  it('sin las versiones que espera, o con una más nueva, no cambia nada', async () => {
    const nueva = `insert into public.plantillas_rutina (codigo, version, vigente, nombre, modulo, centros, frecuencia, frecuencia_texto, por, quien_captura, roles_captura, campos, validaciones, foto, sop, indicador, fase)
      select codigo, 3, false, nombre, modulo, centros, frecuencia, frecuencia_texto, por, quien_captura, roles_captura, campos, validaciones, foto, sop, indicador, fase
        from public.plantillas_rutina where codigo = 'R-10' and version = 2`
    const antes = await vigentes()
    await otra.db.exec(nueva)
    await expect(otra.db.exec(REGRESO)).rejects.toThrow(/versión más nueva/)
    await otra.db.exec('rollback')
    expect(await vigentes()).toEqual(antes)

    const anterior = await crearBaseDePrueba({ migraciones: (archivo) => archivo < '0023' })
    try {
      await expect(anterior.db.exec(REGRESO)).rejects.toThrow(/Falta aplicar 0023/)
    } finally {
      await anterior.cerrar()
    }
  })
})

describe('regresar las rutinas de alimento e inventario (supabase/emergencia)', () => {
  const REGRESO = readFileSync(new URL('../../../supabase/emergencia/regresar_plantillas_alimento.sql', import.meta.url), 'utf8')
  const CODIGOS = ['R-01', 'R-02', 'R-08']
  let otra: BaseDePrueba

  beforeAll(async () => {
    otra = await crearBaseDePrueba()
  })
  afterAll(async () => {
    await otra?.cerrar()
  })
  const vigentes = async () =>
    (await otra.db.query<{ v: string }>(`select codigo || '@' || version as v from public.plantillas_rutina where vigente and codigo = any ($1) order by 1`, [CODIGOS])).rows.map((f) => f.v)
  const demas = async () => (await otra.db.query('select codigo, version, vigente from public.plantillas_rutina where not codigo = any ($1) order by 1, 2', [CODIGOS])).rows

  it('deja vigentes las versiones 1, se puede correr dos veces y un conteo hecho con la 2 se acepta y cuenta', async () => {
    const campo = await otra.crearUsuarioDePrueba('campo.bodega@ejemplo.test', 'campo', 'VER')
    const centro = await otra.idCentro('VER')
    const nueva = (await otra.db.query<{ id: string }>(`select id from public.plantillas_rutina where codigo = 'R-08' and version = 2`)).rows[0]!.id
    expect(await vigentes()).toEqual(['R-01@2', 'R-02@2', 'R-08@2'])
    const antes = await demas()
    for (let vez = 0; vez < 2; vez += 1) {
      await otra.db.exec(REGRESO)
      expect(await vigentes()).toEqual(['R-01@1', 'R-02@1', 'R-08@1'])
    }
    expect(await demas()).toEqual(antes)

    const datos = { producto: 'Maíz', tipo_movimiento: 'conteo', cantidad: 3, unidad: 'bulto_40' }
    const ahora = new Date().toISOString()
    const existencia = await otra.comoUsuario(campo, async (tx) => {
      await tx.query('select public.enviar_captura($1::jsonb)', [
        JSON.stringify({
          id: randomUUID(), tarea_id: null, centro_id: centro, plantilla_id: nueva, plantilla_version: 2, fecha: '2026-03-10', datos,
          campos_actualizados_en: Object.fromEntries(Object.keys(datos).map((k) => [k, ahora])), capturado_en: ahora, dispositivo: 'prueba',
        }),
      ])
      return (await tx.query(`select producto, existencia::float8 from public.v_existencias`)).rows
    })
    expect(existencia).toEqual([{ producto: 'Maíz', existencia: 120 }])
  })

  it('sin las versiones que espera, o con una más nueva, no cambia nada', async () => {
    const antes = await vigentes()
    await otra.db.exec(`insert into public.plantillas_rutina (codigo, version, vigente, nombre, modulo, centros, frecuencia, frecuencia_texto, por, quien_captura, roles_captura, campos, validaciones, foto, sop, indicador, fase)
      select codigo, 3, false, nombre, modulo, centros, frecuencia, frecuencia_texto, por, quien_captura, roles_captura, campos, validaciones, foto, sop, indicador, fase
        from public.plantillas_rutina where codigo = 'R-08' and version = 2`)
    await expect(otra.db.exec(REGRESO)).rejects.toThrow(/versión más nueva/)
    await otra.db.exec('rollback')
    expect(await vigentes()).toEqual(antes)

    const anterior = await crearBaseDePrueba({ migraciones: (archivo) => archivo < '0029' })
    try {
      await expect(anterior.db.exec(REGRESO)).rejects.toThrow(/Falta aplicar 0029/)
    } finally {
      await anterior.cerrar()
    }
  })
})

describe('regresar la firma del informe (supabase/emergencia)', () => {
  const REGRESO = readFileSync(new URL('../../../supabase/emergencia/regresar_plantilla_informe.sql', import.meta.url), 'utf8')
  const CORTE = '2026-03-14'
  let otra: BaseDePrueba

  beforeAll(async () => {
    otra = await crearBaseDePrueba()
  })
  afterAll(async () => {
    await otra?.cerrar()
  })
  const versiones = async (cuales: string) =>
    (await otra.db.query<{ v: string }>(`select codigo || '@' || version as v from public.plantillas_rutina where vigente and codigo ${cuales} 'R-21' order by 1`)).rows.map((f) => f.v)

  it('deja vigente la versión 1, se puede correr dos veces, y se firma con la 1 y con la 2 que venía en camino', async () => {
    const responsable = await otra.crearUsuarioDePrueba('responsable.informe@ejemplo.test', 'responsable_centro', 'VER')
    const centro = await otra.idCentro('VER')
    const demas = await versiones('<>')
    expect(await versiones('=')).toEqual(['R-21@2'])
    for (let vez = 0; vez < 2; vez += 1) {
      await otra.db.exec(REGRESO)
      expect(await versiones('=')).toEqual(['R-21@1'])
    }
    expect(await versiones('<>')).toEqual(demas)

    for (const [version, corte] of [[1, CORTE], [2, '2026-03-21']] as const) {
      const plantilla = (await otra.db.query<{ id: string }>(`select id from public.plantillas_rutina where codigo = 'R-21' and version = $1`, [version])).rows[0]!.id
      const id = idTarea(centro, 'R-21', corte)
      const datos = { comentario: 'Semana tranquila', firma: true }
      const firma = await otra.comoUsuario(responsable, async (tx) => {
        await tx.query('select public.enviar_captura($1::jsonb)', [
          JSON.stringify({
            id, tarea_id: id, centro_id: centro, plantilla_id: plantilla, plantilla_version: version, fecha: corte, datos,
            campos_actualizados_en: { comentario: `${corte}T16:00:00Z`, firma: `${corte}T16:00:00Z` }, capturado_en: `${corte}T16:00:00Z`, dispositivo: 'prueba',
          }),
        ])
        return (await tx.query<{ firma: Record<string, unknown> }>(`select public.informe_semanal($1, $2::date) -> 'firma' as firma`, [centro, corte])).rows[0]!.firma
      })
      expect(firma).toMatchObject({ comentario: 'Semana tranquila', contenido: { corte } })
    }
  })

  it('sin las versiones que espera, o con una más nueva, no cambia nada', async () => {
    const antes = await versiones('=')
    await otra.db.exec(`insert into public.plantillas_rutina (codigo, version, vigente, nombre, modulo, centros, frecuencia, frecuencia_texto, por, quien_captura, roles_captura, campos, validaciones, foto, sop, indicador, fase)
      select codigo, 3, false, nombre, modulo, centros, frecuencia, frecuencia_texto, por, quien_captura, roles_captura, campos, validaciones, foto, sop, indicador, fase
        from public.plantillas_rutina where codigo = 'R-21' and version = 2`)
    await expect(otra.db.exec(REGRESO)).rejects.toThrow(/versión más nueva/)
    await otra.db.exec('rollback')
    expect(await versiones('=')).toEqual(antes)

    const anterior = await crearBaseDePrueba({ migraciones: (archivo) => archivo < '0031' })
    try {
      await expect(anterior.db.exec(REGRESO)).rejects.toThrow(/Falta aplicar 0031/)
    } finally {
      await anterior.cerrar()
    }
  })
})
