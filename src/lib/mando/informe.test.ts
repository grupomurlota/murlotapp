// @vitest-environment node
import type { Parvada } from '../supabase/tipos'
import { sumarDiasFecha } from '../dominio/fechas'
import { abrirBaseDemo, type BaseDemo } from '../demo/baseLocal'
import { idTarea } from '../routines/tareas'
import { cumplimientoDelPeriodo, type CatalogoRed } from './cumplimiento'
import { diferenciasInforme, faltantesDeLaSemana, ordenarAreas, type AreaInforme, type ContenidoInforme, type ParvadaInforme, type TareaInforme } from './informe'

/* Datos INVENTADOS. */
const CENTRO = { id: 'c0000000-0000-4000-8000-000000000001', codigo: 'VER', nombre: 'CIIDENNA Prueba', activo: true }
const PARVADA = 'p0000000-0000-4000-8000-000000000001'
const CORTE = '2026-12-19'
const DIAS = ['2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18']

const rutina = (codigo: string, cambios: object = {}) => ({
  id: `t-${codigo}`, codigo, version: 1, vigente: true, nombre: `Rutina ${codigo}`, modulo: 'reproductora', centros: ['VER'],
  frecuencia: { tipo: 'diaria' }, por: 'parvada', fase: 1, ...cambios,
})

const catalogo = (cambios: Partial<CatalogoRed> = {}): CatalogoRed =>
  ({
    centros: [CENTRO],
    modulos: [{ id: 'm1', centro_id: CENTRO.id, tipo: 'reproductora', activo: true }],
    areas: [{ id: 'a1', centro_id: CENTRO.id, modulo_id: 'm1', nombre: 'Caseta Prueba 1', tipo_area: 'caseta', capacidad: null, activa: true }],
    parvadas: [{ id: PARVADA, centro_id: CENTRO.id, area_id: 'a1', codigo: 'PRB-01', etapa: 'reproductora', activa: true, fecha_nacimiento: '2025-12-01' } as Parvada],
    planSemanal: [],
    // El informe del sábado anterior cae en la semana: no debe contarse.
    plantillas: [rutina('R-01'), rutina('R-21', { modulo: 'centro', por: 'centro', frecuencia: { tipo: 'semanal', dias: [6] } })],
    ...cambios,
  }) as unknown as CatalogoRed

const id = (fecha: string, codigo = 'R-01') => idTarea(CENTRO.id, codigo, fecha, PARVADA)
const tarea = (fecha: string, estado = 'enviada', motivo_omision: string | null = null, codigo = 'R-01'): TareaInforme => ({ id: id(fecha, codigo), fecha, codigo, estado, motivo_omision })
const INICIO = '2026-01-01'

describe('faltantesDeLaSemana', () => {
  const tareas = [...DIAS.slice(0, 5).map((d) => tarea(d)), tarea(DIAS[5]!, 'omitida', 'Sin agua')]

  it('separa lo que falta de lo que se omitió con motivo, y no cuenta el informe', () => {
    const r = faltantesDeLaSemana(catalogo(), CENTRO, CORTE, tareas, INICIO)
    const renglon = { codigo: 'R-01', nombre: 'Rutina R-01', lugar: 'PRB-01, Caseta Prueba 1' }
    expect(r).toEqual({
      faltan: [{ ...renglon, tareaId: id('2026-12-18'), fecha: '2026-12-18' }],
      omitidas: [{ ...renglon, tareaId: id('2026-12-17'), fecha: '2026-12-17', motivo: 'Sin agua' }],
      porEnviar: [],
      hoySinContar: false,
    })
  })

  it('lo que sigue en la cola del celular no falta', () => {
    const r = faltantesDeLaSemana(catalogo(), CENTRO, CORTE, tareas, INICIO, new Set([id('2026-12-18')]))
    expect(r.faltan).toEqual([])
    expect(r.porEnviar.map((x) => x.fecha)).toEqual(['2026-12-18'])
  })

  it('un borrador falta, y la otra bitácora de la parvada cubre el día', () => {
    const r = faltantesDeLaSemana(catalogo(), CENTRO, CORTE, [...tareas.slice(0, 4), tarea(DIAS[4]!, 'borrador'), tarea(DIAS[5]!, 'enviada', null, 'R-02')], INICIO, new Set([id('2026-12-18', 'R-02')]))
    expect(r.faltan.map((x) => x.fecha)).toEqual(['2026-12-16'])
    expect(r.porEnviar.map((x) => x.fecha)).toEqual(['2026-12-18'])
  })

  it('mientras corre la semana, ni hoy ni los días que siguen cuentan; el sábado ya cuentan todos', () => {
    const el = (hoy: string, tareasDelDia: TareaInforme[] = [], porEnviar = new Set<string>()) => faltantesDeLaSemana(catalogo(), CENTRO, CORTE, tareasDelDia, INICIO, porEnviar, hoy)
    expect(el('2026-12-14').faltan.map((x) => x.fecha)).toEqual(DIAS.slice(0, 2))
    expect(el('2026-12-18')).toMatchObject({ hoySinContar: true, faltan: DIAS.slice(0, 6).map((fecha) => ({ fecha })) })
    // Lo de hoy que ya tiene respuesta sí se ve.
    expect(el('2026-12-18', [], new Set([id('2026-12-18')])).porEnviar.map((x) => x.fecha)).toEqual(['2026-12-18'])
    expect(el(CORTE)).toMatchObject({ hoySinContar: false, faltan: DIAS.map((fecha) => ({ fecha })) })
  })

  it('antes del arranque no falta nada; sin arranque, tampoco', () => {
    const faltan = (arranque: string | null) => faltantesDeLaSemana(catalogo(), CENTRO, CORTE, [], arranque).faltan.map((x) => x.fecha)
    expect(faltan('2026-12-16')).toEqual(['2026-12-16', '2026-12-17', '2026-12-18'])
    expect(faltan(INICIO)).toEqual(DIAS)
    expect(faltan(null)).toEqual([])
  })
})

/* ---------------------------------------------------------------------------------------- */

const parvada = (cambios: Partial<ParvadaInforme> = {}): ParvadaInforme => ({
  parvada_id: PARVADA, codigo: 'PRB-01', etapa: 'reproductora', hembras: 381, machos: 39, mortalidad: 6, mortalidad_anterior: 4, salidas: 10,
  huevo: 400, huevo_anterior: 280, postura: 66.7, postura_anterior: 70, incubable: 72.5, incubable_anterior: null, dias_bitacora: 2, dias_bitacora_anterior: 1, ...cambios,
})
const area = (cambios: Partial<AreaInforme> = {}): AreaInforme => ({
  area_id: 'a1', nombre: 'Caseta Prueba 1', modulo: 'reproductora', tipo_area: 'caseta', parvadas: [], huevo_area: null, huevo_area_anterior: null,
  dias_huevo_area: 0, dias_huevo_area_anterior: 0, labores: [], observaciones: [], foto: null, ...cambios,
})
const contenido = (semana: Partial<ContenidoInforme['semana']> = {}, cambios: Partial<ContenidoInforme> = {}): ContenidoInforme => ({
  version: 1, centro: CENTRO, corte: CORTE, desde: DIAS[0]!, hasta: DIAS[6]!, semana_iso: 51, calculado_en: '2026-12-19T15:00:00+00:00', apartados: ['aves'],
  semana: { areas: [area({ parvadas: [parvada()] })], observaciones_centro: [], incubacion: [], bodega: [], vacunas: [], movimientos: [], logistica: {}, ...semana },
  al_dia: { existencias: [], dias_alimento: null, vacunas_pendientes: [] }, ...cambios,
})

describe('diferenciasInforme', () => {
  it('dice qué cifra cambió, con el antes y el ahora', () => {
    const ahora = contenido({ areas: [area({ parvadas: [parvada({ huevo: 490, postura: 70.1 })] })] })
    expect(diferenciasInforme(contenido(), ahora)).toEqual([
      { lugar: 'PRB-01, Caseta Prueba 1', dato: 'Huevo', antes: 400, ahora: 490 },
      { lugar: 'PRB-01, Caseta Prueba 1', dato: 'Postura', antes: 66.7, ahora: 70.1, unidad: '%' },
    ])
  })

  it('no marca el estado de hoy, un cambio de nombre ni la parvada que se movió de área', () => {
    const ahora = contenido(
      { areas: [area({ nombre: 'Caseta Renombrada' }), area({ area_id: 'a2', nombre: 'Caseta Prueba 2', parvadas: [parvada({ codigo: 'PRB-01-X', etapa: 'postura' })] })] },
      { calculado_en: '2026-12-22T15:00:00+00:00', al_dia: { existencias: [{ producto: 'Maíz', unidad: 'kg', existencia: 90 }], dias_alimento: null, vacunas_pendientes: [] } },
    )
    expect(diferenciasInforme(contenido(), ahora)).toEqual([])
  })

  it('una parvada que no estaba trae solo lo que tiene, y una que ya no está también se dice', () => {
    const nueva = contenido({ areas: [area({ parvadas: [parvada(), parvada({ parvada_id: 'p2', codigo: 'PRB-02', hembras: 90, machos: 0, mortalidad: null, mortalidad_anterior: null, salidas: 0, huevo: null, huevo_anterior: null, postura: null, postura_anterior: null, incubable: null, dias_bitacora: 0, dias_bitacora_anterior: 0 })] })] })
    const renglon = { lugar: 'PRB-02, Caseta Prueba 1', dato: 'Hembras' }
    expect(diferenciasInforme(contenido(), nueva)).toEqual([{ ...renglon, antes: null, ahora: 90 }])
    expect(diferenciasInforme(nueva, contenido())).toEqual([{ ...renglon, antes: 90, ahora: null }])
  })

  it('limpiezas, foto, lotes, bodega, vacunas y movimientos se emparejan por su clave', () => {
    const labor = { captura_id: 'l1', fecha: '2026-12-14', tipo: 'Encalado', producto: null }
    const lote = { captura_id: 'i1', linea: 'Domi', huevos_ingresados: 900, fecha_ingreso: '2026-11-24', fecha_nacedora: null, fecha_eclosion: null, nacidos_vivos: null, porcentaje_nacimiento: null, base_nacimiento: null, estado: 'cargado' as const }
    const producto = { clave: 'maiz', producto: 'Maíz', unidad: 'kg', entradas: 500, salidas: null, consumos: 120, conteo: null, conteo_fecha: null }
    const vacuna = { parvada_id: PARVADA, parvada_codigo: 'PRB-01', vacuna: 'newcastle', nombre: 'Newcastle', fecha: '2026-12-16', aves_vacunadas: 380, declarada: false }
    const movimiento = { captura_id: 'm1', parvada_id: PARVADA, parvada_codigo: 'PRB-01', fecha: '2026-12-16', tipo: 'salida_cliente', hembras: 10, machos: 0, aves: 10, de_area_id: 'a1', de_area: 'Caseta Prueba 1', a_area_id: null, a_area: null, parvada_destino_id: null, parvada_destino_codigo: null }
    const antes = contenido({
      areas: [area({ labores: [labor], foto: { ruta: 'x/1.jpg', fecha: '2026-12-14' } }), area({ area_id: 'a2', nombre: 'Caseta Prueba 2' })],
      incubacion: [lote], bodega: [producto], vacunas: [vacuna], movimientos: [movimiento],
    })
    const ahora = contenido({
      areas: [area({ foto: { ruta: 'x/2.jpg', fecha: '2026-12-14' } }), area({ area_id: 'a2', nombre: 'Caseta Prueba 2', labores: [labor] })],
      incubacion: [{ ...lote, captura_id: 'i2', huevos_ingresados: 300 }, { ...lote, fecha_nacedora: '2026-12-15' }],
      bodega: [{ ...producto, consumos: 150 }],
      vacunas: [],
      movimientos: [{ ...movimiento, captura_id: 'm2', tipo: 'conteo', hembras: 370, machos: 39, aves: 409, de_area_id: null, de_area: null }, { ...movimiento, hembras: 12, aves: 12, de_area: 'Caseta Renombrada' }],
    })
    expect(diferenciasInforme(antes, antes)).toEqual([])
    expect(diferenciasInforme(antes, ahora)).toEqual([
      { lugar: 'Caseta Prueba 1', dato: 'Foto de limpieza', antes: '14 dic', ahora: '14 dic, otra foto' },
      { lugar: 'Caseta Prueba 2', dato: 'Limpieza', antes: 'Encalado, Caseta Prueba 1, 14 dic', ahora: 'Encalado, Caseta Prueba 2, 14 dic' },
      { lugar: 'Incubación, Domi, carga del 24 nov', dato: 'Huevos cargados', antes: null, ahora: 300 },
      { lugar: 'Incubación, Domi, carga del 24 nov', dato: 'Fecha de carga', antes: null, ahora: '24 nov' },
      { lugar: 'Incubación, Domi, carga del 24 nov', dato: 'Paso a la nacedora', antes: null, ahora: '15 dic' },
      { lugar: 'Bodega', dato: 'Maíz, consumo', antes: 120, ahora: 150, unidad: 'kg' },
      { lugar: 'PRB-01', dato: 'Vacuna Newcastle', antes: '16 dic, 380 aves', ahora: null },
      { lugar: 'PRB-01', dato: 'Movimiento', antes: null, ahora: 'Conteo, 370 hembras y 39 machos, 16 dic' },
      { lugar: 'PRB-01', dato: 'Movimiento', antes: 'Salida a cliente, 10 hembras y 0 machos, 16 dic', ahora: 'Salida a cliente, 12 hembras y 0 machos, 16 dic' },
    ])
  })

  it('un producto o un corral con otro nombre no es un cambio; otro corral, sí', () => {
    const producto = { clave: 'p1', producto: 'Maíz', unidad: 'kg', entradas: 500, salidas: null, consumos: 120, conteo: null, conteo_fecha: null }
    const traslado = { captura_id: 'm1', parvada_id: PARVADA, parvada_codigo: 'PRB-01', fecha: '2026-12-16', tipo: 'traslado', hembras: 10, machos: 0, aves: 10, de_area_id: 'a1', de_area: 'Caseta Prueba 1', a_area_id: 'a2', a_area: 'Caseta Prueba 2', parvada_destino_id: null, parvada_destino_codigo: null }
    const antes = contenido({ bodega: [producto], movimientos: [traslado] })
    expect(diferenciasInforme(antes, contenido({ bodega: [{ ...producto, producto: 'Maíz molido' }], movimientos: [{ ...traslado, a_area: 'Caseta Renombrada' }] }))).toEqual([])
    expect(diferenciasInforme(antes, contenido({ bodega: [producto], movimientos: [{ ...traslado, a_area_id: 'a3', a_area: 'Caseta Prueba 3' }] }))).toMatchObject([
      { lugar: 'PRB-01', antes: expect.stringContaining('de Caseta Prueba 1 a Caseta Prueba 2, 16 dic'), ahora: expect.stringContaining('de Caseta Prueba 1 a Caseta Prueba 3, 16 dic') },
    ])
  })

  it('la logística solo se compara si viene en los dos', () => {
    const acopio = { recepciones: 1, piezas: 100, piezas_anterior: null, por_clase: [{ clase: 'primera' as const, piezas: 90 }], merma_piezas: 10, merma_porcentaje: 10 }
    const antes = contenido({ logistica: { acopio, entregas: null, vehiculos: { salidas: 1, km: 40 } } })
    const ahora = contenido({ logistica: { acopio: { ...acopio, recepciones: 2, por_clase: [{ clase: 'primera', piezas: 90 }, { clase: 'jumbo', piezas: 5 }] }, entregas: { hechas: 0, hechas_anterior: 0, con_incidencia: 0 } } })
    expect(diferenciasInforme(antes, ahora)).toEqual([
      { lugar: 'Acopio', dato: 'Recepciones', antes: 1, ahora: 2 },
      { lugar: 'Acopio', dato: 'Jumbo, piezas', antes: null, ahora: 5 },
    ])
    expect(diferenciasInforme(contenido(), ahora)).toEqual([])
    expect(diferenciasInforme(ahora, contenido({ logistica: undefined }))).toEqual([])
  })
})

it('ordena las áreas como se recorre el centro, y el 2 antes que el 10', () => {
  const a = (nombre: string, modulo: string | null, tipo_area: string | null = 'otro', area_id: string | null = nombre) => ({ nombre, modulo, tipo_area, area_id })
  const areas = [
    a('Sin área', null, null, null), a('Oficina', null), a('Bodega', null, 'bodega'), a('Incubadora', 'incubacion'), a('Corral 1', 'ponedora'),
    a('Caseta 10', 'reproductora'), a('Crianza', 'crecedora'), a('Caseta 2', 'reproductora'), a('Acopio', 'acopio'),
  ]
  expect(ordenarAreas(areas).map((x) => x.nombre)).toEqual(['Caseta 2', 'Caseta 10', 'Crianza', 'Corral 1', 'Incubadora', 'Bodega', 'Acopio', 'Oficina', 'Sin área'])
})

describe('con lo que calcula la base', () => {
  const HOY = '2026-12-18'
  const ULTIMO = '2026-12-12'
  let base: BaseDemo
  let red: CatalogoRed

  beforeAll(async () => {
    base = await abrirBaseDemo({ enMemoria: true, hoy: HOY })
    // Como llega por la API: las fechas, en texto.
    const filas = async (tabla: string, donde = 'true') => (await base.db.query<{ fila: never }>(`select to_jsonb(t) as fila from public.${tabla} t where ${donde}`)).rows.map((r) => r.fila)
    red = {
      centros: await filas('centros'), modulos: await filas('modulos_centro'), areas: await filas('areas', 'archivado_en is null'),
      parvadas: await filas('parvadas', 'archivado_en is null'), planSemanal: await filas('plan_semanal'), plantillas: await filas('plantillas_rutina', 'vigente'),
    }
  }, 120_000)
  afterAll(async () => {
    await base?.cerrar()
  })

  const centro = (codigo: string) => red.centros.find((c) => c.codigo === codigo)!
  const calcular = async (codigo: string) =>
    (await base.db.query<{ c: ContenidoInforme }>('select public.contenido_informe($1, $2::date) as c', [centro(codigo).id, ULTIMO])).rows[0]!.c

  it.each(['VER', 'CDMX'])('%s: sin cambios no hay diferencias, y cada cifra de la semana se compara', async (codigo) => {
    const firmado = await calcular(codigo)
    expect(diferenciasInforme(firmado, firmado)).toEqual([])
    const actual = structuredClone(firmado)
    let movidas = 0
    const mover = (x: object) => {
      for (const [k, v] of Object.entries(x)) if (typeof v === 'number' && !k.startsWith('version')) { (x as Record<string, unknown>)[k] = v + 1; movidas += 1 }
    }
    const { areas, incubacion, bodega, logistica } = actual.semana
    for (const a of areas) for (const x of [a, ...a.parvadas]) mover(x)
    for (const x of [...incubacion, ...bodega, ...Object.values(logistica).flatMap((l) => (l ? [l, ...('por_clase' in l ? l.por_clase : [])] : []))]) mover(x)
    expect(movidas).toBeGreaterThan(10)
    expect(diferenciasInforme(firmado, actual)).toHaveLength(movidas)
  })

  it('las que faltan son las mismas que cuenta Red en esos días', async () => {
    for (const { id: centro_id, codigo } of red.centros) {
      const tareas = (await base.db.query<TareaInforme & { centro_id: string }>(
        `select t.id, t.centro_id, t.fecha::text as fecha, p.codigo, t.estado::text as estado, t.motivo_omision
           from public.tareas_rutina t join public.plantillas_rutina p on p.id = t.plantilla_id where t.centro_id = $1`, [centro_id])).rows
      const { faltan } = faltantesDeLaSemana(red, centro(codigo), ULTIMO, tareas, INICIO)
      const dias = cumplimientoDelPeriodo(red, centro(codigo), sumarDiasFecha(ULTIMO, -1), tareas, INICIO, 7)
      const informeAnterior = tareas.some((t) => t.id === idTarea(centro_id, 'R-21', sumarDiasFecha(ULTIMO, -7)) && t.estado !== 'borrador') ? 0 : 1
      expect(faltan.length, codigo).toBe(dias.reduce((s, d) => s + d.faltantes, 0) - informeAnterior)
    }
  })
})
