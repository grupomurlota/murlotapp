// @vitest-environment node
/**
 * Informe semanal (RF-CEN-15): quién lo lee, qué se le quita a cada rol y la copia que se guarda al
 * firmar. Todo inventado.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sumarDiasFecha } from '../../src/lib/dominio/fechas'
import { corteDelInforme } from '../../src/lib/dominio/informe'
import { crearBaseDePrueba, type BaseDePrueba } from './harness'

let base: BaseDePrueba
let VER = ''
let CDMX = ''
const u: Record<string, string> = {}

async function ver<T>(quien: string, sql: string, params: unknown[] = []): Promise<T[]> {
  return base.comoUsuario(u[quien] ?? '', async (tx) => (await tx.query<T>(sql, params)).rows)
}

beforeAll(async () => {
  base = await crearBaseDePrueba({ demo: true })
  VER = await base.idCentro('VER')
  CDMX = await base.idCentro('CDMX')
  for (const rol of ['direccion', 'mvz', 'compras', 'admin_app', 'comercial', 'administracion'] as const)
    u[rol] = await base.crearUsuarioDePrueba(`${rol}@ejemplo.test`, rol, null)
  for (const rol of ['responsable_centro', 'campo', 'logistica', 'formacion'] as const)
    u[rol] = await base.crearUsuarioDePrueba(`${rol}.ver@ejemplo.test`, rol, 'VER', { nombre: 'Persona Prueba' })
  for (const rol of ['responsable_centro', 'campo'] as const)
    u[`${rol}_cdmx`] = await base.crearUsuarioDePrueba(`${rol}.cdmx@ejemplo.test`, rol, 'CDMX')
}, 120_000)

afterAll(async () => {
  await base?.cerrar()
})

describe('la semana y quién lee el informe', () => {
  it('SQL y TypeScript dan el mismo corte', async () => {
    const dias = Array.from({ length: 400 }, (_, i) => sumarDiasFecha('2026-01-01', i))
    const res = await base.db.query<{ corte: string }>(
      'select public.corte_informe(d::date)::text as corte from unnest($1::text[]) with ordinality as x (d, n) order by n',
      [dias],
    )
    expect(res.rows.map((f) => f.corte)).toEqual(dias.map(corteDelInforme))
  })

  it.each([
    ['direccion', true],
    ['mvz', true],
    ['compras', true],
    ['admin_app', true],
    ['responsable_centro', true],
    ['campo', true],
    ['comercial', false],
    ['administracion', false],
    ['logistica', false],
    ['formacion', false],
    ['responsable_centro_cdmx', false],
    ['campo_cdmx', false],
  ])('%s en VER: %s', async (quien, puede) => {
    expect(await ver(quien, 'select public.puedo_ver_informe($1) as puede', [VER])).toEqual([{ puede }])
  })

  it('responsable y campo leen el de su centro y no el de otro', async () => {
    expect(await ver('campo', 'select public.puedo_ver_informe($1) as puede', [CDMX])).toEqual([{ puede: false }])
    expect(await ver('campo_cdmx', 'select public.puedo_ver_informe($1) as puede', [CDMX])).toEqual([{ puede: true }])
  })
})
