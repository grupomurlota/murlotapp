// @vitest-environment node
/**
 * Bloque 4 en el modo demostración: con el historial inventado, la vista de alertas encuentra
 * mortalidad o postura fuera de umbral y los pocos días de alimento de CDMX, y cada persona ve
 * solo lo de sus centros.
 */
import { idGrupo } from '../src/features/mando/gruposAlertas'
import type { Bandeja } from '../src/lib/dominio/avisos'
import { abrirBaseDemo, type BaseDemo } from '../src/lib/demo/baseLocal'
import { CONTRASENA_DEMO, crearClienteDemo, type ClienteDemo } from '../src/lib/demo/clienteDemo'
import type { AbastoRed } from '../src/lib/mando/abasto'
import { PERSONAS_DEMO } from '../src/lib/demo/personas'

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

async function entrarComo(correo: string): Promise<ClienteDemo> {
  const p = PERSONAS_DEMO.find((x) => x.email.startsWith(correo))
  if (!p) throw new Error(`Falta ${correo}`)
  const cliente = crearClienteDemo({ obtenerBase: async () => base })
  const { error } = await cliente.auth.signInWithPassword({ email: p.email, password: CONTRASENA_DEMO })
  if (error) throw new Error(error.message)
  return cliente
}

interface Alerta {
  clave: string
  indicador: string
  centro_id: string
  severidad: string
  estado: string
}

describe('alertas con el historial inventado', () => {
  it('dirección ve alertas sanitarias y la de alimento de CDMX, todas abiertas y provisionales', async () => {
    const lucia = await entrarComo('lucia.ortega')
    const { data, error } = await lucia.from('v_alertas').select('clave, indicador, centro_id, severidad, estado, por_definir')
    expect(error).toBeNull()
    const alertas = (data ?? []) as (Alerta & { por_definir: boolean })[]
    expect(alertas.some((a) => a.indicador === 'mortalidad_diaria' || a.indicador === 'postura_minima')).toBe(true)
    expect(alertas.filter((a) => a.indicador === 'dias_alimento_minimo')).toHaveLength(1)
    expect(alertas.every((a) => a.estado === 'abierta' && a.por_definir)).toBe(true)
    // Claves únicas (una alerta por indicador, lugar y día).
    expect(new Set(alertas.map((a) => a.clave)).size).toBe(alertas.length)
  })

  it('la bandeja de avisos trae esas alertas, cada una con la liga que abre su renglón en Alertas', async () => {
    const lucia = await entrarComo('lucia.ortega')
    const { data, error } = await lucia.rpc('mis_avisos', { p_centro: null })
    expect(error).toBeNull()
    const { avisos, faltaron } = data as unknown as Bandeja
    expect(faltaron).toEqual([])
    const { data: alertas } = await lucia.from('v_alertas').select('clave, severidad')
    const grupos = new Set((alertas as { clave: string; severidad: 'aviso' | 'critica' }[]).map(idGrupo))
    const ligas = avisos.flatMap((a) => (a.tipo.startsWith('alerta') ? (new URL(a.ruta, 'https://ejemplo.test').searchParams.get('alerta') ?? []) : []))
    expect(ligas.length).toBeGreaterThan(0)
    expect(ligas.filter((l) => !grupos.has(l))).toEqual([])
  })

  it('hay al menos una caída de postura, con el promedio contra el que se compara', async () => {
    const lucia = await entrarComo('lucia.ortega')
    const { data, error } = await lucia.from('v_alertas').select('valor, umbral, referencia').eq('indicador', 'caida_postura')
    expect(error).toBeNull()
    const caidas = (data ?? []) as { valor: number; umbral: number; referencia: number }[]
    expect(caidas.length).toBeGreaterThan(0)
    for (const c of caidas) {
      expect(Number(c.valor)).toBeGreaterThan(Number(c.umbral))
      expect(Number(c.referencia)).toBeGreaterThan(Number(c.valor))
    }
  })

  it('con un mínimo de 3 aves muertas en 3 días, ninguna alerta es por 1 o 2 aves aisladas', async () => {
    const muertas = async () =>
      (
        await base.db.query<{ muertas: number }>(
          `select t.mortalidad_3d::integer as muertas from public.v_alertas a
             join public.v_tendencia_parvada t on t.parvada_id = a.parvada_id and t.fecha = a.fecha
            where a.indicador = 'mortalidad_diaria'`,
        )
      ).rows.map((f) => f.muertas)
    const antes = await muertas()
    try {
      await base.db.exec(`update public.umbrales_alerta set minimo_aves = 3 where indicador = 'mortalidad_diaria'`)
      const despues = await muertas()
      expect(despues.length).toBeGreaterThan(0)
      expect([...despues].sort()).toEqual(antes.filter((n) => n >= 3).sort())
    } finally {
      await base.db.exec(`update public.umbrales_alerta set minimo_aves = 0 where indicador = 'mortalidad_diaria'`)
    }
  })

  it('el responsable de Veranda no ve las alertas de CDMX', async () => {
    const graciela = await entrarComo('graciela.montiel')
    const cdmx = await base.db.query<{ id: string }>(`select id from public.centros where codigo = 'CDMX'`)
    const { data } = await graciela.from('v_alertas').select('centro_id')
    expect(((data ?? []) as { centro_id: string }[]).map((a) => a.centro_id)).not.toContain(cdmx.rows[0]?.id)
  })

  it('las capturas hechas por día llegan para los cinco centros (base del cumplimiento)', async () => {
    const lucia = await entrarComo('lucia.ortega')
    const { data } = await lucia.from('v_cumplimiento_rutinas').select('centro_id, fecha, hechas').gte('fecha', '2026-12-01')
    const filas = (data ?? []) as { centro_id: string; hechas: number }[]
    expect(new Set(filas.map((f) => f.centro_id)).size).toBe(5)
    expect(filas.every((f) => f.hechas >= 0)).toBe(true)
  })
})

it('Abasto trae propuestas, una ajustada y una en camino', async () => {
  const lucia = await entrarComo('lucia.ortega')
  const { data, error } = await lucia.rpc('abasto_de_la_red')
  expect(error).toBeNull()
  const { productos } = data as unknown as AbastoRed
  expect(productos.filter((p) => (p.propuesta ?? 0) > 0).length).toBeGreaterThan(0)
  expect(productos.filter((p) => p.cantidad !== null).map((p) => p.nombre)).toEqual(['Salvado'])
  expect(productos.filter((p) => p.en_camino !== null).map((p) => p.nombre)).toEqual(['Maíz'])
})
