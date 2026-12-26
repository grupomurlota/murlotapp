// @vitest-environment node
/**
 * Mando → Abasto (RF-MAN-06): quién lo ve, quién lo cambia y de dónde sale cada cifra. Sin datos suficientes no hay
 * propuesta: hay un motivo. Productos, vacunas y cantidades inventados.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { MARCA_INTERNA } from './datosDeTodas'
import { crearBaseDePrueba, type BaseDePrueba, type CodigoCentro } from './harness'

interface Producto {
  centro_id: string
  insumo_id: string
  nombre: string
  unidad: string
  conteo_fecha: string | null
  existencia: number | null
  uso: { por: string; diario: number; aves: number | null; desde: string; hasta: string; dias_con_dato: number; dias: number; dias_estimados: number; diario_7: number | null } | null
  necesita: number | null
  disponible: number | null
  en_camino: number | null
  en_camino_en: string | null
  contado_despues: boolean
  propuesta: number | null
  motivo: string | null
  cantidad: number | null
  nota: string | null
}
interface Abasto {
  hoy: string
  por_ligar: number
  centros: { id: string; codigo: string; ultimo_conteo: string | null; etapas_sin_producto: string[]; parvadas_sin_bitacora: number; parvadas_sin_alimento_reciente: number }[]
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
  base.db.query<{ id: string }>(
    `insert into public.capturas (id, centro_id, plantilla_id, plantilla_version, parvada_id, fecha, datos, capturado_en, capturado_inicial_en)
     select gen_random_uuid(), $1, id, version, $5, f, $4::text::jsonb, t, t
       from public.plantillas_rutina, lateral (select public.hoy_mx() - $3::int as f) x, lateral (select ((f::text || ' ' || $6 || '-06')::timestamptz) as t) y
      where vigente and codigo = $2
     returning id`,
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
      uso: { por: 'bitacoras', diario: 10, desde: await hace(28), hasta: await hace(1), dias_con_dato: 20, dias: 28, dias_estimados: 0, aves: 100 },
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

  it('un tramo entre dos conteos en cero no baja el uso; si todos son en cero, se dice', async () => {
    await mover('VER', 28, 'conteo', 'Gas', 0, 'litros')
    await mover('VER', 14, 'conteo', 'Gas', 0, 'litros')
    expect(await producto('VER', 'Gas')).toMatchObject({ propuesta: null, uso: null, motivo: 'en_cero' })
    await mover('VER', 14, 'entrada', 'Gas', 100, 'litros', '13:00')
    await mover('VER', 4, 'conteo', 'Gas', 40, 'litros')
    // 60 litros en 10 días; las dos semanas en cero no cuentan como días sin usar.
    expect(await producto('VER', 'Gas')).toMatchObject({ motivo: null, uso: { diario: 6, dias_con_dato: 10 }, disponible: 16, propuesta: 152 })
  })

  it('avisa si el centro contó después de marcar algo en camino', async () => {
    await mover('VER', 9, 'conteo', 'Nitrógeno', 70, 'litros')
    await mover('VER', 2, 'conteo', 'Nitrógeno', 35, 'litros')
    const id = await insumo('Nitrógeno')
    expect(await producto('VER', 'Nitrógeno')).toMatchObject({ en_camino: null, contado_despues: false })
    await guardar('compras', { centro_id: c.VER, insumo_id: id, en_camino: 30 })
    expect(await producto('VER', 'Nitrógeno')).toMatchObject({ en_camino: 30, contado_despues: false })
    await base.db.query(`update public.abasto_ajustes set en_camino_en = now() - interval '5 days' where insumo_id = $1`, [id])
    expect(await producto('VER', 'Nitrógeno')).toMatchObject({ en_camino: 30, contado_despues: true })
  })

  it('lo que no está ligado a un producto se cuenta aparte y no entra', async () => {
    await mover('VER', 2, 'conteo', 'Cosa sin ligar inventada', 5)
    const r = await leer()
    expect(r.por_ligar).toBe(1)
    expect(JSON.stringify(r.productos)).not.toContain('Cosa sin ligar')
  })
})

describe('alimento: por ave, no por parvada', () => {
  // Cada prueba empieza con COL vacío. Las cuentas están hechas a mano; casi todas son de 0.1 kg por ave al día.
  const sinCifra = { propuesta: null, necesita: null, disponible: null, uso: null }
  const POSTURA = 'Alimento postura'
  /** Parvada con `aves`, en la app desde hace `alta` días (o desde siempre). */
  const parvada = async (codigo: string, aves: number, alta: number | null = null) => {
    const id = await nuevaParvada('COL', codigo, 700, aves)
    await base.db.query('update public.parvadas set fecha_alta = public.hoy_mx() - $2::int where id = $1', [id, alta])
    return id
  }
  const mueveAves = async (dias: number, tipo: string, id: string, datos: Record<string, unknown> = {}) =>
    (await capturar('COL', 'R-07', dias, { tipo, parvada: id, ...datos })).rows[0]!.id
  const contar = (dias: number, kg: number, nombre = POSTURA) => mover('COL', dias, 'conteo', nombre, kg)
  const postura = () => producto('COL', POSTURA)

  afterEach(async () => {
    await base.db.query('delete from public.capturas where centro_id = $1', [c.COL])
    await base.db.query('delete from public.parvadas where centro_id = $1', [c.COL])
  })

  it('separar: las aves no se cuentan dos veces ni se pierden', async () => {
    const origen = await parvada('SEPARA', 100)
    await servir('COL', 'postura', del(10, 28), 10, origen)
    const nueva = await mueveAves(10, 'separar', origen, { hembras: 40 })
    await servir('COL', 'postura', del(1, 9), 6, origen)
    await contar(3, 100)
    // La nueva todavía no tiene bitácoras: sus 40 aves comen lo de su origen. Quedan 100 - 12 servidos - 8 estimados.
    const esperado = { motivo: null, necesita: 280, disponible: 80, propuesta: 200 }
    expect(await postura()).toMatchObject({ ...esperado, uso: { aves: 100, diario: 10, dias_con_dato: 27, dias_estimados: 2 } })
    await servir('COL', 'postura', del(1, 9), 4, nueva)
    expect(await postura()).toMatchObject({ ...esperado, uso: { aves: 100, diario: 10, dias_con_dato: 27, dias_estimados: 0 } })
  })

  it('juntar: la que se quedó sin aves no suma, y ese día no se estima', async () => {
    const una = await parvada('JUNTA-1', 40)
    const otra = await parvada('JUNTA-2', 60)
    await servir('COL', 'postura', del(11, 28), 4, una)
    await servir('COL', 'postura', del(11, 28), 6, otra)
    await mueveAves(10, 'juntar', una, { hembras: 40, parvada_destino: otra })
    await servir('COL', 'postura', del(1, 10), 10, otra)
    await contar(12, 200)
    // 200 menos 11 días a 10 kg.
    expect(await postura()).toMatchObject({ motivo: null, uso: { aves: 100, diario: 10, dias_con_dato: 27, dias_estimados: 0 }, disponible: 90, propuesta: 190 })
  })

  it('cerrar una de varias: lo que comió antes sí se gastó, y desde que se cerró no cuenta', async () => {
    const sigue = await parvada('SIGUE', 100)
    const cierra = await parvada('CIERRA', 50)
    await servir('COL', 'postura', del(1, 28), 10, sigue)
    await servir('COL', 'postura', [5, ...del(7, 28)], 5, cierra)
    await mueveAves(5, 'cierre', cierra)
    await contar(8, 200)
    // 70 de la que sigue, 10 de la otra en los días 7 y 5, y 5 estimados del día 6.
    expect(await postura()).toMatchObject({ motivo: null, uso: { aves: 100, diario: 10, dias_estimados: 1 }, disponible: 115, propuesta: 165 })
    // Si se cierra también la última, ya nadie lo come.
    await mueveAves(0, 'cierre', sigue)
    expect(await postura()).toMatchObject({ ...sinCifra, motivo: 'nadie_lo_come', existencia: 200 })
  })

  it('una desactivada a mano deja de contar en su última bitácora', async () => {
    await servir('COL', 'postura', del(1, 28), 10, await parvada('SIGUE', 100))
    const fuera = await parvada('FUERA', 50)
    await servir('COL', 'postura', del(4, 28), 5, fuera)
    await base.db.query('update public.parvadas set activa = false where id = $1', [fuera])
    await contar(6, 200)
    // 50 de la que sigue y 10 de la otra (días 5 y 4).
    expect(await postura()).toMatchObject({ uso: { aves: 100, diario: 10, dias_estimados: 0 }, disponible: 140, propuesta: 140 })
  })

  it('cambio de etapa: un día sin bitácora se estima con lo que comía entonces, no con lo de ahora', async () => {
    const cambia = await parvada('CAMBIA', 100)
    await servir('COL', 'iniciador', del(10, 28), 30, cambia)
    await servir('COL', 'desarrollo', del(1, 7), 40, cambia)
    await servir('COL', 'iniciador', del(1, 28), 15, await parvada('INICIA', 50))
    await contar(12, 500, 'Alimento iniciador')
    await contar(12, 400, 'Alimento desarrollo')
    // Iniciador: 500 - 165 de la chica - 60 de los días 11 y 10 - 60 estimados de los días 9 y 8. Hoy lo comen 50 aves.
    expect(await producto('COL', 'Alimento iniciador')).toMatchObject({ motivo: null, uso: { aves: 50, diario: 15, dias_estimados: 2 }, disponible: 215, propuesta: 205 })
    // Desarrollo: 400 - 280 en siete días.
    expect(await producto('COL', 'Alimento desarrollo')).toMatchObject({ motivo: null, uso: { aves: 100, diario: 40, dias_con_dato: 7, dias_estimados: 0 }, disponible: 120, propuesta: 1000 })
  })

  it('cambio de etapa después del conteo: cada alimento resta solo sus días', async () => {
    const cambia = await parvada('CAMBIA', 100)
    await servir('COL', 'iniciador', del(3, 28), 30, cambia)
    await servir('COL', 'desarrollo', del(1, 2), 40, cambia)
    await contar(5, 100, 'Alimento iniciador')
    await contar(5, 100, 'Alimento desarrollo')
    expect(await producto('COL', 'Alimento iniciador')).toMatchObject({ ...sinCifra, motivo: 'nadie_lo_come' })
    expect(await producto('COL', 'Alimento desarrollo')).toMatchObject({ ...sinCifra, motivo: 'pocos_dias' })
    // Con otra que ya lo comía a 0.4 kg por ave: 100 - 80 - 80 no alcanza, y hoy lo comen 200 aves.
    await servir('COL', 'desarrollo', del(1, 28), 40, await parvada('YA-COMIA', 100))
    expect(await producto('COL', 'Alimento desarrollo')).toMatchObject({ motivo: null, uso: { aves: 200, diario: 80 }, disponible: 0, propuesta: 2240 })
  })

  it('mortalidad: la propuesta es para las aves que quedan', async () => {
    const id = await parvada('MUEREN', 100)
    await servir('COL', 'postura', del(15, 28), 10, id)
    await capturar('COL', 'R-02', 14, { alimento_etapa: 'postura', alimento_kg: 5, mortalidad: 50 }, id)
    await servir('COL', 'postura', del(1, 13), 5, id)
    await contar(3, 100)
    expect(await postura()).toMatchObject({ uso: { aves: 50, diario: 5, dias_con_dato: 28 }, necesita: 140, disponible: 90, propuesta: 50 })
  })

  it('parvada nueva: cuenta completa desde que llegó; sin bitácoras no entra y se dice', async () => {
    await servir('COL', 'postura', del(1, 28), 10, await parvada('SIGUE', 100))
    await servir('COL', 'postura', [1, 2], 5, await parvada('NUEVA', 50, 3))
    await parvada('SIN-BITACORA', 80, 1)
    await contar(6, 200)
    // 50 de la primera, 10 de la nueva y 5 estimados del día en que llegó. Antes de llegar no comía.
    expect(await postura()).toMatchObject({ uso: { aves: 150, diario: 15, dias_estimados: 1 }, disponible: 135, propuesta: 285 })
    expect((await leer()).centros.find((x) => x.id === c.COL)).toMatchObject({ parvadas_sin_bitacora: 1 })
  })

  it('un día sin bitácora desde el conteo se estima; no se lee como que las aves no comieron', async () => {
    const id = await parvada('HUECOS', 100)
    await servir('COL', 'reproductora', [...del(15, 28), 3, 8], 40, id)
    await contar(14, 600, 'Alimento reproductora')
    // 13 días completos a 40 kg: 2 con bitácora y 11 estimados.
    expect(await producto('COL', 'Alimento reproductora')).toMatchObject({
      motivo: null, uso: { diario: 40, dias_con_dato: 16, dias_estimados: 11 }, disponible: 80, propuesta: 1040,
    })
    // Un día con otra etapa también es un dato: ese no se estima.
    await servir('COL', 'postura', [1], 40, id)
    await servir('COL', 'reproductora', [2], 40, id)
    expect(await producto('COL', 'Alimento reproductora')).toMatchObject({ ...sinCifra, motivo: 'nadie_lo_come' })
    await servir('COL', 'reproductora', [0], 40, id)
    // 600 - 4 servidos (hoy incluido) - 9 estimados. Nunca queda menos que nada.
    expect(await producto('COL', 'Alimento reproductora')).toMatchObject({ uso: { diario: 40, dias_estimados: 9 }, disponible: 80 })
    await mover('COL', 14, 'salida', 'Alimento reproductora', 590, 'kg', '13:00')
    expect(await producto('COL', 'Alimento reproductora')).toMatchObject({ disponible: 0, propuesta: 1120 })
  })

  it('una parvada sin aves contadas: no hay cifra hasta contarlas, y sus kilos no cambian lo que come un ave', async () => {
    await servir('COL', 'postura', del(1, 28), 10, await parvada('CONTADA', 100))
    const sin = await parvada('SIN-CONTAR', 0)
    await servir('COL', 'postura', del(1, 28), 20, sin)
    await contar(3, 300)
    expect(await postura()).toMatchObject({ ...sinCifra, motivo: 'sin_aves' })
    await mueveAves(0, 'conteo', sin, { hembras: 50, machos: 0 })
    // 0.1 kg por ave de la contada, para 150 aves. Lo que se sirvió a las dos sí salió de la bodega.
    expect(await postura()).toMatchObject({ motivo: null, uso: { aves: 150, diario: 15, dias_con_dato: 28 }, disponible: 240, propuesta: 180 })
  })

  it('si solo hay bitácoras sin aves conocidas, lo que falta son las aves', async () => {
    const sin = await parvada('SIN-CONTAR', 0)
    await servir('COL', 'postura', del(1, 28), 20, sin)
    await contar(3, 300)
    expect(await postura()).toMatchObject({ ...sinCifra, motivo: 'sin_aves' })
    // Ya la contaron: no se pide otra vez. Faltan 7 días de bitácoras con esas aves.
    await mueveAves(0, 'conteo', sin, { hembras: 50, machos: 0 })
    expect(await postura()).toMatchObject({ ...sinCifra, motivo: 'aves_corregidas' })
  })

  it.each([
    ['de más', 1000, 600],
    ['de menos', 100, 1000],
  ])('dada de alta con aves %s y contada ayer: no hay cifra con las aves equivocadas, y se dice', async (_, alta, reales) => {
    const id = await parvada('CORREGIDA', alta)
    await servir('COL', 'postura', del(1, 28), reales / 10, id)
    await contar(1, 0)
    await mueveAves(1, 'conteo', id, { hembras: reales, machos: 0 })
    expect(await postura()).toMatchObject({ ...sinCifra, motivo: 'aves_corregidas' })
  })

  it('con 7 días desde que se corrigieron las aves vuelve la cifra, y lo que falta se estima con las corregidas', async () => {
    const id = await parvada('CORREGIDA', 1000)
    await servir('COL', 'postura', [...del(1, 9), ...del(11, 28)], 60, id)
    await mueveAves(8, 'conteo', id, { hembras: 600, machos: 0 })
    await contar(12, 1000)
    // 0.1 kg por ave en los días 1 a 7. Quedan 1000 - 600 servidos - 60 estimados del día 10.
    expect(await postura()).toMatchObject({ motivo: null, uso: { aves: 600, diario: 60, dias_con_dato: 7, dias_estimados: 1 }, disponible: 340, propuesta: 1340 })
  })

  it('un conteo que casi cuadra no quita días; uno mal escrito y corregido al otro día, solo el suyo', async () => {
    const id = await parvada('CASI', 1000)
    await servir('COL', 'postura', del(1, 28), 100, id)
    await contar(1, 0)
    const casi = await mueveAves(1, 'conteo', id, { hembras: 990, machos: 0 })
    expect(await postura()).toMatchObject({ motivo: null, uso: { aves: 990, diario: 99, dias_con_dato: 28 }, propuesta: 2772 })
    await base.db.query('delete from public.capturas where id = $1', [casi])
    await mueveAves(3, 'conteo', id, { hembras: 100, machos: 0 })
    await mueveAves(2, 'conteo', id, { hembras: 1000, machos: 0 })
    expect(await postura()).toMatchObject({ motivo: null, uso: { aves: 1000, diario: 100, dias_con_dato: 27 }, propuesta: 2800 })
  })

  it('juntar y después corregir: tampoco sirven los días de la que se juntó', async () => {
    const una = await parvada('JUNTA-1', 1000)
    const otra = await parvada('JUNTA-2', 100)
    await servir('COL', 'postura', del(6, 28), 60, una)
    await servir('COL', 'postura', del(6, 28), 10, otra)
    await mueveAves(5, 'juntar', una, { hembras: 1000, parvada_destino: otra })
    await servir('COL', 'postura', del(1, 4), 70, otra)
    await mueveAves(1, 'conteo', otra, { hembras: 700, machos: 0 })
    await contar(1, 0)
    expect(await postura()).toMatchObject({ ...sinCifra, motivo: 'aves_corregidas' })
  })

  it('una contada en cero ya no come: no hace falta contarla otra vez', async () => {
    const id = await parvada('YA-NO-ESTA', 100)
    await servir('COL', 'postura', del(2, 28), 10, id)
    await mueveAves(1, 'conteo', id, { hembras: 0, machos: 0 })
    await contar(1, 50)
    expect(await postura()).toMatchObject({ ...sinCifra, motivo: 'nadie_lo_come' })
  })

  it('si la última semana comieron distinto, lo dice; la propuesta no cambia', async () => {
    const id = await parvada('CRECE', 1000)
    // De 20 a 80 kg al día.
    for (const d of del(1, 28)) await servir('COL', 'crecimiento', [d], 20 + (60 * (28 - d)) / 27, id)
    await contar(1, 0, 'Alimento crecimiento')
    expect(await producto('COL', 'Alimento crecimiento')).toMatchObject({ motivo: null, propuesta: 1400, uso: { aves: 1000, diario: 50, diario_7: 73.33 } })
  })

  it('una diferencia chica en la última semana no se dice, y con menos de 4 días tampoco', async () => {
    const id = await parvada('PAREJA', 100)
    await servir('COL', 'postura', del(8, 28), 10, id)
    await servir('COL', 'postura', del(5, 7), 20, id)
    await contar(1, 0)
    expect((await postura())!.uso).toMatchObject({ diario: 11.25, diario_7: null })
    await servir('COL', 'postura', del(1, 4), 4, id)
    expect((await postura())!.uso).toMatchObject({ diario: 10.21, diario_7: null })
  })

  it('una parvada activa sin alimento anotado en la última semana se avisa; una recién llegada o separada, no', async () => {
    const col = async () => (await leer()).centros.find((x) => x.id === c.COL)
    const callada = await parvada('CALLADA', 1000)
    const sigue = await parvada('SIGUE', 100)
    await servir('COL', 'postura', del(3, 28), 10, sigue)
    await servir('COL', 'postura', [1, 2], 6, sigue)
    await servir('COL', 'postura', del(13, 28), 100, callada)
    await contar(1, 0)
    await mueveAves(3, 'separar', sigue, { hembras: 40 })
    expect(await postura()).toMatchObject({ motivo: null, uso: { aves: 1100 }, propuesta: 3080 })
    expect(await col()).toMatchObject({ parvadas_sin_bitacora: 0, parvadas_sin_alimento_reciente: 1 })
    await servir('COL', 'postura', [7], 100, callada)
    expect(await col()).toMatchObject({ parvadas_sin_alimento_reciente: 0 })
  })

  it('una parvada en cero a la que le siguen sirviendo: hay que contarla', async () => {
    const id = await parvada('EN-CERO', 100)
    await servir('COL', 'postura', del(5, 28), 10, id)
    await mueveAves(5, 'salida_cliente', id, { hembras: 100 })
    await contar(3, 300)
    expect(await postura()).toMatchObject({ ...sinCifra, motivo: 'nadie_lo_come' })
    await servir('COL', 'postura', [1, 2], 10, id)
    expect(await postura()).toMatchObject({ ...sinCifra, motivo: 'sin_aves' })
  })

  it('una etapa contada en dos unidades: los bultos se pasan a kilos; las piezas no', async () => {
    await servir('COL', 'postura', del(1, 28), 10, await parvada('SIGUE', 100))
    await mover('COL', 3, 'conteo', POSTURA, 2, 'bulto_40')
    await mover('COL', 2, 'entrada', POSTURA, 40)
    expect(await postura()).toMatchObject({ motivo: null, unidad: 'kg', existencia: 120, disponible: 100, propuesta: 180 })
    await mover('COL', 1, 'conteo', POSTURA, 3, 'piezas')
    expect(await postura()).toMatchObject({ ...sinCifra, motivo: 'otra_unidad' })
  })

  it('las aves por día solo las leen los roles de red que ven las parvadas', async () => {
    const id = await parvada('PERMISO', 100)
    const dias = (quien: string) => filas(quien, 'select 1 from public.aves_por_dia(array[$1]::uuid[], public.hoy_mx())', [id])
    for (const quien of ['direccion', 'mvz', 'compras', 'admin']) expect(await dias(quien), quien).toHaveLength(2)
    for (const quien of ['administracion', 'comercial', 'responsable_centro', 'campo', 'cliente', 'inactiva', 'vencida', 'comprasDeUnCentro']) expect(await dias(quien), quien).toEqual([])
    await expect(base.comoAnon((tx) => tx.query('select 1 from public.aves_por_dia(array[]::uuid[], current_date)'))).rejects.toMatchObject({ code: '42501' })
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
    await servir('TET', 'crecimiento', del(1, 6), 10, await nuevaParvada('TET', 'POCOS-DIAS', 700, 100))
    await servir('TET', 'postura', del(8, 17), 10, await nuevaParvada('TET', 'SIN-RECIENTES', 700, 100))
    await servir('TET', 'iniciador', del(1, 7), 10, await nuevaParvada('TET', 'SIETE-DIAS', 700, 100))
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
    expect(administracion).toMatchObject({ vacunas: null, pedidos: null, clientes: [] })
    expect(await leer('mvz')).toMatchObject({ clientes: null, vacunas: [], pedidos: [] })
  })

  it('por centro: su último conteo y qué etapa sirve sin tenerla en la bodega', async () => {
    await servir('VER', 'postura', [2])
    const de = Object.fromEntries((await leer()).centros.map((x) => [x.codigo, x]))
    expect(de.VER).toMatchObject({ ultimo_conteo: await hace(2), etapas_sin_producto: ['postura'], parvadas_sin_bitacora: 0 })
    expect(de.CDMX).toMatchObject({ ultimo_conteo: null, etapas_sin_producto: [], parvadas_sin_bitacora: 1 })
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
