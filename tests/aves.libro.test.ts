// @vitest-environment node
/**
 * El celular calcula las aves de cada parvada con las mismas reglas que la base (RF-CEN-08): los
 * mismos casos dan lo mismo en los dos lados, y también a la mitad, cuando la base ya tiene una
 * parte de la historia y el celular el resto sin enviar. TODO INVENTADO.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { aplicarEventos, eventosDeCaptura, fechaEfectiva, resumenInicial, type CapturaParaAves } from '../src/lib/dominio/aves'
import type { AvesParvada } from '../src/lib/offline/operacion'
import { crearBaseDePrueba, type BaseDePrueba } from '../supabase/tests/harness'
import { CASOS_AVES, type CapturaDeCaso, type CasoAves, type ParvadaDeCaso } from './apoyo/casosAves'

const inicial = (p: ParvadaDeCaso) => resumenInicial({ id: p.id, hembras_iniciales: p.hembras, machos_iniciales: p.machos })

/** Juntas cuyas aves vuelven a una parvada de la que descienden. */
function juntasQueRegresan(caso: Pick<CasoAves, 'parvadas'>, capturas: readonly CapturaDeCaso[]): Set<string> {
  const origen = new Map(caso.parvadas.map((p) => [p.id, p.origenId]))
  const regresan = new Set<string>()
  for (const c of capturas) {
    if (c.datos.tipo !== 'juntar') continue
    for (let id = origen.get(c.parvadaId); id; id = origen.get(id)) if (id === c.datos.parvada_destino) regresan.add(c.id)
  }
  return regresan
}

function enElCelular(caso: Pick<CasoAves, 'parvadas'>, base: AvesParvada, capturas: readonly CapturaDeCaso[]): AvesParvada {
  return aplicarEventos(base, capturas.flatMap(eventosDeCaptura), { regresa: juntasQueRegresan(caso, capturas) })
}

const captura = (datos: Record<string, unknown>, cambios: Partial<CapturaParaAves> = {}): CapturaParaAves => ({
  id: 'c-1', codigo: 'R-07', fecha: '2026-05-10', capturadoEn: '2026-05-10T09:00:00-06:00', parvadaId: 'p-1', datos, ...cambios,
})

describe('los casos compartidos, solo con el celular', () => {
  it.each(CASOS_AVES.map((c) => [c.nombre, c] as const))('%s', (_nombre, caso) => {
    const comprobar = (esperado: CasoAves['final'], hasta: number) => {
      for (const [id, valores] of Object.entries(esperado)) {
        const p = caso.parvadas.find((x) => x.id === id)!
        expect(enElCelular(caso, inicial(p), caso.pasos.slice(0, hasta).map((x) => x.captura)), `${p.codigo}, ${hasta} capturas`).toMatchObject(valores)
      }
    }
    caso.pasos.forEach((paso, i) => paso.despues && comprobar(paso.despues, i + 1))
    comprobar(caso.final, caso.pasos.length)
  })
})

describe('eventos de una captura', () => {
  it('una junta da dos: sale de una parvada y entra en la otra', () => {
    const [sale, entra, ...mas] = eventosDeCaptura(captura({ tipo: 'juntar', parvada_destino: 'ca500000-0000-4000-8000-000000000002', hembras: 20, machos: 3 }))
    expect(sale).toMatchObject({ parvadaId: 'p-1', clase: 'traspaso', hembras: -20, machos: -3 })
    expect(entra).toMatchObject({ parvadaId: 'ca500000-0000-4000-8000-000000000002', clase: 'entrada', hembras: 20, machos: 3 })
    expect(mas).toEqual([])
  })

  it('no da ninguno: anulada, traslado, sexado o conteo sin los dos números, y otras rutinas', () => {
    for (const datos of [
      { tipo: 'descarte', hembras: 5, anulado: true },
      { tipo: 'traslado', aves: 50 },
      { tipo: 'sexado', aves: 50 },
      { tipo: 'conteo', hembras: 290 },
      { tipo: 'conteo', hembras: 290, machos: '' },
    ]) {
      expect(eventosDeCaptura(captura(datos)), JSON.stringify(datos)).toEqual([])
    }
    expect(eventosDeCaptura(captura({ mortalidad: 3 }, { codigo: 'R-03' }))).toEqual([])
  })

  it('la fecha del movimiento vale si existe y no es posterior a la captura; en una bitácora no se usa', () => {
    const fecha = (fecha_movimiento: unknown, codigo = 'R-07') => fechaEfectiva(captura({ fecha_movimiento }, { codigo }))
    expect(fecha('2026-05-08')).toBe('2026-05-08')
    for (const mala of ['2026-05-11', '2026-02-30', '08/05/2026', '', null, undefined]) expect(fecha(mala), String(mala)).toBe('2026-05-10')
    expect(fecha('2026-05-08', 'R-01')).toBe('2026-05-10')
  })
})

describe('sobre el resumen descargado', () => {
  const conConteo: AvesParvada = {
    ...resumenInicial({ id: 'p-1', hembras_iniciales: 100, machos_iniciales: 10 }),
    hembras_actuales: 90, machos_actuales: 9, saldo_hembras: 90, saldo_machos: 9, mortalidad_hembras_acumulada: 4, ultima_bitacora: '2026-05-09',
    ultimo_conteo_fecha: '2026-05-10', ultimo_conteo_orden: '2026-05-10T15:00:00+00:00', ultimo_conteo_diferencia: -6,
    ultimo_evento_fecha: '2026-05-10', ultimo_evento_orden: '2026-05-10T15:00:00+00:00',
  }
  const bitacora = (id: string, fecha: string, hembras: number) =>
    captura({ mortalidad_hembras: hembras, mortalidad_machos: 1 }, { id, codigo: 'R-01', fecha, capturadoEn: `${fecha}T17:00:00-06:00` })

  it('lo anterior al último conteo suma a muertas pero no baja las aves, y la diferencia no cambia hasta descargar', () => {
    const anteriores = [bitacora('c-1', '2026-05-08', 2), bitacora('c-2', '2026-05-10', 3), captura({ tipo: 'descarte', hembras: 7, machos: 0 }, { id: 'c-3', capturadoEn: '2026-05-10T08:00:00-06:00' })]
    expect(aplicarEventos(conConteo, anteriores.flatMap(eventosDeCaptura))).toMatchObject({
      hembras_actuales: 90, machos_actuales: 9, mortalidad_hembras_acumulada: 9, mortalidad_machos_acumulada: 2, salidas_acumuladas: 7,
      ultima_bitacora: '2026-05-10', ultimo_conteo_fecha: '2026-05-10', ultimo_conteo_diferencia: -6, ultimo_evento_orden: '2026-05-10T15:00:00+00:00',
    })
    expect(aplicarEventos(conConteo, eventosDeCaptura(bitacora('c-4', '2026-05-11', 3)))).toMatchObject({ hembras_actuales: 87, machos_actuales: 8 })
  })

  it('no toca otra parvada ni cambia el resumen que recibe', () => {
    const copia = structuredClone(conConteo)
    expect(aplicarEventos(conConteo, eventosDeCaptura(captura({ tipo: 'descarte', hembras: 7 }, { parvadaId: 'p-2' })))).toBe(conConteo)
    aplicarEventos(conConteo, eventosDeCaptura(captura({ tipo: 'entrada', hembras: 7 })))
    expect(conConteo).toEqual(copia)
  })

  it('con una base sin las columnas nuevas parte de las aves actuales y no inventa los acumulados', () => {
    const vieja: AvesParvada = {
      parvada_id: 'p-1', hembras_actuales: 90, machos_actuales: 9, mortalidad_hembras_acumulada: 4, mortalidad_machos_acumulada: 0,
      salidas_acumuladas: 6, ultima_bitacora: null,
    }
    const con = aplicarEventos(vieja, [bitacora('c-1', '2026-05-11', 2), captura({ tipo: 'entrada', hembras: 5 }, { id: 'c-2' })].flatMap(eventosDeCaptura))
    expect(con).toMatchObject({ hembras_actuales: 93, machos_actuales: 8, mortalidad_hembras_acumulada: 6, salidas_acumuladas: 6, sin_cuadrar: 0 })
    expect(con.aves_alojadas ?? null).toBeNull()
    expect(con.entradas_acumuladas ?? null).toBeNull()
    expect(con.porcentaje_mortalidad_acumulada ?? null).toBeNull()
  })

  it('lo que la base manda nulo porque la persona no lo ve se queda nulo', () => {
    const oculta = { ...conConteo, mortalidad_hembras_acumulada: null, salidas_acumuladas: null, aves_alojadas: null, porcentaje_mortalidad_acumulada: null } as unknown as AvesParvada
    const con = aplicarEventos(oculta, [bitacora('c-1', '2026-05-11', 2), captura({ tipo: 'descarte', hembras: 5 }, { id: 'c-2', fecha: '2026-05-12' })].flatMap(eventosDeCaptura))
    expect(con).toMatchObject({ hembras_actuales: 83, mortalidad_hembras_acumulada: null, salidas_acumuladas: null, porcentaje_mortalidad_acumulada: null })
  })
})

describe('la base y el celular dan lo mismo', () => {
  let base: BaseDePrueba
  let VER = ''
  const plantillas = new Map<string, { id: string; version: number }>()

  beforeAll(async () => {
    base = await crearBaseDePrueba()
    VER = await base.idCentro('VER')
    const { rows } = await base.db.query<{ codigo: string; id: string; version: number }>('select codigo, id, version from public.plantillas_rutina where vigente')
    for (const f of rows) plantillas.set(f.codigo, f)
  }, 120_000)

  afterAll(async () => {
    await base?.cerrar()
  })

  const insertarParvada = (p: ParvadaDeCaso) =>
    base.db.query(
      `insert into public.parvadas (id, centro_id, codigo, fecha_nacimiento, hembras_iniciales, machos_iniciales, etapa, origen_parvada_id)
       values ($1, $2, $3, '2026-01-05', $4, $5, 'crecimiento', $6) on conflict (id) do nothing`,
      [p.id, VER, p.codigo, p.hembras, p.machos, p.origenId],
    )

  const insertarCaptura = (c: CapturaDeCaso) =>
    base.db.query(
      `insert into public.capturas (id, centro_id, plantilla_id, plantilla_version, parvada_id, fecha, datos, capturado_en)
       values ($1, $2, $3, $4, $5, $6::date, $7::jsonb, $8::timestamptz)`,
      [c.id, VER, plantillas.get(c.codigo)?.id, plantillas.get(c.codigo)?.version, c.codigo === 'R-07' ? null : c.parvadaId, c.fecha, JSON.stringify(c.datos), c.capturadoEn],
    )

  /** El resumen tal como lo descarga el celular (JSON). */
  async function descargar(ids: string[]): Promise<Map<string, AvesParvada>> {
    const { rows } = await base.db.query<{ fila: AvesParvada & { centro_id?: string } }>(
      'select to_jsonb(v) as fila from public.v_aves_parvada v where parvada_id = any($1::uuid[])',
      [ids],
    )
    return new Map(rows.map(({ fila: { centro_id: _centro, ...fila } }) => [fila.parvada_id, fila]))
  }

  /** La misma hora se escribe distinto en cada lado. */
  const conHoras = (a: AvesParvada) => ({
    ...a,
    ultimo_conteo_orden: a.ultimo_conteo_orden ? Date.parse(a.ultimo_conteo_orden) : null,
    ultimo_evento_orden: a.ultimo_evento_orden ? Date.parse(a.ultimo_evento_orden) : null,
  })

  it.each(CASOS_AVES.map((c) => [c.nombre, c] as const))('partir la historia en dos da lo mismo que la base sola · %s', async (_nombre, caso) => {
    const ids = caso.parvadas.map((p) => p.id)
    const capturas = caso.pasos.map((p) => p.captura)
    for (const p of caso.parvadas) if (!capturas.some((c) => c.id === p.id)) await insertarParvada(p)

    // descargas[k]: lo que la base da con las primeras k capturas.
    const descargas = [await descargar(ids)]
    for (const c of capturas) {
      await insertarCaptura(c)
      const nueva = caso.parvadas.find((p) => p.id === c.id)
      if (nueva) await insertarParvada(nueva)
      descargas.push(await descargar(ids))
    }

    const final = descargas[capturas.length]!
    expect(final.size).toBe(caso.parvadas.length)
    for (const [corte, descarga] of descargas.entries()) {
      for (const p of caso.parvadas) {
        // La parvada nueva de una separación sin enviar todavía no está en la base.
        const celular = conHoras(enElCelular(caso, descarga.get(p.id) ?? inicial(p), capturas.slice(corte)))
        const servidor = conHoras(final.get(p.id)!)
        // Con algo anterior al conteo sin enviar, la diferencia se corrige hasta volver a descargar.
        if (!caso.enOrden) celular.ultimo_conteo_diferencia = servidor.ultimo_conteo_diferencia
        expect(celular, `${p.codigo}: ${corte} en la base y ${capturas.length - corte} en el celular`).toEqual(servidor)
      }
    }
  })

  it('una historia con fechas corregidas, huecos y números escritos a mano se lee igual en los dos lados', async () => {
    const id = (n: number) => `ca500000-0000-4000-8000-0099${String(n).padStart(8, '0')}`
    const P: ParvadaDeCaso = { id: id(1), codigo: 'LECTURA-P', hembras: 2000, machos: 90, origenId: null }
    const Q: ParvadaDeCaso = { id: id(2), codigo: 'LECTURA-Q', hembras: 15, machos: 0, origenId: null }
    let n = 100
    const de = (codigo: CapturaDeCaso['codigo'], fecha: string, hora: string, datos: Record<string, unknown>, parvadaId = P.id): CapturaDeCaso => ({
      id: id((n += 1)), codigo, fecha, capturadoEn: `${fecha}T${hora}:00-06:00`, parvadaId, datos: { parvada: parvadaId, ...datos },
    })
    const capturas = [
      de('R-01', '2026-05-10', '17:00', { mortalidad_hembras: '3', mortalidad_machos: null }),
      // Cerca de medianoche: el día es el de México, no el de UTC.
      de('R-07', '2026-05-10', '23:30', { tipo: 'conteo', hembras: '1,950', machos: 88 }),
      de('R-02', '2026-05-11', '07:00', { mortalidad: 0 }),
      de('R-07', '2026-05-12', '09:00', { tipo: 'salida_centro', machos: 12, aves: 12 }),
      de('R-07', '2026-05-12', '10:00', { tipo: 'conteo', hembras: 1900 }),
      de('R-07', '2026-05-12', '11:00', { tipo: 'traslado', aves: 50 }),
      de('R-07', '2026-05-13', '09:00', { tipo: 'salida_cliente', hembras: 8, machos: 0, fecha_movimiento: '2026-05-09' }),
      de('R-07', '2026-05-13', '10:00', { tipo: 'descarte', aves: 4, fecha_movimiento: '2026-05-20' }),
      de('R-07', '2026-05-13', '11:00', { tipo: 'juntar', parvada_destino: Q.id, aves: 25 }),
      de('R-07', '2026-05-14', '09:00', { tipo: 'sexado', hembras: 1800, machos: 101 }),
      de('R-07', '2026-05-14', '10:00', { tipo: 'cierre' }, Q.id),
      de('R-07', '2026-05-15', '09:00', { tipo: 'entrada', hembras: 6, fecha_movimiento: '2026-05-14' }),
    ]
    for (const p of [P, Q]) await insertarParvada(p)
    for (const c of capturas) await insertarCaptura(c)
    const servidor = await descargar([P.id, Q.id])
    for (const p of [P, Q]) {
      expect(conHoras(enElCelular({ parvadas: [P, Q] }, inicial(p), capturas)), p.codigo).toEqual(conHoras(servidor.get(p.id)!))
    }
    expect(servidor.get(P.id)).toMatchObject({ hembras_actuales: 1806, machos_actuales: 101 })
  })
})
