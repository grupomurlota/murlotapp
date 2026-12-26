// @vitest-environment node
/**
 * Atención a clientes que llaman o escriben (0046; RF-POR-04, RF-POR-06, RF-POR-07, RF-MAN-05 y RF-AVI-01): quién registra
 * un caso o una solicitud a petición del cliente, qué lee el cliente de eso, y la cotización que ya no está vigente.
 * Todo inventado.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { crearBaseDePrueba, type BaseDePrueba, type CodigoCentro, type RolApp } from './harness'

const AVISO = 'Aviso de privacidad inventado para pruebas. '.repeat(6)
const MURLOTA = '00000000-0000-4000-8000-000000000001'
const CATEGORIAS = ['sanitaria', 'produccion', 'equipo', 'entrega', 'calidad', 'administrativa', 'seguridad']
/** Nombre de todo el equipo: el cliente no lo debe leer en ninguna parte. */
const DEL_EQUIPO = 'NOMBRE_DEL_EQUIPO'
const IMPORTE = 8765

const u: Record<string, string> = {}
let base: BaseDePrueba
let org = ''
let otra = ''
let granja = ''
let granjaAjena = ''
const producto = { cajas: '', bebedero: '', apagado: '', deEmpresa: '' }

const consultar = async <T>(yo: string, sql: string, params: unknown[] = []): Promise<T[]> => (await base.comoUsuario(yo, (tx) => tx.query<T>(sql, params))).rows
const llamar = async <T = unknown>(yo: string, funcion: string, ...params: unknown[]): Promise<T> =>
  (await consultar<{ r: T }>(yo, `select public.${funcion}(${params.map((_, i) => `$${i + 1}`).join(', ')}) as r`, params))[0]!.r
const codigo = (accion: Promise<unknown>): Promise<string> => accion.then(() => 'ok', (error: { code?: string }) => error.code ?? String(error))
const uno = async <T>(sql: string, params: unknown[] = []) => (await base.db.query<T>(sql, params)).rows[0]
const cuantas = async (tabla: string, id: string) => (await uno<{ n: number }>(`select count(*)::int as n from public.${tabla} where id = $1`, [id]))!.n
/** Cambia algo sin sesión mientras dura la prueba. */
async function con<T>(cambio: string, deshacer: string, hacer: () => Promise<T>): Promise<T> {
  await base.db.exec(cambio)
  try {
    return await hacer()
  } finally {
    await base.db.exec(deshacer)
  }
}

const caso = (cambios: Record<string, unknown> = {}) => ({
  id: randomUUID(), organizacion_id: org, granja_id: null, categoria: 'sanitaria', urgencia: 'normal', medio: 'llamada', mensaje_id: randomUUID(), texto: 'Lo que contó (inventado)', ...cambios,
})
const solicitud = (cambios: Record<string, unknown> = {}) => ({
  id: randomUUID(), organizacion_id: org, granja_id: null, medio: 'whatsapp', lineas: [{ producto_id: producto.cajas, cantidad: 2 }], ...cambios,
})
type Guardado = { id: string; folio: string }
const registrarCaso = (yo: string, p: object) => llamar<Guardado>(yo, 'registrar_incidencia', JSON.stringify(p))
const registrarSolicitud = (yo: string, p: object) => llamar<Guardado>(yo, 'registrar_solicitud', JSON.stringify(p))
const cotizar = async (solicitud_id: string) =>
  (await llamar<{ id: string }>(u.administracion!, 'enviar_cotizacion', JSON.stringify({
    id: randomUUID(), solicitud_id, conceptos: [{ descripcion: 'Cajas (inventado)', cantidad: 2, unidad: 'caja', importe: IMPORTE }], total: IMPORTE, vigente_hasta: '2099-01-01',
  }))).id
const vence = (cotizacion: string, dias: number) => base.db.query('update finanzas.cotizaciones set vigente_hasta = public.hoy_mx() + $2::int where id = $1', [cotizacion, dias])

beforeAll(async () => {
  base = await crearBaseDePrueba()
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
    ['mvz_ver', 'mvz', 'VER'],
    ['compras_ver', 'compras', 'VER'],
  ]
  for (const [nombre, rol, centro] of personas) u[nombre] = await base.crearUsuarioDePrueba(`${nombre}@ejemplo.test`, rol, centro, { nombre: DEL_EQUIPO })
  u.ex_comercial = await base.crearUsuarioDePrueba('ex.comercial@ejemplo.test', 'comercial', null, { desde: '2026-01-01', nombre: DEL_EQUIPO })
  await base.db.query('update public.membresias set hasta = public.hoy_mx() - 1 where persona_id = $1', [u.ex_comercial])

  const version = await llamar<number>(u.direccion!, 'publicar_aviso_privacidad', AVISO)
  await llamar(u.direccion!, 'cambiar_portal', true)
  const alta = async (nombre: string) => {
    const id = (await consultar<{ id: string }>(u.comercial!, `insert into public.organizaciones (nombre, tipo) values ($1, 'productor') returning id`, [nombre]))[0]!.id
    const suya = await consultar<{ id: string }>(
      u.comercial!, `insert into public.granjas_cliente (organizacion_id, nombre, paquete, centro_id) values ($1, $2, 'autoconsumo', $3) returning id`,
      [id, `Granja de ${nombre}`, await base.idCentro('VER')],
    )
    await llamar(u.direccion!, 'abrir_cliente', id, true, null)
    return [id, suya[0]!.id] as const
  }
  ;[org, granja] = await alta('Productor Inventado')
  ;[otra, granjaAjena] = await alta('Otro Productor Inventado')
  for (const [nombre, rol, organizacionId] of [['cliente', 'cliente_admin', org], ['usuario', 'cliente_usuario', org], ['ajeno', 'cliente_admin', otra]] as const) {
    u[nombre] = await base.crearUsuarioDePrueba(`${nombre}@ejemplo.test`, rol, null, { organizacionId })
    await llamar(u[nombre], 'portal_aceptar_aviso', version)
  }
  const enCatalogo = async (nombre: string, visible: string[], vende: boolean, activo: boolean) =>
    (await consultar<{ id: string }>(
      u.comercial!, `insert into public.productos_catalogo (nombre, categoria, unidad, visible_para, vende_murlota, activo) values ($1, 'equipo', 'caja', $2, $3, $4) returning id`,
      [nombre, visible, vende, activo],
    ))[0]!.id
  producto.cajas = await enCatalogo('Cajas (inventado)', ['productor'], true, true)
  producto.bebedero = await enCatalogo('Bebedero (inventado)', ['productor'], false, true)
  producto.apagado = await enCatalogo('Apagado (inventado)', ['productor'], true, false)
  producto.deEmpresa = await enCatalogo('De empresa (inventado)', ['empresa'], true, true)
}, 120_000)
afterAll(() => base?.cerrar())

describe('quién registra', () => {
  it('un caso, solo quien atiende esa categoría en toda la red; a los demás no les queda nada guardado', async () => {
    const pueden: Record<string, string[]> = { comercial: CATEGORIAS, mvz: ['sanitaria', 'produccion'], administracion: ['administrativa'] }
    for (const [quien, yo] of Object.entries(u))
      for (const categoria of CATEGORIAS) {
        const p = caso({ categoria, granja_id: granja })
        const puede = pueden[quien]?.includes(categoria) ?? false
        expect(await codigo(registrarCaso(yo, p)), `${quien}: ${categoria}`).toBe(puede ? 'ok' : '42501')
        expect(await cuantas('incidencias_cliente', p.id), `${quien}: ${categoria}`).toBe(puede ? 1 : 0)
        expect(await cuantas('mensajes_incidencia', p.mensaje_id), `${quien}: ${categoria}`).toBe(puede ? 1 : 0)
      }
    expect(await codigo(base.comoAnon((tx) => tx.query('select public.registrar_incidencia($1)', [JSON.stringify(caso())])))).toBe('42501')
  })

  it('una solicitud, solo Comercial y Compras de toda la red', async () => {
    for (const [quien, yo] of Object.entries(u)) {
      const p = solicitud({ granja_id: granja })
      const puede = quien === 'comercial' || quien === 'compras'
      expect(await codigo(registrarSolicitud(yo, p)), quien).toBe(puede ? 'ok' : '42501')
      expect(await cuantas('solicitudes', p.id), quien).toBe(puede ? 1 : 0)
    }
    expect(await codigo(base.comoAnon((tx) => tx.query('select public.registrar_solicitud($1)', [JSON.stringify(solicitud())])))).toBe('42501')
  })

  it('las funciones internas no se dan a nadie', async () => {
    for (const yo of [u.comercial!, u.cliente!])
      for (const sql of [
        `select public.guardar_solicitud('{}', null)`,
        `select public.revisar_cliente_atendido('${org}', null, 'llamada')`,
        `select public.estado_de_cotizacion('${org}')`,
      ]) expect(await codigo(consultar(yo, sql)), sql).toBe('42501')
  })
})

describe('de quién se registra', () => {
  /** El mismo cambio en las dos funciones. */
  const enLasDos = async (cambios: Record<string, unknown>) => {
    const [c, s] = [caso(cambios), solicitud(cambios)]
    const r = [await codigo(registrarCaso(u.comercial!, c)), await codigo(registrarSolicitud(u.comercial!, s))]
    if (r[0] !== 'ok') expect([await cuantas('incidencias_cliente', c.id), await cuantas('solicitudes', s.id)]).toEqual([0, 0])
    return r
  }

  it('de un cliente activo, con el medio y su propia granja', async () => {
    for (const medio of ['llamada', 'whatsapp', 'visita', 'correo']) expect(await enLasDos({ medio, granja_id: granja }), medio).toEqual(['ok', 'ok'])
    for (const medio of [null, '', 'paloma']) expect(await enLasDos({ medio }), String(medio)).toEqual(['22023', '22023'])
    for (const organizacion_id of [MURLOTA, randomUUID(), null]) expect(await enLasDos({ organizacion_id }), String(organizacion_id)).toEqual(['22023', '22023'])
    for (const granja_id of [granjaAjena, randomUUID()]) expect(await enLasDos({ granja_id }), granja_id).toEqual(['42501', '42501'])
    const deOrg = (que: string) => `update public.organizaciones set ${que} where id = '${org}'`
    expect(await con(deOrg('activa = false'), deOrg('activa = true'), () => enLasDos({}))).toEqual(['22023', '22023'])
    expect(await con(deOrg('archivado_en = now()'), deOrg('archivado_en = null'), () => enLasDos({}))).toEqual(['22023', '22023'])
  })

  it('lo de un gobierno o una fundación va sin granja: en su portal leerían cuál es', async () => {
    for (const tipo of ['gobierno', 'fundacion']) {
      const deTipo = (t: string) => `update public.organizaciones set tipo = '${t}' where id = '${org}'`
      await con(deTipo(tipo), deTipo('productor'), async () => {
        expect(await enLasDos({ granja_id: granja }), tipo).toEqual(['22023', '22023'])
        expect(await codigo(registrarCaso(u.comercial!, caso())), tipo).toBe('ok')
      })
    }
  })

  it('con el portal cerrado sí; sin aviso de privacidad publicado, no', async () => {
    const cerrar = (abierto: boolean) => `update public.portal_config set abierto = ${abierto} where id; update public.clientes_portal set abierto = ${abierto} where organizacion_id = '${org}'`
    expect(await con(cerrar(false), cerrar(true), () => enLasDos({}))).toEqual(['ok', 'ok'])
    const sinAviso = `create table public.guardado_a as select * from public.aceptaciones_aviso; create table public.guardado_v as select * from public.avisos_privacidad;
      delete from public.aceptaciones_aviso; delete from public.avisos_privacidad`
    const regresar = `insert into public.avisos_privacidad overriding system value select * from public.guardado_v; insert into public.aceptaciones_aviso select * from public.guardado_a;
      drop table public.guardado_a; drop table public.guardado_v`
    expect(await con(sinAviso, regresar, () => enLasDos({}))).toEqual(['22023', '22023'])
  })
})

describe('igual que si lo abriera el cliente', () => {
  it('reenviar no duplica ni cambia nada, y el id de otra persona se rechaza', async () => {
    const c = caso()
    const primera = await registrarCaso(u.comercial!, c)
    expect(primera).toEqual({ id: c.id, folio: `I-${c.id.slice(0, 8).toUpperCase()}` })
    expect(await registrarCaso(u.comercial!, { ...c, mensaje_id: randomUUID(), texto: 'Otro texto', categoria: 'calidad', medio: 'correo' })).toEqual(primera)
    expect(await uno(`select i.categoria, i.medio, count(m.id)::int as mensajes from public.incidencias_cliente i join public.mensajes_incidencia m on m.incidencia_id = i.id where i.id = $1 group by i.id`, [c.id])).toEqual({
      categoria: 'sanitaria', medio: 'llamada', mensajes: 1,
    })
    expect(await codigo(registrarCaso(u.mvz!, c))).toBe('42501')
    expect(await codigo(registrarCaso(u.comercial!, { ...c, organizacion_id: otra }))).toBe('42501')

    const s = solicitud()
    const suya = await registrarSolicitud(u.comercial!, s)
    expect(suya).toEqual({ id: s.id, folio: `S-${s.id.slice(0, 8).toUpperCase()}` })
    expect(await registrarSolicitud(u.comercial!, { ...s, notas: 'Otra cosa', medio: 'correo' })).toEqual(suya)
    expect(await uno('select notas_cliente, medio from public.solicitudes where id = $1', [s.id])).toEqual({ notas_cliente: null, medio: 'whatsapp' })
    expect(await codigo(registrarSolicitud(u.compras!, s))).toBe('42501')
    expect(await codigo(registrarSolicitud(u.comercial!, { ...s, organizacion_id: otra }))).toBe('42501')
  })

  it('lo que se le rechaza al cliente se le rechaza al equipo, con el mismo código', async () => {
    const linea = (producto_id: string, cantidad: unknown = 1) => ({ producto_id, cantidad })
    const solicitudes: Record<string, unknown>[] = [
      { lineas: [linea(producto.cajas), linea(producto.apagado)] },
      { lineas: [linea(producto.cajas), linea(producto.deEmpresa)] },
      { lineas: [linea(producto.cajas), linea(producto.cajas)] },
      { lineas: [linea(producto.bebedero)] },
      { lineas: [] },
      { lineas: null },
      { lineas: Array.from({ length: 31 }, () => linea(randomUUID())) },
      { lineas: [linea(producto.cajas, 0)] },
      { notas: 'a'.repeat(2001) },
      { lugar_entrega: 'a'.repeat(201) },
      { granja_id: granjaAjena },
    ]
    for (const cambios of solicitudes) {
      const delCliente = await codigo(llamar(u.cliente!, 'portal_crear_solicitud', JSON.stringify(solicitud(cambios))))
      expect(delCliente, JSON.stringify(cambios).slice(0, 80)).not.toBe('ok')
      expect(await codigo(registrarSolicitud(u.comercial!, solicitud(cambios))), JSON.stringify(cambios).slice(0, 80)).toBe(delCliente)
    }
    for (const cambios of [{ texto: ' \n' }, { texto: 'x'.repeat(2001) }, { categoria: 'otra' }, { categoria: null }, { urgencia: 'mucha' }]) {
      const delCliente = await codigo(llamar(u.cliente!, 'portal_abrir_incidencia', JSON.stringify(caso(cambios))))
      expect(delCliente, JSON.stringify(cambios).slice(0, 80)).not.toBe('ok')
      expect(await codigo(registrarCaso(u.comercial!, caso(cambios))), JSON.stringify(cambios).slice(0, 80)).toBe(delCliente)
    }
  })

  it('avisa a quien lo atiende y corre el mismo reloj de la primera respuesta', async () => {
    const limpiar = () => base.db.exec(`set session_replication_role = replica; delete from public.mensajes_incidencia; delete from public.incidencias_cliente; set session_replication_role = origin;`)
    const quienes = async () => {
      const si: string[] = []
      for (const quien of ['direccion', 'mvz', 'compras', 'comercial', 'administracion', 'admin_app']) {
        const { avisos } = await llamar<{ avisos: { tipo: string }[] }>(u[quien]!, 'mis_avisos', null)
        if (avisos.some((a) => a.tipo === 'casos_clientes')) si.push(quien)
      }
      return si
    }
    for (const abrir of [
      (p: object) => llamar(u.cliente!, 'portal_abrir_incidencia', JSON.stringify(p)),
      // Lo registra Comercial, que también lo atiende: registrar no es contestar.
      (p: object) => registrarCaso(u.comercial!, p),
    ]) {
      await limpiar()
      const p = caso()
      await abrir(p)
      expect(await uno('select estado, asignada_a, primera_respuesta_en from public.incidencias_cliente where id = $1', [p.id])).toEqual({ estado: 'abierta', asignada_a: null, primera_respuesta_en: null })
      expect(await quienes()).toEqual(['mvz', 'comercial'])
      const respuesta = async () => (await uno<{ en: Date | null }>('select primera_respuesta_en as en from public.incidencias_cliente where id = $1', [p.id]))!.en
      const responder = () => llamar(u.mvz!, 'responder_incidencia', JSON.stringify({ id: randomUUID(), incidencia_id: p.id, texto: 'Vamos (inventado)', fotos: [] }))
      await new Promise((listo) => setTimeout(listo, 5))
      await responder()
      const primera = await respuesta()
      expect(primera).toBeInstanceOf(Date)
      await responder()
      expect(await respuesta()).toEqual(primera)
      expect(await quienes()).toEqual([])
    }
  })

  it('la solicitud le llega a Administración para cotizarla', async () => {
    await registrarSolicitud(u.comercial!, solicitud())
    const { avisos } = await llamar<{ avisos: { tipo: string }[] }>(u.administracion!, 'mis_avisos', null)
    expect(avisos.filter((a) => a.tipo === 'solicitudes_clientes')).toHaveLength(1)
  })
})

describe('lo que lee el cliente', () => {
  it('es suyo, dice cómo llegó y nunca quién del equipo lo registró; otro cliente no lo ve', async () => {
    const c = await registrarCaso(u.comercial!, caso({ medio: 'visita', granja_id: granja }))
    const s = await registrarSolicitud(u.compras!, solicitud({ medio: 'correo', granja_id: granja }))
    for (const yo of [u.cliente!, u.usuario!]) {
      const casos = await llamar<object[]>(yo, 'portal_incidencias', org)
      expect(casos).toContainEqual(expect.objectContaining({ id: c.id, medio: 'visita', ultimo_del_equipo: false }))
      const detalle = await llamar<{ mensajes: object[] }>(yo, 'portal_incidencia', c.id)
      expect(detalle).toMatchObject({ medio: 'visita', mensajes: [{ del_cliente: true, texto: 'Lo que contó (inventado)' }] })
      expect(Object.keys(detalle.mensajes[0]!).sort()).toEqual(['del_cliente', 'enviado_en', 'fotos', 'id', 'texto'])
      const lista = await llamar<object[]>(yo, 'portal_solicitudes', org)
      expect(lista).toContainEqual(expect.objectContaining({ id: s.id, medio: 'correo', cotizacion: null }))
      const solicitudSuya = await llamar(yo, 'portal_solicitud', s.id)
      expect(solicitudSuya).toMatchObject({ medio: 'correo', cotizacion: null })
      const todo = JSON.stringify([casos, detalle, lista, solicitudSuya, await llamar(yo, 'portal_avisos', org)])
      for (const prohibido of [DEL_EQUIPO, u.comercial!, u.compras!]) expect(todo).not.toContain(prohibido)
    }
    expect([await codigo(llamar(u.ajeno!, 'portal_incidencia', c.id)), await codigo(llamar(u.ajeno!, 'portal_solicitud', s.id))]).toEqual(['42501', '42501'])
    expect(JSON.stringify([await llamar(u.ajeno!, 'portal_incidencias', otra), await llamar(u.ajeno!, 'portal_avisos', otra)])).not.toContain(c.folio)
    // Lo sigue como cualquiera de los suyos.
    expect(await codigo(llamar(u.usuario!, 'portal_responder_incidencia', JSON.stringify({ id: randomUUID(), incidencia_id: c.id, texto: 'Así fue (inventado)', fotos: [] })))).toBe('ok')
    expect(await codigo(llamar(u.usuario!, 'portal_cancelar_solicitud', s.id))).toBe('ok')
  })

  it('el cliente no puede decir que lo registró el equipo', async () => {
    const [c, s] = [caso(), solicitud()]
    await llamar(u.cliente!, 'portal_abrir_incidencia', JSON.stringify(c))
    await llamar(u.cliente!, 'portal_crear_solicitud', JSON.stringify(s))
    expect(await uno('select medio from public.incidencias_cliente where id = $1', [c.id])).toEqual({ medio: null })
    expect(await uno('select medio from public.solicitudes where id = $1', [s.id])).toEqual({ medio: null })
  })
})

describe('la cotización que ya no está vigente', () => {
  const estadoDe = async (id: string) => (await llamar<{ cotizacion: string | null }>(u.usuario!, 'portal_solicitud', id)).cotizacion
  const pedirNueva = (yo: string, id: string) => codigo(llamar(yo, 'portal_pedir_cotizacion_nueva', id))
  const pedidaEn = async (id: string) => (await uno<{ en: Date | null }>('select cotizacion_pedida_en as en from public.solicitudes where id = $1', [id]))!.en
  const cotizada = async () => {
    const { id } = await registrarSolicitud(u.comercial!, solicitud())
    return { id, cotizacion: await cotizar(id) }
  }

  it('sirve el día de su fecha y vence al siguiente, sin cambiar el estado de la solicitud ni poder aceptarse', async () => {
    const { id, cotizacion } = await cotizada()
    await vence(cotizacion, 0)
    expect(await estadoDe(id)).toBe('vigente')
    await vence(cotizacion, -1)
    expect(await estadoDe(id)).toBe('vencida')
    expect(await uno('select estado from public.solicitudes where id = $1', [id])).toEqual({ estado: 'cotizada' })
    expect(await codigo(llamar(u.cliente!, 'portal_aceptar_cotizacion', cotizacion))).toBe('22023')
  })

  it('otra la pide solo el administrador del cliente, una vez; al mandarla vuelve a estar vigente', async () => {
    const { id, cotizacion } = await cotizada()
    expect(await pedirNueva(u.cliente!, id)).toBe('22023')
    await vence(cotizacion, -1)
    for (const [quien, yo] of Object.entries(u).filter(([q]) => q !== 'cliente')) expect(await pedirNueva(yo, id), quien).toBe('42501')
    expect(await pedidaEn(id)).toBeNull()

    expect(await pedirNueva(u.cliente!, id)).toBe('ok')
    const primera = await pedidaEn(id)
    expect(primera).toBeInstanceOf(Date)
    expect(await pedirNueva(u.cliente!, id)).toBe('ok')
    expect(await pedidaEn(id)).toEqual(primera)
    expect(await estadoDe(id)).toBe('nueva_pedida')
    expect(await uno('select estado from public.solicitudes where id = $1', [id])).toEqual({ estado: 'cotizada' })

    await llamar(u.administracion!, 'retirar_cotizacion', cotizacion)
    expect([await estadoDe(id), await pedirNueva(u.cliente!, id)]).toEqual([null, '22023'])
    const nueva = await cotizar(id)
    expect(await estadoDe(id)).toBe('vigente')
    // La marca de antes no cuenta para la nueva.
    await vence(nueva, -1)
    expect(await estadoDe(id)).toBe('vencida')
  })

  it('una aceptada o cancelada no vence', async () => {
    const [aceptada, cancelada] = [await cotizada(), await cotizada()]
    await llamar(u.cliente!, 'portal_aceptar_cotizacion', aceptada.cotizacion)
    await llamar(u.cliente!, 'portal_cancelar_solicitud', cancelada.id)
    for (const { id, cotizacion } of [aceptada, cancelada]) {
      await vence(cotizacion, -1)
      expect([await estadoDe(id), await pedirNueva(u.cliente!, id)]).toEqual([null, '22023'])
    }
  })

  it('el equipo que ve solicitudes sabe cuáles son, sin montos ni fechas; nadie más', async () => {
    const [vigente, vencida, pedida] = [await cotizada(), await cotizada(), await cotizada()]
    await vence(vencida.cotizacion, -1)
    await vence(pedida.cotizacion, -1)
    await pedirNueva(u.cliente!, pedida.id)
    for (const [quien, yo] of Object.entries(u)) {
      if (!['direccion', 'compras', 'comercial', 'administracion', 'admin_app'].includes(quien)) {
        expect(await codigo(llamar(yo, 'cotizaciones_por_renovar')), quien).toBe('42501')
        continue
      }
      const lista = await llamar<{ solicitud_id: string; estado: string }[]>(yo, 'cotizaciones_por_renovar')
      expect(lista, quien).toContainEqual({ solicitud_id: vencida.id, estado: 'vencida' })
      expect(lista, quien).toContainEqual({ solicitud_id: pedida.id, estado: 'nueva_pedida' })
      expect(lista.map((x) => x.solicitud_id), quien).not.toContain(vigente.id)
      for (const x of lista) expect(Object.keys(x).sort(), quien).toEqual(['estado', 'solicitud_id'])
    }
    expect(await codigo(base.comoAnon((tx) => tx.query('select public.cotizaciones_por_renovar()')))).toBe('42501')
  })
})
