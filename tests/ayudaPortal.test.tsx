import type { SupabaseClient } from '@supabase/supabase-js'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Outlet, Route, Routes } from 'react-router'
import { vi } from 'vitest'
import { temasPortal } from '../src/features/ayuda/temasPortal'
import { BarraPortal } from '../src/features/portal/BarraPortal'
import { ContextoPortal, type OrganizacionPortal } from '../src/features/portal/contextoPortal'
import { ContextoIncidencias, type useIncidenciasPortal } from '../src/features/portal/incidenciasPortal'
import { PaginaAyudaPortal } from '../src/features/portal/PaginaAyudaPortal'
import { PaginaInicioPortal } from '../src/features/portal/PaginaInicioPortal'
import { Imprimir } from '../src/features/informe/Papel'
import type { ContactoPortal } from '../src/features/portal/tiposPortal'
import { recorridoPortal } from '../src/features/recorrido/pasos'
import { Recorrido } from '../src/features/recorrido/Recorrido'
import { leerMemoria } from '../src/lib/recorrido/memoria'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import type { TipoCliente } from '../src/lib/supabase/tipos'
import { UID_PRUEBA, crearSesionFalsa } from './apoyo/clienteFalso'
import { medirAnclas } from './apoyo/medirAnclas'

/* Ayuda y recorrido del portal, por tipo de cliente. Datos INVENTADOS. */

const TIPOS: TipoCliente[] = ['productor', 'empresa', 'gobierno', 'fundacion', 'socio_ciidenna']

const cliente = {
  rpc: async (nombre: string) => ({ data: nombre === 'portal_mis_pedidos' ? { pedidos: [], proximas: [], entregas: [] } : [], error: null }),
  from: () => ({ select: () => ({ eq: async () => ({ data: null, error: { code: '42P01' } }) }) }),
} as unknown as SupabaseClient

/** Ayuda, Inicio y el recorrido en un marco como el del portal. */
function montar(tipo: TipoCliente, contacto: ContactoPortal | null = null) {
  const organizacion: OrganizacionPortal = { id: '00000000-0000-4000-8000-0000000000c1', nombre: 'Cliente Inventado', tipo, rol: 'cliente_usuario' }
  const incidencias = { casos: [], nuevas: new Set<string>(), error: null, recargar: () => undefined, enLinea: true } as ReturnType<typeof useIncidenciasPortal>
  const marco = (
    <div>
      <main id="contenido" tabIndex={-1}>
        <Outlet />
      </main>
      <BarraPortal />
      <Recorrido espacio="portal" tipo={tipo} />
    </div>
  )
  render(
    <SesionContexto value={{ cliente, sesion: crearSesionFalsa(), roles: ['cliente_usuario'], destinoAcceso: null, sesionSinConexion: false } as unknown as EstadoSesion}>
      <ContextoPortal value={{ portal: { organizacion, organizaciones: [organizacion], elegir: () => undefined }, aviso: null, contacto, revisar: async () => true }}>
        <ContextoIncidencias value={incidencias}>
          <MemoryRouter initialEntries={['/portal/ayuda']}>
            <Routes>
              <Route path="/portal" element={marco}>
                <Route index element={<PaginaInicioPortal />} />
                <Route path="ayuda" element={<PaginaAyudaPortal />} />
              </Route>
            </Routes>
          </MemoryRouter>
        </ContextoIncidencias>
      </ContextoPortal>
    </SesionContexto>,
  )
  return userEvent.setup()
}

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

it.each<[TipoCliente, string[]]>([
  ['productor', ['Avisos', 'Mi granja', 'Incidencias', 'Solicitudes', 'Su cuenta']],
  ['empresa', ['Avisos', 'Mis pedidos', 'Incidencias', 'Solicitudes', 'Su cuenta']],
  ['gobierno', ['Avisos', 'Mi programa', 'Incidencias', 'Su cuenta']],
  ['fundacion', ['Avisos', 'Mi programa', 'Incidencias', 'Su cuenta']],
  ['socio_ciidenna', ['Avisos', 'Incidencias', 'Solicitudes', 'Su cuenta']],
])('la Ayuda de %s trae solo sus dudas, cómo instalar la app y un solo botón amarillo', async (tipo, pantallas) => {
  const user = montar(tipo)
  expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(pantallas)
  await user.click(screen.getByRole('button', { name: '¿Qué es la campana?' }))
  expect(screen.getByText(/Se guardan 30 días/)).toBeVisible()
  expect(within(screen.getByRole('region', { name: 'Instalar la app' })).getAllByRole('listitem')).toHaveLength(3)
  expect([...document.querySelectorAll('.bg-yema')].map((b) => b.textContent)).toEqual(['Repetir recorrido'])
})

it('dice cómo pedir ver, corregir o borrar los datos, a cualquier cliente', () => {
  for (const tipo of TIPOS) expect(temasPortal(tipo).find((t) => t.pregunta === '¿Cómo pido ver, corregir o borrar mis datos?')?.respuesta).toMatch(/aviso de privacidad/)
})

it('dice cómo cambiar de organización, a cualquier cliente', () => {
  for (const tipo of TIPOS) expect(temasPortal(tipo).find((t) => t.pregunta === '¿Cómo cambio de organización?')?.respuesta).toMatch(/toque «Cambiar»/)
})

it('«Hablar con nosotros» sale solo si hay teléfono', () => {
  montar('empresa', { telefono: '5500000000', horario: null })
  const seccion = within(screen.getByRole('region', { name: 'Hablar con nosotros' }))
  expect(seccion.getByRole('link', { name: 'Llamar al 55 0000 0000' })).toHaveAttribute('href', 'tel:+525500000000')
  expect(seccion.queryByText(/Horario/)).toBeNull()
  cleanup()
  montar('empresa')
  expect(screen.queryByRole('region', { name: 'Hablar con nosotros' })).toBeNull()
})

it('«Repetir recorrido» lo abre en Inicio, y al terminarlo se recuerda', async () => {
  const medidas = medirAnclas({})
  try {
    const user = montar('productor')
    await user.click(screen.getByRole('button', { name: 'Repetir recorrido' }))
    for (const [i, { titulo }] of recorridoPortal('productor').pasos.entries()) {
      const paso = await screen.findByRole('dialog', { name: titulo, description: new RegExp(`^Paso ${i + 1} de 5`) })
      expect(document.getElementById('contenido')).toHaveAttribute('inert')
      expect(within(paso).queryByRole('button', { name: 'Saltar recorrido' }) === null).toBe(i === 4)
      await user.click(within(paso).getByRole('button', { name: i === 4 ? 'Terminar' : 'Siguiente' }))
    }
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.getElementById('contenido')).not.toHaveAttribute('inert')
    await waitFor(() => expect(leerMemoria(UID_PRUEBA).vistos).toEqual({ 'portal.productor': 1 }))
  } finally {
    medidas.deshacer()
  }
})

it('ningún texto del portal habla de «tú» ni promete nada', () => {
  const textos = TIPOS.flatMap((tipo) => [
    ...recorridoPortal(tipo).pasos.flatMap((p) => [p, ...(p.sinAncla ? [p.sinAncla] : [])]).flatMap((t) => [t.titulo, t.texto]),
    ...temasPortal(tipo).flatMap((t) => [t.pantalla, t.pregunta, t.respuesta]),
  ])
  for (const tipo of TIPOS) {
    montar(tipo)
    textos.push(document.getElementById('contenido')!.textContent!)
    cleanup()
  }
  vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  const { container } = render(<Imprimir usted />)
  vi.unstubAllGlobals()
  expect(container).toHaveTextContent('abra la app en Safari')
  textos.push(container.textContent!)

  expect(textos.length).toBeGreaterThan(50)
  for (const texto of textos) {
    expect(texto).not.toMatch(/(?<!\p{L})(tú|tu|tus|te|ti|contigo|puedes|tienes|quieres|ves)(?!\p{L})/iu)
    expect(texto).not.toMatch(/orgánic|garanti|rentab|ganancia|financiamiento/i)
  }
})
