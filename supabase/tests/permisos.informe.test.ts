// @vitest-environment node
/**
 * Informe semanal (RF-CEN-15): quién lo lee, qué se le quita a cada rol y la copia que se guarda al
 * firmar. Todo inventado.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sumarDiasFecha } from '../../src/lib/dominio/fechas'
import { corteDelInforme } from '../../src/lib/dominio/informe'
import { idTarea } from '../../src/lib/routines/tareas'
import { fechaHoyMexico } from '../../src/lib/supabase/tipos'
import { crearBaseDePrueba, type BaseDePrueba } from './harness'

let base: BaseDePrueba
let VER = ''
let CDMX = ''
const u: Record<string, string> = {}
const plantillas: Record<string, { id: string; version: number }> = {}

const CORTE = '2026-12-19'
const REPRO = 'de000000-0000-4000-8000-000000000301'

type Json = any

async function ver<T>(quien: string, sql: string, params: unknown[] = []): Promise<T[]> {
  return base.comoUsuario(u[quien] ?? '', async (tx) => (await tx.query<T>(sql, params)).rows)
}

interface Opciones {
  quien?: string
  centro?: string
  hora?: string
  id?: string
  parvada?: string
  /** Para una firma: con el id de su tarea, como la manda la app. */
  tarea?: string
}

/** Lo que manda la app al enviar una captura de ese día. */
function enviar(codigo: string, fecha: string, datos: Record<string, unknown>, o: Opciones = {}): Promise<string | undefined> {
  const p = plantillas[codigo]!
  const en = `${o.hora ?? `${fecha}T10:00`}:00-06:00`
  const cuerpo = {
    id: o.id ?? o.tarea ?? randomUUID(), tarea_id: o.tarea ?? null, centro_id: o.centro ?? VER, plantilla_id: p.id, plantilla_version: p.version,
    parvada_id: o.parvada ?? null, fecha, datos, campos_actualizados_en: Object.fromEntries(Object.keys(datos).map((k) => [k, en])),
    fotos: [], capturado_en: en, dispositivo: 'prueba',
  }
  return base.comoUsuario(u[o.quien ?? 'responsable_centro']!, async (tx) =>
    (await tx.query<{ r: { resultado: string } }>('select public.enviar_captura($1::jsonb) as r', [JSON.stringify(cuerpo)])).rows[0]?.r.resultado)
}

const firmar = (corte: string, datos: Record<string, unknown> = {}, o: Opciones = {}) =>
  enviar('R-21', corte, { comentario: 'Semana tranquila', firma: true, ...datos }, { tarea: idTarea(o.centro ?? VER, 'R-21', corte), ...o })

const informe = async (quien: string, corte = CORTE, centro = VER): Promise<Json> =>
  (await ver<{ i: Json }>(quien, 'select public.informe_semanal($1, $2::date) as i', [centro, corte]))[0]!.i

const copias = async (corte: string, centro = VER): Promise<Json[]> =>
  (await base.db.query<Json>('select *, calculado_en::text as calculado from public.reportes_semanales where centro_id = $1 and corte = $2::date', [centro, corte])).rows

/** Pone la hora en que una captura llegó o se corrigió, sin que los disparadores la cambien. */
async function moverHora(id: string, en: string) {
  await base.db.exec(`set session_replication_role = replica;
    update public.capturas set actualizado_en = '${en}' where id = '${id}';
    set session_replication_role = origin;`)
}

const huevo = (n: number) => ({ hembras_presentes: 400, machos_presentes: 40, mortalidad_hembras: 0, mortalidad_machos: 0, total_huevo: n, huevo_primera_incubable: n })
const huevoDe = (contenido: Json) => contenido.semana.areas.flatMap((a: Json) => a.parvadas).find((p: Json) => p.parvada_id === REPRO).huevo

beforeAll(async () => {
  base = await crearBaseDePrueba({ demo: true })
  VER = await base.idCentro('VER')
  CDMX = await base.idCentro('CDMX')
  for (const rol of ['direccion', 'mvz', 'compras', 'admin_app', 'comercial', 'administracion'] as const)
    u[rol] = await base.crearUsuarioDePrueba(`${rol}@ejemplo.test`, rol, null)
  for (const rol of ['responsable_centro', 'campo', 'logistica', 'formacion'] as const)
    u[rol] = await base.crearUsuarioDePrueba(`${rol}.ver@ejemplo.test`, rol, 'VER', { nombre: 'Persona Prueba' })
  for (const rol of ['responsable_centro', 'campo'] as const)
    u[`${rol}_cdmx`] = await base.crearUsuarioDePrueba(`${rol}.cdmx@ejemplo.test`, rol, 'CDMX')
  u.logistica_cdmx = await base.crearUsuarioDePrueba('logistica.cdmx@ejemplo.test', 'logistica', 'CDMX')
  for (const f of (await base.db.query<{ codigo: string; id: string; version: number }>('select codigo, id, version from public.plantillas_rutina where vigente')).rows)
    plantillas[f.codigo] = { id: f.id, version: f.version }
}, 120_000)

afterAll(async () => {
  await base?.cerrar()
})

describe('la semana y quién lee el informe', () => {
  it('SQL y TypeScript dan el mismo corte', async () => {
    const dias = Array.from({ length: 400 }, (_, i) => sumarDiasFecha('2026-01-01', i))
    const res = await base.db.query<{ corte: string }>(
      'select public.corte_informe(d::date)::text as corte from unnest($1::text[]) with ordinality as x (d, n) order by n',
      [dias],
    )
    expect(res.rows.map((f) => f.corte)).toEqual(dias.map(corteDelInforme))
  })

  it.each([
    ['direccion', true],
    ['mvz', true],
    ['compras', true],
    ['admin_app', true],
    ['responsable_centro', true],
    ['campo', true],
    ['comercial', false],
    ['administracion', false],
    ['logistica', false],
    ['formacion', false],
    ['responsable_centro_cdmx', false],
    ['campo_cdmx', false],
  ])('%s en VER: %s', async (quien, puede) => {
    expect(await ver(quien, 'select public.puedo_ver_informe($1) as puede', [VER])).toEqual([{ puede }])
  })

  it('responsable y campo leen el de su centro y no el de otro', async () => {
    expect(await ver('campo', 'select public.puedo_ver_informe($1) as puede', [CDMX])).toEqual([{ puede: false }])
    expect(await ver('campo_cdmx', 'select public.puedo_ver_informe($1) as puede', [CDMX])).toEqual([{ puede: true }])
  })
})

describe('la copia al firmar', () => {
  it('guarda lo que decía el informe, y lo que llega después no la cambia', async () => {
    await enviar('R-01', '2026-12-14', huevo(300), { parvada: REPRO })
    const antes = (await informe('responsable_centro')).actual
    expect(await firmar(CORTE, { rutinas_faltantes: 2 })).toBe('creada')
    const [fila, ...otras] = await copias(CORTE)
    expect(otras).toEqual([])
    expect(fila.captura_id).toBe(idTarea(VER, 'R-21', CORTE))
    expect(fila.contenido.semana).toEqual(antes.semana)

    await enviar('R-01', '2026-12-18', huevo(90), { parvada: REPRO })
    const i = await informe('responsable_centro')
    expect(huevoDe(i.firma.contenido)).toBe(300)
    expect(huevoDe(i.actual)).toBe(390)
    expect(i.firma).toMatchObject({ nombre: 'Persona Prueba', comentario: 'Semana tranquila', motivo_faltantes: null, rutinas_faltantes: 2 })

    // La misma firma otra vez, y desde otro celular con otro comentario: sigue la primera copia.
    expect(await firmar(CORTE, { rutinas_faltantes: 2 })).toBe('sin_cambios')
    await firmar(CORTE, { rutinas_faltantes: 2, comentario: 'Corregido' }, { hora: '2026-12-19T12:00' })
    expect(await copias(CORTE)).toEqual([fila])
  })

  it('se puede firmar tarde, y un «No» no es firma', async () => {
    const corte = '2026-12-05'
    await firmar(corte, { firma: false }, { hora: '2026-12-05T10:00' })
    expect(await copias(corte)).toEqual([])
    expect((await informe('responsable_centro', corte)).firma).toBeNull()
    await firmar(corte, { firma: true }, { hora: '2026-12-07T09:00' })
    expect(await copias(corte)).toHaveLength(1)
    expect(new Date((await informe('responsable_centro', corte)).firma.firmado_en).toISOString()).toBe('2026-12-07T15:00:00.000Z')
  })

  it('cuenta lo que entró o cambió después de lo que vio la persona', async () => {
    const corte = '2026-11-28'
    const [vista, nueva, corregida, otraSemana, movida] = Array.from({ length: 5 }, () => randomUUID())
    await enviar('R-01', '2026-11-23', huevo(100), { parvada: REPRO, id: vista })
    await enviar('R-01', '2026-11-24', huevo(100), { parvada: REPRO, id: nueva })
    await enviar('R-01', '2026-11-25', huevo(100), { parvada: REPRO, id: corregida })
    await enviar('R-01', '2026-11-30', huevo(100), { parvada: REPRO, id: otraSemana })
    // Se anotó después, pero las aves se movieron en la semana.
    await enviar('R-07', '2026-11-30', { parvada: REPRO, tipo: 'descarte', hembras: 1, machos: 0, aves: 1, fecha_movimiento: '2026-11-26' }, { id: movida })
    await moverHora(vista!, '2026-11-28T08:00:00-06:00')
    for (const [id, h] of [[nueva, '09:30'], [corregida, '09:40'], [otraSemana, '09:45'], [movida, '09:50']]) await moverHora(id!, `2026-11-28T${h}:00-06:00`)
    await firmar(corte, { datos_hasta: '2026-11-28T09:00:00-06:00' })
    expect((await copias(corte))[0].llegaron_despues).toBe(3)
  })

  it('no cuenta lo que el informe no trae: la firma anterior o un pedido de insumos', async () => {
    const corte = '2026-10-03'
    await firmar('2026-09-26', {}, { hora: '2026-10-03T09:30' })
    await enviar('R-24', '2026-09-29', {}, { hora: '2026-10-03T09:30' })
    await firmar(corte, { datos_hasta: '2026-10-03T09:00:00-06:00' })
    expect((await copias(corte))[0].llegaron_despues).toBe(0)
  })

  it.each([
    ['sin la hora', '2026-11-21', undefined],
    ['con una hora que no se entiende', '2026-11-14', '2026-13-45T99:00:00Z'],
    ['con una hora posterior a la firma', '2026-11-07', '2026-12-31T10:00:00-06:00'],
  ])('%s de los datos, vale la de la firma', async (_caso, corte, datos_hasta) => {
    const [antes, despues] = [randomUUID(), randomUUID()]
    await enviar('R-01', sumarDiasFecha(corte, -3), huevo(100), { parvada: REPRO, id: antes })
    await enviar('R-01', sumarDiasFecha(corte, -2), huevo(100), { parvada: REPRO, id: despues })
    await moverHora(antes, `${corte}T09:00:00-06:00`)
    await moverHora(despues, `${corte}T11:00:00-06:00`)
    expect(await firmar(corte, { datos_hasta })).toBe('creada')
    expect((await copias(corte))[0].llegaron_despues).toBe(1)
  })

  it.each([
    ['falle el cálculo', '2026-10-31', 'P0001'],
    ['el cálculo se pase de tiempo', '2026-09-19', '57014'],
  ])('la firma nunca se pierde, aunque %s', async (_caso, corte, codigo) => {
    const original = (await base.db.query<{ sql: string }>(`select pg_get_functiondef('public.contenido_informe(uuid, date)'::regprocedure) as sql`)).rows[0]!.sql
    await base.db.exec(`create or replace function public.contenido_informe(p_centro uuid, p_corte date) returns jsonb
      language plpgsql stable security definer set search_path = '' as $f$ begin raise exception 'falla de prueba' using errcode = '${codigo}'; end $f$`)
    try {
      expect(await firmar(corte)).toBe('creada')
    } finally {
      await base.db.exec(original)
    }
    expect((await copias(corte))[0]).toMatchObject({ contenido: null, captura_id: idTarea(VER, 'R-21', corte) })
    expect((await informe('campo', corte)).firma).toMatchObject({ nombre: 'Persona Prueba', contenido: null })
  })

  it('una firma anterior a la copia también sale', async () => {
    const corte = '2026-10-24'
    await firmar(corte)
    await base.db.query('delete from public.reportes_semanales where corte = $1::date', [corte])
    expect((await informe('direccion', corte)).firma).toMatchObject({ nombre: 'Persona Prueba', comentario: 'Semana tranquila', llegaron_despues: 0, contenido: null })
  })

  it('desde la versión 2 pide el motivo si faltaron rutinas; la versión 1 se sigue aceptando', async () => {
    const vigente = plantillas['R-21']!
    const version = async (n: number) =>
      (await base.db.query<{ id: string; version: number }>(`select id, version from public.plantillas_rutina where codigo = 'R-21' and version = $1`, [n])).rows[0]!
    try {
      plantillas['R-21'] = await version(1)
      expect(await firmar('2026-10-17', { faltaron_rutinas: 'si' })).toBe('creada')
      plantillas['R-21'] = await version(2)
      const otro = '2026-10-10'
      for (const motivo_faltantes of [undefined, '', ' \n '])
        await expect(firmar(otro, { faltaron_rutinas: 'si', motivo_faltantes })).rejects.toMatchObject({ code: '22023', message: 'Escribe por qué faltaron rutinas.' })
      expect(await copias(otro)).toEqual([])
      expect(await firmar(otro, { faltaron_rutinas: 'si', motivo_faltantes: 'Se fue la luz' })).toBe('creada')
      expect((await informe('mvz', otro)).firma.motivo_faltantes).toBe('Se fue la luz')

      // Corregir solo el comentario, sin repetir lo demás, no se rechaza.
      expect(await firmar(otro, { faltaron_rutinas: 'si', comentario: 'Corregido' }, { hora: '2026-10-10T11:00' })).toBe('fusionada')
      // Dos celulares sin señal: uno dijo «no» y vació el motivo después de que el otro lo escribió. La
      // mezcla no atora el envío ni pierde el motivo.
      const mezcla = '2026-09-12'
      const cuerpo = (datos: Record<string, unknown>, marcas: Record<string, string>) => ({
        id: idTarea(VER, 'R-21', mezcla), tarea_id: idTarea(VER, 'R-21', mezcla), centro_id: VER, plantilla_id: plantillas['R-21']!.id, plantilla_version: 2,
        fecha: mezcla, datos, campos_actualizados_en: Object.fromEntries(Object.entries(marcas).map(([k, h]) => [k, `${mezcla}T${h}:00-06:00`])),
        fotos: [], capturado_en: `${mezcla}T10:00:00-06:00`, dispositivo: 'prueba',
      })
      const mandar = (c: unknown) => ver<Json>('responsable_centro', 'select public.enviar_captura($1::jsonb) as r', [JSON.stringify(c)])
      await mandar(cuerpo({ firma: true, faltaron_rutinas: 'si', motivo_faltantes: 'Se fue la luz' }, { firma: '09:00', faltaron_rutinas: '09:30', motivo_faltantes: '09:00' }))
      await mandar(cuerpo({ firma: true, faltaron_rutinas: 'no', motivo_faltantes: null }, { firma: '09:10', faltaron_rutinas: '09:10', motivo_faltantes: '09:10' }))
      expect((await informe('mvz', mezcla)).firma.motivo_faltantes).toBe('Se fue la luz')
    } finally {
      plantillas['R-21'] = vigente
    }
  })
})

describe('firmar encima de un «No» de otro celular', () => {
  /** Solo los campos que la app manda, cada uno con su hora. */
  const mandar = (version: number, corte: string, hora: string, dispositivo: string, datos: Record<string, unknown>) =>
    base.comoUsuario(u.responsable_centro!, async (tx) => {
      const id = idTarea(VER, 'R-21', corte)
      const en = `${corte}T${hora}:00-06:00`
      const cuerpo = {
        id, tarea_id: id, centro_id: VER, plantilla_version: version, fecha: corte, datos, fotos: [], capturado_en: en, dispositivo,
        plantilla_id: (await tx.query<{ id: string }>(`select id from public.plantillas_rutina where codigo = 'R-21' and version = $1`, [version])).rows[0]!.id,
        campos_actualizados_en: Object.fromEntries(Object.keys(datos).map((k) => [k, en])),
      }
      return (await tx.query<{ r: { resultado: string } }>('select public.enviar_captura($1::jsonb) as r', [JSON.stringify(cuerpo)])).rows[0]!.r.resultado
    })
  const guardado = async (corte: string) => (await base.db.query<Json>('select datos from public.capturas where id = $1', [idTarea(VER, 'R-21', corte)])).rows[0]!.datos
  const NO = { comentario: 'Lo que ya estaba escrito', faltaron_rutinas: 'si', rutinas_faltantes: 3, motivo_faltantes: 'Se fue la luz', firma: false }

  it.each([
    ['2026-09-05', { faltaron_rutinas: 'si', rutinas_faltantes: 1, motivo_faltantes: 'Faltó el encargado' }, { rutinas_faltantes: 1, motivo_faltantes: 'Faltó el encargado' }],
    // Ya no falta ninguna: el número del otro celular no se enseña.
    ['2026-08-29', { faltaron_rutinas: 'no' }, { rutinas_faltantes: null, motivo_faltantes: 'Se fue la luz' }],
  ])('%s: el comentario se queda, y lo que se contesta de nuevo gana', async (corte, nuevo, firma) => {
    expect(await mandar(2, corte, '09:00', 'celular-a', NO)).toBe('creada')
    expect(await copias(corte)).toEqual([])
    const antes = await informe('direccion', corte)
    expect(antes.firma).toBeNull()
    expect(antes.sin_firmar).toEqual({ nombre: 'Persona Prueba', comentario: NO.comentario, motivo_faltantes: NO.motivo_faltantes })

    expect(await mandar(2, corte, '10:00', 'celular-b', { ...nuevo, datos_hasta: `${corte}T15:30:00+00:00`, firma: true })).toBe('fusionada')
    expect(await guardado(corte)).toEqual({ ...NO, ...nuevo, datos_hasta: `${corte}T15:30:00+00:00`, firma: true })
    const i = await informe('direccion', corte)
    expect(i.firma).toMatchObject({ nombre: 'Persona Prueba', comentario: NO.comentario, ...firma, contenido: { corte } })
    expect(i.sin_firmar).toBeNull()
    expect(await copias(corte)).toHaveLength(1)

    // El «No» que llega repetido o tarde no deshace la firma.
    await mandar(2, corte, '09:00', 'celular-a', NO)
    expect((await informe('direccion', corte)).firma).toEqual(i.firma)
  })

  it('sin enviar nada no hay a quién nombrar; sin comentario, solo quién', async () => {
    const corte = '2026-08-01'
    expect((await informe('responsable_centro', corte)).sin_firmar).toBeNull()
    await mandar(1, corte, '09:00', 'celular-a', { comentario: '  ', firma: false })
    expect((await informe('responsable_centro', corte)).sin_firmar).toEqual({ nombre: 'Persona Prueba', comentario: null, motivo_faltantes: null })
  })

  it('un comentario nuevo gana, y el que había queda en la constancia', async () => {
    const corte = '2026-08-22'
    await mandar(2, corte, '09:00', 'celular-a', NO)
    await mandar(2, corte, '10:00', 'celular-b', { comentario: 'Otro comentario', faltaron_rutinas: 'no', firma: true })
    expect((await informe('direccion', corte)).firma.comentario).toBe('Otro comentario')
    const constancia = await base.db.query<Json>(`select * from public.conflictos_sincronizacion where captura_id = $1`, [idTarea(VER, 'R-21', corte)])
    expect(JSON.stringify(constancia.rows)).toContain(NO.comentario)
  })

  it('un «No» de la versión 1 se firma con la 1 o con la 2, y se queda en la 1', async () => {
    const [corte, otro] = ['2026-08-15', '2026-08-08']
    const no = { comentario: 'Lo que ya estaba escrito', firma: false }
    await mandar(1, corte, '09:00', 'celular-a', no)
    expect(await mandar(1, corte, '10:00', 'celular-b', { firma: true })).toBe('fusionada')
    await mandar(1, otro, '09:00', 'celular-a', no)
    expect(await mandar(2, otro, '10:00', 'celular-b', { faltaron_rutinas: 'no', firma: true })).toBe('fusionada')
    expect(await guardado(otro)).toEqual({ ...no, faltaron_rutinas: 'no', firma: true })
    for (const c of [corte, otro]) expect((await informe('direccion', c)).firma).toMatchObject({ comentario: no.comentario, contenido: { corte: c } })
  })
})

describe('quién lee el informe y qué se le quita', () => {
  it.each(['comercial', 'administracion', 'logistica', 'formacion', 'responsable_centro_cdmx', 'campo_cdmx'])('%s no lee el de VER', async (quien) => {
    await expect(informe(quien)).rejects.toMatchObject({ code: '42501' })
  })

  it('sin sesión tampoco', async () => {
    await expect(base.comoAnon((tx) => tx.query('select public.informe_semanal($1, $2::date)', [VER, CORTE]))).rejects.toMatchObject({ code: '42501' })
  })

  it('nadie lee ni escribe la copia directo', async () => {
    for (const quien of ['direccion', 'admin_app', 'responsable_centro', 'mvz', 'campo'])
      for (const sql of [
        'select contenido from public.reportes_semanales',
        `insert into public.reportes_semanales (centro_id, corte, captura_id, firmado_en, calculado_en) values ('${VER}', '2026-09-26', '${idTarea(VER, 'R-21', CORTE)}', now(), now())`,
        `update public.reportes_semanales set contenido = null`,
        'delete from public.reportes_semanales',
      ])
        await expect(ver(quien, sql), `${quien}: ${sql}`).rejects.toMatchObject({ code: '42501' })
  })

  it('cada rol recibe solo la logística que le toca, también en la copia firmada', async () => {
    const o = { quien: 'logistica_cdmx', centro: CDMX }
    await enviar('R-16', '2026-12-15', { productor: 'Productora Inventada', fecha: '2026-12-15', huevo_primera: 90, merma: 10, total_piezas: 100 }, o)
    await enviar('R-15', '2026-12-15', { destino: 'Cliente Inventado' }, o)
    await enviar('R-14', '2026-12-15', { vehiculo: 'Camioneta', km_inicial: 10, km_final: 30, km_recorridos: 20 }, o)
    await firmar(CORTE, {}, { quien: 'responsable_centro_cdmx', centro: CDMX })

    const todo = { acopio: { piezas: 100, merma_porcentaje: 10 }, entregas: { hechas: 1 }, vehiculos: { salidas: 1, km: 20 } }
    const casos: [string, string[]][] = [
      ['direccion', []],
      ['admin_app', []],
      ['responsable_centro_cdmx', []],
      ['compras', ['entregas', 'vehiculos']],
      ['mvz', ['acopio', 'entregas', 'vehiculos']],
      ['campo_cdmx', ['acopio', 'entregas', 'vehiculos']],
    ]
    for (const [quien, oculto] of casos) {
      const i = await informe(quien, CORTE, CDMX)
      expect(i.oculto, quien).toEqual(oculto)
      for (const contenido of [i.actual, i.firma.contenido]) {
        const queda = Object.fromEntries(Object.entries(todo).filter(([k]) => !oculto.includes(k)))
        expect(Object.keys(contenido.semana.logistica).sort(), quien).toEqual(Object.keys(queda).sort())
        expect(contenido.semana.logistica, quien).toMatchObject(queda)
      }
    }
    // La copia guardada sigue completa.
    expect((await copias(CORTE, CDMX))[0].contenido.semana.logistica).toMatchObject(todo)
  })

  it('campo recibe los movimientos y desde cuándo se esperan rutinas, aunque no vea R-07', async () => {
    await enviar('R-07', '2026-12-16', { parvada: REPRO, tipo: 'descarte', hembras: 2, machos: 0, aves: 2 })
    await base.db.query(`update public.centros set fecha_arranque = '2026-09-01' where id = $1`, [VER])
    expect(await ver('campo', `select id from public.v_movimientos_parvada where centro_id = $1`, [VER])).toEqual([])
    const i = await informe('campo')
    expect(i.actual.semana.movimientos).toMatchObject([{ parvada_id: REPRO, tipo: 'descarte', aves: 2 }])
    expect(i.arranque).toBe('2026-09-01')
  })

  it('trae las rutinas de la semana y nada de otra', async () => {
    const dentro = idTarea(VER, 'R-19', '2026-12-18')
    await enviar('R-19', '2026-12-18', { hora: '16:15' }, { tarea: dentro })
    await enviar('R-19', '2026-12-19', { hora: '16:15' }, { tarea: idTarea(VER, 'R-19', '2026-12-19') })
    expect((await informe('campo')).tareas).toEqual([{ id: dentro, fecha: '2026-12-18', codigo: 'R-19', estado: 'enviada', motivo_omision: null }])
  })

  it('solo acepta un sábado que ya llegó o es mañana', async () => {
    const futuro = sumarDiasFecha(corteDelInforme(fechaHoyMexico()), 14)
    for (const corte of ['2026-12-16', futuro, null, '-infinity', 'infinity'])
      await expect(informe('direccion', corte as string)).rejects.toMatchObject({ code: '22023' })
    await expect(informe('direccion', CORTE, randomUUID())).rejects.toMatchObject({ code: '22023' })
  })
})
