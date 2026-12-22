// @vitest-environment node
/**
 * Un proyecto nuevo de Supabase no da permisos automáticos en public. Aquí la base se arma así,
 * y se comprueba que las migraciones (0009) otorgan todo lo que la app y las funciones necesitan.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { VISTAS_EXPORTE } from '../functions/_shared/exporte'
import { crearBaseDePrueba, type BaseDePrueba } from './harness'

const SQL_PERMISOS = `
  select r || ' ' || p || ' ' || n.nspname || '.' || c.relname as permiso
    from pg_class c join pg_namespace n on n.oid = c.relnamespace,
         unnest(array['anon', 'authenticated']) r, unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) p
   where n.nspname in ('public', 'finanzas') and has_table_privilege(r, c.oid, p)
     and (c.relkind = 'r' or (c.relkind = 'v' and p = 'SELECT'))
  union all
  select r || ' EXECUTE ' || p.oid::regprocedure
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace, unnest(array['anon', 'authenticated']) r
   where n.nspname in ('public', 'finanzas') and has_function_privilege(r, p.oid, 'EXECUTE')
   order by 1`

let nueva: BaseDePrueba
let anterior: BaseDePrueba

async function permisos(base: BaseDePrueba): Promise<string[]> {
  return (await base.db.query<{ permiso: string }>(SQL_PERMISOS)).rows.map((f) => f.permiso)
}

beforeAll(async () => {
  ;[nueva, anterior] = await Promise.all([
    crearBaseDePrueba({ demo: true, permisosAutomaticos: false }),
    crearBaseDePrueba({ permisosAutomaticos: true }),
  ])
}, 120_000)

afterAll(async () => {
  await Promise.all([nueva.cerrar(), anterior.cerrar()])
})

describe('proyecto nuevo de Supabase, sin permisos automáticos', () => {
  it('las personas con sesión y los visitantes tienen exactamente los mismos permisos', async () => {
    const lista = await permisos(nueva)
    expect(lista.length).toBeGreaterThan(50)
    expect(lista).toEqual(await permisos(anterior))
    expect(lista.filter((p) => p.startsWith('anon '))).toEqual([])
  })

  it('la función de cuentas puede leer personas y membresías, pero no escribirlas sin sesión', async () => {
    const uid = await nueva.crearUsuarioDePrueba('servicio@ejemplo.test', 'admin_app', null)
    await nueva.comoServicio(async (tx) => {
      expect((await tx.query('select activa from public.personas where id = $1', [uid])).rows).toEqual([{ activa: true }])
      expect((await tx.query('select rol from public.membresias where persona_id = $1', [uid])).rows).toEqual([{ rol: 'admin_app' }])
      await tx.query('select public.exigir_cambio_de_contrasena($1)', [uid])
    })
    await expect(
      nueva.comoServicio((tx) => tx.query('update public.personas set activa = false where id = $1', [uid])),
    ).rejects.toThrow(/permission denied/)
  })

  it.each(VISTAS_EXPORTE.map((v) => v.vista))('el exporte nocturno puede leer %s', async (vista) => {
    await expect(nueva.comoServicio((tx) => tx.query(`select * from public.${vista} limit 5`))).resolves.toBeDefined()
  })
})
