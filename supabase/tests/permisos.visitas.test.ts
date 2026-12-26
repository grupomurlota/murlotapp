// @vitest-environment node
/**
 * Visitas al centro (0049, RF-CEN-19): quién registra, quién lee los nombres, que no lleguen a la auditoría ni al
 * exporte, y que los días que pide el MVZ nazcan sin definir. Todo inventado.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { revisarVistas, VISTAS_EXPORTE } from '../functions/_shared/exporte'
import { crearBaseDePrueba, type BaseDePrueba } from './harness'

let base: BaseDePrueba
let VER = ''
let CDMX = ''
let HOY = ''
const u = { direccion: '', mvz: '', responsable: '', logistica: '', admin: '', campo: '', compras: '', comercial: '', administracion: '', formacion: '', respCdmx: '', cliente: '' }
type Quien = keyof typeof u

const dia = (dias: number) => new Date(Date.parse(`${HOY}T12:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10)
const codigo = (accion: Promise<unknown>): Promise<string> =>
  accion.then(
    () => 'ok',
    (error: { code?: string }) => error.code ?? String(error),
  )
const consultar = async <T>(yo: string, sql: string, params: unknown[] = []): Promise<T[]> => (await base.comoUsuario(yo, (tx) => tx.query<T>(sql, params))).rows

async function insertar(yo: string, tabla: string, fila: Record<string, unknown>): Promise<string> {
  const columnas = Object.keys(fila)
  await consultar(yo, `insert into public.${tabla} (${columnas.join(', ')}) values (${columnas.map((_, i) => `$${i + 1}`).join(', ')}) on conflict (id) do nothing`, Object.values(fila))
  return fila.id as string
}
const entrada = (yo: string, extra: Record<string, unknown> = {}) =>
  insertar(yo, 'visitas_centro', {
    id: randomUUID(), centro_id: VER, nombre: 'Visitante Inventado', viene_de: 'Empresa Inventada', otra_granja: 'no', desinfeccion: true,
    entro_en: new Date().toISOString(), creado_por: yo, ...extra,
  })
const salida = (yo: string, visita: string, extra: Record<string, unknown> = {}) =>
  insertar(yo, 'visitas_centro_salidas', { id: randomUUID(), visita_id: visita, centro_id: VER, salio_en: new Date().toISOString(), creado_por: yo, ...extra })
const leer = async (id: string) => (await base.db.query<{ f: Record<string, unknown> }>('select to_jsonb(v) as f from public.v_visitas_centro v where id = $1', [id])).rows[0]?.f
const cuantas = async (yo: string, tabla: string, id: string) => (await consultar(yo, `select 1 from public.${tabla} where id = $1`, [id])).length

beforeAll(async () => {
  base = await crearBaseDePrueba()
  VER = await base.idCentro('VER')
  CDMX = await base.idCentro('CDMX')
  HOY = (await base.db.query<{ h: string }>('select public.hoy_mx()::text as h')).rows[0]!.h
  for (const rol of ['direccion', 'mvz', 'compras', 'comercial', 'administracion'] as const) u[rol] = await base.crearUsuarioDePrueba(`${rol}@ejemplo.test`, rol, null)
  u.admin = await base.crearUsuarioDePrueba('admin@ejemplo.test', 'admin_app', null)
  u.responsable = await base.crearUsuarioDePrueba('resp.ver@ejemplo.test', 'responsable_centro', 'VER')
  for (const rol of ['logistica', 'campo', 'formacion'] as const) u[rol] = await base.crearUsuarioDePrueba(`${rol}@ejemplo.test`, rol, 'VER')
  u.respCdmx = await base.crearUsuarioDePrueba('resp.cdmx@ejemplo.test', 'responsable_centro', 'CDMX')
  const org = (await base.db.query<{ id: string }>(`insert into public.organizaciones (nombre, tipo) values ('Granja inventada', 'productor') returning id`)).rows[0]!.id
  u.cliente = await base.crearUsuarioDePrueba('cliente@ejemplo.test', 'cliente_admin', null, { organizacionId: org })
})

afterAll(async () => {
  await base?.cerrar()
})

describe('quién registra y quién lee', () => {
  const REGISTRAN: Quien[] = ['responsable']
  const LEEN: Quien[] = ['responsable', 'mvz', 'direccion']

  it.each(Object.keys(u) as Quien[])('%s', async (quien) => {
    const visita = await entrada(u.responsable)
    const marcada = await salida(u.responsable, visita)
    const ve = LEEN.includes(quien) ? 1 : 0
    for (const [tabla, id] of [['visitas_centro', visita], ['v_visitas_centro', visita], ['visitas_centro_salidas', marcada]] as const) {
      expect(await cuantas(u[quien], tabla, id), tabla).toBe(ve)
    }
    const puede = REGISTRAN.includes(quien) ? 'ok' : '42501'
    expect(await codigo(entrada(u[quien]))).toBe(puede)
    expect(await codigo(salida(u[quien], visita))).toBe(puede)
  })

  it('nadie cambia ni borra, ni registra a nombre de otra persona; sin sesión, nada', async () => {
    const visita = await entrada(u.responsable)
    for (const yo of [u.responsable, u.mvz, u.direccion, u.admin]) {
      for (const tabla of ['visitas_centro', 'visitas_centro_salidas']) {
        expect(await codigo(consultar(yo, `update public.${tabla} set centro_id = centro_id`))).toBe('42501')
        expect(await codigo(consultar(yo, `delete from public.${tabla}`))).toBe('42501')
      }
    }
    expect(await codigo(entrada(u.responsable, { creado_por: u.campo }))).toBe('PT401')
    expect(await codigo(salida(u.responsable, visita, { creado_por: u.campo }))).toBe('PT401')
    for (const t of ['visitas_centro', 'visitas_centro_salidas', 'v_visitas_centro', 'ajustes_visitas']) {
      expect(await codigo(base.comoAnon((tx) => tx.query(`select 1 from public.${t}`))), t).toBe('42501')
    }
  })

  it('con la cuenta en pausa no se lee nada y lo registrado espera', async () => {
    const ana = await base.crearUsuarioDePrueba('ana.pausa@ejemplo.test', 'responsable_centro', 'VER')
    const visita = await entrada(ana)
    await base.db.query('update public.personas set activa = false where id = $1', [ana])
    expect(await cuantas(ana, 'v_visitas_centro', visita)).toBe(0)
    expect(await codigo(entrada(ana))).toBe('PT401')
    expect(await codigo(salida(ana, visita))).toBe('PT401')
  })

  it('una salida no se cuelga de una visita de otro centro', async () => {
    const visita = await entrada(u.respCdmx, { centro_id: CDMX })
    expect(await codigo(salida(u.responsable, visita))).toBe('23503')
    expect(await codigo(salida(u.responsable, visita, { centro_id: CDMX }))).toBe('42501')
  })
})

describe('lo que se guarda', () => {
  it('reenviar no duplica, y de dos salidas cuenta la primera', async () => {
    const id = await entrada(u.responsable, { entro_en: `${dia(-1)}T15:00:00.000Z` })
    await entrada(u.responsable, { id, entro_en: `${dia(-1)}T15:00:00.000Z` })
    expect(await cuantas(u.responsable, 'visitas_centro', id)).toBe(1)
    expect(await leer(id)).toMatchObject({ salio_en: null, dias_desde_otra_granja: null })
    await salida(u.responsable, id, { salio_en: `${dia(-1)}T19:00:00.000Z` })
    await salida(u.responsable, id, { salio_en: `${dia(-1)}T18:00:00.000Z` })
    expect(String((await leer(id))!.salio_en)).toContain('T18:00:00')
  })

  it('con otra granja hace falta el día, pero no su nombre; sin otra granja no van', async () => {
    const id = await entrada(u.responsable, { otra_granja: 'si', ultima_granja_el: dia(-2) })
    expect(await leer(id)).toMatchObject({ dias_desde_otra_granja: 2, ultima_granja: null })
    for (const extra of [{ otra_granja: 'si' }, { otra_granja: 'no', ultima_granja_el: dia(-2) }, { otra_granja: 'no_sabe', ultima_granja: 'Granja Inventada' }, { otra_granja: 'tal vez' }, { nombre: ' ' }, { viene_de: '' },
      { nombre: 'x'.repeat(81) }, { entro_en: '-infinity' }, { otra_granja: 'si', ultima_granja_el: '-infinity' }]) {
      expect(await codigo(entrada(u.responsable, extra)), JSON.stringify(extra)).toBe('23514')
    }
  })

  it('un celular con la fecha adelantada no se queda atorado', async () => {
    const id = await entrada(u.responsable, { entro_en: `${dia(3)}T15:00:00.000Z`, otra_granja: 'si', ultima_granja_el: dia(3) })
    expect(await leer(id)).toMatchObject({ dias_desde_otra_granja: 0, ultima_granja_el: HOY })
    await salida(u.responsable, id, { salio_en: `${dia(3)}T16:00:00.000Z` })
    expect(Date.parse(String((await leer(id))!.salio_en))).toBeLessThanOrEqual(Date.now() + 1000)
  })
})

describe('los nombres no salen de aquí', () => {
  it('la auditoría no los guarda', async () => {
    const id = await entrada(u.responsable, { nombre: 'Nombre Que No Sale', viene_de: 'Pueblo Que No Sale' })
    await salida(u.responsable, id)
    expect((await base.db.query(`select 1 from public.auditoria where tabla like '%visitas_centro%' or coalesce(despues, antes)::text like '%Que No Sale%'`)).rows).toEqual([])
  })

  it('el exporte nocturno las rechaza', () => {
    expect(VISTAS_EXPORTE.filter((v) => /visita/.test(v.vista))).toEqual([])
    expect(() => revisarVistas([{ ...VISTAS_EXPORTE[0]!, vista: 'v_visitas_centro' }])).toThrow(/no se puede exportar/)
  })
})

describe('días que pide el MVZ', () => {
  const poner = (yo: string, dias: number | null) => consultar(yo, 'insert into public.ajustes_visitas (dias_otra_granja) values ($1)', [dias])

  it('nace sin definir', async () => {
    expect((await base.db.query('select 1 from public.ajustes_visitas')).rows).toEqual([])
  })

  it('lo definen el MVZ y admin_app; lo leen también Dirección y el responsable', async () => {
    const PONEN: Quien[] = ['mvz', 'admin']
    const VEN: Quien[] = ['mvz', 'admin', 'direccion', 'responsable', 'respCdmx']
    const mvzDeCentro = await base.crearUsuarioDePrueba('mvz.ver@ejemplo.test', 'mvz', 'VER')
    expect(await codigo(poner(mvzDeCentro, 5))).toBe('42501')
    for (const quien of Object.keys(u) as Quien[]) {
      await base.db.query('delete from public.ajustes_visitas')
      expect(await codigo(poner(u[quien], 5)), quien).toBe(PONEN.includes(quien) ? 'ok' : '42501')
      if (!PONEN.includes(quien)) await poner(u.mvz, 5)
      expect(await consultar(u[quien], 'select dias_otra_granja as d from public.ajustes_visitas'), quien).toEqual(VEN.includes(quien) ? [{ d: 5 }] : [])
      const cambiadas = await consultar(u[quien], 'update public.ajustes_visitas set dias_otra_granja = 6 returning id')
      expect(cambiadas, quien).toHaveLength(PONEN.includes(quien) ? 1 : 0)
      expect(await codigo(consultar(u[quien], 'delete from public.ajustes_visitas')), quien).toBe('42501')
    }
  })

  it('es un solo renglón, de 1 a 365 días, y se puede volver a dejar vacío', async () => {
    await base.db.query('delete from public.ajustes_visitas')
    await poner(u.mvz, null)
    expect(await codigo(poner(u.mvz, 5))).toBe('23505')
    for (const dias of [0, 366]) expect(await codigo(consultar(u.mvz, 'update public.ajustes_visitas set dias_otra_granja = $1', [dias]))).toBe('23514')
    expect(await codigo(consultar(u.mvz, 'insert into public.ajustes_visitas (id, dias_otra_granja) values (false, 5)'))).toBe('23514')
    for (const dias of [365, null]) expect(await codigo(consultar(u.mvz, 'update public.ajustes_visitas set dias_otra_granja = $1', [dias]))).toBe('ok')
  })
})
