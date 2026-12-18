import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { crearClienteFalso, crearSesionFalsa, membresia } from './apoyo/clienteFalso'
import { montarApp } from './apoyo/montar'

const CENTRO_A = '00000000-0000-4000-8000-0000000000a1'
const CENTRO_B = '00000000-0000-4000-8000-0000000000b2'
const centros = [
  { id: CENTRO_A, codigo: 'CDMX', nombre: 'Centro Prueba Uno' },
  { id: CENTRO_B, codigo: 'VER', nombre: 'Centro Prueba Dos' },
]

beforeEach(() => localStorage.clear())

describe('Guardas de ruta', () => {
  it('sin sesión lleva a /entrar', async () => {
    const { comoSupabase } = crearClienteFalso()
    const { router } = montarApp(comoSupabase, '/centros/hoy')
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/entrar')
  })

  it('con must_change_password lleva a /cambiar-contrasena', async () => {
    const { comoSupabase } = crearClienteFalso({
      sesion: crearSesionFalsa({ mustChangePassword: true }),
      tablas: { membresias: [membresia('campo', CENTRO_A)], centros: [centros[0]] },
    })
    const { router } = montarApp(comoSupabase, '/centros/hoy')
    expect(await screen.findByRole('heading', { name: 'Cambia tu contraseña' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/cambiar-contrasena')
  })

  it('tras cambiar la contraseña llama a la RPC, refresca la sesión y entra', async () => {
    const { cliente, comoSupabase } = crearClienteFalso({
      sesion: crearSesionFalsa({ mustChangePassword: true }),
      tablas: { membresias: [membresia('campo', CENTRO_A)], centros: [centros[0]] },
    })
    const { router } = montarApp(comoSupabase, '/cambiar-contrasena')
    const usuario = userEvent.setup()

    await usuario.type(await screen.findByLabelText('Contraseña nueva'), 'corta')
    await usuario.click(screen.getByRole('button', { name: 'Guardar contraseña' }))
    expect(screen.getByText('Usa al menos 10 caracteres.')).toBeInTheDocument()
    expect(cliente.auth.updateUser).not.toHaveBeenCalled()

    await usuario.clear(screen.getByLabelText('Contraseña nueva'))
    await usuario.type(screen.getByLabelText('Contraseña nueva'), 'una-clave-nueva-larga')
    await usuario.type(screen.getByLabelText('Escríbela otra vez'), 'una-clave-nueva-larga')
    await usuario.click(screen.getByRole('button', { name: 'Guardar contraseña' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/centros/hoy'))
    expect(cliente.auth.updateUser).toHaveBeenCalledWith({ password: 'una-clave-nueva-larga' })
    expect(cliente.rpc).toHaveBeenCalledWith('marcar_contrasena_cambiada')
    expect(cliente.auth.refreshSession).toHaveBeenCalled()
  })

  it('personal de campo entra a Centros y no puede abrir Mando', async () => {
    const { comoSupabase } = crearClienteFalso({
      sesion: crearSesionFalsa(),
      tablas: { membresias: [membresia('campo', CENTRO_A)], centros: [centros[0]] },
    })
    const { router } = montarApp(comoSupabase, '/mando/red')
    expect(await screen.findByRole('heading', { name: 'Hoy', level: 1 })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/centros/hoy')
    expect(screen.getByRole('navigation', { name: 'Secciones de Centros' })).toBeInTheDocument()
  })

  it('un rol de red entra a Mando', async () => {
    const { comoSupabase } = crearClienteFalso({
      sesion: crearSesionFalsa(),
      tablas: { membresias: [membresia('direccion')], centros },
    })
    const { router } = montarApp(comoSupabase, '/')
    expect(await screen.findByRole('heading', { name: 'Red', level: 1 })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/mando/red')
  })

  it('una membresía vencida no da acceso', async () => {
    const { comoSupabase } = crearClienteFalso({
      sesion: crearSesionFalsa(),
      tablas: { membresias: [{ ...membresia('direccion'), hasta: '2020-12-31' }] },
    })
    const { router } = montarApp(comoSupabase, '/mando/red')
    expect(await screen.findByRole('heading', { name: 'Tu cuenta aún no está lista' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/sin-acceso')
  })

  it('con más de un centro muestra el selector y recuerda la elección', async () => {
    const { comoSupabase } = crearClienteFalso({
      sesion: crearSesionFalsa(),
      tablas: { membresias: [membresia('responsable_centro', CENTRO_A), membresia('campo', CENTRO_B)], centros },
    })
    montarApp(comoSupabase, '/centros/hoy')
    const usuario = userEvent.setup()
    const selector = await screen.findByLabelText('Centro')
    await usuario.selectOptions(selector, 'Centro Prueba Dos')
    expect(localStorage.getItem('murlotapp.centroActivo')).toBe(CENTRO_B)
  })

  it('Salir cierra la sesión y regresa a Entrar', async () => {
    const { cliente, comoSupabase } = crearClienteFalso({
      sesion: crearSesionFalsa(),
      tablas: { membresias: [membresia('campo', CENTRO_A)], centros: [centros[0]] },
    })
    const { router } = montarApp(comoSupabase, '/centros/mas')
    const usuario = userEvent.setup()
    await usuario.click(await screen.findByRole('link', { name: 'Salir' }))
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeInTheDocument()
    expect(cliente.auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
    expect(router.state.location.pathname).toBe('/entrar')
  })
})

describe('Persona desactivada', () => {
  it('no entra a ningún espacio aunque tenga membresía', async () => {
    const { comoSupabase } = crearClienteFalso({
      sesion: crearSesionFalsa(),
      tablas: {
        personas: [{ id: 'x', nombre: 'Ana Prueba', activa: false }],
        membresias: [membresia('campo', CENTRO_A)],
        centros: [centros[0]],
      },
    })
    const { router } = montarApp(comoSupabase, '/centros/hoy')
    expect(await screen.findByRole('heading', { name: 'Tu cuenta está desactivada' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/sin-acceso')
  })
})
