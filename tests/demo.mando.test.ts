// @vitest-environment node
/**
 * Bloque 4 en el modo demostración: con el historial inventado, la vista de alertas encuentra
 * mortalidad o postura fuera de umbral y los pocos días de alimento de CDMX, y cada persona ve
 * solo lo de sus centros.
 */
import { abrirBaseDemo, type BaseDemo } from '../src/lib/demo/baseLocal'
import { CONTRASENA_DEMO, crearClienteDemo, type ClienteDemo } from '../src/lib/demo/clienteDemo'
import { PERSONAS_DEMO } from '../src/lib/demo/personas'

const HOY = '2026-12-18'
let base: BaseDemo

beforeAll(async () => {
  base = await abrirBaseDemo({ enMemoria: true, hoy: HOY })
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

  it('el responsable de Veranda no ve las alertas de CDMX', async () => {
    const graciela = await entrarComo('graciela.montiel')
    const cdmx = await base.db.query<{ id: string }>(`select id from public.centros where codigo = 'CDMX'`)
    const { data } = await graciela.from('v_alertas').select('centro_id')
    expect(((data ?? []) as { centro_id: string }[]).map((a) => a.centro_id)).not.toContain(cdmx.rows[0]?.id)
  })

  it('las capturas hechas por día llegan para los dos centros (base del cumplimiento)', async () => {
    const lucia = await entrarComo('lucia.ortega')
    const { data } = await lucia.from('v_cumplimiento_rutinas').select('centro_id, fecha, hechas').gte('fecha', '2026-12-01')
    const filas = (data ?? []) as { centro_id: string; hechas: number }[]
    expect(new Set(filas.map((f) => f.centro_id)).size).toBe(2)
    expect(filas.every((f) => f.hechas >= 0)).toBe(true)
  })
})
