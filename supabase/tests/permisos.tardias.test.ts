// @vitest-environment node
/**
 * Lo capturado después de su día (0024): la regla de la hora, igual en la base y en la app; qué tareas
 * cuentan como tardías; quién las ve, y desde cuándo se espera una rutina nueva. Todo inventado.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { esCapturaTardia } from '../../src/lib/dominio/capturaTardia'
import { sumarDiasFecha } from '../../src/lib/dominio/fechas'
import { idTarea } from '../../src/lib/routines/tareas'
import { fechaHoyMexico } from '../../src/lib/supabase/tipos'
import { crearBaseDePrueba, type BaseDePrueba } from './harness'

let base: BaseDePrueba
let VER = ''
const u: Record<string, string> = {}
const plantillas: Record<string, { id: string; version: number }> = {}

const hoy = fechaHoyMexico()
const hace = (dias: number) => sumarDiasFecha(hoy, -dias)
/** A las 5 de la tarde de ese día, en México. */
const tarde = (fecha: string) => `${fecha}T17:00:00-06:00`
const ahora = () => new Date().toISOString()

function captura(codigo: string, fecha: string, capturadoEn: string, datos: Record<string, unknown> = { observaciones: 'Todo bien' }) {
  return {
    id: randomUUID() as string,
    tarea_id: idTarea(VER, codigo, fecha),
    centro_id: VER,
    plantilla_id: plantillas[codigo]?.id,
    plantilla_version: plantillas[codigo]?.version,
    fecha,
    datos,
    campos_actualizados_en: Object.fromEntries(Object.keys(datos).map((k) => [k, capturadoEn])),
    capturado_en: capturadoEn,
    dispositivo: 'prueba',
  }
}

async function enviar(uid: string, c: ReturnType<typeof captura>) {
  return base.comoUsuario(
    uid,
    async (tx) => (await tx.query<{ r: { resultado: string } }>('select public.enviar_captura($1::jsonb) as r', [JSON.stringify(c)])).rows[0]?.r.resultado,
  )
}

const SQL_TARDIAS = `select tarea_id, to_char(fecha, 'YYYY-MM-DD') as fecha from public.v_tareas_tardias where tarea_id = $1`

async function esTardia(tareaId: string): Promise<boolean> {
  return (await base.db.query(SQL_TARDIAS, [tareaId])).rows.length === 1
}

beforeAll(async () => {
  base = await crearBaseDePrueba({ demo: true })
  VER = await base.idCentro('VER')
  u.direccion = await base.crearUsuarioDePrueba('direccion@ejemplo.test', 'direccion', null)
  u.respVer = await base.crearUsuarioDePrueba('resp.veranda@ejemplo.test', 'responsable_centro', 'VER')
  u.campoVer = await base.crearUsuarioDePrueba('campo.veranda@ejemplo.test', 'campo', 'VER')
  u.respCdmx = await base.crearUsuarioDePrueba('resp.cdmx@ejemplo.test', 'responsable_centro', 'CDMX')
  u.logCdmx = await base.crearUsuarioDePrueba('logistica.cdmx@ejemplo.test', 'logistica', 'CDMX')
  const res = await base.db.query<{ codigo: string; id: string; version: number }>('select codigo, id, version from public.plantillas_rutina where vigente')
  for (const f of res.rows) plantillas[f.codigo] = { id: f.id, version: f.version }
})

afterAll(async () => {
  await base?.cerrar()
})

describe('desde qué hora es tarde', () => {
  it.each([
    ['2026-03-10', '2026-03-10T23:30:00-06:00', false],
    ['2026-03-10', '2026-03-11T03:59:59-06:00', false],
    ['2026-03-10', '2026-03-11T04:00:00-06:00', true],
    ['2026-03-10', '2026-03-12T08:00:00-06:00', true],
    ['2026-03-10', '2026-03-09T20:00:00-06:00', false],
    ['2026-12-31', '2027-01-01T04:00:00-06:00', true],
    // En julio también: México ya no cambia de horario. Y la hora puede venir en UTC.
    ['2026-07-15', '2026-07-16T09:59:59Z', false],
    ['2026-07-15', '2026-07-16T10:00:00Z', true],
  ])('lo del %s capturado el %s: %s, en la base y en la app', async (fecha, capturadoEn, esperado) => {
    const r = await base.db.query('select public.es_captura_tardia($1::date, $2::timestamptz) as tardia', [fecha, capturadoEn])
    expect(r.rows).toEqual([{ tardia: esperado }])
    expect(esCapturaTardia(fecha, capturadoEn)).toBe(esperado)
  })
})

describe('tareas capturadas después de su día', () => {
  it('hecha a tiempo sin señal y recibida tres días después es a tiempo, también si hoy se corrige', async () => {
    const c = captura('R-19', hace(3), tarde(hace(3)))
    expect(await enviar(u.respVer!, c)).toBe('creada')
    expect(await esTardia(c.tarea_id)).toBe(false)
    const corregida = { ...c, datos: { observaciones: 'Faltó cerrar una puerta' }, campos_actualizados_en: { observaciones: ahora() }, capturado_en: ahora() }
    expect(await enviar(u.respVer!, corregida)).toBe('fusionada')
    expect(await esTardia(c.tarea_id)).toBe(false)
  })

  it('capturada hoy con fecha de hace tres días es tardía, y reenviarla no cambia nada', async () => {
    const c = captura('R-26', hace(3), ahora())
    expect(await enviar(u.respVer!, c)).toBe('creada')
    expect(await esTardia(c.tarea_id)).toBe(true)
    expect(await enviar(u.respVer!, c)).toBe('sin_cambios')
    expect((await base.db.query(SQL_TARDIAS, [c.tarea_id])).rows).toEqual([{ tarea_id: c.tarea_id, fecha: hace(3) }])
  })

  it.each([
    ['con más datos', { observaciones: 'Todo bien', hora: '16:15' }, 'fusionada'],
    ['con los mismos datos', { observaciones: 'Todo bien' }, 'sin_cambios'],
  ])('si otro celular la capturó tarde y llegó antes, la hecha a tiempo sin señal cuenta: %s', async (_, datos, resultado) => {
    const fecha = resultado === 'fusionada' ? hace(7) : hace(8)
    const deB = { ...captura('R-19', fecha, ahora()), dispositivo: 'celular B' }
    expect(await enviar(u.respVer!, deB)).toBe('creada')
    expect(await esTardia(deB.tarea_id)).toBe(true)
    const inicial = async () => (await base.db.query('select capturado_inicial_en from public.capturas where id = $1', [deB.id])).rows
    const antes = await inicial()

    // El otro celular tiene la misma captura (su id sale de la tarea), hecha ese día.
    const deA = { ...captura('R-19', fecha, tarde(fecha), datos), id: deB.id, dispositivo: 'celular A' }
    expect(await enviar(u.respVer!, deA)).toBe(resultado)
    for (const uid of [u.direccion!, u.respVer!]) {
      expect(await base.comoUsuario(uid, async (tx) => (await tx.query(SQL_TARDIAS, [deB.tarea_id])).rows)).toEqual([])
    }
    // El libro de aves ordena con la hora del primer envío: esa no se mueve.
    expect(await inicial()).toEqual(antes)
    // Corregirla o reenviarla hoy no la vuelve tardía.
    await enviar(u.respVer!, { ...deB, datos: { observaciones: 'Otra' }, campos_actualizados_en: { observaciones: ahora() }, capturado_en: ahora() })
    expect(await esTardia(deB.tarea_id)).toBe(false)

    // Esa hora solo la lee quien ve la captura, y nadie la escribe directo.
    const horas = (uid: string) => base.comoUsuario(uid, async (tx) => (await tx.query('select 1 from public.capturas_hora_temprana where captura_id = $1', [deB.id])).rows.length)
    expect(await Promise.all([u.direccion!, u.respVer!, u.respCdmx!, u.logCdmx!].map(horas))).toEqual([1, 1, 0, 0])
    for (const sql of ['insert into public.capturas_hora_temprana values (gen_random_uuid(), now())', 'update public.capturas_hora_temprana set capturado_en = now()', 'delete from public.capturas_hora_temprana']) {
      await expect(base.comoUsuario(u.respVer!, (tx) => tx.query(sql))).rejects.toThrow(/permission denied/)
    }
    await expect(base.comoAnon((tx) => tx.query('select 1 from public.capturas_hora_temprana'))).rejects.toThrow(/permission denied/)
  })

  it('un envío rechazado no deja su hora', async () => {
    const c = captura('R-19', hace(9), ahora())
    await enviar(u.respVer!, c)
    const deOtraRutina = { ...captura('R-26', hace(9), tarde(hace(9))), id: c.id }
    await expect(enviar(u.respVer!, deOtraRutina)).rejects.toMatchObject({ code: '22023' })
    expect(await esTardia(c.tarea_id)).toBe(true)
  })

  it('con una captura a tiempo, de varias áreas, la tarea es a tiempo', async () => {
    const otraArea = captura('R-10', hace(4), ahora())
    await enviar(u.campoVer!, otraArea)
    expect(await esTardia(otraArea.tarea_id)).toBe(true)
    await enviar(u.campoVer!, captura('R-10', hace(4), tarde(hace(4))))
    expect(await esTardia(otraArea.tarea_id)).toBe(false)
  })

  it('una captura de antes de guardar su primera hora cuenta como a tiempo', async () => {
    const c = captura('R-19', hace(5), ahora())
    await enviar(u.respVer!, c)
    expect(await esTardia(c.tarea_id)).toBe(true)
    await base.db.exec(`set session_replication_role = replica;
      update public.capturas set capturado_inicial_en = null where id = '${c.id}';
      set session_replication_role = origin;`)
    expect(await esTardia(c.tarea_id)).toBe(false)
  })

  it('la ven Dirección y el responsable de su centro; el de otro centro, logística y los visitantes no', async () => {
    const c = captura('R-19', hace(6), ahora())
    await enviar(u.respVer!, c)
    const ve = async (uid: string) => base.comoUsuario(uid, async (tx) => (await tx.query(SQL_TARDIAS, [c.tarea_id])).rows.length)
    expect(await ve(u.direccion!)).toBe(1)
    expect(await ve(u.respVer!)).toBe(1)
    expect(await ve(u.respCdmx!)).toBe(0)
    expect(await ve(u.logCdmx!)).toBe(0)
    await expect(base.comoAnon((tx) => tx.query(SQL_TARDIAS, [c.tarea_id]))).rejects.toThrow(/permission denied/)
    const vista = await base.db.query(`select reloptions from pg_class where oid = 'public.v_tareas_tardias'::regclass`)
    expect(vista.rows).toEqual([{ reloptions: ['security_invoker=true'] }])
  })
})

describe('desde cuándo se espera una rutina', () => {
  const conFecha = async () =>
    (await base.db.query(`select codigo, version, (esperada_desde - public.hoy_mx())::int as faltan from public.plantillas_rutina where esperada_desde is not null`)).rows

  it('solo la apertura la tiene, desde mañana, y ni el responsable ni campo la cambian', async () => {
    expect(await conFecha()).toEqual([{ codigo: 'R-26', version: 1, faltan: 1 }])
    for (const uid of [u.respVer!, u.campoVer!]) {
      const r = await base.comoUsuario(uid, (tx) => tx.query('update public.plantillas_rutina set esperada_desde = null'))
      expect(r.affectedRows).toBe(0)
    }
    expect(await conFecha()).toEqual([{ codigo: 'R-26', version: 1, faltan: 1 }])
  })
})
