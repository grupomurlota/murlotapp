// @vitest-environment node
/**
 * Antes de abrirle a un cliente (0048, RF-POR-01, RF-POR-02 y RF-POR-04): quién cambia el teléfono de atención y quién lo
 * ve, y qué dice preparacion_del_portal() de cada cliente y de cada cuenta. Todo inventado.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { crearBaseDePrueba, type BaseDePrueba, type CodigoCentro, type RolApp } from './harness'

const AVISO = 'Aviso de privacidad inventado para pruebas. '.repeat(6)
const TELEFONO = '5500000000'
const EQUIPO: [string, RolApp, CodigoCentro | null][] = [
  ['direccion', 'direccion', null],
  ['comercial', 'comercial', null],
  ['admin_app', 'admin_app', null],
  ['mvz', 'mvz', null],
  ['administracion', 'administracion', null],
  ['compras', 'compras', null],
  ['logistica', 'logistica', 'VER'],
  ['formacion', 'formacion', 'VER'],
  ['campo', 'campo', 'VER'],
  ['responsable', 'responsable_centro', 'VER'],
  // Con un solo centro no cuentan.
  ['direccion_ver', 'direccion', 'VER'],
  ['comercial_ver', 'comercial', 'VER'],
]
const TIPOS = ['productor', 'empresa', 'gobierno', 'fundacion', 'socio_ciidenna'] as const
type Tipo = (typeof TIPOS)[number]

interface Cuenta { persona_id: string; estado: string; vence_en: string | null }
interface Preparacion { organizacion_id: string; inicio: boolean; documentos: number; productos: number; cuentas: Cuenta[] }

let base: BaseDePrueba
const u: Record<string, string> = {}
const org = {} as Record<Tipo, string>
const cliente = {} as Record<Tipo, string>

/** Cambia algo sin sesión, consulta con la de `yo` y deshace todo. */
async function ensayo<T = { r: unknown }>(cambio: string, yo: string, sql: string, params: unknown[] = []): Promise<T[]> {
  let filas: T[] = []
  await base.db.transaction(async (tx) => {
    if (cambio) await tx.exec(cambio)
    await tx.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`, [JSON.stringify({ sub: yo, role: 'authenticated' }), yo])
    await tx.exec('set local role authenticated')
    filas = (await tx.query<T>(sql, params)).rows
    await tx.rollback()
  })
  return filas
}
const codigo = (accion: Promise<unknown>): Promise<string> => accion.then(() => 'ok', (e: { code?: string }) => e.code ?? String(e))
const pedir = async <T>(yo: string, sql: string, params: unknown[] = [], cambio = '') => (await ensayo<{ r: T }>(cambio, yo, sql, params))[0]!.r
const preparacion = async (cambio = '', yo = u.comercial!) => pedir<Preparacion[]>(yo, 'select public.preparacion_del_portal() as r', [], cambio)
const de = async (tipo: Tipo, cambio = '') => (await preparacion(cambio)).find((p) => p.organizacion_id === org[tipo])!
const cuenta = async (cambio: string) => (await de('productor', cambio)).cuentas.find((c) => c.persona_id === cliente.productor)!
const config = async () => (await base.db.query('select abierto, telefono_atencion, horario_atencion, cambiado_por from public.portal_config')).rows[0]

beforeAll(async () => {
  base = await crearBaseDePrueba()
  for (const [nombre, rol, centro] of EQUIPO) u[nombre] = await base.crearUsuarioDePrueba(`${nombre}@ejemplo.test`, rol, centro)
  for (const tipo of TIPOS) {
    org[tipo] = (await base.db.query<{ id: string }>('insert into public.organizaciones (nombre, tipo) values ($1, $2) returning id', [`Cliente ${tipo} inventado`, tipo])).rows[0]!.id
    cliente[tipo] = await base.crearUsuarioDePrueba(`cliente.${tipo}@ejemplo.test`, 'cliente_admin', null, { organizacionId: org[tipo] })
  }
  await base.db.query('insert into public.avisos_privacidad (texto) values ($1)', [AVISO])
  await base.db.exec(`
    update public.portal_config set abierto = true where id;
    insert into public.clientes_portal (organizacion_id, abierto) select id, true from public.organizaciones where tipo <> 'murlota';
    insert into public.documentos_biblioteca (titulo, tipo, audiencia, paquetes, texto, publicado_en, retirado_en) values
      ('Para todos (inventado)', 'faq', '{productor,empresa,gobierno,fundacion,socio_ciidenna}', '{}', 'Inventado', now(), null),
      ('De un paquete (inventado)', 'faq', '{productor}', '{empresarial}', 'Inventado', now(), null),
      ('Borrador (inventado)', 'faq', '{productor,empresa}', '{}', 'Inventado', null, null),
      ('Retirado (inventado)', 'faq', '{productor,empresa}', '{}', 'Inventado', now() - interval '1 day', now());
    insert into public.productos_catalogo (nombre, categoria, unidad, visible_para, activo) values
      ('Producto uno (inventado)', 'insumo', 'pieza', '{productor,empresa}', true),
      ('Producto dos (inventado)', 'insumo', 'pieza', '{productor}', true),
      ('Producto inactivo (inventado)', 'insumo', 'pieza', '{productor,gobierno}', false);`)
}, 120_000)
afterAll(() => base?.cerrar())

describe('el teléfono de atención', () => {
  const fijar = 'select public.fijar_contacto_portal($1, $2)'

  it('nace vacío y solo lo cambia Dirección de red; nadie escribe directo en la tabla', async () => {
    expect(await config()).toMatchObject({ telefono_atencion: null, horario_atencion: null })
    for (const [quien, yo] of [...Object.entries(u), ...Object.entries(cliente)]) {
      expect(await codigo(ensayo('', yo, fijar, [TELEFONO, null])), quien).toBe(quien === 'direccion' ? 'ok' : '42501')
      expect(await codigo(ensayo('', yo, `update public.portal_config set telefono_atencion = '${TELEFONO}' where id`)), quien).toBe('42501')
    }
    expect(await codigo(base.comoAnon((tx) => tx.query(fijar, [TELEFONO, null])))).toBe('42501')
  })

  it('pide 10 números, acepta espacios y guiones, y vacío lo quita con su horario; nunca abre ni cierra', async () => {
    const guardar = (telefono: string | null, horario: string | null) => base.comoUsuario(u.direccion!, (tx) => tx.query(fijar, [telefono, horario]))
    for (const mal of ['550000000', '55000000000', '55 0000 000a', 'x']) expect(await codigo(guardar(mal, null)), mal).toBe('22023')
    expect(await codigo(guardar(TELEFONO, 'a'.repeat(81)))).toBe('22023')
    await guardar(' 55 0000-0000 ', '  Lunes a viernes, de 9 a 5  ')
    expect(await config()).toEqual({ abierto: true, telefono_atencion: TELEFONO, horario_atencion: 'Lunes a viernes, de 9 a 5', cambiado_por: u.direccion })
    await guardar(' ', 'Lunes a viernes')
    expect(await config()).toMatchObject({ abierto: true, telefono_atencion: null, horario_atencion: null })
    await base.db.exec('update public.portal_config set abierto = false where id')
    await guardar(TELEFONO, null)
    expect(await config()).toMatchObject({ abierto: false, telefono_atencion: TELEFONO, horario_atencion: null })
    await base.db.exec('update public.portal_config set abierto = true, telefono_atencion = null where id')
  })

  it('lo ve el cliente con acceso, con el aviso por aceptar o cerrado (0051); quien no es cliente o está en pausa, no', async () => {
    const con = `update public.portal_config set telefono_atencion = '${TELEFONO}', horario_atencion = 'De 9 a 5' where id;`
    const inicio = (cambio: string, yo = cliente.productor) => pedir<{ estado: string; contacto: unknown }>(yo, 'select public.portal_inicio() as r', [], cambio)
    const acepta = `insert into public.aceptaciones_aviso (persona_id, version) select '${cliente.productor}', max(version) from public.avisos_privacidad;`
    const contacto = { telefono: TELEFONO, horario: 'De 9 a 5' }
    expect(await inicio(acepta)).toMatchObject({ estado: 'abierto', contacto: null })
    expect(await inicio(con + acepta)).toMatchObject({ estado: 'abierto', contacto })
    expect(await inicio(con)).toMatchObject({ estado: 'aviso', contacto })
    expect(await inicio(`${con}${acepta}update public.portal_config set abierto = false where id;`)).toMatchObject({ estado: 'cerrado', aviso: null, contacto })
    expect(await inicio(`${con}${acepta}update public.clientes_portal set abierto = false where organizacion_id = '${org.productor}';`)).toMatchObject({ estado: 'cerrado', aviso: null, contacto })
    expect(await inicio(con, u.direccion)).toMatchObject({ estado: 'cerrado', contacto: null })
    for (const deja of [
      `update public.membresias set desde = public.hoy_mx() - 2, hasta = public.hoy_mx() - 1 where persona_id = '${cliente.productor}';`,
      `update public.organizaciones set activa = false where id = '${org.productor}';`,
      `select public.exigir_cambio_de_contrasena('${cliente.productor}');`,
    ]) expect(await inicio(con + acepta + deja), deja).toMatchObject({ estado: 'cerrado', contacto: null })
  })
})

describe('qué le falta a cada cliente', () => {
  it('lo ven Dirección, Comercial y quien administra la app, de toda la red', async () => {
    const ven = ['direccion', 'comercial', 'admin_app']
    for (const [quien, yo] of [...Object.entries(u), ...Object.entries(cliente)]) {
      expect(await codigo(ensayo('', yo, 'select public.preparacion_del_portal()')), quien).toBe(ven.includes(quien) ? 'ok' : '42501')
    }
    expect(await codigo(base.comoAnon((tx) => tx.query('select public.preparacion_del_portal()')))).toBe('42501')
  })

  it('uno por cliente activo, y solo con los datos acordados', async () => {
    const todas = await preparacion()
    expect(todas.map((p) => p.organizacion_id).sort()).toEqual(Object.values(org).sort())
    for (const p of todas) {
      expect(Object.keys(p).sort()).toEqual(['cuentas', 'documentos', 'inicio', 'organizacion_id', 'productos'])
      for (const c of p.cuentas) expect(Object.keys(c).sort()).toEqual(['estado', 'persona_id', 'vence_en'])
    }
    expect(JSON.stringify(todas)).not.toMatch(/@|inventad/)
    expect(await de('empresa', `update public.organizaciones set activa = false where id = '${org.empresa}'`)).toBeUndefined()
    expect(await de('empresa', `update public.organizaciones set archivado_en = now() where id = '${org.empresa}'`)).toBeUndefined()
  })

  it('su primera pantalla: granja, pedido activo, programa, o centro y algo que ver de él', async () => {
    for (const tipo of TIPOS) expect((await de(tipo)).inicio, tipo).toBe(false)
    const pedido = (estado: string) =>
      `insert into public.pedidos_huevo (id, organizacion_id, nombre, frecuencia, inicio, estado) values (gen_random_uuid(), '${org.empresa}', 'Cocina inventada', 'mensual', public.hoy_mx(), '${estado}')`
    const centro = `update public.centros set socio_id = '${org.socio_ciidenna}' where codigo = 'VER';`
    const bloques = `update public.clientes_portal set bloques_centro = '{aves}' where organizacion_id = '${org.socio_ciidenna}';`
    const casos: [Tipo, string, boolean][] = [
      ['productor', `insert into public.granjas_cliente (organizacion_id, nombre, paquete) values ('${org.productor}', 'La Inventada', 'autoconsumo')`, true],
      ['empresa', pedido('activo'), true],
      ['empresa', pedido('terminado'), false],
      ['gobierno', `insert into public.programas (organizacion_id, nombre, inicio) values ('${org.gobierno}', 'Programa inventado', public.hoy_mx())`, true],
      ['fundacion', `insert into public.programas (organizacion_id, nombre, inicio) values ('${org.fundacion}', 'Programa inventado', public.hoy_mx())`, true],
      ['socio_ciidenna', centro, false],
      ['socio_ciidenna', bloques, false],
      ['socio_ciidenna', centro + bloques, true],
    ]
    for (const [tipo, cambio, listo] of casos) expect((await de(tipo, cambio)).inicio, `${tipo}: ${cambio}`).toBe(listo)
  })

  it('cuenta los mismos documentos y productos que ve ese cliente', async () => {
    const granja = `insert into public.granjas_cliente (organizacion_id, nombre, paquete) values ('${org.productor}', 'La Inventada', 'empresarial');`
    const vistos: number[][] = []
    for (const [tipo, cambio] of [...TIPOS.map((t) => [t, ''] as const), ['productor', granja] as const]) {
      const acepta = `${cambio}insert into public.aceptaciones_aviso (persona_id, version) select '${cliente[tipo]}', max(version) from public.avisos_privacidad;`
      const cuantos = async (funcion: string) => (await pedir<unknown[]>(cliente[tipo], `select public.${funcion}($1) as r`, [org[tipo]], acepta)).length
      const suya = await de(tipo, cambio)
      expect([suya.documentos, suya.productos], tipo).toEqual([await cuantos('portal_biblioteca'), await cuantos('portal_catalogo')])
      vistos.push([suya.documentos, suya.productos])
    }
    expect(vistos).toEqual([[1, 2], [1, 1], [1, 0], [1, 0], [1, 0], [2, 2]])
  })
})

describe('en qué va cada cuenta', () => {
  const temporal = (hace = '0 days') =>
    `select public.exigir_cambio_de_contrasena('{yo}'); update public.contrasenas_temporales set creado_en = now() - interval '${hace}' where persona_id = '{yo}';`
  const con = (cambio: string) => cambio.replaceAll('{yo}', cliente.productor)
  const acepta = `insert into public.aceptaciones_aviso (persona_id, version) select '{yo}', max(version) from public.avisos_privacidad;`
  const interno = `insert into public.membresias (persona_id, centro_id, rol) select '{yo}', id, 'campo' from public.centros where codigo = 'VER';`
  const baja = `update public.personas set activa = false where id = '{yo}';`

  it('dice lo primero que le falta', async () => {
    const casos: [string, string, string][] = [
      ['desactivada', 'desactivada', baja + interno + temporal('8 days') + acepta],
      ['equipo', 'equipo', interno + temporal('8 days') + acepta],
      ['temporal vencida', 'vencida', temporal('7 days') + acepta],
      ['temporal de 6 días', 'temporal', temporal('6 days 23 hours') + acepta],
      ['otra contraseña dada después de vencer', 'temporal', temporal('8 days') + `select public.exigir_cambio_de_contrasena('{yo}');`],
      ['marca puesta a mano', 'temporal', `update auth.users set raw_app_meta_data = '{"must_change_password": true}' where id = '{yo}';`],
      ['sin aceptar', 'por_aceptar', ''],
      ['aceptó', 'lista', acepta],
      ['salió otra versión', 'por_aceptar', `${acepta}insert into public.avisos_privacidad (texto) values ('${AVISO}');`],
      ['sin aviso publicado', 'por_aceptar', 'delete from public.avisos_privacidad where true;'],
      ['un rol interno que ya terminó', 'por_aceptar', `${interno}update public.membresias set desde = public.hoy_mx() - 9, hasta = public.hoy_mx() - 1 where persona_id = '{yo}' and rol = 'campo';`],
    ]
    for (const [caso, estado, cambio] of casos) expect((await cuenta(con(cambio))).estado, caso).toBe(estado)
  })

  it('la contraseña temporal vence cuando lo dice mi_estado_de_acceso()', async () => {
    for (const hace of ['0 days', '6 days 23 hours', '7 days', '8 days']) {
      const cambio = con(temporal(hace))
      const suyo = await pedir<{ contrasena_vence_en: string; contrasena_vencida: boolean }>(cliente.productor, 'select public.mi_estado_de_acceso() as r', [], cambio)
      const { estado, vence_en } = await cuenta(cambio)
      expect(estado, hace).toBe(suyo.contrasena_vencida ? 'vencida' : 'temporal')
      // Cada ensayo empieza en su propio momento: se comparan al minuto.
      if (estado === 'temporal') expect(Math.abs(Date.parse(vence_en!) - Date.parse(suyo.contrasena_vence_en)), hace).toBeLessThan(60_000)
      else expect(vence_en).toBeNull()
    }
  })

  it('una membresía terminada, o que todavía no empieza, no sale', async () => {
    expect(await cuenta(con(`update public.membresias set desde = public.hoy_mx() - 9, hasta = public.hoy_mx() - 1 where persona_id = '{yo}'`))).toBeUndefined()
    expect(await cuenta(con(`update public.membresias set desde = public.hoy_mx() + 1 where persona_id = '{yo}'`))).toBeUndefined()
  })
})
