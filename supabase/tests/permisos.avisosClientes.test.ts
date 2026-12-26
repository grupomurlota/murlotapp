// @vitest-environment node
/**
 * Avisos de clientes en la bandeja del equipo (`mis_avisos`, 0040; RF-AVI-01 y RF-POR-05): casos sin contestar y
 * solicitudes por atender. A quién le llega cada uno, en la red y en cada centro, y que un tema que falla no
 * tira los demás. Todo inventado.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { crearBaseDePrueba, type BaseDePrueba, type CodigoCentro, type RolApp } from './harness'

interface AvisoSql { id: string; tipo: string; critico: boolean; titulo: string; detalle: string; centro_id: string | null; fecha: string; ruta: string }
interface Bandeja { visto_hasta: string | null; faltaron: string[]; avisos: AvisoSql[] }

const CASOS = 'casos_clientes'
const SOLICITUDES = 'solicitudes_clientes'
/** No debe salir en ningún aviso. */
const SECRETO = 'TEXTO_DEL_CLIENTE'
const IMPORTE = 7777

let base: BaseDePrueba
let VER = ''
let COL = ''
let org = ''
let producto = ''
const granja: Record<string, string> = {}
const equipo: Record<string, string> = {}
let cliente = ''

const consultar = async <T>(yo: string, sql: string, params: unknown[] = []): Promise<T[]> => (await base.comoUsuario(yo, (tx) => tx.query<T>(sql, params))).rows
const llamar = async <T = unknown>(yo: string, funcion: string, ...params: unknown[]): Promise<T> =>
  (await consultar<{ r: T }>(yo, `select public.${funcion}(${params.map((_, i) => `$${i + 1}`).join(', ')}) as r`, params))[0]!.r
const codigo = (accion: Promise<unknown>): Promise<string> => accion.then(() => 'ok', (error: { code?: string }) => error.code ?? String(error))
const bandeja = (yo: string, centro: string | null) => llamar<Bandeja>(yo, 'mis_avisos', centro)
const deClientes = async (yo: string, centro: string | null = null) => (await bandeja(yo, centro)).avisos.filter((a) => a.tipo === CASOS || a.tipo === SOLICITUDES)
/** Quién recibe algo de clientes, y qué título. */
async function quienes(tipo: string, centro: string | null = null): Promise<Record<string, string>> {
  const si: Record<string, string> = {}
  for (const [quien, yo] of Object.entries(equipo)) {
    const suya = await bandeja(yo, centro).catch((error: { code?: string }) => {
      if (error.code === '42501') return null
      throw error
    })
    const aviso = suya?.avisos.find((a) => a.tipo === tipo)
    if (aviso) si[quien] = aviso.titulo
  }
  return si
}

const abrir = async (categoria: string, lugar: 'VER' | 'COL' | null, urgencia = 'normal') =>
  (await llamar<{ id: string }>(cliente, 'portal_abrir_incidencia', JSON.stringify({
    id: randomUUID(), organizacion_id: org, granja_id: lugar && granja[lugar], categoria, urgencia, mensaje_id: randomUUID(), texto: SECRETO, fotos: [],
  }))).id
const mensaje = (incidencia_id: string) => JSON.stringify({ id: randomUUID(), incidencia_id, texto: SECRETO, fotos: [] })
const pedir = async (lugar: 'VER' | 'COL' | null) =>
  (await llamar<{ id: string }>(cliente, 'portal_crear_solicitud', JSON.stringify({
    id: randomUUID(), organizacion_id: org, granja_id: lugar && granja[lugar], notas: SECRETO, lineas: [{ producto_id: producto, cantidad: 2 }],
  }))).id
const cotizar = async (solicitud: string) =>
  (await llamar<{ id: string }>(equipo.administracion!, 'enviar_cotizacion', JSON.stringify({
    id: randomUUID(), solicitud_id: solicitud, conceptos: [{ descripcion: 'Inventado', cantidad: 2, unidad: 'cajas', importe: IMPORTE }], total: IMPORTE, vigente_hasta: '2099-01-01',
  }))).id
const confirmar = async (solicitud: string) => llamar(cliente, 'portal_aceptar_cotizacion', await cotizar(solicitud))
/** Cambia filas sin que los disparadores toquen sus fechas. */
const mover = (sql: string) => base.db.exec(`set session_replication_role = replica; ${sql}; set session_replication_role = origin;`)
const pausa = () => new Promise((listo) => setTimeout(listo, 5))

beforeAll(async () => {
  base = await crearBaseDePrueba()
  VER = await base.idCentro('VER')
  COL = await base.idCentro('COL')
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
    ['logistica_col', 'logistica', 'COL'],
  ]
  for (const [nombre, rol, centro] of personas) equipo[nombre] = await base.crearUsuarioDePrueba(`${nombre}@ejemplo.test`, rol, centro)
  const version = await llamar<number>(equipo.direccion!, 'publicar_aviso_privacidad', 'Aviso de privacidad inventado para pruebas. '.repeat(6))
  await llamar(equipo.direccion!, 'cambiar_portal', true)
  org = (await consultar<{ id: string }>(equipo.comercial!, `insert into public.organizaciones (nombre, tipo) values ('Productor Inventado', 'productor') returning id`))[0]!.id
  await llamar(equipo.direccion!, 'abrir_cliente', org, true, null)
  for (const [lugar, centro] of [['VER', VER], ['COL', COL]] as const)
    granja[lugar] = (
      await consultar<{ id: string }>(
        equipo.comercial!,
        `insert into public.granjas_cliente (organizacion_id, nombre, paquete, centro_id) values ($1, $2, 'autoconsumo', $3) returning id`,
        [org, `Granja ${lugar} (inventada)`, centro],
      )
    )[0]!.id
  producto = (
    await consultar<{ id: string }>(
      equipo.comercial!,
      `insert into public.productos_catalogo (nombre, categoria, unidad, visible_para, activo) values ('Cajas (inventado)', 'empaque', 'cajas', '{productor}', true) returning id`,
    )
  )[0]!.id
  cliente = await base.crearUsuarioDePrueba('cliente@ejemplo.test', 'cliente_admin', null, { organizacionId: org })
  await llamar(cliente, 'portal_aceptar_aviso', version)
}, 120_000)
afterAll(() => base?.cerrar())
beforeEach(() =>
  mover(
    'delete from public.mensajes_incidencia; delete from public.incidencias_cliente; delete from finanzas.cotizaciones; delete from public.lineas_solicitud; delete from public.solicitudes; delete from public.avisos_vistos',
  ),
)

describe('casos sin contestar', () => {
  it('en la red, a quien atiende esa categoría; en Centros, a logística las entregas de su centro', async () => {
    for (const categoria of ['sanitaria', 'produccion', 'equipo', 'administrativa', 'entrega']) await abrir(categoria, 'VER')
    await abrir('entrega', 'COL')
    await abrir('entrega', null)
    expect(await quienes(CASOS)).toEqual({ comercial: '7 casos de clientes sin contestar', mvz: '2 casos de clientes sin contestar', administracion: '1 caso de cliente sin contestar' })
    expect(await quienes(CASOS, VER)).toEqual({ logistica: '1 caso de cliente sin contestar' })
    expect(await quienes(CASOS, COL)).toEqual({ logistica_col: '1 caso de cliente sin contestar' })
    expect(await deClientes(equipo.comercial!)).toMatchObject([{ id: CASOS, critico: false, centro_id: null, ruta: '/mando/clientes?parte=incidencias' }])
    expect(await deClientes(equipo.logistica!, VER)).toMatchObject([{ centro_id: VER, ruta: '/centros/clientes' }])
  })

  it('deja de avisar al contestarlo o resolverlo, y vuelve si el cliente escribe otra vez', async () => {
    const id = await abrir('sanitaria', 'VER')
    await pausa()
    await llamar(equipo.comercial!, 'responder_incidencia', mensaje(id))
    for (const quien of ['mvz', 'comercial']) expect(await deClientes(equipo[quien]!), quien).toEqual([])
    await pausa()
    await llamar(cliente, 'portal_responder_incidencia', mensaje(id))
    for (const quien of ['mvz', 'comercial']) expect(await deClientes(equipo[quien]!), quien).toHaveLength(1)
    await llamar(equipo.mvz!, 'atender_incidencia', JSON.stringify({ incidencia_id: id, estado: 'resuelta' }))
    for (const quien of ['mvz', 'comercial']) expect(await deClientes(equipo[quien]!), quien).toEqual([])
  })

  it('dice cuántos son urgentes', async () => {
    const detalle = async () => (await deClientes(equipo.mvz!))[0]?.detalle
    await abrir('sanitaria', 'VER')
    expect(await detalle()).toBe('Espera respuesta del equipo.')
    await abrir('sanitaria', 'VER', 'urgente')
    expect(await detalle()).toBe('1 es urgente.')
    await abrir('produccion', null, 'urgente')
    expect(await detalle()).toBe('2 son urgentes.')
  })

  it('es nuevo cuando llega otro mensaje, y sale mientras el último sea de los últimos 14 días', async () => {
    const yo = equipo.mvz!
    const esNuevo = async () => {
      const { visto_hasta, avisos } = await bandeja(yo, null)
      return Date.parse(avisos.find((a) => a.tipo === CASOS)!.fecha) > Date.parse(visto_hasta!)
    }
    const viejo = await abrir('sanitaria', 'VER')
    await pausa()
    await consultar(yo, 'select public.marcar_avisos_vistos(now(), null)')
    expect(await esNuevo()).toBe(false)
    await pausa()
    const otro = await abrir('sanitaria', 'VER')
    expect(await esNuevo()).toBe(true)
    await mover(`update public.mensajes_incidencia set creado_en = now() - interval '16 days' where incidencia_id = '${viejo}'`)
    // El viejo sigue sin contestar: cuenta junto al nuevo.
    expect((await deClientes(yo))[0]?.titulo).toBe('2 casos de clientes sin contestar')
    await mover(`update public.mensajes_incidencia set creado_en = now() - interval '16 days' where incidencia_id = '${otro}'`)
    expect(await deClientes(yo)).toEqual([])
  })
})

describe('solicitudes por atender', () => {
  it('por cotizar, a Administración; por programar, a Comercial, Compras y la logística de ese centro', async () => {
    const solicitud = await pedir('VER')
    expect(await quienes(SOLICITUDES)).toEqual({ administracion: '1 solicitud por atender' })
    expect(await quienes(SOLICITUDES, VER)).toEqual({})
    expect(await deClientes(equipo.administracion!)).toMatchObject([{ id: SOLICITUDES, detalle: 'Por cotizar: 1.', centro_id: null, ruta: '/mando/clientes?parte=solicitudes' }])

    const cotizacion = await cotizar(solicitud)
    // Cotizada: le toca al cliente.
    expect(await quienes(SOLICITUDES)).toEqual({})
    await llamar(cliente, 'portal_aceptar_cotizacion', cotizacion)
    await confirmar(await pedir(null))
    expect(await quienes(SOLICITUDES)).toEqual({ comercial: '2 solicitudes por atender', compras: '2 solicitudes por atender' })
    expect(await quienes(SOLICITUDES, VER)).toEqual({ logistica: '1 solicitud por atender' })
    expect(await quienes(SOLICITUDES, COL)).toEqual({})
    expect(await deClientes(equipo.logistica!, VER)).toMatchObject([{ detalle: 'Por programar: 1.', centro_id: VER, ruta: '/centros/clientes' }])

    await llamar(equipo.logistica!, 'avanzar_solicitud', solicitud, 'programada', '2099-01-01')
    expect(await quienes(SOLICITUDES, VER)).toEqual({})
    expect(await quienes(SOLICITUDES)).toEqual({ comercial: '1 solicitud por atender', compras: '1 solicitud por atender' })
  })

  it('quien cotiza y programa recibe un solo renglón con las dos cosas', async () => {
    const dos = await base.crearUsuarioDePrueba('dos@ejemplo.test', 'administracion', null)
    await base.agregarMembresia(dos, 'comercial', null)
    await pedir('VER')
    await confirmar(await pedir('VER'))
    expect(await deClientes(dos)).toMatchObject([{ titulo: '2 solicitudes por atender', detalle: 'Por cotizar: 1. Por programar: 1.' }])
  })
})

it('ningún aviso lleva montos ni lo que escribió el cliente, y un cliente no tiene bandeja', async () => {
  await abrir('entrega', 'VER')
  await confirmar(await pedir('VER'))
  await pedir('VER')
  for (const yo of Object.values(equipo))
    for (const centro of [null, VER]) {
      const texto = JSON.stringify(await bandeja(yo, centro).catch(() => null))
      expect(texto).not.toContain(SECRETO)
      expect(texto).not.toContain(String(IMPORTE))
      expect(texto).not.toContain('Productor Inventado')
    }
  for (const centro of [null, VER]) expect(await codigo(bandeja(cliente, centro))).toBe('42501')
  expect(await codigo(base.comoAnon((tx) => tx.query('select public.mis_avisos()')))).toBe('42501')
})

it('si los casos no se pueden leer, las solicitudes siguen llegando, y se dice cuál faltó', async () => {
  await abrir('administrativa', 'VER')
  await pedir('VER')
  const yo = equipo.administracion!
  const original = (await base.db.query<{ d: string }>(`select pg_get_functiondef('public.puedo_atender_incidencia(uuid)'::regprocedure) as d`)).rows[0]!.d
  await base.db.exec(`create or replace function public.puedo_atender_incidencia(p_id uuid) returns boolean language plpgsql stable as $$ begin raise exception 'falla inventada'; end $$`)
  const con = await bandeja(yo, null)
  await base.db.exec(original)
  expect(con.faltaron).toEqual([CASOS])
  expect(con.avisos.map((a) => a.tipo)).toEqual([SOLICITUDES])
  const sin = await bandeja(yo, null)
  expect(sin.faltaron).toEqual([])
  expect(sin.avisos.map((a) => a.tipo).sort()).toEqual([CASOS, SOLICITUDES])
})
