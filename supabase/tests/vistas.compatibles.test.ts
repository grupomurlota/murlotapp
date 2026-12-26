// @vitest-environment node
/**
 * La app publicada sigue abierta unos minutos con la base ya actualizada, y un celular puede tardar días en traer la
 * versión nueva. Por eso las migraciones 0023 en adelante no quitan nada de lo que ya leía: ni columnas, ni su orden,
 * ni su tipo, ni permisos. También se aplican igual si 0014 todavía no está.
 */
import { randomUUID } from 'node:crypto'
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
    // 0050 sí los quita: la app publicada nunca escribió ahí, y una versión de rutina ya usada no se altera.
    const quitados = ['plantillas_rutina insert', 'plantillas_rutina update']
    expect(await permisos(actual)).toEqual(expect.arrayContaining((await permisos(anterior)).filter((p) => !quitados.includes(p))))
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

/**
 * La misma bodega, capturada como la captura la app publicada, en la base de antes y en la nueva sin sus rutinas nuevas:
 * así está la base mientras los celulares traen la versión nueva de la app.
 */
describe('la bodega de la app publicada', () => {
  let antes: BaseDePrueba
  let despues: BaseDePrueba

  beforeAll(async () => {
    antes = await crearBaseDePrueba({ permisosAutomaticos: false, migraciones: (archivo) => archivo < '0027' })
    despues = await crearBaseDePrueba({ permisosAutomaticos: false, migraciones: (archivo) => archivo < '0029' })
  }, 120_000)
  afterAll(() => Promise.all([antes, despues].map((b) => b?.cerrar())))

  const EXISTENCIAS = 'select producto_clave, producto, unidad_base, categoria, existencia::float8, ultimo_conteo_fecha::text, ultimo_movimiento_fecha::text from public.v_existencias order by 1, 3'

  /** Con qué capturar y leer como la persona responsable de ese centro, con las rutinas vigentes. */
  async function entrar(base: BaseDePrueba, codigoCentro: 'TET' | 'VER') {
    const centro = await base.idCentro(codigoCentro)
    const resp = await base.crearUsuarioDePrueba(`resp.${codigoCentro.toLowerCase()}@ejemplo.test`, 'responsable_centro', codigoCentro)
    const parvada = (
      await base.db.query<{ id: string }>(
        `insert into public.parvadas (centro_id, codigo, fecha_nacimiento, hembras_iniciales, etapa) values ($1, 'PRUEBA-1', public.hoy_mx() - 60, 500, 'crecimiento') returning id`,
        [centro],
      )
    ).rows[0]!.id
    const vigentes = (await base.db.query<{ codigo: string; id: string; version: number }>(`select codigo, id, version from public.plantillas_rutina where vigente and codigo in ('R-01', 'R-02', 'R-08') order by 1`)).rows
    const enviar = async (codigo: string, dias: number, datos: Record<string, unknown>) => {
      const plantilla = vigentes.find((p) => p.codigo === codigo)!
      const [{ fecha }] = (await base.db.query<{ fecha: string }>('select (public.hoy_mx() - $1::int)::text as fecha', [dias])).rows as [{ fecha: string }]
      const hora = new Date(`${fecha}T09:00:00-06:00`).toISOString()
      const captura = {
        id: randomUUID(), tarea_id: null, centro_id: centro, plantilla_id: plantilla.id, plantilla_version: plantilla.version, fecha, parvada_id: codigo === 'R-02' ? parvada : null,
        datos, campos_actualizados_en: Object.fromEntries(Object.keys(datos).map((k) => [k, hora])), fotos: [], capturado_en: hora, dispositivo: 'prueba',
      }
      await base.comoUsuario(resp, (tx) => tx.query('select public.enviar_captura($1::jsonb)', [JSON.stringify(captura)]))
    }
    const mover = (dias: number, tipo_movimiento: string, producto: string, cantidad: number, unidad: string, kilos?: number) =>
      enviar('R-08', dias, { producto, tipo_movimiento, cantidad, unidad, ...(kilos === undefined ? {} : { cantidad_kg: kilos }) })
    const leer = (sql: string) => base.comoUsuario(resp, async (tx) => (await tx.query(sql)).rows)
    return { vigentes, enviar, mover, leer }
  }

  /** Captura unos días de bodega y bitácora, y lee lo que lee la app publicada. */
  async function capturarYLeer(base: BaseDePrueba) {
    const { vigentes, enviar, mover, leer } = await entrar(base, 'TET')
    await mover(6, 'conteo', 'Alimento crecimiento', 500, 'kg', 500)
    await mover(5, 'entrada', ' Alimento crecimiento ', 4, 'bulto_25', 100)
    await mover(5, 'conteo', 'Maíz', 90, 'kg', 90)
    await mover(4, 'salida', 'Maíz', 1, 'bulto_20', 20)
    await mover(4, 'conteo', 'Cajas', 30, 'piezas')
    await mover(3, 'consumo', 'Cajas', 4, 'piezas')
    await mover(3, 'conteo', 'Producto Prueba', 12, 'kg', 12)
    await enviar('R-02', 3, { alimento_etapa: 'crecimiento', alimento_cantidad: 2, alimento_unidad: 'costal_20', alimento_kg: 40, agua_litros: 80 })
    await enviar('R-02', 2, { alimento_etapa: 'crecimiento', alimento_cantidad: 50, alimento_unidad: 'kg', alimento_kg: 50, agua_litros: 100 })

    return {
      versiones: vigentes.map((p) => `${p.codigo}@${p.version}`),
      existencias: await leer(EXISTENCIAS),
      movimientos: await leer('select fecha::text, capturado_en, producto, producto_clave, tipo, cantidad::float8, unidad, cantidad_base::float8, unidad_base, categoria from public.v_movimientos_inventario order by capturado_en, producto_clave, tipo'),
      dias: await leer('select existencia_kg::float8, consumo_diario_kg::float8, ultimo_conteo::text from public.v_dias_alimento'),
      // La app publicada pide los productos por estas columnas.
      productos: await leer('select nombre, categoria, unidad_base from public.insumos where activo order by nombre'),
    }
  }

  it('da las mismas existencias, movimientos y días de alimento, y sus rutinas siguen vigentes', async () => {
    const [previa, nueva] = [await capturarYLeer(antes), await capturarYLeer(despues)]
    expect(previa.versiones).toEqual(['R-01@1', 'R-02@1', 'R-08@1'])
    expect(previa.existencias).toHaveLength(4)
    expect(previa.dias).toEqual([{ existencia_kg: 510, consumo_diario_kg: 45, ultimo_conteo: expect.any(String) }])
    expect(nueva).toEqual(previa)
  })

  it('solo cambia lo que dice supabase/APLICAR.md, 15.2: lo escrito de otra forma se junta, con el nombre del catálogo o el último escrito', async () => {
    const leerDe = async (base: BaseDePrueba) => {
      const { mover, leer } = await entrar(base, 'VER')
      await mover(5, 'conteo', 'Maíz', 90, 'kg', 90)
      await mover(4, 'salida', 'maiz', 20, 'kg', 20)
      await mover(5, 'conteo', 'Meláza Prueba', 50, 'kg', 50)
      await mover(3, 'entrada', 'Melaza  Prueba', 8, 'kg', 8)
      await mover(2, 'salida', 'Melaza Prueba', 6, 'kg', 6)
      // El aceite se lleva en litros: 1 kilo cuenta como 1 litro.
      await mover(2, 'conteo', 'Aceite', 6, 'kg', 6)
      // Escrito siempre igual, no cambia: ni su acento.
      await mover(2, 'conteo', 'Pólvo Prueba', 7, 'kg', 7)
      return ((await leer(EXISTENCIAS)) as { producto_clave: string; producto: string; existencia: number; unidad_base: string }[])
        .map((e) => [e.producto_clave, e.producto, e.existencia, e.unidad_base] as const)
        .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    }
    expect(await leerDe(antes)).toEqual([
      ['aceite', 'Aceite', 6, 'kg'], ['maiz', 'maiz', -20, 'kg'], ['maíz', 'Maíz', 90, 'kg'],
      ['melaza  prueba', 'Melaza  Prueba', 8, 'kg'], ['melaza prueba', 'Melaza Prueba', -6, 'kg'], ['meláza prueba', 'Meláza Prueba', 50, 'kg'],
      ['pólvo prueba', 'Pólvo Prueba', 7, 'kg'],
    ])
    expect(await leerDe(despues)).toEqual([
      ['aceite', 'Aceite', 6, 'litros'], ['maíz', 'Maíz', 70, 'kg'], ['melaza prueba', 'Melaza Prueba', 52, 'kg'], ['pólvo prueba', 'Pólvo Prueba', 7, 'kg'],
    ])
  })
})
