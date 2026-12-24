// @vitest-environment node
/**
 * La app publicada sigue abierta unos minutos con la base ya actualizada, y un celular puede tardar días en traer la
 * versión nueva. Por eso las migraciones 0023 en adelante no quitan nada de lo que ya leía: ni columnas, ni su orden,
 * ni su tipo, ni permisos. También se aplican igual si 0014 todavía no está.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { crearBaseDePrueba, type BaseDePrueba } from './harness'

let anterior: BaseDePrueba
let actual: BaseDePrueba
let sinCorreos: BaseDePrueba

// Son tres bases: con la computadora ocupada tardan más que el límite normal. Sin datos base, que aquí no hacen falta.
beforeAll(async () => {
  const comun = { seed: false, permisosAutomaticos: false }
  anterior = await crearBaseDePrueba({ ...comun, migraciones: (archivo) => archivo < '0023' })
  actual = await crearBaseDePrueba(comun)
  sinCorreos = await crearBaseDePrueba({ ...comun, migraciones: (archivo) => !archivo.startsWith('0014') })
}, 180_000)
afterAll(() => Promise.all([anterior, actual, sinCorreos].map((b) => b?.cerrar())))

/** Columnas de cada tabla y vista de public, en orden, con su tipo. */
async function columnas(base: BaseDePrueba): Promise<Map<string, string[]>> {
  const r = await base.db.query<{ nombre: string; columnas: string[] }>(
    `select c.relname as nombre, array_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod) order by a.attnum) as columnas
       from pg_class c join pg_attribute a on a.attrelid = c.oid
      where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v') and a.attnum > 0 and not a.attisdropped
      group by c.relname`,
  )
  return new Map(r.rows.map((f) => [f.nombre, f.columnas]))
}

/** Lo que puede hacer la app con sesión: tablas, vistas y funciones de public. */
async function permisos(base: BaseDePrueba): Promise<string[]> {
  const r = await base.db.query<{ p: string }>(
    `select c.relname || ' ' || accion as p from pg_class c, unnest(array['select', 'insert', 'update', 'delete']) accion
      where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v') and has_table_privilege('authenticated', c.oid, accion)
     union all
     select f.oid::regprocedure::text from pg_proc f
      where f.pronamespace = 'public'::regnamespace and has_function_privilege('authenticated', f.oid, 'execute')
     order by 1`,
  )
  return r.rows.map((f) => f.p)
}

describe('lo que ya leía la app publicada', () => {
  it('sigue ahí: las columnas nuevas van al final y no se pierde ningún permiso', async () => {
    const [antes, ahora] = await Promise.all([columnas(anterior), columnas(actual)])
    expect(antes.size).toBeGreaterThan(20)
    for (const [nombre, lista] of antes) expect(ahora.get(nombre)?.slice(0, lista.length), nombre).toEqual(lista)
    expect(await permisos(actual)).toEqual(expect.arrayContaining(await permisos(anterior)))
  })

  it('ningún límite que hoy avisa se apaga ni cambia de valor, y todos avisan desde la primera ave', async () => {
    const limites = async (base: BaseDePrueba) =>
      (await base.db.query(`select indicador, etapa, centro_id, severidad, valor, activo, por_definir from public.umbrales_alerta where indicador <> 'caida_postura' order by 1, 2, 4`)).rows
    expect(await limites(actual)).toEqual(await limites(anterior))
    const nuevos = await actual.db.query(`select indicador, severidad from public.umbrales_alerta where apagado or minimo_aves <> 0`)
    expect(nuevos.rows).toEqual([{ indicador: 'caida_postura', severidad: 'critica' }])
  })

  it('queda igual con o sin 0014', async () => {
    const [con, sin] = await Promise.all([columnas(actual), columnas(sinCorreos)])
    for (const [nombre, lista] of sin) expect(con.get(nombre), nombre).toEqual(lista)
    const vigentes = async (base: BaseDePrueba) =>
      (await base.db.query('select codigo, version, vigente, esperada_desde::text from public.plantillas_rutina order by 1, 2')).rows
    expect(await vigentes(sinCorreos)).toEqual(await vigentes(actual))
  })
})
