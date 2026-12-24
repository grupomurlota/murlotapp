// @vitest-environment node
/**
 * Libro de aves: las aves de hoy de cada parvada salen de sus capturas (bitácoras, salidas,
 * entradas, separaciones, juntas, conteos y cierres), por sexo, y quién ve qué (RF-CEN-08).
 * Usa el seed y supabase/seed/demo.sql: todo inventado.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CASOS_AVES, type AvesEsperadas, type CapturaDeCaso, type Esperado, type ParvadaDeCaso } from '../../tests/apoyo/casosAves'
import { crearBaseDePrueba, type BaseDePrueba } from './harness'

let base: BaseDePrueba
let VER = ''
const u: Record<string, string> = {}
const plantillas: Record<string, { id: string; version: number }> = {}

async function insertarParvada(p: ParvadaDeCaso) {
  await base.db.query(
    `insert into public.parvadas (id, centro_id, codigo, fecha_nacimiento, hembras_iniciales, machos_iniciales, etapa, origen_parvada_id)
     values ($1, $2, $3, '2026-01-05', $4, $5, 'crecimiento', $6)
     on conflict (id) do nothing`,
    [p.id, VER, p.codigo, p.hembras, p.machos, p.origenId],
  )
}

async function insertarCaptura(c: CapturaDeCaso) {
  const p = plantillas[c.codigo]
  if (!p) throw new Error(`Falta ${c.codigo}`)
  await base.db.query(
    `insert into public.capturas (id, centro_id, plantilla_id, plantilla_version, parvada_id, fecha, datos, capturado_en)
     values ($1, $2, $3, $4, $5, $6::date, $7::jsonb, $8::timestamptz)`,
    // Las bitácoras son por parvada; el movimiento la trae solo en sus datos.
    [c.id, VER, p.id, p.version, c.codigo === 'R-07' ? null : c.parvadaId, c.fecha, JSON.stringify(c.datos), c.capturadoEn],
  )
}

/** Parvada nueva con sus capturas. Regresa su id. */
async function historia(hembras: number, machos: number, capturas: Omit<CapturaDeCaso, 'id' | 'parvadaId'>[]): Promise<string> {
  const id = randomUUID()
  await insertarParvada({ id, codigo: `PRUEBA-${id.slice(0, 8)}`, hembras, machos, origenId: null })
  for (const c of capturas) await insertarCaptura({ ...c, id: randomUUID(), parvadaId: id, datos: { parvada: id, ...c.datos } })
  return id
}

const SQL_AVES = `
  select *, porcentaje_mortalidad_acumulada::float8 as porcentaje_mortalidad_acumulada,
         ultimo_conteo_fecha::text as ultimo_conteo_fecha
    from public.v_aves_parvada where parvada_id = $1`

type FilaAves = { [K in keyof AvesEsperadas]: AvesEsperadas[K] | null } & Record<string, unknown>

async function aves(parvada: string): Promise<FilaAves | undefined> {
  return (await base.db.query<FilaAves>(SQL_AVES, [parvada])).rows[0]
}

async function avesComo(uid: string | undefined, parvada: string): Promise<FilaAves | undefined> {
  return base.comoUsuario(uid ?? '', async (tx) => (await tx.query<FilaAves>(SQL_AVES, [parvada])).rows[0])
}

async function comprobar(esperado: Esperado, momento: string) {
  for (const [parvada, valores] of Object.entries(esperado)) {
    expect(await aves(parvada), `${momento}, parvada ${parvada}`).toMatchObject(valores)
  }
}

async function enviar(uid: string | undefined, c: CapturaDeCaso, dispositivo = 'prueba') {
  const p = plantillas[c.codigo]
  const cuerpo = {
    id: c.id, tarea_id: null, centro_id: VER, plantilla_id: p?.id, plantilla_version: p?.version,
    parvada_id: c.codigo === 'R-07' ? null : c.parvadaId, fecha: c.fecha, datos: c.datos,
    campos_actualizados_en: Object.fromEntries(Object.keys(c.datos).map((k) => [k, c.capturadoEn])),
    fotos: [], capturado_en: c.capturadoEn, dispositivo,
  }
  return base.comoUsuario(uid ?? '', async (tx) =>
    (await tx.query<{ r: { resultado: string } }>('select public.enviar_captura($1::jsonb) as r', [JSON.stringify(cuerpo)])).rows[0]?.r.resultado,
  )
}

beforeAll(async () => {
  base = await crearBaseDePrueba({ demo: true })
  VER = await base.idCentro('VER')
  u.direccion = await base.crearUsuarioDePrueba('direccion@ejemplo.test', 'direccion', null)
  u.comercial = await base.crearUsuarioDePrueba('comercial@ejemplo.test', 'comercial', null)
  u.respVer = await base.crearUsuarioDePrueba('resp.veranda@ejemplo.test', 'responsable_centro', 'VER')
  u.campoVer = await base.crearUsuarioDePrueba('campo.veranda@ejemplo.test', 'campo', 'VER')
  u.campoCdmx = await base.crearUsuarioDePrueba('campo.cdmx@ejemplo.test', 'campo', 'CDMX')
  u.logVer = await base.crearUsuarioDePrueba('logistica.veranda@ejemplo.test', 'logistica', 'VER')
  const res = await base.db.query<{ codigo: string; id: string; version: number }>(
    'select codigo, id, version from public.plantillas_rutina where vigente',
  )
  for (const f of res.rows) plantillas[f.codigo] = { id: f.id, version: f.version }
}, 120_000)

afterAll(async () => {
  await base?.cerrar()
})

describe('las aves de hoy salen del libro (RF-CEN-08)', () => {
  it.each(CASOS_AVES.map((caso) => [caso.nombre, caso] as const))('%s', async (_nombre, caso) => {
    const creadas = new Set(caso.pasos.map((p) => p.captura.id))
    for (const p of caso.parvadas) if (!creadas.has(p.id)) await insertarParvada(p)
    for (const [i, paso] of caso.pasos.entries()) {
      await insertarCaptura(paso.captura)
      const nueva = caso.parvadas.find((p) => p.id === paso.captura.id)
      if (nueva) await insertarParvada(nueva)
      if (paso.despues) await comprobar(paso.despues, `después de la captura ${i + 1}`)
    }
    await comprobar(caso.final, 'al final')
  })

  it('un conteo sin machos no los borra', async () => {
    const id = await historia(300, 40, [
      { codigo: 'R-07', fecha: '2026-05-10', capturadoEn: '2026-05-10T09:00:00-06:00', datos: { tipo: 'conteo', hembras: 290 } },
    ])
    expect(await aves(id)).toMatchObject({ hembras_actuales: 300, machos_actuales: 40, ultimo_conteo_fecha: null })
  })

  it('un movimiento con solo un sexo cuenta 0 del otro; un traslado o un sexado sin cantidades no cambia nada', async () => {
    const en = (hora: string) => ({ codigo: 'R-07' as const, fecha: '2026-05-10', capturadoEn: `2026-05-10T${hora}:00-06:00` })
    const id = await historia(300, 40, [
      { ...en('09:00'), datos: { tipo: 'salida_cliente', machos: 12, aves: 12 } },
      { ...en('10:00'), datos: { tipo: 'traslado', aves: 50 } },
      { ...en('11:00'), datos: { tipo: 'sexado', aves: 50 } },
    ])
    expect(await aves(id)).toMatchObject({ hembras_actuales: 300, machos_actuales: 28, ultimo_conteo_fecha: null })
  })

  it('el movimiento cuenta en su fecha, no en la de captura; una fecha posterior a la captura no vale', async () => {
    const id = await historia(100, 0, [
      { codigo: 'R-07', fecha: '2026-05-12', capturadoEn: '2026-05-12T09:00:00-06:00', datos: { tipo: 'conteo', hembras: 90, machos: 0 } },
      // Salieron el 10 y se registró el 13: ya no estaban al contar.
      { codigo: 'R-07', fecha: '2026-05-13', capturadoEn: '2026-05-13T09:00:00-06:00', datos: { tipo: 'salida_cliente', hembras: 8, machos: 0, fecha_movimiento: '2026-05-10' } },
      { codigo: 'R-07', fecha: '2026-05-14', capturadoEn: '2026-05-14T09:00:00-06:00', datos: { tipo: 'descarte', hembras: 1, machos: 0, fecha_movimiento: '2026-05-20' } },
    ])
    expect(await aves(id)).toMatchObject({ hembras_actuales: 89, ultimo_conteo_diferencia: -2, salidas_acumuladas: 9 })
    const movs = await base.db.query<{ tipo: string; fecha: string; fecha_captura: string }>(
      'select tipo, fecha::text, fecha_captura::text from public.v_movimientos_parvada where parvada_id = $1 order by fecha_captura',
      [id],
    )
    expect(movs.rows).toEqual([
      { tipo: 'conteo', fecha: '2026-05-12', fecha_captura: '2026-05-12' },
      { tipo: 'salida_cliente', fecha: '2026-05-10', fecha_captura: '2026-05-13' },
      { tipo: 'descarte', fecha: '2026-05-14', fecha_captura: '2026-05-14' },
    ])
  })

  it('corregir una captura anterior al conteo no la pasa después del conteo', async () => {
    const id = await historia(100, 0, [])
    const de = (codigo: CapturaDeCaso['codigo'], hora: string, datos: Record<string, unknown>): CapturaDeCaso => ({
      id: randomUUID(), codigo, parvadaId: id, fecha: '2026-05-10', capturadoEn: `2026-05-10T${hora}:00-06:00`, datos: { parvada: id, ...datos },
    })
    const bitacora = de('R-02', '07:00', { mortalidad: 1 })
    const salida = de('R-07', '08:00', { tipo: 'salida_cliente', hembras: 5, machos: 0 })
    await enviar(u.campoVer, bitacora)
    await enviar(u.respVer, salida)
    await enviar(u.respVer, de('R-07', '09:00', { tipo: 'conteo', hembras: 94, machos: 0 }))
    expect(await aves(id)).toMatchObject({ hembras_actuales: 94, ultimo_conteo_diferencia: 0 })

    const corregida = '2026-05-11T12:00:00-06:00'
    expect(await enviar(u.campoVer, { ...bitacora, capturadoEn: corregida, datos: { ...bitacora.datos, mortalidad: 3 } })).toBe('fusionada')
    expect(await enviar(u.respVer, { ...salida, capturadoEn: corregida, datos: { ...salida.datos, hembras: 6 } })).toBe('fusionada')
    expect(await aves(id)).toMatchObject({ hembras_actuales: 94, mortalidad_hembras_acumulada: 3, salidas_acumuladas: 6, ultimo_conteo_diferencia: 3 })
    const horas = await base.db.query<{ inicial: string; ultima: string }>(
      `select (capturado_inicial_en = $2::timestamptz) as inicial, (capturado_en = $3::timestamptz) as ultima
         from public.v_capturas_rutina where id = $1`,
      [salida.id, salida.capturadoEn, corregida],
    )
    expect(horas.rows).toEqual([{ inicial: true, ultima: true }])
  })

  it('las aves que regresan a una parvada de la que descienden, a cualquier nivel, no se alojan dos veces', async () => {
    const [abuela, madre, hija] = [randomUUID(), randomUUID(), randomUUID()]
    await insertarParvada({ id: abuela, codigo: 'NIVEL-1', hembras: 100, machos: 0, origenId: null })
    await insertarParvada({ id: madre, codigo: 'NIVEL-2', hembras: 50, machos: 0, origenId: abuela })
    await insertarParvada({ id: hija, codigo: 'NIVEL-3', hembras: 20, machos: 0, origenId: madre })
    await insertarCaptura({
      id: randomUUID(), codigo: 'R-07', parvadaId: hija, fecha: '2026-05-10', capturadoEn: '2026-05-10T09:00:00-06:00',
      datos: { parvada: hija, tipo: 'juntar', parvada_destino: abuela, hembras: 20, machos: 0 },
    })
    expect(await aves(abuela)).toMatchObject({ hembras_actuales: 120, entradas_acumuladas: 20, aves_alojadas: 100 })
  })

  it('una captura de otro centro no mueve las aves de la parvada', async () => {
    const id = await historia(100, 0, [])
    const p = plantillas['R-07']
    await base.db.query(
      `insert into public.capturas (id, centro_id, plantilla_id, plantilla_version, fecha, datos)
       values ($1, $2, $3, $4, '2026-05-10', $5::jsonb)`,
      [randomUUID(), await base.idCentro('CDMX'), p?.id, p?.version, JSON.stringify({ parvada: id, tipo: 'descarte', hembras: 40, machos: 0 })],
    )
    expect(await aves(id)).toMatchObject({ hembras_actuales: 100, salidas_acumuladas: 0 })
  })

  it('una parvada sin aves alojadas no tiene porcentaje', async () => {
    expect(await aves(await historia(0, 0, []))).toMatchObject({ hembras_actuales: 0, aves_alojadas: 0, porcentaje_mortalidad_acumulada: null })
  })

  it('la parvada de origen es siempre del mismo centro', async () => {
    const id = await historia(10, 0, [])
    await expect(
      base.db.query(
        `insert into public.parvadas (centro_id, codigo, fecha_nacimiento, origen_parvada_id) values ($1, 'OTRO-CENTRO', '2026-01-05', $2)`,
        [await base.idCentro('CDMX'), id],
      ),
    ).rejects.toThrow(/parvadas_origen_mismo_centro/)
  })
})

describe('quién ve las aves', () => {
  let parvada = ''
  let conteo = ''

  beforeAll(async () => {
    const en = (hora: string) => ({ fecha: '2026-05-10', capturadoEn: `2026-05-10T${hora}:00-06:00` })
    parvada = await historia(100, 10, [
      { codigo: 'R-01', ...en('07:00'), datos: { mortalidad_hembras: 3, mortalidad_machos: 1 } },
      { codigo: 'R-07', ...en('08:00'), datos: { tipo: 'salida_cliente', hembras: 20, machos: 2 } },
      { codigo: 'R-07', ...en('09:00'), datos: { tipo: 'conteo', hembras: 78, machos: 7, motivo: 'Conteo semanal' } },
      { codigo: 'R-07', ...en('10:00'), datos: { tipo: 'descarte', hembras: 1, machos: 0 } },
    ])
    conteo = (await base.db.query<{ id: string }>(`select id from public.v_movimientos_parvada where parvada_id = $1 and tipo = 'conteo'`, [parvada])).rows[0]!.id
  })

  it('campo y comercial ven las mismas aves de hoy que el responsable', async () => {
    const responsable = await avesComo(u.respVer, parvada)
    expect(responsable).toMatchObject({ hembras_actuales: 77, machos_actuales: 7, mortalidad_hembras_acumulada: 3, salidas_acumuladas: 23, ultimo_conteo_diferencia: 1 })
    expect(await avesComo(u.campoVer, parvada)).toEqual(responsable)
    expect(await avesComo(u.direccion, parvada)).toEqual(responsable)
    expect(await avesComo(u.comercial, parvada)).toMatchObject({ hembras_actuales: 77, machos_actuales: 7, sin_cuadrar: 0, saldo_hembras: 77, saldo_machos: 7 })
  })

  it('comercial recibe la mortalidad y los movimientos nulos', async () => {
    const fila = await avesComo(u.comercial, parvada)
    for (const columna of [
      'mortalidad_hembras_acumulada', 'mortalidad_machos_acumulada', 'porcentaje_mortalidad_acumulada', 'salidas_acumuladas',
      'entradas_acumuladas', 'traspasos_acumulados', 'aves_alojadas', 'ultima_bitacora', 'ultimo_conteo_fecha', 'ultimo_conteo_orden',
      'ultimo_conteo_diferencia', 'ultimo_evento_fecha', 'ultimo_evento_orden',
    ]) {
      expect(fila?.[columna], columna).toBeNull()
    }
  })

  it('campo de CDMX y logística llaman resumen_aves con una parvada de Veranda y reciben 0 filas', async () => {
    const pedir = (uid: string | undefined) =>
      base.comoUsuario(uid ?? '', async (tx) => (await tx.query('select * from public.resumen_aves($1)', [parvada])).rows)
    expect(await pedir(u.respVer)).toHaveLength(1)
    expect(await pedir(u.campoCdmx)).toHaveLength(0)
    expect(await pedir(u.logVer)).toHaveLength(0)
  })

  it('el movimiento trae sexos, motivo y la diferencia del conteo solo a quien puede verlo', async () => {
    const sql = `select hembras, machos, motivo, anulado, diferencia from public.v_movimientos_parvada where id = $1`
    const como = (uid: string | undefined, consulta: string) =>
      base.comoUsuario(uid ?? '', async (tx) => (await tx.query(consulta, [conteo])).rows)
    expect(await como(u.respVer, sql)).toEqual([{ hembras: 78, machos: 7, motivo: 'Conteo semanal', anulado: false, diferencia: 1 }])
    expect(await como(u.campoCdmx, sql)).toEqual([])
    const directa = 'select public.diferencia_de_conteo($1) as d'
    expect(await como(u.respVer, directa)).toEqual([{ d: 1 }])
    for (const quien of ['campoCdmx', 'comercial', 'logVer']) expect(await como(u[quien], directa), quien).toEqual([{ d: null }])
  })

  it('nadie con sesión ejecuta libro_aves ni aves_de_parvada', async () => {
    for (const funcion of ['libro_aves', 'aves_de_parvada']) {
      await expect(
        base.comoUsuario(u.direccion ?? '', (tx) => tx.query(`select * from public.${funcion}($1)`, [parvada])),
        funcion,
      ).rejects.toMatchObject({ code: '42501' })
    }
  })

  it('anon no lee la vista ni llama el resumen', async () => {
    for (const sql of ['select * from public.v_aves_parvada', `select * from public.resumen_aves('${parvada}')`]) {
      await expect(base.comoAnon((tx) => tx.query(sql)), sql).rejects.toMatchObject({ code: '42501' })
    }
  })
})
