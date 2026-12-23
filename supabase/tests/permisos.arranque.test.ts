// @vitest-environment node
/** Migración 0010: fecha de arranque por centro y quién sabe desde cuándo se esperan rutinas. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { crearBaseDePrueba, type BaseDePrueba } from './harness'

let base: BaseDePrueba
let VER = ''
let CDMX = ''
const u: Record<string, string> = {}

interface Fila {
  centro_id: string
  ve_rutinas: boolean
  arranque: string | null
}
const arranques = (uid: string) =>
  base.comoUsuario(uid, async (tx) => (await tx.query<Fila>('select centro_id, ve_rutinas, arranque::text from public.arranque_centros()')).rows)
const poner = (uid: string, centro: string, fecha: string) =>
  base.comoUsuario(uid, async (tx) => (await tx.query('update public.centros set fecha_arranque = $2 where id = $1 returning id', [centro, fecha])).rows.length)

beforeAll(async () => {
  base = await crearBaseDePrueba({ demo: true })
  VER = await base.idCentro('VER')
  CDMX = await base.idCentro('CDMX')
  for (const rol of ['direccion', 'mvz', 'compras', 'admin_app', 'comercial', 'administracion'] as const) {
    u[rol] = await base.crearUsuarioDePrueba(`${rol}@ejemplo.test`, rol, null)
  }
  u.respVer = await base.crearUsuarioDePrueba('resp@ejemplo.test', 'responsable_centro', 'VER')
  u.campoVer = await base.crearUsuarioDePrueba('campo@ejemplo.test', 'campo', 'VER')
  await base.db.query(`update public.centros set fecha_arranque = '2026-12-01' where id = $1`, [VER])
})

afterAll(async () => {
  await base?.cerrar()
})

describe('arranque_centros()', () => {
  it('quien ve las rutinas de la red recibe la fecha de cada centro', async () => {
    for (const rol of ['direccion', 'mvz', 'compras', 'admin_app']) {
      expect((await arranques(u[rol]!)).find((f) => f.centro_id === VER), rol).toMatchObject({ ve_rutinas: true, arranque: '2026-12-01' })
    }
  })

  it('comercial y administración saben que no ven rutinas y no reciben la fecha', async () => {
    for (const rol of ['comercial', 'administracion']) {
      const filas = await arranques(u[rol]!)
      expect(filas.map((f) => f.centro_id), rol).toEqual(expect.arrayContaining([VER, CDMX]))
      expect(filas.every((f) => f.ve_rutinas === false && f.arranque === null), rol).toBe(true)
    }
  })

  it('el personal de un centro solo recibe su centro', async () => {
    expect(await arranques(u.respVer!)).toEqual([{ centro_id: VER, ve_rutinas: true, arranque: '2026-12-01' }])
    expect(await arranques(u.campoVer!)).toEqual([{ centro_id: VER, ve_rutinas: false, arranque: null }])
  })

  it('un visitante sin sesión no la puede llamar', async () => {
    const { rows } = await base.db.query<{ puede: boolean }>(`select has_function_privilege('anon', 'public.arranque_centros()', 'execute') as puede`)
    expect(rows[0]?.puede).toBe(false)
  })
})

describe('centros.fecha_arranque', () => {
  it('la cambian Dirección y admin_app; el resto no', async () => {
    expect(await poner(u.direccion!, CDMX, '2027-01-04')).toBe(1)
    expect(await poner(u.admin_app!, CDMX, '2027-01-05')).toBe(1)
    for (const quien of ['mvz', 'compras', 'comercial', 'administracion', 'respVer', 'campoVer']) {
      expect(await poner(u[quien]!, VER, '2027-01-04'), quien).toBe(0)
    }
  })
})
