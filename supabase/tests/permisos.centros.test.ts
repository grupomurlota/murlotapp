// @vitest-environment node
/**
 * Pruebas de permisos por fila del bloque 1 (RF-CEN-01, RF-CEN-02, RF-CEN-03):
 * módulos, áreas, líneas genéticas, plan semanal, parvadas, plantillas de rutina
 * y tareas del día (migración 0004). Demuestran, rol por rol, que nadie ve ni
 * edita lo que no le toca. Usa el seed y supabase/seed/demo.sql: todo inventado.
 */
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Transaction } from '@electric-sql/pglite'
import { idTarea } from '../../src/lib/routines/tareas'
import { crearBaseDePrueba, type BaseDePrueba } from './harness'

let base: BaseDePrueba

const u = {
  admin: '',
  direccion: '',
  mvz: '',
  comercial: '',
  compras: '',
  respVer: '',
  campoVer: '',
  formacionVer: '',
  respCdmx: '',
  campoCdmx: '',
  logisticaCdmx: '',
  administracion: '',
  clienteVer: '',
}
let VER = ''
let CDMX = ''
let plantillaId = ''

interface PlantillaDePrueba {
  id: string
  codigo: string
  version: number
  por: 'centro' | 'area' | 'parvada'
}
/** R-99 (de prueba, roles campo y responsable_centro, por área). */
let R99: PlantillaDePrueba
/** Plantillas reales de 0005: R-02 bitácora (campo, responsable), R-19 cierre (solo responsable), R-14 vehículos (solo logística). */
let R02: PlantillaDePrueba
let R19: PlantillaDePrueba
let R14: PlantillaDePrueba

// Áreas de supabase/seed/demo.sql (UUID fijos, inventados).
const AREA_REPRO1_VER = 'de000000-0000-4000-8000-000000000101'
const AREA_CORRAL1_CDMX = 'de000000-0000-4000-8000-000000000201'
const PARVADA_REP_DOMI_VER = 'de000000-0000-4000-8000-000000000301'

const TABLAS_BLOQUE_1 = [
  'public.modulos_centro',
  'public.areas',
  'public.lineas_geneticas',
  'public.plan_semanal',
  'public.parvadas',
  'public.plantillas_rutina',
  'public.tareas_rutina',
]

async function filas<T>(tx: Transaction, sql: string, params: unknown[] = []): Promise<T[]> {
  return (await tx.query<T>(sql, params)).rows
}

async function centrosVisibles(uid: string, tabla: string): Promise<string[]> {
  return base.comoUsuario(uid, async (tx) =>
    (
      await filas<{ codigo: string }>(
        tx,
        `select distinct c.codigo from ${tabla} t join public.centros c on c.id = t.centro_id order by c.codigo`,
      )
    ).map((f) => f.codigo),
  )
}

async function crearParvada(uid: string, centroId: string, codigo: string, areaId: string | null = null) {
  return base.comoUsuario(uid, (tx) =>
    tx.query(
      `insert into public.parvadas (centro_id, area_id, codigo, fecha_nacimiento, hembras_iniciales, etapa)
       values ($1, $2, $3, '2026-11-02', 300, 'iniciacion')`,
      [centroId, areaId, codigo],
    ),
  )
}

// Cada tarea de prueba lleva su propia fecha para que su id determinista no choque con otra.
let diasUsados = 0
function fechaUnica(): string {
  diasUsados += 1
  return new Date(Date.UTC(2027, 0, diasUsados)).toISOString().slice(0, 10)
}

async function crearTarea(
  uid: string,
  centroId: string,
  opciones: {
    estado?: string
    areaId?: string | null
    parvadaId?: string | null
    fecha?: string
    plantilla?: PlantillaDePrueba
    /** Para probar que la base rechaza un id que no es el determinista. */
    idForzado?: string
  } = {},
): Promise<string> {
  const plantilla = opciones.plantilla ?? R99
  const fecha = opciones.fecha ?? fechaUnica()
  const lugar = plantilla.por === 'area' ? opciones.areaId : plantilla.por === 'parvada' ? opciones.parvadaId : null
  const id = opciones.idForzado ?? idTarea(centroId, plantilla.codigo, fecha, lugar ?? null)
  await base.comoUsuario(uid, (tx) =>
    tx.query(
      `insert into public.tareas_rutina (id, centro_id, plantilla_id, plantilla_version, fecha, area_id, parvada_id, estado)
       values ($1, $2, $3, $8, $4::date, $5, $6, $7::public.estado_tarea)
       on conflict (id) do nothing`,
      [id, centroId, plantilla.id, fecha, opciones.areaId ?? null, opciones.parvadaId ?? null, opciones.estado ?? 'pendiente', plantilla.version],
    ),
  )
  return id
}

async function contarTareas(uid: string): Promise<number> {
  return base.comoUsuario(uid, async (tx) =>
    (await filas<{ n: number }>(tx, 'select count(*)::int as n from public.tareas_rutina'))[0]?.n ?? 0,
  )
}

async function tarea(id: string) {
  const res = await base.db.query<{ estado: string; revisada_por: string | null; motivo_omision: string | null }>(
    'select estado::text as estado, revisada_por, motivo_omision from public.tareas_rutina where id = $1',
    [id],
  )
  return res.rows[0]
}

beforeAll(async () => {
  base = await crearBaseDePrueba({ demo: true })
  VER = await base.idCentro('VER')
  CDMX = await base.idCentro('CDMX')
  u.admin = await base.crearUsuarioDePrueba('admin@ejemplo.test', 'admin_app', null)
  u.direccion = await base.crearUsuarioDePrueba('direccion@ejemplo.test', 'direccion', null)
  u.mvz = await base.crearUsuarioDePrueba('mvz@ejemplo.test', 'mvz', null)
  u.comercial = await base.crearUsuarioDePrueba('comercial@ejemplo.test', 'comercial', null)
  u.compras = await base.crearUsuarioDePrueba('compras@ejemplo.test', 'compras', null)
  u.respVer = await base.crearUsuarioDePrueba('resp.veranda@ejemplo.test', 'responsable_centro', 'VER')
  u.campoVer = await base.crearUsuarioDePrueba('campo.veranda@ejemplo.test', 'campo', 'VER')
  u.formacionVer = await base.crearUsuarioDePrueba('formacion.veranda@ejemplo.test', 'formacion', 'VER')
  u.respCdmx = await base.crearUsuarioDePrueba('resp.cdmx@ejemplo.test', 'responsable_centro', 'CDMX')
  u.campoCdmx = await base.crearUsuarioDePrueba('campo.cdmx@ejemplo.test', 'campo', 'CDMX')
  u.logisticaCdmx = await base.crearUsuarioDePrueba('logistica.cdmx@ejemplo.test', 'logistica', 'CDMX')
  u.administracion = await base.crearUsuarioDePrueba('administracion@ejemplo.test', 'administracion', null)
  // Cliente (productor inventado) ligado a su organización.
  const org = await base.db.query<{ id: string }>(
    `insert into public.organizaciones (nombre, tipo) values ('Granja Prueba', 'productor') returning id`,
  )
  u.clienteVer = await base.crearUsuarioDePrueba('cliente.veranda@ejemplo.test', 'cliente_usuario', null, {
    organizacionId: org.rows[0]?.id,
  })

  // Plantilla de prueba (R-99 no existe en el catálogo: no choca con 0005).
  const res = await base.db.query<{ id: string }>(
    `insert into public.plantillas_rutina
       (codigo, nombre, modulo, centros, frecuencia, por, roles_captura, campos, foto, fase)
     values ('R-99', 'Rutina de prueba', 'Centro', array['VER', 'CDMX'], '{"tipo": "diaria"}', 'area',
             array['campo', 'responsable_centro']::public.rol_app[],
             '[{"id": "obs", "etiqueta": "Observaciones", "tipo": "texto"}]', 'no', 1)
     returning id`,
  )
  plantillaId = res.rows[0]?.id ?? ''
  R99 = { id: plantillaId, codigo: 'R-99', version: 1, por: 'area' }

  const reales = await base.db.query<PlantillaDePrueba>(
    `select id, codigo, version, por from public.plantillas_rutina where codigo in ('R-02', 'R-14', 'R-19') and vigente`,
  )
  const real = (codigo: string): PlantillaDePrueba => {
    const fila = reales.rows.find((f) => f.codigo === codigo)
    if (!fila) throw new Error(`Falta la plantilla ${codigo} de 0005`)
    return fila
  }
  R02 = real('R-02')
  R19 = real('R-19')
  R14 = real('R-14')
})

afterAll(async () => {
  await base?.cerrar()
})

describe('estructura de seguridad del bloque 1', () => {
  it('las tablas nuevas tienen RLS, auditoría y ningún permiso para anon', async () => {
    const res = await base.db.query<{ tabla: string; rls: boolean; auditada: boolean; anon: boolean }>(
      `select t as tabla,
              c.relrowsecurity as rls,
              exists (select 1 from pg_trigger g join pg_proc p on p.oid = g.tgfoid
                      where g.tgrelid = c.oid and p.proname = 'auditar') as auditada,
              (has_table_privilege('anon', c.oid, 'select') or has_table_privilege('anon', c.oid, 'insert')
                or has_table_privilege('anon', c.oid, 'update') or has_table_privilege('anon', c.oid, 'delete')) as anon
       from unnest($1::text[]) as t
       join pg_class c on c.oid = t::regclass`,
      [TABLAS_BLOQUE_1],
    )
    expect(res.rows).toHaveLength(TABLAS_BLOQUE_1.length)
    for (const fila of res.rows) {
      expect(fila, fila.tabla).toMatchObject({ rls: true, auditada: true, anon: false })
    }
  })

  it('anon no lee ni escribe nada del bloque 1', async () => {
    for (const tabla of TABLAS_BLOQUE_1) {
      await expect(base.comoAnon((tx) => tx.query(`select * from ${tabla}`))).rejects.toThrow(/permission denied/)
    }
    await expect(
      base.comoAnon((tx) =>
        tx.query(
          `insert into public.tareas_rutina (id, centro_id, plantilla_id, plantilla_version, fecha)
           values ($1, $2, $3, 1, '2026-12-18')`,
          [randomUUID(), VER, plantillaId],
        ),
      ),
    ).rejects.toThrow(/permission denied/)
  })

  it('crear una parvada deja constancia en la auditoría', async () => {
    await crearParvada(u.respVer, VER, 'AUD-01')
    const res = await base.db.query<{ accion: string; persona_id: string }>(
      `select accion, persona_id from public.auditoria
       where tabla = 'public.parvadas' and despues ->> 'codigo' = 'AUD-01'`,
    )
    expect(res.rows).toEqual([{ accion: 'insert', persona_id: u.respVer }])
  })
})

describe('seed y demo', () => {
  it('cada centro trae sus módulos (docs/04 §2)', async () => {
    const res = await base.db.query<{ codigo: string; tipos: string[] }>(
      `select c.codigo, array_agg(m.tipo::text order by m.tipo::text) as tipos
       from public.modulos_centro m join public.centros c on c.id = m.centro_id
       group by c.codigo order by c.codigo`,
    )
    expect(res.rows).toEqual([
      { codigo: 'CDMX', tipos: ['acopio', 'crecedora', 'empaque', 'planta_alimentos', 'ponedora'] },
      { codigo: 'COL', tipos: ['capacitacion', 'crecedora', 'planta_alimentos'] },
      { codigo: 'TET', tipos: ['crecedora', 'planta_alimentos', 'ponedora', 'reproductora'] },
      { codigo: 'VCZ', tipos: ['crecedora', 'incubacion', 'planta_alimentos', 'reproductora'] },
      { codigo: 'VER', tipos: ['crecedora', 'incubacion', 'planta_alimentos', 'reproductora'] },
    ])
  })

  it('trae las líneas Domi, Tetra y Coral y el plan semanal de Veranda y CDMX', async () => {
    const lineas = await base.db.query<{ nombre: string }>('select nombre from public.lineas_geneticas order by nombre')
    expect(lineas.rows.map((f) => f.nombre)).toEqual(['Coral', 'Domi', 'Tetra'])

    const plan = await base.db.query<{ codigo: string; dias: number }>(
      `select c.codigo, count(*)::int as dias from public.plan_semanal p join public.centros c on c.id = p.centro_id
       group by c.codigo order by c.codigo`,
    )
    expect(plan.rows).toEqual([
      { codigo: 'CDMX', dias: 7 },
      { codigo: 'VER', dias: 7 },
    ])
    const martesVer = await base.db.query<{ actividad: string }>(
      'select actividad from public.plan_semanal where centro_id = $1 and dia_semana = 2',
      [VER],
    )
    expect(martesVer.rows[0]?.actividad).toBe('Nacedora')
  })

  it('el seed y el demo se pueden correr dos veces sin duplicar', async () => {
    const contar = async () =>
      (
        await base.db.query<{ n: string }>(
          `select (select count(*) from public.modulos_centro) || '-' || (select count(*) from public.lineas_geneticas)
                  || '-' || (select count(*) from public.plan_semanal) || '-' || (select count(*) from public.areas)
                  || '-' || (select count(*) from public.parvadas where id::text like 'de000000-%') as n`,
        )
      ).rows[0]?.n
    const antes = await contar()
    const raiz = fileURLToPath(new URL('../seed/', import.meta.url))
    await base.db.exec(readFileSync(`${raiz}seed.sql`, 'utf8'))
    await base.db.exec(readFileSync(`${raiz}demo.sql`, 'utf8'))
    expect(await contar()).toBe(antes)
  })

  it('el demo trae 6 parvadas inventadas en Veranda y CDMX, con área de su mismo centro', async () => {
    const res = await base.db.query<{ codigo: string; n: number }>(
      `select c.codigo, count(*)::int as n
       from public.parvadas p join public.centros c on c.id = p.centro_id
       join public.areas a on a.id = p.area_id and a.centro_id = p.centro_id
       where p.id::text like 'de000000-%' group by c.codigo order by c.codigo`,
    )
    expect(res.rows).toEqual([
      { codigo: 'CDMX', n: 2 },
      { codigo: 'VER', n: 4 },
    ])
  })
})

describe('catálogo del centro: módulos, áreas, líneas y plan semanal', () => {
  it('campo de Veranda ve áreas, módulos y plan de Veranda, no de CDMX', async () => {
    expect(await centrosVisibles(u.campoVer, 'public.areas')).toEqual(['VER'])
    expect(await centrosVisibles(u.campoVer, 'public.modulos_centro')).toEqual(['VER'])
    expect(await centrosVisibles(u.campoVer, 'public.plan_semanal')).toEqual(['VER'])
    expect(await centrosVisibles(u.campoCdmx, 'public.areas')).toEqual(['CDMX'])
  })

  it('los roles de red ven las áreas de los dos centros', async () => {
    for (const uid of [u.direccion, u.mvz, u.comercial, u.compras, u.admin]) {
      expect(await centrosVisibles(uid, 'public.areas')).toEqual(['CDMX', 'VER'])
    }
  })

  it('todo el personal interno ve las líneas genéticas', async () => {
    for (const uid of [u.campoVer, u.respCdmx, u.comercial]) {
      const n = await base.comoUsuario(uid, async (tx) =>
        (await filas<{ n: number }>(tx, 'select count(*)::int as n from public.lineas_geneticas'))[0]?.n,
      )
      expect(n).toBe(3)
    }
  })

  it('solo admin_app y dirección crean áreas y módulos', async () => {
    for (const uid of [u.respVer, u.campoVer, u.mvz]) {
      await expect(
        base.comoUsuario(uid, (tx) =>
          tx.query(`insert into public.areas (centro_id, nombre, tipo_area) values ($1, 'Caseta nueva', 'caseta')`, [VER]),
        ),
      ).rejects.toThrow(/row-level security/)
      const editar = await base.comoUsuario(uid, (tx) =>
        tx.query(`update public.modulos_centro set activo = false where centro_id = $1`, [VER]),
      )
      expect(editar.affectedRows).toBe(0)
    }
    for (const [uid, nombre] of [
      [u.admin, 'Caseta admin'],
      [u.direccion, 'Caseta direccion'],
    ] as const) {
      const res = await base.comoUsuario(uid, (tx) =>
        tx.query(`insert into public.areas (centro_id, nombre, tipo_area) values ($1, $2, 'caseta')`, [VER, nombre]),
      )
      expect(res.affectedRows).toBe(1)
    }
  })

  it('solo admin_app y dirección crean líneas genéticas', async () => {
    await expect(
      base.comoUsuario(u.respVer, (tx) => tx.query(`insert into public.lineas_geneticas (nombre) values ('Prueba')`)),
    ).rejects.toThrow(/row-level security/)
    const res = await base.comoUsuario(u.admin, (tx) =>
      tx.query(`insert into public.lineas_geneticas (nombre) values ('Línea de prueba')`),
    )
    expect(res.affectedRows).toBe(1)
  })

  it('el responsable de CDMX edita el plan semanal de su centro y no el de Veranda', async () => {
    const propio = await base.comoUsuario(u.respCdmx, (tx) =>
      tx.query(`update public.plan_semanal set actividad = 'Limpieza general' where centro_id = $1 and dia_semana = 1`, [
        CDMX,
      ]),
    )
    expect(propio.affectedRows).toBe(1)

    const ajeno = await base.comoUsuario(u.respCdmx, (tx) =>
      tx.query(`update public.plan_semanal set actividad = 'No' where centro_id = $1 and dia_semana = 1`, [VER]),
    )
    expect(ajeno.affectedRows).toBe(0)

    // Mover un día propio a Veranda: se libera antes el domingo de Veranda para que no choque
    // con plan_semanal_unico. La persona es responsable en CDMX y campo en Veranda: ve el plan de
    // Veranda (pasa la política de lectura), así que solo el WITH CHECK de plan_semanal_editar
    // puede impedirlo.
    const respCdmxCampoVer = await base.crearUsuarioDePrueba('resp.cdmx.campo.ver@ejemplo.test', 'responsable_centro', 'CDMX')
    await base.agregarMembresia(respCdmxCampoVer, 'campo', 'VER')
    const domingoVer = await base.db.query<{ actividad: string }>(
      'delete from public.plan_semanal where centro_id = $1 and dia_semana = 0 returning actividad',
      [VER],
    )
    await expect(
      base.comoUsuario(respCdmxCampoVer, (tx) =>
        tx.query(`update public.plan_semanal set centro_id = $1 where centro_id = $2 and dia_semana = 0`, [VER, CDMX]),
      ),
    ).rejects.toThrow(/row-level security/)
    await base.db.query('insert into public.plan_semanal (centro_id, dia_semana, actividad) values ($1, 0, $2)', [
      VER,
      domingoVer.rows[0]?.actividad,
    ])

    const campo = await base.comoUsuario(u.campoCdmx, (tx) =>
      tx.query(`update public.plan_semanal set actividad = 'No' where centro_id = $1`, [CDMX]),
    )
    expect(campo.affectedRows).toBe(0)

    const lunesVer = await base.db.query<{ actividad: string }>(
      'select actividad from public.plan_semanal where centro_id = $1 and dia_semana = 1',
      [VER],
    )
    expect(lunesVer.rows[0]?.actividad).toBe('Limpieza de equipo y nidos')
  })
})

describe('parvadas', () => {
  it('campo de Veranda ve parvadas de Veranda, no de CDMX, y no puede crearlas', async () => {
    expect(await centrosVisibles(u.campoVer, 'public.parvadas')).toEqual(['VER'])
    await expect(crearParvada(u.campoVer, VER, 'CAMPO-01')).rejects.toThrow(/row-level security/)
    const editar = await base.comoUsuario(u.campoVer, (tx) =>
      tx.query(`update public.parvadas set etapa = 'postura' where id = $1`, [PARVADA_REP_DOMI_VER]),
    )
    expect(editar.affectedRows).toBe(0)
  })

  it('el responsable de CDMX crea parvadas en CDMX y no en Veranda', async () => {
    const res = await crearParvada(u.respCdmx, CDMX, 'CRE-PRUEBA-01', AREA_CORRAL1_CDMX)
    expect(res.affectedRows).toBe(1)
    await expect(crearParvada(u.respCdmx, VER, 'CRE-PRUEBA-02')).rejects.toThrow(/row-level security/)
    const editarAjena = await base.comoUsuario(u.respCdmx, (tx) =>
      tx.query(`update public.parvadas set etapa = 'postura' where id = $1`, [PARVADA_REP_DOMI_VER]),
    )
    expect(editarAjena.affectedRows).toBe(0)
  })

  it('una parvada no puede apuntar a un área de otro centro', async () => {
    await expect(crearParvada(u.respCdmx, CDMX, 'CRE-PRUEBA-03', AREA_REPRO1_VER)).rejects.toThrow(/foreign key/)
  })

  it('el código de parvada es único por centro', async () => {
    await expect(crearParvada(u.respCdmx, CDMX, 'CRE-PRUEBA-01')).rejects.toThrow(/duplicate key/)
  })

  it('el MVZ crea y edita parvadas en los dos centros', async () => {
    expect((await crearParvada(u.mvz, VER, 'MVZ-VER-01')).affectedRows).toBe(1)
    expect((await crearParvada(u.mvz, CDMX, 'MVZ-CDMX-01')).affectedRows).toBe(1)
    const editar = await base.comoUsuario(u.mvz, (tx) =>
      tx.query(`update public.parvadas set lote_origen = 'DEMO-MVZ' where codigo = 'MVZ-VER-01'`),
    )
    expect(editar.affectedRows).toBe(1)
  })

  it('administración y logística no ven parvadas (matriz de docs/02 §9)', async () => {
    expect(await centrosVisibles(u.administracion, 'public.parvadas')).toEqual([])
    expect(await centrosVisibles(u.logisticaCdmx, 'public.parvadas')).toEqual([])
    expect(await centrosVisibles(u.formacionVer, 'public.parvadas')).toEqual([])
  })

  it('una membresía de cliente no lleva centro', async () => {
    const { organizacion_id } = (await base.db.query<{ organizacion_id: string }>('select organizacion_id from public.membresias where persona_id = $1', [u.clienteVer])).rows[0]!
    for (const rol of ['cliente_admin', 'cliente_usuario'] as const) {
      await expect(base.agregarMembresia(u.clienteVer, rol, 'VER', { organizacionId: organizacion_id })).rejects.toThrow(/membresias_cliente_sin_centro/)
    }
  })

  it('un cliente no ve parvadas, áreas, plan ni tareas de ningún centro', async () => {
    await crearTarea(u.campoVer, VER, { areaId: AREA_REPRO1_VER })
    for (const tabla of ['public.parvadas', 'public.areas', 'public.plan_semanal', 'public.modulos_centro', 'public.tareas_rutina']) {
      expect(await centrosVisibles(u.clienteVer, tabla), tabla).toEqual([])
    }
  })

  it('comercial y compras ven las parvadas de la red pero no las editan', async () => {
    for (const uid of [u.comercial, u.compras]) {
      expect(await centrosVisibles(uid, 'public.parvadas')).toEqual(['CDMX', 'VER'])
      await expect(crearParvada(uid, VER, 'COM-01')).rejects.toThrow(/row-level security/)
      const editar = await base.comoUsuario(uid, (tx) =>
        tx.query(`update public.parvadas set etapa = 'postura' where id = $1`, [PARVADA_REP_DOMI_VER]),
      )
      expect(editar.affectedRows).toBe(0)
    }
  })

  it('nadie borra parvadas', async () => {
    await expect(
      base.comoUsuario(u.respVer, (tx) => tx.query('delete from public.parvadas where id = $1', [PARVADA_REP_DOMI_VER])),
    ).rejects.toThrow(/permission denied/)
  })
})

describe('plantillas de rutina', () => {
  it('todo el personal interno las ve; una persona sin membresía vigente no', async () => {
    for (const uid of [u.campoVer, u.respCdmx, u.mvz, u.comercial]) {
      const ids = await base.comoUsuario(uid, async (tx) =>
        (await filas<{ id: string }>(tx, 'select id from public.plantillas_rutina')).map((f) => f.id),
      )
      expect(ids).toContain(plantillaId)
    }
    const vencida = await base.crearUsuarioDePrueba('vencida.centros@ejemplo.test', 'campo', 'VER', {
      desde: '2020-01-01',
      hasta: '2020-12-31',
    })
    const n = await base.comoUsuario(vencida, async (tx) =>
      (await filas<{ n: number }>(tx, 'select count(*)::int as n from public.plantillas_rutina'))[0]?.n,
    )
    expect(n).toBe(0)
  })

  it('nadie salvo admin_app las crea o edita', async () => {
    for (const uid of [u.direccion, u.mvz, u.respVer, u.campoVer, u.comercial]) {
      const editar = await base.comoUsuario(uid, (tx) =>
        tx.query(`update public.plantillas_rutina set nombre = 'Cambio' where id = $1`, [plantillaId]),
      )
      expect(editar.affectedRows).toBe(0)
      await expect(
        base.comoUsuario(uid, (tx) =>
          tx.query(
            `insert into public.plantillas_rutina (codigo, version, nombre, modulo, centros, frecuencia, por,
               roles_captura, campos, foto, fase)
             values ('R-98', 1, 'Otra', 'Centro', array['VER'], '{"tipo": "diaria"}', 'centro',
               array['campo']::public.rol_app[], '[]', 'no', 1)`,
          ),
        ),
      ).rejects.toThrow(/row-level security/)
    }
    const admin = await base.comoUsuario(u.admin, (tx) =>
      tx.query(`update public.plantillas_rutina set sop = 'SOP-PRUEBA' where id = $1`, [plantillaId]),
    )
    expect(admin.affectedRows).toBe(1)
    const fila = await base.db.query<{ nombre: string }>('select nombre from public.plantillas_rutina where id = $1', [
      plantillaId,
    ])
    expect(fila.rows[0]?.nombre).toBe('Rutina de prueba')
  })

  it('solo una versión vigente por código', async () => {
    await expect(
      base.db.query(
        `insert into public.plantillas_rutina (codigo, version, nombre, modulo, centros, frecuencia, por,
           roles_captura, campos, foto, fase)
         values ('R-99', 2, 'Rutina de prueba v2', 'Centro', array['VER'], '{"tipo": "diaria"}', 'centro',
           array['campo']::public.rol_app[], '[]', 'no', 1)`,
      ),
    ).rejects.toThrow(/duplicate key/)
  })
})

describe('tareas del día', () => {
  it('campo de Veranda crea tareas de su centro y no del otro', async () => {
    const id = await crearTarea(u.campoVer, VER, { areaId: AREA_REPRO1_VER })
    expect((await tarea(id))?.estado).toBe('pendiente')
    await expect(crearTarea(u.campoVer, CDMX)).rejects.toThrow(/row-level security/)
  })

  it('solo quien está en roles_captura crea o envía la tarea: logística no captura bitácoras', async () => {
    // R-02 (bitácora de crecimiento) la capturan campo y responsable_centro.
    await expect(
      crearTarea(u.logisticaCdmx, CDMX, { plantilla: R02, parvadaId: null, estado: 'enviada' }),
    ).rejects.toThrow(/row-level security/)
    await expect(crearTarea(u.logisticaCdmx, CDMX, { plantilla: R02 })).rejects.toThrow(/row-level security/)
    // R-14 (vehículos) es solo de logística: ella sí; el responsable y campo no.
    expect(await tarea(await crearTarea(u.logisticaCdmx, CDMX, { plantilla: R14, estado: 'enviada' }))).toBeDefined()
    await expect(crearTarea(u.respCdmx, CDMX, { plantilla: R14, estado: 'enviada' })).rejects.toThrow(/row-level security/)
    await expect(crearTarea(u.campoCdmx, CDMX, { plantilla: R14 })).rejects.toThrow(/row-level security/)
    // Formación no está en roles_captura de ninguna rutina de prueba.
    await expect(crearTarea(u.formacionVer, VER)).rejects.toThrow(/row-level security/)
  })

  it('una rutina solo del responsable (R-19): campo no la crea ni la envía; el responsable sí', async () => {
    await expect(crearTarea(u.campoCdmx, CDMX, { plantilla: R19, estado: 'enviada' })).rejects.toThrow(/row-level security/)
    const id = await crearTarea(u.respCdmx, CDMX, { plantilla: R19 })
    expect((await tarea(id))?.estado).toBe('pendiente')
    // Campo ni siquiera la ve, así que no la puede pasar a enviada.
    const campo = await base.comoUsuario(u.campoCdmx, (tx) =>
      tx.query(`update public.tareas_rutina set estado = 'enviada' where id = $1`, [id]),
    )
    expect(campo.affectedRows).toBe(0)
    expect((await tarea(id))?.estado).toBe('pendiente')
  })

  it('el MVZ revisa una bitácora aunque no la capture, pero no la puede dar por enviada', async () => {
    const fecha = fechaUnica()
    await expect(
      crearTarea(u.mvz, VER, { plantilla: R02, parvadaId: null, estado: 'enviada', fecha }),
    ).rejects.toThrow(/row-level security/)
    const id = await crearTarea(u.campoVer, VER, { plantilla: R02, parvadaId: null, fecha })
    const enviar = base.comoUsuario(u.mvz, (tx) =>
      tx.query(`update public.tareas_rutina set estado = 'enviada' where id = $1`, [id]),
    )
    await expect(enviar).rejects.toThrow(/row-level security/)

    const campo = await base.comoUsuario(u.campoVer, (tx) =>
      tx.query(`update public.tareas_rutina set estado = 'enviada' where id = $1`, [id]),
    )
    expect(campo.affectedRows).toBe(1)
    const revisar = await base.comoUsuario(u.mvz, (tx) =>
      tx.query(`update public.tareas_rutina set estado = 'revisada' where id = $1`, [id]),
    )
    expect(revisar.affectedRows).toBe(1)
    expect(await tarea(id)).toMatchObject({ estado: 'revisada', revisada_por: u.mvz })
  })

  it('la base rechaza un id que no es el determinista de la tarea (no se aparta la de mañana)', async () => {
    const hoy = fechaUnica()
    const manana = fechaUnica()
    const idDeManana = idTarea(VER, 'R-99', manana, AREA_REPRO1_VER)
    await expect(
      crearTarea(u.campoVer, VER, { areaId: AREA_REPRO1_VER, fecha: hoy, idForzado: idDeManana }),
    ).rejects.toThrow(/no corresponde/)
    await expect(crearTarea(u.campoVer, VER, { idForzado: randomUUID() })).rejects.toThrow(/no corresponde/)
    // Mañana la tarea verdadera entra sin problema.
    const id = await crearTarea(u.campoVer, VER, { areaId: AREA_REPRO1_VER, fecha: manana })
    expect(id).toBe(idDeManana)
    expect((await tarea(id))?.estado).toBe('pendiente')
  })

  it('comercial y administración no ven bitácoras; compras sí (matriz de docs/02 §9)', async () => {
    await expect(crearTarea(u.comercial, VER)).rejects.toThrow(/row-level security/)
    await expect(crearTarea(u.compras, VER)).rejects.toThrow(/row-level security/)
    expect(await contarTareas(u.comercial)).toBe(0)
    expect(await contarTareas(u.administracion)).toBe(0)
    expect(await contarTareas(u.compras)).toBeGreaterThan(0)
  })

  it('logística ve las tareas de sus rutinas (vehículos) y no las bitácoras del centro', async () => {
    await crearTarea(u.campoCdmx, CDMX, { areaId: AREA_CORRAL1_CDMX })
    await crearTarea(u.logisticaCdmx, CDMX, { plantilla: R14 })
    const codigos = await base.comoUsuario(u.logisticaCdmx, async (tx) =>
      (
        await filas<{ codigo: string }>(
          tx,
          `select distinct p.codigo from public.tareas_rutina t join public.plantillas_rutina p on p.id = t.plantilla_id`,
        )
      ).map((f) => f.codigo),
    )
    expect(codigos).toEqual(['R-14'])
  })

  it('campo de Veranda no ve las tareas de CDMX', async () => {
    await crearTarea(u.campoCdmx, CDMX)
    expect(await centrosVisibles(u.campoVer, 'public.tareas_rutina')).toEqual(['VER'])
  })

  it('una tarea no puede apuntar a un área de otro centro', async () => {
    await expect(crearTarea(u.campoCdmx, CDMX, { areaId: AREA_REPRO1_VER })).rejects.toThrow(/foreign key/)
  })

  it('insertar la misma tarea dos veces con on conflict do nothing deja una sola fila', async () => {
    const fecha = fechaUnica()
    const id = await crearTarea(u.campoVer, VER, { fecha })
    await crearTarea(u.campoVer, VER, { fecha })
    await crearTarea(u.respVer, VER, { fecha, estado: 'borrador' })
    const res = await base.db.query<{ n: number }>('select count(*)::int as n from public.tareas_rutina where id = $1', [id])
    expect(res.rows[0]?.n).toBe(1)
    expect((await tarea(id))?.estado).toBe('pendiente')
  })

  it('campo pasa su tarea a borrador y a enviada, pero no la marca revisada ni omitida', async () => {
    const id = await crearTarea(u.campoVer, VER)
    for (const estado of ['borrador', 'enviada']) {
      const res = await base.comoUsuario(u.campoVer, (tx) =>
        tx.query(`update public.tareas_rutina set estado = $2::public.estado_tarea where id = $1`, [id, estado]),
      )
      expect(res.affectedRows).toBe(1)
    }
    await expect(
      base.comoUsuario(u.campoVer, (tx) =>
        tx.query(`update public.tareas_rutina set estado = 'revisada' where id = $1`, [id]),
      ),
    ).rejects.toThrow(/revisar u omitir|row-level security/)
    await expect(
      base.comoUsuario(u.campoVer, (tx) =>
        tx.query(`update public.tareas_rutina set estado = 'omitida', motivo_omision = 'Lluvia' where id = $1`, [id]),
      ),
    ).rejects.toThrow(/revisar u omitir|row-level security/)
    await expect(crearTarea(u.campoVer, VER, { estado: 'revisada' })).rejects.toThrow(
      /revisar u omitir|row-level security/,
    )
    expect((await tarea(id))?.estado).toBe('enviada')
  })

  it('el responsable revisa; la base fija quién revisó y campo ya no la regresa', async () => {
    const id = await crearTarea(u.campoVer, VER, { estado: 'enviada' })
    const res = await base.comoUsuario(u.respVer, (tx) =>
      tx.query(`update public.tareas_rutina set estado = 'revisada', revisada_por = $2 where id = $1`, [id, u.campoVer]),
    )
    expect(res.affectedRows).toBe(1)
    expect(await tarea(id)).toMatchObject({ estado: 'revisada', revisada_por: u.respVer })

    await expect(
      base.comoUsuario(u.campoVer, (tx) =>
        tx.query(`update public.tareas_rutina set estado = 'enviada' where id = $1`, [id]),
      ),
    ).rejects.toThrow(/revisar u omitir/)
    expect((await tarea(id))?.estado).toBe('revisada')
  })

  it('el responsable de CDMX no revisa tareas de Veranda; el MVZ sí', async () => {
    const id = await crearTarea(u.campoVer, VER, { estado: 'enviada' })
    const ajeno = await base.comoUsuario(u.respCdmx, (tx) =>
      tx.query(`update public.tareas_rutina set estado = 'revisada' where id = $1`, [id]),
    )
    expect(ajeno.affectedRows).toBe(0)
    const mvz = await base.comoUsuario(u.mvz, (tx) =>
      tx.query(`update public.tareas_rutina set estado = 'revisada' where id = $1`, [id]),
    )
    expect(mvz.affectedRows).toBe(1)
    expect(await tarea(id)).toMatchObject({ estado: 'revisada', revisada_por: u.mvz })
  })

  it('omitir exige motivo', async () => {
    const id = await crearTarea(u.campoCdmx, CDMX)
    await expect(
      base.comoUsuario(u.respCdmx, (tx) => tx.query(`update public.tareas_rutina set estado = 'omitida' where id = $1`, [id])),
    ).rejects.toThrow(/check constraint/)
    const res = await base.comoUsuario(u.respCdmx, (tx) =>
      tx.query(`update public.tareas_rutina set estado = 'omitida', motivo_omision = 'Sin aves en el corral' where id = $1`, [
        id,
      ]),
    )
    expect(res.affectedRows).toBe(1)
    expect(await tarea(id)).toMatchObject({ estado: 'omitida', motivo_omision: 'Sin aves en el corral' })
  })

  it('una tarea no cambia de fecha ni de centro (su UUID sale de ahí)', async () => {
    const id = await crearTarea(u.campoVer, VER)
    await expect(
      base.comoUsuario(u.respVer, (tx) => tx.query(`update public.tareas_rutina set fecha = '2026-12-01' where id = $1`, [id])),
    ).rejects.toThrow(/no cambia/)
    await expect(
      base.comoUsuario(u.mvz, (tx) => tx.query(`update public.tareas_rutina set centro_id = $2 where id = $1`, [id, CDMX])),
    ).rejects.toThrow(/no cambia/)
  })

  it('nadie borra tareas', async () => {
    const id = await crearTarea(u.campoVer, VER)
    await expect(
      base.comoUsuario(u.respVer, (tx) => tx.query('delete from public.tareas_rutina where id = $1', [id])),
    ).rejects.toThrow(/permission denied/)
  })
})
