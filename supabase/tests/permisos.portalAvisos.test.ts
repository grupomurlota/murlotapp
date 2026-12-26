// @vitest-environment node
/**
 * Avisos de los clientes en el portal (`portal_avisos` y `portal_marcar_avisos_vistos`, 0045; RF-AVI-01): qué sale,
 * a quién, a dónde lleva, qué no sale nunca y hasta dónde llega la marca de visto. Todo inventado.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { crearBaseDePrueba, type BaseDePrueba, type RolApp } from './harness'

interface AvisoSql { id: string; tipo: string; titulo: string; detalle: string; fecha: string; ruta: string }
interface Bandeja { calculado_en: string; visto_hasta: string | null; faltaron: string[]; avisos: AvisoSql[] }

/** Va en todo lo que un aviso no debe decir. */
const SECRETO = 'NO_DEBE_SALIR'
const CANTIDAD = 4321
const IMPORTE = 8765
const PROMETE = /orgánico|rentab|garantiz|financiamiento/i

let base: BaseDePrueba
const org: Record<'productor' | 'empresa' | 'gobierno', string> = { productor: '', empresa: '', gobierno: '' }
const u: Record<string, string> = {}
let granja = ''
let producto = ''
let programa = ''
let hoy = ''

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const dia = (n: number) => new Date(Date.parse(hoy) + n * 86_400_000).toISOString().slice(0, 10)
const corta = (fecha: string) => `${Number(fecha.slice(8))} ${MESES[Number(fecha.slice(5, 7)) - 1]}`
const folio = (letra: string, id: string) => `${letra}-${id.slice(0, 8).toUpperCase()}`

const consultar = async <T>(yo: string, sql: string, params: unknown[] = []): Promise<T[]> => (await base.comoUsuario(yo, (tx) => tx.query<T>(sql, params))).rows
const llamar = async <T = unknown>(yo: string, funcion: string, ...params: unknown[]): Promise<T> =>
  (await consultar<{ r: T }>(yo, `select public.${funcion}(${params.map((_, i) => `$${i + 1}`).join(', ')}) as r`, params))[0]!.r
const codigo = (accion: Promise<unknown>): Promise<string> => accion.then(() => 'ok', (error: { code?: string }) => error.code ?? String(error))
const bandeja = (yo: string, de: string) => llamar<Bandeja>(yo, 'portal_avisos', de)
const avisos = async (yo: string, de: string) => (await bandeja(yo, de)).avisos
/** Lo que se lee de cada aviso. */
const leidos = async (yo: string, de: string) => (await avisos(yo, de)).map(({ id, tipo, titulo, detalle, ruta }) => ({ id, tipo, titulo, detalle, ruta }))
/** Cambia filas sin que los disparadores toquen sus fechas. */
const mover = (sql: string) => base.db.exec(`set session_replication_role = replica; ${sql}; set session_replication_role = origin;`)
const pausa = () => new Promise((listo) => setTimeout(listo, 5))

const abrirCaso = async () => {
  const id = randomUUID()
  await llamar(u.usuario!, 'portal_abrir_incidencia', JSON.stringify({ id, organizacion_id: org.productor, granja_id: granja, categoria: 'sanitaria', urgencia: 'normal', mensaje_id: randomUUID(), texto: SECRETO, fotos: [] }))
  return id
}
const contestar = (caso: string) => llamar(u.mvz!, 'responder_incidencia', JSON.stringify({ id: randomUUID(), incidencia_id: caso, texto: SECRETO, fotos: [] }))
const pedir = async () => {
  const id = randomUUID()
  await llamar(u.usuario!, 'portal_crear_solicitud', JSON.stringify({ id, organizacion_id: org.productor, granja_id: granja, notas: SECRETO, lineas: [{ producto_id: producto, cantidad: CANTIDAD }] }))
  return id
}
const cotizar = async (solicitud_id: string) => {
  const id = randomUUID()
  await llamar(u.administracion!, 'enviar_cotizacion', JSON.stringify({
    id, solicitud_id, conceptos: [{ descripcion: SECRETO, cantidad: CANTIDAD, unidad: 'caja', importe: IMPORTE }], total: IMPORTE, vigente_hasta: '2099-01-01', nota_interna: SECRETO,
  }))
  return id
}
const avanzar = (id: string, ...a: [string, string?]) => llamar(u.comercial!, 'avanzar_solicitud', id, ...a)
const nuevoPedido = async () => {
  const id = randomUUID()
  await llamar(u.comercial!, 'guardar_pedido', JSON.stringify({
    id, organizacion_id: org.empresa, nombre: 'Comedor Inventado', centro_id: null, frecuencia: 'semanal', dias: [1, 2, 3, 4, 5, 6, 7], inicio: dia(-5), fin: null,
    estado: 'activo', lugar_entrega: SECRETO, indicaciones: SECRETO, lineas: [{ producto_id: producto, cantidad: CANTIDAD }],
  }))
  return id
}
const entregar = async (pedido_id: string, cambios: Record<string, unknown>) =>
  (await llamar<{ id: string }>(u.comercial!, 'registrar_entrega', JSON.stringify({
    id: randomUUID(), pedido_id, fecha: hoy, estado: 'entregada', lineas: [{ nombre: SECRETO, cantidad: CANTIDAD, unidad: 'caja' }], nota_cliente: SECRETO, nota_interna: SECRETO,
    fotos: [], origenes: [{ productor: SECRETO, comunidad: SECRETO }], ...cambios,
  }))).id
const documento = async (cambios: { titulo: string; audiencia?: string; version?: number; publicado?: boolean; retirado?: boolean }) =>
  (await base.db.query<{ id: string }>(
    `insert into public.documentos_biblioteca (titulo, tipo, audiencia, texto, version, publicado_en, retirado_en)
     values ($1, 'faq', array[$2], $3, $4, case when $5 then now() end, case when $6 then now() end) returning id`,
    [cambios.titulo, cambios.audiencia ?? 'productor', SECRETO, cambios.version ?? 1, cambios.publicado ?? true, cambios.retirado ?? false],
  )).rows[0]!.id
const deProgramaNuevo = async (titulo: string, publicado: boolean, retirado = false) => {
  const id = randomUUID()
  await base.db.query(
    `insert into public.documentos_programa (id, programa_id, titulo, tipo, archivo, publicado_en, retirado_en)
     values ($1::uuid, $2::uuid, $3, 'informe', $2::text || '/' || $1::text || '/1.pdf', case when $4 then now() end, case when $5 then now() end)`,
    [id, programa, titulo, publicado, retirado],
  )
  return id
}

beforeAll(async () => {
  base = await crearBaseDePrueba()
  hoy = (await base.db.query<{ h: string }>('select public.hoy_mx()::text as h')).rows[0]!.h
  for (const rol of ['direccion', 'mvz', 'comercial', 'administracion'] as const) u[rol] = await base.crearUsuarioDePrueba(`${rol}@ejemplo.test`, rol, null, { nombre: SECRETO })
  const version = await llamar<number>(u.direccion!, 'publicar_aviso_privacidad', 'Aviso de privacidad inventado para pruebas. '.repeat(6))
  await llamar(u.direccion!, 'cambiar_portal', true)
  for (const tipo of ['productor', 'empresa', 'gobierno'] as const) {
    org[tipo] = (await base.db.query<{ id: string }>('insert into public.organizaciones (nombre, tipo) values ($1, $2) returning id', [`${tipo} Inventado`, tipo])).rows[0]!.id
    await llamar(u.direccion!, 'abrir_cliente', org[tipo], true, null)
  }
  const personas: [string, RolApp, keyof typeof org][] = [
    ['admin', 'cliente_admin', 'productor'],
    ['usuario', 'cliente_usuario', 'productor'],
    ['deEmpresa', 'cliente_usuario', 'empresa'],
    ['deGobierno', 'cliente_usuario', 'gobierno'],
  ]
  for (const [nombre, rol, de] of personas) {
    u[nombre] = await base.crearUsuarioDePrueba(`${nombre}@ejemplo.test`, rol, null, { organizacionId: org[de] })
    // Quien administra la del productor también entra a la de la empresa.
    if (nombre === 'admin') await base.agregarMembresia(u[nombre], 'cliente_usuario', null, { organizacionId: org.empresa })
    await llamar(u[nombre], 'portal_aceptar_aviso', version)
  }
  granja = (await base.db.query<{ id: string }>(`insert into public.granjas_cliente (organizacion_id, nombre, paquete) values ($1, 'Los Pinos Inventados', 'autoconsumo') returning id`, [org.productor])).rows[0]!.id
  producto = (await base.db.query<{ id: string }>(
    `insert into public.productos_catalogo (nombre, categoria, unidad, visible_para, activo) values ('Huevo ${SECRETO}', 'huevo', 'caja', '{productor}', true) returning id`,
  )).rows[0]!.id
  programa = (await base.db.query<{ id: string }>(`insert into public.programas (organizacion_id, nombre, inicio) values ($1, 'Programa Inventado', public.hoy_mx()) returning id`, [org.gobierno])).rows[0]!.id
}, 120_000)
afterAll(() => base?.cerrar())
beforeEach(() =>
  mover(
    ['notas_incidencia', 'mensajes_incidencia', 'incidencias_cliente', 'lineas_solicitud', 'solicitudes', 'origenes_entrega', 'entregas_pedido', 'lineas_pedido',
      'pedidos_huevo', 'documentos_biblioteca', 'documentos_programa', 'seguimientos_granja', 'avisos_portal_vistos'].map((t) => `delete from public.${t}`).join('; ') + '; delete from finanzas.cotizaciones',
  ),
)

describe('qué avisa', () => {
  it('un caso: un solo renglón con lo último que hizo el equipo; lo que escribe el cliente no avisa', async () => {
    const id = await abrirCaso()
    expect(await avisos(u.usuario!, org.productor)).toEqual([])
    await llamar(u.mvz!, 'responder_incidencia', JSON.stringify({ id: randomUUID(), incidencia_id: id, texto: SECRETO, fotos: [] }))
    const renglon = { id: `caso:${id}`, tipo: 'caso', titulo: `Le respondimos en su caso ${folio('I', id)}`, detalle: 'Ábralo para ver la conversación.', ruta: `/portal/incidencias/${id}` }
    expect(await leidos(u.usuario!, org.productor)).toEqual([renglon])
    const primera = (await avisos(u.usuario!, org.productor))[0]!.fecha
    await pausa()
    await contestar(id)
    const segunda = await avisos(u.usuario!, org.productor)
    expect(segunda).toHaveLength(1)
    expect(Date.parse(segunda[0]!.fecha)).toBeGreaterThan(Date.parse(primera))
    await base.db.query('insert into public.notas_incidencia (incidencia_id, texto) values ($1, $2)', [id, SECRETO])
    expect(await avisos(u.usuario!, org.productor)).toEqual(segunda)
    await pausa()
    await llamar(u.mvz!, 'atender_incidencia', JSON.stringify({ incidencia_id: id, estado: 'resuelta' }))
    expect(await leidos(u.usuario!, org.productor)).toEqual([{ ...renglon, titulo: `Resolvimos su caso ${folio('I', id)}` }])
    await llamar(u.usuario!, 'portal_cerrar_incidencia', id, 5)
    expect(await leidos(u.usuario!, org.productor)).toEqual([{ ...renglon, titulo: `Resolvimos su caso ${folio('I', id)}` }])
  })

  it('la cotización lista, solo a cliente_admin y mientras no se retire', async () => {
    const id = await pedir()
    expect(await avisos(u.admin!, org.productor)).toEqual([])
    const cotizacion = await cotizar(id)
    expect(await avisos(u.usuario!, org.productor)).toEqual([])
    expect(await leidos(u.admin!, org.productor)).toEqual([
      { id: `solicitud:${id}:cotizada`, tipo: 'solicitud', titulo: `Su cotización de la solicitud ${folio('S', id)} está lista`, detalle: 'Ábrala para revisarla.', ruta: `/portal/solicitudes/${id}` },
    ])
    await llamar(u.administracion!, 'retirar_cotizacion', cotizacion)
    expect(await avisos(u.admin!, org.productor)).toEqual([])
    await cotizar(id)
    expect(await avisos(u.admin!, org.productor)).toHaveLength(1)
  })

  it('lo que registró el equipo a petición del cliente, sin decir quién; en un caso, gana lo último', async () => {
    const [caso, solicitud] = [randomUUID(), randomUUID()]
    await llamar(u.mvz!, 'registrar_incidencia', JSON.stringify({ id: caso, organizacion_id: org.productor, categoria: 'sanitaria', medio: 'llamada', mensaje_id: randomUUID(), texto: SECRETO }))
    await pausa()
    await llamar(u.comercial!, 'registrar_solicitud', JSON.stringify({ id: solicitud, organizacion_id: org.productor, medio: 'correo', notas: SECRETO, lineas: [{ producto_id: producto, cantidad: CANTIDAD }] }))
    const deSolicitud = { id: `solicitud:${solicitud}:registrada`, tipo: 'solicitud', titulo: `Registramos la solicitud que nos hizo: ${folio('S', solicitud)}`, detalle: 'Ábrala para ver lo que anotamos.', ruta: `/portal/solicitudes/${solicitud}` }
    const deCaso = { id: `caso:${caso}`, tipo: 'caso', ruta: `/portal/incidencias/${caso}` }
    for (const yo of [u.usuario!, u.admin!])
      expect(await leidos(yo, org.productor)).toEqual([
        deSolicitud,
        { ...deCaso, titulo: `Registramos el problema que nos contó: caso ${folio('I', caso)}`, detalle: 'Ábralo para ver lo que anotamos. Si algo no es correcto, escríbanos ahí.' },
      ])
    await pausa()
    await contestar(caso)
    expect(await leidos(u.usuario!, org.productor)).toEqual([{ ...deCaso, titulo: `Le respondimos en su caso ${folio('I', caso)}`, detalle: 'Ábralo para ver la conversación.' }, deSolicitud])
  })

  it('la cotización que ya no está vigente toma el lugar de «está lista», solo para cliente_admin y hasta que pide otra', async () => {
    const id = await pedir()
    const cotizacion = await cotizar(id)
    await base.db.query('update finanzas.cotizaciones set vigente_hasta = public.hoy_mx() - 3 where id = $1', [cotizacion])
    const [aviso, ...demas] = await avisos(u.admin!, org.productor)
    expect(demas).toEqual([])
    expect(aviso).toMatchObject({
      id: `solicitud:${id}:vencida`, tipo: 'solicitud', titulo: `La cotización de su solicitud ${folio('S', id)} ya no está vigente`,
      detalle: 'Si todavía la necesita, pídanos una nueva desde la solicitud.', ruta: `/portal/solicitudes/${id}`,
    })
    // El primer día que ya no sirve, a las 0:00 de México.
    expect(Date.parse(aviso!.fecha)).toBe(Date.parse(`${dia(-2)}T00:00:00-06:00`))
    expect(await avisos(u.usuario!, org.productor)).toEqual([])
    await llamar(u.admin!, 'portal_pedir_cotizacion_nueva', id)
    expect(await avisos(u.admin!, org.productor)).toEqual([])
  })

  it('la solicitud programada, entregada y cancelada; la que canceló el cliente, no', async () => {
    const id = await pedir()
    await llamar(u.admin!, 'portal_aceptar_cotizacion', await cotizar(id))
    expect(await avisos(u.admin!, org.productor)).toEqual([])
    const comun = { tipo: 'solicitud', ruta: `/portal/solicitudes/${id}` }
    await avanzar(id, 'programada', '2099-01-03')
    expect(await leidos(u.usuario!, org.productor)).toEqual([{ ...comun, id: `solicitud:${id}:programada`, titulo: `Programamos la entrega de su solicitud ${folio('S', id)}`, detalle: 'Es para el 3 ene.' }])
    await avanzar(id, 'entregada')
    expect(await leidos(u.usuario!, org.productor)).toEqual([{ ...comun, id: `solicitud:${id}:entregada`, titulo: `Entregamos su solicitud ${folio('S', id)}`, detalle: 'Ábrala para ver qué incluyó.' }])

    const [delCliente, delEquipo] = [await pedir(), await pedir()]
    await mover(`delete from public.lineas_solicitud where solicitud_id = '${id}'; delete from finanzas.cotizaciones; delete from public.solicitudes where id = '${id}'`)
    await llamar(u.usuario!, 'portal_cancelar_solicitud', delCliente)
    await avanzar(delEquipo, 'cancelada')
    // Tampoco se la avisa a la otra persona de su organización.
    for (const yo of [u.usuario!, u.admin!])
      expect(await leidos(yo, org.productor)).toEqual([
        { tipo: 'solicitud', ruta: `/portal/solicitudes/${delEquipo}`, id: `solicitud:${delEquipo}:cancelada`, titulo: `Cancelamos su solicitud ${folio('S', delEquipo)}`, detalle: 'Si tiene dudas, escríbanos en Incidencias.' },
      ])
  })

  it('las entregas de un pedido: entregada, cancelada y cambiada de fecha', async () => {
    const pedido = await nuevoPedido()
    const [entregada, cancelada, movida] = [
      await entregar(pedido, { fecha: dia(-1), fecha_efectiva: dia(-1) }),
      await entregar(pedido, { fecha: dia(1), fecha_efectiva: dia(1), estado: 'cancelada' }),
      await entregar(pedido, { fecha: dia(2), fecha_efectiva: dia(4), estado: 'programada' }),
    ]
    // Guardada sin cambiar de fecha: no hay nada que avisar.
    await entregar(pedido, { fecha: dia(3), fecha_efectiva: dia(3), estado: 'programada' })
    const comun = { tipo: 'entrega', ruta: '/portal' }
    const esperados = [
      { ...comun, id: `entrega:${entregada}:entregada`, titulo: 'Entregamos su pedido de Comedor Inventado', detalle: `Fue el ${corta(dia(-1))}.` },
      { ...comun, id: `entrega:${cancelada}:cancelada`, titulo: 'No habrá entrega en Comedor Inventado', detalle: `Era la del ${corta(dia(1))}.` },
      { ...comun, id: `entrega:${movida}:programada`, titulo: 'Cambió la fecha de una entrega de Comedor Inventado', detalle: `Era el ${corta(dia(2))}. Será el ${corta(dia(4))}.` },
    ]
    const salen = await leidos(u.deEmpresa!, org.empresa)
    expect(salen).toHaveLength(3)
    expect(salen).toEqual(expect.arrayContaining(esperados))
    // Con el pedido en pausa, la movida ya no va a llegar.
    await base.db.query('update public.pedidos_huevo set sin_entregas = datemultirange(daterange(public.hoy_mx() + 1, null)) where id = $1', [pedido])
    expect((await avisos(u.deEmpresa!, org.empresa)).map((a) => a.id)).not.toContain(`entrega:${movida}:programada`)
  })

  it('la que vuelve a su fecha después de cancelarse o moverse también se avisa, como nueva', async () => {
    const pedido = await nuevoPedido()
    for (const [n, cambio] of [[1, { estado: 'cancelada' }], [2, { estado: 'programada', fecha_efectiva: dia(4) }]] as const) {
      const suya = { fecha: dia(n), fecha_efectiva: dia(n) }
      const id = await entregar(pedido, { ...suya, ...cambio })
      const primero = (await avisos(u.deEmpresa!, org.empresa)).find((a) => a.id.startsWith(`entrega:${id}:`))!
      await pausa()
      await entregar(pedido, { ...suya, estado: 'programada' })
      const suyos = (await avisos(u.deEmpresa!, org.empresa)).filter((a) => a.id.startsWith(`entrega:${id}:`))
      expect(suyos).toMatchObject([{ id: `entrega:${id}:programada`, tipo: 'entrega', titulo: 'Sí habrá entrega en Comedor Inventado', detalle: `Será el ${corta(dia(n))}.`, ruta: '/portal' }])
      expect(Date.parse(suyos[0]!.fecha)).toBeGreaterThan(Date.parse(primero.fecha))
    }
  })

  it('cambiarle otro dato no avisa «Sí habrá entrega» si nunca se canceló ni se movió, ni lo repite si ya se avisó', async () => {
    const pedido = await nuevoPedido()
    const suya = { fecha: dia(1), fecha_efectiva: dia(1), estado: 'programada' }
    await entregar(pedido, suya)
    await pausa()
    await entregar(pedido, { ...suya, nota_interna: 'Otra nota inventada' })
    expect(await avisos(u.deEmpresa!, org.empresa)).toEqual([])

    const regreso = { fecha: dia(2), fecha_efectiva: dia(2), estado: 'programada' }
    await entregar(pedido, { ...regreso, estado: 'cancelada' })
    await entregar(pedido, regreso)
    const avisado = await avisos(u.deEmpresa!, org.empresa)
    expect(avisado).toMatchObject([{ titulo: 'Sí habrá entrega en Comedor Inventado' }])
    await pausa()
    await entregar(pedido, { ...regreso, nota_interna: 'Otra nota inventada' })
    expect(await avisos(u.deEmpresa!, org.empresa)).toEqual(avisado)
  })

  it('los documentos publicados para su tipo; los de un programa, a su gobierno', async () => {
    const nuevo = await documento({ titulo: 'Manual inventado' })
    const corregido = await documento({ titulo: 'Guía inventada', version: 3 })
    await documento({ titulo: SECRETO, audiencia: 'empresa' })
    await documento({ titulo: SECRETO, publicado: false })
    await documento({ titulo: SECRETO, retirado: true })
    const salen = await leidos(u.usuario!, org.productor)
    expect(salen).toHaveLength(2)
    expect(salen).toEqual(expect.arrayContaining([
      { id: `documento:${nuevo}:1`, tipo: 'documento', titulo: 'Hay un documento nuevo', detalle: 'Manual inventado', ruta: '/portal/biblioteca' },
      { id: `documento:${corregido}:3`, tipo: 'documento', titulo: 'Actualizamos un documento', detalle: 'Guía inventada', ruta: '/portal/biblioteca' },
    ]))
    const informe = await deProgramaNuevo('Informe inventado', true)
    await deProgramaNuevo(SECRETO, false)
    await deProgramaNuevo(SECRETO, true, true)
    expect(await leidos(u.deGobierno!, org.gobierno)).toEqual([{ id: `documento:${informe}:1`, tipo: 'documento', titulo: 'Hay un documento nuevo', detalle: 'Informe inventado', ruta: '/portal' }])
  })

  it('las visitas y capacitaciones de sus granjas, sin lo que se anotó', async () => {
    const seguimiento = async (tipo: string, modalidad: string | null) =>
      (await base.db.query<{ id: string }>(
        `insert into public.seguimientos_granja (granja_id, tipo, fecha, modalidad, tema, aves_vivas, recomendaciones) values ($1, $2, $3, $4, $5, $6, $5) returning id`,
        [granja, tipo, dia(-2), modalidad, SECRETO, CANTIDAD],
      )).rows[0]!.id
    const [visita, capacitacion] = [await seguimiento('visita', 'presencial'), await seguimiento('capacitacion', null)]
    const comun = { tipo: 'seguimiento', detalle: `Del ${corta(dia(-2))}.`, ruta: '/portal' }
    const salen = await leidos(u.usuario!, org.productor)
    expect(salen).toHaveLength(2)
    expect(salen).toEqual(expect.arrayContaining([
      { ...comun, id: `seguimiento:${visita}`, titulo: 'Registramos una visita a Los Pinos Inventados' },
      { ...comun, id: `seguimiento:${capacitacion}`, titulo: 'Registramos una capacitación de Los Pinos Inventados' },
    ]))
  })
})

it('nunca salen textos, notas, productores, nombres del equipo, cantidades ni montos, ni promesas', async () => {
  const caso = await abrirCaso()
  await contestar(caso)
  await base.db.query('insert into public.notas_incidencia (incidencia_id, texto) values ($1, $2)', [caso, SECRETO])
  const id = await pedir()
  await cotizar(id)
  await entregar(await nuevoPedido(), {})
  await entregar(await nuevoPedido(), { estado: 'cancelada', origenes: [] })
  const todo = [await bandeja(u.admin!, org.productor), await bandeja(u.deEmpresa!, org.empresa)]
  expect(todo.map((b) => b.avisos.length)).toEqual([2, 2])
  const texto = JSON.stringify(todo.map((b) => b.avisos.map((a) => [a.titulo, a.detalle])))
  for (const prohibido of [SECRETO, String(CANTIDAD), String(IMPORTE)]) expect(texto).not.toContain(prohibido)
  expect(texto).not.toMatch(PROMETE)
  expect(Object.keys(todo[0]!.avisos[0]!).sort()).toEqual(['centro', 'centro_id', 'critico', 'detalle', 'fecha', 'id', 'ruta', 'tipo', 'titulo'])
  expect(todo[0]).toMatchObject({ faltaron: [], visto_hasta: null, calculado_en: expect.any(String) })
})

it('son los de los últimos 30 días, del más reciente al más viejo y 50 cuando mucho', async () => {
  const [viejo, justo, nuevo] = [await documento({ titulo: 'Viejo' }), await documento({ titulo: 'De hace 30 días' }), await documento({ titulo: 'Nuevo' })]
  const poner = (id: string, dias: number) =>
    mover(`update public.documentos_biblioteca set publicado_en = (public.hoy_mx() - ${dias})::timestamp at time zone 'America/Mexico_City' where id = '${id}'`)
  await poner(viejo, 31)
  await poner(justo, 30)
  await poner(nuevo, 1)
  expect((await avisos(u.usuario!, org.productor)).map((a) => a.detalle)).toEqual(['Nuevo', 'De hace 30 días'])
  await base.db.query(
    `insert into public.documentos_biblioteca (titulo, tipo, audiencia, texto, publicado_en) select 'Documento ' || n, 'faq', '{productor}', 'Inventado', now() from generate_series(1, 60) n`,
  )
  const todos = await avisos(u.usuario!, org.productor)
  expect(todos).toHaveLength(50)
  expect(todos.map((a) => a.detalle)).not.toContain('Nuevo')
})

describe('la marca de visto', () => {
  const marcar = (yo: string, de: string, hasta: string | null) => llamar<string>(yo, 'portal_marcar_avisos_vistos', de, hasta)
  const visto = async (yo: string, de: string) => (await bandeja(yo, de)).visto_hasta

  it('no regresa, no pasa de ahora y no toca la de otra persona ni la de otra organización', async () => {
    const [antes, despues] = ['2026-01-01T00:00:00Z', '2026-02-01T00:00:00Z']
    await marcar(u.admin!, org.productor, despues)
    await marcar(u.admin!, org.productor, antes)
    expect(Date.parse((await visto(u.admin!, org.productor))!)).toBe(Date.parse(despues))
    expect([await visto(u.usuario!, org.productor), await visto(u.admin!, org.empresa)]).toEqual([null, null])
    await marcar(u.admin!, org.empresa, antes)
    expect(Date.parse((await visto(u.admin!, org.productor))!)).toBe(Date.parse(despues))

    await marcar(u.admin!, org.productor, '2099-01-01T00:00:00Z')
    const { visto_hasta, calculado_en } = await bandeja(u.admin!, org.productor)
    expect(Date.parse(visto_hasta!)).toBeLessThanOrEqual(Date.parse(calculado_en))
    for (const mala of [null, 'infinity', '-infinity']) expect(await codigo(marcar(u.admin!, org.productor, mala)), String(mala)).toBe('22023')
    expect(await codigo(marcar(u.usuario!, org.empresa, antes))).toBe('42501')
  })

  it('nadie con sesión lee ni escribe la tabla, y el equipo no usa las funciones', async () => {
    await marcar(u.admin!, org.productor, '2026-01-01T00:00:00Z')
    for (const yo of [u.admin!, u.usuario!, u.direccion!, u.comercial!]) {
      for (const sql of [
        'select 1 from public.avisos_portal_vistos',
        `insert into public.avisos_portal_vistos (persona_id, organizacion_id, visto_hasta) values ('${yo}', '${org.empresa}', now())`,
        'update public.avisos_portal_vistos set visto_hasta = now() where true',
        'delete from public.avisos_portal_vistos where true',
      ]) expect(await codigo(consultar(yo, sql)), sql).toBe('42501')
    }
    for (const yo of [u.direccion!, u.comercial!]) expect([await codigo(bandeja(yo, org.productor)), await codigo(marcar(yo, org.productor, '2026-01-01T00:00:00Z'))]).toEqual(['42501', '42501'])
    expect(await codigo(base.comoAnon((tx) => tx.query('select public.portal_avisos($1)', [org.productor])))).toBe('42501')
  })
})
