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

  it('un movimiento que llega después del conteo con su hora de antes no se resta otra vez', async () => {
    const id = await historia(100, 0, [])
    const de = (hora: string, datos: Record<string, unknown>): CapturaDeCaso => ({
      id: randomUUID(), codigo: 'R-07', parvadaId: id, fecha: '2026-05-10', capturadoEn: `2026-05-10T${hora}:00-06:00`, datos: { parvada: id, ...datos },
    })
    await enviar(u.respVer, de('09:00', { tipo: 'conteo', hembras: 95, machos: 0 }))
    await enviar(u.respVer, de('08:00', { tipo: 'descarte', hembras: 5, machos: 0 }))
    expect(await aves(id)).toMatchObject({ hembras_actuales: 95, ultimo_conteo_diferencia: 0 })
  })

  it('las aves iniciales tienen tope, para que una parvada no deje sin leer las de todo el centro', async () => {
    const id = await historia(100, 0, [])
    for (const columna of ['hembras_iniciales', 'machos_iniciales']) {
      await expect(
        base.comoUsuario(u.respVer ?? '', (tx) => tx.query(`update public.parvadas set ${columna} = 1000001 where id = $1`, [id])),
        columna,
      ).rejects.toMatchObject({ code: '23514' })
    }
    await base.comoUsuario(u.respVer ?? '', (tx) => tx.query('update public.parvadas set hembras_iniciales = 1000000, machos_iniciales = 1000000 where id = $1', [id]))
    expect(await avesComo(u.direccion, id)).toMatchObject({ aves_alojadas: 2_000_000 })
  })

  it('las aves que regresan a una parvada de la que descienden, a cualquier nivel, no se alojan dos veces', async () => {
    const [abuela, madre, hija] = [randomUUID(), randomUUID(), randomUUID()]
    await insertarParvada({ id: abuela, codigo: 'NIVEL-1', hembras: 150, machos: 0, origenId: null })
    const mueve = (id: string, parvada: string, hora: string, datos: Record<string, unknown>) =>
      insertarCaptura({ id, codigo: 'R-07', parvadaId: parvada, fecha: '2026-05-10', capturadoEn: `2026-05-10T${hora}:00-06:00`, datos: { parvada, machos: 0, ...datos } })
    await mueve(madre, abuela, '07:00', { tipo: 'separar', hembras: 50 })
    await mueve(hija, madre, '08:00', { tipo: 'separar', hembras: 20 })
    await mueve(randomUUID(), hija, '09:00', { tipo: 'juntar', parvada_destino: abuela, hembras: 20 })
    expect(await aves(abuela)).toMatchObject({ hembras_actuales: 120, entradas_acumuladas: 20, aves_alojadas: 150 })
  })

  it('las que le entraron de fuera a la que regresa sí son aves nuevas: la mortalidad no sale de más', async () => {
    const origen = await historia(100, 0, [])
    const nueva = randomUUID()
    const mueve = (id: string, parvada: string, dia: string, datos: Record<string, unknown>) =>
      insertarCaptura({ id, codigo: 'R-07', parvadaId: parvada, fecha: `2026-05-${dia}`, capturadoEn: `2026-05-${dia}T09:00:00-06:00`, datos: { parvada, machos: 0, ...datos } })
    await mueve(nueva, origen, '10', { tipo: 'separar', hembras: 40 })
    await mueve(randomUUID(), nueva, '11', { tipo: 'entrada', hembras: 100 })
    await mueve(randomUUID(), nueva, '12', { tipo: 'juntar', parvada_destino: origen, hembras: 140 })
    await insertarCaptura({ id: randomUUID(), codigo: 'R-02', parvadaId: origen, fecha: '2026-05-13', capturadoEn: '2026-05-13T09:00:00-06:00', datos: { mortalidad: 10 } })
    // Alojó 200: las 100 de siempre y las 100 de fuera.
    expect(await aves(origen)).toMatchObject({ hembras_actuales: 190, aves_alojadas: 200, porcentaje_mortalidad_acumulada: 5 })
  })

  it('una captura de otro centro no mueve las aves de la parvada', async () => {
    const id = await historia(100, 0, [])
    // Un movimiento así se rechaza al guardar; una bitácora puede nombrarla en sus datos.
    const p = plantillas['R-02']
    await base.db.query(
      `insert into public.capturas (id, centro_id, plantilla_id, plantilla_version, fecha, datos)
       values ($1, $2, $3, $4, '2026-05-10', $5::jsonb)`,
      [randomUUID(), await base.idCentro('CDMX'), p?.id, p?.version, JSON.stringify({ parvada: id, mortalidad: 40 })],
    )
    expect(await aves(id)).toMatchObject({ hembras_actuales: 100, mortalidad_hembras_acumulada: 0, ultima_bitacora: null })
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
    const directa = `select d.diferencia as d from public.v_capturas_rutina c, public.diferencias_de_conteo(c.parvada_id) d where c.id = $1 and d.captura_id = c.id`
    expect(await como(u.respVer, directa)).toEqual([{ d: 1 }])
    const deLaParvada = (uid: string | undefined) =>
      base.comoUsuario(uid ?? '', async (tx) => (await tx.query('select * from public.diferencias_de_conteo($1)', [parvada])).rows)
    expect(await deLaParvada(u.respVer)).toEqual([{ captura_id: conteo, diferencia: 1 }])
    for (const quien of ['campoCdmx', 'comercial', 'logVer']) expect(await deLaParvada(u[quien]), quien).toEqual([])
  })

  it('leer los movimientos de un centro arma el libro una vez por parvada, no una por conteo', async () => {
    const conteos = Array.from({ length: 120 }, (_, i) => {
      const fecha = new Date(Date.UTC(2026, 0, 10 + i)).toISOString().slice(0, 10)
      return { codigo: 'R-07' as const, fecha, capturadoEn: `${fecha}T09:00:00-06:00`, datos: { tipo: 'conteo', hembras: 500 - 2 * i, machos: 0 } }
    })
    const id = await historia(501, 0, conteos)
    const { rows } = await base.db.query<{ n: number }>('select count(*)::int as n from public.parvadas where centro_id = $1', [VER])
    const parvadas = rows[0]!.n
    expect(parvadas, 'la prueba necesita más conteos que parvadas').toBeLessThan(conteos.length)

    const veces = async (tx: Pick<BaseDePrueba['db'], 'query'>) =>
      (await tx.query<{ n: number }>(
        `select coalesce(sum(calls), 0)::int as n from pg_catalog.pg_stat_xact_user_functions where funcname = 'libro_aves'`,
      )).rows[0]!.n
    const leer = (uid: string | undefined) =>
      base.comoUsuario(uid ?? '', async (tx) => {
        const antes = await veces(tx)
        const movs = await tx.query<{ parvada_id: string; diferencia: number | null }>(
          'select * from public.v_movimientos_parvada where centro_id = $1 order by fecha', [VER],
        )
        return { diferencias: movs.rows.filter((f) => f.parvada_id === id).map((f) => f.diferencia), libros: (await veces(tx)) - antes }
      })
    await base.db.exec("set track_functions = 'all'")
    try {
      const esperadas = [-1, ...Array.from({ length: conteos.length - 1 }, () => -2)]
      // Dirección ve todos los centros, pero solo se arman los libros del que pide.
      for (const quien of ['respVer', 'direccion']) expect(await leer(u[quien]), quien).toEqual({ diferencias: esperadas, libros: parvadas })
    } finally {
      await base.db.exec('reset track_functions')
    }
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

describe('lo que provoca cada movimiento (RF-CEN-08)', () => {
  const CORRAL_1 = 'de000000-0000-4000-8000-000000000104'
  const CORRAL_2 = 'de000000-0000-4000-8000-000000000105'
  const CORRAL_3 = 'de000000-0000-4000-8000-000000000101'
  const CORRAL_CDMX = 'de000000-0000-4000-8000-000000000202'

  /** Movimiento a las 9:00 del día (o a la hora dada), con id nuevo. */
  function movimiento(parvada: string, dia: string, datos: Record<string, unknown>, hora = '09:00'): CapturaDeCaso {
    return {
      id: randomUUID(), codigo: 'R-07', parvadaId: parvada, fecha: `2026-05-${dia}`,
      capturadoEn: `2026-05-${dia}T${hora}:00-06:00`, datos: { parvada, ...datos },
    }
  }

  function bitacora(parvada: string, dia: string, mortalidad: number): CapturaDeCaso {
    return {
      id: randomUUID(), codigo: 'R-02', parvadaId: parvada, fecha: `2026-05-${dia}`,
      capturadoEn: `2026-05-${dia}T17:00:00-06:00`, datos: { parvada, mortalidad },
    }
  }

  const mover = async (c: CapturaDeCaso): Promise<CapturaDeCaso> => {
    expect(await enviar(u.respVer, c)).toBe('creada')
    return c
  }

  /** Corrige una captura ya enviada, un día después. */
  const corregir = (c: CapturaDeCaso, datos: Record<string, unknown>, uid = u.respVer) =>
    enviar(uid, { ...c, capturadoEn: new Date(Date.parse(c.capturadoEn) + 86_400_000).toISOString(), datos }, 'otro celular')

  /** Como lo manda otro celular: solo los dos campos de la anulación. */
  const anular = (c: CapturaDeCaso, uid = u.respVer) => corregir(c, { anulado: true, motivo_anulacion: 'Se registró por error' }, uid)

  async function fila(id: string) {
    const r = await base.db.query<Record<string, unknown>>(
      `select centro_id, area_id, linea_id, codigo, lote_origen, fecha_nacimiento::text, hembras_iniciales, machos_iniciales,
              etapa::text, destino, activa, archivado_en is not null as archivada, origen_parvada_id, fecha_alta::text,
              cerrada_en::text, motivo_cierre, creado_por
         from public.parvadas where id = $1`,
      [id],
    )
    return r.rows[0]
  }

  const corral = async (id: string) => (await fila(id))?.area_id

  async function ponerEnCorral(id: string, area: string) {
    await base.comoUsuario(u.respVer ?? '', (tx) => tx.query('update public.parvadas set area_id = $2 where id = $1', [id, area]))
  }

  it('separar crea una parvada con el id de la captura y reenviarla no crea otra', async () => {
    const origen = await historia(500, 50, [])
    await base.db.query(
      `update public.parvadas set area_id = $2, lote_origen = 'LOTE-INVENTADO', etapa = 'reproductora', destino = 'cliente',
              linea_id = (select id from public.lineas_geneticas order by nombre limit 1) where id = $1`,
      [origen, CORRAL_1],
    )
    const s = await mover(movimiento(origen, '12', { tipo: 'separar', hembras: 200, machos: 20, aves: 220, a_corral: CORRAL_2, codigo_nuevo: ' NUEVA-01 ', fecha_movimiento: '2026-05-10' }))
    const madre = await fila(origen)
    const nueva = await fila(s.id)
    expect(nueva).toMatchObject({
      centro_id: VER, area_id: CORRAL_2, linea_id: madre?.linea_id, codigo: 'NUEVA-01', lote_origen: 'LOTE-INVENTADO',
      fecha_nacimiento: '2026-01-05', hembras_iniciales: 200, machos_iniciales: 20, etapa: 'reproductora', destino: 'cliente',
      activa: true, archivada: false, origen_parvada_id: origen, fecha_alta: '2026-05-10', cerrada_en: null, creado_por: u.respVer,
    })
    expect(await enviar(u.respVer, s)).toBe('sin_cambios')
    expect((await base.db.query('select 1 from public.parvadas where origen_parvada_id = $1', [origen])).rows).toHaveLength(1)
    expect(await fila(s.id)).toEqual(nueva)
    expect(await aves(origen)).toMatchObject({ hembras_actuales: 300, machos_actuales: 30 })
    expect(await aves(s.id)).toMatchObject({ hembras_actuales: 200, machos_actuales: 20 })
  })

  it('una bitácora de la parvada nueva entra después de la separación, no antes', async () => {
    const origen = await historia(100, 0, [])
    const s = movimiento(origen, '10', { tipo: 'separar', hembras: 40, machos: 0 })
    const b = bitacora(s.id, '11', 1)
    await expect(enviar(u.campoVer, b)).rejects.toMatchObject({ code: '23503' })
    await mover(s)
    expect(await enviar(u.campoVer, b)).toBe('creada')
    expect(await aves(s.id)).toMatchObject({ hembras_actuales: 39, mortalidad_hembras_acumulada: 1 })
  })

  it('un código repetido se numera; sin código, es el de origen más -B; un corral de otro centro no vale', async () => {
    const origen = await historia(300, 0, [])
    await ponerEnCorral(origen, CORRAL_1)
    const codigo = (await fila(origen))?.codigo as string
    const separar = async (datos: Record<string, unknown>) =>
      fila((await mover(movimiento(origen, '10', { tipo: 'separar', hembras: 10, machos: 0, ...datos }))).id)
    expect(await separar({ codigo_nuevo: 'SEP-01' })).toMatchObject({ codigo: 'SEP-01', area_id: CORRAL_1 })
    expect(await separar({ codigo_nuevo: 'SEP-01', a_corral: CORRAL_CDMX })).toMatchObject({ codigo: 'SEP-01-2', area_id: CORRAL_1 })
    expect(await separar({ codigo_nuevo: 'SEP-01' })).toMatchObject({ codigo: 'SEP-01-3' })
    expect(await separar({})).toMatchObject({ codigo: `${codigo}-B` })
    expect(await separar({ codigo_nuevo: '  ' })).toMatchObject({ codigo: `${codigo}-B-2` })
  })

  it('corregir las aves de una separación cambia las iniciales y no lo que se editó después', async () => {
    const origen = await historia(100, 10, [])
    const s = await mover(movimiento(origen, '10', { tipo: 'separar', hembras: 40, machos: 4, a_corral: CORRAL_1, codigo_nuevo: 'CORREGIDA' }))
    await base.comoUsuario(u.respVer ?? '', (tx) =>
      tx.query(`update public.parvadas set codigo = 'OTRO-NOMBRE', area_id = $2, etapa = 'postura' where id = $1`, [s.id, CORRAL_3]),
    )
    expect(await corregir(s, { ...s.datos, hembras: 38 })).toBe('fusionada')
    expect(await fila(s.id)).toMatchObject({ hembras_iniciales: 38, machos_iniciales: 4, codigo: 'OTRO-NOMBRE', area_id: CORRAL_3, etapa: 'postura', activa: true })
    expect(await aves(origen)).toMatchObject({ hembras_actuales: 62, machos_actuales: 6 })
  })

  it('una separación guardada no cambia de tipo ni de parvada', async () => {
    const origen = await historia(100, 0, [])
    const otra = await historia(100, 0, [])
    const s = await mover(movimiento(origen, '10', { tipo: 'separar', hembras: 40, machos: 0 }))
    await expect(corregir(s, { ...s.datos, tipo: 'descarte' })).rejects.toMatchObject({ code: '22023' })
    await expect(corregir(s, { ...s.datos, parvada: otra })).rejects.toMatchObject({ code: '22023' })
    expect(await aves(origen)).toMatchObject({ hembras_actuales: 60 })
    expect(await aves(otra)).toMatchObject({ hembras_actuales: 100 })
  })

  it('un movimiento que se corrige a separación crea la parvada', async () => {
    const origen = await historia(100, 0, [])
    const m = await mover(movimiento(origen, '10', { tipo: 'descarte', hembras: 40, machos: 0 }))
    expect(await corregir(m, { ...m.datos, tipo: 'separar' })).toBe('fusionada')
    expect(await fila(m.id)).toMatchObject({ origen_parvada_id: origen, hembras_iniciales: 40 })
  })

  it('anular una separación archiva la parvada nueva y regresa las aves; quitar la anulación la recupera', async () => {
    const origen = await historia(100, 0, [])
    const s = await mover(movimiento(origen, '10', { tipo: 'separar', hembras: 40, machos: 0 }))
    expect(await anular(s)).toBe('fusionada')
    expect(await fila(s.id)).toMatchObject({ activa: false, archivada: true })
    expect(await aves(origen)).toMatchObject({ hembras_actuales: 100, traspasos_acumulados: 0 })

    const despues = { ...s, capturadoEn: '2026-05-20T09:00:00-06:00', datos: { anulado: false } }
    expect(await enviar(u.respVer, despues)).toBe('fusionada')
    expect(await fila(s.id)).toMatchObject({ activa: true, archivada: false })
    expect(await aves(origen)).toMatchObject({ hembras_actuales: 60 })
  })

  it('no se anula una separación con capturas; al anularlas, sí', async () => {
    const origen = await historia(100, 0, [])
    const otra = await historia(100, 0, [])
    const s = await mover(movimiento(origen, '10', { tipo: 'separar', hembras: 40, machos: 0 }))
    const salida = await mover(movimiento(s.id, '11', { tipo: 'descarte', hembras: 1, machos: 0 }))
    const junta = await mover(movimiento(otra, '11', { tipo: 'juntar', parvada_destino: s.id, hembras: 5, machos: 0 }))
    await expect(anular(s)).rejects.toThrow(/Ya hay capturas en la parvada nueva. Júntala con la de origen./)
    await anular(salida)
    // Todavía la nombra la junta, como destino.
    await expect(anular(s)).rejects.toMatchObject({ code: '22023' })
    await anular(junta)
    expect(await anular(s)).toBe('fusionada')
    expect(await fila(s.id)).toMatchObject({ archivada: true })
  })

  describe('una captura de la parvada nueva que llega después de anular su separación', () => {
    // El tablero solo cuenta desde que el centro usa la app.
    const arranque = (dia: string | null) => base.db.query('update public.centros set fecha_arranque = $2 where id = $1', [VER, dia])
    beforeAll(() => arranque('2026-05-01'))
    afterAll(() => arranque(null))

    const conflictos = async (id: string) =>
      (await base.db.query<{ campo: string; valor_a: string; valor_final: string; dispositivo_a: string; dispositivo_b: string }>(
        'select campo, valor_a, valor_final, dispositivo_a, dispositivo_b from public.conflictos_sincronizacion where captura_id = $1 order by ocurrido_en', [id])).rows
    const estaAnulada = async (id: string) =>
      (await base.db.query<{ a: boolean }>(`select datos -> 'anulado' = 'true'::jsonb as a from public.capturas where id = $1`, [id])).rows[0]?.a
    /** Hembras de cada parvada según la vista y el informe, y las aves en crecimiento del centro según el tablero de la red. */
    async function cifras(...parvadas: string[]) {
      const porVista = await Promise.all(parvadas.map(async (p) => (await aves(p))?.hembras_actuales))
      const { rows } = await base.db.query<{ informe: Record<string, number>; tablero: number }>(
        `with c as (select public.corte_informe('2026-05-11') + 7 as corte)
         select (select jsonb_object_agg(f ->> 'parvada_id', f -> 'hembras')
                   from c, jsonb_path_query(public.contenido_informe($1, c.corte), '$.**.parvadas[*]') f where f ? 'hembras') as informe,
                (select (t.cifras #>> '{crecimiento,aves}')::integer from c, public.cifras_de_la_red(array[$1::uuid], c.corte, 1) t) as tablero`, [VER])
      return { porVista, porInforme: parvadas.map((p) => rows[0]?.informe[p]), tablero: rows[0]!.tablero }
    }
    const preparar = async () => {
      const origen = await historia(100, 0, [])
      await base.db.query(`update public.parvadas set fecha_alta = '2026-05-01' where id = $1`, [origen])
      const antes = (await cifras(origen)).tablero
      const s = await mover(movimiento(origen, '10', { tipo: 'separar', hembras: 40, machos: 0 }))
      return { origen, s, antes }
    }

    it('la separación vuelve a valer: mismas aves que si la captura hubiera llegado primero, y queda constancia', async () => {
      const { origen, s, antes } = await preparar()
      await anular(s)
      const tardia = bitacora(s.id, '11', 1)
      expect(await enviar(u.campoVer, tardia, 'celular de campo')).toBe('creada')
      expect(await fila(s.id)).toMatchObject({ activa: true, archivada: false, cerrada_en: null })
      expect(await cifras(origen, s.id)).toEqual({ porVista: [60, 39], porInforme: [60, 39], tablero: antes - 1 })
      const { codigo } = (await fila(s.id)) as { codigo: string }
      expect(await conflictos(s.id)).toEqual([{
        campo: 'Separación anulada', valor_a: 'Anulada',
        valor_final: `Vuelve a valer: llegó una captura de ${codigo}. Si no se separó, júntala con la de origen, con la fecha de la separación.`,
        dispositivo_a: 'otro celular', dispositivo_b: 'celular de campo',
      }])

      // El primer celular no supo que llegó y reenvía: ni vuelve a anular, ni se repite el aviso.
      expect(await anular(s)).toBe('sin_cambios')
      expect(await enviar(u.respVer, s)).toBe('sin_cambios')
      expect(await enviar(u.campoVer, tardia, 'celular de campo')).toBe('sin_cambios')
      expect(await enviar(u.campoVer, bitacora(s.id, '12', 0), 'celular de campo')).toBe('creada')
      expect(await estaAnulada(s.id)).toBe(false)
      expect(await conflictos(s.id)).toHaveLength(1)

      // Junta la nueva con la de origen, como dice el aviso: las aves cuentan una sola vez.
      await mover(movimiento(s.id, '12', { tipo: 'juntar', parvada_destino: origen, hembras: 39, machos: 0 }))
      expect(await cifras(origen, s.id)).toMatchObject({ porVista: [99, 0], tablero: antes - 1 })
    })

    it('si la de origen se contó entre la anulación y la captura tardía, juntar con la fecha de la separación no cuenta dos veces', async () => {
      const { origen, s, antes } = await preparar()
      await anular(s)
      await mover(movimiento(origen, '12', { tipo: 'conteo', hembras: 100, machos: 0 }))
      await enviar(u.campoVer, bitacora(s.id, '11', 1))
      expect((await cifras(origen, s.id)).porVista).toEqual([100, 39])
      await mover(movimiento(s.id, '13', { tipo: 'juntar', parvada_destino: origen, hembras: 39, machos: 0, fecha_movimiento: '2026-05-10' }))
      expect(await cifras(origen, s.id)).toEqual({ porVista: [100, 0], porInforme: [100, 0], tablero: antes })
    })

    it('anular otra vez pide lo de siempre: sin capturas vigentes en la nueva; una captura anulada no la recupera', async () => {
      const { origen, s, antes } = await preparar()
      await anular(s)
      const salida = await mover(movimiento(s.id, '11', { tipo: 'descarte', hembras: 1, machos: 0 }))
      const otraVez = { ...s, capturadoEn: '2026-05-20T09:00:00-06:00', datos: { anulado: true, motivo_anulacion: 'No se separó' } }
      await expect(enviar(u.respVer, otraVez)).rejects.toThrow(/Júntala con la de origen/)
      await anular(salida)
      expect(await enviar(u.respVer, otraVez)).toBe('fusionada')
      expect(await cifras(origen)).toMatchObject({ porVista: [100], tablero: antes })
      // Llega ya anulada: la separación sigue anulada. Si se le quita la anulación, vuelve a valer.
      const m = movimiento(s.id, '11', { tipo: 'descarte', hembras: 2, machos: 0, anulado: true })
      await mover(m)
      expect(await fila(s.id)).toMatchObject({ archivada: true })
      expect(await corregir(m, { anulado: false })).toBe('fusionada')
      expect(await fila(s.id)).toMatchObject({ activa: true, archivada: false })
      expect(await cifras(origen, s.id)).toMatchObject({ porVista: [60, 38] })
    })

    it('un cierre tardío la recupera cerrada; una junta que la nombra como destino también la recupera', async () => {
      const { s } = await preparar()
      await anular(s)
      await mover(movimiento(s.id, '11', { tipo: 'cierre', motivo: 'Vendida' }))
      expect(await fila(s.id)).toMatchObject({ activa: false, archivada: false, cerrada_en: '2026-05-11', motivo_cierre: 'Vendida' })

      const dos = await preparar()
      await anular(dos.s)
      const otra = await historia(30, 0, [])
      await mover(movimiento(otra, '11', { tipo: 'juntar', parvada_destino: dos.s.id, hembras: 30, machos: 0 }))
      expect((await cifras(dos.origen, dos.s.id, otra)).porVista).toEqual([60, 70, 0])
    })

    it('separaciones anidadas: lo que llega de la nieta recupera también a la madre', async () => {
      const { origen, s, antes } = await preparar()
      const nieta = await mover(movimiento(s.id, '11', { tipo: 'separar', hembras: 10, machos: 0 }))
      await anular(nieta)
      await anular(s)
      expect((await cifras(origen)).porVista).toEqual([100])
      expect(await enviar(u.campoVer, bitacora(nieta.id, '11', 1))).toBe('creada')
      expect(await cifras(origen, s.id, nieta.id)).toEqual({ porVista: [60, 30, 9], porInforme: [60, 30, 9], tablero: antes - 1 })
      expect([(await conflictos(s.id)).length, (await conflictos(nieta.id)).length]).toEqual([1, 1])
    })

    it('la ven y la marcan revisada quienes revisan los datos distintos; campo no llama la función ni ve el aviso', async () => {
      const { s } = await preparar()
      await anular(s)
      await enviar(u.campoVer, bitacora(s.id, '11', 1))
      const leer = (uid?: string) => base.comoUsuario(uid ?? '', async (tx) => (await tx.query('select 1 from public.conflictos_sincronizacion where captura_id = $1', [s.id])).rows.length)
      expect([await leer(u.respVer), await leer(u.direccion), await leer(u.campoVer), await leer(u.campoCdmx)]).toEqual([1, 1, 0, 0])
      const permiso = await base.db.query<{ p: boolean }>(`select has_function_privilege('authenticated', 'public.recuperar_separacion()', 'execute') as p`)
      expect(permiso.rows[0]?.p).toBe(false)
    })
  })

  it('cerrar con fecha de hace 3 días deja esa fecha y quita sus vacunas del calendario; anular el cierre reabre', async () => {
    const id = await historia(100, 0, [])
    const vacunas = async () => (await base.db.query('select 1 from public.v_calendario_vacunas where parvada_id = $1', [id])).rows.length
    expect(await vacunas()).toBeGreaterThan(0)
    const cierre = await mover(movimiento(id, '20', { tipo: 'cierre', motivo: 'Vendida', fecha_movimiento: '2026-05-17' }))
    expect(await fila(id)).toMatchObject({ activa: false, cerrada_en: '2026-05-17', motivo_cierre: 'Vendida', archivada: false })
    expect(await vacunas()).toBe(0)

    // Con otro cierre vigente sigue cerrada.
    const segundo = await mover(movimiento(id, '21', { tipo: 'cierre', motivo: 'Descartada' }))
    await anular(cierre)
    expect(await fila(id)).toMatchObject({ activa: false, cerrada_en: '2026-05-21', motivo_cierre: 'Descartada' })
    await anular(segundo)
    expect(await fila(id)).toMatchObject({ activa: true, cerrada_en: null, motivo_cierre: null })
    expect(await vacunas()).toBeGreaterThan(0)
    expect(await aves(id)).toMatchObject({ hembras_actuales: 100 })
  })

  it('cerrar con capturas sin enviar: las que llegan después se aceptan y no la reabren', async () => {
    const id = await historia(100, 0, [])
    await mover(movimiento(id, '18', { tipo: 'salida_cliente', hembras: 97, machos: 0 }))
    await mover(movimiento(id, '20', { tipo: 'cierre', motivo: 'Vendida' }))
    expect(await aves(id)).toMatchObject({ hembras_actuales: 0, ultimo_conteo_diferencia: -3 })
    await enviar(u.campoVer, bitacora(id, '19', 1))
    expect(await fila(id)).toMatchObject({ activa: false, cerrada_en: '2026-05-20' })
    expect(await aves(id)).toMatchObject({ hembras_actuales: 0, mortalidad_hembras_acumulada: 1, ultimo_conteo_diferencia: -2, sin_cuadrar: 0 })
    expect(await enviar(u.campoVer, bitacora(id, '21', 1))).toBe('creada')
    expect(await fila(id)).toMatchObject({ activa: false, cerrada_en: '2026-05-20' })
    expect(await aves(id)).toMatchObject({ hembras_actuales: 0, sin_cuadrar: 1 })
  })

  it('corregir una junta ya enviada: se anula y se registra en la parvada correcta', async () => {
    const [n, q, r] = [await historia(196, 20, []), await historia(110, 0, []), await historia(50, 0, [])]
    const junta = await mover(movimiento(n, '10', { tipo: 'juntar', parvada_destino: q, hembras: 196, machos: 20 }))
    await enviar(u.campoVer, bitacora(q, '11', 2))
    expect(await aves(q)).toMatchObject({ hembras_actuales: 304, machos_actuales: 20 })
    await anular(junta)
    expect(await aves(q)).toMatchObject({ hembras_actuales: 108, machos_actuales: 0, aves_alojadas: 110 })
    expect(await aves(n)).toMatchObject({ hembras_actuales: 196, machos_actuales: 20 })
    await mover(movimiento(n, '12', { tipo: 'juntar', parvada_destino: r, hembras: 196, machos: 20 }))
    expect(await aves(r)).toMatchObject({ hembras_actuales: 246, machos_actuales: 20 })
    expect(await aves(n)).toMatchObject({ hembras_actuales: 0, machos_actuales: 0 })
  })

  it('anular un traslado regresa el corral', async () => {
    const id = await historia(100, 0, [])
    await ponerEnCorral(id, CORRAL_1)
    const t1 = await mover(movimiento(id, '10', { tipo: 'traslado', de_corral: CORRAL_1, a_corral: CORRAL_2 }))
    const t2 = await mover(movimiento(id, '12', { tipo: 'traslado', de_corral: CORRAL_2, a_corral: CORRAL_3 }))
    // Uno que llega tarde, de antes, no la mueve.
    await mover(movimiento(id, '13', { tipo: 'traslado', de_corral: CORRAL_1, a_corral: CORRAL_1, fecha_movimiento: '2026-05-09' }))
    expect(await corral(id)).toBe(CORRAL_3)
    // Corregir el primero lo guarda con hora posterior, pero no lo vuelve el último.
    await corregir(t1, { ...t1.datos, aves: 100 })
    expect(await corral(id)).toBe(CORRAL_3)
    await anular(t2)
    expect(await corral(id)).toBe(CORRAL_2)
  })

  it('al anular el único traslado regresa al corral de su separación o, si no hay, al «de corral»', async () => {
    const id = await historia(100, 0, [])
    await ponerEnCorral(id, CORRAL_1)
    const s = await mover(movimiento(id, '10', { tipo: 'separar', hembras: 40, machos: 0, a_corral: CORRAL_2 }))
    const deLaNueva = await mover(movimiento(s.id, '11', { tipo: 'traslado', de_corral: CORRAL_1, a_corral: CORRAL_3 }))
    await anular(deLaNueva)
    expect(await corral(s.id)).toBe(CORRAL_2)
    const deLaOtra = await mover(movimiento(id, '11', { tipo: 'traslado', de_corral: CORRAL_1, a_corral: CORRAL_3 }))
    expect(await corral(id)).toBe(CORRAL_3)
    await anular(deLaOtra)
    expect(await corral(id)).toBe(CORRAL_1)
  })

  it('editar el corral y luego contar, sexar o descartar no mueve la parvada', async () => {
    const id = await historia(100, 0, [])
    await mover(movimiento(id, '10', { tipo: 'traslado', de_corral: CORRAL_1, a_corral: CORRAL_2 }))
    await ponerEnCorral(id, CORRAL_3)
    await mover(movimiento(id, '11', { tipo: 'conteo', hembras: 100, machos: 0 }))
    await mover(movimiento(id, '12', { tipo: 'sexado', hembras: 90, machos: 10 }))
    await anular(await mover(movimiento(id, '13', { tipo: 'descarte', hembras: 1, machos: 0 })))
    expect(await corral(id)).toBe(CORRAL_3)
  })

  it('una salida de machos baja los machos; la de la versión 1, las hembras', async () => {
    const conSexo = await historia(300, 40, [])
    await mover(movimiento(conSexo, '10', { tipo: 'salida_cliente', hembras: 0, machos: 12, aves: 12 }))
    expect(await aves(conSexo)).toMatchObject({ hembras_actuales: 300, machos_actuales: 28 })
    const sinSexo = await historia(300, 40, [])
    await mover(movimiento(sinSexo, '10', { tipo: 'salida_cliente', aves: 12 }))
    expect(await aves(sinSexo)).toMatchObject({ hembras_actuales: 288, machos_actuales: 40 })
  })

  it('un conteo de más se guarda', async () => {
    const id = await historia(100, 0, [])
    await mover(movimiento(id, '10', { tipo: 'conteo', hembras: 104, machos: 0 }))
    expect(await aves(id)).toMatchObject({ hembras_actuales: 104, ultimo_conteo_diferencia: 4 })
  })

  it('un número imposible de aves se rechaza y las aves del centro se siguen leyendo', async () => {
    const id = await historia(100, 0, [])
    for (const datos of [{ tipo: 'descarte', aves: 99_999_999_999 }, { tipo: 'separar', hembras: -5, machos: 0 }]) {
      await expect(enviar(u.respVer, movimiento(id, '10', datos))).rejects.toMatchObject({ code: '22023' })
    }
    expect(await aves(id)).toMatchObject({ hembras_actuales: 100 })
  })

  it('separar con el id de una parvada de otro centro se rechaza y esa parvada no cambia', async () => {
    const ajena = 'de000000-0000-4000-8000-000000000305'
    const antes = await fila(ajena)
    const origen = await historia(100, 0, [])
    const s = { ...movimiento(origen, '10', { tipo: 'separar', hembras: 7, machos: 7, codigo_nuevo: 'TOMADA' }), id: ajena }
    await expect(enviar(u.respVer, s)).rejects.toMatchObject({ code: '22023' })
    await expect(enviar(u.respVer, { ...s, datos: { ...s.datos, anulado: true } })).rejects.toMatchObject({ code: '22023' })
    expect(await fila(ajena)).toEqual(antes)
    expect((await base.db.query('select 1 from public.capturas where id = $1', [ajena])).rows).toHaveLength(0)
  })

  it('la parvada, la de destino y el centro de destino se revisan', async () => {
    const id = await historia(100, 0, [])
    const ajena = 'de000000-0000-4000-8000-000000000305'
    const juntar = { tipo: 'juntar', hembras: 5, machos: 0 }
    for (const c of [
      movimiento(ajena, '10', { tipo: 'cierre', motivo: 'Vendida' }),
      movimiento(ajena, '10', { tipo: 'separar', hembras: 5, machos: 0 }),
      movimiento(id, '10', { ...juntar, parvada_destino: ajena }),
      movimiento(id, '10', { ...juntar, parvada_destino: id }),
      movimiento(id, '10', juntar),
      movimiento(id, '10', { tipo: 'salida_centro', hembras: 5, machos: 0, centro_destino: VER }),
    ]) {
      await expect(enviar(u.respVer, c), JSON.stringify(c.datos)).rejects.toMatchObject({ code: '22023' })
    }
    await mover(movimiento(id, '10', { tipo: 'salida_centro', hembras: 5, machos: 0, centro_destino: await base.idCentro('CDMX') }))
    expect(await fila(ajena)).toMatchObject({ activa: true })
    expect(await aves(id)).toMatchObject({ hembras_actuales: 95 })
  })

  it('campo y el responsable de otro centro no separan, no cierran y no anulan', async () => {
    const respCdmx = await base.crearUsuarioDePrueba('resp.cdmx@ejemplo.test', 'responsable_centro', 'CDMX')
    const id = await historia(100, 0, [])
    const salida = await mover(movimiento(id, '10', { tipo: 'descarte', hembras: 1, machos: 0 }))
    for (const quien of [u.campoVer, respCdmx]) {
      const separar = movimiento(id, '11', { tipo: 'separar', hembras: 5, machos: 0 })
      await expect(enviar(quien, separar)).rejects.toMatchObject({ code: '42501' })
      expect(await fila(separar.id)).toBeUndefined()
      await expect(enviar(quien, movimiento(id, '11', { tipo: 'cierre', motivo: 'Vendida' }))).rejects.toMatchObject({ code: '42501' })
      await expect(anular(salida, quien)).rejects.toMatchObject({ code: '42501' })
    }
    expect(await fila(id)).toMatchObject({ activa: true })
    expect(await aves(id)).toMatchObject({ hembras_actuales: 99 })
  })

  it('nadie con sesión llama las funciones que cambian la parvada', async () => {
    const id = await historia(100, 0, [])
    for (const sql of [`select public.recalcular_cierre_parvada($1, $2)`, `select public.recalcular_corral_parvada($1, $2, null)`]) {
      await expect(base.comoUsuario(u.respVer ?? '', (tx) => tx.query(sql, [id, VER])), sql).rejects.toMatchObject({ code: '42501' })
    }
  })
})

describe('vacunas de una parvada separada (RF-CEN-09)', () => {
  const dia = async (dias: number) =>
    (await base.db.query<{ d: string }>('select (public.hoy_mx() + $1::integer)::text as d', [dias])).rows[0]!.d

  /** Parvada nacida hace 9 semanas: viruela (semana 8) tocó hace 7 días. */
  async function parvadaDe9Semanas(): Promise<string> {
    const id = await historia(100, 0, [])
    await base.db.query('update public.parvadas set fecha_nacimiento = $2::date where id = $1', [id, await dia(-63)])
    return id
  }

  async function separar(origen: string, dias: number): Promise<string> {
    const id = randomUUID()
    const fecha = await dia(dias)
    await enviar(u.respVer, {
      id, codigo: 'R-07', parvadaId: origen, fecha, capturadoEn: `${fecha}T09:00:00-06:00`,
      datos: { parvada: origen, tipo: 'separar', hembras: 10, machos: 0 },
    })
    return id
  }

  async function vacunar(parvada: string, dias: number) {
    const p = plantillas['R-05']
    await base.db.query(
      `insert into public.capturas (id, centro_id, plantilla_id, plantilla_version, fecha, datos) values ($1, $2, $3, $4, $5::date, $6::jsonb)`,
      [randomUUID(), VER, p?.id, p?.version, await dia(dias), JSON.stringify({ parvada, vacuna: 'viruela', aves_vacunadas: 100 })],
    )
  }

  const viruela = async (parvada: string) =>
    (await base.comoUsuario(u.respVer ?? '', (tx) =>
      tx.query<{ estado: string; fecha: string | null }>(
        `select estado, fecha_aplicada::text as fecha from public.v_calendario_vacunas where parvada_id = $1 and vacuna = 'viruela'`,
        [parvada],
      ),
    )).rows

  it('no muestra vencida una vacuna aplicada antes de separarla, el mismo día o en una separación anterior', async () => {
    const abuela = await parvadaDe9Semanas()
    await vacunar(abuela, -5)
    const mismoDia = await separar(abuela, -5)
    const madre = await separar(abuela, -4)
    const hija = await separar(madre, -2)
    for (const id of [abuela, mismoDia, madre, hija]) expect(await viruela(id)).toEqual([{ estado: 'aplicada', fecha: await dia(-5) }])
  })

  it('una aplicada a la original después de separarla sí queda pendiente en la nueva, y en las que salen de ella', async () => {
    const abuela = await parvadaDe9Semanas()
    const madre = await separar(abuela, -5)
    await vacunar(abuela, -4)
    const hija = await separar(madre, -2)
    expect(await viruela(abuela)).toEqual([{ estado: 'aplicada', fecha: await dia(-4) }])
    for (const id of [madre, hija]) expect(await viruela(id)).toEqual([{ estado: 'vencida', fecha: null }])
  })

  it('si se corrige la fecha de la separación, una vacuna posterior a la fecha corregida queda pendiente', async () => {
    const origen = await parvadaDe9Semanas()
    await vacunar(origen, -5)
    const id = randomUUID()
    const fecha = await dia(-1)
    const s: CapturaDeCaso = {
      id, codigo: 'R-07', parvadaId: origen, fecha, capturadoEn: `${fecha}T09:00:00-06:00`,
      datos: { parvada: origen, tipo: 'separar', hembras: 10, machos: 0 },
    }
    await enviar(u.respVer, s)
    expect(await viruela(id)).toEqual([{ estado: 'aplicada', fecha: await dia(-5) }])
    const corregida = { ...s, capturadoEn: `${fecha}T10:00:00-06:00`, datos: { ...s.datos, fecha_movimiento: await dia(-10) } }
    expect(await enviar(u.respVer, corregida)).toBe('fusionada')
    expect(await viruela(id)).toEqual([{ estado: 'vencida', fecha: null }])
  })

  it('lo que se decidió de una dosis antes de separar vale para la nueva; lo de después, solo para la original', async () => {
    const decidir = async (parvada: string, dias: number, datos: Record<string, unknown>) => {
      const fecha = await dia(dias)
      const p = plantillas['R-27']
      await base.db.query(
        `insert into public.capturas (id, centro_id, plantilla_id, plantilla_version, fecha, capturado_en, datos) values ($1, $2, $3, $4, $5::date, $6, $7::jsonb)`,
        [randomUUID(), VER, p?.id, p?.version, fecha, `${fecha}T08:00:00-06:00`, JSON.stringify({ parvada, vacuna: 'viruela', semana_plan: 8, ...datos })],
      )
    }
    const abuela = await parvadaDe9Semanas()
    await decidir(abuela, -5, { decision: 'aplazada', nueva_fecha: await dia(4), motivo: 'clima' })
    const madre = await separar(abuela, -4)
    const hija = await separar(madre, -3)
    for (const id of [abuela, madre, hija]) expect(await viruela(id)).toEqual([{ estado: 'proxima', fecha: null }])
    await decidir(abuela, -2, { decision: 'ya_aplicada', fecha_aplicacion: await dia(-2) })
    expect(await viruela(abuela)).toEqual([{ estado: 'aplicada', fecha: await dia(-2) }])
    for (const id of [madre, hija]) expect(await viruela(id)).toEqual([{ estado: 'proxima', fecha: null }])
    // Lo que se decide en la nueva le gana a lo heredado y no regresa a la original.
    await decidir(madre, -1, { decision: 'aplazada', nueva_fecha: await dia(-1), motivo: 'manejo' })
    expect(await viruela(madre)).toEqual([{ estado: 'vencida', fecha: null }])
    expect(await viruela(hija)).toEqual([{ estado: 'proxima', fecha: null }])
    expect(await viruela(abuela)).toEqual([{ estado: 'aplicada', fecha: await dia(-2) }])
  })

  it('una aplicada a la nueva no cuenta para la original', async () => {
    const origen = await parvadaDe9Semanas()
    const nueva = await separar(origen, -5)
    await vacunar(nueva, -3)
    expect(await viruela(nueva)).toEqual([{ estado: 'aplicada', fecha: await dia(-3) }])
    expect(await viruela(origen)).toEqual([{ estado: 'vencida', fecha: null }])
  })
})

describe('lista de centros', () => {
  const sql = 'select * from public.centros_de_la_red()'

  it('campo recibe de todos los centros solo id, código y nombre', async () => {
    const filas = await base.comoUsuario(u.campoVer ?? '', async (tx) => (await tx.query<Record<string, unknown>>(sql)).rows)
    expect(filas.map((f) => f.codigo).sort()).toEqual(['CDMX', 'COL', 'TET', 'VCZ', 'VER'])
    for (const f of filas) expect(Object.keys(f).sort()).toEqual(['codigo', 'id', 'nombre'])
  })

  it('un cliente y anon no reciben nada', async () => {
    const org = await base.db.query<{ id: string }>(`insert into public.organizaciones (nombre, tipo) values ('Organización inventada', 'empresa') returning id`)
    const cliente = await base.crearUsuarioDePrueba('cliente@ejemplo.test', 'cliente_usuario', null, { organizacionId: org.rows[0]?.id })
    expect(await base.comoUsuario(cliente, async (tx) => (await tx.query(sql)).rows)).toEqual([])
    await expect(base.comoAnon((tx) => tx.query(sql))).rejects.toMatchObject({ code: '42501' })
  })
})
