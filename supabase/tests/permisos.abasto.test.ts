// @vitest-environment node
/**
 * Mando → Abasto (RF-MAN-06): quién lo ve, quién lo cambia y de dónde sale cada cifra. Sin datos suficientes no hay
 * propuesta: hay un motivo. Productos, vacunas y cantidades inventados.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { MARCA_INTERNA } from './datosDeTodas'
import { crearBaseDePrueba, type BaseDePrueba, type CodigoCentro } from './harness'

interface Producto {
  centro_id: string
  insumo_id: string
  nombre: string
  unidad: string
  conteo_fecha: string | null
  existencia: number | null
  uso: { por: string; diario: number; desde: string; hasta: string; dias_con_dato: number; dias: number; dias_estimados: number } | null
  necesita: number | null
  disponible: number | null
  en_camino: number | null
  en_camino_en: string | null
  propuesta: number | null
  motivo: string | null
  cantidad: number | null
  nota: string | null
}
interface Abasto {
  hoy: string
  por_ligar: number
  centros: { id: string; codigo: string; ultimo_conteo: string | null; dias_alimento: { existencia_kg: number; consumo_diario_kg: number } | null; etapas_sin_producto: string[] }[]
  productos: Producto[]
  vacunas: { centro_id: string; vacuna: string; nombre: string; dosis: number; aves: number | null; desde: string; vencidas: number; cantidad: number | null; nota: string | null; en_camino: number | null }[] | null
  pedidos: { id: string; texto: string; categoria: string; prioridad: string }[] | null
  clientes: Record<string, unknown>[] | null
}

let base: BaseDePrueba
const u: Record<string, string> = {}
const c = {} as Record<CodigoCentro, string>
const PUEDEN = ['direccion', 'mvz', 'compras', 'administracion', 'admin']

const filas = async <T,>(quien: string, sql: string, p: unknown[] = []) => base.comoUsuario(u[quien]!, async (tx) => (await tx.query<T>(sql, p)).rows)
const leer = async (quien = 'compras') => (await filas<{ r: Abasto }>(quien, 'select public.abasto_de_la_red() as r'))[0]!.r
const producto = async (centro: CodigoCentro, nombre: string, quien = 'compras') => (await leer(quien)).productos.find((p) => p.centro_id === c[centro] && p.nombre === nombre)
const guardar = (quien: string, cambio: Record<string, unknown>) => filas(quien, 'select public.guardar_abasto($1::jsonb)', [JSON.stringify(cambio)])
const ajuste = async (centro: CodigoCentro, insumo: string) =>
  (await base.db.query<Record<string, unknown>>('select cantidad::float8, nota, en_camino::float8, en_camino_en from public.abasto_ajustes where centro_id = $1 and insumo_id = $2', [c[centro], insumo])).rows
const insumo = async (nombre: string) => (await base.db.query<{ id: string }>('select id from public.insumos where nombre = $1', [nombre])).rows[0]!.id
const nuevoInsumo = async (nombre: string, categoria: string, unidad: string, etapa: string | null = null) =>
  (await base.db.query<{ id: string }>('insert into public.insumos (nombre, categoria, unidad_base, etapa_alimento) values ($1, $2, $3, $4) returning id', [nombre, categoria, unidad, etapa])).rows[0]!.id
const hace = async (dias: number) => (await base.db.query<{ f: string }>('select (public.hoy_mx() - $1::int)::text as f', [dias])).rows[0]!.f

/** Una captura de hace `dias` días, a esa hora de México. */
const capturar = (centro: CodigoCentro, codigo: string, dias: number, datos: Record<string, unknown>, parvada: string | null = null, hora = '12:00') =>
  base.db.query(
    `insert into public.capturas (id, centro_id, plantilla_id, plantilla_version, parvada_id, fecha, datos, capturado_en, capturado_inicial_en)
     select gen_random_uuid(), $1, id, version, $5, f, $4::text::jsonb, t, t
       from public.plantillas_rutina, lateral (select public.hoy_mx() - $3::int as f) x, lateral (select ((f::text || ' ' || $6 || '-06')::timestamptz) as t) y
      where vigente and codigo = $2`,
    [c[centro], codigo, dias, JSON.stringify(datos), parvada, hora],
  )
const mover = (centro: CodigoCentro, dias: number, tipo: string, nombre: string, cantidad: number, unidad = 'kg', hora?: string) =>
  capturar(centro, 'R-08', dias, { producto: nombre, tipo_movimiento: tipo, cantidad, unidad }, null, hora)
const servir = async (centro: CodigoCentro, etapa: string, dias: number[], kg = 10, parvada = parvadas[centro]) => {
  for (const d of dias) await capturar(centro, 'R-02', d, { alimento_etapa: etapa, alimento_kg: kg }, parvada)
}
const del = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i)
const parvadas = {} as Record<CodigoCentro, string>
const nuevaParvada = async (centro: CodigoCentro, codigo: string, dias: number, hembras: number, extra: { linea?: string; activa?: boolean } = {}) =>
  (
    await base.db.query<{ id: string }>(
      `insert into public.parvadas (centro_id, codigo, fecha_nacimiento, hembras_iniciales, linea_id, activa) values ($1, $2, public.hoy_mx() - $3::int, $4, $5, $6) returning id`,
      [c[centro], codigo, dias, hembras, extra.linea ?? null, extra.activa ?? true],
    )
  ).rows[0]!.id

beforeAll(async () => {
  base = await crearBaseDePrueba()
  for (const codigo of ['CDMX', 'VER', 'VCZ', 'TET', 'COL'] as const) c[codigo] = await base.idCentro(codigo)
  // En el piloto solo arrancaron dos centros: aquí hacen falta los cinco.
  await base.db.query('update public.centros set activo = true')
  const persona = (clave: string, rol: Parameters<BaseDePrueba['crearUsuarioDePrueba']>[1], centro: CodigoCentro | null = null, extra = {}) =>
    base.crearUsuarioDePrueba(`${clave.toLowerCase()}@ejemplo.test`, rol, centro, extra).then((id) => (u[clave] = id))
  for (const rol of ['direccion', 'mvz', 'compras', 'administracion', 'comercial'] as const) await persona(rol, rol)
  await persona('admin', 'admin_app')
  for (const rol of ['responsable_centro', 'campo', 'logistica', 'formacion'] as const) await persona(rol, rol, 'VER')
  await persona('inactiva', 'compras', null, { activa: false })
  await persona('vencida', 'compras', null, { desde: '2026-01-01', hasta: '2026-01-31' })
  await persona('comprasDeUnCentro', 'compras', 'VER')
  const org = (await base.db.query<{ id: string }>(`insert into public.organizaciones (tipo, nombre) values ('productor', 'Granja ${MARCA_INTERNA}') returning id`)).rows[0]!.id
  await persona('cliente', 'cliente_admin', null, { organizacionId: org })
  u.org = org
  // Las vacunas del plan de la red estorban: aquí solo cuentan las inventadas.
  await base.db.query('update public.planes_vacunacion set activo = false')
  for (const codigo of Object.keys(c) as CodigoCentro[]) parvadas[codigo] = await nuevaParvada(codigo, 'PRUEBA-1', 700, 100)
}, 60_000)
afterAll(() => base?.cerrar())

describe('quién ve y quién cambia', () => {
  const FUERA = ['comercial', 'responsable_centro', 'campo', 'logistica', 'formacion', 'cliente', 'inactiva', 'vencida', 'comprasDeUnCentro']

  it('la tabla tiene RLS y auditoría, y nadie con sesión la escribe directo', async () => {
    const r = await base.db.query(
      `select c.relrowsecurity as rls,
              exists (select 1 from pg_trigger g join pg_proc p on p.oid = g.tgfoid where g.tgrelid = c.oid and p.proname = 'auditar') as auditada,
              has_table_privilege('anon', c.oid, 'select') as anon,
              has_table_privilege('authenticated', c.oid, 'insert, update, delete') as escribe
         from pg_class c where c.oid = 'public.abasto_ajustes'::regclass`,
    )
    expect(r.rows).toEqual([{ rls: true, auditada: true, anon: false, escribe: false }])
  })

  it('entran los cinco roles de red; los demás no leen ni la función ni la tabla', async () => {
    const maiz = await insumo('Maíz')
    await guardar('compras', { centro_id: c.COL, insumo_id: maiz, nota: 'Nota inventada' })
    for (const quien of PUEDEN) {
      expect((await leer(quien)).centros, quien).toHaveLength(5)
      expect(await filas(quien, 'select 1 from public.abasto_ajustes'), quien).toHaveLength(1)
    }
    for (const quien of FUERA) {
      await expect(leer(quien), quien).rejects.toMatchObject({ code: '42501' })
      await expect(guardar(quien, { centro_id: c.COL, insumo_id: maiz, cantidad: 1 }), quien).rejects.toMatchObject({ code: '42501' })
      expect(await filas(quien, 'select 1 from public.abasto_ajustes'), quien).toEqual([])
    }
    for (const sql of ['select public.abasto_de_la_red()', `select public.guardar_abasto('{}')`, 'select 1 from public.abasto_ajustes'])
      await expect(base.comoAnon((tx) => tx.query(sql)), sql).rejects.toThrow(/permission denied/)
    await base.db.query('delete from public.abasto_ajustes')
  })

  it('Compras cambia todo; el MVZ, solo cantidad y nota de las vacunas; los demás, nada', async () => {
    const maiz = await insumo('Maíz')
    const vacuna = { centro_id: c.COL, vacuna: 'gumboro' }
    await base.db.query(`insert into public.planes_vacunacion (vacuna, nombre, semana_edad, activo) values ('gumboro', 'Gumboro inventada', 119, false)`)
    for (const quien of ['direccion', 'administracion', 'admin'])
      for (const cambio of [{ centro_id: c.COL, insumo_id: maiz, cantidad: 1 }, { ...vacuna, cantidad: 1 }]) await expect(guardar(quien, cambio), quien).rejects.toMatchObject({ code: '42501' })
    await expect(guardar('mvz', { centro_id: c.COL, insumo_id: maiz, cantidad: 1 })).rejects.toMatchObject({ code: '42501' })
    await expect(guardar('mvz', { ...vacuna, en_camino: 2 })).rejects.toMatchObject({ code: '42501' })
    await expect(guardar('mvz', { ...vacuna, en_camino: null })).rejects.toMatchObject({ code: '42501' })
    await guardar('mvz', { ...vacuna, cantidad: 3, nota: 'Frascos de 1000 (inventado)' })
    await guardar('compras', { ...vacuna, en_camino: 2 })
    // El MVZ no se lleva lo que marcó Compras.
    await guardar('mvz', { ...vacuna, nota: 'Otra' })
    expect((await base.db.query('select cantidad::float8, nota, en_camino::float8 from public.abasto_ajustes')).rows).toEqual([{ cantidad: null, nota: 'Otra', en_camino: 2 }])
    await base.db.query('delete from public.abasto_ajustes')
  })

  it('solo cambia lo que viene, repetirlo no duplica y queda en auditoría', async () => {
    const maiz = await insumo('Maíz')
    const de = { centro_id: c.COL, insumo_id: maiz }
    await guardar('compras', { ...de, cantidad: 300, nota: '  Con lona  ' })
    await guardar('compras', { ...de, cantidad: 300, nota: 'Con lona' })
    expect(await ajuste('COL', maiz)).toEqual([{ cantidad: 300, nota: 'Con lona', en_camino: null, en_camino_en: null }])
    // Ya se pidió: la cantidad ajustada se quita y la nota se queda.
    await guardar('compras', { ...de, en_camino: 120 })
    expect(await ajuste('COL', maiz)).toEqual([{ cantidad: null, nota: 'Con lona', en_camino: 120, en_camino_en: expect.any(Date) }])
    await guardar('compras', { ...de, cantidad: 0 })
    await guardar('compras', { ...de, nota: null })
    expect(await ajuste('COL', maiz)).toEqual([{ cantidad: 0, nota: null, en_camino: 120, en_camino_en: expect.any(Date) }])
    await guardar('compras', { ...de, en_camino: null })
    expect(await ajuste('COL', maiz)).toEqual([{ cantidad: 0, nota: null, en_camino: null, en_camino_en: null }])
    const quien = await base.db.query<{ n: number }>(`select count(*)::int as n from public.auditoria where tabla = 'public.abasto_ajustes' and persona_id = $1`, [u.compras])
    expect(quien.rows[0]!.n).toBeGreaterThanOrEqual(6)
    await base.db.query('delete from public.abasto_ajustes')
  })

  it('no acepta precios, cantidades imposibles ni algo que ya no está activo', async () => {
    const maiz = await insumo('Maíz')
    const viejo = await nuevoInsumo('Producto viejo inventado', 'otro', 'kg')
    await base.db.query('update public.insumos set activo = false where id = $1', [viejo])
    const biologico = await nuevoInsumo('Vacuna de bodega inventada', 'vacuna', 'frascos')
    const de = { centro_id: c.COL, insumo_id: maiz }
    const casos: [Record<string, unknown>, string][] = [
      [{ ...de, cantidad: 1, precio: 3 }, '22023'], [de, '22023'], [{ centro_id: c.COL, cantidad: 1 }, '22023'], [{ ...de, vacuna: 'gumboro', cantidad: 1 }, '22023'],
      [{ centro_id: randomUUID(), insumo_id: maiz, cantidad: 1 }, '22023'], [{ centro_id: c.COL, insumo_id: viejo, cantidad: 1 }, '22023'],
      [{ centro_id: c.COL, insumo_id: biologico, cantidad: 1 }, '22023'], [{ centro_id: c.COL, vacuna: 'no_existe', cantidad: 1 }, '22023'],
      [{ ...de, cantidad: -1 }, '23514'], [{ ...de, cantidad: 'NaN' }, '23514'], [{ ...de, cantidad: 1000001 }, '23514'], [{ ...de, en_camino: 0 }, '23514'], [{ ...de, en_camino: 'NaN' }, '23514'],
      [{ ...de, nota: 'Cuesta $3' }, '23514'], [{ ...de, nota: 'x'.repeat(201) }, '23514'],
    ]
    for (const [cambio, code] of casos) await expect(guardar('compras', cambio), JSON.stringify(cambio)).rejects.toMatchObject({ code })
    for (const raro of ['null', '[]', '3', '"x"']) await expect(filas('compras', 'select public.guardar_abasto($1::jsonb)', [raro]), raro).rejects.toMatchObject({ code: '22023' })
    await base.db.query('update public.centros set activo = false where id = $1', [c.COL])
    await expect(guardar('compras', { ...de, cantidad: 1 })).rejects.toMatchObject({ code: '22023' })
    expect((await leer()).centros.map((x) => x.codigo)).not.toContain('COL')
    await base.db.query('update public.centros set activo = true where id = $1', [c.COL])
    expect((await base.db.query('select 1 from public.abasto_ajustes')).rows).toEqual([])
  })
})

describe('de dónde sale la propuesta', () => {
  it('alimento: lo servido por día, por 28, menos lo que queda y lo que va en camino', async () => {
    await servir('VER', 'crecimiento', del(1, 20))
    await mover('VER', 5, 'conteo', 'Alimento crecimiento', 100)
    const id = await insumo('Alimento crecimiento')
    expect(await producto('VER', 'Alimento crecimiento')).toMatchObject({
      unidad: 'kg', existencia: 100, conteo_fecha: await hace(5), necesita: 280, disponible: 60, en_camino: null, propuesta: 220, motivo: null, cantidad: null,
      uso: { por: 'bitacoras', diario: 10, desde: await hace(28), hasta: await hace(1), dias_con_dato: 20, dias: 28, dias_estimados: 0 },
    })
    await guardar('compras', { centro_id: c.VER, insumo_id: id, en_camino: 120 })
    expect(await producto('VER', 'Alimento crecimiento')).toMatchObject({ en_camino: 120, propuesta: 100 })
    // Lo que el centro ya registró que entró deja de ir en camino, sin contarse dos veces.
    await base.db.query(`update public.abasto_ajustes set en_camino_en = now() - interval '3 days'`)
    await mover('VER', 1, 'entrada', 'Alimento crecimiento', 2, 'bulto_40')
    expect(await producto('VER', 'Alimento crecimiento')).toMatchObject({ disponible: 140, en_camino: 40, propuesta: 100 })
    await mover('VER', 1, 'entrada', 'Alimento crecimiento', 1, 'bulto_50', '13:00')
    expect(await producto('VER', 'Alimento crecimiento')).toMatchObject({ disponible: 190, en_camino: null, en_camino_en: null, propuesta: 90 })
    // La cantidad de Compras va aparte: la propuesta no cambia.
    await guardar('compras', { centro_id: c.VER, insumo_id: id, cantidad: 500 })
    expect(await producto('VER', 'Alimento crecimiento')).toMatchObject({ cantidad: 500, propuesta: 90 })
  })

  it('lo demás: lo que falta entre un conteo y el siguiente; un tramo que subió sin entrada no cuenta', async () => {
    const mueve = (dias: number, tipo: string, cantidad: number) => mover('VER', dias, tipo, 'Etiquetas', cantidad, 'piezas')
    await mueve(21, 'conteo', 1000)
    await mueve(15, 'entrada', 500)
    await mueve(14, 'conteo', 1290)
    await mueve(7, 'conteo', 1500)
    await mueve(3, 'conteo', 1440)
    const diario = 270 / 11
    expect(await producto('VER', 'Etiquetas')).toMatchObject({
      motivo: null, existencia: 1440, necesita: Math.ceil(diario * 28), disponible: 1366.4, propuesta: 0,
      uso: { por: 'conteos', diario: 24.55, desde: await hace(21), hasta: await hace(3), dias_con_dato: 11, dias: 18, dias_estimados: 0 },
    })
    // Un consumo capturado ya está restado de la existencia: no se resta otra vez.
    await mueve(2, 'consumo', 50)
    expect(await producto('VER', 'Etiquetas')).toMatchObject({ existencia: 1390, disponible: 1366.4 })
  })

  it('una salida a otro centro no es consumo, y un consumo capturado sí', async () => {
    await mover('VER', 14, 'conteo', 'Cajas', 200, 'piezas')
    await mover('VER', 10, 'salida', 'Cajas', 60, 'piezas')
    await mover('VER', 9, 'consumo', 'Cajas', 20, 'piezas')
    await mover('VER', 4, 'conteo', 'Cajas', 100, 'piezas')
    expect(await producto('VER', 'Cajas')).toMatchObject({ uso: { diario: 4, dias_con_dato: 10 }, necesita: 112, disponible: 84, propuesta: 28 })
  })

  it('contar cero sí es un conteo', async () => {
    await mover('VER', 9, 'conteo', 'Paja', 70)
    await mover('VER', 2, 'conteo', 'Paja', 0)
    expect(await producto('VER', 'Paja')).toMatchObject({ existencia: 0, disponible: 0, uso: { diario: 10, dias_con_dato: 7 }, propuesta: 280, motivo: null })
  })

  it('lo que no está ligado a un producto se cuenta aparte y no entra', async () => {
    await mover('VER', 2, 'conteo', 'Cosa sin ligar inventada', 5)
    const r = await leer()
    expect(r.por_ligar).toBe(1)
    expect(JSON.stringify(r.productos)).not.toContain('Cosa sin ligar')
  })
})

describe('alimento: solo lo que comen las parvadas de hoy', () => {
  const sinCifra = { propuesta: null, necesita: null, disponible: null, uso: null }
  const cerrar = (id: string) => base.db.query('update public.parvadas set activa = false where id = $1', [id])

  it('si la única parvada que lo comía se cerró, no hay cifra', async () => {
    const cerrada = await nuevaParvada('COL', 'CERRADA-1', 700, 100)
    await servir('COL', 'postura', del(4, 28), 50, cerrada)
    await mover('COL', 3, 'conteo', 'Alimento postura', 100)
    expect(await producto('COL', 'Alimento postura')).toMatchObject({ motivo: null, uso: { diario: 50 } })
    await cerrar(cerrada)
    expect(await producto('COL', 'Alimento postura')).toMatchObject({ ...sinCifra, motivo: 'nadie_lo_come', existencia: 100 })
  })

  it('una cerrada entre varias no cuenta, sea reciente o de hace dos semanas', async () => {
    const sigue = await nuevaParvada('COL', 'SIGUE-1', 700, 100)
    const reciente = await nuevaParvada('COL', 'CERRADA-2', 700, 100)
    const vieja = await nuevaParvada('COL', 'CERRADA-3', 700, 100)
    await servir('COL', 'crecimiento', del(1, 28), 10, sigue)
    await servir('COL', 'crecimiento', del(2, 28), 90, reciente)
    await servir('COL', 'crecimiento', del(15, 28), 90, vieja)
    await cerrar(reciente)
    await cerrar(vieja)
    // Lo que comieron antes del cierre sí se gastó: 200 contados hace 3 días, menos 90 y menos 20.
    await mover('COL', 3, 'conteo', 'Alimento crecimiento', 200)
    expect(await producto('COL', 'Alimento crecimiento')).toMatchObject({ motivo: null, uso: { diario: 10, dias_con_dato: 28 }, disponible: 90, propuesta: 190 })
  })

  it('de cada parvada cuenta la etapa de su última bitácora', async () => {
    const cambia = await nuevaParvada('COL', 'CAMBIA-1', 700, 100)
    await servir('COL', 'iniciador', del(6, 28), 30, cambia)
    await servir('COL', 'desarrollo', del(1, 5), 40, cambia)
    for (const nombre of ['Alimento iniciador', 'Alimento desarrollo']) await mover('COL', 1, 'conteo', nombre, 50)
    expect(await producto('COL', 'Alimento iniciador')).toMatchObject({ ...sinCifra, motivo: 'nadie_lo_come' })
    expect(await producto('COL', 'Alimento desarrollo')).toMatchObject({ ...sinCifra, motivo: 'pocos_dias' })
    // Con otra que ya lo comía, se suma lo que come cada una: 40 y 10, no un promedio con los días en que faltaba la primera.
    await servir('COL', 'desarrollo', del(1, 28), 10, await nuevaParvada('COL', 'SIGUE-2', 700, 100))
    expect(await producto('COL', 'Alimento desarrollo')).toMatchObject({ motivo: null, uso: { diario: 50, dias_con_dato: 28 }, propuesta: 1350 })
  })

  it('un día sin bitácora desde el conteo se estima; no se lee como que las aves no comieron', async () => {
    const parvada = await nuevaParvada('COL', 'HUECOS-1', 700, 100)
    await servir('COL', 'reproductora', [...del(15, 28), 3, 8], 40, parvada)
    await mover('COL', 14, 'conteo', 'Alimento reproductora', 600)
    // 13 días completos a 40 kg: 2 con bitácora y 11 estimados.
    expect(await producto('COL', 'Alimento reproductora')).toMatchObject({
      motivo: null, uso: { diario: 40, dias_con_dato: 16, dias_estimados: 11 }, disponible: 80, propuesta: 1040,
    })
    // Cero kilos sí es un dato, y un día con otra etapa también: esos no se estiman.
    await servir('COL', 'reproductora', [5], 0, parvada)
    await servir('COL', 'postura', [6], 40, parvada)
    expect(await producto('COL', 'Alimento reproductora')).toMatchObject({ uso: { diario: 40, dias_estimados: 9 }, disponible: 160 })
    // Nunca queda menos que nada.
    await mover('COL', 14, 'salida', 'Alimento reproductora', 590, 'kg', '13:00')
    expect(await producto('COL', 'Alimento reproductora')).toMatchObject({ disponible: 0, propuesta: 1120 })
  })

  it('si falta la bitácora de una de varias, se estima solo la suya, y desde que llegó', async () => {
    const completa = await nuevaParvada('CDMX', 'COMPLETA-1', 700, 100)
    const conHuecos = await nuevaParvada('CDMX', 'HUECOS-2', 700, 100)
    const nueva = await nuevaParvada('CDMX', 'NUEVA-1', 700, 100)
    await servir('CDMX', 'crecimiento', del(1, 10), 10, completa)
    await servir('CDMX', 'crecimiento', [1, 2, 4, 5, 6, 7, 8, 9, 10], 20, conHuecos)
    await servir('CDMX', 'crecimiento', [1, 2], 5, nueva)
    await mover('CDMX', 6, 'conteo', 'Alimento crecimiento', 200)
    // 5 días: 50 de la primera, 80 y 20 estimados de la segunda, 10 de la que llegó hace 2 días.
    const p = await producto('CDMX', 'Alimento crecimiento')
    // CDMX queda como la esperan las pruebas de abajo.
    await base.db.query('delete from public.capturas where centro_id = $1', [c.CDMX])
    expect(p).toMatchObject({ uso: { diario: 35, dias_estimados: 1 }, disponible: 40, propuesta: 940 })
  })
})

describe('sin datos suficientes hay un motivo, nunca una cifra', () => {
  const sinCifra = { propuesta: null, necesita: null, disponible: null, uso: null }

  it('otra unidad, sin conteo, conteo viejo y faltan conteos', async () => {
    await mover('TET', 3, 'conteo', 'Etiquetas', 5, 'kg')
    await mover('TET', 3, 'entrada', 'Cajas', 5, 'piezas')
    await mover('TET', 22, 'conteo', 'Paja', 50)
    await mover('TET', 15, 'conteo', 'Paja', 40)
    await mover('TET', 14, 'conteo', 'Nitrógeno', 9, 'litros')
    await mover('TET', 9, 'conteo', 'Gas', 40, 'litros')
    await mover('TET', 3, 'conteo', 'Gas', 30, 'litros')
    expect(await producto('TET', 'Etiquetas')).toMatchObject({ ...sinCifra, motivo: 'otra_unidad' })
    expect(await producto('TET', 'Cajas')).toMatchObject({ ...sinCifra, motivo: 'sin_conteo', existencia: null, conteo_fecha: null })
    expect(await producto('TET', 'Paja')).toMatchObject({ ...sinCifra, motivo: 'conteo_viejo', existencia: 40 })
    // A los 14 días exactos el conteo todavía sirve: lo que falta es otro.
    expect(await producto('TET', 'Nitrógeno')).toMatchObject({ ...sinCifra, motivo: 'un_conteo' })
    // Seis días entre conteos no alcanzan.
    expect(await producto('TET', 'Gas')).toMatchObject({ ...sinCifra, motivo: 'un_conteo' })
  })

  it('el conteo subió sin una entrada', async () => {
    await mover('TET', 12, 'conteo', 'Cal inventada', 10)
    await nuevoInsumo('Cal inventada', 'otro', 'kg')
    await mover('TET', 2, 'conteo', 'Cal inventada', 30)
    expect(await producto('TET', 'Cal inventada')).toMatchObject({ ...sinCifra, motivo: 'no_cuadra' })
  })

  it('alimento: sin etapa, varios de la misma etapa, pocos días y sin días recientes', async () => {
    await nuevoInsumo('Alimento sin etapa inventado', 'alimento', 'kg')
    await nuevoInsumo('Alimento desarrollo dos inventado', 'alimento', 'kg', 'desarrollo')
    for (const nombre of ['Alimento sin etapa inventado', 'Alimento desarrollo', 'Alimento desarrollo dos inventado', 'Alimento crecimiento', 'Alimento postura', 'Alimento iniciador']) await mover('TET', 3, 'conteo', nombre, 100)
    await servir('TET', 'desarrollo', del(1, 10))
    await servir('TET', 'crecimiento', del(1, 6))
    await servir('TET', 'postura', del(8, 17), 10, await nuevaParvada('TET', 'SIN-RECIENTES', 700, 100))
    await servir('TET', 'iniciador', del(1, 7))
    const motivo = async (nombre: string) => (await producto('TET', nombre))!
    expect(await motivo('Alimento sin etapa inventado')).toMatchObject({ ...sinCifra, motivo: 'sin_etapa' })
    expect(await motivo('Alimento desarrollo')).toMatchObject({ ...sinCifra, motivo: 'varios_productos' })
    expect(await motivo('Alimento crecimiento')).toMatchObject({ ...sinCifra, motivo: 'pocos_dias' })
    expect(await motivo('Alimento postura')).toMatchObject({ ...sinCifra, motivo: 'pocos_dias' })
    // Con siete días exactos ya hay propuesta: 280 menos los 80 que quedan.
    expect(await motivo('Alimento iniciador')).toMatchObject({ motivo: null, disponible: 80, propuesta: 200 })
  })

  it('un centro que cuenta ingredientes: se dice cuánto usa, sin proponer', async () => {
    await servir('VCZ', 'crecimiento', del(1, 8))
    await mover('VCZ', 2, 'conteo', 'Alimento crecimiento', 50)
    await mover('VCZ', 2, 'conteo', 'Maíz', 500)
    expect(await producto('VCZ', 'Alimento crecimiento')).toMatchObject({ motivo: 'se_prepara', propuesta: null, necesita: 280, disponible: 40, uso: { diario: 10 } })
  })

  it('Administración no ve las bitácoras: el alimento va sin cifras y tampoco ve pedidos ni vacunas; el MVZ no ve clientes', async () => {
    const administracion = await leer('administracion')
    expect(administracion.productos.find((p) => p.centro_id === c.VER && p.nombre === 'Alimento crecimiento')).toMatchObject({ ...sinCifra, motivo: 'sin_permiso', existencia: 230 })
    expect(administracion.centros.every((x) => x.dias_alimento === null)).toBe(true)
    expect(administracion).toMatchObject({ vacunas: null, pedidos: null, clientes: [] })
    expect(await leer('mvz')).toMatchObject({ clientes: null, vacunas: [], pedidos: [] })
  })

  it('por centro: su último conteo, sus días de alimento y qué etapa sirve sin tenerla en la bodega', async () => {
    await servir('VER', 'postura', [2])
    const de = Object.fromEntries((await leer()).centros.map((x) => [x.codigo, x]))
    expect(de.VER).toMatchObject({ ultimo_conteo: await hace(2), etapas_sin_producto: ['postura'], dias_alimento: { consumo_diario_kg: expect.any(Number) } })
    expect(de.CDMX).toMatchObject({ ultimo_conteo: null, etapas_sin_producto: [], dias_alimento: null })
  })
})

describe('vacunas, pedidos y clientes', () => {
  it('solo las dosis sin aplicar de parvadas activas, hasta 28 días, y cada una una vez', async () => {
    const linea = (await base.db.query<{ id: string }>(`insert into public.lineas_geneticas (nombre) values ('Línea inventada') returning id`)).rows[0]!.id
    const plan = (vacuna: string, semana: number, deLinea: string | null = null) =>
      base.db.query(`insert into public.planes_vacunacion (vacuna, nombre, semana_edad, linea_id) values ($1, $2, $3, $4)`, [vacuna, `Vacuna ${vacuna}`, semana, deLinea])
    // La parvada nació hace 70 días (semana 10).
    const p = await nuevaParvada('CDMX', 'VAC-1', 70, 300, { linea })
    await nuevaParvada('CDMX', 'VAC-CERRADA', 70, 999, { linea, activa: false })
    await plan('uno', 9, linea)
    await plan('uno', 9)
    await plan('dos', 14) // en 28 días
    await plan('lejos', 15) // en 35
    await plan('olvidada', 5) // hace 35: sin registro
    await plan('puesta', 10)
    await capturar('CDMX', 'R-05', 1, { parvada: p, vacuna: 'puesta', aves_vacunadas: 300 }, p)
    // La otra parvada de CDMX y las de los demás centros ya pasaron todas esas semanas.
    expect((await leer()).vacunas).toEqual([
      { centro_id: c.CDMX, vacuna: 'dos', nombre: 'Vacuna dos', dosis: 1, aves: 300, desde: await hace(-28), vencidas: 0, cantidad: null, nota: null, en_camino: null, en_camino_en: null, cambiado_en: null },
      { centro_id: c.CDMX, vacuna: 'uno', nombre: 'Vacuna uno', dosis: 1, aves: 300, desde: await hace(7), vencidas: 1, cantidad: null, nota: null, en_camino: null, en_camino_en: null, cambiado_en: null },
    ])
    // Otra parvada sin aves anotadas: la suma no se sabe.
    await nuevaParvada('CDMX', 'VAC-2', 70, 0)
    await guardar('mvz', { centro_id: c.CDMX, vacuna: 'dos', cantidad: 2 })
    expect((await leer('mvz')).vacunas).toMatchObject([{ vacuna: 'dos', dosis: 2, aves: null, cantidad: 2 }, { vacuna: 'puesta', dosis: 1, aves: null }, { vacuna: 'uno', dosis: 2, aves: null }])
  })

  it('pedidos: las solicitudes de insumos y lo que le toca a Compras, sin lo cerrado', async () => {
    await capturar('VER', 'R-24', 2, { descripcion: 'Lona inventada', cantidad: 1, unidad: 'rollo' })
    const incidencia = (texto: string, categoria: string, toca: string, prioridad = 'normal') =>
      base.db.query<{ id: string }>(
        `insert into public.incidencias (id, centro_id, categoria, texto, le_toca_a, prioridad, abierta_el) values (gen_random_uuid(), $1, $2, $3, $4, $5, public.hoy_mx()) returning id`,
        [c.VER, categoria, texto, toca, prioridad],
      )
    await incidencia('Bomba inventada', 'equipo', 'compras', 'urgente')
    await incidencia('Bisagra inventada', 'equipo', 'centro')
    const cerrada = (await incidencia('Ya llegó inventado', 'abasto', 'compras')).rows[0]!.id
    await base.db.query(`insert into public.incidencias_cambios (id, incidencia_id, centro_id, estado, hecho_en) values (gen_random_uuid(), $1, $2, 'resuelta', now())`, [cerrada, c.VER])
    for (const quien of ['compras', 'mvz', 'direccion', 'admin']) {
      const textos = (await leer(quien)).pedidos!.map((x) => x.texto)
      expect(textos, quien).toHaveLength(2)
      expect(textos[0], quien).toBe('Bomba inventada')
      expect(textos[1], quien).toMatch(/Lona inventada/)
    }
  })

  it('clientes: solo lo aceptado que vende Murlota y consume insumos, sin decir de quién es', async () => {
    const granja = (await base.db.query<{ id: string }>(`insert into public.granjas_cliente (organizacion_id, nombre, paquete, centro_id) values ($1, 'Granja ${MARCA_INTERNA}', 'autoconsumo', $2) returning id`, [u.org, c.VER])).rows[0]!.id
    const producto = async (nombre: string, categoria: string) => (await base.db.query<{ id: string }>(`insert into public.productos_catalogo (nombre, categoria, unidad) values ($1, $2, 'costal') returning id`, [nombre, categoria])).rows[0]!.id
    const alimento = await producto('Alimento inventado', 'insumo')
    const jaula = await producto('Jaula inventada', 'equipo')
    const ajeno = await producto('Empaque ajeno inventado', 'empaque')
    const solicitud = async (estado: string) => {
      const id = randomUUID()
      await base.db.query(
        `insert into public.solicitudes (id, organizacion_id, granja_id, estado, fecha_deseada, lugar_entrega, notas_cliente) values ($1, $2, $3, $4, public.hoy_mx() + 5, '${MARCA_INTERNA}', '${MARCA_INTERNA}')`,
        [id, u.org, granja, estado],
      )
      await base.db.query(`insert into public.lineas_solicitud (solicitud_id, producto_id, nombre, cantidad, unidad, vende_murlota) values ($1, $2, 'Alimento inventado', 5, 'costal', true), ($1, $3, 'Jaula inventada', 1, 'pieza', true), ($1, $4, 'Empaque ajeno inventado', 1, 'caja', false)`, [id, alimento, jaula, ajeno])
      return id
    }
    const confirmada = await solicitud('confirmada')
    for (const estado of ['recibida', 'cotizada', 'entregada', 'cancelada']) await solicitud(estado)
    for (const quien of ['compras', 'direccion', 'administracion', 'admin']) {
      const r = await leer(quien)
      expect(r.clientes, quien).toEqual([
        { solicitud_id: confirmada, folio: expect.stringMatching(/^S-/), estado: 'confirmada', fecha: await hace(-5), centro_id: c.VER, producto: 'Alimento inventado', cantidad: 5, unidad: 'costal' },
      ])
      const texto = JSON.stringify(r)
      expect(texto, quien).not.toContain(MARCA_INTERNA)
      expect(texto, quien).not.toMatch(/"[^"]*(total|importe|precio|costo|monto|organizacion)[^"]*":/)
    }
    expect((await leer('mvz')).clientes).toBeNull()
  })
})
