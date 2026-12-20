// @vitest-environment node
/**
 * Pruebas del bloque 4 (migración 0008): umbrales de alerta (RF-ADM-04), alertas por umbral y
 * su atención (RF-MAN-04), capturas hechas por día (RF-MAN-02) y quién ve qué.
 * Usa el seed y supabase/seed/demo.sql: todo inventado.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { crearBaseDePrueba, type BaseDePrueba } from './harness'
import { idTarea } from '../../src/lib/routines/tareas'

let base: BaseDePrueba
let VER = ''
const u: Record<string, string> = {}
const plantillas: Record<string, { id: string; version: number }> = {}
const PARVADA_CRE_VER = 'de000000-0000-4000-8000-000000000304'

function fechaMx(dias = 0): string {
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date())
  const [a, m, d] = hoy.split('-').map(Number)
  return new Date(Date.UTC(a ?? 2026, (m ?? 1) - 1, (d ?? 1) + dias)).toISOString().slice(0, 10)
}

async function ver<T>(uid: string, sql: string, params: unknown[] = []): Promise<T[]> {
  return base.comoUsuario(uid, async (tx) => (await tx.query<T>(sql, params)).rows)
}

async function enviarR02(uid: string, fecha: string, hembras: number, mortalidad: number) {
  const p = plantillas['R-02']!
  const marca = new Date().toISOString()
  const datos = { parvada: PARVADA_CRE_VER, hembras_presentes: hembras, mortalidad }
  return base.comoUsuario(uid, (tx) =>
    tx.query('select public.enviar_captura($1::jsonb)', [
      JSON.stringify({
        id: randomUUID(),
        tarea_id: null,
        centro_id: VER,
        plantilla_id: p.id,
        plantilla_version: p.version,
        fecha,
        parvada_id: PARVADA_CRE_VER,
        datos,
        campos_actualizados_en: Object.fromEntries(Object.keys(datos).map((k) => [k, marca])),
        fotos: [],
        capturado_en: marca,
        dispositivo: 'prueba',
      }),
    ]),
  )
}

const claveMortalidad = (fecha: string) => `mortalidad_diaria:${PARVADA_CRE_VER}:${fecha}`

beforeAll(async () => {
  base = await crearBaseDePrueba({ demo: true })
  VER = await base.idCentro('VER')
  u.direccion = await base.crearUsuarioDePrueba('direccion@ejemplo.test', 'direccion', null)
  u.mvz = await base.crearUsuarioDePrueba('mvz@ejemplo.test', 'mvz', null)
  u.compras = await base.crearUsuarioDePrueba('compras@ejemplo.test', 'compras', null)
  u.admin = await base.crearUsuarioDePrueba('admin@ejemplo.test', 'admin_app', null)
  u.respVer = await base.crearUsuarioDePrueba('resp.veranda@ejemplo.test', 'responsable_centro', 'VER')
  u.campoVer = await base.crearUsuarioDePrueba('campo.veranda@ejemplo.test', 'campo', 'VER')
  u.respCdmx = await base.crearUsuarioDePrueba('resp.cdmx@ejemplo.test', 'responsable_centro', 'CDMX')
  const res = await base.db.query<{ codigo: string; id: string; version: number }>(
    'select codigo, id, version from public.plantillas_rutina where vigente',
  )
  for (const f of res.rows) plantillas[f.codigo] = { id: f.id, version: f.version }
  // 25 de 500 = 5 % de mortalidad en un día: pasa el umbral crítico provisional (1 %).
  await enviarR02(u.campoVer, fechaMx(-1), 500, 25)
})

afterAll(async () => {
  await base?.cerrar()
})

describe('estructura', () => {
  it('umbrales y atención tienen RLS y auditoría; nadie borra y anon no ve nada', async () => {
    const res = await base.db.query<{ tabla: string; rls: boolean; auditada: boolean; anon: boolean; borra: boolean }>(
      `select t as tabla, c.relrowsecurity as rls,
              exists (select 1 from pg_trigger g join pg_proc p on p.oid = g.tgfoid
                       where g.tgrelid = c.oid and p.proname = 'auditar') as auditada,
              has_table_privilege('anon', c.oid, 'select') as anon,
              has_table_privilege('authenticated', c.oid, 'delete') as borra
         from unnest(array['public.umbrales_alerta', 'public.alertas_atencion']) as t
         join pg_class c on c.oid = t::regclass`,
    )
    for (const f of res.rows) expect(f, f.tabla).toMatchObject({ rls: true, auditada: true, anon: false, borra: false })
    const vistas = await base.db.query<{ vista: string; opciones: string[] | null; anon: boolean }>(
      `select c.relname as vista, c.reloptions as opciones, has_table_privilege('anon', c.oid, 'select') as anon
         from pg_class c where c.relname in ('v_alertas', 'v_indicadores_parvada_dia', 'v_cumplimiento_rutinas')`,
    )
    expect(vistas.rows).toHaveLength(3)
    for (const v of vistas.rows) expect(v.opciones ?? []).toContain('security_invoker=true')
    for (const v of vistas.rows) expect(v.anon).toBe(false)
  })

  it('los umbrales iniciales son provisionales y cubren los cinco indicadores', async () => {
    const filas = await ver<{ indicador: string; por_definir: boolean }>(u.respVer, 'select indicador, por_definir from public.umbrales_alerta')
    expect(new Set(filas.map((f) => f.indicador))).toEqual(
      new Set(['mortalidad_diaria', 'postura_minima', 'nacimiento_minimo', 'dias_alimento_minimo', 'falta_captura']),
    )
    expect(filas.every((f) => f.por_definir)).toBe(true)
  })
})

describe('umbrales: los editan el MVZ y admin_app', () => {
  it('el MVZ y admin_app cambian un umbral; responsable y dirección no', async () => {
    const editar = (uid: string, valor: number) =>
      ver<{ id: string }>(
        uid,
        `update public.umbrales_alerta set valor = $1 where indicador = 'nacimiento_minimo' and severidad = 'aviso' returning id`,
        [valor],
      )
    expect(await editar(u.mvz, 76)).toHaveLength(1)
    expect(await editar(u.admin, 75)).toHaveLength(1)
    expect(await editar(u.respVer, 10)).toHaveLength(0)
    expect(await editar(u.direccion, 10)).toHaveLength(0)
    await expect(
      ver(u.respVer, `insert into public.umbrales_alerta (indicador, severidad, valor) values ('falta_captura', 'aviso', 9) returning id`),
    ).rejects.toThrow(/row-level security/)
  })

  it('un umbral de un indicador que no existe se rechaza', async () => {
    await expect(
      ver(u.admin, `insert into public.umbrales_alerta (indicador, severidad, valor) values ('utilidad', 'aviso', 1)`),
    ).rejects.toThrow(/check/)
  })
})

describe('alertas', () => {
  it('una mortalidad alta sale como crítica para el responsable, el MVZ y dirección', async () => {
    for (const uid of [u.respVer, u.mvz, u.direccion]) {
      const filas = await ver<{ severidad: string; estado: string; por_definir: boolean; umbral: string; roles_aviso: string }>(
        uid,
        `select severidad, estado, por_definir, umbral::text, roles_aviso::text from public.v_alertas where clave = $1`,
        [claveMortalidad(fechaMx(-1))],
      )
      expect(filas, uid).toHaveLength(1)
      expect(filas[0]).toMatchObject({ severidad: 'critica', estado: 'abierta', por_definir: true, umbral: '1' })
      expect(filas[0]?.roles_aviso).toContain('mvz')
    }
  })

  it('el responsable de otro centro no ve las alertas de Veranda', async () => {
    const filas = await ver<{ centro_id: string }>(u.respCdmx, 'select distinct centro_id from public.v_alertas')
    expect(filas.map((f) => f.centro_id)).not.toContain(VER)
  })

  it('al subir el umbral crítico, la misma medición baja a aviso; al bajarlo vuelve', async () => {
    const severidad = async () =>
      (await ver<{ severidad: string }>(u.mvz, 'select severidad from public.v_alertas where clave = $1', [claveMortalidad(fechaMx(-1))]))[0]
        ?.severidad
    await ver(u.admin, `update public.umbrales_alerta set valor = 10 where indicador = 'mortalidad_diaria' and severidad = 'critica'`)
    expect(await severidad()).toBe('aviso')
    // Un umbral solo para Veranda gana sobre el de la red.
    await ver(u.admin, `insert into public.umbrales_alerta (indicador, centro_id, severidad, valor) values ('mortalidad_diaria', $1, 'critica', 2)`, [VER])
    expect(await severidad()).toBe('critica')
    await ver(u.admin, `update public.umbrales_alerta set activo = false where indicador = 'mortalidad_diaria' and centro_id = $1`, [VER])
    await ver(u.admin, `update public.umbrales_alerta set valor = 1 where indicador = 'mortalidad_diaria' and severidad = 'critica' and centro_id is null`)
    expect(await severidad()).toBe('critica')
  })
})

describe('atención de alertas', () => {
  it('el responsable la atiende con la acción tomada y queda en la vista', async () => {
    const clave = claveMortalidad(fechaMx(-1))
    await ver(u.respVer, `insert into public.alertas_atencion (clave, centro_id, indicador, estado, accion) values ($1, $2, 'mortalidad_diaria', 'atendida', 'Se revisó la caseta con el MVZ (inventado)')`, [clave, VER])
    const filas = await ver<{ estado: string; accion: string; atendida_por: string }>(
      u.direccion,
      'select estado, accion, atendida_por from public.v_alertas where clave = $1',
      [clave],
    )
    expect(filas[0]).toMatchObject({ estado: 'atendida', atendida_por: u.respVer })
    // El MVZ la cierra.
    expect(await ver(u.mvz, `update public.alertas_atencion set estado = 'cerrada' where clave = $1 returning clave`, [clave])).toHaveLength(1)
  })

  it('campo y el responsable de otro centro no pueden atenderla', async () => {
    const clave = `dias_alimento_minimo:${VER}:${fechaMx()}`
    await expect(
      ver(u.campoVer, `insert into public.alertas_atencion (clave, centro_id, indicador, estado, accion) values ($1, $2, 'dias_alimento_minimo', 'atendida', 'x')`, [clave, VER]),
    ).rejects.toThrow(/row-level security/)
    await expect(
      ver(u.respCdmx, `insert into public.alertas_atencion (clave, centro_id, indicador, estado, accion) values ($1, $2, 'dias_alimento_minimo', 'atendida', 'x')`, [clave, VER]),
    ).rejects.toThrow(/row-level security/)
  })

  it('nadie atiende a nombre de otra persona', async () => {
    const clave = `falta_captura:${VER}:${fechaMx(-2)}`
    await expect(
      ver(u.respVer, `insert into public.alertas_atencion (clave, centro_id, indicador, estado, accion, atendida_por) values ($1, $2, 'falta_captura', 'atendida', 'x', $3)`, [clave, VER, u.mvz]),
    ).rejects.toThrow(/row-level security/)
  })
})

describe('cumplimiento', () => {
  it('capturas hechas por día: cada quien solo las de sus centros', async () => {
    // Una bitácora ligada a su tarea del día cuenta como hecha.
    const fecha = fechaMx(-2)
    const p = plantillas['R-02']!
    const marca = new Date().toISOString()
    const datos = { parvada: PARVADA_CRE_VER, hembras_presentes: 460, mortalidad: 0 }
    await base.comoUsuario(u.campoVer, (tx) =>
      tx.query('select public.enviar_captura($1::jsonb)', [
        JSON.stringify({
          id: idTarea(VER, 'R-02', fecha, PARVADA_CRE_VER),
          tarea_id: idTarea(VER, 'R-02', fecha, PARVADA_CRE_VER),
          centro_id: VER,
          plantilla_id: p.id,
          plantilla_version: p.version,
          fecha,
          parvada_id: PARVADA_CRE_VER,
          datos,
          campos_actualizados_en: Object.fromEntries(Object.keys(datos).map((k) => [k, marca])),
          fotos: [],
          capturado_en: marca,
          dispositivo: 'prueba',
        }),
      ]),
    )
    const deVer = await ver<{ hechas: number }>(u.respVer, 'select hechas from public.v_cumplimiento_rutinas where centro_id = $1 and fecha = $2', [VER, fecha])
    expect(deVer[0]?.hechas).toBeGreaterThanOrEqual(1)
    expect(await ver(u.direccion, 'select 1 from public.v_cumplimiento_rutinas where centro_id = $1 and fecha = $2', [VER, fecha])).toHaveLength(1)
    expect(await ver(u.respCdmx, 'select 1 from public.v_cumplimiento_rutinas where centro_id = $1', [VER])).toHaveLength(0)
  })
})
