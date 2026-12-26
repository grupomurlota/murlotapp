import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter } from 'react-router'
import { App } from '../src/App'
import { rutas, type RouterApp } from '../src/router'
import { crearClienteFalso } from './apoyo/clienteFalso'
import { montarApp } from './apoyo/montar'

describe('Pantalla Entrar', () => {
  it('envía el correo normalizado y la contraseña', async () => {
    const { cliente, comoSupabase } = crearClienteFalso()
    montarApp(comoSupabase, '/entrar')
    const usuario = userEvent.setup()

    await usuario.type(await screen.findByLabelText('Correo o usuario'), '  Maria.Veranda ')
    await usuario.type(screen.getByLabelText('Contraseña'), 'clave-de-prueba-123')
    await usuario.click(screen.getByRole('button', { name: 'Entrar' }))

    await waitFor(() =>
      expect(cliente.auth.signInWithPassword).toHaveBeenCalledWith({
        email: 'maria.veranda@equipo.grupomurlota.com',
        password: 'clave-de-prueba-123',
      }),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent('no coinciden')
  })

  it('avisa en palabras simples si la cuenta está desactivada', async () => {
    const { cliente, comoSupabase } = crearClienteFalso()
    cliente.auth.signInWithPassword.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: { name: 'AuthApiError', code: 'user_banned', status: 400, message: 'User is banned' },
    })
    montarApp(comoSupabase, '/entrar')
    const usuario = userEvent.setup()

    await usuario.type(await screen.findByLabelText('Correo o usuario'), 'ana.prueba@ejemplo.test')
    await usuario.type(screen.getByLabelText('Contraseña'), 'clave-de-prueba-123')
    await usuario.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('La cuenta está desactivada')
  })

  it('pide los datos sin llamar al servidor si faltan', async () => {
    const { cliente, comoSupabase } = crearClienteFalso()
    montarApp(comoSupabase, '/entrar')
    const usuario = userEvent.setup()

    await usuario.click(await screen.findByRole('button', { name: 'Entrar' }))

    const correo = screen.getByLabelText('Correo o usuario')
    const contrasena = screen.getByLabelText('Contraseña')
    expect(correo).toBeInvalid()
    expect(contrasena).toBeInvalid()
    expect(correo).toHaveAccessibleDescription(/Falta el correo o el usuario\./)
    expect(contrasena).toHaveAccessibleDescription(/Falta la contraseña\./)
    // El foco va al primero que falta: así el lector de pantalla lee su mensaje.
    expect(correo).toHaveFocus()
    expect(cliente.auth.signInWithPassword).not.toHaveBeenCalled()
  })

  it('si solo falta la contraseña, el foco va ahí y el mensaje se quita al escribir', async () => {
    const { comoSupabase } = crearClienteFalso()
    montarApp(comoSupabase, '/entrar')
    const usuario = userEvent.setup()
    await usuario.type(await screen.findByLabelText('Correo o usuario'), 'maria.veranda{Enter}')
    const contrasena = screen.getByLabelText('Contraseña')
    expect(contrasena).toHaveFocus()
    expect(screen.getByLabelText('Correo o usuario')).toBeValid()
    await usuario.type(contrasena, 'x')
    expect(contrasena).toBeValid()
    expect(screen.queryByText('Falta la contraseña.')).toBeNull()
  })

  it('mientras entra lo dice, conserva el foco y no envía dos veces', async () => {
    const { cliente, comoSupabase } = crearClienteFalso()
    cliente.auth.signInWithPassword.mockReturnValueOnce(new Promise(() => undefined))
    montarApp(comoSupabase, '/entrar')
    const usuario = userEvent.setup()
    await usuario.type(await screen.findByLabelText('Correo o usuario'), 'maria.veranda')
    await usuario.type(screen.getByLabelText('Contraseña'), 'clave-de-prueba-123')
    await usuario.click(screen.getByRole('button', { name: 'Entrar' }))
    const boton = screen.getByRole('button', { name: 'Entrando…' })
    expect(boton).toHaveAttribute('aria-busy', 'true')
    expect(boton).toHaveFocus()
    await usuario.click(boton)
    await usuario.type(screen.getByLabelText('Contraseña'), '{Enter}')
    expect(cliente.auth.signInWithPassword).toHaveBeenCalledOnce()
  })

  it('sin señal lo dice sin intentar entrar y no borra lo escrito', async () => {
    const { cliente, comoSupabase } = crearClienteFalso()
    montarApp(comoSupabase, '/entrar')
    const usuario = userEvent.setup()
    await usuario.type(await screen.findByLabelText('Correo o usuario'), 'maria.veranda')
    await usuario.type(screen.getByLabelText('Contraseña'), 'clave-de-prueba-123')
    const senal = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false)
    await usuario.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(screen.getByRole('alert')).toHaveTextContent('No hay señal. Se necesita internet para entrar.')
    expect(screen.getByLabelText('Correo o usuario')).toHaveValue('maria.veranda')
    expect(cliente.auth.signInWithPassword).not.toHaveBeenCalled()
    senal.mockRestore()
  })

  it('no ofrece registro ni recuperar contraseña por correo', async () => {
    const { comoSupabase } = crearClienteFalso()
    montarApp(comoSupabase, '/entrar')
    await screen.findByRole('heading', { name: 'Entrar a MurlotApp' })
    expect(screen.queryByText(/regístrate|crear cuenta|olvidé/i)).not.toBeInTheDocument()
    // Vale para el equipo y para un cliente, que no sabe quién administra la app.
    expect(
      screen.getByText(
        'Las cuentas las crea quien administra la app. Si se olvidó la contraseña, hay que pedir una nueva: el equipo, a quien administra la app; los clientes, a su contacto en Grupo Murlota.',
      ),
    ).toBeInTheDocument()
  })

  it('el botón Mostrar deja ver la contraseña', async () => {
    const { comoSupabase } = crearClienteFalso()
    montarApp(comoSupabase, '/entrar')
    const usuario = userEvent.setup()
    const campo = await screen.findByLabelText('Contraseña')
    expect(campo).toHaveAttribute('type', 'password')
    await usuario.click(screen.getByRole('button', { name: 'Mostrar contraseña' }))
    expect(campo).toHaveAttribute('type', 'text')
    await usuario.click(screen.getByRole('button', { name: 'Ocultar contraseña' }))
    expect(campo).toHaveAttribute('type', 'password')
  })

  it('ofrece instalar la app, y no cuando ya está instalada', async () => {
    const { unmount } = montarApp(crearClienteFalso().comoSupabase, '/entrar')
    expect(await screen.findByRole('link', { name: 'Instalar la app' })).toHaveAttribute('href', '/instalar')
    unmount()

    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    montarApp(crearClienteFalso().comoSupabase, '/entrar')
    await screen.findByRole('heading', { name: 'Entrar a MurlotApp' })
    expect(screen.queryByRole('link', { name: 'Instalar la app' })).toBeNull()
    vi.unstubAllGlobals()
  })

  it('en modo demostración también ofrece instalar la app, sin abrir el formulario', async () => {
    const router = createMemoryRouter(rutas, { initialEntries: ['/entrar'] }) as unknown as RouterApp
    render(<App cliente={crearClienteFalso().comoSupabase} router={router} modoDemo />)
    const enlace = await screen.findByRole('link', { name: 'Instalar la app' })
    expect(document.querySelector('details')).not.toHaveAttribute('open')
    expect(enlace.closest('details')).toBeNull()
  })
})
