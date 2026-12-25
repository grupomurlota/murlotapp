// @vitest-environment node
/**
 * Las cifras del informe semanal (RF-CEN-15): lo que calcula la base con las capturas de un centro.
 * Todo inventado. Corte de las pruebas: sábado 19 de diciembre de 2026.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { crearBaseDePrueba, type BaseDePrueba, type CodigoCentro } from './harness'

const CORTE = '2026-12-19'

type Json = any

let base: BaseDePrueba
const centros: Record<string, string> = {}
const plantillas: Record<string, { id: string; version: number }> = {}

interface Captura {
  centro?: CodigoCentro
  parvada?: string
  area?: string
  hora?: string
  fotos?: { ruta: string; campo_id: string }[]
}

async function capturar(codigo: string, fecha: string, datos: Record<string, unknown>, c: Captura = {}): Promise<string> {
  const id = randomUUID()
  const p = plantillas[codigo]!
  const centro = centros[c.centro ?? 'VER']!
  const fotos = (c.fotos ?? []).map((f) => ({ ...f, ruta: `${centro}/2026-12/${f.ruta}` }))
  await base.db.query(
    `insert into public.capturas (id, centro_id, plantilla_id, plantilla_version, parvada_id, area_id, fecha, datos, fotos, fotos_meta, capturado_en)
     values ($1, $2, $3, $4, $5, $6, $7::date, $8::jsonb, $9::text[], $10::jsonb, $11::timestamptz)`,
    [id, centro, p.id, p.version, c.parvada ?? null, c.area ?? null, fecha, JSON.stringify(datos), fotos.map((f) => f.ruta), JSON.stringify(fotos), `${fecha}T${c.hora ?? '12:00'}:00-06:00`],
  )
  return id
}

async function nuevaParvada(codigo: string, extra: { centro?: CodigoCentro; area?: string; hembras?: number; machos?: number; nacimiento?: string; linea?: string; etapa?: string } = {}) {
  const id = randomUUID()
  await base.db.query(
    `insert into public.parvadas (id, centro_id, area_id, linea_id, codigo, fecha_nacimiento, hembras_iniciales, machos_iniciales, etapa, fecha_alta)
     values ($1, $2, $3, $4, $5, $6::date, $7, $8, $9::public.etapa_parvada, null)`,
    [id, centros[extra.centro ?? 'VER'], extra.area ?? null, extra.linea ?? null, codigo, extra.nacimiento ?? '2026-03-02', extra.hembras ?? 400, extra.machos ?? 0, extra.etapa ?? 'reproductora'],
  )
  return id
}

async function nuevaArea(nombre: string, centro: CodigoCentro = 'VER'): Promise<string> {
  return (await base.db.query<{ id: string }>(`insert into public.areas (centro_id, nombre, tipo_area) values ($1, $2, 'caseta') returning id`, [centros[centro], nombre])).rows[0]!.id
}

async function contenido(centro: CodigoCentro = 'VER', corte = CORTE): Promise<Json> {
  return (await base.db.query<{ c: Json }>('select public.contenido_informe($1, $2::date) as c', [centros[centro], corte])).rows[0]!.c
}

const parvadaDe = (c: Json, id: string): Json => c.semana.areas.flatMap((a: Json) => a.parvadas).find((p: Json) => p.parvada_id === id)
const areaDe = (c: Json, id: string | null): Json => c.semana.areas.find((a: Json) => a.area_id === id)

const bitacora = (hembras: number, huevo: number | null, incubable: number | null, h: number, m = 0) => ({
  hembras_presentes: hembras, machos_presentes: 40, total_huevo: huevo, huevo_primera_incubable: incubable, mortalidad_hembras: h, mortalidad_machos: m,
})

beforeAll(async () => {
  base = await crearBaseDePrueba({ demo: true })
  for (const codigo of ['VER', 'CDMX', 'COL', 'TET'] as const) centros[codigo] = await base.idCentro(codigo)
  for (const f of (await base.db.query<{ codigo: string; id: string; version: number }>('select codigo, id, version from public.plantillas_rutina where vigente')).rows)
    plantillas[f.codigo] = { id: f.id, version: f.version }
}, 120_000)

afterAll(async () => {
  await base?.cerrar()
})

describe('aves, mortalidad y huevo', () => {
  let prb = ''
  let area = ''

  beforeAll(async () => {
    area = await nuevaArea('Caseta de prueba')
    prb = await nuevaParvada('PRB-01', { area, hembras: 400, machos: 40 })
    await capturar('R-01', '2026-12-08', bitacora(400, 280, 210, 4), { parvada: prb })
    await capturar('R-01', '2026-12-12', bitacora(400, 300, 240, 2, 1), { parvada: prb })
    await capturar('R-01', '2026-12-14', bitacora(200, 100, 50, 3), { parvada: prb })
    await capturar('R-07', '2026-12-16', { parvada: prb, tipo: 'salida_cliente', hembras: 10, machos: 0, aves: 10, cliente_granja: 'Granja Inventada' })
    await capturar('R-01', '2026-12-19', bitacora(380, 200, 150, 7), { parvada: prb })
  })

  it('dice la semana y su corte', async () => {
    expect(await contenido()).toMatchObject({
      version: 1, centro: { codigo: 'VER' }, corte: CORTE, desde: '2026-12-12', hasta: '2026-12-18', semana_iso: 51,
    })
  })

  it('pondera la postura por hembras y compara con la semana anterior', async () => {
    expect(parvadaDe(await contenido(), prb)).toMatchObject({
      postura: 66.7, incubable: 72.5, postura_anterior: 70, incubable_anterior: 75, huevo: 400, huevo_anterior: 280,
    })
  })

  it('cuenta las aves al cierre del viernes, no las de hoy', async () => {
    expect(parvadaDe(await contenido(), prb)).toMatchObject({ hembras: 381, machos: 39, mortalidad: 6, mortalidad_anterior: 4, salidas: 10 })
  })

  it('dice cuántos días tienen bitácora', async () => {
    expect(parvadaDe(await contenido(), prb)).toMatchObject({ dias_bitacora: 2, dias_bitacora_anterior: 1 })
  })

  it('sin bitácora no inventa ceros', async () => {
    const sola = await nuevaParvada('PRB-SOLA')
    const c = await contenido()
    expect(parvadaDe(c, sola)).toMatchObject({ hembras: 400, postura: null, incubable: null, huevo: null, mortalidad: null, dias_bitacora: 0 })
    expect(areaDe(c, null)).toMatchObject({ nombre: 'Sin área' })
  })

  it('un día sin uno de los dos datos no entra en el porcentaje', async () => {
    const id = await nuevaParvada('PRB-HUECO')
    await capturar('R-01', '2026-12-13', bitacora(100, 50, 40, 0), { parvada: id })
    await capturar('R-01', '2026-12-14', { ...bitacora(100, 90, null, 0), hembras_presentes: null }, { parvada: id })
    await capturar('R-01', '2026-12-15', bitacora(100, null, 30, 0), { parvada: id })
    expect(parvadaDe(await contenido(), id)).toMatchObject({ postura: 50, incubable: 80, huevo: 140, dias_bitacora: 3 })
  })

  it('una parvada que todavía no llegaba no sale; una ya cerrada sigue en su semana', async () => {
    const nueva = await nuevaParvada('PRB-NUEVA')
    const cerrada = await nuevaParvada('PRB-CERRADA')
    const vieja = await nuevaParvada('PRB-VIEJA')
    await base.db.query(`update public.parvadas set fecha_alta = '2026-12-19' where id = $1`, [nueva])
    await base.db.query(`update public.parvadas set activa = false, cerrada_en = '2026-12-15' where id = $1`, [cerrada])
    await base.db.query(`update public.parvadas set activa = false, cerrada_en = '2026-12-01' where id = $1`, [vieja])
    const c = await contenido()
    expect(parvadaDe(c, nueva)).toBeUndefined()
    expect(parvadaDe(c, cerrada)).toBeDefined()
    expect(parvadaDe(c, vieja)).toBeUndefined()
  })

  it('la semana empieza el sábado y termina el viernes', async () => {
    const id = await nuevaParvada('PRB-BORDE')
    // Viernes de la anterior a la anterior, sábado y viernes de cada semana, y el sábado del corte.
    for (const [fecha, huevo] of [['2026-12-04', 1], ['2026-12-05', 10], ['2026-12-11', 20], ['2026-12-12', 100], ['2026-12-18', 200], ['2026-12-19', 5000]] as const)
      await capturar('R-01', fecha, bitacora(400, huevo, 0, 1), { parvada: id, hora: '23:30' })
    expect(parvadaDe(await contenido(), id)).toMatchObject({
      huevo: 300, huevo_anterior: 30, mortalidad: 2, mortalidad_anterior: 2, dias_bitacora: 2, dias_bitacora_anterior: 2, hembras: 395,
    })
  })

  it('lo que se anota el sábado pero pasó el viernes es de la semana; al cerrar quedan cero aves', async () => {
    const id = await nuevaParvada('PRB-CIERRE', { hembras: 50 })
    await capturar('R-07', '2026-12-19', { parvada: id, tipo: 'descarte', hembras: 20, machos: 0, aves: 20, fecha_movimiento: '2026-12-18' }, { hora: '08:00' })
    expect(parvadaDe(await contenido(), id)).toMatchObject({ hembras: 30, salidas: 20 })
    await capturar('R-07', '2026-12-19', { parvada: id, tipo: 'cierre', motivo: 'Fin de ciclo', fecha_movimiento: '2026-12-18' }, { hora: '09:00' })
    const c = await contenido()
    expect(parvadaDe(c, id)).toMatchObject({ hembras: 0, machos: 0, salidas: 20 })
    expect(c.semana.movimientos.filter((m: Json) => m.parvada_id === id).map((m: Json) => [m.fecha, m.tipo])).toEqual(
      expect.arrayContaining([['2026-12-18', 'descarte'], ['2026-12-18', 'cierre']]),
    )
  })

  it('el huevo de ponedoras va por área, con sus días y sin postura', async () => {
    const ponedora = 'de000000-0000-4000-8000-000000000205'
    await capturar('R-03', '2026-12-10', { area: ponedora, total_huevo: 700 }, { centro: 'CDMX', area: ponedora })
    await capturar('R-03', '2026-12-13', { area: ponedora, total_huevo: 610 }, { centro: 'CDMX', area: ponedora })
    await capturar('R-03', '2026-12-14', { area: ponedora, total_huevo: 620 }, { centro: 'CDMX', area: ponedora })
    expect(areaDe(await contenido('CDMX'), ponedora)).toMatchObject({
      modulo: 'ponedora', huevo_area: 1230, huevo_area_anterior: 700, dias_huevo_area: 2, dias_huevo_area_anterior: 1,
    })
    expect(areaDe(await contenido(), area)).toMatchObject({ huevo_area: null, dias_huevo_area: 0 })
  })

  it('hoy, el conteo por fecha es el mismo de Parvadas', async () => {
    const filas = await base.db.query<{ codigo: string; h: number; m: number; hoy_h: number; hoy_m: number }>(
      `select p.codigo, a.hembras as h, a.machos as m, v.hembras_actuales as hoy_h, v.machos_actuales as hoy_m
         from public.parvadas p
         join public.v_aves_parvada v on v.parvada_id = p.id
         cross join lateral public.aves_de_parvada_al(p.id, 'infinity') a`,
    )
    expect(filas.rows.length).toBeGreaterThan(6)
    for (const f of filas.rows) expect([f.codigo, f.h, f.m]).toEqual([f.codigo, f.hoy_h, f.hoy_m])
  })
})

describe('limpieza, observaciones e incubación', () => {
  let area = ''
  let parvada = ''

  beforeAll(async () => {
    area = await nuevaArea('Caseta de limpieza')
    parvada = await nuevaParvada('PRB-OBS', { area })
  })

  it('la foto es la última de después, y cada limpieza dice qué fue', async () => {
    const fotos = (n: string) => [{ ruta: `${n}-despues.jpg`, campo_id: 'foto_despues' }, { ruta: `${n}-antes.jpg`, campo_id: 'foto_antes' }]
    await capturar('R-10', '2026-12-18', { area, tipo: 'otro', tipo_otro: 'Lavado de techos', producto: 'Jabón' }, { fotos: fotos('viernes') })
    await capturar('R-10', '2026-12-14', { area, tipo: 'nidos', observaciones: 'Falta paja' }, { fotos: fotos('lunes') })
    await capturar('R-10', '2026-12-19', { area, tipo: 'equipo' }, { fotos: fotos('sabado') })
    const a = areaDe(await contenido(), area)
    expect(a.foto).toEqual({ ruta: `${centros.VER}/2026-12/viernes-despues.jpg`, fecha: '2026-12-18' })
    expect(a.labores).toMatchObject([{ fecha: '2026-12-14', tipo: 'Nidos', producto: null }, { fecha: '2026-12-18', tipo: 'Lavado de techos', producto: 'Jabón' }])
    expect(a.observaciones).toContainEqual({ fecha: '2026-12-14', codigo: 'R-10', texto: 'Falta paja' })
  })

  it('las observaciones llevan su fecha; un comportamiento normal no se anota', async () => {
    await capturar('R-01', '2026-12-14', { observaciones: 'Bebedero flojo' }, { parvada })
    await capturar('R-02', '2026-12-15', { comportamiento: 'decaido' }, { parvada })
    await capturar('R-02', '2026-12-16', { comportamiento: 'normal' }, { parvada })
    await capturar('R-26', '2026-12-17', { observaciones: 'Puerta sin candado' })
    await capturar('R-19', '2026-12-17', { observaciones: 'Todo cerrado' })
    const c = await contenido()
    const textos = areaDe(c, area).observaciones.map((o: Json) => [o.fecha, o.codigo, o.texto])
    expect(textos).toContainEqual(['2026-12-14', 'R-01', 'Bebedero flojo'])
    expect(textos).toContainEqual(['2026-12-15', 'R-02', 'Comportamiento: Decaído'])
    expect(textos.some((t: string[]) => t[0] === '2026-12-16')).toBe(false)
    expect(c.semana.observaciones_centro).toEqual([
      { fecha: '2026-12-17', codigo: 'R-26', texto: 'Puerta sin candado' },
      { fecha: '2026-12-17', codigo: 'R-19', texto: 'Todo cerrado' },
    ])
  })

  it('la incubación es la de la semana, como estaba el viernes', async () => {
    const lote = (d: Record<string, unknown>) => ({ linea: 'domi', huevos_ingresados: 500, ...d })
    const nacio = await capturar('R-04', '2026-11-24', lote({ fecha_ingreso: '2026-11-24', fecha_eclosion: '2026-12-15', huevos_a_nacedora: 400, nacidos_vivos: 320 }))
    const fuera = await capturar('R-04', '2026-11-01', lote({ fecha_ingreso: '2026-11-01', fecha_nacedora: '2026-11-19', fecha_eclosion: '2026-11-22', nacidos_vivos: 300 }))
    const cargado = await capturar('R-04', '2026-12-17', lote({ fecha_ingreso: '2026-12-17', fecha_nacedora: '2027-01-04', fecha_eclosion: '2027-01-07', nacidos_vivos: 300 }))
    const filas = (await contenido()).semana.incubacion
    expect(filas.map((f: Json) => f.captura_id)).toEqual([nacio, cargado])
    expect(filas.map((f: Json) => f.captura_id)).not.toContain(fuera)
    expect(filas[0]).toMatchObject({ linea: 'Domi', estado: 'eclosionado', nacidos_vivos: 320, porcentaje_nacimiento: 80, base_nacimiento: 'nacedora' })
    expect(filas[1]).toMatchObject({ estado: 'cargado', nacidos_vivos: null, fecha_nacedora: null, fecha_eclosion: null })
  })

  it('un lote que nació sin fecha cuenta cuando pasó a la nacedora, no antes, y el tablero dice lo mismo', async () => {
    const sinFecha = await capturar('R-04', '2026-11-16', { linea: 'domi', huevos_ingresados: 100, fecha_ingreso: '2026-11-16', fecha_nacedora: '2026-12-04', nacidos_vivos: 60 }, { centro: 'TET' })
    const soloCarga = await capturar('R-04', '2026-12-01', { linea: 'domi', huevos_ingresados: 50, fecha_ingreso: '2026-12-01', nacidos_vivos: 20 }, { centro: 'TET' })
    await base.db.query(`update public.centros set fecha_arranque = '2026-11-01' where id = $1`, [centros.TET])
    try {
      const nacidos = async (corte: string) => Object.fromEntries((await contenido('TET', corte)).semana.incubacion.map((l: Json) => [l.captura_id, l.nacidos_vivos]))
      expect((await nacidos('2026-11-21'))[sinFecha]).toBeNull()
      expect(await nacidos('2026-12-05')).toMatchObject({ [sinFecha]: 60, [soloCarga]: 20 })
      const { rows } = await base.db.query<{ corte: string; i: Json }>(
        `select corte::text as corte, cifras -> 'incubacion' as i from public.cifras_de_la_red(array[$1::uuid], '2026-12-05', 3) order by corte`, [centros.TET])
      const deLaRed = Object.fromEntries(rows.map((f) => [f.corte, f.i]))
      expect(deLaRed['2026-11-21']).toMatchObject({ lotes: 0, nacidos: null })
      expect(deLaRed['2026-12-05']).toMatchObject({ lotes: 2, nacidos: 80, nacimiento_num: 80, nacimiento_den: 150 })
    } finally {
      await base.db.query('delete from public.capturas where id = any ($1)', [[sinFecha, soloCarga]])
      await base.db.query('update public.centros set fecha_arranque = null where id = $1', [centros.TET])
    }
  })
})

describe('bodega, vacunas y movimientos', () => {
  it('la bodega suma lo de la semana por producto', async () => {
    const mover = (fecha: string, tipo: string, cantidad: number, extra = {}) =>
      capturar('R-08', fecha, { producto: 'Melaza de prueba', tipo_movimiento: tipo, cantidad, unidad: 'kg', ...extra })
    await mover('2026-12-05', 'conteo', 50)
    await mover('2026-12-13', 'entrada', 100, { origen_destino: 'Proveedor Inventado' })
    await mover('2026-12-14', 'consumo', 30)
    await mover('2026-12-18', 'conteo', 118)
    const c = await contenido()
    expect(c.semana.bodega.find((b: Json) => b.producto === 'Melaza de prueba')).toEqual({
      clave: 'melaza de prueba', producto: 'Melaza de prueba', unidad: 'kg', entradas: 100, salidas: null, consumos: 30, conteo: 118, conteo_fecha: '2026-12-18',
    })
    expect(c.al_dia.existencias).toContainEqual({ producto: 'Melaza de prueba', unidad: 'kg', existencia: 118 })
  })

  it('las vacunas por aplicar se miden contra el corte', async () => {
    // Solo el plan de esta prueba: una vacuna en la semana 10 de edad para su línea.
    const linea = (await base.db.query<{ id: string }>(`insert into public.lineas_geneticas (nombre) values ('Línea de prueba') returning id`)).rows[0]!.id
    await base.db.query('update public.planes_vacunacion set activo = false')
    await base.db.query(`insert into public.planes_vacunacion (linea_id, vacuna, nombre, semana_edad) values ($1, 'gumboro', 'Gumboro', 10)`, [linea])
    const con = async (codigo: string, programada: string) => {
      const nacimiento = new Date(Date.parse(`${programada}T00:00:00Z`) - 70 * 86_400_000).toISOString().slice(0, 10)
      return nuevaParvada(codigo, { nacimiento, linea })
    }
    await con('VAC-VENCIDA', '2026-12-10')
    await con('VAC-VIEJA', '2026-10-01')
    await con('VAC-PROXIMA', '2026-12-22')
    await con('VAC-FUTURA', '2027-02-01')
    const aplazada = await con('VAC-APLAZADA', '2026-12-15')
    await capturar('R-27', '2026-12-15', { parvada: aplazada, vacuna: 'gumboro', semana_plan: 10, decision: 'aplazada', nueva_fecha: '2026-12-23', motivo: 'clima' })
    const despues = await con('VAC-DESPUES', '2026-12-11')
    await capturar('R-05', '2026-12-21', { parvada: despues, vacuna: 'gumboro', aves_vacunadas: 100 })
    const declarada = await con('VAC-DECLARADA', '2026-12-14')
    await capturar('R-27', '2026-12-16', { parvada: declarada, vacuna: 'gumboro', semana_plan: 10, decision: 'ya_aplicada', fecha_aplicacion: '2026-12-14' })
    const aplicada = await con('VAC-APLICADA', '2026-12-16')
    await capturar('R-05', '2026-12-16', { parvada: aplicada, vacuna: 'gumboro', aves_vacunadas: 380 })

    let c = await contenido()
    const estados = Object.fromEntries(c.al_dia.vacunas_pendientes.map((v: Json) => [v.parvada_codigo, v.estado]))
    expect(estados).toEqual({
      'VAC-VENCIDA': 'vencida', 'VAC-VIEJA': 'sin_registro', 'VAC-PROXIMA': 'proxima', 'VAC-APLAZADA': 'proxima', 'VAC-DESPUES': 'vencida',
    })
    expect(c.al_dia.vacunas_pendientes.find((v: Json) => v.parvada_codigo === 'VAC-APLAZADA')).toMatchObject({ fecha_efectiva: '2026-12-23', aplazada_motivo: 'clima' })
    const aplicadas = [
      { parvada_id: declarada, parvada_codigo: 'VAC-DECLARADA', vacuna: 'gumboro', nombre: 'Gumboro', fecha: '2026-12-14', aves_vacunadas: null, declarada: true },
      { parvada_id: aplicada, parvada_codigo: 'VAC-APLICADA', vacuna: 'gumboro', nombre: 'Gumboro', fecha: '2026-12-16', aves_vacunadas: 380, declarada: false },
    ]
    expect(c.semana.vacunas).toEqual(aplicadas)

    // Se cierra después: el calendario ya no la trae, pero lo de la semana se queda.
    await base.db.query(`update public.parvadas set activa = false, cerrada_en = '2026-12-20' where id = $1`, [declarada])
    c = await contenido()
    expect(c.semana.vacunas).toEqual(aplicadas)
  })

  it('una dosis declarada no se pierde porque otra dosis de la misma vacuna se registró hace poco', async () => {
    const linea = (await base.db.query<{ id: string }>(`insert into public.lineas_geneticas (nombre) values ('Línea de dos dosis') returning id`)).rows[0]!.id
    await base.db.query(`insert into public.planes_vacunacion (linea_id, vacuna, nombre, semana_edad) values ($1, 'gumboro', 'Gumboro', 2), ($1, 'gumboro', 'Gumboro refuerzo', 4)`, [linea])
    // Nació el 2026-11-18: la primera toca el 2 de diciembre y el refuerzo, el 16.
    const id = await nuevaParvada('VAC-REFUERZO', { nacimiento: '2026-11-18', linea })
    await capturar('R-05', '2026-12-02', { parvada: id, vacuna: 'gumboro', aves_vacunadas: 100 })
    await capturar('R-27', '2026-12-17', { parvada: id, vacuna: 'gumboro', semana_plan: 4, decision: 'ya_aplicada', fecha_aplicacion: '2026-12-16' })
    const suyas = async () => (await contenido()).semana.vacunas.filter((v: Json) => v.parvada_id === id)
    expect(await suyas()).toMatchObject([{ fecha: '2026-12-16', declarada: true }])
    // Si luego llega el registro de esa misma dosis, solo queda el registro.
    await capturar('R-05', '2026-12-15', { parvada: id, vacuna: 'gumboro', aves_vacunadas: 90 })
    expect(await suyas()).toMatchObject([{ fecha: '2026-12-15', aves_vacunadas: 90, declarada: false }])
  })

  it('lo anulado no sale, ni en movimientos ni en salidas', async () => {
    const id = await nuevaParvada('PRB-ANULA')
    const buena = await capturar('R-07', '2026-12-15', { parvada: id, tipo: 'descarte', hembras: 5, machos: 0, aves: 5 })
    await capturar('R-07', '2026-12-15', { parvada: id, tipo: 'descarte', hembras: 50, machos: 0, aves: 50, anulado: true })
    const c = await contenido()
    expect(parvadaDe(c, id)).toMatchObject({ salidas: 5, hembras: 395 })
    expect(c.semana.movimientos.filter((m: Json) => m.parvada_id === id)).toMatchObject([{ captura_id: buena, tipo: 'descarte', aves: 5 }])
  })

  it('separar no es una salida, y dice a qué parvada pasaron', async () => {
    const id = await nuevaParvada('PRB-SEPARA')
    const nueva = await capturar('R-07', '2026-12-15', { parvada: id, tipo: 'separar', hembras: 100, machos: 0, aves: 100, codigo_nuevo: 'PRB-SEPARADA' })
    const c = await contenido()
    expect(parvadaDe(c, id)).toMatchObject({ salidas: 0, hembras: 300 })
    expect(c.semana.movimientos.find((m: Json) => m.captura_id === nueva)).toMatchObject({ parvada_destino_id: nueva, parvada_destino_codigo: 'PRB-SEPARADA' })
  })
})

describe('lo que tiene cada centro', () => {
  it('ponedoras con acopio: totales de logística, sin nombres ni dinero', async () => {
    const recibir = (fecha: string, primera: number, segunda: number, rota: number) =>
      capturar('R-16', fecha, { productor: 'Productora Inventada', fecha, huevo_primera: primera, huevo_segunda: segunda, merma_rota: rota, merma: rota, total_piezas: primera + segunda + rota }, { centro: 'CDMX' })
    await recibir('2026-12-09', 900, 0, 0)
    await recibir('2026-12-14', 800, 100, 100)
    await recibir('2026-12-17', 480, 0, 20)
    const entregar = (fecha: string, incidencias?: string) =>
      capturar('R-15', fecha, { destino_tipo: 'cliente', destino: 'Cliente Inventado', recibio: 'Persona Inventada', productos: '30 cajas', incidencias }, { centro: 'CDMX' })
    await entregar('2026-12-10')
    await entregar('2026-12-15')
    await entregar('2026-12-16', 'Ninguna.')
    await entregar('2026-12-17', 'Llegó una caja rota')
    await capturar('R-14', '2026-12-15', { vehiculo: 'Camioneta', chofer: 'Chofer Inventado', destino: 'Destino Inventado', km_inicial: 100, km_final: 160, km_recorridos: 60 }, { centro: 'CDMX' })
    await capturar('R-14', '2026-12-16', { vehiculo: 'Camioneta', chofer: 'Chofer Inventado', destino: 'Destino Inventado', km_inicial: 160 }, { centro: 'CDMX' })

    const c = await contenido('CDMX')
    expect(c.semana.logistica).toEqual({
      acopio: {
        recepciones: 2, piezas: 1500, piezas_anterior: 900, por_clase: [{ clase: 'primera', piezas: 1280 }, { clase: 'segunda', piezas: 100 }],
        merma_piezas: 120, merma_porcentaje: 8,
      },
      entregas: { hechas: 3, hechas_anterior: 1, con_incidencia: 1 },
      vehiculos: { salidas: 2, km: 60 },
    })
    expect(c.apartados).toEqual(['aves', 'bodega', 'vacunas', 'movimientos'])
  })

  it('reproductora con incubación: sin logística', async () => {
    const c = await contenido('VER')
    expect(c.apartados).toEqual(['aves', 'incubacion', 'bodega', 'vacunas', 'movimientos'])
    expect(c.semana.logistica).toEqual({ acopio: null, entregas: null, vehiculos: null })
  })

  it('solo crecimiento: ni incubación ni logística', async () => {
    const id = await nuevaParvada('PRB-CRECE', { centro: 'COL', etapa: 'crecimiento', nacimiento: '2026-11-02' })
    await capturar('R-02', '2026-12-14', { hembras_presentes: 400, mortalidad: 3, comportamiento: 'normal' }, { centro: 'COL', parvada: id })
    const c = await contenido('COL')
    expect(c.apartados).toEqual(['aves', 'bodega', 'vacunas', 'movimientos'])
    expect(c.semana.logistica).toEqual({ acopio: null, entregas: null, vehiculos: null })
    expect(parvadaDe(c, id)).toMatchObject({ hembras: 397, mortalidad: 3, huevo: null, postura: null, dias_bitacora: 1 })
  })

  it('un número imposible en una recepción o un lote no deja al centro sin informe', async () => {
    await capturar('R-16', '2026-12-15', { fecha: '2026-12-15', huevo_primera: 99_999_999_999, merma: 0, total_piezas: 99_999_999_999 }, { centro: 'TET' })
    await capturar('R-04', '2026-12-15', { fecha_ingreso: '2026-12-15', huevos_ingresados: 100, fecha_eclosion: '2026-12-16', nacidos_vivos: 99_999_999_999 }, { centro: 'TET' })
    const c = await contenido('TET')
    expect(c.semana.logistica.acopio.piezas).toBe(99_999_999_999)
    expect(c.semana.incubacion[0].nacidos_vivos).toBe(99_999_999_999)
  })

  it('una entrega o una salida anulada tampoco cuenta', async () => {
    const antes = (await contenido('CDMX')).semana.logistica
    await capturar('R-15', '2026-12-15', { destino: 'Cliente Inventado', incidencias: 'Se cayó', anulado: true }, { centro: 'CDMX' })
    await capturar('R-14', '2026-12-15', { vehiculo: 'Otra', km_inicial: 1, km_final: 9, km_recorridos: 8, anulado: true }, { centro: 'CDMX' })
    expect((await contenido('CDMX')).semana.logistica).toEqual(antes)
  })

  it('en ningún centro hay dinero ni nombres de terceros', async () => {
    const llaves = (x: Json): string[] =>
      Array.isArray(x) ? x.flatMap(llaves) : x && typeof x === 'object' ? Object.entries(x).flatMap(([k, v]) => [k, ...llaves(v)]) : []
    for (const centro of ['VER', 'CDMX', 'COL'] as const) {
      const c = await contenido(centro)
      expect(JSON.stringify(c)).not.toMatch(/Granja Inventada|Proveedor Inventado|Productora Inventada|Cliente Inventado|Persona Inventada|Chofer Inventado|Destino Inventado/)
      expect(llaves(c).filter((k) => /precio|monto|costo|importe|pago|factur|credito|utilidad|saldo/i.test(k))).toEqual([])
    }
  })

  it('no se mezcla lo de otro centro', async () => {
    const quitarHora = (c: Json) => ({ ...c, calculado_en: null })
    const antes = quitarHora(await contenido('VER'))
    const ajena = await nuevaParvada('PRB-01', { centro: 'CDMX' })
    const areaAjena = await nuevaArea('Caseta de prueba', 'CDMX')
    const en = { centro: 'CDMX' as const }
    await capturar('R-01', '2026-12-13', { ...bitacora(400, 300, 200, 9), observaciones: 'De otro centro' }, { ...en, parvada: ajena })
    await capturar('R-03', '2026-12-13', { total_huevo: 99 }, { ...en, area: areaAjena })
    await capturar('R-04', '2026-12-13', { fecha_ingreso: '2026-12-13', huevos_ingresados: 99 }, en)
    await capturar('R-05', '2026-12-13', { parvada: ajena, vacuna: 'gumboro', aves_vacunadas: 99 }, en)
    await capturar('R-07', '2026-12-13', { parvada: ajena, tipo: 'descarte', hembras: 9, machos: 0, aves: 9 }, en)
    await capturar('R-08', '2026-12-13', { producto: 'Melaza de prueba', tipo_movimiento: 'entrada', cantidad: 999, unidad: 'kg' }, en)
    await capturar('R-10', '2026-12-13', { area: areaAjena, tipo: 'nidos' }, { ...en, fotos: [{ ruta: 'ajena.jpg', campo_id: 'foto_despues' }] })
    await capturar('R-19', '2026-12-13', { observaciones: 'De otro centro' }, en)
    await capturar('R-27', '2026-12-13', { parvada: ajena, vacuna: 'marek', semana_plan: 1, decision: 'ya_aplicada', fecha_aplicacion: '2026-12-13' }, en)
    expect(quitarHora(await contenido('VER'))).toEqual(antes)
  })

  it('con los mismos datos da el mismo informe', async () => {
    expect((await contenido('CDMX')).semana).toEqual((await contenido('CDMX')).semana)
  })
})
