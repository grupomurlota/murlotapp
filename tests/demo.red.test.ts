// @vitest-environment node
/**
 * La historia de los datos inventados de toda la red: qué centro baja, cuál mejora, qué informes están
 * firmados y con qué copia. Con el mismo código que usan las pantallas.
 */
import { generarDatosDemo, sumarDias } from '../src/lib/demo/datos'
import { abrirBaseDemo, type BaseDemo } from '../src/lib/demo/baseLocal'
import { PERSONAS_DEMO } from '../src/lib/demo/personas'
import type { CatalogoRed, TareaServidor } from '../src/lib/mando/cumplimiento'
import { diferenciasInforme, faltantesDeLaSemana, type InformeSemanal } from '../src/lib/mando/informe'
import { rutinasPorCorte, type IndicadoresRed, type SemanaCentro } from '../src/lib/mando/tablero'

// Viernes 18 de diciembre de 2026: la última semana completa se entrega el sábado 12.
const HOY = '2026-12-18'
const ULTIMO = '2026-12-12'
const ANTERIOR = '2026-12-05'

const persona = (correo: string) => PERSONAS_DEMO.find((p) => p.email.startsWith(correo))!

const fijarHoy = (base: BaseDemo, hoy: string) =>
  base.db.exec(`create or replace function public.hoy_mx() returns date language sql stable set search_path = '' as $$ select date '${hoy}' $$`)

async function abrir(hoy: string): Promise<BaseDemo> {
  const b = await abrirBaseDemo({ enMemoria: true, hoy })
  await fijarHoy(b, hoy)
  return b
}

const filas = async <T>(b: BaseDemo, sql: string, params: unknown[] = []) => (await b.db.query<T>(sql, params)).rows

async function leer<T>(b: BaseDemo, correo: string, sql: string, params: unknown[]): Promise<T> {
  const { id } = persona(correo)
  return b.transaccion({ rol: 'authenticated', claims: { sub: id, role: 'authenticated' } }, async (tx) => (await tx.query<{ r: T }>(sql, params)).rows[0]!.r)
}

const informe = async (b: BaseDemo, codigo: string, corte: string, correo = 'lucia.') =>
  leer<InformeSemanal>(b, correo, `select public.informe_semanal((select id from public.centros where codigo = $1), $2::date) as r`, [codigo, corte])

const indicadores = (b: BaseDemo, correo = 'lucia.') => leer<IndicadoresRed>(b, correo, 'select public.indicadores_red($1::date, 12) as r', [ULTIMO])

async function catalogo(b: BaseDemo): Promise<CatalogoRed> {
  const f = (sql: string) => filas(b, sql)
  return {
    centros: await f('select id, codigo, nombre, activo from public.centros'),
    modulos: await f('select id, centro_id, tipo::text as tipo, activo from public.modulos_centro'),
    areas: await f('select id, centro_id, modulo_id, nombre, tipo_area, activa, archivado_en from public.areas order by id'),
    parvadas: await f(`select id, centro_id, area_id, codigo, etapa::text as etapa, activa, archivado_en, fecha_nacimiento::text as fecha_nacimiento, fecha_alta::text as fecha_alta,
                              cerrada_en::text as cerrada_en, origen_parvada_id, to_jsonb(creado_en) #>> '{}' as creado_en from public.parvadas order by id`),
    planSemanal: [],
    plantillas: await f(`select id, codigo, version, vigente, nombre, modulo, centros, frecuencia, por, fase, esperada_desde::text as esperada_desde from public.plantillas_rutina where vigente`),
  } as unknown as CatalogoRed
}

let base: BaseDemo

beforeAll(async () => {
  base = await abrir(HOY)
}, 120_000)

afterAll(async () => {
  await base?.cerrar()
})

describe('la historia que cuentan los tableros', () => {
  it('Veracruz baja en postura semana con semana; Veranda y Tetela se mantienen', async () => {
    const red = await indicadores(base)
    const postura = (codigo: string) =>
      red.centros.find((c) => c.codigo === codigo)!.semanas.map((s: SemanaCentro) => (100 * s.produccion!.postura_num!) / s.produccion!.postura_den!)
    const [ver, vcz, tet] = [postura('VER'), postura('VCZ'), postura('TET')]
    expect(vcz.length).toBeGreaterThanOrEqual(7)
    expect(vcz[0]! - vcz.at(-1)!).toBeGreaterThan(8)
    expect(vcz.at(-1)!).toBeLessThan(vcz.at(-3)!)
    for (const serie of [ver, tet]) expect(Math.max(...serie) - Math.min(...serie)).toBeLessThan(7)
  })

  it('Tetela mejora en rutinas', async () => {
    const red = await indicadores(base)
    const cat = await catalogo(base)
    const tet = red.centros.find((c) => c.codigo === 'TET')!
    const tareas = await filas<TareaServidor>(base, 'select id, centro_id, to_char(fecha, \'YYYY-MM-DD\') as fecha, estado::text as estado from public.tareas_rutina where centro_id = $1', [tet.id])
    const semanas = rutinasPorCorte(cat, cat.centros.find((c) => c.id === tet.id)!, red.semanas.slice(-7), HOY, tareas, tet.arranque)
    const partes = [...semanas.values()].map((s) => s.aTiempo / s.esperadas)
    expect(partes[0]!).toBeLessThan(0.7)
    expect(partes.at(-1)!).toBeGreaterThan(0.88)
  })

  it('los centros nuevos no arrastran meses de vacunas sin registro, y ninguna parvada las tiene', async () => {
    for (const codigo of ['VER', 'CDMX', 'VCZ', 'TET', 'COL']) {
      const { actual } = await informe(base, codigo, ULTIMO)
      expect(actual.al_dia.vacunas_pendientes.filter((v) => v.estado === 'sin_registro'), codigo).toEqual([])
      expect(actual.al_dia.vacunas_pendientes.length, codigo).toBeLessThanOrEqual(4)
    }
  })
})

describe('informes firmados', () => {
  it('Veranda, con un solo cambio después de la firma; los demás, sin cambios; Colmena, tarde, y CDMX, sin firmar', async () => {
    for (const codigo of ['VER', 'VCZ', 'TET', 'COL']) {
      const { firma, actual } = await informe(base, codigo, ULTIMO)
      expect(firma?.contenido, codigo).toBeTruthy()
      const cambios = diferenciasInforme(firma!.contenido!, actual)
      if (codigo === 'VER') expect(cambios).toMatchObject([{ lugar: 'Bodega', dato: 'Alimento crecimiento, entradas', unidad: 'kg' }])
      else expect(cambios, codigo).toEqual([])
    }
    expect((await informe(base, 'CDMX', ULTIMO)).firma).toBeNull()
    expect((await informe(base, 'CDMX', ANTERIOR)).firma?.contenido).toBeTruthy()

    const red = await indicadores(base)
    const deUltimo = Object.fromEntries(red.centros.map((c) => [c.codigo, c.semanas.at(-1)!.informe]))
    expect(deUltimo).toMatchObject({
      VER: { firmado: true, a_tiempo: true }, VCZ: { firmado: true, a_tiempo: true }, TET: { firmado: true, a_tiempo: true },
      COL: { firmado: true, a_tiempo: false }, CDMX: { firmado: false, a_tiempo: null },
    })
    // Las semanas de antes también, para que se vea la tendencia.
    expect(red.centros.find((c) => c.codigo === 'VER')!.semanas.every((s) => s.informe!.firmado)).toBe(true)
  })

  it('la firma dice cuántas rutinas faltaron, las mismas que cuenta la app, y por qué', async () => {
    const cat = await catalogo(base)
    for (const codigo of ['VER', 'VCZ', 'TET', 'COL']) {
      const inf = await informe(base, codigo, ULTIMO)
      const { faltan } = faltantesDeLaSemana(cat, cat.centros.find((c) => c.codigo === codigo)!, ULTIMO, inf.tareas, inf.arranque)
      expect(inf.firma!.rutinas_faltantes ?? 0, codigo).toBe(faltan.length)
      expect(Boolean(inf.firma!.motivo_faltantes), codigo).toBe(faltan.length > 0)
    }
  })

  it('compras ve la bodega y el acopio de la red, no las entregas', async () => {
    expect(PERSONAS_DEMO.find((p) => p.email.startsWith('noemi.'))!.roles).toEqual([{ rol: 'compras', centroCodigo: null }])
    const cdmx = (await indicadores(base, 'noemi.')).centros.find((c) => c.codigo === 'CDMX')!
    expect(cdmx.sin_permiso).toEqual(['entregas', 'vehiculos'])
    expect(cdmx.semanas.at(-1)!.logistica.acopio!.piezas).toBeGreaterThan(0)
    expect(cdmx.al_dia.dias_alimento).not.toBeNull()
  })
})

describe('repetir la carga', () => {
  // Los ids de centros y plantillas cambian de una base a otra: se compara lo demás.
  const resumen = (b: BaseDemo) =>
    filas(b, `select ce.codigo, p.codigo as rutina, c.fecha::text as fecha, c.parvada_id, c.area_id, c.capturado_en::text as hora, c.creado_por,
                     (c.datos - array['centro_destino', 'comprobante', 'foto', 'foto_antes', 'foto_despues', 'foto_frasco', 'foto_odometro', 'foto_evidencia', 'foto_firma', 'foto_salida'])::text as datos
                from public.capturas c join public.centros ce on ce.id = c.centro_id join public.plantillas_rutina p on p.id = c.plantilla_id
               order by 1, 2, 3, 4, 5, 6, 8`)

  it('da los mismos números en otra base', async () => {
    const otra = await abrir(HOY)
    try {
      expect(await resumen(otra)).toEqual(await resumen(base))
    } finally {
      await otra.cerrar()
    }
  }, 60_000)

  it('correr otra vez no cambia nada, y al día siguiente se firma el nuevo informe sin tocar el anterior', async () => {
    const copias = () => filas<{ corte: string }>(base, `select r.id, r.corte::text as corte, md5(r.contenido::text) as m from public.reportes_semanales r order by r.corte, r.id`)
    const [antes, capturas] = [await copias(), await resumen(base)]
    await generarDatosDemo(base.db, { hoy: HOY })
    expect(await copias()).toEqual(antes)
    expect(await resumen(base)).toEqual(capturas)

    const domingo = sumarDias(HOY, 2)
    await fijarHoy(base, domingo)
    await generarDatosDemo(base.db, { hoy: domingo, desde: HOY })
    const despues = await copias()
    expect(despues.filter((c) => c.corte <= ULTIMO)).toEqual(antes)
    expect(despues.filter((c) => c.corte > ULTIMO)).toHaveLength(4)
    const nuevo = await informe(base, 'VER', sumarDias(ULTIMO, 7))
    expect(diferenciasInforme(nuevo.firma!.contenido!, nuevo.actual)).toHaveLength(1)
  }, 60_000)
})
