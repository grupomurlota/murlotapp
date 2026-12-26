// @vitest-environment node
/**
 * Granjas de clientes (0037, RF-POR-09 y RF-CEN-18): quién las ve y quién las escribe, qué organizaciones
 * edita Comercial y qué contesta portal_mi_granja(). Todo inventado.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { crearBaseDePrueba, type BaseDePrueba, type CodigoCentro, type RolApp } from './harness'

const AVISO = 'Aviso de privacidad inventado para pruebas. '.repeat(6)
const MURLOTA = '00000000-0000-4000-8000-000000000001'
const u: Record<string, string> = {}
let base: BaseDePrueba
let org = ''
let otra = ''
let granja = ''

const consultar = async <T>(yo: string, sql: string, params: unknown[] = []): Promise<T[]> => (await base.comoUsuario(yo, (tx) => tx.query<T>(sql, params))).rows
/**
 * Lo intenta y lo deshace: cuántas filas cambió, o el código del error. `antes` corre sin sesión, en la
 * misma transacción.
 */
async function intento(yo: string, sql: string, params: unknown[] = [], antes = ''): Promise<number | string> {
  let r: number | string = 0
  await base.db
    .transaction(async (tx) => {
      if (antes) await tx.exec(antes)
      await tx.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`, [JSON.stringify({ sub: yo, role: 'authenticated' }), yo])
      await tx.exec('set local role authenticated')
      r = (await tx.query(sql, params)).affectedRows ?? 0
      await tx.rollback()
    })
    .catch((error: { code?: string }) => {
      r = error.code ?? String(error)
    })
  return r
}
const SIN_AVISO = 'delete from public.aceptaciones_aviso where true; delete from public.avisos_privacidad where true;'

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
    ['responsable_col', 'responsable_centro', 'COL'],
    ['logistica_col', 'logistica', 'COL'],
  ]
  for (const [nombre, rol, centro] of personas) u[nombre] = await base.crearUsuarioDePrueba(`${nombre}@ejemplo.test`, rol, centro)

  // Como en la app: Dirección publica y abre, y Comercial da de alta.
  const version = (await consultar<{ v: number }>(u.direccion!, 'select public.publicar_aviso_privacidad($1) as v', [AVISO]))[0]!.v
  const alta = async (nombre: string) =>
    (await consultar<{ id: string }>(u.comercial!, `insert into public.organizaciones (nombre, tipo) values ($1, 'productor') returning id`, [nombre]))[0]!.id
  org = await alta('Productor Inventado')
  otra = await alta('Otro Productor Inventado')
  granja = (
    await consultar<{ id: string }>(
      u.comercial!,
      `insert into public.granjas_cliente (organizacion_id, nombre, paquete, aves_entregadas, fecha_nacimiento_aves, fecha_entrega, centro_id, municipio, estado, estado_granja)
       values ($1, 'A Granja Inventada', 'autoconsumo', 30, public.hoy_mx() - 73, public.hoy_mx() - 3, $2, 'Municipio Inventado', 'Estado Inventado', 'en_riesgo') returning id`,
      [org, await base.idCentro('VER')],
    )
  )[0]!.id
  await consultar(
    u.mvz!,
    `insert into public.seguimientos_granja (granja_id, tipo, fecha, modalidad, tema, aves_vivas, aves_en_postura, recomendaciones)
     values ($1, 'capacitacion', public.hoy_mx() - 3, null, 'Tema inventado', null, null, null), ($1, 'visita', public.hoy_mx() - 1, 'remota', null, 29, 0, 'Revise el agua (inventado)')`,
    [granja],
  )

  u.cliente = await base.crearUsuarioDePrueba('cliente@ejemplo.test', 'cliente_admin', null, { organizacionId: org })
  await consultar(u.direccion!, 'select public.cambiar_portal(true)')
  await consultar(u.direccion!, 'select public.abrir_cliente($1, true, null)', [org])
  await consultar(u.cliente, 'select public.portal_aceptar_aviso($1)', [version])
}, 120_000)
afterAll(() => base?.cerrar())

describe('quién ve y quién escribe', () => {
  it('ven la granja y sus seguimientos los roles de red, y responsable y logística de su centro', async () => {
    const ven: string[] = []
    for (const [quien, yo] of Object.entries(u)) {
      const [r] = await consultar<{ g: number; s: number }>(yo, 'select (select count(*)::int from public.granjas_cliente) as g, (select count(*)::int from public.seguimientos_granja) as s')
      if (r!.g + r!.s === 0) continue
      expect(r, quien).toEqual({ g: 1, s: 2 })
      ven.push(quien)
    }
    expect(ven).toEqual(['direccion', 'mvz', 'compras', 'comercial', 'administracion', 'admin_app', 'responsable', 'logistica'])
  })

  it('Comercial y Administrador de la app escriben granjas; en los seguimientos, también el MVZ. Siempre con aviso publicado', async () => {
    const GRANJAS = ['comercial', 'admin_app']
    const SEGUIMIENTOS = [...GRANJAS, 'mvz']
    const casos: [string, unknown[], string[], 'crea' | 'edita'][] = [
      [`insert into public.granjas_cliente (organizacion_id, nombre, paquete) values ($1, 'Granja Nueva (inventada)', 'empresarial')`, [org], GRANJAS, 'crea'],
      [`update public.granjas_cliente set estado_granja = 'inactiva' where id = $1`, [granja], GRANJAS, 'edita'],
      [`insert into public.seguimientos_granja (granja_id, tipo, fecha) values ($1, 'capacitacion', public.hoy_mx())`, [granja], SEGUIMIENTOS, 'crea'],
      [`update public.seguimientos_granja set tema = 'Otro tema inventado' where granja_id = $1 and tipo = 'visita'`, [granja], SEGUIMIENTOS, 'edita'],
    ]
    for (const [sql, params, pueden, que] of casos) {
      for (const [quien, yo] of Object.entries(u)) {
        const puede = pueden.includes(quien)
        // Sin permiso, editar no encuentra filas; crear es un error.
        expect(await intento(yo, sql, params), `${quien}: ${sql}`).toBe(puede ? 1 : que === 'crea' ? '42501' : 0)
        if (puede) expect(await intento(yo, sql, params, SIN_AVISO), `${quien}, sin aviso: ${sql}`).toBe('42501')
      }
    }
    for (const tabla of ['granjas_cliente', 'seguimientos_granja']) expect(await intento(u.admin_app!, `delete from public.${tabla} where true`)).toBe('42501')
  })

  it('una granja es de una organización de cliente y no cambia de organización', async () => {
    const nueva = `insert into public.granjas_cliente (organizacion_id, nombre, paquete) values ($1, 'Granja Nueva (inventada)', 'autoconsumo')`
    for (const quien of ['comercial', 'admin_app']) {
      expect(await intento(u[quien]!, nueva, [MURLOTA]), quien).toBe('42501')
      expect(await intento(u[quien]!, 'update public.granjas_cliente set organizacion_id = $1 where id = $2', [otra, granja]), quien).toBe('22023')
    }
  })

  it('Comercial de red da de alta y edita organizaciones de cliente, con aviso publicado y nunca Grupo Murlota', async () => {
    const crear = `insert into public.organizaciones (nombre, tipo) values ('Organización Nueva (inventada)', $1)`
    const editar = `update public.organizaciones set municipio = 'Otro (inventado)', tipo = $1 where id = $2`
    const yo = u.comercial!
    expect([await intento(yo, crear, ['empresa']), await intento(yo, editar, ['empresa', org])]).toEqual([1, 1])
    expect([await intento(yo, crear, ['empresa'], SIN_AVISO), await intento(yo, editar, ['empresa', org], SIN_AVISO)]).toEqual(['42501', '42501'])
    expect([await intento(yo, crear, ['murlota']), await intento(yo, editar, ['murlota', org]), await intento(yo, editar, ['empresa', MURLOTA])]).toEqual(['42501', '42501', 0])
    // El Administrador de la app, como antes.
    expect([await intento(u.admin_app!, crear, ['empresa'], SIN_AVISO), await intento(u.admin_app!, editar, ['empresa', org], SIN_AVISO)]).toEqual([1, 1])
    for (const [quien, id] of Object.entries(u).filter(([q]) => q !== 'comercial' && q !== 'admin_app')) {
      expect([await intento(id, crear, ['empresa']), await intento(id, editar, ['empresa', org])], quien).toEqual(['42501', 0])
    }
  })
})

describe('portal_mi_granja', () => {
  interface Granja { nombre: string; semanas_edad: number | null; proximas_vacunas: { nombre: string; fecha: string }[] | null }
  const miGranja = async () => (await consultar<{ r: Granja[] }>(u.cliente!, 'select public.portal_mi_granja($1) as r', [org]))[0]!.r
  const dia = async (dias: number) => (await base.db.query<{ d: string }>('select (public.hoy_mx() + $1::integer)::text as d', [dias])).rows[0]!.d

  it('contesta solo los campos del cliente, con las vacunas apagadas', async () => {
    expect(await miGranja()).toEqual([
      {
        id: granja,
        nombre: 'A Granja Inventada',
        paquete: 'autoconsumo',
        aves_entregadas: 30,
        fecha_entrega: await dia(-3),
        semanas_edad: 10,
        centro: (await base.db.query<{ nombre: string }>(`select nombre from public.centros where codigo = 'VER'`)).rows[0]!.nombre,
        municipio: 'Municipio Inventado',
        estado: 'Estado Inventado',
        seguimientos: [
          { tipo: 'visita', fecha: await dia(-1), modalidad: 'remota', tema: null, recomendaciones: 'Revise el agua (inventado)' },
          { tipo: 'capacitacion', fecha: await dia(-3), modalidad: null, tema: 'Tema inventado', recomendaciones: null },
        ],
        proximas_vacunas: null,
      },
    ])
  })

  it('aprobadas: hasta tres, desde hoy y del plan general. Sin fecha de nacimiento no hay edad ni vacunas', async () => {
    await base.db.exec(`
      update public.planes_vacunacion set activo = false where true;
      insert into public.planes_vacunacion (vacuna, nombre, semana_edad, linea_id, activo) values
        ('pasada', 'Pasada', 10, null, true), ('uno', 'Uno', 11, null, true), ('apagada', 'Apagada', 11, null, false),
        ('de_linea', 'De una línea', 11, (select id from public.lineas_geneticas limit 1), true),
        ('dos', 'Dos', 12, null, true), ('tres', 'Tres', 13, null, true), ('cuatro', 'Cuatro', 14, null, true);`)
    expect((await base.db.query(`select 1 from public.planes_vacunacion where vacuna = 'de_linea' and linea_id is not null`)).rows).toHaveLength(1)
    await consultar(u.comercial!, `insert into public.granjas_cliente (organizacion_id, nombre, paquete) values ($1, 'B Sin fecha (inventada)', 'empresarial')`, [org])
    await consultar(u.mvz!, 'select public.aprobar_vacunas_portal(true)')

    const [conFecha, sinFecha] = await miGranja()
    // Tiene 73 días: la semana 11 cae en 4 días.
    expect(conFecha!.proximas_vacunas).toEqual([
      { nombre: 'Uno', fecha: await dia(4) },
      { nombre: 'Dos', fecha: await dia(11) },
      { nombre: 'Tres', fecha: await dia(18) },
    ])
    expect(sinFecha).toMatchObject({ nombre: 'B Sin fecha (inventada)', semanas_edad: null, proximas_vacunas: null })
  })
})
