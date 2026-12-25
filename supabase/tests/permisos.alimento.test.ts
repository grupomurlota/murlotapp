// @vitest-environment node
/**
 * Bodega (RF-CEN-10): quién cambia el catálogo de productos y sus otros nombres, y qué existencias, diferencias de
 * conteo y nombres por ligar ve cada quien. Productos y cantidades inventados.
 */
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { crearBaseDePrueba, type BaseDePrueba } from './harness'

let base: BaseDePrueba
let TET = ''
let parvada = ''
const u: Record<string, string> = {}
const plantillas: Record<string, { id: string; version: number }> = {}

async function ver<T>(uid: string, sql: string, params: unknown[] = []): Promise<T[]> {
  return base.comoUsuario(uid, async (tx) => (await tx.query<T>(sql, params)).rows)
}

function fechaMx(dias = 0): string {
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date())
  const [a, m, d] = hoy.split('-').map(Number)
  return new Date(Date.UTC(a!, m! - 1, d! + dias)).toISOString().slice(0, 10)
}

/** Envía una captura de hace `dias` días, hecha a esa hora (de México, sin horario de verano). Regresa lo enviado. */
async function enviar(codigo: string, dias: number, hora: string, datos: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  const fecha = fechaMx(-dias)
  const capturadoEn = new Date(`${fecha}T${hora}:00-06:00`).toISOString()
  const c = {
    id: randomUUID(), tarea_id: null, centro_id: TET, plantilla_id: plantillas[codigo]!.id, plantilla_version: plantillas[codigo]!.version, fecha,
    datos, campos_actualizados_en: Object.fromEntries(Object.keys(datos).map((k) => [k, capturadoEn])), fotos: [], capturado_en: capturadoEn, dispositivo: 'prueba', ...extra,
  }
  await ver(u.resp!, 'select public.enviar_captura($1::jsonb)', [JSON.stringify(c)])
  return c
}

const mover = (dias: number, hora: string, tipo: string, producto: string, cantidad: number | null, unidad = 'kg') =>
  enviar('R-08', dias, hora, { producto, tipo_movimiento: tipo, cantidad, unidad })
const servir = (dias: number, etapa: string, datos: Record<string, unknown>) =>
  enviar('R-02', dias, '08:00', { alimento_etapa: etapa, ...datos }, { parvada_id: parvada })

const existencias = (quien: string, producto: string) =>
  ver<{ unidad: string; existencia: number; esperado: number | null }>(
    quien,
    `select unidad_base as unidad, existencia::float8, esperado_hoy::float8 as esperado from public.v_existencias
      where centro_id = $1 and producto = $2 order by unidad_base`,
    [TET, producto],
  )
const conteos = (quien: string, producto: string) =>
  ver<{ fecha: string; contado: number; esperado: number | null; diferencia: number | null; anterior: string | null }>(
    quien,
    `select fecha::text, contado::float8, esperado::float8, diferencia::float8, conteo_anterior_fecha::text as anterior
       from public.v_conteos_inventario where centro_id = $1 and producto = $2 order by capturado_en`,
    [TET, producto],
  )

async function idInsumo(nombre: string): Promise<string> {
  return (await base.db.query<{ id: string }>('select id from public.insumos where nombre = $1', [nombre])).rows[0]!.id
}

beforeAll(async () => {
  base = await crearBaseDePrueba()
  TET = await base.idCentro('TET')
  u.direccion = await base.crearUsuarioDePrueba('direccion@ejemplo.test', 'direccion', null)
  u.mvz = await base.crearUsuarioDePrueba('mvz@ejemplo.test', 'mvz', null)
  u.compras = await base.crearUsuarioDePrueba('compras@ejemplo.test', 'compras', null)
  u.admin = await base.crearUsuarioDePrueba('admin@ejemplo.test', 'admin_app', null)
  u.resp = await base.crearUsuarioDePrueba('resp.tet@ejemplo.test', 'responsable_centro', 'TET')
  u.campo = await base.crearUsuarioDePrueba('campo.tet@ejemplo.test', 'campo', 'TET')
  u.logistica = await base.crearUsuarioDePrueba('logistica.tet@ejemplo.test', 'logistica', 'TET')
  u.campoCdmx = await base.crearUsuarioDePrueba('campo.cdmx@ejemplo.test', 'campo', 'CDMX')
  for (const f of (await base.db.query<{ codigo: string; id: string; version: number }>('select codigo, id, version from public.plantillas_rutina where vigente')).rows)
    plantillas[f.codigo] = { id: f.id, version: f.version }
  parvada = (
    await base.db.query<{ id: string }>(
      `insert into public.parvadas (centro_id, codigo, fecha_nacimiento, hembras_iniciales, etapa)
       values ($1, 'PRUEBA-1', public.hoy_mx() - 60, 500, 'crecimiento') returning id`,
      [TET],
    )
  ).rows[0]!.id
  const org = await base.db.query<{ id: string }>(`insert into public.organizaciones (tipo, nombre) values ('empresa', 'Empresa Inventada') returning id`)
  u.cliente = await base.crearUsuarioDePrueba('cliente@ejemplo.test', 'cliente_admin', null, { organizacionId: org.rows[0]!.id })
}, 60_000)
afterAll(() => base?.cerrar())

describe('catálogo de productos y otros nombres', () => {
  const ligar = `insert into public.insumos_nombres (nombre, insumo_id) values ($1, $2)
    on conflict (clave) do update set nombre = excluded.nombre, insumo_id = excluded.insumo_id, activo = true returning id, clave`

  const nuevo = `insert into public.insumos (nombre, categoria, unidad_base) values ($1, 'otro', 'kg') returning id`

  it('la tabla nueva tiene RLS y auditoría; anon no la lee y nadie borra', async () => {
    const r = await base.db.query(
      `select c.relrowsecurity as rls,
              exists (select 1 from pg_trigger g join pg_proc p on p.oid = g.tgfoid where g.tgrelid = c.oid and p.proname = 'auditar') as auditada,
              has_table_privilege('anon', c.oid, 'select') as anon, has_table_privilege('authenticated', c.oid, 'delete') as borra
         from pg_class c where c.oid = 'public.insumos_nombres'::regclass`,
    )
    expect(r.rows).toEqual([{ rls: true, auditada: true, anon: false, borra: false }])
    await expect(base.comoAnon((tx) => tx.query('select * from public.insumos_nombres'))).rejects.toThrow(/permission denied/)
  })

  it('solo compras y el administrador de la app agregan otro nombre; un cliente no los ve', async () => {
    const maiz = await idInsumo('Maíz')
    for (const quien of ['resp', 'campo', 'logistica', 'mvz', 'direccion', 'cliente'])
      await expect(ver(u[quien]!, ligar, [`Nombre de ${quien}`, maiz]), quien).rejects.toThrow(/row-level security/)
    expect(await ver(u.compras!, ligar, ['Grano  Inventado', maiz])).toMatchObject([{ clave: 'grano inventado' }])
    expect(await ver(u.admin!, ligar, ['Grano Dos', maiz])).toHaveLength(1)
    expect((await ver(u.campoCdmx!, 'select * from public.insumos_nombres')).length).toBeGreaterThan(0)
    expect(await ver(u.cliente!, 'select * from public.insumos_nombres')).toEqual([])
    expect(await ver(u.resp!, 'update public.insumos_nombres set activo = false returning id')).toEqual([])
  })

  it('un nombre desligado se vuelve a ligar a otro producto y queda una sola fila', async () => {
    const [maiz, soya] = [await idInsumo('Maíz'), await idInsumo('Pasta de soya')]
    await ver(u.compras!, ligar, ['Revuelto Inventado', maiz])
    await ver(u.compras!, `update public.insumos_nombres set activo = false where clave = 'revuelto inventado'`)
    const deQuien = async () => (await ver<{ r: string | null }>(u.campo!, `select public.insumo_de_nombre('REVUELTO inventado') as r`))[0]!.r
    expect(await deQuien()).toBeNull()
    await ver(u.compras!, ligar, ['revuelto  INVENTADO', soya])
    expect(await deQuien()).toBe(soya)
    expect(await ver(u.compras!, `select insumo_id, activo from public.insumos_nombres where clave = 'revuelto inventado'`)).toEqual([{ insumo_id: soya, activo: true }])
  })

  it('al cambiar el nombre de un producto, el anterior lo sigue reconociendo, aunque antes se hubiera ligado a otro; y puede volver a llamarse como antes', async () => {
    const maiz = await idInsumo('Maíz')
    // Antes de tener producto propio, «forraje prueba» estuvo ligado a otro.
    await ver(u.compras!, ligar, ['forraje prueba', maiz])
    await ver(u.compras!, `update public.insumos_nombres set activo = false where clave = 'forraje prueba'`)
    const [{ id }] = (await ver<{ id: string }>(u.compras!, nuevo, ['Forraje Prueba'])) as [{ id: string }]
    const llamar = (nombre: string) => ver(u.compras!, 'update public.insumos set nombre = $2 where id = $1 returning nombre', [id, nombre])
    await llamar('Forraje Inventado')
    expect(await ver(u.campo!, `select public.insumo_de_nombre('FORRAJE prueba') as viejo, public.insumo_de_nombre('forraje inventado') as nuevo`)).toEqual([{ viejo: id, nuevo: id }])
    // Cambiar solo un acento o una mayúscula no deja otro nombre.
    await llamar('FORRAJE Inventado')
    expect(await ver(u.compras!, `select 1 from public.insumos_nombres where clave = 'forraje inventado'`)).toEqual([])
    expect(await llamar('Forraje Prueba')).toEqual([{ nombre: 'Forraje Prueba' }])
    expect(await llamar('Forraje Inventado')).toEqual([{ nombre: 'Forraje Inventado' }])
  })

  it('un producto nuevo o con otro nombre no toma el de otro, ni un nombre ligado a otro; el mensaje dice de cuál', async () => {
    const [soya, salvado] = [await idInsumo('Pasta de soya'), await idInsumo('Salvado')]
    const renombrar = 'update public.insumos set nombre = $2 where id = $1 returning id'
    const yaExiste = { code: '23505', detail: 'nombre_de_insumo', message: 'Ya existe el producto «Maíz». Usa otro nombre.' }
    await expect(ver(u.compras!, nuevo, ['  MAIZ '])).rejects.toMatchObject(yaExiste)
    await expect(ver(u.compras!, renombrar, [soya, 'Maiz'])).rejects.toMatchObject(yaExiste)
    await ver(u.compras!, ligar, ['Cáscara  Prueba', salvado])
    const ligado = { code: '23505', detail: 'nombre_de_insumo', message: '«Cáscara Prueba» ya es otro nombre de «Salvado». Desliga ese nombre o usa uno distinto.' }
    await expect(ver(u.admin!, nuevo, ['Cáscara Prueba'])).rejects.toMatchObject(ligado)
    await expect(ver(u.admin!, renombrar, [soya, 'Cáscara Prueba'])).rejects.toMatchObject(ligado)
    // Desligado ya se puede usar.
    await ver(u.compras!, `update public.insumos_nombres set activo = false where clave = 'cascara prueba'`)
    const [{ id }] = (await ver<{ id: string }>(u.compras!, nuevo, ['Cáscara Prueba'])) as [{ id: string }]
    // De uno inactivo también se avisa: sigue reconociendo su historial.
    await ver(u.compras!, 'update public.insumos set activo = false where id = $1', [id])
    await expect(ver(u.compras!, nuevo, ['cascara prueba'])).rejects.toMatchObject({ message: 'Ya existe el producto «Cáscara Prueba», pero está inactivo. Actívalo o usa otro nombre.' })
    // Tampoco dos iguales en la misma instrucción.
    await expect(ver(u.compras!, `insert into public.insumos (nombre, categoria, unidad_base) values ('Doble Prueba', 'otro', 'kg'), ('Dóble  Prueba', 'otro', 'kg')`)).rejects.toMatchObject({
      message: 'Ya existe el producto «Doble Prueba». Usa otro nombre.',
    })
  })

  it('el nombre propio de un producto no se liga a otro, ni volviendo a ligar una fila desligada', async () => {
    const [maiz, soya] = [await idInsumo('Maíz'), await idInsumo('Pasta de soya')]
    const propio = { code: '23505', detail: 'nombre_de_insumo', message: '«maiz» es el nombre del producto «Maíz»: no se puede ligar a otro.' }
    await expect(ver(u.compras!, ligar, ['maiz', soya])).rejects.toMatchObject(propio)
    expect(await ver(u.compras!, ligar, ['maiz', maiz])).toHaveLength(1)
    await expect(ver(u.compras!, `update public.insumos_nombres set insumo_id = $1 where clave = 'maiz'`, [soya])).rejects.toMatchObject(propio)
    await ver(u.compras!, `update public.insumos_nombres set insumo_id = $1, activo = false where clave = 'maiz'`, [soya])
    await expect(ver(u.compras!, `update public.insumos_nombres set activo = true where clave = 'maiz'`)).rejects.toMatchObject(propio)
    expect(await ver(u.campo!, `select public.insumo_de_nombre('maiz') as r`)).toEqual([{ r: maiz }])
  })

  it('los cambios de nombre van de uno en uno: cada instrucción aparta el catálogo antes de revisar', async () => {
    const apartados = `select count(*)::int as n from pg_locks where locktype = 'advisory' and granted`
    const alEscribir = (sql: string) =>
      base.comoUsuario(u.compras!, async (tx) => {
        await tx.query(sql)
        return (await tx.query<{ n: number }>(apartados)).rows[0]!.n
      })
    // Sin filas que cambiar también se aparta: va antes de tomar ningún renglón.
    expect(await alEscribir(`update public.insumos set nombre = 'Nada' where false`)).toBe(1)
    expect(await alEscribir(`update public.insumos_nombres set activo = false where false`)).toBe(1)
    expect(await alEscribir(`insert into public.insumos (nombre, categoria, unidad_base) select 'Nada', 'otro', 'kg' where false`)).toBe(1)
    expect(await alEscribir(`update public.insumos set unidad_habitual = null where false`)).toBe(0)
  })

  it('la etapa solo va en alimentos y los del catálogo inicial ya la traen', async () => {
    const r = await base.db.query(`select nombre, etapa_alimento as etapa from public.insumos where etapa_alimento is not null order by nombre`)
    expect(r.rows).toEqual([
      { nombre: 'Alimento crecimiento', etapa: 'crecimiento' }, { nombre: 'Alimento desarrollo', etapa: 'desarrollo' }, { nombre: 'Alimento iniciador', etapa: 'iniciador' },
      { nombre: 'Alimento postura', etapa: 'postura' }, { nombre: 'Alimento reproductora', etapa: 'reproductora' },
    ])
    await expect(ver(u.compras!, `update public.insumos set etapa_alimento = 'postura' where nombre = 'Maíz'`)).rejects.toThrow(/check constraint/)
    await expect(ver(u.compras!, `update public.insumos set unidad_habitual = 'tarimas' where nombre = 'Maíz'`)).rejects.toThrow(/check constraint/)
  })

  it('el día de conteo es lunes mientras no se diga otro; lo cambian dirección y el administrador de la app, no el responsable', async () => {
    const cambiar = (dia: number) => `update public.centros set dia_conteo = ${dia} where id = '${TET}' returning dia_conteo`
    expect(await ver(u.resp!, 'select dia_conteo from public.centros where id = $1', [TET])).toEqual([{ dia_conteo: 1 }])
    expect(await ver(u.resp!, cambiar(3))).toEqual([])
    expect(await ver(u.direccion!, cambiar(3))).toEqual([{ dia_conteo: 3 }])
    for (const quien of ['resp', 'campo', 'logistica', 'compras']) expect(await ver(u[quien]!, cambiar(5)), quien).toEqual([])
    expect(await ver(u.admin!, cambiar(4))).toEqual([{ dia_conteo: 4 }])
    await expect(ver(u.direccion!, cambiar(7))).rejects.toThrow(/check constraint/)
  })
})

describe('existencias y diferencia de cada conteo', () => {
  it('la diferencia del conteo descuenta lo servido entre los dos', async () => {
    const prod = 'Alimento crecimiento'
    await mover(5, '09:00', 'conteo', prod, 100)
    // Lo servido el día del conteo ya no se descuenta: se cuenta después de dar de comer.
    await servir(5, 'crecimiento', { alimento_cantidad: 7, alimento_unidad: 'kg', alimento_kg: 7 })
    await mover(4, '09:00', 'entrada', prod, 2, 'bulto_50')
    await servir(3, 'crecimiento', { alimento_cantidad: 20, alimento_unidad: 'kg', alimento_kg: 20 })
    await servir(2, 'crecimiento', { alimento_cantidad: 25, alimento_unidad: 'kg', alimento_kg: 25 })
    expect(await existencias(u.resp!, prod)).toEqual([{ unidad: 'kg', existencia: 200, esperado: 155 }])
    await mover(1, '09:00', 'conteo', prod, 150)
    expect(await conteos(u.resp!, prod)).toEqual([
      { fecha: fechaMx(-5), contado: 100, esperado: null, diferencia: null, anterior: null },
      { fecha: fechaMx(-1), contado: 150, esperado: 155, diferencia: -5, anterior: fechaMx(-5) },
    ])
    expect(await existencias(u.resp!, prod)).toEqual([{ unidad: 'kg', existencia: 150, esperado: 150 }])
  })

  it('corregir un conteo no borra lo que entró después', async () => {
    const conteo = await mover(4, '09:00', 'conteo', 'Maíz', 80)
    await mover(3, '09:00', 'entrada', 'Maíz', 20)
    const despues = new Date().toISOString()
    await ver(u.resp!, 'select public.enviar_captura($1::jsonb)', [
      JSON.stringify({ ...conteo, datos: { ...conteo.datos, cantidad: 90 }, campos_actualizados_en: { cantidad: despues }, capturado_en: despues }),
    ])
    expect(await existencias(u.resp!, 'Maíz')).toEqual([{ unidad: 'kg', existencia: 110, esperado: 110 }])
    // Y el conteo que sigue se compara con lo corregido.
    await mover(2, '09:00', 'conteo', 'Maíz', 100)
    expect((await conteos(u.resp!, 'Maíz'))[1]).toMatchObject({ contado: 100, esperado: 110, diferencia: -10 })
  })

  it('sin ligar no hay comparación', async () => {
    await mover(3, '10:00', 'conteo', 'Alimento Inventado', 50)
    await mover(2, '10:00', 'conteo', 'Alimento Inventado', 60)
    expect(await existencias(u.resp!, 'Alimento Inventado')).toEqual([{ unidad: 'kg', existencia: 60, esperado: null }])
    expect((await conteos(u.resp!, 'Alimento Inventado')).map((c) => c.esperado)).toEqual([null, null])
  })

  it('sin conteo no hay esperado, un conteo sin cantidad no es un cero y contar 0 sí', async () => {
    await mover(3, '11:00', 'entrada', 'Salvado', 30)
    await mover(2, '11:00', 'conteo', 'Salvado', null)
    expect(await existencias(u.resp!, 'Salvado')).toEqual([{ unidad: 'kg', existencia: 30, esperado: null }])
    expect(await conteos(u.resp!, 'Salvado')).toEqual([])
    await mover(1, '11:00', 'conteo', 'Salvado', 0)
    expect(await existencias(u.resp!, 'Salvado')).toEqual([{ unidad: 'kg', existencia: 0, esperado: 0 }])
  })

  it('un costal de 40 sin kilos calculados también cuenta como servido', async () => {
    const c = await servir(2, 'desarrollo', { alimento_cantidad: 2, alimento_unidad: 'costal_40' })
    expect(await ver(u.resp!, 'select etapa_alimento, kg::float8, como from public.v_alimento_servido where captura_id = $1', [c.id])).toEqual([
      { etapa_alimento: 'desarrollo', kg: 80, como: null },
    ])
  })

  it('con dos productos de la misma etapa no se sabe cuál se sirvió', async () => {
    await base.db.query(`insert into public.insumos (nombre, categoria, unidad_base, etapa_alimento) values ('Alimento Iniciador Dos', 'alimento', 'kg', 'iniciador'), ('Alimento Sin Etapa', 'alimento', 'kg', null)`)
    await mover(3, '12:00', 'conteo', 'Alimento iniciador', 40)
    expect((await existencias(u.resp!, 'Alimento iniciador'))[0]?.esperado).toBe(40)
    await mover(2, '12:00', 'entrada', 'Alimento Iniciador Dos', 10)
    expect((await existencias(u.resp!, 'Alimento iniciador'))[0]).toMatchObject({ existencia: 40, esperado: null })
    await mover(2, '12:00', 'conteo', 'Alimento Sin Etapa', 15)
    expect((await existencias(u.resp!, 'Alimento Sin Etapa'))[0]).toMatchObject({ existencia: 15, esperado: null })
  })

  it('otro nombre junta la existencia al ligarlo', async () => {
    await mover(2, '13:00', 'conteo', 'Alimento postura', 70)
    await mover(1, '13:00', 'entrada', 'Mezcla Prueba', 10)
    const porLigar = () => ver(u.compras!, `select producto, veces, centros, ultima_fecha::text from public.v_nombres_por_ligar where producto_clave = 'mezcla prueba'`)
    expect(await porLigar()).toEqual([{ producto: 'Mezcla Prueba', veces: 1, centros: 1, ultima_fecha: fechaMx(-1) }])
    expect((await existencias(u.resp!, 'Alimento postura'))[0]?.existencia).toBe(70)
    await ver(u.compras!, 'insert into public.insumos_nombres (nombre, insumo_id) values ($1, $2)', ['mezcla  PRUEBA', await idInsumo('Alimento postura')])
    expect(await porLigar()).toEqual([])
    expect(await existencias(u.resp!, 'Alimento postura')).toEqual([{ unidad: 'kg', existencia: 80, esperado: 80 }])
  })

  it('lo que no está en el catálogo se junta aunque cambien los acentos o los espacios, y se lee como se escribió la última vez', async () => {
    await mover(4, '16:00', 'conteo', 'Polvo Prueba', 30)
    await mover(3, '16:00', 'entrada', 'Pólvo  Prueba', 12)
    await mover(2, '16:00', 'conteo', 'POLVO PRUEBA', 40)
    await mover(1, '16:00', 'salida', 'Pólvo Prueba', 5)
    // Otra unidad va aparte, pero con el mismo nombre.
    await mover(5, '16:00', 'entrada', 'polvo prueba', 3, 'piezas')
    const suyas = (vista: string, orden: string) =>
      ver(u.resp!, `select * from public.${vista} where centro_id = $1 and public.clave_insumo(producto) = 'polvo prueba' order by ${orden}`, [TET])
    const nombre = { producto: 'Pólvo Prueba', producto_clave: 'pólvo prueba' }
    expect(await suyas('v_existencias', 'unidad_base')).toMatchObject([
      { ...nombre, unidad_base: 'kg', existencia: '35.000', esperado_hoy: null },
      { ...nombre, unidad_base: 'piezas', existencia: '3.000', esperado_hoy: null },
    ])
    expect(await suyas('v_conteos_inventario', 'capturado_en')).toMatchObject([
      { ...nombre, contado: '30.000', conteo_anterior_fecha: null },
      { ...nombre, contado: '40.000', esperado: null, conteo_anterior_fecha: expect.anything() },
    ])
    expect(await ver(u.compras!, `select producto, veces from public.v_nombres_por_ligar where producto_clave = 'polvo prueba'`)).toEqual([{ producto: 'Pólvo Prueba', veces: 5 }])
  })

  it('litros y kilos no se suman', async () => {
    await mover(2, '14:00', 'conteo', 'Producto Prueba', 5, 'litros')
    await mover(1, '14:00', 'conteo', 'Producto Prueba', 40)
    expect(await existencias(u.resp!, 'Producto Prueba')).toEqual([
      { unidad: 'kg', existencia: 40, esperado: null },
      { unidad: 'litros', existencia: 5, esperado: null },
    ])
  })

  it('no se ve lo que no toca: sin ver las bitácoras, lo esperado de alimento es nulo y no un número a medias', async () => {
    await mover(3, '15:00', 'conteo', 'Cajas', 12, 'piezas')
    await mover(2, '15:00', 'salida', 'Cajas', 2, 'piezas')
    expect(await existencias(u.logistica!, 'Alimento crecimiento')).toEqual([{ unidad: 'kg', existencia: 150, esperado: null }])
    expect((await conteos(u.logistica!, 'Alimento crecimiento')).map((c) => [c.contado, c.esperado, c.diferencia])).toEqual([[100, null, null], [150, null, null]])
    expect(await existencias(u.logistica!, 'Cajas')).toEqual([{ unidad: 'piezas', existencia: 10, esperado: 10 }])
    for (const quien of ['campo', 'mvz', 'compras', 'direccion', 'admin']) expect((await existencias(u[quien]!, 'Alimento crecimiento'))[0]?.esperado, quien).toBe(150)
    const servicio = await base.comoServicio((tx) => tx.query(`select esperado::float8 from public.v_conteos_inventario where producto = 'Alimento crecimiento' and esperado is not null`))
    expect(servicio.rows).toEqual([{ esperado: 155 }])
    for (const vista of ['v_alimento_servido', 'v_existencias', 'v_conteos_inventario', 'v_movimientos_inventario', 'v_tramos_inventario', 'v_nombres_por_ligar']) {
      const filtro = vista === 'v_nombres_por_ligar' ? '' : ` where centro_id = '${TET}'`
      expect((await ver(u.resp!, `select 1 from public.${vista}${filtro}`)).length, vista).toBeGreaterThan(0)
      expect(await ver(u.campoCdmx!, `select 1 from public.${vista}${filtro}`), vista).toEqual([])
      await expect(base.comoAnon((tx) => tx.query(`select 1 from public.${vista}`)), vista).rejects.toThrow(/permission denied/)
    }
  })
})

describe('bitácoras sin agua y con alimento pesado o calculado', () => {
  it('sin agua, la postura, la mortalidad y el alimento cuentan igual; una bitácora de la versión 1 se sigue aceptando', async () => {
    const parvadaR = (
      await base.db.query<{ id: string }>(
        `insert into public.parvadas (centro_id, codigo, fecha_nacimiento, hembras_iniciales, machos_iniciales, etapa) values ($1, 'PRUEBA-AGUA', $2, 200, 20, 'reproductora') returning id`,
        [TET, fechaMx(-300)],
      )
    ).rows[0]!.id
    const v1 = (await base.db.query<{ id: string }>(`select id from public.plantillas_rutina where codigo = 'R-01' and version = 1 and not vigente`)).rows[0]!.id
    expect(plantillas['R-01']!.version).toBe(2)
    const datos = {
      parvada: parvadaR, hembras_presentes: 200, machos_presentes: 20, mortalidad_hembras: 2, mortalidad_machos: 0, alimento_tipo: 'macho',
      huevo_primera_incubable: 150, total_huevo: 150, porcentaje_postura: 75, alimento_cantidad: 1, alimento_unidad: 'costal_25', alimento_kg: 25,
    }
    const anterior = await enviar('R-01', 2, '18:00', { ...datos, agua_litros: 50 }, { parvada_id: parvadaR, plantilla_id: v1, plantilla_version: 1 })
    const nueva = await enviar('R-01', 1, '18:00', { ...datos, alimento_como: 'calculado' }, { parvada_id: parvadaR })
    const dia = { aves: 220, mortalidad: 2, mortalidad_pct: 0.91, postura: 75, kg: 25 }
    expect(
      await ver(
        u.resp!,
        `select aves::int, mortalidad::int, porcentaje_mortalidad::float8 as mortalidad_pct, porcentaje_postura::float8 as postura, alimento_kg::float8 as kg
           from public.v_indicadores_parvada_dia where parvada_id = $1 order by fecha`,
        [parvadaR],
      ),
    ).toEqual([dia, dia])
    expect(await ver(u.resp!, 'select captura_id, kg::float8, como from public.v_alimento_servido where parvada_id = $1 order by fecha', [parvadaR])).toEqual([
      { captura_id: anterior.id, kg: 25, como: null },
      { captura_id: nueva.id, kg: 25, como: 'calculado' },
    ])
    // Corregir la de la versión 1 (como versión 1) la deja con su versión y recalcula sus kilos.
    const hora = new Date(Date.parse(anterior.capturado_en) + 3_600_000).toISOString()
    await ver(u.resp!, 'select public.enviar_captura($1::jsonb)', [
      JSON.stringify({ ...anterior, datos: { alimento_cantidad: 2 }, campos_actualizados_en: { alimento_cantidad: hora }, capturado_en: hora }),
    ])
    expect(await ver(u.resp!, `select plantilla_version as version, datos ->> 'alimento_kg' as kg, datos ->> 'agua_litros' as agua from public.capturas where id = $1`, [anterior.id])).toEqual([{ version: 1, kg: '50', agua: '50' }])
  })
})

describe('la misma bitácora en dos celulares', () => {
  it('con la misma versión se juntan; con dos versiones, la segunda se rechaza: por eso las rutinas se cambian con «Por enviar» vacío (supabase/APLICAR.md, 15.4 y 15.5)', async () => {
    const version1 = (await base.db.query<{ id: string }>(`select id from public.plantillas_rutina where codigo = 'R-02' and version = 1`)).rows[0]!.id
    const id = (await base.db.query<{ id: string }>(`select public.id_tarea($1, 'R-02', $2::date, $3) as id`, [TET, fechaMx(-3), parvada])).rows[0]!.id
    const comun = { id, tarea_id: id, parvada_id: parvada }
    await enviar('R-02', 3, '08:00', { mortalidad: 1 }, { ...comun, dispositivo: 'responsable' })
    await expect(enviar('R-02', 3, '09:00', { alimento_cantidad: 2 }, { ...comun, plantilla_id: version1, plantilla_version: 1, dispositivo: 'campo' })).rejects.toThrow(/Ya hay una captura con este id/)
    await enviar('R-02', 3, '09:00', { alimento_cantidad: 2 }, { ...comun, dispositivo: 'campo' })
    expect(await ver(u.resp!, `select (datos ->> 'mortalidad')::int as mortalidad, (datos ->> 'alimento_cantidad')::int as alimento from public.capturas where id = $1`, [id])).toEqual([{ mortalidad: 1, alimento: 2 }])
  })
})

describe('un catálogo que ya traía dos productos con el mismo nombre', () => {
  let previa: BaseDePrueba
  beforeAll(async () => {
    previa = await crearBaseDePrueba({ migraciones: (archivo) => archivo < '0027' })
  }, 60_000)
  afterAll(() => previa?.cerrar())

  it('0027 se aplica sin cambiar nada; solo se rechaza un conflicto nuevo y el que ya estaba se puede arreglar', async () => {
    const DOS = `nombre in ('Maíz', 'Maiz', 'Maíz Molido')`
    const leer = async () => (await previa.db.query(`select id, nombre, categoria, unidad_base, activo, creado_en from public.insumos order by id`)).rows
    await previa.db.exec(`insert into public.insumos (nombre, categoria, unidad_base, creado_en) values ('Maiz', 'otro', 'piezas', now() + interval '1 minute')`)
    const antes = await leer()
    await previa.db.exec(readFileSync(new URL('../migrations/0027_alimento_catalogo.sql', import.meta.url), 'utf8'))
    expect(await leer()).toEqual(antes)

    const deQuien = async () => (await previa.db.query(`select i.nombre from public.insumos i where i.id = public.insumo_de_nombre('MAÍZ')`)).rows
    expect(await deQuien()).toEqual([{ nombre: 'Maíz' }])
    // La consulta de supabase/APLICAR.md, 15.2, los encuentra; el primero es el que cuenta.
    const repetidos = await previa.db.query(`select string_agg(nombre, ' / ' order by activo desc, creado_en, id) as repetidos from public.insumos
      group by public.clave_insumo(nombre) having count(*) > 1`)
    expect(repetidos.rows).toEqual([{ repetidos: 'Maíz / Maiz' }])
    await expect(previa.db.query(`insert into public.insumos (nombre, categoria, unidad_base) values ('Máiz', 'otro', 'kg')`)).rejects.toThrow('Ya existe el producto «Maíz».')
    // Guardar los demás datos manda también el nombre, sin cambiarlo.
    await previa.db.query(`update public.insumos set nombre = nombre, activo = false where nombre = 'Maiz'`)
    // Al cambiarle el nombre, el anterior se queda con el otro producto.
    await previa.db.query(`update public.insumos set nombre = 'Maíz Molido' where nombre = 'Maiz'`)
    expect((await previa.db.query(`select nombre, activo from public.insumos where ${DOS} order by nombre`)).rows).toEqual([{ nombre: 'Maíz', activo: true }, { nombre: 'Maíz Molido', activo: false }])
    expect((await previa.db.query('select * from public.insumos_nombres')).rows).toEqual([])
    expect(await deQuien()).toEqual([{ nombre: 'Maíz' }])
  })
})
