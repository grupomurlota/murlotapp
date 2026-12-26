// @vitest-environment node
/**
 * Leer capturas (0051): el permiso se pregunta una vez por centro y rutina, y cada quien ve las mismas que con
 * puedo_ver_captura() renglón por renglón. Todo inventado.
 */
import { afterAll, beforeAll, expect, it } from 'vitest'
import { crearBaseDePrueba, type BaseDePrueba, type CodigoCentro, type RolApp } from './harness'

const PERSONAS: [RolApp, CodigoCentro | null][] = [
  ['direccion', null], ['mvz', null], ['compras', null], ['comercial', null], ['administracion', null], ['admin_app', null],
  ['direccion', 'VER'], ['mvz', 'VER'],
  ['responsable_centro', 'VER'], ['campo', 'VER'], ['logistica', 'VER'], ['formacion', 'VER'],
  ['responsable_centro', 'CDMX'], ['campo', 'CDMX'], ['logistica', 'CDMX'],
]
const COMO_ANTES = 'alter policy capturas_ver on public.capturas using (public.puedo_ver_captura(centro_id, plantilla_id))'

let base: BaseDePrueba
const quienes: Record<string, string> = {}
let total = 0

/** Lo que ve esa persona, con la política de ahora o con `antes`. */
async function ve(yo: string, sql: string, antes = ''): Promise<string[]> {
  let filas: { r: string }[] = []
  await base.db.transaction(async (tx) => {
    if (antes) await tx.exec(antes)
    await tx.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`, [JSON.stringify({ sub: yo, role: 'authenticated' }), yo])
    await tx.exec('set local role authenticated')
    filas = (await tx.query<{ r: string }>(sql)).rows
    await tx.rollback()
  })
  return filas.map((f) => f.r)
}

beforeAll(async () => {
  base = await crearBaseDePrueba()
  for (const [rol, centro] of PERSONAS) quienes[`${rol} ${centro ?? 'red'}`] = await base.crearUsuarioDePrueba(`${rol}.${centro ?? 'red'}@ejemplo.test`.toLowerCase(), rol, centro)
  const org = (await base.db.query<{ id: string }>(`insert into public.organizaciones (nombre, tipo) values ('Granja Inventada', 'productor') returning id`)).rows[0]!.id
  quienes.cliente = await base.crearUsuarioDePrueba('cliente@ejemplo.test', 'cliente_admin', null, { organizacionId: org })
  quienes.exCampo = await base.crearUsuarioDePrueba('ex.campo@ejemplo.test', 'campo', 'VER', { desde: '2026-01-01', hasta: '2026-01-02' })
  quienes.inactiva = await base.crearUsuarioDePrueba('inactiva@ejemplo.test', 'direccion', null, { activa: false })
  // Una de cada rutina, también de las versiones que ya no están vigentes, en dos centros.
  await base.db.exec(`
    insert into public.capturas (id, centro_id, plantilla_id, plantilla_version, fecha, datos, capturado_en)
    select gen_random_uuid(), c.id, p.id, p.version, public.hoy_mx(), '{}'::jsonb, now()
      from public.centros c cross join public.plantillas_rutina p where c.codigo in ('VER', 'CDMX')`)
  total = (await base.db.query<{ n: number }>('select count(*)::int as n from public.capturas')).rows[0]!.n
}, 120_000)
afterAll(() => base?.cerrar())

it('cada rol ve exactamente las mismas capturas que antes', async () => {
  const cuantas: Record<string, number> = {}
  for (const [quien, yo] of Object.entries(quienes)) {
    const sql = 'select id::text as r from public.capturas order by id'
    const ahora = await ve(yo, sql)
    expect(ahora, quien).toEqual(await ve(yo, sql, COMO_ANTES))
    cuantas[quien] = ahora.length
  }
  expect(total).toBeGreaterThan(40)
  expect(cuantas['admin_app red']).toBe(total)
  for (const nada of ['cliente', 'exCampo', 'inactiva']) expect(cuantas[nada], nada).toBe(0)
  for (const parte of ['mvz red', 'comercial red', 'responsable_centro VER', 'campo VER', 'logistica CDMX']) {
    expect(cuantas[parte], parte).toBeGreaterThan(0)
    expect(cuantas[parte], parte).toBeLessThan(total)
  }
})

it('no se pregunta por cada captura', async () => {
  const plan = await base.comoUsuario(quienes['direccion red']!, (tx) => tx.query<{ 'QUERY PLAN': string }>('explain select id from public.capturas'))
  const texto = plan.rows.map((f) => f['QUERY PLAN']).join('\n')
  expect(texto).toMatch(/hashed SubPlan/)
  expect(texto).not.toMatch(/puedo_ver_captura/)
})

it('rutinas_que_veo() no se da sin sesión, y a un cliente no le dice nada', async () => {
  await expect(base.comoAnon((tx) => tx.query('select * from public.rutinas_que_veo()'))).rejects.toMatchObject({ code: '42501' })
  expect(await ve(quienes.cliente!, 'select plantilla_id::text as r from public.rutinas_que_veo()')).toEqual([])
})
