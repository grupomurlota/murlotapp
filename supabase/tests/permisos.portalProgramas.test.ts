// @vitest-environment node
/**
 * Programas de gobiernos y fundaciones (0043, RF-POR-11, RF-MAN-07): quién ve y quién escribe, cómo se miden
 * las granjas a los 6 y 12 meses, y qué recibe el equipo y qué el cliente. Todo inventado.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { crearBaseDePrueba, type BaseDePrueba, type CodigoCentro, type RolApp } from './harness'

const AVISO = 'Aviso de privacidad inventado para pruebas. '.repeat(6)
const EQUIPO: [string, RolApp, CodigoCentro | null][] = [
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
  // Con un solo centro no ven ni escriben.
  ['direccion_ver', 'direccion', 'VER'],
  ['mvz_ver', 'mvz', 'VER'],
  ['comercial_ver', 'comercial', 'VER'],
]
const RED = ['direccion', 'mvz', 'compras', 'comercial', 'administracion', 'admin_app']
const PROGRAMA = '43100000-0000-4000-8000-000000000001'
const OTRO = '43100000-0000-4000-8000-000000000002'
const DOC = '43100000-0000-4000-8000-000000000011'
const DOC_OTRO = '43100000-0000-4000-8000-000000000012'
const BORRADOR = '43100000-0000-4000-8000-000000000013'
const u: Record<string, string> = {}
const org: Record<string, string> = {}
let base: BaseDePrueba

const consultar = async <T>(yo: string, sql: string, params: unknown[] = []): Promise<T[]> => (await base.comoUsuario(yo, (tx) => tx.query<T>(sql, params))).rows
/** Lo intenta y lo deshace: cuántas filas cambió, o el código del error. `antes` corre sin sesión, en la misma transacción. */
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
const ruta = (programa: string, doc: string, version = 1) => `${programa}/${doc}/${version}.pdf`
const rutas = async (yo: string) => (await consultar<{ name: string }>(yo, `select name from storage.objects where bucket_id = 'programas' order by name`)).map((f) => f.name)
const dia = async (dias: number) => (await base.db.query<{ d: string }>('select (public.hoy_mx() + $1::integer)::text as d', [dias])).rows[0]!.d

/** Una granja inventada. `entrega` es SQL. */
async function granja(entrega: string, { aves = 30 as number | null, estado = 'activa' } = {}): Promise<string> {
  const { rows } = await base.db.query<{ id: string }>(
    `insert into public.granjas_cliente (organizacion_id, nombre, paquete, aves_entregadas, fecha_entrega, estado_granja)
     values ($1, 'Granja inventada', 'autoconsumo', $2, ${entrega}, $3) returning id`,
    [org.productor, aves, estado],
  )
  return rows[0]!.id
}
/** Una visita inventada. `fecha` es SQL. */
const visita = (id: string, fecha: string, aves: number | null) =>
  base.db.query(`insert into public.seguimientos_granja (granja_id, tipo, fecha, modalidad, aves_vivas) values ($1, 'visita', ${fecha}, 'presencial', $2)`, [id, aves])

beforeAll(async () => {
  base = await crearBaseDePrueba()
  for (const [nombre, rol, centro] of EQUIPO) u[nombre] = await base.crearUsuarioDePrueba(`${nombre}@ejemplo.test`, rol, centro)
  const version = (await consultar<{ v: number }>(u.direccion!, 'select public.publicar_aviso_privacidad($1) as v', [AVISO]))[0]!.v
  await consultar(u.direccion!, 'select public.cambiar_portal(true)')
  for (const [nombre, tipo] of [['gobierno', 'gobierno'], ['fundacion', 'fundacion'], ['productor', 'productor']] as const) {
    org[nombre] = (await base.db.query<{ id: string }>('insert into public.organizaciones (nombre, tipo) values ($1, $2) returning id', [`${nombre} (inventado)`, tipo])).rows[0]!.id
    u[`cliente_${nombre}`] = await base.crearUsuarioDePrueba(`cliente.${nombre}@ejemplo.test`, 'cliente_admin', null, { organizacionId: org[nombre] })
    await consultar(u.direccion!, 'select public.abrir_cliente($1, true, null)', [org[nombre]])
    await consultar(u[`cliente_${nombre}`]!, 'select public.portal_aceptar_aviso($1)', [version])
  }

  // Como en la app: Comercial da de alta, y sube cada archivo antes que su documento.
  const yo = u.comercial!
  await consultar(
    yo,
    `insert into public.programas (id, organizacion_id, nombre, convenio, inicio, meta_granjas, meta_aves, meta_capacitaciones) values
       ($1, $2, 'Programa Uno (inventado)', 'CONV-1', public.hoy_mx() - 300, 10, 300, 4), ($3, $4, 'Programa Dos (inventado)', null, public.hoy_mx() - 10, null, null, null)`,
    [PROGRAMA, org.gobierno, OTRO, org.fundacion],
  )
  await consultar(yo, `insert into public.beneficiarios (programa_id, clave, municipio) values ($1, 'OTRO-1', 'Municipio Ajeno')`, [OTRO])
  await consultar(yo, `insert into public.capacitaciones_programa (programa_id, fecha, tema, asistentes) values ($1, public.hoy_mx(), 'Tema ajeno', 5)`, [OTRO])
  for (const [programa, id, titulo, publicado] of [[PROGRAMA, DOC, 'Informe (inventado)', true], [OTRO, DOC_OTRO, 'Informe ajeno', true], [PROGRAMA, BORRADOR, 'Borrador (inventado)', false]] as const) {
    await consultar(yo, `insert into storage.objects (bucket_id, name) values ('programas', $1)`, [ruta(programa, id)])
    await consultar(
      yo,
      `insert into public.documentos_programa (id, programa_id, titulo, tipo, archivo, publicado_en) values ($1, $2, $3, 'informe', $4, case when $5 then '2020-01-01'::timestamptz end)`,
      [id, programa, titulo, ruta(programa, id), publicado],
    )
  }
}, 120_000)
afterAll(() => base?.cerrar())

describe('quién ve y quién escribe', () => {
  it('ven las tablas, los archivos y el avance solo los roles de red', async () => {
    for (const [quien, yo] of Object.entries(u)) {
      const ve = RED.includes(quien)
      const cuantas = await consultar(
        yo,
        `select (select count(*)::int from public.programas) as p, (select count(*)::int from public.beneficiarios) as b,
                (select count(*)::int from public.capacitaciones_programa) as c, (select count(*)::int from public.documentos_programa) as d`,
      )
      expect(cuantas, quien).toEqual([ve ? { p: 2, b: 1, c: 1, d: 3 } : { p: 0, b: 0, c: 0, d: 0 }])
      if (!quien.startsWith('cliente_')) expect(await rutas(yo), quien).toHaveLength(ve ? 3 : 0)
      for (const sql of ['select public.avance_programas()', 'select public.seguimiento_de_la_red()']) expect(await intento(yo, sql), `${quien}: ${sql}`).toBe(ve ? 0 : '42501')
      for (const sql of [`select public.medicion_de_granjas('{}', 6)`, `select * from public.cifras_de_programa('${PROGRAMA}')`]) expect(await intento(yo, sql), `${quien}: ${sql}`).toBe('42501')
    }
    await expect(base.comoAnon((tx) => tx.query('select 1 from public.beneficiarios'))).rejects.toThrow(/permission denied/)
  })

  it('escriben Comercial y Administrador de la app; el MVZ, capacitaciones, y Dirección, documentos. Siempre con aviso publicado', async () => {
    const TODO = ['comercial', 'admin_app']
    const DOCUMENTOS = [...TODO, 'direccion']
    const CAPACITACIONES = [...TODO, 'mvz']
    const nuevo = '43100000-0000-4000-8000-000000000019'
    const casos: [string, unknown[], string[], 'crea' | 'edita'][] = [
      [`insert into public.programas (organizacion_id, nombre, inicio) values ($1, 'Nuevo (inventado)', public.hoy_mx())`, [org.gobierno], TODO, 'crea'],
      [`update public.programas set estado = 'cerrado' where id = $1`, [PROGRAMA], TODO, 'edita'],
      [`insert into public.beneficiarios (programa_id, clave, municipio) values ($1, 'A-1', 'Municipio Inventado')`, [PROGRAMA], TODO, 'crea'],
      ['update public.beneficiarios set baja_en = now() where programa_id = $1', [OTRO], TODO, 'edita'],
      [`insert into public.capacitaciones_programa (programa_id, fecha, tema, asistentes) values ($1, public.hoy_mx(), 'Tema inventado', 1)`, [PROGRAMA], CAPACITACIONES, 'crea'],
      ['update public.capacitaciones_programa set asistentes = 6 where programa_id = $1', [OTRO], CAPACITACIONES, 'edita'],
      [`insert into public.documentos_programa (id, programa_id, titulo, tipo, archivo) values ($1, $2, 'Nuevo (inventado)', 'otro', $3)`, [nuevo, PROGRAMA, ruta(PROGRAMA, nuevo)], DOCUMENTOS, 'crea'],
      ['update public.documentos_programa set retirado_en = now() where id = $1', [DOC], DOCUMENTOS, 'edita'],
      [`insert into storage.objects (bucket_id, name) values ('programas', $1)`, [ruta(PROGRAMA, nuevo)], DOCUMENTOS, 'crea'],
    ]
    for (const [sql, params, pueden, que] of casos) {
      for (const [quien, yo] of Object.entries(u)) {
        const puede = pueden.includes(quien)
        // Sin permiso, editar no encuentra filas; crear es un error.
        expect(await intento(yo, sql, params), `${quien}: ${sql}`).toBe(puede ? 1 : que === 'crea' ? '42501' : 0)
        if (puede) expect(await intento(yo, sql, params, SIN_AVISO), `${quien}, sin aviso: ${sql}`).toBe('42501')
      }
    }
    for (const tabla of ['programas', 'beneficiarios', 'capacitaciones_programa', 'documentos_programa']) expect(await intento(u.admin_app!, `delete from public.${tabla} where true`), tabla).toBe('42501')
  })

  it('un programa es de un gobierno o una fundación, y no cambia de organización', async () => {
    const yo = u.comercial!
    const nuevo = `insert into public.programas (organizacion_id, nombre, inicio) values ($1, 'Nuevo (inventado)', public.hoy_mx())`
    expect([await intento(yo, nuevo, [org.fundacion]), await intento(yo, nuevo, [org.productor])]).toEqual([1, '42501'])
    expect(await intento(yo, 'update public.programas set organizacion_id = $1 where id = $2', [org.fundacion, PROGRAMA])).toBe('22023')
  })

  it('una clave no admite espacios ni arroba, no se repite en su programa, y reenviar el mismo beneficiario no duplica', async () => {
    const yo = u.comercial!
    const alta = (clave: string, programa = PROGRAMA) => intento(yo, `insert into public.beneficiarios (programa_id, clave, municipio) values ($1, $2, 'Municipio Inventado')`, [programa, clave])
    for (const buena of ['a', 'PAD-2026/001', `A${'1'.repeat(39)}`]) expect(await alta(buena), buena).toBe(1)
    for (const mala of ['', '-1', 'Ana Prueba', 'ana@ejemplo.test', 'A1\n', 'Ñ1', `A${'1'.repeat(40)}`]) expect(await alta(mala), mala).toBe('23514')
    expect([await alta('otro-1', OTRO), await alta('otro-1')]).toEqual(['23505', 1])

    const id = (await base.db.query<{ id: string }>('select id from public.beneficiarios where programa_id = $1', [OTRO])).rows[0]!.id
    const reenviar = `insert into public.beneficiarios (id, programa_id, clave, municipio) values ($1, $2, 'OTRO-1', 'Municipio Ajeno') on conflict (id) do nothing`
    expect(await intento(yo, reenviar, [id, OTRO])).toBe(0)

    // Una granja, una vez por programa, y puede ser de otra organización de cliente.
    const g = await granja('public.hoy_mx()')
    const ligar = `insert into public.beneficiarios (programa_id, clave, municipio, granja_id) select $1, 'G-' || n, 'Municipio Inventado', $2 from generate_series(1, $3::integer) n`
    expect([await intento(yo, ligar, [PROGRAMA, g, 1]), await intento(yo, ligar, [PROGRAMA, g, 2])]).toEqual([1, '23505'])
  })

  it('una capacitación no lleva fecha futura', async () => {
    const alta = (dias: number) => intento(u.mvz!, `insert into public.capacitaciones_programa (programa_id, fecha, tema, asistentes) values ($1, public.hoy_mx() + $2::integer, 'Tema inventado', 1)`, [PROGRAMA, dias])
    expect([await alta(0), await alta(1)]).toEqual([1, '23514'])
  })

  it('un archivo solo entra con la ruta de su documento, y no se cambia ni se borra', async () => {
    const yo = u.direccion!
    const subir = (nombre: string) => intento(yo, `insert into storage.objects (bucket_id, name) values ('programas', $1)`, [nombre])
    for (const mala of ['informe.pdf', `${DOC}/1.pdf`, `${PROGRAMA}/${DOC}/0.pdf`, `${PROGRAMA}/${DOC}/2.PDF`, `${PROGRAMA}/${DOC}/2.pdf\n`, `${PROGRAMA}/${DOC}/x/2.pdf`]) expect(await subir(mala), mala).toBe('42501')
    expect(await subir(ruta(PROGRAMA, DOC))).toBe('23505')
    expect(await intento(yo, `update storage.objects set metadata = '{}' where bucket_id = 'programas'`)).toBe(0)
    expect(await intento(yo, `delete from storage.objects where bucket_id = 'programas'`)).toBe(0)
    expect(await intento(yo, 'update public.documentos_programa set archivo = $2 where id = $1', [DOC, ruta(OTRO, DOC_OTRO)])).toBe('23514')
    expect((await base.db.query(`select public, file_size_limit::int as peso, allowed_mime_types as tipos from storage.buckets where id = 'programas'`)).rows).toEqual([
      { public: false, peso: 10485760, tipos: ['application/pdf'] },
    ])
  })
})

describe('medicion_de_granjas', () => {
  const medir = async (ids: string[], meses = 6) => (await base.db.query<{ r: Record<string, number> }>('select public.medicion_de_granjas($1, $2) as r', [ids, meses])).rows[0]!.r
  /** Entregada el 31 de enero de 2025: a los 6 meses es el 31 de julio, y su ventana va del 30 de junio al 30 de septiembre. */
  async function caso(visitas: [string, number | null][], opciones: Parameters<typeof granja>[1] = {}) {
    const id = await granja(`'2025-01-31'`, opciones)
    for (const [fecha, aves] of visitas) await visita(id, `'${fecha}'`, aves)
    return medir([id])
  }
  const r = (medidas: number, activas: number, aves_vivas = 0, aves_entregadas = 0) => ({ cumplen: 1, medidas, activas, granjas_con_aves: aves_entregadas / 30, aves_vivas, aves_entregadas })

  it('caso 1: la visita con aves contadas más cercana, de 1 mes antes a 2 después', async () => {
    expect(await caso([['2025-07-31', 28]])).toEqual(r(1, 1, 28, 30))
    expect(await caso([['2025-07-31', 0]])).toEqual(r(1, 0, 0, 30))
    // La más cercana manda, aunque otra diga lo contrario o una más cercana no haya contado aves.
    expect(await caso([['2025-07-10', 25], ['2025-08-05', 0], ['2025-07-31', null], ['2026-01-10', 20]])).toEqual(r(1, 0, 0, 30))
    // A la misma distancia, la más reciente.
    expect(await caso([['2025-07-29', 20], ['2025-08-02', 10]])).toEqual(r(1, 1, 10, 30))
    // Una granja inactiva se mide por su visita.
    expect(await caso([['2025-07-31', 28]], { estado: 'inactiva' })).toEqual(r(1, 1, 28, 30))
    // Sin aves entregadas no suma aves.
    expect(await caso([['2025-07-31', 28]], { aves: null })).toEqual(r(1, 1))
  })

  it('los bordes de la ventana cuentan; un día fuera, no', async () => {
    expect(await caso([['2025-06-30', 27]])).toEqual(r(1, 1, 27, 30))
    expect(await caso([['2025-06-29', 27]])).toEqual(r(0, 0))
    expect(await caso([['2025-09-30', 26]])).toEqual(r(1, 1, 26, 30))
    // Un día después ya es una visita posterior: medida y activa, sin aves.
    expect(await caso([['2025-10-01', 26]])).toEqual(r(1, 1))
  })

  it('casos 2, 3 y 4: visita posterior con aves, granja inactiva y sin medir', async () => {
    expect(await caso([['2025-03-01', 30], ['2026-02-01', 12]], { estado: 'inactiva' })).toEqual(r(1, 1))
    expect(await caso([['2025-03-01', 30], ['2026-02-01', 0]], { estado: 'inactiva' })).toEqual(r(1, 0))
    expect(await caso([], { estado: 'inactiva' })).toEqual(r(1, 0))
    expect(await caso([['2025-03-01', 30], ['2026-02-01', 0], ['2025-07-31', null]], { estado: 'en_riesgo' })).toEqual(r(0, 0))
  })

  it('solo cuenta granjas que ya cumplieron los meses, y nunca una visita con fecha futura', async () => {
    const cumple = await granja(`(public.hoy_mx() - interval '6 months')::date`)
    const todavia = await granja(`(public.hoy_mx() - interval '6 months')::date + 4`, { estado: 'inactiva' })
    const sinFecha = await granja('null', { estado: 'inactiva' })
    await visita(cumple, 'public.hoy_mx() + 5', 20)
    expect(await medir([cumple, todavia, sinFecha])).toEqual(r(0, 0))
    await visita(cumple, 'public.hoy_mx()', 21)
    expect(await medir([cumple, todavia, sinFecha])).toEqual(r(1, 1, 21, 30))
    expect(await medir([cumple], 12)).toEqual({ ...r(0, 0), cumplen: 0 })
    expect(await medir([])).toEqual({ ...r(0, 0), cumplen: 0 })
  })

  it('suma varias granjas', async () => {
    const ids: string[] = []
    for (const [aves, estado] of [[28, 'activa'], [0, 'activa'], [null, 'inactiva'], [null, 'activa']] as const) {
      const id = await granja(`'2025-01-31'`, { estado })
      if (aves !== null) await visita(id, `'2025-08-01'`, aves)
      ids.push(id)
    }
    expect(await medir(ids)).toEqual({ cumplen: 4, medidas: 3, activas: 1, granjas_con_aves: 2, aves_vivas: 28, aves_entregadas: 60 })
  })
})

describe('el avance y lo que ve el cliente', () => {
  interface Programa { id: string; avance: object; municipios: object[]; meses_6: object | null; meses_12: object | null; capacitaciones: { tema: string }[]; documentos: object[] }
  const delEquipo = async (programa: string | null) => (await consultar<{ r: Programa[] }>(u.compras!, 'select public.avance_programas($1) as r', [programa]))[0]!.r
  const portal = async (quien = 'gobierno') => (await consultar<{ r: Programa[] }>(u[`cliente_${quien}`]!, 'select public.portal_mi_programa($1) as r', [org[quien]]))[0]!.r
  const beneficiario = (clave: string, municipio: string, granjaId: string | null, baja = false) =>
    consultar(u.comercial!, 'insert into public.beneficiarios (programa_id, clave, municipio, granja_id, baja_en) values ($1, $2, $3, $4, case when $5 then now() end)', [PROGRAMA, clave, municipio, granjaId, baja])
  const AVANCE = { beneficiarios: 8, granjas_entregadas: 6, aves_entregadas: 180, granjas_visitadas: 4, visitas: 5, capacitaciones: 1, asistentes: 12 }
  let quinta = ''

  beforeAll(async () => {
    // Tres en Uno y cinco repartidos en municipios de menos de tres.
    const entregadas: string[] = []
    for (let n = 0; n < 6; n++) entregadas.push(await granja(`(public.hoy_mx() - interval '7 months')::date`))
    await beneficiario('B-1', 'Uno', entregadas[0]!)
    await beneficiario('B-2', 'UNO ', entregadas[1]!)
    await beneficiario('B-3', 'uno', await granja('public.hoy_mx() + 5'))
    await beneficiario('B-4', 'Dos', entregadas[2]!)
    await beneficiario('B-5', 'Dos', entregadas[3]!)
    await beneficiario('B-6', 'Tres', entregadas[4]!)
    await beneficiario('B-7', 'Tres', entregadas[5]!)
    await beneficiario('B-8', 'Cuatro', null)
    // Dado de baja: ni él ni su granja cuentan.
    const deBaja = await granja(`(public.hoy_mx() - interval '7 months')::date`)
    await beneficiario('B-9', 'Dos', deBaja, true)
    await visita(deBaja, 'public.hoy_mx() - 20', 30)
    // Cuatro medidas. La visita anterior al inicio del programa y la futura no cuentan.
    for (const id of entregadas.slice(0, 4)) await visita(id, 'public.hoy_mx() - 20', 29)
    await visita(entregadas[0]!, 'public.hoy_mx() - 300', null)
    await visita(entregadas[0]!, 'public.hoy_mx() - 301', null)
    await visita(entregadas[5]!, 'public.hoy_mx() + 3', 30)
    quinta = entregadas[4]!
    await consultar(u.mvz!, `insert into public.capacitaciones_programa (programa_id, fecha, tema, municipio, asistentes) values ($1, public.hoy_mx() - 2, 'Tema inventado', 'Uno', 12)`, [PROGRAMA])
  })

  it('el equipo ve todo, sin juntar ni ocultar', async () => {
    const medicion = { cumplen: 6, medidas: 4, activas: 4, aves_vivas: 116, aves_entregadas: 120 }
    const [p, ...mas] = await delEquipo(PROGRAMA)
    expect(mas).toEqual([])
    expect(p).toEqual({
      id: PROGRAMA, organizacion_id: org.gobierno, nombre: 'Programa Uno (inventado)', convenio: 'CONV-1', inicio: await dia(-300), fin: null, estado: 'activo',
      metas: { granjas: 10, aves: 300, capacitaciones: 4 },
      avance: AVANCE,
      municipios: [
        { municipio: 'Cuatro', beneficiarios: 1, granjas_entregadas: 0 },
        { municipio: 'Dos', beneficiarios: 2, granjas_entregadas: 2 },
        { municipio: 'Tres', beneficiarios: 2, granjas_entregadas: 2 },
        { municipio: expect.stringMatching(/^uno$/i), beneficiarios: 3, granjas_entregadas: 2 },
      ],
      meses_6: medicion,
      meses_12: { cumplen: 0, medidas: 0, activas: 0, aves_vivas: 0, aves_entregadas: 0 },
    })
    expect((await delEquipo(null)).map((x) => x.id).sort()).toEqual([PROGRAMA, OTRO])
    expect(await delEquipo(DOC)).toEqual([])
  })

  it('el cliente recibe solo lo suyo: municipios de menos de 3 juntos, y las granjas con aves solo con 5 medidas', async () => {
    const [p, ...mas] = await portal()
    expect(mas).toEqual([])
    expect(p).toEqual({
      id: PROGRAMA, nombre: 'Programa Uno (inventado)', convenio: 'CONV-1', inicio: await dia(-300), fin: null, estado: 'activo',
      metas: { granjas: 10, aves: 300, capacitaciones: 4 },
      avance: AVANCE,
      municipios: [
        { municipio: expect.stringMatching(/^uno$/i), beneficiarios: 3, granjas_entregadas: 2 },
        { municipio: null, beneficiarios: 5, granjas_entregadas: 4 },
      ],
      // Con cuatro medidas todavía no salen.
      meses_6: null,
      meses_12: null,
      capacitaciones: [{ fecha: await dia(-2), tema: 'Tema inventado', municipio: 'Uno', asistentes: 12 }],
      documentos: [{ id: DOC, titulo: 'Informe (inventado)', tipo: 'informe', version: 1, publicado_en: expect.any(String), archivo: ruta(PROGRAMA, DOC) }],
    })
    // La fecha que mandó la app era de 2020.
    expect(Date.now() - Date.parse((p!.documentos[0] as { publicado_en: string }).publicado_en)).toBeLessThan(600_000)

    await visita(quinta, 'public.hoy_mx() - 20', 0)
    expect((await portal())[0]).toMatchObject({ meses_6: { cumplen: 6, medidas: 5, activas: 4, aves_vivas: 116, aves_entregadas: 150 }, meses_12: null })

    const ajeno = await portal('fundacion')
    expect(ajeno.map((x) => [x.id, x.municipios, x.capacitaciones.length])).toEqual([[OTRO, [{ municipio: null, beneficiarios: 1, granjas_entregadas: 0 }], 1]])
    expect(await portal('productor')).toEqual([])
    expect(await intento(u.cliente_gobierno!, 'select public.portal_mi_programa($1)', [org.fundacion])).toBe('42501')
  })

  it('de las capacitaciones, las 24 más recientes', async () => {
    await consultar(u.mvz!, `insert into public.capacitaciones_programa (programa_id, fecha, tema, asistentes) select $1, public.hoy_mx() - 10 - n, 'Tema ' || n, 1 from generate_series(1, 25) n`, [PROGRAMA])
    const { capacitaciones } = (await portal())[0]!
    expect(capacitaciones.map((c) => c.tema)).toEqual(['Tema inventado', ...Array.from({ length: 23 }, (_, n) => `Tema ${n + 1}`)])
  })

  it('el cliente descarga solo la versión vigente de lo publicado de su programa, y con el portal cerrado nada', async () => {
    const cliente = u.cliente_gobierno!
    const yo = u.direccion!
    expect(await rutas(cliente)).toEqual([ruta(PROGRAMA, DOC)])
    expect(await rutas(u.cliente_productor!)).toEqual([])
    await consultar(yo, 'select public.cambiar_portal(false)')
    expect(await rutas(cliente)).toEqual([])
    expect(await intento(cliente, 'select public.portal_mi_programa($1)', [org.gobierno])).toBe('42501')
    await consultar(yo, 'select public.cambiar_portal(true)')

    await consultar(yo, `insert into storage.objects (bucket_id, name) values ('programas', $1)`, [ruta(PROGRAMA, DOC, 2)])
    await consultar(yo, 'update public.documentos_programa set version = 2, archivo = $2 where id = $1', [DOC, ruta(PROGRAMA, DOC, 2)])
    expect(await rutas(cliente)).toEqual([ruta(PROGRAMA, DOC, 2)])
    expect(await intento(yo, 'update public.documentos_programa set version = 1, archivo = $2 where id = $1', [DOC, ruta(PROGRAMA, DOC)])).toBe('22023')
    await consultar(yo, 'update public.documentos_programa set retirado_en = now() where id = $1', [DOC])
    expect([await rutas(cliente), (await portal())[0]!.documentos]).toEqual([[], []])
  })

  it.each([['meses_6', 7], ['meses_12', 13]] as const)('%s: el cliente recibe las aves solo si las suman 5 granjas o más; el equipo, siempre', async (clave, hace) => {
    const programa = (await consultar<{ id: string }>(u.comercial!, `insert into public.programas (organizacion_id, nombre, inicio) values ($1, $2, public.hoy_mx() - 500) returning id`, [org.fundacion, `Programa ${clave} (inventado)`]))[0]!.id
    const ids: string[] = []
    for (let n = 0; n < 5; n++) {
      ids.push(await granja(`(public.hoy_mx() - interval '${hace} months')::date`, { estado: 'inactiva' }))
      await consultar(u.comercial!, `insert into public.beneficiarios (programa_id, clave, municipio, granja_id) values ($1, $2, 'Municipio Inventado', $3)`, [programa, `C-${n}`, ids[n]])
    }
    const cifras = async () => [(await delEquipo(programa))[0]![clave], (await portal('fundacion')).find((p) => p.id === programa)![clave]]
    const medicion = (activas: number, aves_vivas: number, aves_entregadas: number) => ({ cumplen: 5, medidas: 5, activas, aves_vivas, aves_entregadas })
    // Las cinco están medidas. Las aves se van contando granja por granja.
    for (const [n, id] of ids.entries()) {
      await visita(id, 'public.hoy_mx() - 20', 29)
      const todas = medicion(n + 1, 29 * (n + 1), 30 * (n + 1))
      expect(await cifras(), `${n + 1} granjas`).toEqual([todas, n < 4 ? medicion(n + 1, 0, 0) : todas])
    }
  })

  it('un gobierno o una fundación no recibe la lista de sus granjas; un productor, sí. Un caso con granja propia se sigue aceptando', async () => {
    const misGranjas = async (quien: string) => (await consultar<{ r: object[] }>(u[`cliente_${quien}`]!, 'select public.portal_mi_granja($1) as r', [org[quien]]))[0]!.r
    const caso = (granjaId: string) =>
      intento(u.cliente_gobierno!, 'select public.portal_abrir_incidencia($1)', [
        JSON.stringify({ id: randomUUID(), organizacion_id: org.gobierno, granja_id: granjaId, categoria: 'entrega', mensaje_id: randomUUID(), texto: 'Texto inventado', fotos: [] }),
      ])
    const suya: Record<string, string> = {}
    for (const quien of ['gobierno', 'fundacion', 'productor']) {
      suya[quien] = (
        await base.db.query<{ id: string }>(`insert into public.granjas_cliente (organizacion_id, nombre, paquete) values ($1, 'Granja propia (inventada)', 'autoconsumo') returning id`, [org[quien]])
      ).rows[0]!.id
      await base.db.query(`insert into public.seguimientos_granja (granja_id, tipo, fecha, modalidad, recomendaciones) values ($1, 'visita', public.hoy_mx(), 'presencial', 'Recomendación inventada')`, [suya[quien]])
    }
    expect([await misGranjas('gobierno'), await misGranjas('fundacion')]).toEqual([[], []])
    expect(await misGranjas('productor')).toContainEqual(expect.objectContaining({ id: suya.productor, seguimientos: [expect.objectContaining({ recomendaciones: 'Recomendación inventada' })] }))
    expect(await intento(u.cliente_gobierno!, 'select public.portal_mi_granja($1)', [org.fundacion])).toBe('42501')
    expect([await caso(suya.gobierno!), await caso(suya.fundacion!)]).toEqual([0, '42501'])
  })

  it('el seguimiento de la red suma todas las granjas de clientes', async () => {
    const [f] = await consultar<{ r: Record<string, number> }>(u.mvz!, 'select public.seguimiento_de_la_red() as r')
    const { rows } = await base.db.query<Record<string, number>>(
      `select (select count(*)::int from public.granjas_cliente where fecha_entrega <= public.hoy_mx()) as granjas_entregadas,
              count(distinct granja_id)::int as granjas_visitadas, count(*)::int as visitas from public.seguimientos_granja where tipo = 'visita' and fecha <= public.hoy_mx()`,
    )
    expect(f!.r).toMatchObject({ ...rows[0], capacitaciones: 0, meses_6: { medidas: expect.any(Number) }, meses_12: { cumplen: expect.any(Number) } })
    expect(Object.keys(f!.r).sort()).toEqual(['capacitaciones', 'granjas_entregadas', 'granjas_visitadas', 'meses_12', 'meses_6', 'visitas'])
  })
})
