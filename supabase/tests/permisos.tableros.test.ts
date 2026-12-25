// @vitest-environment node
/**
 * Tableros de la red (RF-MAN-03, RF-MAN-10): qué ve cada rol en cada centro, y las cifras por semana.
 * Todo inventado. «Hoy» es el lunes 14 de diciembre de 2026.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { CentroRed, IndicadoresRed } from '../../src/lib/mando/tablero'
import { cifraDeLaRed } from '../../src/lib/mando/tablero'
import { crearBaseDePrueba, type BaseDePrueba, type CodigoCentro } from './harness'

const HOY = '2026-12-14'
const CORTE = '2026-12-12'

let base: BaseDePrueba
const u: Record<string, string> = {}
const centros: Record<string, string> = {}
const plantillas: Record<string, { id: string; version: number }> = {}

async function capturar(codigo: string, centro: CodigoCentro, fecha: string, datos: Record<string, unknown>, parvada: string | null = null, en = `${fecha}T12:00:00-06:00`) {
  const p = plantillas[codigo]!
  const id = randomUUID()
  await base.db.query(
    `insert into public.capturas (id, centro_id, plantilla_id, plantilla_version, parvada_id, fecha, datos, capturado_en)
     values ($1, $2, $3, $4, $5, $6::date, $7::jsonb, $8::timestamptz)`,
    [id, centros[centro], p.id, p.version, parvada, fecha, JSON.stringify(datos), en],
  )
  return id
}

async function nuevaParvada(codigo: string, centro: CodigoCentro, hembras: number, etapa = 'reproductora', nacimiento = '2026-01-05') {
  const id = randomUUID()
  await base.db.query(
    `insert into public.parvadas (id, centro_id, codigo, fecha_nacimiento, hembras_iniciales, machos_iniciales, etapa, fecha_alta)
     values ($1, $2, $3, $4::date, $5, 0, $6::public.etapa_parvada, null)`,
    [id, centros[centro], codigo, nacimiento, hembras, etapa],
  )
  return id
}

const pedir = async (quien: string, corte: string | null = CORTE, semanas: number | null = 2): Promise<IndicadoresRed> =>
  base.comoUsuario(u[quien]!, async (tx) =>
    (await tx.query<{ i: IndicadoresRed }>('select public.indicadores_red($1::date, $2::integer) as i', [corte, semanas])).rows[0]!.i)

const centroDe = (red: IndicadoresRed, codigo: string): CentroRed => red.centros.find((c) => c.codigo === codigo)!
const semanaDe = (red: IndicadoresRed, codigo: string, corte = CORTE) => centroDe(red, codigo).semanas.find((s) => s.corte === corte)!

const bitacora = (hembras: number, huevo: number, muertas: number) => ({
  hembras_presentes: hembras, machos_presentes: 0, total_huevo: huevo, huevo_primera_incubable: huevo / 2, mortalidad_hembras: muertas, mortalidad_machos: 0, alimento_kg: 40,
})

beforeAll(async () => {
  base = await crearBaseDePrueba()
  await base.db.exec(`create or replace function public.hoy_mx() returns date language sql stable set search_path = '' as $$ select date '${HOY}' $$`)
  for (const codigo of ['VER', 'CDMX', 'VCZ', 'TET', 'COL'] as const) centros[codigo] = await base.idCentro(codigo)
  for (const f of (await base.db.query<{ codigo: string; id: string; version: number }>('select codigo, id, version from public.plantillas_rutina where vigente')).rows)
    plantillas[f.codigo] = { id: f.id, version: f.version }
  for (const rol of ['direccion', 'mvz', 'compras', 'admin_app', 'comercial', 'administracion'] as const)
    u[rol] = await base.crearUsuarioDePrueba(`${rol}@ejemplo.test`, rol, null)
  for (const rol of ['responsable_centro', 'campo', 'logistica', 'formacion'] as const)
    u[rol] = await base.crearUsuarioDePrueba(`${rol}@ejemplo.test`, rol, 'CDMX')
  u.dos_centros = await base.crearUsuarioDePrueba('dos@ejemplo.test', 'responsable_centro', 'VER')
  await base.agregarMembresia(u.dos_centros, 'logistica', 'CDMX')
  u.socio = await base.crearUsuarioDePrueba('socio@ejemplo.test', 'cliente_admin', null, { organizacionId: '00000000-0000-4000-8000-000000000001' })
  u.inactiva = await base.crearUsuarioDePrueba('inactiva@ejemplo.test', 'direccion', null, { activa: false })

  await base.db.query(`update public.centros set fecha_arranque = '2026-11-28' where codigo in ('VER', 'CDMX', 'TET')`)

  const ver = await nuevaParvada('VER-A', 'VER', 100)
  const tet = await nuevaParvada('TET-A', 'TET', 900)
  for (const [fecha, huevo] of [['2026-12-01', 80], ['2026-12-05', 90], ['2026-12-11', 90]] as const) await capturar('R-01', 'VER', fecha, bitacora(100, huevo, 1), ver)
  for (const fecha of ['2026-12-01', '2026-12-08']) await capturar('R-01', 'TET', fecha, bitacora(900, 450, 9), tet)
  // Sábado del corte: ya es de la semana siguiente.
  await capturar('R-01', 'VER', CORTE, bitacora(100, 55, 0), ver)

  await capturar('R-03', 'CDMX', '2026-12-07', { total_huevo: 700 })
  await capturar('R-14', 'CDMX', '2026-12-07', { km_recorridos: 12.5, chofer: 'Chofer Inventado', destino: 'Lugar Inventado' })
  await capturar('R-15', 'CDMX', '2026-12-08', { destino: 'Cliente Inventado', incidencias: 'Llegó tarde' })
  await capturar('R-15', 'CDMX', '2026-12-09', { destino: 'Cliente Inventado', incidencias: 'Ninguna.' })
  await capturar('R-15', 'CDMX', '2026-12-09', { destino: 'Cliente Inventado', anulado: true })
  await capturar('R-16', 'CDMX', '2026-12-09', { productor: 'Productor Inventado', fecha: '2026-12-09', total_piezas: 1000, merma: 30 })
  await capturar('R-21', 'VER', CORTE, { firma: true, faltaron_rutinas: 'no' })
  await capturar('R-21', 'TET', CORTE, { firma: true, faltaron_rutinas: 'no' }, null, '2026-12-14T09:00:00-06:00')
  await capturar('R-21', 'CDMX', CORTE, { firma: false, faltaron_rutinas: 'no' })
}, 120_000)

afterAll(async () => {
  await base?.cerrar()
})

const INFORME = ['produccion', 'incubacion', 'crecimiento', 'sanidad', 'bodega', 'informe']

describe('cada bloque revisa su permiso', () => {
  it.each([
    ['direccion', []],
    ['admin_app', []],
    ['responsable_centro', []],
    ['mvz', ['acopio', 'entregas', 'vehiculos']],
    ['campo', ['acopio', 'entregas', 'vehiculos']],
    ['compras', ['entregas', 'vehiculos']],
    ['logistica', INFORME],
    ['comercial', INFORME],
    ['administracion', INFORME],
    ['formacion', [...INFORME, 'acopio', 'entregas', 'vehiculos']],
  ])('%s en CDMX no ve: %j', async (quien, oculto) => {
    const red = await pedir(quien)
    const cdmx = centroDe(red, 'CDMX')
    expect([...cdmx.sin_permiso].sort()).toEqual([...oculto].sort())
    for (const s of cdmx.semanas) {
      const visto = { ...s, ...s.logistica } as unknown as Record<string, unknown>
      for (const bloque of ['produccion', 'crecimiento', 'sanidad', 'informe', 'acopio', 'entregas', 'vehiculos'])
        expect(visto[bloque] !== null, `${bloque} ${s.corte}`).toBe(!oculto.includes(bloque))
    }
    if (oculto.includes('bodega')) expect(cdmx).toMatchObject({ arranque: null, al_dia: { dias_alimento: null, cumplen_12_semanas: null } })
  })

  it('cada quien recibe solo los centros que alcanza', async () => {
    expect((await pedir('direccion')).centros.map((c) => c.codigo)).toEqual(['CDMX', 'COL', 'TET', 'VCZ', 'VER'])
    for (const quien of ['responsable_centro', 'campo', 'logistica']) expect((await pedir(quien)).centros.map((c) => c.codigo)).toEqual(['CDMX'])
  })

  it('con un rol distinto en cada centro, cada centro da lo suyo y la suma dice cuál falta', async () => {
    const red = await pedir('dos_centros')
    expect(red.centros.map((c) => c.codigo)).toEqual(['CDMX', 'VER'])
    expect(semanaDe(red, 'VER').produccion).toMatchObject({ huevo_reproductoras: 180 })
    expect(semanaDe(red, 'CDMX')).toMatchObject({ produccion: null, informe: null, logistica: { acopio: { piezas: 1000 } } })
    expect(cifraDeLaRed(red, 'huevo', CORTE)).toMatchObject({ valor: 180, conDato: ['Veranda'], sinPermiso: ['CDMX'] })
  })

  it('un cliente, una cuenta desactivada y quien no tiene sesión no pasan', async () => {
    await expect(pedir('socio')).rejects.toMatchObject({ code: '42501' })
    await expect(pedir('inactiva')).rejects.toMatchObject({ code: '42501' })
    await expect(base.comoAnon((tx) => tx.query(`select public.indicadores_red('${CORTE}')`))).rejects.toThrow(/permission denied/)
  })

  it('sin montos ni nombres de terceros', async () => {
    const texto = JSON.stringify(await pedir('direccion'))
    expect(texto).not.toMatch(/Inventado/)
    expect(texto).not.toMatch(/"[^"]*(precio|monto|costo|importe|pago|factur|credito|utilidad|saldo)[^"]*":/i)
  })
})

describe('las cifras', () => {
  it('da numeradores y denominadores, y la red no promedia porcentajes', async () => {
    const red = await pedir('direccion')
    expect(semanaDe(red, 'VER').produccion).toMatchObject({
      hembras: 97, machos: 0, mortalidad: 2, mortalidad_num: 2, mortalidad_den: 100, huevo_reproductoras: 180, postura_num: 180, postura_den: 200,
      incubable_num: 90, incubable_den: 180, huevo_ponedoras: null, alimento_kg: 80, dias_bitacora: 2, dias_posibles: 7,
    })
    // 90 % con 200 y 50 % con 900: el promedio simple diría 70 %.
    expect(cifraDeLaRed(red, 'postura', CORTE)).toMatchObject({ medida: { num: 630, den: 1100 }, valor: 57.3 })
    expect(semanaDe(red, 'CDMX')).toMatchObject({
      produccion: { huevo_ponedoras: 700, huevo_reproductoras: null, postura_den: null },
      logistica: { acopio: { recepciones: 1, piezas: 1000, merma_num: 30, merma_den: 1000 }, entregas: { hechas: 2, con_incidencia: 1 }, vehiculos: { salidas: 1, km: 12.5 } },
    })
  })

  it('un centro que no arranca no sale con ceros; lo que un centro no tiene va nulo', async () => {
    const red = await pedir('direccion')
    for (const codigo of ['VCZ', 'COL']) expect(centroDe(red, codigo)).toMatchObject({ arrancado: false, arranque: null, semanas: [], sin_permiso: [] })
    expect(semanaDe(red, 'VER').logistica).toEqual({ acopio: null, entregas: null, vehiculos: null })
    expect(semanaDe(red, 'CDMX').incubacion).toBeNull()
  })

  it('un arranque futuro todavía no cuenta, y solo registrar acopio ya es usar la app', async () => {
    await base.db.query(`update public.centros set fecha_arranque = '2026-12-20' where codigo = 'COL'`)
    const captura = await capturar('R-16', 'VCZ', '2026-12-08', { total_piezas: 10, merma: 0 })
    const vieja = await capturar('R-05', 'VCZ', '2026-10-01', { vacuna: 'marek' })
    try {
      const red = await pedir('direccion', CORTE, 12)
      expect(centroDe(red, 'COL')).toMatchObject({ arrancado: false, semanas: [] })
      expect(centroDe(red, 'VCZ').semanas.map((s) => s.corte)).toEqual([CORTE])
    } finally {
      await base.db.query(`update public.centros set fecha_arranque = null where codigo = 'COL'`)
      await base.db.query('delete from public.capturas where id = any ($1)', [[captura, vieja]])
    }
  })

  it('la semana en curso va marcada y trae lo que va', async () => {
    const red = await pedir('direccion', '2026-12-19')
    expect(red.semanas).toEqual([
      { corte: CORTE, desde: '2026-12-05', hasta: '2026-12-11', semana_iso: 50, en_curso: false, dias: 7 },
      { corte: '2026-12-19', desde: '2026-12-12', hasta: '2026-12-18', semana_iso: 51, en_curso: true, dias: 3 },
    ])
    expect(semanaDe(red, 'VER', '2026-12-19').produccion).toMatchObject({ huevo_reproductoras: 55, dias_bitacora: 1, dias_posibles: 3 })
  })

  it('dice quién firmó y si fue el sábado', async () => {
    const red = await pedir('direccion')
    expect(semanaDe(red, 'VER').informe).toMatchObject({ firmado: true, a_tiempo: true })
    expect(semanaDe(red, 'TET').informe).toMatchObject({ firmado: true, a_tiempo: false })
    expect(semanaDe(red, 'CDMX').informe).toEqual({ firmado: false, firmado_en: null, a_tiempo: null })
  })

  it('una vacuna cuenta en la semana en que tocaba: a tiempo, tarde o atrasada', async () => {
    // Nacidas para que Gumboro (semana 2) toque el 1 de diciembre y el 8 de diciembre.
    const aTiempo = await nuevaParvada('CRE-1', 'CDMX', 50, 'crecimiento', '2026-11-17')
    const tarde = await nuevaParvada('CRE-2', 'CDMX', 50, 'crecimiento', '2026-11-17')
    await nuevaParvada('CRE-3', 'CDMX', 50, 'crecimiento', '2026-11-24')
    await capturar('R-05', 'CDMX', '2026-12-04', { vacuna: 'gumboro', aves_vacunadas: 50 }, aTiempo)
    await capturar('R-05', 'CDMX', '2026-12-10', { vacuna: 'gumboro', aves_vacunadas: 50 }, tarde)
    const red = await pedir('direccion')
    expect(semanaDe(red, 'CDMX', '2026-12-05').sanidad).toMatchObject({ tocaban: 2, a_tiempo: 1, tarde: 1, atrasadas: 0 })
    // El 8 de diciembre también les tocó Bronquitis (semana 3) a las dos primeras.
    expect(semanaDe(red, 'CDMX').sanidad).toMatchObject({ tocaban: 3, a_tiempo: 0, tarde: 0, por_aplicar: 0, atrasadas: 3 })
  })

  it('una parvada que ya se cerró conserva las vacunas de sus semanas; lo que tocaba después del cierre no cuenta', async () => {
    const calendario = `select v.vacuna, v.semana_edad, v.fecha_efectiva::text as efectiva, v.fecha_aplicada::text as aplicada`
    const [cerrada] = (await base.db.query<{ id: string }>(`select id from public.parvadas where codigo = 'CRE-2'`)).rows
    const p = plantillas['R-27']!
    // Una decisión de cada tipo, para comparar el calendario completo.
    const decisiones: string[] = []
    for (const datos of [{ vacuna: 'bronquitis', semana_plan: 3, decision: 'aplazada', nueva_fecha: '2026-12-10', motivo: 'clima' }, { vacuna: 'newcastle', semana_plan: 1, decision: 'ya_aplicada', fecha_aplicacion: '2026-11-25' }]) {
      const id = randomUUID()
      decisiones.push(id)
      await base.db.query(
        `insert into public.capturas (id, centro_id, plantilla_id, plantilla_version, parvada_id, fecha, datos, capturado_en) values ($1, $2, $3, $4, $5, '2026-12-08', $6::jsonb, '2026-12-08T12:00:00-06:00')`,
        [id, centros.CDMX, p.id, p.version, cerrada!.id, JSON.stringify(datos)],
      )
    }
    try {
      const antes = await pedir('direccion')
      const abiertas = (await base.db.query<{ efectiva: string }>(`${calendario} from public.v_calendario_vacunas v where v.parvada_id = $1 order by 1, 2`, [cerrada!.id])).rows
      expect(new Set(abiertas.map((d) => d.efectiva < '2026-12-11')).size).toBe(2)
      await base.db.query(`update public.parvadas set activa = false, cerrada_en = '2026-12-11' where id = $1`, [cerrada!.id])
      const despues = (await base.db.query(`${calendario} from public.vacunas_de_parvadas_cerradas(array[$2::uuid]) v where v.parvada_id = $1 order by 1, 2`, [cerrada!.id, centros.CDMX])).rows
      expect(despues).toEqual(abiertas.filter((d) => d.efectiva < '2026-12-11'))
      const red = await pedir('direccion')
      for (const corte of ['2026-12-05', CORTE]) expect(semanaDe(red, 'CDMX', corte).sanidad, corte).toEqual(semanaDe(antes, 'CDMX', corte).sanidad)
    } finally {
      await base.db.query('update public.parvadas set activa = true, cerrada_en = null where id = $1', [cerrada!.id])
      await base.db.query('delete from public.capturas where id = any ($1)', [decisiones])
    }
  })

  it('al separar una parvada, la vacuna que ya debía se cuenta en las dos y la ya puesta solo en la de origen', async () => {
    const antes = await pedir('direccion')
    const alta = async (codigo: string, origen: string | null, nacimiento: string, fechaAlta: string) => {
      const id = randomUUID()
      await base.db.query(
        `insert into public.parvadas (id, centro_id, codigo, fecha_nacimiento, hembras_iniciales, machos_iniciales, etapa, fecha_alta, origen_parvada_id)
         values ($1, $2, $3, $4::date, 10, 0, 'crecimiento', $5::date, (select id from public.parvadas where codigo = $6))`,
        [id, centros.CDMX, codigo, nacimiento, fechaAlta, origen],
      )
      return id
    }
    // CRE-3 debía Gumboro desde el 8; a CRE-1 ya se la pusieron el 4 y debía Bronquitis desde el 8.
    const nuevas = [await alta('CRE-3-B', 'CRE-3', '2026-11-24', '2026-12-09'), await alta('CRE-1-B', 'CRE-1', '2026-11-17', '2026-12-09')]
    nuevas.push(await alta('CRE-3-C', 'CRE-3-B', '2026-11-24', '2026-12-10'))
    // La que llegó de fuera el 9 no debía nada aquí el 8.
    nuevas.push(await alta('CRE-4', null, '2026-11-24', '2026-12-09'))
    try {
      const red = await pedir('direccion')
      const era = semanaDe(antes, 'CDMX').sanidad!
      expect(semanaDe(red, 'CDMX').sanidad).toMatchObject({ tocaban: era.tocaban + 3, atrasadas: era.atrasadas + 3 })
      expect(semanaDe(red, 'CDMX', '2026-12-05').sanidad).toEqual(semanaDe(antes, 'CDMX', '2026-12-05').sanidad)
    } finally {
      for (const id of nuevas.reverse()) await base.db.query('delete from public.parvadas where id = $1', [id])
    }
  })

  it('al separar una parvada, la mortalidad acumulada no cuenta dos veces a las mismas aves', async () => {
    const madre = await nuevaParvada('SEP-1', 'COL', 200, 'crecimiento', '2026-10-05')
    await base.db.query(`update public.centros set fecha_arranque = '2026-11-28' where codigo = 'COL'`)
    const dia = (fecha: string, parvada: string, hembras: number, muertas: number) => capturar('R-02', 'COL', fecha, { hembras_presentes: hembras, mortalidad: muertas }, parvada)
    await dia('2026-12-05', madre, 200, 4)
    const hija = randomUUID()
    await base.db.query(
      `insert into public.parvadas (id, centro_id, codigo, fecha_nacimiento, hembras_iniciales, machos_iniciales, etapa, fecha_alta, origen_parvada_id)
       values ($1, $2, 'SEP-1-B', '2026-10-05', 80, 0, 'crecimiento', '2026-12-07', $3)`, [hija, centros.COL, madre])
    await base.db.exec('set session_replication_role = replica')
    await capturar('R-07', 'COL', '2026-12-07', { tipo: 'separar', hembras: 80, machos: 0, aves: 80 }, madre)
    await base.db.exec('set session_replication_role = origin')
    await dia('2026-12-08', hija, 80, 1)
    const col = centroDe(await pedir('direccion'), 'COL')
    expect(col.semanas.at(-1)!.crecimiento).toEqual({ aves: 195, mortalidad_acumulada_num: 5, mortalidad_acumulada_den: 200 })
    // 12 semanas: 28 de diciembre, dentro de las próximas cuatro.
    expect(col.al_dia.cumplen_12_semanas).toMatchObject([{ codigo: 'SEP-1', fecha: '2026-12-28', aves: 116 }, { codigo: 'SEP-1-B', aves: 79 }])
  })

  it.each([
    ['un miércoles', '2026-12-09', 4],
    ['un sábado que no es de esta semana', '2026-12-26', 4],
    ['sin fecha', null, 4],
    ['cero semanas', CORTE, 0],
    ['27 semanas', CORTE, 27],
    ['sin semanas', CORTE, null],
  ])('no acepta %s', async (_caso, corte, semanas) => {
    await expect(pedir('direccion', corte, semanas)).rejects.toMatchObject({ code: '22023' })
  })
})
