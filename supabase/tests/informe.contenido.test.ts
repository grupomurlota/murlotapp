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
