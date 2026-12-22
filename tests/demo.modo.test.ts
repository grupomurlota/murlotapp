// @vitest-environment node
/**
 * Cuándo se activa el modo demostración (src/lib/supabase/cliente.ts, docs/TECNICO-PILOTO.md §10).
 * Valores inventados: no son de ningún proyecto real.
 */
import { vi } from 'vitest'

async function cargarCliente(variables: Record<string, string>) {
  vi.resetModules()
  for (const [nombre, valor] of Object.entries(variables)) vi.stubEnv(nombre, valor)
  return import('../src/lib/supabase/cliente')
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('modo demostración', () => {
  it('se activa si faltan las variables de Supabase, sin pantalla de falta de configuración', async () => {
    const modulo = await cargarCliente({ VITE_SUPABASE_URL: '', VITE_SUPABASE_PUBLISHABLE_KEY: '', VITE_MODO_DEMO: '' })
    expect(modulo.modoDemo).toBe(true)
    expect(modulo.configurado).toBe(true)
    expect(modulo.supabase).not.toBeNull()
    // El cliente diferido no es «thenable» (si lo fuera, `await supabase` se quedaría esperando).
    expect((modulo.supabase as unknown as { then?: unknown }).then).toBeUndefined()
  })

  it('con las variables configuradas usa Supabase', async () => {
    const modulo = await cargarCliente({
      VITE_SUPABASE_URL: 'https://proyecto-inventado.supabase.co',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_inventada',
      VITE_MODO_DEMO: '',
    })
    expect(modulo.modoDemo).toBe(false)
    expect(modulo.configurado).toBe(true)
    // El cliente real de supabase-js es un objeto; el diferido del modo demostración es un Proxy
    // sobre una función (typeof 'function'), así que esto distingue uno de otro.
    expect(typeof modulo.supabase).toBe('object')
    expect(modulo.supabase?.constructor.name).toBe('SupabaseClient')
  })

  it('VITE_MODO_DEMO=1 lo fuerza aunque haya variables', async () => {
    const modulo = await cargarCliente({
      VITE_SUPABASE_URL: 'https://proyecto-inventado.supabase.co',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_inventada',
      VITE_MODO_DEMO: '1',
    })
    expect(modulo.modoDemo).toBe(true)
  })
})
