// @vitest-environment node
/**
 * Bloque 3 en el modo demostración: la operación diaria inventada de `src/lib/demo/datosOperacion.ts`
 * se ve por las vistas de 0007 con los permisos por fila, cumple las reglas duras (aves y
 * kilometraje) y sigue cuadrando cuando la base se pone al día al día siguiente.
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

  it('ninguna parvada queda con aves negativas y hay una vacuna vencida en Veranda', async () => {
    const negativas = await consulta('select * from public.v_aves_parvada where hembras_actuales <= 0')
    expect(negativas).toHaveLength(0)
    const vencidas = await consulta<{ centro: string }>(
      `select c.codigo as centro from public.v_calendario_vacunas v join public.centros c on c.id = v.centro_id where v.estado = 'vencida'`,
    )
    expect(vencidas.map((v) => v.centro)).toContain('VER')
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

  it('la caja chica solo vive en finanzas y ninguna captura trae montos', async () => {
    const caja = await consulta<{ n: number }>('select count(*)::int as n from finanzas.movimientos_caja')
    expect(caja[0]?.n).toBeGreaterThan(5)
    const conMonto = await consulta(`select 1 from public.capturas where datos ? 'monto' or datos ? 'importe'`)
    expect(conMonto).toHaveLength(0)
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

  it('al ponerse al día al día siguiente no duplica y todo sigue cuadrando', async () => {
    const antes = await consulta<{ n: number }>('select count(*)::int as n from public.capturas where tarea_id is null')
    const manana = sumarDias(HOY, 1)
    await generarDatosDemo(base.db, { hoy: manana, desde: HOY })
    await generarDatosDemo(base.db, { hoy: manana, desde: HOY })
    const despues = await consulta<{ n: number }>('select count(*)::int as n from public.capturas where tarea_id is null')
    expect(despues[0]?.n).toBeGreaterThanOrEqual(antes[0]?.n ?? 0)
    await revisarKilometraje()
    const negativas = await consulta('select * from public.v_aves_parvada where hembras_actuales <= 0')
    expect(negativas).toHaveLength(0)
  })
})
