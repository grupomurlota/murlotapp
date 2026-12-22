import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { esMembresiaVigente, fechaHoyMexico } from '../src/lib/supabase/tipos'
import { ERROR_SIN_SENAL, UID_PRUEBA, crearClienteFalso, crearSesionFalsa, membresia } from './apoyo/clienteFalso'
import { montarApp } from './apoyo/montar'

// Centros inventados para pruebas.
const VERANDA = '00000000-0000-4000-8000-0000000000a1'
const CDMX = '00000000-0000-4000-8000-0000000000b2'
const INACTIVO = '00000000-0000-4000-8000-0000000000c3'
const centros = [
  { id: CDMX, codigo: 'CDMX', nombre: 'Centro Prueba CDMX', activo: true },
  { id: INACTIVO, codigo: 'COL', nombre: 'Centro Prueba Inactivo', activo: false },
  { id: VERANDA, codigo: 'VER', nombre: 'Centro Prueba Veranda', activo: true },
]

const onLineOriginal = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine')

function simularSinSenal() {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
}

beforeEach(() => localStorage.clear())
afterEach(() => {
  // Quita la propiedad propia: vuelve la del prototipo (en línea).
  Reflect.deleteProperty(navigator, 'onLine')
  if (onLineOriginal) Object.defineProperty(Navigator.prototype, 'onLine', onLineOriginal)
})

describe('Fecha de hoy', () => {
  it('usa la fecha de México aunque en UTC ya sea el día siguiente', () => {
    // 19 de diciembre 01:00 UTC = 18 de diciembre 19:00 en la Ciudad de México.
    expect(fechaHoyMexico(new Date('2026-12-19T01:00:00Z'))).toBe('2026-12-18')
    expect(fechaHoyMexico(new Date('2026-12-18T12:00:00Z'))).toBe('2026-12-18')
  })

  it('una membresía que empieza hoy en México es vigente', () => {
    const hoy = fechaHoyMexico()
    expect(esMembresiaVigente({ desde: hoy, hasta: null })).toBe(true)
    expect(esMembresiaVigente({ desde: '2026-12-19', hasta: null }, '2026-12-18')).toBe(false)
    expect(esMembresiaVigente({ desde: '2026-01-01', hasta: '2026-12-18' }, '2026-12-18')).toBe(true)
  })
})

describe('Sesión sin señal', () => {
  it('con el token vencido y sin señal abre Centros con la sesión y el perfil guardados', async () => {
    const sesion = { ...crearSesionFalsa(), expires_at: Math.floor(Date.now() / 1000) - 7200 }
    localStorage.setItem('murlotapp.sesion', JSON.stringify(sesion))
    localStorage.setItem(
      `murlotapp.perfil.${UID_PRUEBA}`,
      JSON.stringify({
        persona: { id: UID_PRUEBA, nombre: 'Ana Prueba', activa: true },
        membresias: [membresia('campo', VERANDA)],
        centros: [centros[2]],
      }),
    )
    simularSinSenal()
    const { comoSupabase } = crearClienteFalso({ errorGetSession: ERROR_SIN_SENAL, errorConsultas: ERROR_SIN_SENAL })
    const { router } = montarApp(comoSupabase, '/centros/hoy')
    expect(await screen.findByRole('heading', { name: 'Hoy', level: 1 })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/centros/hoy')
    expect(screen.getByText('Centro Prueba Veranda')).toBeInTheDocument()
  })

  it('sin sesión guardada y sin señal sí pide entrar', async () => {
    simularSinSenal()
    const { comoSupabase } = crearClienteFalso({ errorGetSession: ERROR_SIN_SENAL })
    const { router } = montarApp(comoSupabase, '/centros/hoy')
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/entrar')
  })
})

describe('Error al cargar el perfil', () => {
  it('no confunde un error de red con «sin rol» y deja reintentar', async () => {
    const { comoSupabase, control } = crearClienteFalso({
      sesion: crearSesionFalsa(),
      tablas: { membresias: [membresia('campo', VERANDA)], centros: [centros[2]] },
      errorConsultas: { message: 'Failed to fetch' },
    })
    const { router } = montarApp(comoSupabase, '/centros/hoy')
    expect(await screen.findByRole('heading', { name: 'No pudimos cargar tu cuenta' })).toBeInTheDocument()
    expect(screen.queryByText(/no tienes un centro ni un rol/i)).not.toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/centros/hoy')

    control.errorConsultas = null
    await userEvent.setup().click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('heading', { name: 'Hoy', level: 1 })).toBeInTheDocument()
  })
})

describe('Centros de trabajo', () => {
  it('con rol de red y rol de centro, Centros solo ofrece sus centros activos con rol de centro', async () => {
    const { comoSupabase } = crearClienteFalso({
      sesion: crearSesionFalsa(),
      tablas: { membresias: [membresia('direccion'), membresia('responsable_centro', VERANDA)], centros },
    })
    montarApp(comoSupabase, '/centros/hoy')
    expect(await screen.findByRole('heading', { name: 'Hoy', level: 1 })).toBeInTheDocument()
    // Un solo centro de trabajo: no hay selector, se muestra el nombre.
    expect(screen.queryByLabelText('Centro')).not.toBeInTheDocument()
    expect(screen.getByText('Centro Prueba Veranda')).toBeInTheDocument()
    expect(screen.queryByText('Centro Prueba CDMX')).not.toBeInTheDocument()
  })

  it('el selector no ofrece centros inactivos', async () => {
    const { comoSupabase } = crearClienteFalso({
      sesion: crearSesionFalsa(),
      tablas: {
        membresias: [membresia('campo', VERANDA), membresia('campo', CDMX), membresia('campo', INACTIVO)],
        centros,
      },
    })
    montarApp(comoSupabase, '/centros/hoy')
    const selector = await screen.findByLabelText('Centro')
    const opciones = within(selector).getAllByRole('option').map((o) => o.textContent)
    expect(opciones).toEqual(['Centro Prueba CDMX', 'Centro Prueba Veranda'])
  })
})

describe('Cambio voluntario de contraseña', () => {
  it('ofrece «Volver» a donde estaba, no solo «Salir»', async () => {
    const { comoSupabase } = crearClienteFalso({
      sesion: crearSesionFalsa(),
      tablas: { membresias: [membresia('campo', VERANDA)], centros: [centros[2]] },
    })
    const { router } = montarApp(comoSupabase, '/centros/mas')
    const usuario = userEvent.setup()
    await usuario.click(await screen.findByRole('link', { name: 'Cambiar contraseña' }))
    expect(await screen.findByRole('heading', { name: 'Cambiar contraseña' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Salir' })).not.toBeInTheDocument()
    await usuario.click(screen.getByRole('link', { name: 'Volver' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/centros/mas'))
  })

  it('si la base dice que sigue la temporal, vuelve a pedir la contraseña', async () => {
    const { cliente, comoSupabase } = crearClienteFalso({
      sesion: crearSesionFalsa({ mustChangePassword: true }),
      tablas: { membresias: [membresia('campo', VERANDA)], centros: [centros[2]] },
    })
    cliente.rpc.mockResolvedValueOnce({ data: null, error: { code: 'MU001', message: 'sigue temporal' } })
    montarApp(comoSupabase, '/cambiar-contrasena')
    const usuario = userEvent.setup()
    await usuario.type(await screen.findByLabelText('Contraseña nueva'), 'una-clave-nueva-larga')
    await usuario.type(screen.getByLabelText('Escríbela otra vez'), 'una-clave-nueva-larga')
    await usuario.click(screen.getByRole('button', { name: 'Guardar contraseña' }))
    expect(await screen.findByText(/sigue siendo la temporal/)).toBeInTheDocument()
    expect(screen.getByLabelText('Contraseña nueva')).toBeInTheDocument()
  })
})
