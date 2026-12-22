// @vitest-environment node
/** Piezas que comparten las Edge Functions y la app: llaves, lectura por páginas y cuentas reservadas. */
import { llavePublica, llaveServicio } from '../supabase/functions/_shared/llaves'
import { FILAS_POR_PAGINA, leerTodo } from '../supabase/functions/_shared/paginas'
import { revisarRestablecer, revisarRolesPedidos, type MembresiaLeida } from '../supabase/functions/_shared/usuarios'

const de = (v: Record<string, string>) => (n: string) => v[n]

describe('llaves de Supabase', () => {
  it('usa las nuevas y deja las anteriores de respaldo', () => {
    const nuevas = { SUPABASE_PUBLISHABLE_KEYS: '{"default":"pub-nueva"}', SUPABASE_SECRET_KEYS: '{"default":"sec-nueva"}' }
    const viejas = { SUPABASE_ANON_KEY: 'pub-vieja', SUPABASE_SERVICE_ROLE_KEY: 'sec-vieja' }
    expect([llavePublica(de({ ...viejas, ...nuevas })), llaveServicio(de({ ...viejas, ...nuevas }))]).toEqual(['pub-nueva', 'sec-nueva'])
    expect([llavePublica(de(viejas)), llaveServicio(de(viejas))]).toEqual(['pub-vieja', 'sec-vieja'])
    for (const roto of ['', '{}', 'null', 'no es json', '{"default":""}']) expect(llaveServicio(de({ ...viejas, SUPABASE_SECRET_KEYS: roto }))).toBe('sec-vieja')
    expect(llaveServicio(de({}))).toBeUndefined()
  })
})

describe('lectura por páginas', () => {
  it('junta todas las filas aunque el servidor corte en 1000', async () => {
    for (const total of [0, 1, FILAS_POR_PAGINA, FILAS_POR_PAGINA * 2 + 1]) {
      const base = Array.from({ length: total }, (_, i) => i)
      const filas = await leerTodo<number>(async (desde, hasta) => ({ data: base.slice(desde, hasta + 1).slice(0, 1000), error: null }))
      expect(filas).toEqual(base)
    }
  })

  it('un error a media lectura no regresa datos incompletos', async () => {
    const pagina = async (desde: number) => (desde === 0 ? { data: Array(FILAS_POR_PAGINA).fill(0), error: null } : { data: null, error: new Error('sin señal') })
    await expect(leerTodo(pagina)).rejects.toThrow('sin señal')
  })
})

describe('cuentas que ven la caja chica', () => {
  const HOY = '2026-12-18'
  const m = (rol: string, centro_id: string | null = null, desde = '2026-01-01', hasta: string | null = null): MembresiaLeida => ({ rol, centro_id, desde, hasta })
  const admin = [m('admin_app')]
  const adminDireccion = [m('admin_app'), m('direccion')]

  it('admin_app sin Dirección no restablece a Dirección ni a Administración', () => {
    for (const suya of [m('direccion'), m('administracion'), m('administracion', 'c1'), m('direccion', null, '2027-01-01')]) {
      expect(() => revisarRestablecer(admin, [suya], HOY)).toThrow(/solo la restablece Dirección/)
      expect(() => revisarRestablecer(adminDireccion, [suya], HOY)).not.toThrow()
    }
    // Dirección de un solo centro o ya terminada no alcanza.
    expect(() => revisarRestablecer([m('admin_app'), m('direccion', 'c1')], [m('direccion')], HOY)).toThrow()
    expect(() => revisarRestablecer([m('admin_app'), m('direccion', null, '2026-01-01', '2026-12-17')], [m('direccion')], HOY)).toThrow()
    expect(() => revisarRestablecer(admin, [m('campo', 'c1'), m('direccion', null, '2026-01-01', '2026-12-17')], HOY)).not.toThrow()
  })

  it('admin_app sin Dirección no crea cuentas con esos roles', () => {
    expect(() => revisarRolesPedidos(admin, [{ rol: 'administracion', centro_id: null }], HOY)).toThrow(/solo los asigna Dirección/)
    expect(() => revisarRolesPedidos(adminDireccion, [{ rol: 'administracion', centro_id: null }], HOY)).not.toThrow()
    expect(() => revisarRolesPedidos(admin, [{ rol: 'mvz', centro_id: null }], HOY)).not.toThrow()
  })
})
