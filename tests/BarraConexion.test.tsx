import { act, render, screen } from '@testing-library/react'
import { BarraConexion } from '../src/components/BarraConexion'

function fijarEnLinea(valor: boolean) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => valor })
}

afterEach(() => fijarEnLinea(true))

describe('BarraConexion', () => {
  it('anuncia "Sin señal" al dispararse el evento offline y "En línea" al volver', () => {
    fijarEnLinea(true)
    render(<BarraConexion />)
    const estado = screen.getByRole('status')
    expect(estado).toHaveAttribute('aria-live', 'polite')
    expect(estado).toHaveTextContent('En línea')

    act(() => {
      fijarEnLinea(false)
      window.dispatchEvent(new Event('offline'))
    })
    expect(estado).toHaveTextContent('Sin señal')

    act(() => {
      fijarEnLinea(true)
      window.dispatchEvent(new Event('online'))
    })
    expect(estado).toHaveTextContent('En línea')
  })

  it('muestra cuántas capturas faltan por enviar', () => {
    render(<BarraConexion porEnviar={3} />)
    expect(screen.getByRole('status')).toHaveTextContent('3 por enviar')
  })
})
