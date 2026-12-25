import { render } from '@testing-library/react'
import { useRef } from 'react'
import { useMargenBarra } from '../src/lib/useMargenBarra'

function Barra({ posicion }: { posicion: 'sticky' | 'static' }) {
  const barra = useRef<HTMLDivElement>(null)
  useMargenBarra(barra)
  return <div ref={barra} style={{ position: posicion }} />
}

function BarraAbajo({ presente }: { presente: boolean }) {
  const barra = useRef<HTMLDivElement>(null)
  useMargenBarra(barra, 'abajo', presente)
  return presente ? <div ref={barra} style={{ position: 'fixed' }} /> : null
}

describe('Margen de la barra fija', () => {
  const margen = () => document.documentElement.style.scrollPaddingTop
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(120)
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('la página reserva el alto de la barra y lo devuelve al salir', () => {
    const { unmount } = render(<Barra posicion="sticky" />)
    expect(margen()).toBe('128px')
    unmount()
    expect(margen()).toBe('')
  })

  it('la barra de abajo reserva su lado solo mientras está', () => {
    const abajo = () => document.documentElement.style.scrollPaddingBottom
    const { rerender } = render(<BarraAbajo presente={false} />)
    expect(abajo()).toBe('')
    rerender(<BarraAbajo presente />)
    expect(abajo()).toBe('128px')
    expect(margen()).toBe('')
    rerender(<BarraAbajo presente={false} />)
    expect(abajo()).toBe('')
  })

  it('una barra que taparía casi media pantalla se marca para soltarla', () => {
    const { container, unmount } = render(<Barra posicion="sticky" />)
    expect(container.firstChild).not.toHaveAttribute('data-alta')
    unmount()
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(window.innerHeight / 2)
    expect(render(<Barra posicion="sticky" />).container.firstChild).toHaveAttribute('data-alta')
  })

  it('si la barra se desplaza con la página, no reserva nada', () => {
    render(<Barra posicion="static" />)
    expect(margen()).toBe('')
  })
})
