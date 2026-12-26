// @vitest-environment node
/**
 * Incidencias de clientes (0039, RF-POR-04, RF-POR-05 y RF-MAN-05): quién ve y quién atiende cada categoría,
 * notas del equipo, fotos del bucket «portal», y qué pasa al reenviar, contestar y cerrar. Lo que cada
 * función portal_* contesta o rechaza está también en portal/casos.incidencias.ts. Todo inventado.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { crearBaseDePrueba, type BaseDePrueba, type CodigoCentro, type RolApp } from './harness'

const AVISO = 'Aviso de privacidad inventado para pruebas. '.repeat(6)
const u: Record<string, string> = {}
const granja: Record<string, string> = {}
/** Un caso por categoría y centro que lo atiende. */
const caso: Record<string, string> = {}
let base: BaseDePrueba
let org = ''
let otra = ''

const consultar = async <T>(yo: string, sql: string, params: unknown[] = []): Promise<T[]> => (await base.comoUsuario(yo, (tx) => tx.query<T>(sql, params))).rows
const codigo = (accion: Promise<unknown>): Promise<string> => accion.then(() => 'ok', (error: { code?: string }) => error.code ?? String(error))
/** Llama una función que recibe un jsonb. */
const llamar = async <T = unknown>(yo: string, funcion: string, p: Record<string, unknown>): Promise<T> =>
  (await consultar<{ r: T }>(yo, `select public.${funcion}($1::text::jsonb) as r`, [JSON.stringify(p)]))[0]!.r
const fila = async (id: string) => (await base.db.query<Record<string, unknown>>('select * from public.incidencias_cliente where id = $1', [id])).rows[0]!
const mensajes = async (id: string) =>
  (await base.db.query<{ id: string }>('select id from public.mensajes_incidencia where incidencia_id = $1', [id])).rows.length

const nuevo = (cambios: Record<string, unknown> = {}) => ({
  id: randomUUID(), organizacion_id: org, granja_id: null, categoria: 'sanitaria', urgencia: 'normal', mensaje_id: randomUUID(), texto: 'Caso inventado', fotos: [], ...cambios,
})
const abrir = async (yo: string, cambios: Record<string, unknown> = {}) => (await llamar<{ id: string }>(yo, 'portal_abrir_incidencia', nuevo(cambios))).id
const mensaje = (incidencia: string, cambios: Record<string, unknown> = {}) => ({ id: randomUUID(), incidencia_id: incidencia, texto: 'Mensaje inventado', fotos: [], ...cambios })
const ruta = (organizacion: string, incidencia: string) => `${organizacion}/${incidencia}/${randomUUID()}.jpg`
const subir = (yo: string, nombre: string) => consultar(yo, `insert into storage.objects (bucket_id, name) values ('portal', $1)`, [nombre])
/** Quiénes, de todas las personas, obtienen `true` o al menos una fila. */
async function quienes(sql: string, params: unknown[]): Promise<string[]> {
  const si: string[] = []
  for (const [quien, yo] of Object.entries(u)) if ((await consultar<{ r: boolean }>(yo, sql, params))[0]?.r) si.push(quien)
  return si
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
    ['mvz_ver', 'mvz', 'VER'],
    ['responsable_col', 'responsable_centro', 'COL'],
    ['logistica_col', 'logistica', 'COL'],
  ]
  for (const [nombre, rol, centro] of personas) u[nombre] = await base.crearUsuarioDePrueba(`${nombre}@ejemplo.test`, rol, centro)

  const version = (await consultar<{ v: number }>(u.direccion!, 'select public.publicar_aviso_privacidad($1) as v', [AVISO]))[0]!.v
  await consultar(u.direccion!, 'select public.cambiar_portal(true)')
  const alta = async (nombre: string) => {
    const id = (await consultar<{ id: string }>(u.comercial!, `insert into public.organizaciones (nombre, tipo) values ($1, 'productor') returning id`, [nombre]))[0]!.id
    await consultar(u.direccion!, 'select public.abrir_cliente($1, true, null)', [id])
    return id
  }
  org = await alta('Productor Inventado')
  otra = await alta('Otro Productor Inventado')
  for (const [nombre, organizacion, centro] of [['VER', org, 'VER'], ['COL', org, 'COL'], ['ajena', otra, 'VER']] as const)
    granja[nombre] = (
      await consultar<{ id: string }>(
        u.comercial!,
        `insert into public.granjas_cliente (organizacion_id, nombre, paquete, centro_id) values ($1, $2, 'autoconsumo', $3) returning id`,
        [organizacion, `Granja ${nombre} (inventada)`, await base.idCentro(centro)],
      )
    )[0]!.id
  for (const [nombre, organizacion] of [['cliente', org], ['companero', org], ['ajeno', otra]] as const) {
    u[nombre] = await base.crearUsuarioDePrueba(`${nombre}@ejemplo.test`, 'cliente_usuario', null, { organizacionId: organizacion })
    await consultar(u[nombre], 'select public.portal_aceptar_aviso($1)', [version])
  }

  for (const categoria of ['sanitaria', 'produccion', 'equipo', 'entrega', 'calidad', 'administrativa', 'seguridad'])
    caso[categoria] = await abrir(u.cliente!, { categoria, granja_id: granja.VER })
  caso.entregaCol = await abrir(u.cliente!, { categoria: 'entrega', granja_id: granja.COL })
  caso.entregaSinGranja = await abrir(u.cliente!, { categoria: 'entrega' })
}, 120_000)
afterAll(() => base?.cerrar())

describe('quién ve y quién atiende', () => {
  it('cada categoría la ven y la atienden solo quienes les toca', async () => {
    const TODAS = ['direccion', 'comercial', 'admin_app']
    const SANITARIA = { ven: [...TODAS, 'mvz', 'responsable'], atienden: ['comercial', 'mvz'] }
    const DE_COMERCIAL = { ven: [...TODAS, 'responsable'], atienden: ['comercial'] }
    const esperado: Record<string, { ven: string[]; atienden: string[] }> = {
      sanitaria: SANITARIA,
      produccion: SANITARIA,
      equipo: DE_COMERCIAL,
      calidad: DE_COMERCIAL,
      seguridad: DE_COMERCIAL,
      administrativa: { ven: [...TODAS, 'administracion', 'responsable'], atienden: ['comercial', 'administracion'] },
      entrega: { ven: [...TODAS, 'responsable', 'logistica'], atienden: ['comercial', 'logistica'] },
      entregaCol: { ven: [...TODAS, 'responsable_col', 'logistica_col'], atienden: ['comercial', 'logistica_col'] },
      entregaSinGranja: { ven: TODAS, atienden: ['comercial'] },
    }
    expect(Object.keys(esperado).sort()).toEqual(Object.keys(caso).sort())
    for (const [cual, { ven, atienden }] of Object.entries(esperado)) {
      const id = caso[cual]!
      await consultar(u.comercial!, 'insert into public.notas_incidencia (incidencia_id, texto) values ($1, $2)', [id, 'Nota inventada'])
      const ordenadas = (l: string[]) => [...l].sort()
      const ve = async (sql: string) => ordenadas(await quienes(sql, [id]))
      expect(await ve('select true as r from public.incidencias_cliente where id = $1'), cual).toEqual(ordenadas(ven))
      expect(await ve('select true as r from public.mensajes_incidencia where incidencia_id = $1'), cual).toEqual(ordenadas(ven))
      expect(await ve('select true as r from public.notas_incidencia where incidencia_id = $1'), cual).toEqual(ordenadas(ven.filter((q) => !q.startsWith('responsable'))))
      expect(await ve('select public.puedo_atender_incidencia($1) as r'), cual).toEqual(ordenadas(atienden))
      for (const [quien, yo] of Object.entries(u)) {
        const puede = atienden.includes(quien) ? 'ok' : '42501'
        expect(await codigo(llamar(yo, 'atender_incidencia', { incidencia_id: id, estado: 'en_atencion' })), `${quien} atiende ${cual}`).toBe(puede)
        expect(await codigo(llamar(yo, 'responder_incidencia', mensaje(id))), `${quien} contesta ${cual}`).toBe(puede)
        expect(await codigo(consultar(yo, `insert into public.notas_incidencia (incidencia_id, texto) values ($1, 'Nota inventada')`, [id])), `${quien} anota ${cual}`).toBe(puede)
      }
    }
  })

  it('nadie escribe casos ni mensajes directo; las notas no se cambian y llevan a su autor', async () => {
    const id = caso.sanitaria!
    for (const [quien, yo] of Object.entries(u))
      for (const sql of [
        `insert into public.incidencias_cliente (id, organizacion_id, categoria) values (gen_random_uuid(), '${org}', 'sanitaria')`,
        `update public.incidencias_cliente set estado = 'cerrada' where id = '${id}'`,
        `insert into public.mensajes_incidencia (id, incidencia_id, del_cliente, texto) values (gen_random_uuid(), '${id}', true, 'x')`,
        `update public.mensajes_incidencia set texto = 'x' where incidencia_id = '${id}'`,
        `update public.notas_incidencia set texto = 'x' where incidencia_id = '${id}'`,
        `delete from public.notas_incidencia where incidencia_id = '${id}'`,
      ]) expect(await codigo(consultar(yo, sql)), `${quien}: ${sql}`).toBe('42501')
    const [nota] = await consultar<{ creado_por: string }>(
      u.mvz!, `insert into public.notas_incidencia (incidencia_id, texto, creado_por) values ($1, 'Nota inventada', $2) returning creado_por`, [id, u.direccion],
    )
    expect(nota!.creado_por).toBe(u.mvz)
  })

  it('el tiempo objetivo lo escribe Dirección y lo leen los roles de red que ven casos', async () => {
    for (const [quien, yo] of Object.entries(u))
      expect(await codigo(consultar(yo, `insert into public.objetivos_respuesta (categoria, horas) values ('sanitaria', 1)`)), quien).toBe(quien === 'direccion' ? 'ok' : '42501')
    expect(await quienes(`select true as r from public.objetivos_respuesta where $1::text is not null`, ['x'])).toEqual(['direccion', 'mvz', 'comercial', 'administracion', 'admin_app'])
    const cambiar = async (yo: string) => (await consultar(yo, `update public.objetivos_respuesta set horas = 2 where categoria = 'sanitaria' returning horas`)).length
    expect([await cambiar(u.direccion!), await cambiar(u.comercial!)]).toEqual([1, 0])
  })
})

describe('el cliente', () => {
  it('ve sus casos con los campos de la lista y nada del equipo', async () => {
    const id = await abrir(u.cliente!, { categoria: 'produccion', urgencia: 'urgente', granja_id: granja.VER, texto: 'Ponen menos (inventado)' })
    await consultar(u.mvz!, `insert into public.notas_incidencia (incidencia_id, texto) values ($1, 'NOTA_DEL_EQUIPO')`, [id])
    await llamar(u.mvz!, 'atender_incidencia', { incidencia_id: id, estado: 'esperando_cliente', asignada_a: u.mvz })
    await llamar(u.mvz!, 'responder_incidencia', mensaje(id, { texto: '¿Desde cuándo? (inventado)' }))
    const enLista = {
      id, folio: `I-${id.slice(0, 8).toUpperCase()}`, categoria: 'produccion', urgencia: 'urgente', estado: 'esperando_cliente', granja: 'Granja VER (inventada)',
      abierta_en: expect.any(String), ultimo_en: expect.any(String), ultimo_del_equipo: true, medio: null,
    }
    // También quien comparte la organización.
    for (const yo of [u.cliente!, u.companero!]) {
      const lista = (await consultar<{ r: { id: string }[] }>(yo, 'select public.portal_incidencias($1) as r', [org]))[0]!.r
      expect(lista[0]).toEqual(enLista)
      expect((await consultar<{ r: unknown }>(yo, 'select public.portal_incidencia($1) as r', [id]))[0]!.r).toEqual({
        ...enLista,
        organizacion_id: org,
        calificacion: null,
        mensajes: [
          { id: expect.any(String), del_cliente: true, texto: 'Ponen menos (inventado)', fotos: [], enviado_en: expect.any(String) },
          { id: expect.any(String), del_cliente: false, texto: '¿Desde cuándo? (inventado)', fotos: [], enviado_en: expect.any(String) },
        ],
      })
    }
  })

  it('reenviar no duplica ni cambia nada, y un id que ya existe solo lo repite quien lo mandó', async () => {
    const p = nuevo()
    const primera = await llamar(u.cliente!, 'portal_abrir_incidencia', p)
    expect(await llamar(u.cliente!, 'portal_abrir_incidencia', { ...p, mensaje_id: randomUUID(), categoria: 'calidad', texto: 'Otro texto' })).toEqual(primera)
    expect([(await fila(p.id)).categoria, await mensajes(p.id)]).toEqual(['sanitaria', 1])
    expect(await codigo(llamar(u.companero!, 'portal_abrir_incidencia', p))).toBe('42501')
    expect(await codigo(llamar(u.ajeno!, 'portal_abrir_incidencia', { ...p, organizacion_id: otra }))).toBe('42501')

    const m = mensaje(p.id)
    for (let i = 0; i < 2; i++) await llamar(u.cliente!, 'portal_responder_incidencia', m)
    expect(await mensajes(p.id)).toBe(2)
    // El mismo id de mensaje: de otra persona, en otro caso o del lado del equipo.
    const suyo = await abrir(u.ajeno!, { organizacion_id: otra })
    expect(await codigo(llamar(u.companero!, 'portal_responder_incidencia', m))).toBe('42501')
    expect(await codigo(llamar(u.ajeno!, 'portal_responder_incidencia', { ...m, incidencia_id: suyo }))).toBe('42501')
    expect(await codigo(llamar(u.cliente!, 'portal_abrir_incidencia', nuevo({ mensaje_id: m.id })))).toBe('42501')
    expect(await codigo(llamar(u.mvz!, 'responder_incidencia', m))).toBe('42501')
    expect(await codigo(llamar(u.ajeno!, 'portal_responder_incidencia', mensaje(p.id)))).toBe('42501')

    // Mismo folio con otro id: un error, no un caso perdido.
    expect(await codigo(abrir(u.cliente!, { id: `${p.id.slice(0, 8)}-0000-4000-8000-000000000001` }))).toBe('23505')
  })

  it('la granja es de su organización, y el texto y las fotos tienen límite', async () => {
    expect(await codigo(abrir(u.cliente!, { granja_id: granja.ajena }))).toBe('42501')
    expect(await codigo(abrir(u.cliente!, { granja_id: randomUUID() }))).toBe('42501')
    expect(await codigo(abrir(u.cliente!, { texto: 'x'.repeat(2001) }))).toBe('23514')
    expect(await codigo(abrir(u.cliente!, { texto: ' \n' }))).toBe('23514')
    const id = randomUUID()
    const cuatro = Array.from({ length: 4 }, () => ruta(org, id))
    for (const f of cuatro) await subir(u.cliente!, f)
    expect(await codigo(abrir(u.cliente!, { id, fotos: cuatro }))).toBe('23514')
    expect(await codigo(abrir(u.cliente!, { id, texto: '', fotos: cuatro.slice(0, 3) }))).toBe('ok')
  })
})

describe('estados', () => {
  it('se asigna solo a quien puede atender; la primera respuesta se guarda una vez; contestar reabre y cerrar es del cliente', async () => {
    const id = await abrir(u.cliente!)
    const atender = (cambios: Record<string, unknown>) => llamar(u.mvz!, 'atender_incidencia', { incidencia_id: id, ...cambios })
    const cerrar = (yo: string, calificacion: number | null) => consultar(yo, 'select public.portal_cerrar_incidencia($1, $2)', [id, calificacion])

    for (const quien of ['direccion', 'administracion', 'logistica', 'campo', 'cliente']) expect(await codigo(atender({ asignada_a: u[quien] })), quien).toBe('22023')
    await atender({ asignada_a: u.comercial })
    expect(await fila(id)).toMatchObject({ estado: 'abierta', asignada_a: u.comercial })
    for (const estado of ['cerrada', 'otra']) expect(await codigo(atender({ estado })), estado).not.toBe('ok')

    await llamar(u.mvz!, 'responder_incidencia', mensaje(id))
    const primera = (await fila(id)).primera_respuesta_en
    expect(primera).not.toBeNull()
    await llamar(u.comercial!, 'responder_incidencia', mensaje(id))
    expect((await fila(id)).primera_respuesta_en).toEqual(primera)

    expect(await codigo(cerrar(u.cliente!, 5))).toBe('22023')
    await atender({ estado: 'resuelta' })
    expect(await fila(id)).toMatchObject({ estado: 'resuelta', asignada_a: u.comercial, resuelta_en: expect.any(Date) })
    await llamar(u.cliente!, 'portal_responder_incidencia', mensaje(id))
    expect(await fila(id)).toMatchObject({ estado: 'en_atencion', resuelta_en: null })

    await atender({ estado: 'resuelta', asignada_a: null })
    expect((await fila(id)).asignada_a).toBeNull()
    for (const fuera of [0, 6]) expect(await codigo(cerrar(u.cliente!, fuera)), String(fuera)).toBe('22023')
    for (let i = 0; i < 2; i++) await cerrar(u.cliente!, 4)
    const cerrada = await fila(id)
    expect(cerrada).toMatchObject({ estado: 'cerrada', calificacion: 4, cerrada_en: expect.any(Date) })

    // Cerrada, ya no cambia.
    expect(await codigo(cerrar(u.cliente!, 1))).toBe('22023')
    expect(await codigo(atender({ estado: 'en_atencion' }))).toBe('22023')
    expect(await codigo(llamar(u.cliente!, 'portal_responder_incidencia', mensaje(id)))).toBe('22023')
    expect(await codigo(llamar(u.mvz!, 'responder_incidencia', mensaje(id)))).toBe('22023')
    expect(await fila(id)).toEqual(cerrada)
  })
})

describe('fotos', () => {
  const veFoto = (nombre: string) => quienes(`select true as r from storage.objects where bucket_id = 'portal' and name = $1`, [nombre])

  it('la del cliente la ven su organización y quienes ven el caso; nadie la cambia ni la borra', async () => {
    const id = randomUUID()
    const foto = ruta(org, id)
    await subir(u.cliente!, foto)
    await abrir(u.cliente!, { id, categoria: 'administrativa', granja_id: granja.VER, fotos: [foto] })
    expect(await veFoto(foto)).toEqual(['direccion', 'comercial', 'administracion', 'admin_app', 'responsable', 'cliente', 'companero'])
    for (const [quien, yo] of Object.entries(u)) {
      expect(await consultar(yo, `update storage.objects set name = name where bucket_id = 'portal' returning 1`), quien).toEqual([])
      expect(await consultar(yo, `delete from storage.objects where bucket_id = 'portal' returning 1`), quien).toEqual([])
    }
  })

  it('una foto sin enviar la ve quien la subió, no la otra parte; al ir en un mensaje, sí', async () => {
    const id = await abrir(u.cliente!)
    const [delEquipo, mia] = [ruta(org, id), ruta(org, id)]
    await subir(u.mvz!, delEquipo)
    await subir(u.cliente!, mia)
    const equipo = ['direccion', 'mvz', 'comercial', 'admin_app']
    expect(await veFoto(delEquipo)).toEqual(equipo)
    expect(await veFoto(mia)).toEqual([...equipo, 'cliente'])
    await llamar(u.mvz!, 'responder_incidencia', mensaje(id, { fotos: [delEquipo] }))
    expect(await veFoto(delEquipo)).toEqual([...equipo, 'cliente', 'companero'])
  })

  it('el cliente sube solo a la carpeta de su organización; el equipo, solo a un caso que puede atender', async () => {
    const id = caso.administrativa!
    for (const [quien, yo] of Object.entries(u))
      expect(await codigo(subir(yo, ruta(org, id))), quien).toBe(['cliente', 'companero', 'comercial', 'administracion'].includes(quien) ? 'ok' : '42501')
    for (const mala of [
      ruta(otra, id), `${org}/${randomUUID()}.jpg`, `${org}/${id}/otra/${randomUUID()}.jpg`, `${org}/${id}/foto.jpg`,
      ruta(org, id).replace('.jpg', '.png'), ruta(org, id).toUpperCase(), `${ruta(org, id)}\n`,
    ]) {
      expect(await codigo(subir(u.cliente!, mala)), mala).toBe('42501')
      expect(await codigo(subir(u.comercial!, mala)), mala).toBe('42501')
    }
    expect(await codigo(subir(u.comercial!, ruta(org, randomUUID())))).toBe('42501')
    expect(await codigo(consultar(u.cliente!, `insert into storage.objects (bucket_id, name) values ('evidencias', $1)`, [ruta(org, id)]))).toBe('42501')
  })

  it('un mensaje solo lleva fotos de ese caso, ya subidas y de quien escribe', async () => {
    const [id, otroCaso] = [await abrir(u.cliente!), await abrir(u.cliente!)]
    const [mia, deOtroCaso, delCompanero, sinSubir] = [ruta(org, id), ruta(org, otroCaso), ruta(org, id), ruta(org, id)]
    await subir(u.cliente!, mia)
    await subir(u.cliente!, deOtroCaso)
    await subir(u.companero!, delCompanero)
    for (const f of [deOtroCaso, delCompanero, sinSubir, null]) expect(await codigo(llamar(u.cliente!, 'portal_responder_incidencia', mensaje(id, { fotos: [mia, f] }))), String(f)).toBe('42501')
    expect(await codigo(llamar(u.comercial!, 'responder_incidencia', mensaje(id, { fotos: [mia] })))).toBe('42501')
    expect(await mensajes(id)).toBe(1)
    await llamar(u.cliente!, 'portal_responder_incidencia', mensaje(id, { fotos: [mia] }))
    const delEquipo = ruta(org, id)
    await subir(u.comercial!, delEquipo)
    await llamar(u.comercial!, 'responder_incidencia', mensaje(id, { fotos: [delEquipo] }))
    expect(await mensajes(id)).toBe(3)
  })

  it('hasta 60 fotos por organización en 24 horas', async () => {
    const id = randomUUID()
    const llenar = (cuantas: number, hace: string) =>
      base.db.query(
        `insert into storage.objects (bucket_id, name, created_at, owner) select 'portal', $1 || '/' || $2 || '/' || gen_random_uuid() || '.jpg', now() - $3::interval, $5::uuid from generate_series(1, $4)`,
        [otra, id, hace, cuantas, u.ajeno],
      )
    await llenar(60, '25 hours')
    await llenar(59, '1 hour')
    expect(await codigo(subir(u.ajeno!, ruta(otra, id)))).toBe('ok')
    expect(await codigo(subir(u.ajeno!, ruta(otra, id)))).toBe('42501')
    // Cada organización lleva su cuenta.
    expect(await codigo(subir(u.cliente!, ruta(org, id)))).toBe('ok')
  })
})
