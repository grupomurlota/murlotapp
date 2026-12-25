// @vitest-environment node
/**
 * Lo capturado sin señal se ve al momento (RF-CEN-08): sobre lo último descargado se aplican los
 * movimientos y las bitácoras que el servidor todavía no confirma, sin contarlos dos veces.
 * TODO INVENTADO: centros, parvadas, fechas y cantidades.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { abrirBaseDemo, type BaseDemo } from '../src/lib/demo/baseLocal'
import { CONTRASENA_DEMO, crearClienteDemo } from '../src/lib/demo/clienteDemo'
import { resumenInicial } from '../src/lib/dominio/aves'
import { encolarAnulacion, sePuedeEnviarAnulacion } from '../src/features/centros/operacion/anulacion'
import { sincronizarCatalogo, type CatalogoCentro } from '../src/lib/offline/cache'
import { aplicarCapasLocales } from '../src/lib/offline/capasLocales'
import { encolarCaptura, leerCapturaLocal } from '../src/lib/offline/cola'
import { db, type CapturaLocal } from '../src/lib/offline/db'
import { leerConCapas, leerOperacion, operacionVacia, sincronizarOperacion, type AvesParvada, type MovimientoParvada, type Operacion } from '../src/lib/offline/operacion'
import { configurarSincronizacion, construirPayload, crearTransporteSupabase, detenerSincronizacion, type Transporte } from '../src/lib/offline/sincronizar'
import { parvadaEspera } from '../src/lib/routines/tareas'
import { fechaHoyMexico, type Parvada } from '../src/lib/supabase/tipos'

const id = (n: number) => `ca900000-0000-4000-8000-${String(n).padStart(12, '0')}`
const CENTRO = id(1)
const [P, Q, N, AREA_1, AREA_2, YO, OTRA] = [id(11), id(12), id(100), id(21), id(22), id(31), id(32)]
const DESCARGA = '2026-05-12T18:00:00.000Z'

const parvada = (cambios: Partial<Parvada> = {}): Parvada => ({
  id: P, centro_id: CENTRO, area_id: AREA_1, linea_id: null, codigo: 'PRUEBA-P', lote_origen: null, fecha_nacimiento: '2026-01-05',
  hembras_iniciales: 500, machos_iniciales: 50, etapa: 'crecimiento', destino: 'propia', activa: true, ...cambios,
})
const area = (idArea: string, nombre: string) => ({ id: idArea, centro_id: CENTRO, modulo_id: null, nombre, tipo_area: 'corral', capacidad: null, activa: true })

function catalogoCon(parvadas: Parvada[] = [parvada()], sincronizadoEn = DESCARGA): CatalogoCentro {
  return {
    centroId: CENTRO, centro: null, modulos: [], areas: [area(AREA_1, 'Corral 1'), area(AREA_2, 'Corral 2')], lineas: [], planSemanal: [],
    parvadas, plantillas: [], plantillasAnteriores: [], tareas: [], sincronizadoEn,
  }
}

const avesDe = (p: Parvada, cambios: Partial<AvesParvada> = {}): AvesParvada => ({ ...resumenInicial(p), ...cambios })

const operacionCon = (cambios: Partial<Operacion> = {}): Operacion => ({
  ...operacionVacia(CENTRO), sincronizadoEn: DESCARGA, aves: [avesDe(parvada())], ...cambios,
})

function captura(n: number, datos: Record<string, unknown>, cambios: Partial<CapturaLocal> = {}): CapturaLocal {
  const parvadaId = cambios.parvadaId ?? P
  return {
    id: id(n), tareaId: null, centroId: CENTRO, plantillaId: 't-R-07', plantillaVersion: 2, plantillaCodigo: 'R-07', fecha: '2026-05-12',
    areaId: null, parvadaId, datos: { parvada: parvadaId, ...datos }, camposActualizadosEn: {}, fotoIds: [], autorId: YO,
    capturadoEn: '2026-05-12T19:00:00.000Z', estado: 'pendiente', intentos: 0, ...cambios,
  }
}
const separar = (cambios: Partial<CapturaLocal> = {}) =>
  captura(100, { tipo: 'separar', hembras: 60, machos: 5, aves: 65, a_corral: AREA_2, codigo_nuevo: 'PRUEBA-N' }, cambios)
const bitacora = (n: number, parvadaId: string, mortalidad: number, cambios: Partial<CapturaLocal> = {}) =>
  captura(n, { mortalidad }, { plantillaCodigo: 'R-02', parvadaId, ...cambios })

/** El movimiento tal como lo descarga el celular. */
const movimiento = (n: number, cambios: Partial<MovimientoParvada>): MovimientoParvada => ({
  id: id(n), parvada_id: P, fecha: '2026-05-11', capturado_en: '2026-05-11T16:00:00+00:00', capturado_inicial_en: '2026-05-11T16:00:00+00:00',
  tipo: null, de_area_id: null, a_area_id: null, aves: null, hembras: null, machos: null, cliente_granja: null, parvada_destino_id: null, anulado: false, ...cambios,
})
const anulacion = (n: number, cambios: Partial<CapturaLocal> = {}) => {
  const c = captura(n, {}, { resultado: { id: id(n), resultado: 'creada', conflictos: 0 }, enviadaEn: '2026-05-11T17:00:00.000Z', ...cambios })
  // Un movimiento de otro celular se anula solo con estos dos datos.
  return { ...c, datos: { anulado: true, motivo_anulacion: 'Se registró por error' } }
}

const aplicar = (capturas: CapturaLocal[], operacion = operacionCon(), catalogo = catalogoCon(), sinCaptura?: string) =>
  aplicarCapasLocales(catalogo, operacion, capturas, YO, { sinCaptura })
const aves = (r: { operacion: Operacion }, parvadaId = P) => r.operacion.aves.find((a) => a.parvada_id === parvadaId)

describe('movimientos y bitácoras sin enviar', () => {
  it('separar 60 sin señal: la nueva aparece con 60 y la original baja a 440', () => {
    const r = aplicar([separar(), bitacora(2, N, 1)])
    expect(aves(r)).toMatchObject({ hembras_actuales: 440, machos_actuales: 45, traspasos_acumulados: 65, aves_alojadas: 550 })
    expect(aves(r, N)).toMatchObject({ hembras_actuales: 59, machos_actuales: 5, mortalidad_hembras_acumulada: 1, aves_alojadas: 65 })
    expect(r.catalogo.parvadas.find((p) => p.id === N)).toMatchObject({
      codigo: 'PRUEBA-N', area_id: AREA_2, activa: true, origen_parvada_id: P, fecha_nacimiento: '2026-01-05', etapa: 'crecimiento',
      hembras_iniciales: 60, machos_iniciales: 5, fecha_alta: '2026-05-12',
    })
    expect(r.operacion.movimientos).toEqual([expect.objectContaining({ id: N, parvada_id: P, tipo: 'separar', aves: 65, hembras: 60, sinEnviar: true })])
  })

  it('la parvada nueva no abre días faltantes de antes, aunque la separación traiga una fecha pasada', () => {
    const c = separar()
    const r = aplicar([{ ...c, datos: { ...c.datos, fecha_movimiento: '2026-05-08' } }])
    const nueva = r.catalogo.parvadas.find((p) => p.id === N)!
    expect(nueva.fecha_alta).toBe('2026-05-08')
    expect(['2026-05-08', '2026-05-11', '2026-05-12'].filter((d) => parvadaEspera(nueva, d))).toEqual(['2026-05-12'])
  })

  it('separar, separar de la nueva y juntar, aunque la primera se haya corregido al final', () => {
    const N2 = id(101)
    const r = aplicar([
      separar({ capturadoEn: '2026-05-12T21:00:00.000Z' }),
      captura(101, { tipo: 'separar', hembras: 20, machos: 0 }, { parvadaId: N }),
      captura(102, { tipo: 'juntar', parvada_destino: P, hembras: 10, machos: 0 }, { parvadaId: N2, capturadoEn: '2026-05-12T20:00:00.000Z' }),
    ])
    expect([P, N, N2].map((x) => aves(r, x)?.hembras_actuales)).toEqual([450, 40, 10])
    // Las que regresan a la de origen ya estaban alojadas.
    expect(aves(r)?.aves_alojadas).toBe(550)
    expect(r.catalogo.parvadas.find((p) => p.id === N2)).toMatchObject({ codigo: 'PRUEBA-N-B', origen_parvada_id: N })
  })

  it('un código repetido se numera igual que en la base', () => {
    const { codigo_nuevo: _codigo, ...datos } = separar().datos
    const r = aplicar([separar({ datos })], operacionCon(), catalogoCon([parvada(), parvada({ id: Q, codigo: 'PRUEBA-P-B' })]))
    expect(r.catalogo.parvadas.find((p) => p.id === N)?.codigo).toBe('PRUEBA-P-B-2')
  })

  it('la parvada separada trae el calendario de su origen; lo que se le aplicó después de separarla le falta a la nueva', () => {
    const vacuna = (cambios: object) => ({ parvada_id: P, parvada_codigo: 'PRUEBA-P', plan_id: 'v1', estado: 'vencida', fecha_aplicada: null, ...cambios }) as Operacion['calendario'][number]
    const calendario = [vacuna({}), vacuna({ plan_id: 'v2', estado: 'aplicada', fecha_aplicada: '2026-05-01' }), vacuna({ plan_id: 'v3', estado: 'aplicada', fecha_programada: '2026-05-12', fecha_aplicada: '2026-05-13' })]
    const N2 = id(101)
    const r = aplicarCapasLocales(catalogoCon(), operacionCon({ calendario }), [separar(), captura(101, { tipo: 'separar', hembras: 20, machos: 0 }, { parvadaId: N })], YO, { hoy: '2026-05-13' })
    const de = (parvadaId: string) => r.operacion.calendario.filter((v) => v.parvada_id === parvadaId).map((v) => `${v.parvada_codigo} ${v.plan_id} ${v.estado}`)
    expect(de(P)).toHaveLength(3)
    expect(de(N)).toEqual(['PRUEBA-N v1 vencida', 'PRUEBA-N v2 aplicada', 'PRUEBA-N v3 vencida'])
    expect(de(N2)).toEqual(['PRUEBA-N-B v1 vencida', 'PRUEBA-N-B v2 aplicada', 'PRUEBA-N-B v3 vencida'])
  })

  it('separada y cerrada sin señal: ya no pide vacunas y la de origen conserva las suyas', () => {
    const calendario = [{ parvada_id: P, parvada_codigo: 'PRUEBA-P', plan_id: 'v1', estado: 'vencida', fecha_aplicada: null } as Operacion['calendario'][number]]
    const r = aplicar([separar(), captura(102, { tipo: 'cierre', motivo: 'Salieron todas' }, { parvadaId: N })], operacionCon({ calendario }))
    expect(r.operacion.calendario).toEqual(calendario)
  })

  it('una vacuna aplazada o aclarada sin señal deja de estar vencida; con error, demasiado lejos o de otra dosis, no', () => {
    const dosis = (cambios: object = {}) =>
      ({ parvada_id: P, parvada_codigo: 'PRUEBA-P', plan_id: 'v1', vacuna: 'viruela', semana_edad: 8, fecha_programada: '2026-05-08', estado: 'vencida', fecha_aplicada: null, ...cambios }) as Operacion['calendario'][number]
    const decidir = (datos: Record<string, unknown>, cambios: Partial<CapturaLocal> = {}) =>
      captura(103, { vacuna: 'viruela', semana_plan: 8, ...datos }, { plantillaCodigo: 'R-27', ...cambios })
    const aplazar = { decision: 'aplazada', nueva_fecha: '2026-05-15', motivo: 'clima' }
    const con = (capturas: CapturaLocal[], v = dosis()) =>
      aplicarCapasLocales(catalogoCon(), operacionCon({ calendario: [v] }), capturas, YO, { hoy: '2026-05-12' }).operacion.calendario.map((x) => `${x.parvada_codigo} ${x.estado}`)
    expect(con([decidir(aplazar)])).toEqual(['PRUEBA-P proxima'])
    expect(con([decidir(aplazar, { estado: 'enviada', enviadaEn: '2026-05-12T19:00:00.000Z' })])).toEqual(['PRUEBA-P proxima'])
    expect(con([decidir({ decision: 'ya_aplicada', fecha_aplicacion: '2026-05-09' })])).toEqual(['PRUEBA-P aplicada'])
    // Y la que se separa después la trae igual.
    expect(con([decidir(aplazar), separar()])).toEqual(['PRUEBA-P proxima', 'PRUEBA-N proxima'])
    for (const nada of [
      decidir(aplazar, { estado: 'error' }), decidir(aplazar, { estado: 'enviada', enviadaEn: '2026-05-12T17:00:00.000Z' }),
      decidir({ ...aplazar, nueva_fecha: '2027-05-15' }), decidir({ ...aplazar, semana_plan: 16 }),
    ]) expect(con([nada])).toEqual(['PRUEBA-P vencida'])
    expect(con([decidir(aplazar)], dosis({ estado: 'aplicada', fecha_aplicada: '2026-05-10' }))).toEqual(['PRUEBA-P aplicada'])
  })

  it('un traslado cambia el corral y un cierre cierra la parvada en 0', () => {
    const vacuna = { parvada_id: P, estado: 'vencida' } as Operacion['calendario'][number]
    const mover = aplicar([captura(2, { tipo: 'traslado', a_corral: AREA_2 })])
    expect(mover.catalogo.parvadas[0]).toMatchObject({ area_id: AREA_2, activa: true })
    expect(aves(mover)).toMatchObject({ hembras_actuales: 500 })
    const cerrar = aplicar([captura(3, { tipo: 'cierre', motivo: 'Salieron todas' })], operacionCon({ calendario: [vacuna] }))
    expect(cerrar.catalogo.parvadas[0]).toMatchObject({ activa: false, cerrada_en: '2026-05-12', motivo_cierre: 'Salieron todas' })
    expect(aves(cerrar)).toMatchObject({ hembras_actuales: 0, machos_actuales: 0 })
    expect(cerrar.operacion.calendario).toEqual([])
  })

  it('lo de otra persona del mismo celular, un borrador, otro centro y la captura que se corrige no se aplican', () => {
    const [catalogo, operacion] = [catalogoCon(), operacionCon()]
    const r = aplicar(
      [separar({ autorId: OTRA }), bitacora(2, P, 3, { estado: 'borrador' }), bitacora(3, P, 3, { centroId: id(2) }), bitacora(4, P, 3)],
      operacion, catalogo, id(4),
    )
    expect(r.catalogo).toBe(catalogo)
    expect(r.operacion).toBe(operacion)
  })

  it('lo que el servidor rechazó sigue contando mientras se corrige', () => {
    expect(aves(aplicar([separar({ estado: 'error' })]))).toMatchObject({ hembras_actuales: 440 })
  })
})

describe('no se cuenta dos veces', () => {
  it('enviado antes de la descarga ya viene en ella; enviado a la mitad o después, todavía se aplica', () => {
    const enviada = (enviadaEn: string) => aves(aplicar([separar({ estado: 'enviada', enviadaEn })]))?.hembras_actuales
    expect(enviada('2026-05-12T17:59:00.000Z')).toBe(500)
    expect(enviada('2026-05-12T18:00:05.000Z')).toBe(440)
  })

  it('con el reloj adelantado y luego corregido, lo que ya venía en la descarga no se repite y lo que no venía no desaparece', () => {
    const conMarcas = (enviadas: string[]) => [{ ...operacionCon(), enviadas }, { ...catalogoCon(), enviadas }] as const
    const adelantada = separar({ estado: 'enviada', enviadaEn: '2026-05-12T19:30:00.000Z' })
    expect(aves(aplicar([adelantada], ...conMarcas([`${N}|2026-05-12T19:30:00.000Z`])))?.hembras_actuales).toBe(500)
    // La descarga se hizo con el reloj adelantado: el envío, posterior, parece de antes.
    const r = aplicar([separar({ estado: 'enviada', enviadaEn: '2026-05-12T17:30:00.000Z' })], ...conMarcas([]))
    expect(aves(r)?.hembras_actuales).toBe(440)
    expect(r.catalogo.parvadas.map((p) => p.codigo)).toEqual(['PRUEBA-P', 'PRUEBA-N'])
  })

  it('la respuesta se perdió pero la descarga ya trae el movimiento y la bitácora', () => {
    const operacion = operacionCon({
      aves: [avesDe(parvada(), { hembras_actuales: 438, saldo_hembras: 438, machos_actuales: 45, saldo_machos: 45, ultima_bitacora: '2026-05-12' })],
      movimientos: [movimiento(100, { tipo: 'separar', hembras: 60, machos: 5, fecha: '2026-05-12' })],
    })
    const r = aplicar([separar(), bitacora(2, P, 2)], operacion)
    expect(aves(r)).toMatchObject({ hembras_actuales: 438, machos_actuales: 45 })
    expect(r.operacion.movimientos).toHaveLength(1)
  })

  it('bitácoras de varios días enviadas a media descarga: si vino la última, también las anteriores', () => {
    const [d10, d11, d12] = [['2026-05-10', '01'], ['2026-05-11', '02'], ['2026-05-12', '03']].map(([fecha, s], i) =>
      bitacora(2 + i, P, 1, { fecha, estado: 'enviada', enviadaEn: `2026-05-12T18:00:${s}.000Z` })) as [CapturaLocal, CapturaLocal, CapturaLocal]
    const con = (hembras: number, ultima: string | null) =>
      aves(aplicar([d10, d11, d12], operacionCon({ aves: [avesDe(parvada(), { hembras_actuales: hembras, saldo_hembras: hembras, ultima_bitacora: ultima })] })))?.hembras_actuales
    // La descarga empezó a las 18:00:00 y alcanzó a traer 0, 2 o las 3.
    expect([con(500, null), con(498, '2026-05-11'), con(497, '2026-05-12')]).toEqual([497, 497, 497])
  })

  it('si solo se descargó la operación, la parvada nueva sigue en la lista; anulada por otro celular, no', () => {
    const c = separar({ estado: 'enviada', enviadaEn: '2026-05-12T17:00:00.000Z' })
    const operacion = (anulado: boolean) => operacionCon({ movimientos: [movimiento(100, { tipo: 'separar', hembras: 60, machos: 5, a_area_id: AREA_2, anulado })] })
    const viejo = catalogoCon([parvada()], '2026-05-12T16:00:00.000Z')
    const codigos = (r: { catalogo: CatalogoCentro }) => r.catalogo.parvadas.map((p) => p.codigo)
    expect(codigos(aplicar([c], operacion(false), viejo))).toEqual(['PRUEBA-P', 'PRUEBA-N'])
    expect(codigos(aplicar([c], operacion(true), viejo))).toEqual(['PRUEBA-P'])
    // Ya con el catálogo de después, manda el catálogo.
    expect(codigos(aplicar([c], operacion(false)))).toEqual(['PRUEBA-P'])
  })
})

describe('anular sin señal', () => {
  const junta = movimiento(5, { tipo: 'juntar', hembras: 196, machos: 20, parvada_destino_id: Q })
  const conJunta = (deQ: Partial<AvesParvada> = {}) =>
    operacionCon({
      aves: [
        avesDe(parvada(), { hembras_actuales: 0, machos_actuales: 0, saldo_hembras: 0, saldo_machos: 0, traspasos_acumulados: 216 }),
        avesDe(parvada({ id: Q }), { hembras_actuales: 306, machos_actuales: 20, saldo_hembras: 306, saldo_machos: 20, entradas_acumuladas: 216, aves_alojadas: 326, ...deQ }),
      ],
      movimientos: [junta],
    })
  const catalogo = catalogoCon([parvada(), parvada({ id: Q, codigo: 'PRUEBA-Q' })])

  it.each(['pendiente', 'enviando', 'enviada'] as const)('una junta de 196 y 20 (%s): la de origen las recupera y la de destino las pierde', (estado) => {
    const r = aplicar([anulacion(5, { estado, ...(estado === 'enviada' ? { enviadaEn: '2026-05-12T19:00:00.000Z' } : {}) })], conJunta(), catalogo)
    expect(aves(r)).toMatchObject({ hembras_actuales: 196, machos_actuales: 20, traspasos_acumulados: 0 })
    expect(aves(r, Q)).toMatchObject({ hembras_actuales: 110, machos_actuales: 0, entradas_acumuladas: 0, aves_alojadas: 110 })
    expect(aves(r)?.aproximado ?? false).toBe(false)
    expect(r.operacion.movimientos).toEqual([expect.objectContaining({ id: id(5), anulado: true })])
  })

  it('si la anulación queda en error, el número vuelve al de la base; ya anulada en la base, no se repite', () => {
    const conError = aplicar([anulacion(5, { estado: 'error' })], conJunta(), catalogo)
    expect([aves(conError)?.hembras_actuales, aves(conError, Q)?.hembras_actuales]).toEqual([0, 306])
    expect(conError.operacion.movimientos[0]?.anulado).toBe(false)
    const yaAnulada = aplicar([anulacion(5)], { ...conJunta(), movimientos: [{ ...junta, anulado: true }] }, catalogo)
    expect(aves(yaAnulada, Q)?.hembras_actuales).toBe(306)
  })

  it('si la parvada ya se contó después, su número no cambia', () => {
    const r = aplicar([anulacion(5)], conJunta({ ultimo_conteo_fecha: '2026-05-12', ultimo_conteo_orden: '2026-05-12T15:00:00+00:00' }), catalogo)
    expect(aves(r)?.hembras_actuales).toBe(196)
    expect(aves(r, Q)).toMatchObject({ hembras_actuales: 306, entradas_acumuladas: 0 })
  })

  it('anular una separación quita la parvada nueva; anular un cierre reactiva la suya, con un número aproximado', () => {
    const nueva = parvada({ id: N, codigo: 'PRUEBA-N', hembras_iniciales: 60, machos_iniciales: 5, origen_parvada_id: P })
    const operacion = operacionCon({
      aves: [avesDe(parvada(), { hembras_actuales: 440, machos_actuales: 45, saldo_hembras: 440, saldo_machos: 45, traspasos_acumulados: 65 }), avesDe(nueva)],
      movimientos: [movimiento(100, { tipo: 'separar', hembras: 60, machos: 5 })],
    })
    const r = aplicar([anulacion(100)], operacion, catalogoCon([parvada(), nueva]))
    expect(r.catalogo.parvadas.map((p) => p.id)).toEqual([P])
    expect(r.operacion.aves).toEqual([expect.objectContaining({ parvada_id: P, hembras_actuales: 500, machos_actuales: 50 })])

    const hora = '2026-05-11T16:00:00+00:00'
    const cerrada = operacionCon({
      aves: [avesDe(parvada(), {
        hembras_actuales: 0, machos_actuales: 0, saldo_hembras: 0, saldo_machos: 0,
        ultimo_conteo_fecha: '2026-05-11', ultimo_conteo_orden: hora, ultimo_evento_fecha: '2026-05-11', ultimo_evento_orden: hora,
      })],
      movimientos: [movimiento(6, { tipo: 'cierre' })],
    })
    const abierta = aplicar([anulacion(6)], cerrada, catalogoCon([parvada({ activa: false, cerrada_en: '2026-05-11', motivo_cierre: 'Prueba' })]))
    expect(abierta.catalogo.parvadas[0]).toMatchObject({ activa: true, cerrada_en: null, motivo_cierre: null })
    expect(aves(abierta)?.aproximado).toBe(true)
  })

  it('anular el cierre y luego la salida que la vació regresa las aves de esa salida', () => {
    const operacion = operacionCon({
      aves: [avesDe(parvada(), {
        hembras_actuales: 0, machos_actuales: 0, saldo_hembras: 0, saldo_machos: 0, salidas_acumuladas: 412,
        ultimo_conteo_fecha: '2026-05-11', ultimo_conteo_orden: '2026-05-11T16:00:00+00:00',
      })],
      movimientos: [movimiento(6, { tipo: 'cierre' }), movimiento(7, { tipo: 'salida_centro', fecha: '2026-05-10', hembras: 412, machos: 0, aves: 412, capturado_inicial_en: '2026-05-10T16:00:00+00:00' })],
    })
    const r = aplicar([anulacion(6), anulacion(7)], operacion, catalogoCon([parvada({ activa: false, cerrada_en: '2026-05-11' })]))
    expect(aves(r)).toMatchObject({ hembras_actuales: 412, machos_actuales: 0, salidas_acumuladas: 0, aproximado: true })
  })

  it('anular el cierre y una salida anterior a un conteo más viejo: ese conteo ya no la traía, así que no se suma', () => {
    const operacion = operacionCon({
      aves: [avesDe(parvada(), {
        hembras_actuales: 0, machos_actuales: 0, saldo_hembras: 0, saldo_machos: 0, salidas_acumuladas: 62,
        ultimo_conteo_fecha: '2026-05-11', ultimo_conteo_orden: '2026-05-11T16:00:00+00:00',
      })],
      movimientos: [
        movimiento(6, { tipo: 'cierre' }),
        movimiento(8, { tipo: 'conteo', fecha: '2026-05-09', hembras: 438, machos: 50, diferencia: -2, capturado_inicial_en: '2026-05-09T16:00:00+00:00' }),
        movimiento(7, { tipo: 'descarte', fecha: '2026-05-08', hembras: 62, machos: 0, aves: 62, capturado_inicial_en: '2026-05-08T16:00:00+00:00' }),
      ],
    })
    const r = aplicar([anulacion(6), anulacion(7)], operacion, catalogoCon([parvada({ activa: false, cerrada_en: '2026-05-11' })]))
    expect(aves(r)).toMatchObject({ hembras_actuales: 0, salidas_acumuladas: 0, ultimo_conteo_fecha: '2026-05-09', ultimo_conteo_diferencia: -2, aproximado: true })
  })

  it('anular un traslado regresa la parvada al corral del traslado anterior o, si no hay, al de donde salió', () => {
    const traslado = movimiento(7, { tipo: 'traslado', de_area_id: AREA_1, a_area_id: AREA_2 })
    const enDos = catalogoCon([parvada({ area_id: AREA_2 })])
    expect(aplicar([anulacion(7)], operacionCon({ movimientos: [traslado] }), enDos).catalogo.parvadas[0]?.area_id).toBe(AREA_1)
    const anterior = movimiento(8, { tipo: 'traslado', fecha: '2026-05-09', de_area_id: AREA_1, a_area_id: AREA_2 })
    expect(aplicar([anulacion(7)], operacionCon({ movimientos: [traslado, anterior] }), enDos).catalogo.parvadas[0]?.area_id).toBe(AREA_2)
  })

  it('enviado después de la descarga y luego anulado: sigue en la lista como anulado y no cuenta', () => {
    const c = captura(9, { tipo: 'descarte', hembras: 30, machos: 0, aves: 30 }, { resultado: { id: id(9), resultado: 'creada', conflictos: 0 }, enviadaEn: '2026-05-12T19:01:00.000Z' })
    const r = aplicar([{ ...c, datos: { ...c.datos, anulado: true } }])
    expect(aves(r)?.hembras_actuales).toBe(500)
    expect(r.operacion.movimientos).toEqual([expect.objectContaining({ id: id(9), tipo: 'descarte', anulado: true, sinEnviar: true })])
  })

  it('algo que nunca se envió y se anula no cuenta', () => {
    const c = separar()
    expect(aplicar([{ ...c, datos: { ...c.datos, anulado: true } }]).catalogo.parvadas).toHaveLength(1)
  })
})

describe('un conteo sin enviar', () => {
  const conteo = captura(2, { tipo: 'conteo', hembras: 480, machos: 44 }, { capturadoEn: '2026-05-12T18:00:00.000Z' })
  const conUltimo = (orden: string) => operacionCon({ aves: [avesDe(parvada(), { ultimo_evento_fecha: '2026-05-12', ultimo_evento_orden: orden, ultima_bitacora: '2026-05-12' })] })

  it('de mediodía, con la bitácora de ese día de otro celular ya descargada: el número es exacto', () => {
    const r = aves(aplicar([conteo], conUltimo('2026-05-12T06:00:00+00:00')))
    expect(r).toMatchObject({ hembras_actuales: 480, machos_actuales: 44 })
    expect(r?.aproximado ?? false).toBe(false)
  })

  it('con una salida de las 17:00 de otro celular ya descargada: sale aproximado, hasta otro conteo', () => {
    const operacion = conUltimo('2026-05-12T23:00:00+00:00')
    expect(aves(aplicar([conteo], operacion))).toMatchObject({ hembras_actuales: 480, aproximado: true })
    const otro = captura(3, { tipo: 'conteo', hembras: 470, machos: 44 }, { fecha: '2026-05-13', capturadoEn: '2026-05-13T18:00:00.000Z' })
    const r = aves(aplicar([conteo, otro], operacion))
    expect(r?.hembras_actuales).toBe(470)
    expect(r?.aproximado ?? false).toBe(false)
  })
})

describe('dos celulares contra la base de demostración', () => {
  let base: BaseDemo
  let cliente: SupabaseClient
  let real: Transporte
  let centroId = ''
  let autorId = ''
  let senal = false
  const hoy = fechaHoyMexico()
  const plantillas = new Map<string, { id: string; version: number }>()

  beforeAll(async () => {
    base = await abrirBaseDemo({ enMemoria: true, hoy })
    const demo = crearClienteDemo({ obtenerBase: async () => base })
    expect((await demo.auth.signInWithPassword({ email: 'graciela.montiel@ejemplo.test', password: CONTRASENA_DEMO })).error).toBeNull()
    cliente = demo as unknown as SupabaseClient
    real = crearTransporteSupabase(() => cliente)
    autorId = (await cliente.auth.getSession()).data.session!.user.id
    centroId = (await base.db.query<{ id: string }>(`select id from public.centros where codigo = 'VER'`)).rows[0]!.id
    const { rows } = await base.db.query<{ codigo: string; id: string; version: number }>('select codigo, id, version from public.plantillas_rutina where vigente')
    for (const f of rows) plantillas.set(f.codigo, f)
  }, 120_000)
  afterAll(async () => {
    detenerSincronizacion()
    await base?.cerrar()
  })
  beforeEach(async () => {
    await Promise.all(db.tables.map((t) => t.clear()))
    senal = false
  })

  function nuevaCaptura(codigo: 'R-02' | 'R-07', parvadaId: string, datos: Record<string, unknown>): CapturaLocal {
    const ahora = new Date().toISOString()
    const plantilla = plantillas.get(codigo)!
    const todos = { parvada: parvadaId, ...datos }
    return {
      id: crypto.randomUUID(), tareaId: null, centroId, plantillaId: plantilla.id, plantillaVersion: plantilla.version, plantillaCodigo: codigo,
      fecha: hoy, areaId: null, parvadaId, datos: todos, camposActualizadosEn: Object.fromEntries(Object.keys(todos).map((k) => [k, ahora])),
      fotoIds: [], autorId, capturadoEn: ahora, estado: 'pendiente', intentos: 0,
    }
  }
  async function guardar(...datos: Parameters<typeof nuevaCaptura>): Promise<string> {
    const c = nuevaCaptura(...datos)
    await encolarCaptura(c)
    return c.id
  }
  /** Llega directo al servidor desde otro celular. */
  const desdeOtroCelular = (c: CapturaLocal) => real.enviarCaptura(construirPayload(c, [], 'celular-2'))
  async function descargar() {
    await sincronizarCatalogo(centroId, cliente, hoy)
    await sincronizarOperacion(centroId, cliente, hoy)
  }
  async function crearParvada(codigo: string, hembras: number, machos: number): Promise<string> {
    const nueva = crypto.randomUUID()
    await base.db.query(
      `insert into public.parvadas (id, centro_id, codigo, fecha_nacimiento, hembras_iniciales, machos_iniciales, etapa) values ($1, $2, $3, '2026-01-05', $4, $5, 'crecimiento')`,
      [nueva, centroId, codigo, hembras, machos],
    )
    return nueva
  }

  type Cuenta = [hembras: number, machos: number, sinCuadrar: number] | null
  const enElCelular = async (parvadaId: string): Promise<Cuenta> => {
    const a = (await leerConCapas(centroId, autorId)).operacion.aves.find((x) => x.parvada_id === parvadaId)
    return a ? [a.hembras_actuales, a.machos_actuales, a.sin_cuadrar ?? 0] : null
  }
  const enLaBase = async (parvadaId: string): Promise<Cuenta> => {
    const { rows } = await base.db.query<{ h: number; m: number; s: number }>(
      'select hembras_actuales as h, machos_actuales as m, sin_cuadrar as s from public.v_aves_parvada where parvada_id = $1', [parvadaId])
    return rows[0] ? [rows[0].h, rows[0].m, rows[0].s] : null
  }

  it('separar sin señal mientras otro celular saca casi todas: los dos lados terminan igual', async () => {
    const motor = configurarSincronizacion({ transporte: real, enLinea: () => senal, usarLocks: false, dispositivo: () => 'celular-1' })
    const origen = await crearParvada('PRUEBA-CAPAS', 500, 50)
    await desdeOtroCelular(nuevaCaptura('R-02', origen, { hembras_presentes: 500, mortalidad: 2 }))
    await descargar()
    expect([await enElCelular(origen), await enLaBase(origen)]).toEqual([[498, 50, 0], [498, 50, 0]])

    // Celular 1, sin señal: separa 60 y 5, y en la nueva muere una.
    const nueva = await guardar('R-07', origen, { tipo: 'separar', codigo_nuevo: 'PRUEBA-CAPAS-N', hembras: 60, machos: 5, aves: 65 })
    const muerta = await guardar('R-02', nueva, { hembras_presentes: 60, mortalidad: 1 })
    expect([await enElCelular(origen), await enElCelular(nueva)]).toEqual([[438, 45, 0], [59, 5, 0]])
    expect([await enLaBase(origen), await enLaBase(nueva)]).toEqual([[498, 50, 0], null])
    expect((await leerConCapas(centroId, autorId)).catalogo.parvadas.find((p) => p.id === nueva)?.codigo).toBe('PRUEBA-CAPAS-N')

    // Celular 2 envía una salida de 450 hembras.
    await desdeOtroCelular(nuevaCaptura('R-07', origen, { tipo: 'descarte', hembras: 450, machos: 0, aves: 450 }))
    expect([await enElCelular(origen), await enElCelular(nueva)]).toEqual([[438, 45, 0], [59, 5, 0]])
    expect(await enLaBase(origen)).toEqual([48, 50, 0])

    // Celular 1 descarga antes de enviar.
    await descargar()
    expect([await enElCelular(origen), await enElCelular(nueva)]).toEqual([[0, 45, 12], [59, 5, 0]])
    expect(await enLaBase(origen)).toEqual([48, 50, 0])

    // Celular 1 envía: primero la separación y luego la bitácora.
    senal = true
    await motor.alVolverSenal()
    for (const x of [nueva, muerta]) expect((await leerCapturaLocal(x))?.estado).toBe('enviada')
    const final: Cuenta[] = [[0, 45, 12], [59, 5, 0]]
    expect([await enElCelular(origen), await enElCelular(nueva)]).toEqual(final)
    expect([await enLaBase(origen), await enLaBase(nueva)]).toEqual(final)

    // Vuelve a descargar: ya no aplica nada propio.
    await descargar()
    expect([await enElCelular(origen), await enElCelular(nueva)]).toEqual(final)
    const conCapas = (await leerConCapas(centroId, autorId)).operacion
    expect(conCapas).toEqual(await leerOperacion(centroId))
    expect(conCapas.movimientos.filter((m) => m.id === nueva)).toHaveLength(1)
  })

  it('anular sin señal una junta: lo que muestra el celular es lo que queda en la base al enviarla', async () => {
    const motor = configurarSincronizacion({ transporte: real, enLinea: () => senal, usarLocks: false, dispositivo: () => 'celular-1' })
    const [de, a] = [await crearParvada('PRUEBA-JUNTA-1', 196, 20), await crearParvada('PRUEBA-JUNTA-2', 110, 0)]
    const junta = nuevaCaptura('R-07', de, { tipo: 'juntar', parvada_destino: a, hembras: 196, machos: 20, aves: 216 })
    await desdeOtroCelular(junta)
    await descargar()
    expect([await enElCelular(de), await enElCelular(a)]).toEqual([[0, 0, 0], [306, 20, 0]])

    const ahora = new Date().toISOString()
    await encolarCaptura({ ...junta, datos: { anulado: true, motivo_anulacion: 'Prueba' }, camposActualizadosEn: { anulado: ahora, motivo_anulacion: ahora }, capturadoEn: ahora })
    const final: Cuenta[] = [[196, 20, 0], [110, 0, 0]]
    expect([await enElCelular(de), await enElCelular(a)]).toEqual(final)
    senal = true
    await motor.alVolverSenal()
    expect((await leerCapturaLocal(junta.id))?.estado).toBe('enviada')
    expect([await enElCelular(de), await enElCelular(a)]).toEqual(final)
    await descargar()
    expect([await enElCelular(de), await enElCelular(a)]).toEqual(final)
    expect([await enLaBase(de), await enLaBase(a)]).toEqual(final)
  })

  it('anular una separación mientras otro celular captura en la nueva: la separación vuelve a valer en los dos lados', async () => {
    const motor = configurarSincronizacion({ transporte: real, enLinea: () => senal, usarLocks: false, dispositivo: () => 'celular-1' })
    const origen = await crearParvada('PRUEBA-VUELVE', 100, 0)
    const separacion = nuevaCaptura('R-07', origen, { tipo: 'separar', codigo_nuevo: 'PRUEBA-VUELVE-N', hembras: 40, machos: 0, aves: 40 })
    await real.enviarCaptura(construirPayload(separacion, [], 'celular-1'))
    await descargar()
    const renglon = async () => (await leerConCapas(centroId, autorId)).operacion.movimientos.find((m) => m.id === separacion.id)!
    const mostrado = async () => [await enElCelular(origen), await enElCelular(separacion.id)]
    const m = await renglon()
    if (!sePuedeEnviarAnulacion(m)) throw new Error('Al renglón le falta algo para anularse.')
    await encolarAnulacion(m, 'No se separó', centroId, autorId)
    const anulacionLocal = (await leerCapturaLocal(separacion.id))!
    senal = true
    await motor.alVolverSenal()
    await descargar()
    const enLista = async () => (await leerConCapas(centroId, autorId)).catalogo.parvadas.find((p) => p.id === separacion.id)
    expect((await mostrado())[0]).toEqual([100, 0, 0])
    expect(await enLista()).toBeUndefined()

    await desdeOtroCelular(nuevaCaptura('R-02', separacion.id, { hembras_presentes: 40, mortalidad: 1 }))
    await descargar()
    const final = [[60, 0, 0], [39, 0, 0]]
    expect(await mostrado()).toEqual(final)
    expect([await enLaBase(origen), await enLaBase(separacion.id)]).toEqual(final)
    expect((await renglon()).anulado).toBe(false)
    expect(await enLista()).toMatchObject({ activa: true })

    // La respuesta de la anulación se perdió y este celular la manda otra vez.
    expect(await real.enviarCaptura(construirPayload(anulacionLocal, [], 'celular-1'))).toMatchObject({ resultado: 'sin_cambios', conflictos: 0 })
    await descargar()
    expect(await mostrado()).toEqual(final)
  })

  it.each([1, 2])('lo que encola «Anular» con el renglón descargado lo acepta la base, también con la versión %i', async (version) => {
    const motor = configurarSincronizacion({ transporte: real, enLinea: () => senal, usarLocks: false, dispositivo: () => 'celular-1' })
    const de = await crearParvada(`PRUEBA-ANULA-${version}`, 100, 0)
    const { rows } = await base.db.query<{ id: string; area: string }>(
      `select (select id from public.plantillas_rutina where codigo = 'R-07' and version = $1) as id, (select id from public.areas where centro_id = $2 limit 1) as area`, [version, centroId])
    const { id: plantillaId, area: areaId } = rows[0]!
    const ayer = new Date(Date.parse(`${hoy}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10)
    const cantidad = version === 1 ? { aves: 30 } : { hembras: 30, machos: 0, aves: 30 }
    const descarte = { ...nuevaCaptura('R-07', de, { tipo: 'descarte', de_corral: areaId, ...cantidad }), plantillaId, plantillaVersion: version, areaId, fecha: ayer }
    await desdeOtroCelular(descarte)
    await descargar()
    expect(await enElCelular(de)).toEqual([70, 0, 0])

    const renglon = (await leerConCapas(centroId, autorId)).operacion.movimientos.find((m) => m.id === descarte.id)!
    if (!sePuedeEnviarAnulacion(renglon)) throw new Error('Al renglón le falta algo para anularse.')
    await encolarAnulacion(renglon, 'Se anotó dos veces', centroId, autorId)
    expect(await enElCelular(de)).toEqual([100, 0, 0])
    senal = true
    await motor.alVolverSenal()
    expect(await leerCapturaLocal(descarte.id)).toMatchObject({ estado: 'enviada', resultado: { resultado: 'fusionada' } })
    await descargar()
    expect([await enElCelular(de), await enLaBase(de)]).toEqual([[100, 0, 0], [100, 0, 0]])
    const guardada = await base.db.query<{ datos: Record<string, unknown> }>('select datos from public.capturas where id = $1', [descarte.id])
    expect(guardada.rows[0]!.datos).toMatchObject({ tipo: 'descarte', de_corral: areaId, anulado: true, motivo_anulacion: 'Se anotó dos veces' })
  })

  it('la descarga trae los centros de la red', async () => {
    await descargar()
    const { centrosRed } = await leerOperacion(centroId)
    expect(centrosRed.length).toBeGreaterThan(1)
    expect(centrosRed.find((c) => c.id === centroId)).toMatchObject({ codigo: 'VER' })
  })
})
