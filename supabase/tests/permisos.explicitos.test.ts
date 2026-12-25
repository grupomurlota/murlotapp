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

  it('nadie con sesión llama las funciones internas que ven todos los centros', async () => {
    const uid = await nueva.crearUsuarioDePrueba('curioso@ejemplo.test', 'logistica', 'CDMX')
    const parvada = (await nueva.db.query<{ id: string }>(`select p.id from public.parvadas p join public.centros c on c.id = p.centro_id where c.codigo = 'VER' limit 1`)).rows[0]!.id
    for (const sql of [`select * from public.aves_de_parvada('${parvada}')`, `select public.ultimo_km_vehiculo('${parvada}', 'x', now())`, `select public.deshacer_alta('${uid}')`,
      `select public.contenido_informe('${parvada}', '2026-12-19')`, `select * from public.aves_de_parvada_al('${parvada}', '2026-12-19')`, `select public.etiqueta_de_opcion('${parvada}', 1, 'x', 'y')`,
      `select public.hubo_incidencia('no')`, `select * from public.vacunas_de_parvadas_cerradas(array['${parvada}'::uuid])`,
      `select public.inicio_en_la_app('${parvada}')`, `select * from public.cifras_de_la_red(array['${parvada}'::uuid], '2026-12-19', 1)`]) {
      await expect(nueva.comoUsuario(uid, (tx) => tx.query(sql))).rejects.toThrow(/permission denied for function/)
    }
  })

  it('un alta que falló se puede deshacer; una persona con rol o anterior nunca se borra', async () => {
    const deshacer = (id: string) =>
      nueva.comoServicio(async (tx) => (await tx.query<{ r: boolean }>('select public.deshacer_alta($1) as r', [id])).rows[0]!.r)
    const alta = async (correo: string, creada: string) => {
      const id = (await nueva.db.query<{ id: string }>(`insert into auth.users (email, created_at) values ($1, ${creada}) returning id`, [correo])).rows[0]!.id
      await nueva.db.query(`insert into public.personas (id, nombre, correo) values ($1, 'Persona Prueba', $2)`, [id, correo])
      return id
    }
    const reciente = await alta('a.medias@ejemplo.test', 'now()')
    expect(await deshacer(reciente)).toBe(true)
    await nueva.db.query('delete from auth.users where id = $1', [reciente])
    expect(await deshacer(await alta('antigua@ejemplo.test', `now() - interval '1 day'`))).toBe(false)
    expect(await deshacer(await nueva.crearUsuarioDePrueba('con.rol@ejemplo.test', 'campo', 'VER'))).toBe(false)
  })

  it.each(VISTAS_EXPORTE.map((v) => v.vista))('el exporte nocturno puede leer %s', async (vista) => {
    await expect(nueva.comoServicio((tx) => tx.query(`select * from public.${vista} limit 5`))).resolves.toBeDefined()
  })
})
