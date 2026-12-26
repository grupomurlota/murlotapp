// @vitest-environment node
/**
 * Bloque 3 en el modo demostración: la operación diaria inventada de `src/lib/demo/datosOperacion.ts`
 * se ve por las vistas de 0007 con los permisos por fila, cumple las reglas (aves que cuadran
 * y kilometraje que no baja) y sigue cuadrando cuando la base se pone al día al día siguiente.
 */
import { abrirBaseDemo, type BaseDemo } from '../src/lib/demo/baseLocal'
import { CONTRASENA_DEMO, crearClienteDemo, type ClienteDemo } from '../src/lib/demo/clienteDemo'
import { generarDatosDemo, sumarDias } from '../src/lib/demo/datos'
import { PERSONAS_DEMO } from '../src/lib/demo/personas'

// Viernes 18 de diciembre de 2026.
const HOY = '2026-12-18'

let base: BaseDemo

beforeAll(async () => {
  base = await abrirBaseDemo({ enMemoria: true, hoy: HOY })
  // La base también está en ese día: sus vistas miran los últimos 7 y 14 días.
  await base.db.exec(`create or replace function public.hoy_mx() returns date language sql stable set search_path = '' as $$ select date '${HOY}' $$`)
})

afterAll(async () => {
  await base?.cerrar()
})

async function consulta<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await base.db.query<T>(sql, params)).rows
}

async function entrarComo(correo: string): Promise<ClienteDemo> {
  const p = PERSONAS_DEMO.find((x) => x.email.startsWith(correo))
  if (!p) throw new Error(`Falta ${correo}`)
  const cliente = crearClienteDemo({ obtenerBase: async () => base })
  const { error } = await cliente.auth.signInWithPassword({ email: p.email, password: CONTRASENA_DEMO })
  if (error) throw new Error(error.message)
  return cliente
}

/** Parvadas que inventa el generador (las demás vienen de `seed/demo.sql`). */
async function parvadasGeneradas() {
  return consulta<{ id: string; codigo: string; centro: string; activa: boolean; alta: string; cierre: string | null; motivo_cierre: string | null; origen: string | null; hembras_iniciales: number }>(
    `select p.id::text as id, p.codigo, c.codigo as centro, p.activa, to_char(p.fecha_alta, 'YYYY-MM-DD') as alta,
            to_char(p.cerrada_en, 'YYYY-MM-DD') as cierre, p.motivo_cierre, p.origen_parvada_id::text as origen, p.hembras_iniciales
       from public.parvadas p join public.centros c on c.id = p.centro_id
      where p.id::text not like 'de000000-%' order by p.codigo`,
  )
}

async function movimientosPorTipo(tipo: string) {
  return consulta<{ id: string; parvada_id: string; fecha: string; aves: number | null; hembras: number | null; machos: number | null; diferencia: number | null; destino: string | null }>(
    `select m.id::text as id, m.parvada_id::text as parvada_id, to_char(m.fecha, 'YYYY-MM-DD') as fecha, m.aves, m.hembras, m.machos,
            m.diferencia, d.codigo as destino
       from public.v_movimientos_parvada m left join public.centros d on d.id = m.centro_destino_id
      where m.tipo = $1 order by m.fecha, m.id`,
    [tipo],
  )
}

/** Toda parvada cuadra con su libro, las activas tienen aves y las cerradas quedaron en 0. */
async function revisarAves() {
  const aves = await consulta<{ codigo: string; activa: boolean; aves: number; sin_cuadrar: number }>(
    `select p.codigo, p.activa, a.hembras_actuales + a.machos_actuales as aves, a.sin_cuadrar
       from public.v_aves_parvada a join public.parvadas p on p.id = a.parvada_id order by p.codigo`,
  )
  expect(aves.length).toBeGreaterThan(0)
  expect(aves.filter((a) => a.sin_cuadrar !== 0)).toEqual([])
  expect(aves.filter((a) => a.activa !== a.aves > 0)).toEqual([])
}

async function revisarKilometraje() {
  const salidas = await consulta<{ vehiculo: string; km_inicial: string; km_final: string | null }>(
    `select vehiculo, km_inicial, km_final from public.v_salidas_vehiculo order by vehiculo, capturado_en`,
  )
  expect(salidas.length).toBeGreaterThan(20)
  const ultimo = new Map<string, number>()
  for (const s of salidas) {
    const ini = Number(s.km_inicial)
    expect(ini).toBeGreaterThanOrEqual(ultimo.get(s.vehiculo) ?? 0)
    if (s.km_final !== null) expect(Number(s.km_final)).toBeGreaterThanOrEqual(ini)
    ultimo.set(s.vehiculo, s.km_final === null ? ini : Number(s.km_final))
  }
}

describe('operación diaria inventada', () => {
  it('hay movimientos, vacunas, lotes, inventario, salidas, entregas y acopio', async () => {
    for (const vista of ['v_movimientos_parvada', 'v_vacunaciones', 'v_lotes_incubacion', 'v_movimientos_inventario', 'v_salidas_vehiculo', 'v_entregas', 'v_recepciones_acopio']) {
      const n = await consulta<{ n: number }>(`select count(*)::int as n from public.${vista}`)
      expect(n[0]?.n, vista).toBeGreaterThan(0)
    }
    const estados = await consulta<{ estado: string }>('select distinct estado from public.v_lotes_incubacion order by 1')
    // Carga los jueves y nacedora los martes (plan de Veranda): un viernes no hay lote en nacedora.
    expect(estados.map((e) => e.estado)).toEqual(['cargado', 'eclosionado'])
  })

  it('ninguna parvada queda sin cuadrar y hay una vacuna vencida en Veranda', async () => {
    await revisarAves()
    const vencidas = await consulta<{ centro: string }>(
      `select c.codigo as centro from public.v_calendario_vacunas v join public.centros c on c.id = v.centro_id where v.estado = 'vencida'`,
    )
    expect(vencidas.map((v) => v.centro)).toContain('VER')
  })

  it('hay una parvada separada con `origen_parvada_id`, una cerrada y una salida a otro centro', async () => {
    const generadas = await parvadasGeneradas()
    expect(generadas).toHaveLength(2)

    const [separar] = await movimientosPorTipo('separar')
    const separada = generadas.find((p) => p.origen !== null)
    // El id de la parvada nueva es el de la captura que la separó.
    expect(separada).toMatchObject({ id: separar?.id, origen: separar?.parvada_id, centro: 'VER', codigo: 'CRE-2026-42-B', activa: true, alta: separar?.fecha, hembras_iniciales: 60 })
    expect(separar).toMatchObject({ hembras: 60, machos: 0, aves: 60 })

    const cerrada = generadas.find((p) => !p.activa)
    const hace6 = sumarDias(HOY, -6)
    expect(cerrada).toMatchObject({ centro: 'VER', cierre: hace6, origen: null })
    expect(cerrada?.motivo_cierre).toBeTruthy()
    expect(await movimientosPorTipo('cierre')).toMatchObject([{ parvada_id: cerrada?.id, fecha: hace6, diferencia: 0 }])
    expect(await movimientosPorTipo('salida_centro')).toMatchObject([{ parvada_id: cerrada?.id, fecha: hace6, destino: 'CDMX' }])
  })

  it('hay un conteo con dos aves más que las calculadas', async () => {
    expect(await movimientosPorTipo('conteo')).toMatchObject([{ diferencia: 2 }])
  })

  it('los movimientos van como los manda la app: por sexo y con su total, y mover toda la parvada va sin número', async () => {
    const todos = await consulta<{ tipo: string; hembras: number | null; machos: number | null; aves: number | null; plantilla_version: number }>(
      'select tipo, hembras, machos, aves, plantilla_version from public.v_movimientos_parvada',
    )
    for (const m of todos) {
      expect(m.plantilla_version).toBe(2)
      if (m.tipo === 'traslado' || m.tipo === 'cierre') expect(m).toMatchObject({ hembras: null, machos: null, aves: null })
      else expect(m.aves, m.tipo).toBe((m.hembras ?? NaN) + (m.machos ?? NaN))
    }
  })

  it('la separada tiene rutinas desde su alta y la cerrada solo hasta el día anterior a su cierre', async () => {
    const generadas = await parvadasGeneradas()
    expect(generadas).toHaveLength(2)
    for (const p of generadas) {
      const [dias] = await consulta<{ n: number; primero: string; ultimo: string }>(
        `select count(*)::int as n, to_char(min(fecha), 'YYYY-MM-DD') as primero, to_char(max(fecha), 'YYYY-MM-DD') as ultimo
           from public.tareas_rutina where parvada_id = $1::uuid`,
        [p.id],
      )
      expect(dias?.n, p.codigo).toBeGreaterThan(0)
      expect((dias?.primero ?? '') >= p.alta, p.codigo).toBe(true)
      if (p.cierre) expect((dias?.ultimo ?? '') < p.cierre, p.codigo).toBe(true)
    }
  })

  it('el kilometraje de cada vehículo nunca baja', async () => {
    await revisarKilometraje()
  })

  it('CDMX tiene pocos días de alimento y Veranda suficientes', async () => {
    const dias = await consulta<{ centro: string; dias: number }>(
      `select c.codigo as centro, (d.existencia_kg / nullif(d.consumo_diario_kg, 0))::float8 as dias
         from public.v_dias_alimento d join public.centros c on c.id = d.centro_id`,
    )
    const por = Object.fromEntries(dias.map((d) => [d.centro, d.dias]))
    expect(por.CDMX).toBeLessThan(7)
    expect(por.VER).toBeGreaterThan(14)
  })

  it('Veranda tiene contados dos alimentos y tres ingredientes, cada uno con lo que se espera hoy', async () => {
    const productos = await consulta<{ producto: string; categoria: string; esperado: number | null }>(
      `select e.producto, e.categoria, e.esperado_hoy::float8 as esperado
         from public.v_existencias e join public.centros c on c.id = e.centro_id
        where c.codigo = 'VER' and e.categoria in ('alimento', 'ingrediente') order by e.categoria, e.producto`,
    )
    expect(productos.map((p) => p.producto)).toEqual(['Alimento crecimiento', 'Alimento reproductora', 'Maíz', 'Pasta de soya', 'Salvado'])
    for (const p of productos) expect(p.esperado, p.producto).toBeGreaterThan(0)
  })

  it('la caja chica solo vive en finanzas y ninguna captura trae montos', async () => {
    const caja = await consulta<{ n: number }>('select count(*)::int as n from finanzas.movimientos_caja')
    expect(caja[0]?.n).toBeGreaterThan(5)
    const conMonto = await consulta(`select 1 from public.capturas where datos ? 'monto' or datos ? 'importe'`)
    expect(conMonto).toHaveLength(0)
  })

  it('Veranda trae cinco pendientes abiertos y dos cerrados con historia; CDMX, uno por enviar', async () => {
    const lista = await consulta<{ centro: string; categoria: string; estado: string; prioridad: string; cambios: number }>(
      `select ce.codigo as centro, i.categoria, i.estado, i.prioridad,
              (select count(*)::int from public.incidencias_cambios c where c.incidencia_id = i.id) as cambios
         from public.incidencias i join public.centros ce on ce.id = i.centro_id`,
    )
    const abiertos = lista.filter((p) => p.estado === 'abierta' || p.estado === 'en_atencion')
    const ver = abiertos.filter((p) => p.centro === 'VER')
    expect(ver).toHaveLength(5)
    expect(ver.filter((p) => p.prioridad === 'urgente')).toHaveLength(1)
    expect(ver.filter((p) => p.categoria === 'abasto' && p.estado === 'en_atencion')).toHaveLength(1)
    const cerrados = lista.filter((p) => !abiertos.includes(p))
    expect(cerrados.map((p) => p.centro)).toEqual(['VER', 'VER'])
    for (const p of cerrados) expect(p.cambios).toBeGreaterThan(0)
    expect(abiertos.filter((p) => p.centro === 'CDMX').map((p) => p.categoria)).toEqual(['envio'])
  })

  it('cada pendiente quedó como dice su último cambio, sin fotos y con fechas que ya pasaron', async () => {
    // Con los disparadores apagados al sembrar, la base no lo calculó: aquí se compara con su regla.
    const malos = await consulta(
      `select i.texto from public.incidencias i
         left join lateral (select c.estado, (c.hecho_en at time zone 'America/Mexico_City')::date as dia from public.incidencias_cambios c
                             where c.incidencia_id = i.id and c.estado is not null order by c.hecho_en desc, c.id desc limit 1) e on true
         left join lateral (select c.prioridad from public.incidencias_cambios c
                             where c.incidencia_id = i.id and c.prioridad is not null order by c.hecho_en desc, c.id desc limit 1) p on true
        where i.estado <> coalesce(e.estado, 'abierta')
           or i.prioridad <> coalesce(p.prioridad, 'normal')
           or i.cerrada_el is distinct from case when i.estado in ('resuelta', 'cancelada') then e.dia end
           or i.foto_ruta is not null or i.creado_por is null or i.abierta_el > $1::date
           or exists (select 1 from public.incidencias_cambios c
                       where c.incidencia_id = i.id
                         and (c.centro_id <> i.centro_id or c.creado_por is null or c.hecho_en < i.creado_en or c.hecho_en >= $1::date))`,
      [HOY],
    )
    expect(malos).toEqual([])
  })

  it('Rocío (logística CDMX) ve sus salidas y su caja; Ramiro (MVZ) no ve vehículos ni caja', async () => {
    const rocio = await entrarComo('rocio')
    const salidas = await rocio.from('v_salidas_vehiculo').select('id')
    expect(salidas.error).toBeNull()
    expect((salidas.data as unknown[] | null)?.length).toBeGreaterThan(0)
    const caja = await rocio.schema('finanzas').from('movimientos_caja').select('id, monto')
    expect(caja.error).toBeNull()
    expect((caja.data as unknown[] | null)?.length).toBeGreaterThan(0)
    const ramiro = await entrarComo('ramiro')
    expect((await ramiro.from('v_salidas_vehiculo').select('id')).data).toEqual([])
    expect((await ramiro.schema('finanzas').from('movimientos_caja').select('id')).data ?? []).toEqual([])
  })

  it('un lote inventado se completa como desde el celular: con su incubadora como lugar', async () => {
    const graciela = await entrarComo('graciela')
    const [lote] = await consulta<{ id: string; centro_id: string; plantilla_id: string; plantilla_version: number; fecha: string; datos: Record<string, unknown> }>(
      `select c.id::text as id, c.centro_id::text as centro_id, c.plantilla_id::text as plantilla_id, c.plantilla_version,
              to_char(c.fecha, 'YYYY-MM-DD') as fecha, c.datos
         from public.capturas c join public.v_lotes_incubacion l on l.id = c.id join public.centros ce on ce.id = c.centro_id
        where l.estado = 'cargado' and ce.codigo = 'VER' order by c.fecha limit 1`,
    )
    if (!lote) throw new Error('Falta un lote en incubadora')
    const { data, error } = await graciela.rpc('enviar_captura', {
      p: {
        ...lote, area_id: lote.datos.incubadora, dispositivo: 'celular-prueba', capturado_en: new Date().toISOString(),
        datos: { ...lote.datos, nacedora: lote.datos.incubadora, fecha_nacedora: HOY },
      },
    })
    expect(error).toBeNull()
    expect(data).toMatchObject({ resultado: 'fusionada' })
    const [despues] = await consulta<{ estado: string }>('select estado from public.v_lotes_incubacion where id = $1::uuid', [lote.id])
    expect(despues?.estado).toBe('en_nacedora')
  })

  it('al ponerse al día al día siguiente no duplica y todo sigue cuadrando', async () => {
    const leerFijos = async () => ({
      parvadas: await parvadasGeneradas(),
      movimientos: await consulta('select id::text as id, tipo, fecha, aves, diferencia from public.v_movimientos_parvada order by id'),
      pendientes: await consulta('select * from public.incidencias order by id'),
      cambios: await consulta('select * from public.incidencias_cambios order by id'),
    })
    const fijosAntes = await leerFijos()
    const antes = await consulta<{ n: number }>('select count(*)::int as n from public.capturas where tarea_id is null')
    const manana = sumarDias(HOY, 1)
    await generarDatosDemo(base.db, { hoy: manana, desde: HOY })
    await generarDatosDemo(base.db, { hoy: manana, desde: HOY })
    const despues = await consulta<{ n: number }>('select count(*)::int as n from public.capturas where tarea_id is null')
    expect(despues[0]?.n).toBeGreaterThanOrEqual(antes[0]?.n ?? 0)
    await revisarKilometraje()
    expect(await leerFijos()).toEqual(fijosAntes)
    await revisarAves()
  })

  it('una semana después cada lote sigue en su incubadora, que es el lugar de su captura', async () => {
    const leer = () => consulta<{ id: string; area: string; incubadora: string }>(
      `select c.id::text as id, c.area_id::text as area, l.incubadora_area_id::text as incubadora
         from public.capturas c join public.v_lotes_incubacion l on l.id = c.id order by c.id`,
    )
    const antes = new Map((await leer()).map((l) => [l.id, l.incubadora]))
    await generarDatosDemo(base.db, { hoy: sumarDias(HOY, 7), desde: HOY })
    expect(await parvadasGeneradas()).toHaveLength(2)
    await revisarAves()
    const despues = await leer()
    expect(new Set(antes.values()).size).toBeGreaterThan(1)
    for (const l of despues) {
      expect(l.area).toBe(l.incubadora)
      if (antes.has(l.id)) expect(l.incubadora).toBe(antes.get(l.id))
    }
  })
})
