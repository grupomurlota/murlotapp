// @vitest-environment node
/**
 * Biblioteca de los clientes (0038, RF-POR-03): quién ve y quién escribe los documentos y sus archivos, y qué
 * recibe cada cliente según su tipo y sus paquetes. Todo inventado.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { crearBaseDePrueba, type BaseDePrueba, type CodigoCentro, type RolApp } from './harness'

const AVISO = 'Aviso de privacidad inventado para pruebas. '.repeat(6)
const ESCRIBEN = ['direccion', 'mvz', 'comercial', 'admin_app']
const EQUIPO: [string, RolApp, CodigoCentro | null][] = [
  ['direccion', 'direccion', null],
  ['mvz', 'mvz', null],
  ['comercial', 'comercial', null],
  ['admin_app', 'admin_app', null],
  ['compras', 'compras', null],
  ['administracion', 'administracion', null],
  ['responsable', 'responsable_centro', 'VER'],
  ['campo', 'campo', 'VER'],
  ['logistica', 'logistica', 'VER'],
  ['formacion', 'formacion', 'VER'],
  // Con un solo centro no escriben.
  ['direccion_ver', 'direccion', 'VER'],
  ['mvz_ver', 'mvz', 'VER'],
  ['comercial_ver', 'comercial', 'VER'],
]
/** Un documento de cada caso. Los que llevan PDF, con su archivo. */
const DOC = {
  todos: 'b2000000-0000-4000-8000-000000000001',
  empresarial: 'b2000000-0000-4000-8000-000000000002',
  autoconsumo: 'b2000000-0000-4000-8000-000000000003',
  socios: 'b2000000-0000-4000-8000-000000000004',
  borrador: 'b2000000-0000-4000-8000-000000000005',
  retirado: 'b2000000-0000-4000-8000-000000000006',
}
const PUBLICADOS = ['todos', 'empresarial', 'autoconsumo', 'socios']
const u: Record<string, string> = {}
const org: Record<string, string> = {}
let base: BaseDePrueba

const consultar = async <T>(yo: string, sql: string, params: unknown[] = []): Promise<T[]> => (await base.comoUsuario(yo, (tx) => tx.query<T>(sql, params))).rows
const ruta = (doc: string, version = 1) => `${doc}/${version}.pdf`
/** Lo intenta con la sesión de `yo` y lo deshace: cuántas filas cambió, o el código del error. */
async function intento(yo: string, sql: string, params: unknown[] = []): Promise<number | string> {
  let r: number | string = 0
  await base
    .comoUsuario(yo, async (tx) => {
      r = (await tx.query(sql, params)).affectedRows ?? 0
      await tx.rollback()
    })
    .catch((error: { code?: string }) => {
      r = error.code ?? String(error)
    })
  return r
}
const subir = (yo: string, nombre: string, bucket = 'biblioteca') => intento(yo, 'insert into storage.objects (bucket_id, name) values ($1, $2)', [bucket, nombre])
/** Nombres de los documentos (de DOC) que ve en la tabla y cuyo archivo puede leer. */
const nombres = (ids: string[]) => Object.entries(DOC).filter(([, id]) => ids.includes(id)).map(([nombre]) => nombre)
const enTabla = async (yo: string) => nombres((await consultar<{ id: string }>(yo, 'select id from public.documentos_biblioteca')).map((f) => f.id))
const rutas = async (yo: string) => (await consultar<{ name: string }>(yo, `select name from storage.objects where bucket_id = 'biblioteca' order by name`)).map((f) => f.name)
interface Documento { id: string; version: number; publicado_en: string; archivo: string | null }
const portal = async (yo: string, de: string) => (await consultar<{ r: Documento[] }>(yo, 'select public.portal_biblioteca($1) as r', [de]))[0]!.r

beforeAll(async () => {
  base = await crearBaseDePrueba()
  for (const [nombre, rol, centro] of EQUIPO) u[nombre] = await base.crearUsuarioDePrueba(`${nombre}@ejemplo.test`, rol, centro)
  const version = (await consultar<{ v: number }>(u.direccion!, 'select public.publicar_aviso_privacidad($1) as v', [AVISO]))[0]!.v
  await consultar(u.direccion!, 'select public.cambiar_portal(true)')
  for (const [nombre, tipo] of [['productor', 'productor'], ['sin_granja', 'productor'], ['socio', 'socio_ciidenna'], ['empresa', 'empresa']] as const) {
    org[nombre] = (await base.db.query<{ id: string }>('insert into public.organizaciones (nombre, tipo) values ($1, $2) returning id', [`${nombre} (inventado)`, tipo])).rows[0]!.id
    u[`cliente_${nombre}`] = await base.crearUsuarioDePrueba(`cliente.${nombre}@ejemplo.test`, 'cliente_usuario', null, { organizacionId: org[nombre] })
    await consultar(u.direccion!, 'select public.abrir_cliente($1, true, null)', [org[nombre]])
    await consultar(u[`cliente_${nombre}`]!, 'select public.portal_aceptar_aviso($1)', [version])
  }
  await base.db.query(
    `insert into public.granjas_cliente (organizacion_id, nombre, paquete, estado_granja) values
       ($1, 'Granja Uno (inventada)', 'autoconsumo', 'inactiva'), ($1, 'Granja Dos (inventada)', 'empresarial', 'en_riesgo')`,
    [org.productor],
  )
  // Como en la app: primero el archivo y luego su documento.
  const yo = u.comercial!
  for (const [nombre, audiencia, paquetes] of [
    ['todos', ['productor', 'socio_ciidenna'], []],
    ['empresarial', ['productor', 'socio_ciidenna'], ['empresarial', 'miniempresarial']],
    ['autoconsumo', ['productor'], ['autoconsumo']],
    ['socios', ['socio_ciidenna'], []],
    ['borrador', ['productor', 'socio_ciidenna', 'empresa'], []],
    ['retirado', ['productor', 'socio_ciidenna', 'empresa'], []],
  ] as const) {
    const id = DOC[nombre]
    await consultar(yo, `insert into storage.objects (bucket_id, name) values ('biblioteca', $1)`, [ruta(id)])
    await consultar(
      yo,
      `insert into public.documentos_biblioteca (id, titulo, tipo, audiencia, paquetes, archivo, publicado_en) values ($1, $2, 'manual', $3, $4, $5, $6)`,
      [id, `Documento ${nombre} (inventado)`, audiencia, paquetes, ruta(id), nombre === 'borrador' ? null : '2020-01-01'],
    )
  }
  await consultar(yo, 'update public.documentos_biblioteca set retirado_en = now() where id = $1', [DOC.retirado])
}, 120_000)
afterAll(() => base?.cerrar())

describe('el equipo', () => {
  it('ve lo publicado con su archivo; borradores y retirados, solo quien los escribe', async () => {
    for (const [quien] of EQUIPO) {
      const ve = ESCRIBEN.includes(quien) ? Object.keys(DOC) : PUBLICADOS
      expect(await enTabla(u[quien]!), quien).toEqual(ve)
      expect(await rutas(u[quien]!), quien).toEqual(ve.map((d) => ruta(DOC[d as keyof typeof DOC])))
    }
    await expect(base.comoAnon((tx) => tx.query('select 1 from public.documentos_biblioteca'))).rejects.toThrow(/permission denied/)
  })

  it('escriben Dirección, MVZ, Comercial y Administrador de la app, de red. Los clientes no', async () => {
    const nuevo = `insert into public.documentos_biblioteca (titulo, tipo, audiencia, texto, publicado_en) values ('Nuevo (inventado)', 'faq', '{productor}', 'Respuesta inventada', now())`
    const editar = `update public.documentos_biblioteca set titulo = 'Otro (inventado)' where id = $1`
    for (const [quien, yo] of Object.entries(u)) {
      const puede = ESCRIBEN.includes(quien)
      expect([await intento(yo, nuevo), await intento(yo, editar, [DOC.todos]), await subir(yo, ruta(DOC.todos, 2))], quien).toEqual(puede ? [1, 1, 1] : ['42501', 0, '42501'])
    }
  })

  it('un archivo subido no se cambia ni se borra, y solo entra con la ruta de su documento', async () => {
    const yo = u.direccion!
    expect(await intento(yo, `update storage.objects set metadata = '{}' where bucket_id = 'biblioteca'`)).toBe(0)
    expect(await intento(yo, `delete from storage.objects where bucket_id = 'biblioteca'`)).toBe(0)
    expect(await intento(yo, 'delete from public.documentos_biblioteca where id = $1', [DOC.borrador])).toBe('42501')
    expect(await subir(yo, ruta(DOC.todos))).toBe('23505')
    const malas = ['manual.pdf', `${DOC.todos}/0.pdf`, `${DOC.todos}/2.PDF`, `${DOC.todos}/2.pdf\n`, `${DOC.todos}/x/2.pdf`, `${DOC.todos.toUpperCase()}/2.pdf`, `/${DOC.todos}/2.pdf`]
    for (const nombre of malas) expect(await subir(yo, nombre), nombre).toBe('42501')
    // El permiso es solo para este bucket.
    expect(await subir(u.comercial!, ruta(DOC.todos, 2), 'evidencias')).toBe('42501')
    expect((await base.db.query(`select public, file_size_limit::int as peso, allowed_mime_types as tipos from storage.buckets where id = 'biblioteca'`)).rows).toEqual([
      { public: false, peso: 10485760, tipos: ['application/pdf'] },
    ])
  })

  it('cada documento lleva una sola fuente, a alguien a quien mostrarse y un enlace seguro', async () => {
    const crear = (columnas: string, valores: string) =>
      intento(u.mvz!, `insert into public.documentos_biblioteca (id, titulo, tipo, ${columnas}) values ('b2000000-0000-4000-8000-000000000009', 'Nuevo (inventado)', 'video', ${valores})`)
    expect(await crear('audiencia, enlace', `'{empresa}', 'https://ejemplo.test/video'`)).toBe(1)
    for (const [columnas, valores] of [
      ['audiencia', `'{empresa}'`],
      ['audiencia, enlace, texto', `'{empresa}', 'https://ejemplo.test/video', 'Texto'`],
      ['audiencia, enlace', `'{empresa}', 'http://ejemplo.test/video'`],
      ['audiencia, enlace', `'{empresa}', 'javascript:alert(1)//https://ejemplo.test'`],
      ['audiencia, enlace', `'{}', 'https://ejemplo.test/video'`],
      ['audiencia, enlace', `'{murlota}', 'https://ejemplo.test/video'`],
      ['audiencia, archivo', `'{empresa}', '${ruta(DOC.borrador)}'`],
    ]) expect(await crear(columnas!, valores!), `${columnas}: ${valores}`).toBe('23514')
  })
})

describe('el cliente', () => {
  /** Lo que recibe por la función; sus archivos en el bucket deben ser exactamente esos. */
  const recibe = async (quien: string) => {
    const yo = u[`cliente_${quien}`]!
    const lista = await portal(yo, org[quien]!)
    expect(await rutas(yo), quien).toEqual(lista.map((d) => d.archivo).sort())
    expect(await enTabla(yo), quien).toEqual([])
    return nombres(lista.map((d) => d.id))
  }

  it('recibe lo publicado para su tipo y para el paquete de una granja que no esté inactiva, y descarga solo eso', async () => {
    expect(await recibe('productor')).toEqual(['todos', 'empresarial'])
    expect(await recibe('sin_granja')).toEqual(['todos'])
    // El paquete solo filtra a productores.
    expect(await recibe('socio')).toEqual(['todos', 'empresarial', 'socios'])
    expect(await recibe('empresa')).toEqual([])
  })

  it('con el portal cerrado no descarga nada', async () => {
    await consultar(u.direccion!, 'select public.cambiar_portal(false)')
    expect(await rutas(u.cliente_socio!)).toEqual([])
    await consultar(u.direccion!, 'select public.cambiar_portal(true)')
    expect(await rutas(u.cliente_socio!)).toHaveLength(3)
  })

  it('una versión nueva sustituye a la anterior, con la fecha de la base; al retirarla ya no se descarga', async () => {
    const yo = u.comercial!
    const cliente = u.cliente_sin_granja!
    const [antes] = await portal(cliente, org.sin_granja!)
    // La fecha que mandó la app era de 2020.
    expect(Date.now() - Date.parse(antes!.publicado_en)).toBeLessThan(600_000)

    // Un archivo subido que todavía no es la versión vigente tampoco se descarga.
    await consultar(yo, `insert into storage.objects (bucket_id, name) values ('biblioteca', $1)`, [ruta(DOC.todos, 2)])
    expect(await rutas(cliente)).toEqual([ruta(DOC.todos)])
    await consultar(yo, 'update public.documentos_biblioteca set version = 2, archivo = $2 where id = $1', [DOC.todos, ruta(DOC.todos, 2)])
    expect(await rutas(cliente)).toEqual([ruta(DOC.todos, 2)])
    expect(await rutas(u.campo!)).not.toContain(ruta(DOC.todos))
    const [despues] = await portal(cliente, org.sin_granja!)
    expect(despues).toEqual({
      id: DOC.todos, titulo: 'Documento todos (inventado)', resumen: null, tipo: 'manual', version: 2,
      publicado_en: expect.any(String), archivo: ruta(DOC.todos, 2), texto: null, enlace: null,
    })
    expect(Date.parse(despues!.publicado_en)).toBeGreaterThan(Date.parse(antes!.publicado_en))
    expect(await intento(yo, 'update public.documentos_biblioteca set version = 1, archivo = $2 where id = $1', [DOC.todos, ruta(DOC.todos)])).toBe('22023')

    // Otro cambio conserva la fecha.
    await consultar(yo, `update public.documentos_biblioteca set resumen = 'Resumen inventado', publicado_en = '2020-01-01' where id = $1`, [DOC.todos])
    expect((await portal(cliente, org.sin_granja!))[0]!.publicado_en).toBe(despues!.publicado_en)

    await consultar(yo, 'update public.documentos_biblioteca set retirado_en = now() where id = $1', [DOC.todos])
    expect([await portal(cliente, org.sin_granja!), await rutas(cliente)]).toEqual([[], []])
  })
})
