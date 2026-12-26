// @vitest-environment node
/**
 * Pedidos recurrentes de empresas (0042, 0045 y 0052, RF-POR-10): quién los ve, quién los guarda y quién registra una
 * entrega, qué fechas salen, las fotos y lo que recibe el cliente. Todo inventado.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { crearBaseDePrueba, type BaseDePrueba, type CodigoCentro, type RolApp } from './harness'

const AVISO = 'Aviso de privacidad inventado para pruebas. '.repeat(6)
const u: Record<string, string> = {}
let base: BaseDePrueba
let empresa = ''
let otra = ''
let productor = ''
let VER = ''
let COL = ''
let huevo = ''
let cono = ''
let cajas = ''
/** Hoy en México y lo que dista, en AAAA-MM-DD. */
let hoy = ''
const dia = (n: number) => new Date(Date.parse(hoy) + n * 86_400_000).toISOString().slice(0, 10)

const consultar = async <T>(yo: string, sql: string, params: unknown[] = []): Promise<T[]> => (await base.comoUsuario(yo, (tx) => tx.query<T>(sql, params))).rows
const llamar = async <T>(yo: string, funcion: string, ...params: unknown[]): Promise<T> =>
  (await consultar<{ r: T }>(yo, `select public.${funcion}(${params.map((_, i) => `$${i + 1}`).join(', ')}) as r`, params))[0]!.r
const codigo = (accion: Promise<unknown>): Promise<string> => accion.then(() => 'ok', (error: { code?: string }) => error.code ?? String(error))

type Datos = Record<string, unknown>
interface Entrega extends Datos { entrega_id: string | null; pedido_id: string; fecha: string; fecha_efectiva: string; estado: string }
interface MisPedidos { pedidos: Datos[]; proximas: { pedido_id: string; fecha: string; cambio_de: string | null }[]; entregas: (Datos & { pedido_id: string })[] }

const TODOS = [1, 2, 3, 4, 5, 6, 7]
const LINEA = { nombre: 'Huevo (inventado)', cantidad: 2, unidad: 'caja' }
const pedido = (cambios: Datos = {}): Datos & { id: string } => ({
  id: randomUUID(), organizacion_id: empresa, nombre: 'Comedor (inventado)', centro_id: VER, frecuencia: 'semanal', dias: TODOS, inicio: dia(-10), fin: null,
  estado: 'activo', lugar_entrega: 'Bodega (inventada)', indicaciones: 'Por la mañana (inventado)', lineas: [{ producto_id: huevo, cantidad: 2 }], ...cambios,
})
const guardar = (yo: string, p: Datos) => llamar<{ id: string; folio: string }>(yo, 'guardar_pedido', JSON.stringify(p))
const nuevo = async (cambios: Datos = {}) => (await guardar(u.comercial!, pedido(cambios))).id
const entrega = (pedido_id: string, cambios: Datos = {}): Datos => ({ id: randomUUID(), pedido_id, fecha: hoy, estado: 'entregada', fecha_efectiva: hoy, lineas: [LINEA], fotos: [], origenes: [], ...cambios })
const registrar = async (yo: string, p: Datos) => (await llamar<{ id: string }>(yo, 'registrar_entrega', JSON.stringify(p))).id
const agenda = async (yo: string, id: string, desde = dia(-10), hasta = dia(10), centro: string | null = null) =>
  (await llamar<Entrega[]>(yo, 'entregas_del_equipo', centro, desde, hasta)).filter((e) => e.pedido_id === id)
const mios = (yo: string, org = empresa) => llamar<MisPedidos>(yo, 'portal_mis_pedidos', org)
const ruta = (org: string, id: string) => `${org}/${id}/${randomUUID()}.jpg`
const subir = (yo: string, nombre: string) => consultar(yo, `insert into storage.objects (bucket_id, name) values ('portal', $1)`, [nombre])
async function quienes(sql: string, params: unknown[]): Promise<string[]> {
  const si: string[] = []
  for (const [quien, yo] of Object.entries(u)) if ((await consultar(yo, sql, params)).length > 0) si.push(quien)
  return si
}
const recepcion = async (centro: string, datos: Datos, rutina = 'R-16') =>
  (
    await base.db.query<{ id: string }>(
      `insert into public.capturas (id, centro_id, plantilla_id, plantilla_version, fecha, datos, capturado_en)
       select gen_random_uuid(), $1, id, version, public.hoy_mx(), $2::text::jsonb, now() from public.plantillas_rutina where vigente and codigo = $3 returning id`,
      [centro, JSON.stringify(datos), rutina],
    )
  ).rows[0]!.id

const LEEN = ['direccion', 'compras', 'comercial', 'administracion', 'admin_app', 'responsable', 'logistica']

beforeAll(async () => {
  base = await crearBaseDePrueba()
  ;[VER, COL] = [await base.idCentro('VER'), await base.idCentro('COL')]
  hoy = (await base.db.query<{ h: string }>('select public.hoy_mx()::text as h')).rows[0]!.h
  const personas: [string, RolApp, CodigoCentro | null][] = [
    ['direccion', 'direccion', null],
    ['mvz', 'mvz', null],
    ['compras', 'compras', null],
    ['comercial', 'comercial', null],
    ['administracion', 'administracion', null],
    ['admin_app', 'admin_app', null],
    ['responsable', 'responsable_centro', 'VER'],
    ['logistica', 'logistica', 'VER'],
    ['campo', 'campo', 'VER'],
    ['formacion', 'formacion', 'VER'],
    ['comercial_ver', 'comercial', 'VER'],
    ['compras_ver', 'compras', 'VER'],
    ['direccion_ver', 'direccion', 'VER'],
    ['responsable_col', 'responsable_centro', 'COL'],
    ['logistica_col', 'logistica', 'COL'],
  ]
  for (const [nombre, rol, centro] of personas) u[nombre] = await base.crearUsuarioDePrueba(`${nombre}@ejemplo.test`, rol, centro)
  const organizacion = async (nombre: string, tipo: string) =>
    (await base.db.query<{ id: string }>('insert into public.organizaciones (nombre, tipo) values ($1, $2) returning id', [nombre, tipo])).rows[0]!.id
  empresa = await organizacion('Empresa Inventada', 'empresa')
  otra = await organizacion('Otra Empresa Inventada', 'empresa')
  productor = await organizacion('Productor Inventado', 'productor')
  const producto = async (nombre: string, categoria: string) =>
    (await consultar<{ id: string }>(u.comercial!, `insert into public.productos_catalogo (nombre, categoria, unidad) values ($1, $2, 'caja') returning id`, [nombre, categoria]))[0]!.id
  huevo = await producto('Huevo (inventado)', 'huevo')
  cono = await producto('Huevo en cono (inventado)', 'huevo')
  cajas = await producto('Cajas (inventado)', 'empaque')

  // Sin aviso publicado no se guarda ningún pedido.
  expect(await codigo(guardar(u.comercial!, pedido()))).toBe('22023')
  const version = await llamar<number>(u.direccion!, 'publicar_aviso_privacidad', AVISO)
  await llamar(u.direccion!, 'cambiar_portal', true)
  for (const org of [empresa, otra]) await llamar(u.direccion!, 'abrir_cliente', org, true, null)
  for (const [nombre, organizacionId] of [['cliente', empresa], ['ajeno', otra]] as const) {
    u[nombre] = await base.crearUsuarioDePrueba(`${nombre}@ejemplo.test`, 'cliente_admin', null, { organizacionId })
    await llamar(u[nombre], 'portal_aceptar_aviso', version)
  }
}, 120_000)
afterAll(() => base?.cerrar())

describe('quién ve y quién escribe', () => {
  it('las cuatro tablas y entregas_del_equipo: roles de red que les toca, y responsable y logística de ese centro', async () => {
    const [delCentro, sinCentro] = [await nuevo(), await nuevo({ centro_id: null })]
    for (const [id, leen] of [[delCentro, LEEN], [sinCentro, LEEN.slice(0, 5)]] as const) {
      await registrar(u.comercial!, entrega(id, { origenes: [{ productor: 'Productora Inventada' }] }))
      for (const sql of [
        'select 1 from public.pedidos_huevo where id = $1',
        'select 1 from public.lineas_pedido where pedido_id = $1',
        'select 1 from public.entregas_pedido where pedido_id = $1',
        'select 1 from public.origenes_entrega o where o.entrega_id in (select id from public.entregas_pedido where pedido_id = $1)',
      ]) expect(await quienes(sql, [id]), sql).toEqual(leen)
      for (const [quien, yo] of Object.entries(u)) {
        const r = await agenda(yo, id).catch((error: { code?: string }) => error.code)
        if ((leen as readonly string[]).includes(quien)) expect(r, quien).toHaveLength(21)
        else expect(r, quien).toEqual(LEEN.includes(quien) || quien.endsWith('_col') ? [] : '42501')
      }
    }
    expect(await quienes('select 1 from public.origenes_entrega where $1::text is not null', ['x'])).toEqual(LEEN)
    // Con centro: solo las de ese centro, y solo a quien es de él.
    expect(await agenda(u.logistica!, delCentro, hoy, hoy, VER)).toHaveLength(1)
    expect(await codigo(agenda(u.logistica!, delCentro, hoy, hoy, COL))).toBe('42501')
    expect(await agenda(u.comercial!, delCentro, hoy, hoy, COL)).toEqual([])
  })

  it('nadie escribe directo', async () => {
    const id = await nuevo()
    const suya = await registrar(u.comercial!, entrega(id, { origenes: [{ comunidad: 'Comunidad Inventada' }] }))
    for (const [quien, yo] of Object.entries(u))
      for (const sql of [
        `insert into public.pedidos_huevo (id, organizacion_id, nombre, frecuencia, inicio) values (gen_random_uuid(), '${empresa}', 'x', 'mensual', '2026-01-01')`,
        `update public.pedidos_huevo set nombre = 'x' where id = '${id}'`,
        `delete from public.pedidos_huevo where id = '${id}'`,
        `insert into public.lineas_pedido (pedido_id, producto_id, nombre, unidad, cantidad) values ('${id}', '${cono}', 'x', 'x', 1)`,
        `update public.lineas_pedido set cantidad = 1 where pedido_id = '${id}'`,
        `delete from public.lineas_pedido where pedido_id = '${id}'`,
        `insert into public.entregas_pedido (id, pedido_id, fecha, fecha_efectiva, estado) values (gen_random_uuid(), '${id}', '2026-01-01', '2026-01-01', 'cancelada')`,
        `update public.entregas_pedido set nota_cliente = 'x' where id = '${suya}'`,
        `delete from public.entregas_pedido where id = '${suya}'`,
        `insert into public.origenes_entrega (entrega_id, comunidad) values ('${suya}', 'x')`,
        `update public.origenes_entrega set comunidad = 'x' where entrega_id = '${suya}'`,
        `delete from public.origenes_entrega where entrega_id = '${suya}'`,
      ]) expect(await codigo(consultar(yo, sql)), `${quien}: ${sql}`).toBe('42501')
  })

  it('guardan pedidos Comercial y Administrador de la app; registran Comercial, Compras y logística de ese centro', async () => {
    const id = await nuevo()
    for (const [quien, yo] of Object.entries(u)) {
      expect(await codigo(guardar(yo, pedido())), quien).toBe(['comercial', 'admin_app'].includes(quien) ? 'ok' : '42501')
      const registra = ['comercial', 'compras', 'logistica'].includes(quien) ? 'ok' : '42501'
      expect(await codigo(registrar(yo, entrega(id))), quien).toBe(registra)
      expect(await codigo(llamar(yo, 'recepciones_para_origen', id)), quien).toBe(registra)
      expect(await codigo(subir(yo, ruta(empresa, id))), quien).toBe(quien === 'cliente' ? 'ok' : registra)
    }
    const sinCentro = await nuevo({ centro_id: null })
    expect(await codigo(registrar(u.logistica!, entrega(sinCentro)))).toBe('42501')
    expect(await codigo(registrar(u.comercial!, entrega(randomUUID())))).toBe('42501')
  })
})

describe('guardar un pedido', () => {
  it('solo para una empresa, con productos de huevo, y rechaza lo que no cuadra', async () => {
    const linea = (producto_id: string, cantidad: unknown = 1) => ({ producto_id, cantidad })
    const casos: [string, Datos, string][] = [
      ['de un productor', { organizacion_id: productor }, '22023'],
      ['producto que no es huevo', { lineas: [linea(huevo), linea(cajas)] }, '22023'],
      ['producto que no existe', { lineas: [linea(randomUUID())] }, '22023'],
      ['producto repetido', { lineas: [linea(huevo), linea(huevo)] }, '22023'],
      ['sin productos', { lineas: [] }, '22023'],
      ['sin lista', { lineas: null }, '22023'],
      ['cantidad cero', { lineas: [linea(huevo, 0)] }, '23514'],
      ['cantidad NaN', { lineas: [linea(huevo, 'NaN')] }, '23514'],
      ['semanal sin días', { dias: [] }, '23514'],
      ['día 8', { dias: [8] }, '23514'],
      ['otra frecuencia', { frecuencia: 'diaria' }, '23514'],
      ['termina antes de empezar', { fin: dia(-11) }, '23514'],
      ['otro estado', { estado: 'x' }, '23514'],
    ]
    for (const [caso, cambios, esperado] of casos) {
      const p = pedido(cambios)
      expect(await codigo(guardar(u.comercial!, p)), caso).toBe(esperado)
      expect((await base.db.query('select 1 from public.pedidos_huevo where id = $1', [p.id])).rows, caso).toEqual([])
    }
  })

  it('reenviar no duplica; editar cambia las líneas, no la empresa, y uno terminado no se reabre', async () => {
    const p = pedido()
    const primera = await guardar(u.comercial!, p)
    expect(primera).toEqual({ id: p.id, folio: `P-${p.id.slice(0, 8).toUpperCase()}` })
    expect(await guardar(u.admin_app!, p)).toEqual(primera)
    await guardar(u.comercial!, { ...p, nombre: 'Otro comedor (inventado)', lineas: [{ producto_id: cono, cantidad: 3 }] })
    expect((await base.db.query('select p.nombre, l.nombre as producto, l.cantidad::int, l.unidad from public.pedidos_huevo p join public.lineas_pedido l on l.pedido_id = p.id where p.id = $1', [p.id])).rows).toEqual([
      { nombre: 'Otro comedor (inventado)', producto: 'Huevo en cono (inventado)', cantidad: 3, unidad: 'caja' },
    ])
    expect(await codigo(guardar(u.comercial!, { ...p, organizacion_id: otra }))).toBe('22023')
    await guardar(u.comercial!, { ...p, estado: 'terminado' })
    expect(await codigo(guardar(u.comercial!, p))).toBe('22023')
    expect(await codigo(guardar(u.comercial!, pedido({ id: `${p.id.slice(0, 8)}-0000-4000-8000-000000000000` })))).toBe('23505')
  })
})

describe('fechas', () => {
  /** Fechas fijas: 2026-01-07 es miércoles y 2026-01-31, sábado. */
  const fechas = async (cambios: Datos, desde: string, hasta: string) => (await agenda(u.compras!, await nuevo(cambios), desde, hasta)).map((e) => e.fecha.slice(5))

  it('semanal, quincenal y mensual, sin salirse de inicio y fin', async () => {
    const enero = ['2026-01-01', '2026-01-31'] as const
    expect(await fechas({ dias: [4, 1], inicio: '2026-01-07', fin: '2026-01-22' }, ...enero)).toEqual(['01-08', '01-12', '01-15', '01-19', '01-22'])
    // Quincenal: semanas del 5, del 19 y del 2 de febrero. El lunes 5 es antes de empezar.
    expect(await fechas({ frecuencia: 'quincenal', dias: [1, 7], inicio: '2026-01-07' }, '2026-01-01', '2026-02-08')).toEqual(['01-11', '01-19', '01-25', '02-02', '02-08'])
    expect(await fechas({ frecuencia: 'mensual', dias: [], inicio: '2026-01-31' }, '2026-02-01', '2026-05-01')).toEqual(['02-28', '03-31', '04-30'])
    const id = await nuevo()
    for (const [desde, hasta] of [[dia(0), dia(93)], [dia(1), dia(0)], [null, dia(0)]]) expect(await codigo(llamar(u.compras!, 'entregas_del_equipo', null, desde, hasta))).toBe('22023')
    expect(await agenda(u.compras!, id, dia(0), dia(92))).toHaveLength(93)
  })

  it('en pausa o terminado no hay fechas futuras; al reactivar, la pausa no deja atrasadas', async () => {
    const p = pedido({ inicio: dia(-2) })
    await guardar(u.comercial!, p)
    const movida = await registrar(u.comercial!, entrega(p.id, { fecha: dia(2), estado: 'programada', fecha_efectiva: dia(3) }))
    const salen = async () => (await agenda(u.compras!, p.id, dia(-3), dia(3))).map((e) => e.fecha_efectiva)
    expect(await salen()).toEqual([-2, -1, 0, 1, 3, 3].map(dia))
    await guardar(u.comercial!, { ...p, estado: 'pausado' })
    expect(await salen()).toEqual([-2, -1, 0].map(dia))
    expect(await codigo(registrar(u.comercial!, entrega(p.id, { fecha: dia(1), estado: 'programada' })))).toBe('22023')
    // Como si la pausa hubiera empezado hace dos días.
    await base.db.query('update public.pedidos_huevo set sin_entregas = datemultirange(daterange(public.hoy_mx() - 1, null)) where id = $1', [p.id])
    await guardar(u.comercial!, p)
    expect(await salen()).toEqual([-2, 0, 1, 3, 3].map(dia))
    // Cambiar los días no inventa entregas atrasadas, y lo guardado se queda.
    await guardar(u.comercial!, { ...p, inicio: dia(-9) })
    expect(await salen()).toEqual([0, 1, 3, 3].map(dia))
    await guardar(u.comercial!, { ...p, estado: 'terminado' })
    expect(await salen()).toEqual([0].map(dia))
    expect((await base.db.query('select 1 from public.entregas_pedido where id = $1', [movida])).rows).toHaveLength(1)
  })

  it('una movida a un día en pausa o ya terminado no sale al llegar ese día; lo atrasado de antes se queda', async () => {
    for (const estado of ['pausado', 'terminado']) {
      const p = pedido({ inicio: dia(-9) })
      await guardar(u.comercial!, p)
      for (const [fecha, nueva] of [[-9, -8], [-3, -2], [-1, 0]] as const) await registrar(u.comercial!, entrega(p.id, { fecha: dia(fecha), estado: 'programada', fecha_efectiva: dia(nueva) }))
      await guardar(u.comercial!, { ...p, estado })
      // Como si el cambio hubiera sido hace cinco días.
      await base.db.query('update public.pedidos_huevo set sin_entregas = datemultirange(daterange(public.hoy_mx() - 4, null)) where id = $1', [p.id])
      expect((await agenda(u.compras!, p.id)).filter((e) => e.entrega_id).map((e) => e.fecha_efectiva), estado).toEqual([dia(-8)])
      expect((await mios(u.cliente!)).proximas.filter((x) => x.pedido_id === p.id), estado).toEqual([])
    }
  })

  it('acortar el fin quita también la movida que tocaba después; alargarlo no inventa atrasadas', async () => {
    const p = pedido()
    await guardar(u.comercial!, p)
    await registrar(u.comercial!, entrega(p.id, { fecha: dia(1), estado: 'programada', fecha_efectiva: dia(2) }))
    await registrar(u.comercial!, entrega(p.id, { fecha: dia(3), estado: 'programada', fecha_efectiva: dia(4) }))
    await guardar(u.comercial!, { ...p, fin: dia(1) })
    expect((await agenda(u.compras!, p.id, hoy, dia(10))).map((e) => e.fecha_efectiva)).toEqual([0, 2].map(dia))

    const viejo = pedido({ inicio: dia(-30), fin: dia(-20) })
    await guardar(u.comercial!, viejo)
    await guardar(u.comercial!, { ...viejo, fin: dia(30) })
    expect((await agenda(u.compras!, viejo.id, dia(-60), dia(1))).map((e) => e.fecha)).toEqual([...Array.from({ length: 11 }, (_, n) => n - 30), 0, 1].map(dia))
  })
})

describe('registrar una entrega', () => {
  const fila = async (id: string) => (await base.db.query<Datos>('select * from public.entregas_pedido where id = $1', [id])).rows[0]!

  it('la entrega guardada sustituye a la calculada, con todos sus campos', async () => {
    const id = await nuevo()
    const comun = {
      pedido_id: id, carpeta: `${empresa}/${id}`, folio: `P-${id.slice(0, 8).toUpperCase()}`, nombre: 'Comedor (inventado)', lugar_entrega: 'Bodega (inventada)',
      indicaciones: 'Por la mañana (inventado)', centro_id: VER, fecha: hoy, fecha_efectiva: hoy, lineas: [LINEA],
    }
    expect(await agenda(u.logistica!, id, hoy, hoy)).toEqual([{ ...comun, entrega_id: null, estado: 'programada', entregada_en: null, actualizado_en: null, nota_cliente: null, nota_interna: null, fotos: [], origenes: [] }])
    const origen = { captura_id: null, productor: 'Productora Inventada', comunidad: 'Comunidad Inventada', municipio: 'Municipio Inventado', estado: 'Veracruz' }
    const entrega_id = await registrar(u.logistica!, entrega(id, { lineas: [{ ...LINEA, cantidad: 1 }], nota_cliente: 'Llegó una caja menos (inventado)', nota_interna: 'Nota (inventada)', origenes: [origen] }))
    expect(await agenda(u.responsable!, id, hoy, hoy)).toEqual([
      { ...comun, lineas: [{ ...LINEA, cantidad: 1 }], entrega_id, estado: 'entregada', entregada_en: expect.any(String), actualizado_en: expect.any(String), nota_cliente: 'Llegó una caja menos (inventado)', nota_interna: 'Nota (inventada)', fotos: [], origenes: [origen] },
    ])
  })

  it('una sola por pedido y fecha: reenviar, u otra persona con otro id, actualiza la misma', async () => {
    const id = await nuevo()
    const p = entrega(id, { origenes: [{ comunidad: 'Comunidad Inventada' }] })
    expect([await registrar(u.logistica!, p), await registrar(u.logistica!, p)]).toEqual([p.id, p.id])
    const { entregada_en } = await fila(p.id as string)
    expect(await registrar(u.comercial!, entrega(id, { nota_cliente: 'Corregida (inventado)' }))).toBe(p.id)
    expect(await fila(p.id as string)).toMatchObject({ nota_cliente: 'Corregida (inventado)', entregada_en, creado_por: u.logistica })
    const cuantas = async (tabla: string, columna: string, valor: unknown) => (await base.db.query(`select 1 from public.${tabla} where ${columna} = $1`, [valor])).rows.length
    expect([await cuantas('entregas_pedido', 'pedido_id', id), await cuantas('origenes_entrega', 'entrega_id', p.id)]).toEqual([1, 0])
    // El id de una entrega no sirve para otra fecha ni para otro pedido.
    expect(await codigo(registrar(u.logistica!, { ...p, fecha: dia(-1) }))).toBe('42501')
    expect(await codigo(registrar(u.logistica!, { ...p, pedido_id: await nuevo() }))).toBe('42501')
  })

  it('lo ya entregado no se cancela ni se cambia de fecha desde una lista vieja', async () => {
    const id = await nuevo()
    // Quien la abrió antes de guardarse trae otro id; quien la abrió ya cambiada de fecha, el mismo.
    const suya = await registrar(u.comercial!, entrega(id, { estado: 'programada' }))
    const foto = ruta(empresa, id)
    await subir(u.logistica!, foto)
    await registrar(u.logistica!, entrega(id, { fotos: [foto], origenes: [{ comunidad: 'Comunidad Inventada' }] }))
    for (const cambios of [{}, { id: suya }])
      for (const estado of ['cancelada', 'programada']) expect(await codigo(registrar(u.comercial!, entrega(id, { ...cambios, estado, lineas: [] }))), estado).toBe('22023')
    expect((await agenda(u.compras!, id, hoy, hoy))[0]).toMatchObject({ entrega_id: suya, estado: 'entregada', lineas: [LINEA], fotos: [foto], origenes: [{ comunidad: 'Comunidad Inventada' }] })
  })

  it('con «antes», la segunda persona no encima lo que registró la primera', async () => {
    const id = await nuevo()
    const p = entrega(id, { antes: 'programada', nota_interna: 'De la primera (inventado)', origenes: [{ comunidad: 'Comunidad Inventada' }] })
    const suya = await registrar(u.logistica!, p)
    // Se repite el propio envío porque no llegó la respuesta.
    expect(await registrar(u.logistica!, p)).toBe(suya)
    const guardada = await agenda(u.compras!, id, hoy, hoy)
    for (const antes of ['programada', 'cancelada']) {
      const error = await registrar(u.comercial!, entrega(id, { antes, nota_interna: 'De la segunda (inventado)' })).catch((e: { code?: string; message: string }) => e)
      expect(error, antes).toMatchObject({ code: '22023', message: 'Alguien más ya registró esta entrega. Revisa lo que anotó antes de cambiarla.' })
    }
    expect(await agenda(u.compras!, id, hoy, hoy)).toEqual(guardada)
    // Quien ya la vio entregada la corrige; la app anterior no manda «antes» y sigue igual.
    for (const cambios of [{ antes: 'entregada', visto_en: guardada[0]!.actualizado_en }, {}]) expect(await registrar(u.comercial!, entrega(id, { ...cambios, nota_interna: 'Corregida (inventado)' }))).toBe(suya)
    expect((await agenda(u.compras!, id, hoy, hoy))[0]).toMatchObject({ nota_interna: 'Corregida (inventado)' })
  })

  it('tampoco encima lo que otra persona canceló, movió o corrigió mientras no había señal', async () => {
    const YA = { code: '22023', message: 'Alguien más ya registró esta entrega. Revisa lo que anotó antes de cambiarla.' }
    const notas = { nota_cliente: 'Aviso (inventado)', nota_interna: 'De Comercial (inventado)' }
    const otroDia = { estado: 'programada', fecha_efectiva: dia(1) }
    // [lo primero que se guardó, lo que hizo Comercial después, lo que manda logística con lo que vio al principio]
    const casos: [string, Datos | null, Datos, Datos[]][] = [
      ['cancelada', null, { estado: 'cancelada', ...notas }, [otroDia, { estado: 'entregada' }]],
      ['movida', null, { estado: 'programada', fecha_efectiva: dia(3), ...notas }, [{ estado: 'cancelada' }, otroDia, { estado: 'entregada' }]],
      ['movida otra vez', otroDia, { estado: 'programada', fecha_efectiva: dia(3), ...notas }, [{ estado: 'cancelada' }]],
      ['corregida', { estado: 'entregada' }, { lineas: [{ ...LINEA, cantidad: 1 }], ...notas }, [{ lineas: [{ ...LINEA, cantidad: 9 }] }]],
    ]
    for (const [caso, primero, deComercial, tardias] of casos) {
      const id = await nuevo()
      const ver = async () => (await agenda(u.logistica!, id)).find((e) => e.fecha === hoy)!
      if (primero) await registrar(u.compras!, entrega(id, primero))
      const vista = await ver()
      await registrar(u.comercial!, entrega(id, deComercial))
      const guardada = await ver()
      expect(guardada, caso).toMatchObject(notas)
      for (const tardia of tardias) {
        const p = entrega(id, { ...tardia, antes: vista.estado, visto_en: vista.actualizado_en })
        expect(await registrar(u.logistica!, p).catch((e: unknown) => e), caso).toMatchObject(YA)
        expect(await ver(), caso).toEqual(guardada)
      }
      // Ya que la vio, sí la cambia; y repetir su propio envío sigue pasando.
      const p = entrega(id, { antes: guardada.estado, visto_en: guardada.actualizado_en, nota_interna: 'De logística (inventado)' })
      for (let vez = 0; vez < 2; vez++) expect(await codigo(registrar(u.logistica!, p)), caso).toBe('ok')
      expect(await ver(), caso).toMatchObject({ estado: 'entregada', nota_interna: 'De logística (inventado)' })
    }
  })

  it('lo que ya se entregó entra aunque el pedido haya cambiado antes de que llegara', async () => {
    const isodow = (fecha: string) => new Date(fecha).getUTCDay() || 7
    const ayer = { fecha: dia(-1), fecha_efectiva: dia(-1), antes: 'programada', visto_en: null }
    const cambios: [string, Datos][] = [
      ['otros días', { dias: TODOS.filter((d) => d !== isodow(dia(-1))) }],
      ['otra frecuencia', { frecuencia: 'mensual', dias: [], inicio: dia(-10) }],
      ['otro inicio', { inicio: dia(3) }],
      ['otro fin', { fin: dia(-5) }],
    ]
    for (const [caso, cambio] of cambios) {
      const p = pedido()
      await guardar(u.comercial!, p)
      await guardar(u.comercial!, { ...p, ...cambio })
      expect((await agenda(u.logistica!, p.id)).map((e) => e.fecha), caso).not.toContain(dia(-1))
      // Solo lo que sí se entregó, y solo en una fecha que tuvo el pedido.
      for (const estado of ['programada', 'cancelada']) expect(await codigo(registrar(u.logistica!, entrega(p.id, { ...ayer, estado, fecha_efectiva: hoy }))), caso).toBe('22023')
      expect(await codigo(registrar(u.logistica!, entrega(p.id, { ...ayer, fecha: dia(-11) }))), caso).toBe('22023')
      expect(await codigo(registrar(u.mvz!, entrega(p.id, ayer))), caso).toBe('42501')
      await registrar(u.logistica!, entrega(p.id, ayer))
      expect((await agenda(u.logistica!, p.id)).find((e) => e.fecha === dia(-1)), caso).toMatchObject({ estado: 'entregada', lineas: [LINEA] })
    }

    // En pausa desde ayer: la de hoy ya no estaba en la lista.
    const id = await nuevo()
    await base.db.query('update public.pedidos_huevo set sin_entregas = datemultirange(daterange(public.hoy_mx(), null)) where id = $1', [id])
    expect(await agenda(u.logistica!, id, hoy, hoy)).toEqual([])
    expect(await codigo(registrar(u.logistica!, entrega(id, { antes: 'programada', visto_en: null })))).toBe('ok')
  })

  it('lo ya entregado entra aunque alguien lo haya movido, si el cambio del pedido lo dejó fuera de la lista', async () => {
    const cambios: [string, Datos][] = [['en pausa', { estado: 'pausado' }], ['terminado', { estado: 'terminado' }], ['fin anterior', { fin: dia(-1) }]]
    for (const [caso, cambio] of cambios) {
      const p = pedido()
      await guardar(u.comercial!, p)
      const tardia = { antes: 'programada', visto_en: null }
      const movida = await registrar(u.compras!, entrega(p.id, { estado: 'programada', fecha_efectiva: dia(1) }))
      // Mientras se ve en la lista, primero hay que verla.
      expect(await codigo(registrar(u.logistica!, entrega(p.id, tardia))), caso).toBe('22023')
      await guardar(u.comercial!, { ...p, ...cambio })
      for (const yo of [u.logistica!, u.comercial!]) expect((await agenda(yo, p.id)).map((e) => e.fecha), caso).not.toContain(hoy)
      // Cancelarla o moverla no: eso sí encimaría lo de la otra persona.
      for (const estado of ['programada', 'cancelada']) expect(await codigo(registrar(u.logistica!, entrega(p.id, { ...tardia, estado }))), caso).toBe('22023')
      expect(await codigo(registrar(u.logistica!, entrega(p.id, tardia))), caso).toBe('ok')
      expect((await agenda(u.logistica!, p.id, hoy, hoy))[0], caso).toMatchObject({ entrega_id: movida, estado: 'entregada', lineas: [LINEA] })
    }

    // Una cancelada siempre se ve: sigue protegida aunque el pedido esté en pausa.
    const p = pedido()
    await guardar(u.comercial!, p)
    await registrar(u.compras!, entrega(p.id, { estado: 'cancelada' }))
    await guardar(u.comercial!, { ...p, estado: 'pausado' })
    expect(await codigo(registrar(u.logistica!, entrega(p.id, { antes: 'programada', visto_en: null })))).toBe('22023')
  })

  it('la fecha es del plan, no se entrega a futuro, y lo entregado se corrige 7 días', async () => {
    const id = await nuevo({ inicio: dia(-3), fin: dia(5) })
    const casos: [string, Datos, string][] = [
      ['antes de empezar', { fecha: dia(-4) }, '22023'],
      ['después de terminar', { fecha: dia(6), estado: 'cancelada' }, '22023'],
      ['sin fecha', { fecha: null }, '22023'],
      ['a futuro', { fecha: dia(1), fecha_efectiva: dia(1) }, '22023'],
      ['cambiada a más de 14 días', { estado: 'programada', fecha_efectiva: dia(15) }, '22023'],
      ['sin líneas', { lineas: [] }, '22023'],
      ['con otra clave', { lineas: [{ ...LINEA, nota: 'x' }] }, '23514'],
      ['línea en cero', { lineas: [{ ...LINEA, cantidad: 0 }] }, '23514'],
      ['otro estado', { estado: 'x' }, '23514'],
      ['más de 20 orígenes', { origenes: Array.from({ length: 21 }, () => ({ comunidad: 'x' })) }, '22023'],
      ['origen vacío', { origenes: [{ comunidad: ' ' }] }, '23514'],
    ]
    for (const [caso, cambios, esperado] of casos) expect(await codigo(registrar(u.comercial!, entrega(id, cambios))), caso).toBe(esperado)

    // Cancelada, reprogramada, y entregada un día antes de lo previsto.
    const futura = { fecha: dia(1), fecha_efectiva: dia(1) }
    const suya = await registrar(u.comercial!, entrega(id, { ...futura, estado: 'cancelada' }))
    expect(await fila(suya)).toMatchObject({ estado: 'cancelada', lineas: [], entregada_en: null })
    await registrar(u.comercial!, entrega(id, { ...futura, estado: 'programada', fecha_efectiva: dia(2) }))
    await registrar(u.comercial!, entrega(id, { fecha: dia(1) }))
    expect(await fila(suya)).toMatchObject({ estado: 'entregada' })
    const hace = (cuanto: string) => base.db.query('update public.entregas_pedido set entregada_en = now() - $2::interval where id = $1', [suya, cuanto])
    await hace('6 days')
    expect(await codigo(registrar(u.comercial!, entrega(id, { fecha: dia(1) })))).toBe('ok')
    await hace('8 days')
    for (const estado of ['entregada', 'cancelada']) expect(await codigo(registrar(u.comercial!, entrega(id, { fecha: dia(1), estado }))), estado).toBe('22023')
  })

  it('el origen sale de las recepciones del centro del pedido, con el último lugar de ese productor', async () => {
    const id = await nuevo()
    const mia = await recepcion(VER, { productor: ' Doña Inventada ', total_piezas: 30 })
    await recepcion(VER, { productor: 'Vieja (inventada)', fecha: dia(-31), total_piezas: 30 })
    const deColima = await recepcion(COL, { productor: 'Doña Inventada', total_piezas: 30 })
    const otraRutina = await recepcion(VER, { destino: 'Inventado' }, 'R-15')
    const lugar = { comunidad: 'Comunidad Inventada', municipio: 'Municipio Inventado', estado: 'Veracruz' }
    const lista = () => llamar(u.logistica!, 'recepciones_para_origen', id)
    const suya = { captura_id: mia, fecha: hoy, productor: 'Doña Inventada', piezas: 30 }
    expect(await lista()).toEqual([{ ...suya, comunidad: null, municipio: null, estado: null }])
    for (const captura_id of [deColima, otraRutina, randomUUID()])
      expect(await codigo(registrar(u.logistica!, entrega(id, { origenes: [{ captura_id, ...lugar }] })))).toBe('42501')
    // El lugar que usó otro centro con el mismo nombre no cuenta.
    await registrar(u.comercial!, entrega(await nuevo({ centro_id: COL }), { origenes: [{ productor: 'Doña Inventada', comunidad: 'Otra (inventada)' }] }))
    expect(await lista()).toEqual([{ ...suya, comunidad: null, municipio: null, estado: null }])
    await registrar(u.logistica!, entrega(id, { origenes: [{ captura_id: mia, productor: 'doña inventada', ...lugar }] }))
    expect(await lista()).toEqual([{ ...suya, ...lugar }])
    expect(await llamar(u.comercial!, 'recepciones_para_origen', await nuevo({ centro_id: null }))).toEqual([])
  })
})

describe('fotos', () => {
  const ven = (nombre: string) => quienes(`select 1 from storage.objects where bucket_id = 'portal' and name = $1`, [nombre])

  it('las ve el equipo que lee el pedido; el cliente, solo las de una entregada suya', async () => {
    const id = await nuevo()
    const foto = ruta(empresa, id)
    await subir(u.logistica!, foto)
    expect(await ven(foto)).toEqual(LEEN)
    const p = entrega(id, { fotos: [foto] })
    await registrar(u.logistica!, { ...p, estado: 'programada' })
    expect(await ven(foto)).toEqual(LEEN)
    await registrar(u.logistica!, p)
    expect(await ven(foto)).toEqual([...LEEN, 'cliente'])
    // Otra persona la conserva al corregir.
    expect(await codigo(registrar(u.comercial!, p))).toBe('ok')
  })

  it('una entrega solo lleva fotos de su carpeta, ya subidas y de quien la manda; hasta 3', async () => {
    const [id, otroPedido] = [await nuevo(), await nuevo()]
    const [deOtro, deComercial, delCliente, sinSubir] = [ruta(empresa, otroPedido), ruta(empresa, id), ruta(empresa, id), ruta(empresa, id)]
    await subir(u.logistica!, deOtro)
    await subir(u.comercial!, deComercial)
    await subir(u.cliente!, delCliente)
    for (const f of [deOtro, deComercial, delCliente, sinSubir, null]) expect(await codigo(registrar(u.logistica!, entrega(id, { fotos: [f] }))), String(f)).toBe('42501')
    const cuatro = Array.from({ length: 4 }, () => ruta(empresa, id))
    for (const f of cuatro) await subir(u.logistica!, f)
    expect(await codigo(registrar(u.logistica!, entrega(id, { fotos: cuatro })))).toBe('23514')
    expect(await codigo(registrar(u.logistica!, entrega(id, { fotos: cuatro.slice(1) })))).toBe('ok')
    for (const mala of [ruta(otra, id), ruta(empresa, randomUUID()), `${empresa}/${id}/foto.jpg`]) expect(await codigo(subir(u.logistica!, mala)), mala).toBe('42501')
  })
})

describe('el tope de fotos del cliente', () => {
  it('cuenta las 60 de las personas de esa organización, juntas y aunque ya no estén; las del equipo no', async () => {
    const org = (await base.db.query<{ id: string }>(`insert into public.organizaciones (nombre, tipo) values ('Tercera Empresa Inventada', 'empresa') returning id`)).rows[0]!.id
    await llamar(u.direccion!, 'abrir_cliente', org, true, null)
    const persona = (nombre: string) => base.crearUsuarioDePrueba(`${nombre}@ejemplo.test`, 'cliente_usuario', null, { organizacionId: org })
    const [yo, companero] = [await persona('yo'), await persona('companero')]
    await llamar(yo, 'portal_aceptar_aviso', (await base.db.query<{ v: number }>('select max(version) as v from public.avisos_privacidad')).rows[0]!.v)
    const id = await nuevo({ organizacion_id: org })
    const llenar = (dueno: string, cuantas: number) =>
      base.db.query(
        `insert into storage.objects (bucket_id, name, owner) select 'portal', $1 || '/' || $2 || '/' || gen_random_uuid() || '.jpg', $3::uuid from generate_series(1, $4::integer)`,
        [org, id, dueno, cuantas],
      )
    await llenar(u.logistica!, 60)
    await llenar(u.comercial!, 5)
    expect(await codigo(subir(yo, ruta(org, id)))).toBe('ok')
    await llenar(companero, 58)
    // Quien ya salió de la organización sigue contando.
    await base.db.query(`update public.membresias set desde = public.hoy_mx() - 5, hasta = public.hoy_mx() - 1 where persona_id = $1`, [companero])
    expect(await codigo(subir(yo, ruta(org, id)))).toBe('ok')
    expect(await codigo(subir(yo, ruta(org, id)))).toBe('42501')
    expect(await codigo(subir(u.logistica!, ruta(org, id)))).toBe('ok')
    // Cada organización lleva su cuenta.
    expect(await codigo(subir(u.cliente!, ruta(empresa, randomUUID())))).toBe('ok')
  })
})

describe('el tope de fotos y quien cambia de lugar', () => {
  /** Una organización abierta con un pedido, y quién sube ahí. */
  async function organizacionConPedido(nombre: string) {
    const org = (await base.db.query<{ id: string }>(`insert into public.organizaciones (nombre, tipo) values ($1, 'empresa') returning id`, [nombre])).rows[0]!.id
    await llamar(u.direccion!, 'abrir_cliente', org, true, null)
    const yo = await base.crearUsuarioDePrueba(`${randomUUID()}@ejemplo.test`, 'cliente_usuario', null, { organizacionId: org })
    await llamar(yo, 'portal_aceptar_aviso', (await base.db.query<{ v: number }>('select max(version) as v from public.avisos_privacidad')).rows[0]!.v)
    const id = await nuevo({ organizacion_id: org })
    const llenar = (dueno: string, cuantas: number) =>
      base.db.query(
        `insert into storage.objects (bucket_id, name, owner) select 'portal', $1 || '/' || $2 || '/' || gen_random_uuid() || '.jpg', $3::uuid from generate_series(1, $4::integer)`,
        [org, id, dueno, cuantas],
      )
    return { org, llenar, subirUna: () => codigo(subir(yo, ruta(org, id))) }
  }
  const membresia = (persona: string, rol: RolApp, organizacion: string | null, desde = hoy, hasta: string | null = null) =>
    base.db.query('insert into public.membresias (persona_id, rol, organizacion_id, desde, hasta) values ($1, $2, $3, $4, $5)', [persona, rol, organizacion, desde, hasta])

  it('las del equipo no gastan el tope aunque esa persona también sea del cliente', async () => {
    const { org, llenar, subirUna } = await organizacionConPedido('Cuarta Empresa Inventada')
    const doble = await base.crearUsuarioDePrueba('doble@ejemplo.test', 'comercial', null)
    await membresia(doble, 'cliente_usuario', org)
    await llenar(doble, 60)
    expect(await subirUna()).toBe('ok')
    // Si dejó el equipo antes de subirlas, sí cuentan.
    await base.db.query(`update public.membresias set desde = public.hoy_mx() - 9, hasta = public.hoy_mx() - 3 where persona_id = $1 and rol = 'comercial'`, [doble])
    expect(await subirUna()).toBe('42501')
  })

  it('las que subió alguien del equipo siguen sin contar si hoy mismo se le quita el rol', async () => {
    const { llenar, subirUna } = await organizacionConPedido('Sexta Empresa Inventada')
    const seVa = await base.crearUsuarioDePrueba('se.va@ejemplo.test', 'comercial', null)
    await llenar(seVa, 60)
    // Quitar un rol lo termina con fecha de ayer.
    await base.db.query('update public.membresias set desde = public.hoy_mx() - 1, hasta = public.hoy_mx() - 1 where persona_id = $1', [seVa])
    expect(await subirUna()).toBe('ok')
    // Las que suba después de salir sí cuentan.
    await llenar(seVa, 60)
    expect(await subirUna()).toBe('42501')
  })

  it('quitarle a alguien su acceso de cliente no borra las que ya subió', async () => {
    const { org, llenar, subirUna } = await organizacionConPedido('Quinta Empresa Inventada')
    const seFue = await base.crearUsuarioDePrueba('se.fue@ejemplo.test', 'cliente_usuario', null, { organizacionId: org })
    await llenar(seFue, 60)
    expect(await subirUna()).toBe('42501')
    await base.db.query('delete from public.membresias where persona_id = $1', [seFue])
    expect(await subirUna()).toBe('42501')
  })
})

describe('lo que recibe el cliente', () => {
  it('sus pedidos, próximas y entregas, sin productor, nota interna, centro ni lo de otra organización', async () => {
    // Una organización aparte, para ver la respuesta completa.
    const p = pedido({ organizacion_id: otra, inicio: dia(-1), fin: dia(3) })
    await guardar(u.comercial!, p)
    const foto = ruta(otra, p.id)
    await subir(u.logistica!, foto)
    const origen = { comunidad: 'Comunidad Inventada', municipio: 'Municipio Inventado', estado: 'Veracruz' }
    const entregada = await registrar(u.logistica!, entrega(p.id, {
      fecha: dia(-1), fecha_efectiva: dia(-1), nota_cliente: 'Completa (inventado)', nota_interna: 'NOTA_INTERNA', fotos: [foto],
      origenes: [{ productor: 'PRODUCTORA_UNO', ...origen }, { productor: 'PRODUCTORA_DOS', ...origen }, { productor: 'PRODUCTORA_TRES' }],
    }))
    await registrar(u.logistica!, entrega(p.id, { fecha: dia(1), estado: 'programada', fecha_efectiva: dia(2), nota_interna: 'NOTA_INTERNA' }))
    const cancelada = await registrar(u.logistica!, entrega(p.id, { estado: 'cancelada', nota_cliente: 'Día inhábil (inventado)', origenes: [{ productor: 'PRODUCTORA_UNO', ...origen }] }))

    expect(await mios(u.ajeno!, otra)).toEqual({
      pedidos: [{
        id: p.id, folio: `P-${p.id.slice(0, 8).toUpperCase()}`, nombre: 'Comedor (inventado)', frecuencia: 'semanal', dias: TODOS, inicio: dia(-1), fin: dia(3),
        estado: 'activo', lugar_entrega: 'Bodega (inventada)', indicaciones: 'Por la mañana (inventado)', lineas: [LINEA],
      }],
      proximas: [
        { pedido_id: p.id, nombre: 'Comedor (inventado)', fecha: dia(2), cambio_de: dia(1) },
        { pedido_id: p.id, nombre: 'Comedor (inventado)', fecha: dia(2), cambio_de: null },
        { pedido_id: p.id, nombre: 'Comedor (inventado)', fecha: dia(3), cambio_de: null },
      ],
      entregas: [
        { id: cancelada, pedido_id: p.id, nombre: 'Comedor (inventado)', fecha: hoy, estado: 'cancelada', lineas: [], nota: 'Día inhábil (inventado)', fotos: [], origen: [] },
        { id: entregada, pedido_id: p.id, nombre: 'Comedor (inventado)', fecha: dia(-1), estado: 'entregada', lineas: [LINEA], nota: 'Completa (inventado)', fotos: [foto], origen: [origen] },
      ],
    })
    await guardar(u.comercial!, { ...p, estado: 'pausado' })
    expect((await mios(u.ajeno!, otra)).proximas).toEqual([])
    expect(await codigo(mios(u.cliente!, otra))).toBe('42501')
    expect(JSON.stringify(await mios(u.cliente!))).not.toContain(p.id)
  })

  it('con el portal cerrado no recibe nada, tampoco la foto', async () => {
    const id = await nuevo()
    const foto = ruta(empresa, id)
    await subir(u.comercial!, foto)
    await registrar(u.comercial!, entrega(id, { fotos: [foto] }))
    const veo = async () => (await consultar(u.cliente!, 'select 1 from storage.objects where name = $1', [foto])).length
    expect([await codigo(mios(u.cliente!)), await veo()]).toEqual(['ok', 1])
    await llamar(u.direccion!, 'cambiar_portal', false)
    try {
      expect([await codigo(mios(u.cliente!)), await veo()]).toEqual(['42501', 0])
    } finally {
      await llamar(u.direccion!, 'cambiar_portal', true)
    }
  })
})
