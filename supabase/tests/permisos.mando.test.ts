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
  u.logistica = await base.crearUsuarioDePrueba('logistica@ejemplo.test', 'logistica', 'VER')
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
         from pg_class c where c.relname in ('v_alertas', 'v_indicadores_parvada_dia', 'v_tendencia_parvada', 'v_cumplimiento_rutinas')`,
    )
    expect(vistas.rows).toHaveLength(4)
    for (const v of vistas.rows) expect(v.opciones ?? []).toContain('security_invoker=true')
    for (const v of vistas.rows) expect(v.anon).toBe(false)
  })

  it('los umbrales iniciales son provisionales y cubren los seis indicadores', async () => {
    const filas = await ver<{ indicador: string; por_definir: boolean }>(u.respVer, 'select indicador, por_definir from public.umbrales_alerta')
    expect(new Set(filas.map((f) => f.indicador))).toEqual(
      new Set(['mortalidad_diaria', 'postura_minima', 'caida_postura', 'nacimiento_minimo', 'dias_alimento_minimo', 'falta_captura']),
    )
    expect(filas.every((f) => f.por_definir)).toBe(true)
  })

  it('nada nace callado: solo la crítica de caída está apagada y ningún límite pide un mínimo de aves', async () => {
    const filas = await ver<{ indicador: string; severidad: string; valor: string; apagado: boolean; minimo_aves: number }>(
      u.mvz,
      'select indicador, severidad, valor::text, apagado, minimo_aves from public.umbrales_alerta',
    )
    expect(filas.filter((f) => f.apagado).map((f) => `${f.indicador} ${f.severidad}`)).toEqual(['caida_postura critica'])
    expect(filas.every((f) => f.minimo_aves === 0)).toBe(true)
    expect(filas.find((f) => f.indicador === 'caida_postura' && f.severidad === 'aviso')?.valor).toBe('10')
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

describe('tendencia de cada parvada', () => {
  const postura = (dias: Record<number, number>, hembras: number | Record<number, number> = 200) =>
    Object.entries(dias).map(([dia, p]) => ({
      dia: Number(dia),
      hembras: typeof hembras === 'number' ? hembras : hembras[Number(dia)]!,
      postura: p,
    }))
  /** Los 7 días anteriores a hoy con la misma postura. */
  const semanaEn = (p: number) => Object.fromEntries([-7, -6, -5, -4, -3, -2, -1].map((d) => [d, p]))

  /** Una parvada inventada con sus bitácoras (R-01), escritas directo en la base. */
  async function parvadaCon(centro: 'VER' | 'CDMX', dias: { dia: number; hembras: number; postura?: number; muertas?: number }[]): Promise<string> {
    const id = randomUUID()
    await base.db.query(
      `insert into public.parvadas (id, centro_id, linea_id, codigo, fecha_nacimiento, hembras_iniciales, machos_iniciales, etapa, destino)
       select $1, c.id, (select l.id from public.lineas_geneticas l order by l.nombre limit 1), $2, public.hoy_mx() - 300, 500, 0, 'reproductora', 'propia'
         from public.centros c where c.codigo = $3`,
      [id, `PRUEBA-${id.slice(0, 8)}`, centro],
    )
    const r01 = plantillas['R-01']!
    for (const d of dias) {
      const datos = { parvada: id, hembras_presentes: d.hembras, machos_presentes: 0, mortalidad_hembras: d.muertas ?? 0, mortalidad_machos: 0, porcentaje_postura: d.postura }
      await base.db.query(
        `insert into public.capturas (id, centro_id, plantilla_id, plantilla_version, parvada_id, fecha, datos, capturado_en)
         select gen_random_uuid(), c.id, $1, $2, $3, $4::date, $5::text::jsonb, now() from public.centros c where c.codigo = $6`,
        [r01.id, r01.version, id, fechaMx(d.dia), JSON.stringify(datos), centro],
      )
    }
    return id
  }
  const alertasDe = (parvada: string, indicador: string, uid = u.mvz!) =>
    ver<{ fecha: string; severidad: string; valor: number; umbral: number; referencia: number | null }>(
      uid,
      `select fecha::text, severidad, valor::float8 as valor, umbral::float8 as umbral, referencia::float8 as referencia
         from public.v_alertas where parvada_id = $1 and indicador = $2 order by fecha`,
      [parvada, indicador],
    )
  const tendenciaDe = (parvada: string, uid = u.mvz!) =>
    ver<{ fecha: string; mortalidad_3d: number; promedio: number | null; dias_base: number; caida: number | null }>(
      uid,
      `select fecha::text, mortalidad_3d::float8 as mortalidad_3d, postura_promedio_7d::float8 as promedio, dias_base, caida_postura::float8 as caida
         from public.v_tendencia_parvada where parvada_id = $1 order by fecha`,
      [parvada],
    )

  it('avisa al bajar más de 10 puntos contra el promedio de 7 días; con 10 justos o con 2 días de base, no', async () => {
    const baja = await parvadaCon('VER', postura({ ...semanaEn(75), 0: 60 }))
    expect(await alertasDe(baja, 'caida_postura')).toEqual([{ fecha: fechaMx(), severidad: 'aviso', valor: 15, umbral: 10, referencia: 75 }])
    expect(await alertasDe(await parvadaCon('VER', postura({ ...semanaEn(75), 0: 65 })), 'caida_postura')).toEqual([])
    const nueva = await parvadaCon('VER', postura({ [-2]: 75, [-1]: 75, 0: 50 }))
    expect(await alertasDe(nueva, 'caida_postura')).toEqual([])
    expect((await tendenciaDe(nueva)).at(-1)).toMatchObject({ dias_base: 2, caida: null })
    // La referencia es solo de este indicador.
    expect((await alertasDe(nueva, 'postura_minima')).map((a) => a.referencia)).toEqual([null])
  })

  it('el promedio usa solo los 7 días de calendario anteriores, aunque falten bitácoras', async () => {
    const p = await parvadaCon('VER', postura({ [-30]: 10, [-9]: 20, [-8]: 20, [-7]: 80, [-4]: 77, [-1]: 74, 0: 60 }))
    const filas = await tendenciaDe(p)
    expect(filas.map((f) => f.fecha)).not.toContain(fechaMx(-30))
    expect(filas.at(-1)).toMatchObject({ fecha: fechaMx(), promedio: 77, dias_base: 3, caida: 17 })
  })

  it('cuando entran aves, el promedio vuelve a empezar', async () => {
    const p = await parvadaCon('VER', postura(
      { [-8]: 80, [-7]: 80, [-6]: 80, [-5]: 80, [-4]: 80, [-3]: 55, [-2]: 55, [-1]: 55, 0: 55 },
      { [-8]: 100, [-7]: 100, [-6]: 100, [-5]: 100, [-4]: 100, [-3]: 300, [-2]: 300, [-1]: 299, 0: 299 },
    ))
    expect(await alertasDe(p, 'caida_postura')).toEqual([])
    const filas = await tendenciaDe(p)
    expect(filas.find((f) => f.fecha === fechaMx(-3))).toMatchObject({ dias_base: 0, caida: null })
    expect(filas.at(-1)).toMatchObject({ promedio: 55, dias_base: 3, caida: 0 })
  })

  it('con un mínimo de 3 aves, dos muertas en una parvada chica no avisan y la tercera sí', async () => {
    const chica = await parvadaCon('VER', [{ dia: -1, hembras: 150, muertas: 2 }, { dia: 0, hembras: 149, muertas: 1 }])
    // Sin mínimo, como nace la base, avisan los dos días.
    expect((await alertasDe(chica, 'mortalidad_diaria')).map((a) => a.severidad)).toEqual(['critica', 'aviso'])
    await ver(u.mvz, `update public.umbrales_alerta set minimo_aves = 3 where indicador = 'mortalidad_diaria' and centro_id is null`)
    expect((await alertasDe(chica, 'mortalidad_diaria')).map((a) => [a.fecha, a.severidad])).toEqual([[fechaMx(), 'aviso']])
    // La de 25 en 500 sigue crítica.
    expect((await alertasDe(PARVADA_CRE_VER, 'mortalidad_diaria')).map((a) => a.severidad)).toContain('critica')
    await ver(u.mvz, `update public.umbrales_alerta set minimo_aves = 0 where indicador = 'mortalidad_diaria' and centro_id is null`)
    await expect(ver(u.mvz, `update public.umbrales_alerta set minimo_aves = -1 where indicador = 'mortalidad_diaria'`)).rejects.toThrow(/check/)
  })

  it('apagar un límite en un centro calla solo ahí; si el renglón se desactiva, vuelve el de la red', async () => {
    const [enVer, enCdmx] = [await parvadaCon('VER', postura({ 0: 40 })), await parvadaCon('CDMX', postura({ 0: 40 }))]
    const severidades = async (p: string) => (await alertasDe(p, 'postura_minima')).map((a) => a.severidad)
    expect(await severidades(enVer)).toEqual(['critica'])
    const apagar = `insert into public.umbrales_alerta (indicador, etapa, centro_id, severidad, valor, apagado) values ('postura_minima', 'reproductora', $1, $2, $3, true) returning id`
    // Con la crítica apagada queda el aviso de la red; con los dos, nada.
    expect(await ver(u.mvz, apagar, [VER, 'critica', 45])).toHaveLength(1)
    expect(await severidades(enVer)).toEqual(['aviso'])
    expect(await ver(u.admin, apagar, [VER, 'aviso', 60])).toHaveLength(1)
    expect(await severidades(enVer)).toEqual([])
    expect(await severidades(enCdmx)).toEqual(['critica'])
    expect(await ver(u.admin, `update public.umbrales_alerta set activo = false where centro_id = $1 and indicador = 'postura_minima' returning id`, [VER])).toHaveLength(2)
    expect(await severidades(enVer)).toEqual(['critica'])
  })

  it('solo el MVZ de red y admin_app apagan o crean límites de un centro', async () => {
    for (const uid of [u.direccion, u.respVer, u.campoVer, u.compras]) {
      expect(await ver(uid, `update public.umbrales_alerta set apagado = true, minimo_aves = 99 returning id`)).toHaveLength(0)
      await expect(
        ver(uid, `insert into public.umbrales_alerta (indicador, centro_id, severidad, valor, apagado) values ('caida_postura', $1, 'aviso', 10, true)`, [VER]),
      ).rejects.toThrow(/row-level security/)
    }
  })

  it('cada quien ve la tendencia y las caídas de sus centros; logística y anon, nada', async () => {
    const p = await parvadaCon('VER', postura({ ...semanaEn(75), 0: 60 }))
    for (const uid of [u.respVer, u.mvz, u.direccion]) expect(await alertasDe(p, 'caida_postura', uid)).toHaveLength(1)
    expect(await alertasDe(p, 'caida_postura', u.respCdmx)).toEqual([])
    expect(await tendenciaDe(p, u.respCdmx)).toEqual([])
    expect(await ver(u.logistica, 'select 1 from public.v_tendencia_parvada')).toEqual([])
    await expect(base.comoAnon((tx) => tx.query('select 1 from public.v_tendencia_parvada'))).rejects.toThrow(/permission denied/)
  })

  it('ninguna clave se repite', async () => {
    const claves = (await ver<{ clave: string }>(u.mvz, 'select clave from public.v_alertas')).map((f) => f.clave)
    expect(claves.length).toBeGreaterThan(5)
    expect(new Set(claves).size).toBe(claves.length)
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
