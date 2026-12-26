// @vitest-environment node
/**
 * Datos por revisar (0049, RF-CEN-07): cada regla, quién los ve y los aclara, y que no son alertas ni detienen una
 * captura. Todo inventado.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { crearBaseDePrueba, type BaseDePrueba } from './harness'

let base: BaseDePrueba
let VER = ''
let CDMX = ''
let HOY = ''
const u = { direccion: '', mvz: '', responsable: '', logistica: '', admin: '', campo: '', compras: '', comercial: '', administracion: '', formacion: '', respCdmx: '', cliente: '' }

interface Hallazgo {
  clave: string
  regla: string
  tipo: string
  centro_id: string
  parvada_id: string | null
  area_id: string | null
  lugar: string
  captura_id: string
  desde: string
  hasta: string
  cuantas: number
  km_antes: number | null
  km_despues: number | null
  motivo: string | null
  revisado_por: string | null
}

const dia = (dias: number) => new Date(Date.parse(`${HOY}T12:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10)
const hora = (dias: number, hhmm = '18:00') => `${dia(dias)}T${hhmm}:00.000Z`
const codigo = (accion: Promise<unknown>): Promise<string> =>
  accion.then(
    () => 'ok',
    (error: { code?: string }) => error.code ?? String(error),
  )
const consultar = async <T>(yo: string, sql: string, params: unknown[] = []): Promise<T[]> => (await base.comoUsuario(yo, (tx) => tx.query<T>(sql, params))).rows
const ver = async (yo: string, filtro: (h: Hallazgo) => boolean = () => true) =>
  (await consultar<{ f: Hallazgo }>(yo, 'select to_jsonb(v) as f from public.v_datos_por_revisar v order by clave')).map((r) => r.f).filter(filtro)

let cuenta = 0
/** Una parvada o un área nueva por prueba: así ninguna mueve los hallazgos de otra. */
async function parvada(centro = VER): Promise<string> {
  cuenta += 1
  return (
    await base.db.query<{ id: string }>(
      `insert into public.parvadas (centro_id, codigo, fecha_nacimiento, hembras_iniciales, machos_iniciales, etapa) values ($1, $2, '2026-01-05', 500, 50, 'reproductora') returning id`,
      [centro, `PRUEBA-${cuenta}`],
    )
  ).rows[0]!.id
}
async function area(centro = VER): Promise<string> {
  cuenta += 1
  return (await base.db.query<{ id: string }>(`insert into public.areas (centro_id, nombre, tipo_area) values ($1, $2, 'caseta') returning id`, [centro, `Caseta ${cuenta}`])).rows[0]!.id
}

const R01 = {
  hembras_presentes: 400, machos_presentes: 40, mortalidad_hembras: 1, mortalidad_machos: 0, alimento_tipo: 'reproductora', alimento_cantidad: 2,
  alimento_unidad: 'costal_20', alimento_kg: 40, alimento_como: 'pesado', huevo_primera_incubable: 200, huevo_primera_no_incubable: 10, huevo_jumbo: 0,
  huevo_canica: 0, huevo_fragil: 0, huevo_deforme: 0, huevo_roto: 2, huevo_picado: 1,
}
const R02 = { hembras_presentes: 500, mortalidad: 1, alimento_etapa: 'crecimiento', alimento_cantidad: 30, alimento_unidad: 'kg', alimento_kg: 30, alimento_como: 'pesado', comportamiento: 'normal' }
const R03 = { huevo_primera: 300, huevo_jumbo: 0, huevo_segunda: 2, huevo_fragil: 0, huevo_deforme: 0, huevo_roto: 1, huevo_picado: 0 }

interface Extra {
  lugar?: string
  centro?: string
  version?: number
  hhmm?: string
}
async function capturar(rutina: string, dias: number, datos: Record<string, unknown>, { lugar, centro = VER, version, hhmm = '18:00' }: Extra = {}): Promise<string> {
  const id = randomUUID()
  await base.db.query(
    `insert into public.capturas (id, centro_id, plantilla_id, plantilla_version, parvada_id, area_id, fecha, datos, capturado_en)
     select $1, $2, id, version, case when codigo in ('R-01', 'R-02') then $4::uuid end, case when codigo = 'R-03' then $4::uuid end, $5, $6::text::jsonb, $7
       from public.plantillas_rutina where codigo = $3 and case when $8::int is null then vigente else version = $8::int end`,
    [id, centro, rutina, lugar ?? null, dia(dias), JSON.stringify(datos), hora(dias, hhmm), version ?? null],
  )
  return id
}
const corregir = (id: string, datos: Record<string, unknown>) => base.db.query('update public.capturas set datos = datos || $2::text::jsonb where id = $1', [id, JSON.stringify(datos)])
const viaje = (vehiculo: string, dias: number, km_inicial: unknown, km_final?: unknown, extra: Extra = {}) =>
  capturar('R-14', dias, { vehiculo, chofer: 'Inventado', destino: 'Inventado', km_inicial, ...(km_final === undefined ? {} : { km_final }) }, extra)

async function aclarar(yo: string, regla: string, claves: string[], extra: Record<string, unknown> = {}): Promise<string> {
  const fila: Record<string, unknown> = { id: randomUUID(), centro_id: VER, regla, claves, motivo: 'Así fue (inventado)', hecho_en: new Date().toISOString(), creado_por: yo, ...extra }
  const columnas = Object.keys(fila)
  await consultar(yo, `insert into public.datos_revisados (${columnas.join(', ')}) values (${columnas.map((_, i) => `$${i + 1}`).join(', ')}) on conflict (id) do nothing`, Object.values(fila))
  return fila.id as string
}
/** Los hallazgos de una parvada o un área, sin los demás. */
const deLugar = (lugar: string) => ver(u.responsable, (h) => h.parvada_id === lugar || h.area_id === lugar)
const deVehiculo = (vehiculo: string, yo = u.responsable) => ver(yo, (h) => h.regla === 'km' && h.lugar.toLowerCase() === vehiculo.toLowerCase())
const resumen = (hs: Hallazgo[]) => hs.map((h) => [h.tipo, h.km_antes, h.km_despues]).sort()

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

describe('números que se repiten', () => {
  it('dos bitácoras iguales no salen; tres sí, y un día sin capturar no corta la racha', async () => {
    const p = await parvada()
    await capturar('R-01', -6, R01, { lugar: p })
    await capturar('R-01', -5, R01, { lugar: p })
    expect(await deLugar(p)).toEqual([])
    const ultima = await capturar('R-01', -3, R01, { lugar: p })
    expect(await deLugar(p)).toMatchObject([{ regla: 'repite', cuantas: 3, lugar: `PRUEBA-${cuenta}`, desde: dia(-6), hasta: dia(-3), captura_id: ultima, motivo: null }])
  })

  it('una distinta en medio sí la corta', async () => {
    const p = await parvada()
    for (const [d, muertas] of [[-6, 1], [-5, 1], [-4, 3], [-3, 1], [-2, 1]] as const) await capturar('R-01', d, { ...R01, mortalidad_hembras: muertas }, { lugar: p })
    expect(await deLugar(p)).toEqual([])
  })

  it('una parvada sana no sale aunque coma, beba y tenga la misma temperatura cada día', async () => {
    const [seca, conAgua, chica] = [await parvada(), await parvada(), await parvada()]
    const SIN_HUEVO = Object.fromEntries(Object.keys(R01).filter((k) => k.startsWith('huevo_')).map((k) => [k, 0]))
    for (const d of [-5, -4, -3, -2]) {
      await capturar('R-02', d, { ...R02, mortalidad: 0 }, { lugar: seca })
      await capturar('R-02', d, { ...R02, mortalidad: 0, agua_litros: 100, temperatura_criadora: 30 }, { lugar: conAgua })
      // Pocas gallinas: el mismo huevo de una sola clase varios días puede pasar.
      await capturar('R-01', d, { ...R01, ...SIN_HUEVO, mortalidad_hembras: 0, huevo_primera_incubable: 8, agua_litros: 5 }, { lugar: chica })
    }
    expect([await deLugar(seca), await deLugar(conAgua), await deLugar(chica)]).toEqual([[], [], []])
  })

  it('sale con dos clases de huevo iguales, o con muertes y las mismas aves', async () => {
    const [postura, crecedora] = [await parvada(), await parvada()]
    for (const d of [-4, -3, -2]) {
      await capturar('R-01', d, { ...R01, mortalidad_hembras: 0 }, { lugar: postura })
      await capturar('R-02', d, { ...R02, agua_litros: 100 }, { lugar: crecedora })
    }
    expect(await deLugar(postura)).toMatchObject([{ regla: 'repite', cuantas: 3 }])
    expect(await deLugar(crecedora)).toMatchObject([{ regla: 'repite', cuantas: 3 }])
  })

  it('en R-03 se comparan sus enteros obligatorios, por área', async () => {
    const a = await area()
    for (const d of [-4, -3, -2]) await capturar('R-03', d, R03, { lugar: a })
    expect(await deLugar(a)).toMatchObject([{ regla: 'repite', cuantas: 3, area_id: a, parvada_id: null, lugar: `Caseta ${cuenta}` }])
  })

  it('vale la última bitácora de cada día y no cuenta una anulada', async () => {
    const p = await parvada()
    for (const d of [-5, -4]) await capturar('R-01', d, R01, { lugar: p })
    await capturar('R-01', -3, R01, { lugar: p, hhmm: '10:00' })
    const otra = await capturar('R-01', -3, { ...R01, huevo_roto: 9 }, { lugar: p, hhmm: '19:00' })
    expect(await deLugar(p)).toEqual([])
    await corregir(otra, { anulado: true })
    expect(await deLugar(p)).toMatchObject([{ regla: 'repite', cuantas: 3 }])
  })
})

describe('bitácoras vacías o incompletas', () => {
  it('0 aves gana a sin alimento, y sin alimento sale en 0 o sin dato', async () => {
    const [sinAves, enCero, sinDato, crecedora] = [await parvada(), await parvada(), await parvada(), await parvada()]
    await capturar('R-01', -2, { ...R01, hembras_presentes: 0, machos_presentes: 0, alimento_cantidad: 0 }, { lugar: sinAves })
    await capturar('R-01', -2, { ...R01, alimento_cantidad: 0, alimento_kg: 0 }, { lugar: enCero })
    await capturar('R-02', -2, { ...R02, alimento_cantidad: null, alimento_kg: null }, { lugar: sinDato })
    await capturar('R-02', -2, { ...R02, hembras_presentes: 0 }, { lugar: crecedora })
    expect((await deLugar(sinAves)).map((h) => h.tipo)).toEqual(['aves'])
    expect((await deLugar(enCero)).map((h) => h.tipo)).toEqual(['alimento'])
    expect((await deLugar(sinDato)).map((h) => h.tipo)).toEqual(['alimento'])
    expect((await deLugar(crecedora)).map((h) => h.tipo)).toEqual(['aves'])
  })

  it('0 aves deja de salir al cerrar la parvada, y vuelve si se anula el cierre', async () => {
    const p = await parvada()
    // Sin alimento a propósito: al cerrarla tampoco debe quedar como «sin alimento».
    await capturar('R-02', -2, { ...R02, hembras_presentes: 0, mortalidad: 0, alimento_cantidad: 0, alimento_kg: 0 }, { lugar: p })
    expect((await deLugar(p)).map((h) => h.tipo)).toEqual(['aves'])
    const cierre = await capturar('R-07', -1, { parvada: p, tipo: 'cierre', motivo: 'Inventado' })
    expect(await deLugar(p)).toEqual([])
    await corregir(cierre, { anulado: true })
    expect((await deLugar(p)).map((h) => h.tipo)).toEqual(['aves'])
  })

  it('con machos y sin hembras hay aves', async () => {
    const p = await parvada()
    await capturar('R-01', -2, { ...R01, hembras_presentes: 0, mortalidad_hembras: 0 }, { lugar: p })
    expect(await deLugar(p)).toEqual([])
  })

  it('incompleta se mide con la versión con que se capturó', async () => {
    const [vieja, nueva] = [await parvada(), await parvada()]
    // «¿Cómo sacaste la cantidad?» es obligatorio desde la versión 2; el agua lo era en la 1.
    const { alimento_como: _como, ...sinComo } = R01
    await capturar('R-01', -2, { ...sinComo, agua_litros: 100 }, { lugar: vieja, version: 1 })
    await capturar('R-01', -2, sinComo, { lugar: nueva })
    expect(await deLugar(vieja)).toEqual([])
    expect((await deLugar(nueva)).map((h) => h.tipo)).toEqual(['incompleta'])
  })

  it('al corregir la captura el hallazgo se quita solo', async () => {
    const p = await parvada()
    const id = await capturar('R-02', -1, { ...R02, comportamiento: ' ' }, { lugar: p })
    expect((await deLugar(p)).map((h) => h.clave)).toEqual([`incompleta:${id}`])
    await corregir(id, { comportamiento: 'normal' })
    expect(await deLugar(p)).toEqual([])
  })
})

describe('kilometraje', () => {
  it('un viaje que llega tarde de otro celular deja ver que va para atrás', async () => {
    const v = 'Camioneta tarde'
    const segundo = await viaje(v, -3, 45120, 45200, { hhmm: '20:00' })
    expect(await deVehiculo(v)).toEqual([])
    await viaje(' camioneta TARDE ', -3, 45000, 45300, { hhmm: '15:00' })
    expect(await deVehiculo(v)).toMatchObject([{ tipo: 'atras', km_antes: 45300, km_despues: 45120, captura_id: segundo }])
  })

  it('salta dentro de un viaje o entre dos; 1500 exactos no', async () => {
    await viaje('Justa', -4, 1000, 2500)
    await viaje('Justa', -3, 4000, 4010)
    expect(await deVehiculo('Justa')).toEqual([])
    await viaje('Salta', -4, 1000, 2501)
    await viaje('Salta', -3, 4002, 4010)
    expect(resumen(await deVehiculo('Salta'))).toEqual([['salto', 1000, 2501], ['salto', 2501, 4002]])
  })

  it('sin regreso solo sale si ya hubo otro viaje; y un viaje de 0 km', async () => {
    await viaje('Sin regreso', -3, 100)
    expect(await deVehiculo('Sin regreso')).toEqual([])
    await viaje('Sin regreso', -2, 150, 150)
    expect(resumen(await deVehiculo('Sin regreso'))).toEqual([['cero', 150, 150], ['sin_regreso', 100, null]])
  })

  it('compara con un viaje de antes de los 14 días, pero ese ya no sale', async () => {
    await viaje('De antes', -30, 100, 100)
    await viaje('De antes', -2, 9000, 9010)
    expect(resumen(await deVehiculo('De antes'))).toEqual([['salto', 100, 9000]])
  })

  it('el mismo nombre en otro centro es otro vehículo', async () => {
    await viaje('Compartida', -3, 100, 110)
    await viaje('Compartida', -2, 9000, 9010, { centro: CDMX })
    expect(await deVehiculo('Compartida', u.direccion)).toEqual([])
  })
})

it('texto o números imposibles no tiran la vista', async () => {
  const p = await parvada()
  for (const d of [-4, -3, -2]) await capturar('R-01', d, { ...R01, hembras_presentes: 'muchas', alimento_cantidad: { a: 1 }, alimento_kg: [], huevo_roto: 1e300 }, { lugar: p })
  // Del más nuevo al más viejo, como si llegaran tarde: así la base no los compara al guardar.
  await viaje('Rara', 0, 120, 130, { hhmm: '01:00' })
  await viaje('Rara', -1, 100, 1e201)
  await viaje('Rara', -2, 1e200, 1e201)
  await viaje('Rara', -3, 'mucho', 'más')
  await capturar('R-14', -1, {})
  expect((await deLugar(p)).filter((h) => h.regla === 'repite')).toHaveLength(1)
  expect(resumen(await deVehiculo('Rara'))).toEqual([['sin_regreso', 100, null]])
})

it('se ven los últimos 14 días, contando hoy', async () => {
  const [dentro, fuera] = [await parvada(), await parvada()]
  await capturar('R-02', -13, { ...R02, alimento_cantidad: 0 }, { lugar: dentro })
  await capturar('R-02', -14, { ...R02, alimento_cantidad: 0 }, { lugar: fuera })
  expect(await deLugar(dentro)).toHaveLength(1)
  expect(await deLugar(fuera)).toEqual([])
})

describe('«Está bien así»', () => {
  it('queda con su motivo y no vuelve al día siguiente de la racha; con otros números sí', async () => {
    const p = await parvada()
    for (const d of [-7, -6, -5]) await capturar('R-01', d, R01, { lugar: p })
    const [antes] = await deLugar(p)
    await aclarar(u.responsable, 'repite', [antes!.clave])
    await capturar('R-01', -4, R01, { lugar: p })
    expect(await deLugar(p)).toMatchObject([{ clave: antes!.clave, cuantas: 4, motivo: 'Así fue (inventado)', revisado_por: u.responsable }])
    for (const d of [-3, -2, -1]) await capturar('R-01', d, { ...R01, huevo_roto: 7 }, { lugar: p })
    expect((await deLugar(p)).filter((h) => !h.motivo)).toHaveLength(1)
  })

  it('si el kilometraje cambia, vuelve a salir', async () => {
    const id = await viaje('Cambia', -3, 1000, 5000)
    await aclarar(u.logistica, 'km', [(await deVehiculo('Cambia'))[0]!.clave])
    expect(await deVehiculo('Cambia')).toMatchObject([{ motivo: 'Así fue (inventado)' }])
    await corregir(id, { km_final: 6000 })
    expect(await deVehiculo('Cambia')).toMatchObject([{ km_despues: 6000, motivo: null }])
  })

  it('varias claves de una vez; si hay dos motivos, vale el más reciente', async () => {
    const p = await parvada()
    for (const d of [-3, -2]) await capturar('R-02', d, { ...R02, alimento_cantidad: 0, mortalidad: -d }, { lugar: p })
    const claves = (await deLugar(p)).map((h) => h.clave)
    expect(claves).toHaveLength(2)
    await aclarar(u.mvz, 'vacia', claves, { motivo: 'El segundo', hecho_en: hora(-1) })
    await aclarar(u.responsable, 'vacia', claves, { motivo: 'El primero', hecho_en: hora(-2) })
    expect((await deLugar(p)).map((h) => h.motivo)).toEqual(['El segundo', 'El segundo'])
  })

  it('reenviar no duplica; sin motivo, sin claves o con una regla inventada se rechaza', async () => {
    const id = await aclarar(u.responsable, 'km', ['km:inventada'])
    await aclarar(u.responsable, 'km', ['km:inventada'], { id })
    expect((await base.db.query('select 1 from public.datos_revisados where id = $1', [id])).rows).toHaveLength(1)
    for (const extra of [{ motivo: '' }, { motivo: '  ' }, { motivo: ' con espacio' }, { motivo: 'x'.repeat(301) }, { claves: [] }, { claves: [''] }, { claves: ['a', null] }, { claves: ['x'.repeat(121)] },
      { claves: Array(41).fill('a') }, { hecho_en: 'infinity' }]) {
      expect(await codigo(aclarar(u.responsable, 'km', ['km:x'], extra)), JSON.stringify(extra).slice(0, 60)).toBe('23514')
    }
    expect(await codigo(aclarar(u.responsable, 'km', Array(40).fill('x'.repeat(120))))).toBe('ok')
    expect(await codigo(aclarar(u.responsable, 'otra', ['x']))).not.toBe('ok')
  })
})

describe('quién ve y quién aclara', () => {
  const BITACORA = ['repite', 'vacia', 'incompleta']
  let parvadaVer = ''
  beforeAll(async () => {
    parvadaVer = await parvada()
    for (const d of [-4, -3, -2]) await capturar('R-01', d, { ...R01, alimento_cantidad: 0, alimento_como: null }, { lugar: parvadaVer })
    await viaje('De todos', -2, 100, 100)
  })

  it.each([
    ['responsable', [...BITACORA, 'km']],
    ['direccion', [...BITACORA, 'km']],
    ['mvz', BITACORA],
    ['logistica', ['km']],
    ['admin', []],
    ['campo', []],
    ['compras', []],
    ['comercial', []],
    ['administracion', []],
    ['formacion', []],
    ['respCdmx', []],
    ['cliente', []],
  ] as const)('%s', async (quien, reglas) => {
    const vistos = new Set((await ver(u[quien], (h) => h.centro_id === VER)).map((h) => h.regla))
    expect([...vistos].sort()).toEqual([...reglas].sort())
    for (const regla of [...BITACORA, 'km']) {
      const puede = (reglas as readonly string[]).includes(regla)
      const id = randomUUID()
      expect(await codigo(aclarar(u[quien], regla, [`${regla}:prueba-de-permiso`], { id })), regla).toBe(puede ? 'ok' : '42501')
      expect(await consultar(u[quien], 'select 1 from public.datos_revisados where id = $1', [id])).toHaveLength(puede ? 1 : 0)
    }
  })

  it('con una regla permitida no se aclara un hallazgo de otra', async () => {
    const clave = (await deLugar(parvadaVer)).find((h) => h.regla === 'repite')!.clave
    await aclarar(u.logistica, 'km', [clave])
    expect((await ver(u.direccion, (h) => h.clave === clave))[0]).toMatchObject({ motivo: null })
  })

  it('nadie registra a nombre de otra persona, ni cambia ni borra; sin sesión, nada', async () => {
    expect(await codigo(aclarar(u.responsable, 'km', ['x'], { creado_por: u.logistica }))).toBe('PT401')
    for (const yo of [u.responsable, u.direccion, u.admin]) {
      expect(await codigo(consultar(yo, `update public.datos_revisados set motivo = 'x'`))).toBe('42501')
      expect(await codigo(consultar(yo, 'delete from public.datos_revisados'))).toBe('42501')
    }
    for (const t of ['datos_revisados', 'v_datos_por_revisar']) expect(await codigo(base.comoAnon((tx) => tx.query(`select 1 from public.${t}`)))).toBe('42501')
  })

  it('con la cuenta en pausa no se ve nada y lo aclarado espera', async () => {
    const ana = await base.crearUsuarioDePrueba('ana.pausa@ejemplo.test', 'responsable_centro', 'VER')
    expect((await ver(ana)).length).toBeGreaterThan(0)
    await base.db.query('update public.personas set activa = false where id = $1', [ana])
    expect(await ver(ana)).toEqual([])
    expect(await codigo(aclarar(ana, 'km', ['x']))).toBe('PT401')
  })

  it('no dice quién capturó', async () => {
    const columnas = (await base.db.query<{ c: string }>(`select column_name as c from information_schema.columns where table_name = 'v_datos_por_revisar'`)).rows.map((r) => r.c)
    expect(columnas.filter((c) => /creado_por|chofer|autor/.test(c))).toEqual([])
  })
})

it('no son alertas: ni v_alertas ni los avisos cambian, y la captura se acepta igual', async () => {
  const foto = async () => ({
    alertas: await consultar(u.direccion, 'select clave from public.v_alertas order by clave'),
    avisos: (await consultar<{ a: unknown }>(u.responsable, 'select public.mis_avisos() as a')).map((f) => JSON.stringify(f.a).replace(/"calculado_en":\s*"[^"]*"/, '')),
  })
  const antes = await foto()
  const v = 'Sin alerta'
  await viaje(v, -2, 100, 9000)
  const p = (await base.db.query<{ id: string; version: number }>(`select id, version from public.plantillas_rutina where vigente and codigo = 'R-14'`)).rows[0]!
  const datos = { vehiculo: v, chofer: 'Inventado', destino: 'Inventado', combustible: '1', km_inicial: 9000, km_final: 9000 }
  const enviada = await consultar<{ r: { resultado: string } }>(u.logistica, 'select public.enviar_captura($1::text::jsonb) as r', [
    JSON.stringify({ id: randomUUID(), centro_id: VER, plantilla_id: p.id, plantilla_version: p.version, fecha: dia(-1), datos, campos_actualizados_en: {}, capturado_en: hora(-1), autor_id: u.logistica }),
  ])
  expect(enviada[0]!.r.resultado).toBe('creada')
  expect(await deVehiculo(v)).toHaveLength(2)
  expect(await foto()).toEqual(antes)
})
