import { act, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { EnlaceConexion, FranjaConexion } from '../src/components/BarraConexion'

function fijarEnLinea(valor: boolean) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => valor })
}

function cambiarSenal(valor: boolean) {
  act(() => {
    fijarEnLinea(valor)
    window.dispatchEvent(new Event(valor ? 'online' : 'offline'))
  })
}

beforeEach(() => fijarEnLinea(true))
afterEach(() => fijarEnLinea(true))

describe('FranjaConexion', () => {
  it('anuncia «Sin señal» al dispararse el evento offline y «En línea» al volver, en la misma región', () => {
    render(<FranjaConexion />)
    const estado = screen.getByRole('status')
    expect(estado).toHaveAttribute('aria-live', 'polite')
    expect(estado).toHaveTextContent('En línea. Nada en espera.')

    cambiarSenal(false)
    expect(screen.getByRole('status')).toBe(estado)
    expect(estado).toHaveTextContent('Sin señal. Lo que captures se guarda aquí y se envía solo.')

    cambiarSenal(true)
    expect(estado).toHaveTextContent('En línea')
    expect(estado).not.toHaveTextContent('Sin señal')
  })

  it('anuncia cuántas faltan por enviar y cuántas tienen error, con y sin señal', () => {
    render(<FranjaConexion porEnviar={3} conError={1} />)
    expect(screen.getByRole('status')).toHaveTextContent('En línea. 3 por enviar, 1 con error.')
    cambiarSenal(false)
    expect(screen.getByRole('status')).toHaveTextContent('Sin señal. Lo que captures se guarda aquí y se envía solo. 3 por enviar, 1 con error.')
  })
})

describe('EnlaceConexion', () => {
  const casos: [string, { porEnviar?: number; conError?: number; enviando?: boolean }, boolean, string][] = [
    ['nada en espera', {}, true, 'En línea'],
    ['por enviar', { porEnviar: 2 }, true, '2 por enviar'],
    ['enviando', { porEnviar: 2, enviando: true }, true, 'Enviando'],
    ['sin señal', { porEnviar: 2 }, false, 'Sin señal'],
    ['con error, aunque se esté enviando otra', { porEnviar: 2, conError: 1, enviando: true }, true, '1 con error'],
    ['con error y sin señal', { porEnviar: 1, conError: 1 }, false, '1 con error'],
  ]
  it.each(casos)('%s', (_, props, enLinea, texto) => {
    fijarEnLinea(enLinea)
    render(
      <MemoryRouter>
        <EnlaceConexion {...props} a="/centros/pendientes" />
      </MemoryRouter>,
    )
    const enlace = screen.getByRole('link', { name: new RegExp(`^${texto}\\s*\\. Ver pendientes por enviar$`) })
    expect(enlace).toHaveAttribute('href', '/centros/pendientes')
    expect(enlace.querySelector('svg')).not.toBeNull()
  })
})
