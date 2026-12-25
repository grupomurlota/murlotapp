// @vitest-environment node
/**
 * Pruebas de permisos y comportamiento del bloque 2 (migración 0006): capturas,
 * conflictos de sincronización, RPC idempotente public.enviar_captura y
 * políticas del bucket privado «evidencias».
 *
 * RF-CEN-04 (reenviar no duplica), RF-CEN-05 (gana el último cambio por campo y
 * queda constancia para el responsable), RF-CEN-06 (fotos en Storage).
 * Usa el seed y supabase/seed/demo.sql: todo inventado.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Transaction } from '@electric-sql/pglite'
import { calcularCampos } from '../../src/lib/routines/calcular'
import { PLANTILLAS_FASE_1 } from '../../src/lib/routines/plantillasFase1'
import { idTarea } from '../../src/lib/routines/tareas'
import { crearBaseDePrueba, type BaseDePrueba } from './harness'

let base: BaseDePrueba

const u = {
  direccion: '',
  mvz: '',
  admin: '',
  administracion: '',
  respVer: '',
  campoVer: '',
  respCdmx: '',
  campoCdmx: '',
  logisticaCdmx: '',
}
let VER = ''
let CDMX = ''
const plantillas: Record<string, { id: string; version: number }> = {}
/** Captura con conflictos (la deja la prueba de fusión; la usan las de revisión). */
let idConflicto = ''

// Parvada y área de supabase/seed/demo.sql (UUID fijos, inventados).
const PARVADA_REP_DOMI_VER = 'de000000-0000-4000-8000-000000000301'
const PARVADA_REP_TETRA_VER = 'de000000-0000-4000-8000-000000000302'

/** Fecha `AAAA-MM-DD` de la Ciudad de México, `dias` antes (o después) de hoy. */
function fechaMx(dias: number): string {
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date())
  const [a, m, d] = hoy.split('-').map(Number)
  return new Date(Date.UTC(a ?? 2026, (m ?? 1) - 1, (d ?? 1) + dias)).toISOString().slice(0, 10)
}

// Cada captura de prueba con tarea lleva su propio día para que el id de la tarea no choque.
let diasUsados = 0
function fechaUnica(): string {
  diasUsados += 1
  return fechaMx(-diasUsados)
}

interface Respuesta {
  id: string
  resultado: 'creada' | 'sin_cambios' | 'fusionada'
  conflictos: number
}

async function enviar(uid: string, captura: Record<string, unknown>): Promise<Respuesta> {
  return base.comoUsuario(uid, async (tx) => {
    const res = await tx.query<{ r: Respuesta }>('select public.enviar_captura($1::jsonb) as r', [JSON.stringify(captura)])
    const r = res.rows[0]?.r
    if (!r) throw new Error('enviar_captura no respondió')
    return r
  })
}

/** Captura de R-01 (bitácora de reproductoras) de una parvada de Veranda, con su tarea. */
function capturaR01(opciones: { fecha?: string; parvada?: string; dispositivo?: string; marca?: string } = {}) {
  const fecha = opciones.fecha ?? fechaUnica()
  const parvada = opciones.parvada ?? PARVADA_REP_DOMI_VER
  const marca = opciones.marca ?? `${fecha}T18:00:00.000Z`
  const datos = { parvada, hembras_presentes: 400, machos_presentes: 40, mortalidad_hembras: 1, mortalidad_machos: 0 }
  return {
    id: randomUUID(),
    tarea_id: idTarea(VER, 'R-01', fecha, parvada),
    centro_id: VER,
    plantilla_id: plantillas['R-01']?.id,
    plantilla_version: plantillas['R-01']?.version,
    fecha,
    parvada_id: parvada,
    datos,
    campos_actualizados_en: Object.fromEntries(Object.keys(datos).map((k) => [k, marca])),
    fotos: [`${VER}/${fecha.slice(0, 7)}/${randomUUID()}.jpg`],
    capturado_en: marca,
    dispositivo: opciones.dispositivo ?? 'celular-a',
  }
}

async function filas<T>(tx: Transaction, sql: string, params: unknown[] = []): Promise<T[]> {
  return (await tx.query<T>(sql, params)).rows
}

async function captura(id: string) {
  const res = await base.db.query<{ datos: Record<string, unknown>; fotos: string[]; dispositivo: string | null }>(
    'select datos, fotos, dispositivo from public.capturas where id = $1',
    [id],
  )
  return res.rows[0]
}

async function estadoTarea(id: string): Promise<string | undefined> {
  const res = await base.db.query<{ estado: string }>('select estado::text as estado from public.tareas_rutina where id = $1', [id])
  return res.rows[0]?.estado
}

beforeAll(async () => {
  base = await crearBaseDePrueba({ demo: true })
  VER = await base.idCentro('VER')
  CDMX = await base.idCentro('CDMX')
  u.direccion = await base.crearUsuarioDePrueba('direccion@ejemplo.test', 'direccion', null)
  u.mvz = await base.crearUsuarioDePrueba('mvz@ejemplo.test', 'mvz', null)
  u.admin = await base.crearUsuarioDePrueba('admin@ejemplo.test', 'admin_app', null)
  u.administracion = await base.crearUsuarioDePrueba('administracion@ejemplo.test', 'administracion', null)
  u.respVer = await base.crearUsuarioDePrueba('resp.veranda@ejemplo.test', 'responsable_centro', 'VER')
  u.campoVer = await base.crearUsuarioDePrueba('campo.veranda@ejemplo.test', 'campo', 'VER')
  u.respCdmx = await base.crearUsuarioDePrueba('resp.cdmx@ejemplo.test', 'responsable_centro', 'CDMX')
  u.campoCdmx = await base.crearUsuarioDePrueba('campo.cdmx@ejemplo.test', 'campo', 'CDMX')
  u.logisticaCdmx = await base.crearUsuarioDePrueba('logistica.cdmx@ejemplo.test', 'logistica', 'CDMX')

  const res = await base.db.query<{ codigo: string; id: string; version: number }>(
    `select codigo, id, version from public.plantillas_rutina where vigente and codigo in ('R-01', 'R-03', 'R-14', 'R-17')`,
  )
  for (const fila of res.rows) plantillas[fila.codigo] = { id: fila.id, version: fila.version }
  for (const codigo of ['R-01', 'R-03', 'R-14', 'R-17']) {
    if (!plantillas[codigo]) throw new Error(`Falta la plantilla ${codigo} de 0005`)
  }
})

afterAll(async () => {
  await base?.cerrar()
})

describe('estructura de seguridad del bloque 2', () => {
  it('capturas y conflictos tienen RLS, auditoría y ningún permiso para anon; nadie borra', async () => {
    const res = await base.db.query<{ tabla: string; rls: boolean; auditada: boolean; anon: boolean; borra: boolean }>(
      `select t as tabla,
              c.relrowsecurity as rls,
              exists (select 1 from pg_trigger g join pg_proc p on p.oid = g.tgfoid
                      where g.tgrelid = c.oid and p.proname = 'auditar') as auditada,
              (has_table_privilege('anon', c.oid, 'select') or has_table_privilege('anon', c.oid, 'insert')
                or has_table_privilege('anon', c.oid, 'update') or has_table_privilege('anon', c.oid, 'delete')) as anon,
              has_table_privilege('authenticated', c.oid, 'delete') as borra
         from unnest(array['public.capturas', 'public.conflictos_sincronizacion']) as t
         join pg_class c on c.oid = t::regclass`,
    )
    expect(res.rows).toHaveLength(2)
    for (const fila of res.rows) {
      expect(fila, fila.tabla).toMatchObject({ rls: true, auditada: true, anon: false, borra: false })
    }
  })

  it('el bucket evidencias existe y es privado', async () => {
    const res = await base.db.query<{ public: boolean }>(`select public from storage.buckets where id = 'evidencias'`)
    expect(res.rows).toEqual([{ public: false }])
  })

  it('anon no envía, no ve capturas ni conflictos y no toca el bucket', async () => {
    await expect(
      base.comoAnon((tx) => tx.query('select public.enviar_captura($1::jsonb)', [JSON.stringify(capturaR01())])),
    ).rejects.toThrow(/permission denied/)
    await expect(base.comoAnon((tx) => tx.query('select * from public.capturas'))).rejects.toThrow(/permission denied/)
    await expect(base.comoAnon((tx) => tx.query('select * from public.conflictos_sincronizacion'))).rejects.toThrow(
      /permission denied/,
    )
    const objetos = await base.comoAnon((tx) => filas(tx, `select 1 from storage.objects where bucket_id = 'evidencias'`))
    expect(objetos).toHaveLength(0)
    await expect(
      base.comoAnon((tx) =>
        tx.query(`insert into storage.objects (bucket_id, name) values ('evidencias', $1)`, [`${VER}/2026-12/anon.jpg`]),
      ),
    ).rejects.toThrow(/row-level security/)
  })
})

describe('enviar_captura: quién puede', () => {
  it('campo de Veranda envía una bitácora de R-01 de Veranda y la tarea queda enviada', async () => {
    const c = capturaR01()
    const r = await enviar(u.campoVer, c)
    expect(r).toEqual({ id: c.id, resultado: 'creada', conflictos: 0 })
    expect(await estadoTarea(c.tarea_id)).toBe('enviada')
    const guardada = await captura(c.id)
    expect(guardada?.datos.hembras_presentes).toBe(400)
    expect(guardada?.fotos).toEqual(c.fotos)
    // Queda en la auditoría con quién la envió.
    const audit = await base.db.query<{ persona_id: string }>(
      `select persona_id from public.auditoria where tabla = 'public.capturas' and registro_id = $1 and accion = 'insert'`,
      [c.id],
    )
    expect(audit.rows).toEqual([{ persona_id: u.campoVer }])
  })

  it('campo de Veranda no envía capturas de CDMX', async () => {
    const fecha = fechaUnica()
    await expect(
      enviar(u.campoVer, {
        id: randomUUID(),
        centro_id: CDMX,
        plantilla_id: plantillas['R-03']?.id,
        plantilla_version: plantillas['R-03']?.version,
        fecha,
        datos: { huevo_primera: 500 },
        campos_actualizados_en: {},
        fotos: [],
        dispositivo: 'celular-a',
      }),
    ).rejects.toThrow(/No puedes capturar/)
  })

  it('campo de Veranda no envía rutinas de logística (R-14 vehículos)', async () => {
    await expect(
      enviar(u.campoVer, {
        id: randomUUID(),
        centro_id: VER,
        plantilla_id: plantillas['R-14']?.id,
        plantilla_version: plantillas['R-14']?.version,
        datos: { vehiculo: 'Camioneta de prueba', km_inicial: 1000 },
        campos_actualizados_en: {},
        fotos: [],
      }),
    ).rejects.toThrow(/No puedes capturar/)
    // Logística de CDMX sí (rutina por evento, sin tarea).
    const r = await enviar(u.logisticaCdmx, {
      id: randomUUID(),
      centro_id: CDMX,
      plantilla_id: plantillas['R-14']?.id,
      plantilla_version: plantillas['R-14']?.version,
      datos: { vehiculo: 'Camioneta de prueba', chofer: 'Chofer inventado', km_inicial: 1000 },
      campos_actualizados_en: {},
      fotos: [],
      dispositivo: 'celular-logistica',
    })
    expect(r.resultado).toBe('creada')
  })

  it('caja chica (R-17) con monto se rechaza: los montos van a finanzas', async () => {
    const base17 = {
      centro_id: VER,
      plantilla_id: plantillas['R-17']?.id,
      plantilla_version: plantillas['R-17']?.version,
      campos_actualizados_en: {},
      fotos: [],
    }
    await expect(
      enviar(u.campoVer, { ...base17, id: randomUUID(), datos: { concepto: 'Cloro', tipo: 'gasto', monto: 85.5 } }),
    ).rejects.toThrow(/finanzas/)
    // Tampoco con otro nombre de llave de dinero; y directo en la tabla nadie escribe.
    await expect(
      enviar(u.campoVer, { ...base17, id: randomUUID(), datos: { concepto: 'Cloro', importe_total: 85.5 } }),
    ).rejects.toThrow(/finanzas/)
    await expect(
      base.comoUsuario(u.campoVer, (tx) =>
        tx.query(
          `insert into public.capturas (id, centro_id, plantilla_id, plantilla_version, datos)
           values ($1, $2, $3, $4, '{"monto": 10}')`,
          [randomUUID(), VER, plantillas['R-17']?.id, plantillas['R-17']?.version],
        ),
      ),
    ).rejects.toThrow(/permission denied/)
    // Ni siquiera como superusuario entra un monto (lo revisa el disparador).
    await expect(
      base.db.query(
        `insert into public.capturas (id, centro_id, plantilla_id, plantilla_version, datos)
         values ($1, $2, $3, $4, '{"monto": 10}')`,
        [randomUUID(), VER, plantillas['R-17']?.id, plantillas['R-17']?.version],
      ),
    ).rejects.toThrow(/finanzas/)
  })

  it('nadie escribe directo en capturas: ni insertar ni cambiar datos o quitar fotos', async () => {
    const c = capturaR01()
    await enviar(u.campoVer, c)
    for (const uid of [u.campoVer, u.respVer, u.direccion, u.admin]) {
      await expect(
        base.comoUsuario(uid, (tx) =>
          tx.query(
            `update public.capturas set fotos = '{}', datos = '{"hembras_presentes": 0}',
                    campos_actualizados_en = '{"hembras_presentes": "2099-01-01T00:00:00Z"}' where id = $1`,
            [c.id],
          ),
        ),
      ).rejects.toThrow(/permission denied/)
    }
    const guardada = await captura(c.id)
    expect(guardada?.fotos).toEqual(c.fotos)
    expect(guardada?.datos.hembras_presentes).toBe(400)
    // Y la base tampoco deja quitar la evidencia de una captura (ni como superusuario).
    await expect(base.db.query(`update public.capturas set fotos = '{}' where id = $1`, [c.id])).rejects.toThrow(
      /fotos de una captura enviada no se quitan/,
    )
  })

  it('valida en la base lo mínimo: versión existente, fecha, tarea y carpeta de las fotos', async () => {
    const versionFalsa = { ...capturaR01(), plantilla_version: 99 }
    await expect(enviar(u.campoVer, versionFalsa)).rejects.toThrow(/no existe/)

    const futura = capturaR01({ fecha: fechaMx(3) })
    await expect(enviar(u.campoVer, futura)).rejects.toThrow(/días que no han llegado/)
    // Mañana sí se acepta (celular con la hora un poco adelantada).
    expect((await enviar(u.campoVer, capturaR01({ fecha: fechaMx(1) }))).resultado).toBe('creada')

    const tareaFalsa = { ...capturaR01(), tarea_id: randomUUID() }
    await expect(enviar(u.campoVer, tareaFalsa)).rejects.toThrow(/La tarea no corresponde/)

    const fotoAjena = { ...capturaR01(), fotos: [`${CDMX}/2026-12/ajena.jpg`] }
    await expect(enviar(u.campoVer, fotoAjena)).rejects.toThrow(/carpeta de su centro/)

    await expect(enviar(u.campoVer, { id: randomUUID() })).rejects.toThrow(/le falta/)
  })
})

describe('enviar_captura: idempotencia y fusión por campo (RF-CEN-04, RF-CEN-05)', () => {
  it('reenviar exactamente lo mismo 3 veces deja una sola fila y responde sin_cambios', async () => {
    const c = capturaR01()
    expect((await enviar(u.campoVer, c)).resultado).toBe('creada')
    for (let i = 0; i < 3; i++) {
      expect(await enviar(u.campoVer, c)).toEqual({ id: c.id, resultado: 'sin_cambios', conflictos: 0 })
    }
    const n = await base.db.query<{ n: number }>('select count(*)::int as n from public.capturas where id = $1', [c.id])
    expect(n.rows[0]?.n).toBe(1)
    const tareas = await base.db.query<{ n: number }>('select count(*)::int as n from public.tareas_rutina where id = $1', [
      c.tarea_id,
    ])
    expect(tareas.rows[0]?.n).toBe(1)
    // Sin cambios no escribe: una sola entrada de auditoría (la de la alta).
    const audit = await base.db.query<{ n: number }>(
      `select count(*)::int as n from public.auditoria where tabla = 'public.capturas' and registro_id = $1`,
      [c.id],
    )
    expect(audit.rows[0]?.n).toBe(1)
  })

  it('dos celulares con marcas distintas: gana la más reciente por campo y queda el conflicto', async () => {
    const fecha = fechaUnica()
    const a = capturaR01({ fecha, parvada: PARVADA_REP_TETRA_VER, dispositivo: 'celular-a', marca: `${fecha}T18:00:00.000Z` })
    idConflicto = a.id
    expect((await enviar(u.campoVer, a)).resultado).toBe('creada')

    // El celular B editó sin señal: hembras más tarde (gana B), mortalidad antes (gana A),
    // agregó agua (campo nuevo) y otra foto.
    const b = {
      ...a,
      dispositivo: 'celular-b',
      datos: { ...a.datos, hembras_presentes: 398, mortalidad_hembras: 3, agua_litros: 110 },
      campos_actualizados_en: {
        ...a.campos_actualizados_en,
        hembras_presentes: `${fecha}T19:30:00.000Z`,
        mortalidad_hembras: `${fecha}T17:00:00.000Z`,
        agua_litros: `${fecha}T19:30:00.000Z`,
      },
      fotos: [`${VER}/${fecha.slice(0, 7)}/foto-b.jpg`],
    }
    const r = await enviar(u.respVer, b)
    expect(r).toEqual({ id: a.id, resultado: 'fusionada', conflictos: 2 })

    const final = await captura(a.id)
    expect(final?.datos).toMatchObject({ hembras_presentes: 398, mortalidad_hembras: 1, agua_litros: 110, machos_presentes: 40 })
    expect(final?.fotos).toEqual([...a.fotos, ...b.fotos])
    expect(final?.dispositivo).toBe('celular-b')

    const conflictos = await base.db.query<{
      campo: string
      valor_a: unknown
      valor_b: unknown
      valor_final: unknown
      dispositivo_a: string
      dispositivo_b: string
      centro_id: string
    }>(
      `select campo, valor_a, valor_b, valor_final, dispositivo_a, dispositivo_b, centro_id
         from public.conflictos_sincronizacion where captura_id = $1 order by campo`,
      [a.id],
    )
    expect(conflictos.rows).toEqual([
      { campo: 'hembras_presentes', valor_a: 400, valor_b: 398, valor_final: 398, dispositivo_a: 'celular-a', dispositivo_b: 'celular-b', centro_id: VER },
      { campo: 'mortalidad_hembras', valor_a: 1, valor_b: 3, valor_final: 1, dispositivo_a: 'celular-a', dispositivo_b: 'celular-b', centro_id: VER },
    ])

    // El celular A reenvía su versión vieja (se perdió la respuesta): no cambia nada ni repite conflictos.
    expect(await enviar(u.campoVer, a)).toEqual({ id: a.id, resultado: 'sin_cambios', conflictos: 0 })
    const n = await base.db.query<{ n: number }>(
      'select count(*)::int as n from public.conflictos_sincronizacion where captura_id = $1',
      [a.id],
    )
    expect(n.rows[0]?.n).toBe(2)
  })

  it('el mismo celular que corrige un campo no deja conflicto', async () => {
    const fecha = fechaUnica()
    const a = capturaR01({ fecha, dispositivo: 'celular-c' })
    await enviar(u.campoVer, a)
    const corregida = {
      ...a,
      datos: { ...a.datos, mortalidad_machos: 1 },
      campos_actualizados_en: { ...a.campos_actualizados_en, mortalidad_machos: `${fecha}T20:00:00.000Z` },
    }
    expect(await enviar(u.campoVer, corregida)).toEqual({ id: a.id, resultado: 'fusionada', conflictos: 0 })
    expect((await captura(a.id))?.datos.mortalidad_machos).toBe(1)
  })

  it('una captura no cambia de centro, rutina ni fecha', async () => {
    const a = capturaR01()
    await enviar(u.campoVer, a)
    await expect(enviar(u.campoVer, { ...capturaR01(), id: a.id })).rejects.toThrow(/otro centro, rutina, tarea, fecha/)
    await expect(
      base.comoUsuario(u.campoVer, (tx) => tx.query(`update public.capturas set fecha = fecha - 1 where id = $1`, [a.id])),
    ).rejects.toThrow(/permission denied/)
    await expect(base.db.query(`update public.capturas set fecha = fecha - 1 where id = $1`, [a.id])).rejects.toThrow(
      /no cambia de centro/,
    )
    await expect(
      base.comoUsuario(u.campoVer, (tx) => tx.query(`delete from public.capturas where id = $1`, [a.id])),
    ).rejects.toThrow(/permission denied/)
  })

  it('quien no puede ver la captura no la «fusiona» ni la pisa', async () => {
    const a = capturaR01()
    await enviar(u.campoVer, a)
    // Campo de CDMX manda la captura de Veranda tal cual: no tiene permiso en Veranda.
    await expect(enviar(u.campoCdmx, a)).rejects.toThrow(/No puedes capturar/)
    // Reusa el id con una captura de SU centro y una rutina que sí captura (R-03 en CDMX).
    const deCdmx = {
      id: a.id,
      centro_id: CDMX,
      plantilla_id: plantillas['R-03']?.id,
      plantilla_version: plantillas['R-03']?.version,
      fecha: a.fecha,
      datos: { huevo_primera: 999 },
      campos_actualizados_en: { huevo_primera: '2099-01-01T00:00:00Z' },
      fotos: [],
      dispositivo: 'celular-cdmx',
    }
    await expect(enviar(u.campoCdmx, deCdmx)).rejects.toThrow(/otro centro, rutina, tarea, fecha o lugar/)
    const original = await captura(a.id)
    expect(original?.datos).toEqual(a.datos)
    expect(original?.dispositivo).toBe('celular-a')
  })

  it('una marca del futuro (celular con la hora adelantada) no gana para siempre', async () => {
    const fecha = fechaUnica()
    // Celular A con la fecha en 2099.
    const a = capturaR01({ fecha, dispositivo: 'celular-adelantado', marca: '2099-01-01T00:00:00.000Z' })
    expect((await enviar(u.campoVer, a)).resultado).toBe('creada')
    const marcas = await base.db.query<{ m: string; c: string; ahora: string }>(
      `select (campos_actualizados_en ->> 'mortalidad_hembras') as m, capturado_en::text as c, (now() + interval '11 minutes')::text as ahora
         from public.capturas where id = $1`,
      [a.id],
    )
    const fila = marcas.rows[0]
    expect(Date.parse(fila?.m ?? '')).toBeLessThan(Date.parse('2099-01-01T00:00:00Z'))
    expect(Date.parse(fila?.m ?? '')).toBeLessThan(Date.parse(fila?.ahora ?? ''))
    expect(Date.parse(fila?.c ?? '')).toBeLessThan(Date.parse(fila?.ahora ?? ''))

    // Al rato, el responsable corrige desde otro celular con la hora correcta: gana la corrección.
    await new Promise((r) => setTimeout(r, 5))
    const ahora = new Date(Date.now() + 11 * 60_000).toISOString()
    const correccion = {
      ...a,
      dispositivo: 'celular-resp',
      datos: { ...a.datos, mortalidad_hembras: 7 },
      campos_actualizados_en: { mortalidad_hembras: ahora },
      capturado_en: ahora,
    }
    expect((await enviar(u.respVer, correccion)).resultado).toBe('fusionada')
    expect((await captura(a.id))?.datos.mortalidad_hembras).toBe(7)
  })

  it('al fusionar, los calculados se recalculan con los datos que quedaron', async () => {
    const fecha = fechaUnica()
    const comun = { parvada: PARVADA_REP_DOMI_VER, hembras_presentes: 400 }
    // Celular A: incubable 300 editado a las 10:00, encolado a las 10:30.
    const a = {
      ...capturaR01({ fecha, dispositivo: 'celular-a' }),
      datos: { ...comun, huevo_primera_incubable: 300, total_huevo: 300, porcentaje_postura: 75, porcentaje_incubable: 100 },
      campos_actualizados_en: { parvada: `${fecha}T16:00:00.000Z`, hembras_presentes: `${fecha}T16:00:00.000Z`, huevo_primera_incubable: `${fecha}T16:00:00.000Z` },
      capturado_en: `${fecha}T16:30:00.000Z`,
      fotos: [],
    }
    // Celular B: incubable 320 editado a las 10:10, encolado a las 10:15.
    const b = {
      ...a,
      dispositivo: 'celular-b',
      datos: { ...comun, huevo_primera_incubable: 320, total_huevo: 320, porcentaje_postura: 80, porcentaje_incubable: 100 },
      campos_actualizados_en: { parvada: `${fecha}T16:10:00.000Z`, hembras_presentes: `${fecha}T16:10:00.000Z`, huevo_primera_incubable: `${fecha}T16:10:00.000Z` },
      capturado_en: `${fecha}T16:15:00.000Z`,
    }
    expect((await enviar(u.campoVer, a)).resultado).toBe('creada')
    const r = await enviar(u.respVer, b)
    expect(r.resultado).toBe('fusionada')
    // Solo el dato capturado deja constancia, no sus calculados.
    expect(r.conflictos).toBe(1)
    expect((await captura(a.id))?.datos).toMatchObject({ huevo_primera_incubable: 320, total_huevo: 320, porcentaje_postura: 80, porcentaje_incubable: 100 })

    // En el otro orden queda lo mismo.
    const fecha2 = fechaUnica()
    const id2 = randomUUID()
    const conFecha = (c: typeof a) => ({
      ...c,
      id: id2,
      fecha: fecha2,
      tarea_id: idTarea(VER, 'R-01', fecha2, PARVADA_REP_DOMI_VER),
      campos_actualizados_en: Object.fromEntries(Object.entries(c.campos_actualizados_en).map(([k, v]) => [k, v.replace(fecha, fecha2)])),
      capturado_en: c.capturado_en.replace(fecha, fecha2),
    })
    expect((await enviar(u.respVer, conFecha(b))).resultado).toBe('creada')
    // Lo de A es más viejo: no cambia nada (queda constancia del choque).
    expect(await enviar(u.campoVer, conFecha(a))).toEqual({ id: id2, resultado: 'sin_cambios', conflictos: 1 })
    expect((await captura(id2))?.datos).toMatchObject({ huevo_primera_incubable: 320, total_huevo: 320, porcentaje_postura: 80 })
  })

  it('guarda fecha, hora y campo de cada foto; quién la tomó lo pone el servidor', async () => {
    const c = capturaR01()
    const ruta = c.fotos[0] as string
    await enviar(u.campoVer, {
      ...c,
      fotos_meta: [
        { ruta, campo_id: 'foto_parvada', tomada_en: `${c.fecha}T15:00:00.000Z`, tomada_por: u.direccion },
        { ruta: `${CDMX}/2026-12/ajena.jpg`, campo_id: 'x', tomada_en: `${c.fecha}T15:00:00.000Z` },
      ],
    })
    const res = await base.db.query<{ fotos_meta: { ruta: string; campo_id: string; tomada_en: string; tomada_por: string }[] }>(
      'select fotos_meta from public.capturas where id = $1',
      [c.id],
    )
    const meta = res.rows[0]?.fotos_meta ?? []
    expect(meta).toHaveLength(1)
    expect(meta[0]).toMatchObject({ ruta, campo_id: 'foto_parvada', tomada_por: u.campoVer })
    expect(Date.parse(meta[0]?.tomada_en ?? '')).toBe(Date.parse(`${c.fecha}T15:00:00.000Z`))
  })
})

describe('calculados en la base', () => {
  it('public.calcular_campos_captura da lo mismo que calcularCampos de la app', async () => {
    const casos: Array<[string, Record<string, unknown>]> = [
      ['R-01', { hembras_presentes: 400, huevo_primera_incubable: 300, huevo_jumbo: '1,250', huevo_roto: 3, huevo_picado: 2, alimento_cantidad: 2, alimento_unidad: 'costal_25' }],
      ['R-01', { hembras_presentes: 0, huevo_primera_incubable: 10, alimento_cantidad: '12,5', alimento_unidad: 'kg' }],
      ['R-14', { km_inicial: 1000, km_final: 1085.5 }],
      ['R-14', { km_final: 20 }],
      ['R-08', { cantidad: 3, unidad: 'bulto_20' }],
    ]
    for (const [codigo, datos] of casos) {
      const plantilla = PLANTILLAS_FASE_1.find((p) => p.codigo === codigo)
      if (!plantilla) throw new Error(`Falta ${codigo}`)
      const res = await base.db.query<{ r: Record<string, number | null> }>(
        'select public.calcular_campos_captura($1::jsonb, $2::jsonb) as r',
        [JSON.stringify(plantilla.campos), JSON.stringify({ ...datos, total_huevo: 9999 })],
      )
      const app = calcularCampos(plantilla, datos as Record<string, string | number>)
      expect(res.rows[0]?.r, codigo).toEqual(app)
    }
  })
})

describe('los porcentajes redondean igual en la base y en la app', () => {
  it('también a la mitad exacta y con decimales, en todas las rutinas que los usan', async () => {
    expect(calcularCampos({ campos: [{ id: 'p', etiqueta: 'p', tipo: 'calculado', formula: 'porcentaje(a, b)' }] }, { a: 23, b: 80 })).toEqual({ p: 28.8 })
    const conPorcentaje = PLANTILLAS_FASE_1.flatMap((p) =>
      p.campos.filter((c) => c.formula?.startsWith('porcentaje(')).map((c) => `${p.codigo} ${c.id}`),
    )
    expect(conPorcentaje).toEqual([
      'R-01 porcentaje_postura', 'R-01 porcentaje_incubable', 'R-03 porcentaje_roto_picado', 'R-04 porcentaje_nacimiento', 'R-04 porcentaje_sobre_ingresados',
      'R-16 porcentaje_merma', 'R-16 porcentaje_primera',
    ])
    const formula = { campos: [{ id: 'p', etiqueta: 'p', tipo: 'calculado' as const, formula: 'porcentaje(a, b)' }] }
    const pares: { a: number; b: number }[] = [{ a: -23, b: 80 }, { a: 1.15, b: 4 }, { a: 0.1, b: 0.3 }, { a: 999_999, b: 1_000_000 }, { a: 1, b: 3_000_000 }]
    // 80, 160, 400 y 2000 dan muchas mitades exactas.
    for (const b of [7, 80, 160, 400, 2000]) for (let a = 0; a <= b; a += 1) pares.push({ a, b })
    const { rows } = await base.db.query<{ p: number }>(
      `select (public.calcular_campos_captura($1::jsonb, x.datos) ->> 'p')::float8 as p
         from jsonb_array_elements($2::jsonb) with ordinality as x (datos, n) order by x.n`,
      [JSON.stringify(formula.campos), JSON.stringify(pares)],
    )
    const distintos = pares.flatMap((par, i) => {
      const app = calcularCampos(formula, par).p
      return app === rows[i]?.p ? [] : [{ ...par, app, base: rows[i]?.p }]
    })
    expect(distintos).toEqual([])
  })
})

describe('enviar_captura: estado de la tarea', () => {
  it('una tarea pendiente pasa a enviada', async () => {
    const c = capturaR01()
    await base.comoUsuario(u.campoVer, (tx) =>
      tx.query(
        `insert into public.tareas_rutina (id, centro_id, plantilla_id, plantilla_version, fecha, parvada_id, estado)
         values ($1, $2, $3, $4, $5::date, $6, 'pendiente')`,
        [c.tarea_id, VER, c.plantilla_id, c.plantilla_version, c.fecha, c.parvada_id],
      ),
    )
    expect(await estadoTarea(c.tarea_id)).toBe('pendiente')
    await enviar(u.campoVer, c)
    expect(await estadoTarea(c.tarea_id)).toBe('enviada')
  })

  it('una tarea revisada no vuelve a enviada', async () => {
    const c = capturaR01()
    await enviar(u.campoVer, c)
    await base.comoUsuario(u.respVer, (tx) =>
      tx.query(`update public.tareas_rutina set estado = 'revisada' where id = $1`, [c.tarea_id]),
    )
    expect(await estadoTarea(c.tarea_id)).toBe('revisada')
    const edicion = {
      ...c,
      datos: { ...c.datos, mortalidad_hembras: 2 },
      campos_actualizados_en: { ...c.campos_actualizados_en, mortalidad_hembras: `${c.fecha}T21:00:00.000Z` },
    }
    expect((await enviar(u.campoVer, edicion)).resultado).toBe('fusionada')
    expect(await estadoTarea(c.tarea_id)).toBe('revisada')
    // Otra captura de la misma tarea (por ejemplo, apertura y cierre) tampoco la regresa.
    expect((await enviar(u.campoVer, { ...c, id: randomUUID() })).resultado).toBe('creada')
    expect(await estadoTarea(c.tarea_id)).toBe('revisada')
  })
})

describe('quién ve capturas y conflictos', () => {
  it('capturas: su centro y sus rutinas; la red las ve', async () => {
    const centros = async (uid: string) =>
      base.comoUsuario(uid, async (tx) =>
        (
          await filas<{ codigo: string }>(
            tx,
            `select distinct c.codigo from public.capturas k join public.centros c on c.id = k.centro_id order by 1`,
          )
        ).map((f) => f.codigo),
      )
    expect(await centros(u.campoVer)).toEqual(['VER'])
    expect(await centros(u.respVer)).toEqual(['VER'])
    expect(await centros(u.direccion)).toEqual(['CDMX', 'VER'])
    // Desde 0007 el MVZ no ve las rutinas de logística (R-14 vehículos), que es lo único de CDMX aquí.
    expect(await centros(u.mvz)).toEqual(['VER'])
    // Campo de CDMX no ve Veranda ni la rutina de logística de su centro.
    expect(await centros(u.campoCdmx)).toEqual([])
    // Logística de CDMX ve su R-14, no las bitácoras.
    expect(await centros(u.logisticaCdmx)).toEqual(['CDMX'])
    expect(await centros(u.respCdmx)).toEqual(['CDMX'])
  })

  it('conflictos: los ven responsable de Veranda, MVZ y Dirección; campo y CDMX no', async () => {
    const cuantos = async (uid: string) =>
      base.comoUsuario(uid, async (tx) => (await filas(tx, 'select * from public.conflictos_sincronizacion')).length)
    expect(await cuantos(u.respVer)).toBeGreaterThanOrEqual(2)
    expect(await cuantos(u.mvz)).toBeGreaterThanOrEqual(2)
    expect(await cuantos(u.direccion)).toBeGreaterThanOrEqual(2)
    expect(await cuantos(u.campoCdmx)).toBe(0)
    expect(await cuantos(u.respCdmx)).toBe(0)
    expect(await cuantos(u.campoVer)).toBe(0)
    expect(await cuantos(u.administracion)).toBe(0)
  })

  it('solo responsable o MVZ marcan revisado; la base pone quién y cuándo', async () => {
    // Campo de Veranda no los ve: su update no toca nada.
    const campo = await base.comoUsuario(u.campoVer, (tx) =>
      tx.query(`update public.conflictos_sincronizacion set revisado_en = now() where captura_id = $1`, [idConflicto]),
    )
    expect(campo.affectedRows).toBe(0)
    // Dirección los ve pero no los revisa.
    const direccion = await base.comoUsuario(u.direccion, (tx) =>
      tx.query(`update public.conflictos_sincronizacion set revisado_en = now() where captura_id = $1`, [idConflicto]),
    )
    expect(direccion.affectedRows).toBe(0)

    const resp = await base.comoUsuario(u.respVer, (tx) =>
      tx.query(
        `update public.conflictos_sincronizacion set revisado_en = now(), revisado_por = $2
          where captura_id = $1 and campo = 'hembras_presentes'`,
        [idConflicto, u.mvz],
      ),
    )
    expect(resp.affectedRows).toBe(1)
    const fila = await base.db.query<{ revisado_por: string; revisado_en: string | null }>(
      `select revisado_por, revisado_en from public.conflictos_sincronizacion where captura_id = $1 and campo = 'hembras_presentes'`,
      [idConflicto],
    )
    expect(fila.rows[0]?.revisado_por).toBe(u.respVer)
    expect(fila.rows[0]?.revisado_en).not.toBeNull()

    // Nadie cambia el valor que quedó ni inserta conflictos a mano.
    await expect(
      base.comoUsuario(u.respVer, (tx) =>
        tx.query(`update public.conflictos_sincronizacion set valor_final = '0' where captura_id = $1`, [idConflicto]),
      ),
    ).rejects.toThrow(/permission denied/)
    await expect(
      base.comoUsuario(u.respVer, (tx) =>
        tx.query(`insert into public.conflictos_sincronizacion (captura_id, centro_id, campo) values ($1, $2, 'x')`, [
          idConflicto,
          VER,
        ]),
      ),
    ).rejects.toThrow(/permission denied/)
    // Nadie llama directo a la función de constancia (solo enviar_captura): ni otro centro ni
    // quien captura la rutina en el mismo centro.
    for (const uid of [u.campoCdmx, u.campoVer, u.respVer]) {
      await expect(
        base.comoUsuario(uid, (tx) =>
          tx.query(`select public.registrar_conflicto_sincronizacion($1, 'huevo_primera', '1', '999', '999', 'celular-fantasma', 'otro')`, [
            idConflicto,
          ]),
        ),
      ).rejects.toThrow(/permission denied/)
    }
  })
})

describe('Storage: bucket evidencias', () => {
  const subir = (uid: string, ruta: string) =>
    base.comoUsuario(uid, (tx) =>
      tx.query(`insert into storage.objects (bucket_id, name, metadata) values ('evidencias', $1, '{"mimetype": "image/jpeg"}')`, [ruta]),
    )
  const ve = (uid: string, ruta: string) =>
    base.comoUsuario(uid, async (tx) => (await filas(tx, `select 1 from storage.objects where bucket_id = 'evidencias' and name = $1`, [ruta])).length === 1)

  it('quien captura sube en la carpeta de su centro, no en la de otro ni en una inventada', async () => {
    const ruta = `${VER}/2026-12/${randomUUID()}.jpg`
    await subir(u.campoVer, ruta)
    await expect(subir(u.campoVer, `${CDMX}/2026-12/${randomUUID()}.jpg`)).rejects.toThrow(/row-level security/)
    await expect(subir(u.campoVer, `sin-centro/${randomUUID()}.jpg`)).rejects.toThrow(/row-level security/)
    // Un rol de red tampoco sube a una carpeta que no es un centro.
    await expect(subir(u.mvz, `${randomUUID()}/2026-12/${randomUUID()}.jpg`)).rejects.toThrow(/row-level security/)
    // Mismo nombre = misma foto: la segunda subida choca (la app la toma como hecha).
    await expect(subir(u.campoVer, ruta)).rejects.toThrow(/duplicate key/)
    // Comercial no captura rutinas: no sube.
    const comercial = await base.crearUsuarioDePrueba('comercial@ejemplo.test', 'comercial', null)
    await expect(subir(comercial, `${VER}/2026-12/${randomUUID()}.jpg`)).rejects.toThrow(/row-level security/)
  })

  it('leen quienes ven la captura de la foto (mismo criterio que capturas); nadie actualiza ni borra', async () => {
    const c = capturaR01()
    const ruta = c.fotos[0] as string
    await subir(u.campoVer, ruta)
    // Antes de que llegue la captura, solo quien la subió la ve.
    expect(await ve(u.campoVer, ruta)).toBe(true)
    expect(await ve(u.respVer, ruta)).toBe(false)
    await enviar(u.campoVer, c)

    expect(await ve(u.campoVer, ruta)).toBe(true)
    expect(await ve(u.respVer, ruta)).toBe(true)
    expect(await ve(u.direccion, ruta)).toBe(true)
    expect(await ve(u.mvz, ruta)).toBe(true)
    expect(await ve(u.campoCdmx, ruta)).toBe(false)
    expect(await ve(u.respCdmx, ruta)).toBe(false)
    // Según la matriz de docs/02 §9, estos roles no ven bitácoras: tampoco sus fotos.
    const comercialRed = await base.crearUsuarioDePrueba('comercial.red@ejemplo.test', 'comercial', null)
    const logisticaVer = await base.crearUsuarioDePrueba('logistica.veranda@ejemplo.test', 'logistica', 'VER')
    const formacionVer = await base.crearUsuarioDePrueba('formacion.veranda@ejemplo.test', 'formacion', 'VER')
    for (const uid of [comercialRed, u.administracion, logisticaVer, formacionVer]) {
      expect(await ve(uid, ruta)).toBe(false)
      const lista = await base.comoUsuario(uid, (tx) => filas(tx, `select name from storage.objects where bucket_id = 'evidencias'`))
      expect(lista.map((f) => (f as { name: string }).name)).not.toContain(ruta)
    }

    const actualizado = await base.comoUsuario(u.campoVer, (tx) =>
      tx.query(`update storage.objects set metadata = '{}' where bucket_id = 'evidencias' and name = $1`, [ruta]),
    )
    expect(actualizado.affectedRows).toBe(0)
    const borrado = await base.comoUsuario(u.respVer, (tx) =>
      tx.query(`delete from storage.objects where bucket_id = 'evidencias' and name = $1`, [ruta]),
    )
    expect(borrado.affectedRows).toBe(0)
    expect(await ve(u.campoVer, ruta)).toBe(true)
  })

  it('los comprobantes de caja chica (subcarpeta finanzas) solo los leen Dirección y Administración', async () => {
    const ruta = `${VER}/finanzas/${randomUUID()}.jpg`
    await subir(u.campoVer, ruta)
    expect(await ve(u.campoVer, ruta)).toBe(false)
    expect(await ve(u.respVer, ruta)).toBe(false)
    expect(await ve(u.mvz, ruta)).toBe(false)
    expect(await ve(u.direccion, ruta)).toBe(true)
    expect(await ve(u.administracion, ruta)).toBe(true)
  })
})
