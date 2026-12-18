import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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

    expect(await screen.findByRole('alert')).toHaveTextContent('Tu cuenta está desactivada')
  })

  it('pide los datos sin llamar al servidor si faltan', async () => {
    const { cliente, comoSupabase } = crearClienteFalso()
    montarApp(comoSupabase, '/entrar')
    const usuario = userEvent.setup()

    await usuario.click(await screen.findByRole('button', { name: 'Entrar' }))

    expect(screen.getByText('Escribe tu correo o tu usuario.')).toBeInTheDocument()
    expect(screen.getByText('Escribe tu contraseña.')).toBeInTheDocument()
    expect(cliente.auth.signInWithPassword).not.toHaveBeenCalled()
  })

  it('no ofrece registro ni recuperar contraseña por correo', async () => {
    const { comoSupabase } = crearClienteFalso()
    montarApp(comoSupabase, '/entrar')
    await screen.findByRole('heading', { name: 'Entrar' })
    expect(screen.queryByText(/regístrate|crear cuenta|olvidé/i)).not.toBeInTheDocument()
    expect(screen.getByText(/pídele una nueva a quien administra la app/)).toBeInTheDocument()
  })

  it('el botón Mostrar deja ver la contraseña', async () => {
    const { comoSupabase } = crearClienteFalso()
    montarApp(comoSupabase, '/entrar')
    const usuario = userEvent.setup()
    const campo = await screen.findByLabelText('Contraseña')
    expect(campo).toHaveAttribute('type', 'password')
    await usuario.click(screen.getByRole('button', { name: 'Mostrar' }))
    expect(campo).toHaveAttribute('type', 'text')
  })
})
