// @vitest-environment node
/**
 * Solicitudes y cotizaciones de clientes (0040, RF-POR-06 a RF-POR-08 y RF-ADM-03): quién las ve, quién lee
 * montos, qué puede pedir un cliente y quién mueve cada estado. Todo inventado.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { crearBaseDePrueba, type BaseDePrueba, type CodigoCentro, type RolApp } from './harness'

const AVISO = 'Aviso de privacidad inventado para pruebas. '.repeat(6)
const u: Record<string, string> = {}
let base: BaseDePrueba
let org = ''
let otra = ''
let granja = ''
let granjaAjena = ''
const producto = { cajas: '', bebedero: '', apagado: '', deEmpresa: '' }

const consultar = async <T>(yo: string, sql: string, params: unknown[] = []): Promise<T[]> => (await base.comoUsuario(yo, (tx) => tx.query<T>(sql, params))).rows
const llamar = async <T>(yo: string, funcion: string, ...params: unknown[]): Promise<T> =>
  (await consultar<{ r: T }>(yo, `select public.${funcion}(${params.map((_, i) => `$${i + 1}`).join(', ')}) as r`, params))[0]!.r
const codigo = (accion: Promise<unknown>): Promise<string> => accion.then(() => 'ok', (error: { code?: string }) => error.code ?? String(error))
const estado = async (id: string) => (await base.db.query<{ estado: string }>('select estado from public.solicitudes where id = $1', [id])).rows[0]?.estado

const pedido = (cambios: Record<string, unknown> = {}) => ({ id: randomUUID(), organizacion_id: org, granja_id: granja, lineas: [{ producto_id: producto.cajas, cantidad: 2 }], ...cambios })
const crear = (yo: string, p: Record<string, unknown>) => llamar<{ id: string; folio: string }>(yo, 'portal_crear_solicitud', JSON.stringify(p))
const nueva = async (cambios: Record<string, unknown> = {}) => (await crear(u.cliente!, pedido(cambios))).id
const CONCEPTO = { descripcion: 'Cajas (inventado)', cantidad: 2, unidad: 'caja', importe: 3 }
const cotizar = (yo: string, solicitud: string, cambios: Record<string, unknown> = {}) =>
  llamar<{ id: string; numero: string }>(yo, 'enviar_cotizacion', JSON.stringify({ id: randomUUID(), solicitud_id: solicitud, conceptos: [CONCEPTO], total: 3, vigente_hasta: '2099-01-01', nota_interna: 'NOTA_INTERNA', ...cambios }))
const cotizada = async (cambios: Record<string, unknown> = {}) => {
  const solicitud = await nueva(cambios)
  return { solicitud, cotizacion: (await cotizar(u.administracion!, solicitud)).id }
}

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
    ['administracion_ver', 'administracion', 'VER'],
    ['direccion_ver', 'direccion', 'VER'],
    ['responsable_col', 'responsable_centro', 'COL'],
    ['logistica_col', 'logistica', 'COL'],
  ]
  for (const [nombre, rol, centro] of personas) u[nombre] = await base.crearUsuarioDePrueba(`${nombre}@ejemplo.test`, rol, centro)

  const version = await llamar<number>(u.direccion!, 'publicar_aviso_privacidad', AVISO)
  await llamar(u.direccion!, 'cambiar_portal', true)
  const alta = async (nombre: string) => {
    const id = (await consultar<{ id: string }>(u.comercial!, `insert into public.organizaciones (nombre, tipo) values ($1, 'productor') returning id`, [nombre]))[0]!.id
    const suya = await consultar<{ id: string }>(
      u.comercial!,
      `insert into public.granjas_cliente (organizacion_id, nombre, paquete, centro_id) values ($1, $2, 'autoconsumo', $3) returning id`,
      [id, `Granja de ${nombre}`, await base.idCentro('VER')],
    )
    await llamar(u.direccion!, 'abrir_cliente', id, true, null)
    return [id, suya[0]!.id] as const
  }
  ;[org, granja] = await alta('Productor Inventado')
  ;[otra, granjaAjena] = await alta('Otro Productor Inventado')
  for (const [nombre, rol, organizacionId] of [
    ['cliente', 'cliente_admin', org],
    ['usuario', 'cliente_usuario', org],
    ['ajeno', 'cliente_admin', otra],
  ] as const) {
    u[nombre] = await base.crearUsuarioDePrueba(`${nombre}@ejemplo.test`, rol, null, { organizacionId })
    await llamar(u[nombre], 'portal_aceptar_aviso', version)
  }

  const enCatalogo = async (nombre: string, visible: string[], vende: boolean, activo: boolean) =>
    (
      await consultar<{ id: string }>(
        u.comercial!,
        `insert into public.productos_catalogo (nombre, categoria, unidad, visible_para, vende_murlota, proveedor_recomendado, activo) values ($1, 'equipo', 'caja', $2, $3, 'Proveedor Inventado', $4) returning id`,
        [nombre, visible, vende, activo],
      )
    )[0]!.id
  producto.cajas = await enCatalogo('Cajas (inventado)', ['productor'], true, true)
  producto.bebedero = await enCatalogo('Bebedero (inventado)', ['productor', 'empresa'], false, true)
  producto.apagado = await enCatalogo('Apagado (inventado)', ['productor'], true, false)
  producto.deEmpresa = await enCatalogo('De empresa (inventado)', ['empresa'], true, true)
}, 120_000)
afterAll(() => base?.cerrar())

describe('quién ve y quién escribe en las tablas', () => {
  it('solicitudes, catálogo y montos: cada rol lee solo lo que le toca', async () => {
    const { solicitud } = await cotizada()
    const sinGranja = await nueva({ granja_id: null })
    const ven: Record<string, string[]> = { solicitudes: [], sinGranja: [], catalogo: [], montos: [], auditoria: [] }
    for (const [quien, yo] of Object.entries(u)) {
      const [r] = await consultar<Record<string, number>>(
        yo,
        `select (select count(*)::int from public.solicitudes where id = $1) as solicitudes,
                (select count(*)::int from public.lineas_solicitud where solicitud_id = $1) as lineas,
                (select count(*)::int from public.solicitudes where id = $2) as "sinGranja",
                (select count(*)::int from public.productos_catalogo) as catalogo,
                (select count(*)::int from finanzas.cotizaciones) as montos,
                (select count(*)::int from public.auditoria where tabla = 'finanzas.cotizaciones') as auditoria`,
        [solicitud, sinGranja],
      )
      expect(r!.lineas, quien).toBe(r!.solicitudes)
      for (const que of Object.keys(ven)) if (r![que]) ven[que]!.push(quien)
    }
    const deRed = ['direccion', 'compras', 'comercial', 'administracion', 'admin_app']
    expect(ven).toEqual({
      solicitudes: [...deRed, 'responsable', 'logistica'],
      sinGranja: deRed,
      catalogo: ['direccion', 'mvz', ...deRed.slice(1)],
      montos: ['direccion', 'administracion'],
      auditoria: ['direccion'],
    })
  })

  it('el catálogo lo escriben Comercial y Administrador de la app; lo demás, nadie directo', async () => {
    const { solicitud } = await cotizada()
    for (const [quien, yo] of Object.entries(u)) {
      const puede = quien === 'comercial' || quien === 'admin_app'
      expect(await codigo(consultar(yo, `insert into public.productos_catalogo (nombre, categoria, unidad) values ('Nuevo (inventado)', 'equipo', 'pieza')`)), quien).toBe(puede ? 'ok' : '42501')
      expect(await consultar(yo, `update public.productos_catalogo set unidad = 'caja' where id = $1 returning id`, [producto.cajas]), quien).toHaveLength(puede ? 1 : 0)
      for (const sql of [
        `update public.solicitudes set estado = 'confirmada' where id = '${solicitud}'`,
        `insert into public.solicitudes (id, organizacion_id) values (gen_random_uuid(), '${org}')`,
        `update public.lineas_solicitud set cantidad = 1 where solicitud_id = '${solicitud}'`,
        `insert into public.lineas_solicitud (solicitud_id, producto_id, nombre, cantidad, unidad, vende_murlota) values ('${solicitud}', '${producto.bebedero}', 'x', 1, 'x', true)`,
        `update finanzas.cotizaciones set total = 1 where solicitud_id = '${solicitud}'`,
        `insert into finanzas.cotizaciones (id, solicitud_id, conceptos, total, vigente_hasta) values (gen_random_uuid(), '${solicitud}', '[]', 1, '2099-01-01')`,
        `delete from public.productos_catalogo where id = '${producto.bebedero}'`,
        `delete from public.solicitudes where id = '${solicitud}'`,
        `delete from finanzas.cotizaciones where solicitud_id = '${solicitud}'`,
      ]) expect(await codigo(consultar(yo, sql)), `${quien}: ${sql}`).toBe('42501')
    }
  })

  it('las funciones que tocan cotizaciones son estas; solo portal_cotizacion contesta montos', async () => {
    const { rows } = await base.db.query<{ f: string }>(
      `select proname as f from pg_proc where pronamespace in ('public'::regnamespace, 'finanzas'::regnamespace) and prosrc ~ 'finanzas\\.cotizaciones' order by 1`,
    )
    // portal_avisos solo dice que hay una cotización (permisos.portalAvisos.test.ts); estado_de_cotizacion, si sigue vigente.
    expect(rows.map((r) => r.f)).toEqual(['enviar_cotizacion', 'estado_de_cotizacion', 'portal_aceptar_cotizacion', 'portal_avisos', 'portal_cotizacion', 'retirar_cotizacion'])
    const { rows: vistas } = await base.db.query(`select 1 from pg_views where schemaname in ('public', 'finanzas') and definition like '%cotizaciones%'`)
    expect(vistas).toEqual([])
    expect(await codigo(base.comoServicio((tx) => tx.query('select total from finanzas.cotizaciones')))).toBe('42501')
  })
})

describe('lo que pide el cliente', () => {
  it('ve los activos de su tipo; el proveedor, solo si Murlota no lo vende', async () => {
    const comunes = { categoria: 'equipo', unidad: 'caja' }
    expect(await llamar(u.usuario!, 'portal_catalogo', org)).toEqual([
      { id: producto.bebedero, nombre: 'Bebedero (inventado)', ...comunes, vende_murlota: false, proveedor_recomendado: 'Proveedor Inventado' },
      { id: producto.cajas, nombre: 'Cajas (inventado)', ...comunes, vende_murlota: true, proveedor_recomendado: null },
    ])
  })

  it('nombre y unidad salen del catálogo, y la respuesta no trae montos ni notas del equipo', async () => {
    const p = pedido({
      fecha_deseada: '2099-01-02',
      lugar_entrega: ' Bodega (inventado) ',
      notas: 'Por la mañana (inventado)',
      lineas: [
        { producto_id: producto.cajas, cantidad: 2, nombre: 'Otro nombre', unidad: 'tonelada' },
        { producto_id: producto.bebedero, cantidad: 1, vende_murlota: true },
      ],
    })
    const { id, folio } = await crear(u.cliente!, p)
    expect({ id, folio }).toEqual({ id: p.id, folio: `S-${p.id.slice(0, 8).toUpperCase()}` })
    await cotizar(u.administracion!, id)
    const resumen = {
      id, folio, estado: 'cotizada', fecha_deseada: '2099-01-02', fecha_programada: null, creada_en: expect.any(String), medio: null, cotizacion: 'vigente',
      productos: ['Bebedero (inventado)', 'Cajas (inventado)'],
    }
    const lista = await llamar<{ id: string }[]>(u.usuario!, 'portal_solicitudes', org)
    expect(lista.find((s) => s.id === id)).toEqual(resumen)
    expect(await llamar(u.usuario!, 'portal_solicitud', id)).toEqual({
      ...resumen,
      granja: 'Granja de Productor Inventado',
      lugar_entrega: 'Bodega (inventado)',
      notas: 'Por la mañana (inventado)',
      se_puede_cancelar: true,
      lineas: [
        { nombre: 'Bebedero (inventado)', cantidad: 1, unidad: 'caja', vende_murlota: false, proveedor_recomendado: 'Proveedor Inventado' },
        { nombre: 'Cajas (inventado)', cantidad: 2, unidad: 'caja', vende_murlota: true, proveedor_recomendado: null },
      ],
    })
  })

  it('una solicitud sin granja lo dice con un nulo', async () => {
    expect(await llamar(u.usuario!, 'portal_solicitud', await nueva({ granja_id: null }))).toMatchObject({ granja: null })
  })

  it('rechaza productos que no puede ver, granjas de otra organización y pedidos sin algo que venda Murlota', async () => {
    const linea = (producto_id: string, cantidad: unknown = 1) => ({ producto_id, cantidad })
    const casos: [string, Record<string, unknown>, string][] = [
      ['apagado', { lineas: [linea(producto.cajas), linea(producto.apagado)] }, '22023'],
      ['de otro tipo', { lineas: [linea(producto.cajas), linea(producto.deEmpresa)] }, '22023'],
      ['que no existe', { lineas: [linea(producto.cajas), linea(randomUUID())] }, '22023'],
      ['repetido', { lineas: [linea(producto.cajas), linea(producto.cajas)] }, '22023'],
      ['ninguno de Murlota', { lineas: [linea(producto.bebedero)] }, '22023'],
      ['sin productos', { lineas: [] }, '22023'],
      ['sin lista', { lineas: null }, '22023'],
      ['más de 30', { lineas: Array.from({ length: 31 }, () => linea(randomUUID())) }, '22023'],
      ['cantidad cero', { lineas: [linea(producto.cajas, 0)] }, '23514'],
      ['cantidad NaN', { lineas: [linea(producto.cajas, 'NaN')] }, '23514'],
      ['granja ajena', { granja_id: granjaAjena }, '42501'],
      ['granja que no existe', { granja_id: randomUUID() }, '42501'],
      ['otra organización', { organizacion_id: otra, granja_id: granjaAjena }, '42501'],
      ['notas largas', { notas: 'a'.repeat(2001) }, '23514'],
      ['lugar largo', { lugar_entrega: 'a'.repeat(201) }, '23514'],
    ]
    for (const [caso, cambios, esperado] of casos) {
      const p = pedido(cambios)
      expect(await codigo(crear(u.cliente!, p)), caso).toBe(esperado)
      expect(await estado(p.id as string), caso).toBeUndefined()
    }
  })

  it('reenviar no duplica ni cambia, aunque el producto ya no esté; el id de otra persona se rechaza', async () => {
    const p = pedido()
    const primera = await crear(u.cliente!, p)
    await base.db.query('update public.productos_catalogo set activo = false where id = $1', [producto.cajas])
    try {
      expect(await crear(u.cliente!, { ...p, notas: 'Otra cosa' })).toEqual(primera)
    } finally {
      await base.db.query('update public.productos_catalogo set activo = true where id = $1', [producto.cajas])
    }
    expect((await base.db.query('select s.notas_cliente, l.cantidad::int from public.solicitudes s join public.lineas_solicitud l on l.solicitud_id = s.id where s.id = $1', [p.id])).rows).toEqual([
      { notas_cliente: null, cantidad: 2 },
    ])
    expect(await codigo(crear(u.usuario!, p))).toBe('42501')
    expect(await codigo(crear(u.ajeno!, { ...p, organizacion_id: otra, granja_id: granjaAjena }))).toBe('42501')
    // Otro id con el mismo principio choca en el folio: la app crea otro.
    expect(await codigo(crear(u.cliente!, pedido({ id: `${p.id.slice(0, 8)}-0000-4000-8000-000000000000` })))).toBe('23505')
  })
})

describe('cotización', () => {
  it('la ve y la acepta solo el administrador de esa organización, sin la nota interna', async () => {
    const { solicitud, cotizacion } = await cotizada()
    expect(await llamar(u.cliente!, 'portal_cotizacion', solicitud)).toEqual({
      id: cotizacion, numero: `C-${cotizacion.slice(0, 8).toUpperCase()}`, conceptos: [CONCEPTO], total: 3, vigente_hasta: '2099-01-01', aceptada_en: null,
    })
    for (const [quien, yo] of Object.entries(u).filter(([q]) => q !== 'cliente')) {
      expect(await codigo(llamar(yo, 'portal_cotizacion', solicitud)), quien).toBe('42501')
      expect(await codigo(llamar(yo, 'portal_aceptar_cotizacion', cotizacion)), quien).toBe('42501')
    }
    expect(await estado(solicitud)).toBe('cotizada')
    expect(await llamar(u.cliente!, 'portal_cotizacion', await nueva())).toBeNull()
  })

  it('aceptar confirma la solicitud una sola vez y ya no se retira ni se cancela', async () => {
    const { solicitud, cotizacion } = await cotizada()
    const fila = async () => (await base.db.query('select aceptada_por, aceptada_en, actualizado_en from finanzas.cotizaciones where id = $1', [cotizacion])).rows[0]
    await llamar(u.cliente!, 'portal_aceptar_cotizacion', cotizacion)
    const primera = await fila()
    expect(primera).toMatchObject({ aceptada_por: u.cliente })
    await llamar(u.cliente!, 'portal_aceptar_cotizacion', cotizacion)
    expect(await fila()).toEqual(primera)
    expect(await codigo(llamar(u.administracion!, 'retirar_cotizacion', cotizacion))).toBe('22023')
    expect(await codigo(llamar(u.cliente!, 'portal_cancelar_solicitud', solicitud))).toBe('22023')
    expect(await estado(solicitud)).toBe('confirmada')
  })

  it('no se acepta una retirada, una vencida ni la de una solicitud cancelada', async () => {
    const retirada = await cotizada()
    await llamar(u.administracion!, 'retirar_cotizacion', retirada.cotizacion)
    expect(await estado(retirada.solicitud)).toBe('recibida')
    expect(await llamar(u.cliente!, 'portal_cotizacion', retirada.solicitud)).toBeNull()
    // Corregir es enviar otra: la anterior sigue sin poder aceptarse.
    await cotizar(u.administracion!, retirada.solicitud)
    const vencida = await cotizada()
    await base.db.query('update finanzas.cotizaciones set vigente_hasta = public.hoy_mx() - 1 where id = $1', [vencida.cotizacion])
    const cancelada = await cotizada()
    await llamar(u.cliente!, 'portal_cancelar_solicitud', cancelada.solicitud)
    for (const { cotizacion } of [retirada, vencida, cancelada]) expect(await codigo(llamar(u.cliente!, 'portal_aceptar_cotizacion', cotizacion))).toBe('22023')
    expect([await estado(retirada.solicitud), await estado(vencida.solicitud), await estado(cancelada.solicitud)]).toEqual(['cotizada', 'cotizada', 'cancelada'])
    // Retirar la de una cancelada no la revive.
    await llamar(u.administracion!, 'retirar_cotizacion', cancelada.cotizacion)
    expect(await estado(cancelada.solicitud)).toBe('cancelada')
  })

  it('la envía y la retira solo Administración de red; una a la vez y con forma cerrada', async () => {
    const solicitud = await nueva()
    for (const [quien, yo] of Object.entries(u).filter(([q]) => q !== 'administracion')) expect(await codigo(cotizar(yo, solicitud)), quien).toBe('42501')
    const malas: [Record<string, unknown>, string][] = [
      [{ conceptos: [{ ...CONCEPTO, nota: 'NOTA_INTERNA' }] }, '23514'],
      [{ conceptos: [{ ...CONCEPTO, importe: '3' }] }, '23514'],
      [{ conceptos: [{ ...CONCEPTO, cantidad: 0 }] }, '23514'],
      [{ conceptos: [{ descripcion: 'Sin importe', cantidad: 1, unidad: 'caja' }] }, '23514'],
      [{ conceptos: [] }, '23514'],
      [{ conceptos: ['NOTA_INTERNA'] }, '23514'],
      [{ total: 0 }, '23514'],
      [{ vigente_hasta: '2020-01-01' }, '22023'],
    ]
    for (const [cambios, esperado] of malas) expect(await codigo(cotizar(u.administracion!, solicitud, cambios)), JSON.stringify(cambios)).toBe(esperado)
    expect(await estado(solicitud)).toBe('recibida')

    const id = randomUUID()
    const primera = await cotizar(u.administracion!, solicitud, { id })
    expect(await cotizar(u.administracion!, solicitud, { id, total: 2 })).toEqual(primera)
    expect((await base.db.query('select total::int from finanzas.cotizaciones where solicitud_id = $1', [solicitud])).rows).toEqual([{ total: 3 }])
    expect(await codigo(cotizar(u.administracion!, solicitud))).toBe('22023')
    expect(await codigo(cotizar(u.administracion!, await nueva(), { id }))).toBe('42501')
    for (const [quien, yo] of Object.entries(u).filter(([q]) => q !== 'administracion')) expect(await codigo(llamar(yo, 'retirar_cotizacion', id)), quien).toBe('42501')
  })
})

describe('avanzar una solicitud', () => {
  const avanzar = (yo: string, id: string, a: string, fecha: string | null = null) => codigo(llamar(yo, 'avanzar_solicitud', id, a, fecha))

  it('Comercial, Compras y logística de su centro; sin granja, solo Comercial y Compras', async () => {
    const pueden = async (cambios: Record<string, unknown>) => {
      const quienes: string[] = []
      for (const [quien, yo] of Object.entries(u)) {
        const r = await avanzar(yo, await nueva(cambios), 'cancelada')
        if (r === 'ok') quienes.push(quien)
        else expect(r, quien).toBe('42501')
      }
      return quienes
    }
    expect(await pueden({})).toEqual(['compras', 'comercial', 'logistica'])
    expect(await pueden({ granja_id: null })).toEqual(['compras', 'comercial'])
    expect(await avanzar(u.comercial!, randomUUID(), 'cancelada')).toBe('42501')
  })

  it('no se salta la aceptación, y lo entregado o cancelado ya no cambia', async () => {
    const yo = u.logistica!
    const { solicitud, cotizacion } = await cotizada()
    for (const a of ['programada', 'entregada', 'confirmada', 'recibida', 'cotizada', 'otra']) expect(await avanzar(yo, solicitud, a, '2099-01-03'), a).toBe('22023')
    await llamar(u.cliente!, 'portal_aceptar_cotizacion', cotizacion)
    expect([await avanzar(yo, solicitud, 'programada'), await avanzar(yo, solicitud, 'entregada')]).toEqual(['22023', '22023'])
    expect([await avanzar(yo, solicitud, 'programada', '2099-01-03'), await avanzar(yo, solicitud, 'programada', '2099-01-04')]).toEqual(['ok', 'ok'])
    expect(await llamar(u.cliente!, 'portal_solicitud', solicitud)).toMatchObject({ estado: 'programada', fecha_programada: '2099-01-04', se_puede_cancelar: false })
    expect([await avanzar(yo, solicitud, 'entregada'), await avanzar(yo, solicitud, 'entregada')]).toEqual(['ok', 'ok'])
    expect([await avanzar(yo, solicitud, 'cancelada'), await avanzar(yo, solicitud, 'programada', '2099-01-05')]).toEqual(['22023', '22023'])

    const cancelada = await nueva()
    await llamar(u.cliente!, 'portal_cancelar_solicitud', cancelada)
    expect([await avanzar(yo, cancelada, 'cancelada'), await avanzar(yo, cancelada, 'programada', '2099-01-05')]).toEqual(['ok', '22023'])
    expect(await codigo(cotizar(u.administracion!, cancelada))).toBe('22023')
  })
})
