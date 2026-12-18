import { render, screen } from '@testing-library/react'
import { Trentera } from '../src/components/Trentera'
import { contarDia, resumenDia, trenteraLlena, type EstadoHuevo } from '../src/components/trenteraConteo'

function huevosDibujados(contenedor: HTMLElement, estado: string): number {
  return contenedor.querySelectorAll(`svg[role="img"] g[data-estado="${estado}"]`).length
}

describe('Trentera del día', () => {
  const huevos: EstadoHuevo[] = ['enviado', 'enviado', 'enviado', 'alerta', 'borrador', 'vacio', 'vacio', 'vacio', 'vacio']

  it('es una imagen con el resumen en palabras', () => {
    render(<Trentera variante="dia" huevos={huevos} />)
    expect(screen.getByRole('img', { name: '4 de 9 rutinas enviadas, 1 con alerta, 1 en borrador' })).toBeInTheDocument()
  })

  it('dibuja un huevo por estado y completa con sobrantes hasta 30', () => {
    const { container } = render(<Trentera variante="dia" huevos={huevos} />)
    expect(huevosDibujados(container, 'enviado')).toBe(3)
    expect(huevosDibujados(container, 'alerta')).toBe(1)
    expect(huevosDibujados(container, 'borrador')).toBe(1)
    expect(huevosDibujados(container, 'vacio')).toBe(4)
    expect(huevosDibujados(container, 'sobrante')).toBe(21)
  })

  it('cuenta los estados', () => {
    expect(contarDia(huevos)).toEqual({ total: 9, enviadas: 4, alertas: 1, borradores: 1, pendientes: 4 })
    expect(resumenDia(['vacio'])).toBe('0 de 1 rutina enviada')
    expect(resumenDia([])).toBe('Sin rutinas para hoy')
  })

  it('la leyenda dice con palabras qué significa cada huevo', () => {
    render(<Trentera variante="dia" huevos={huevos} />)
    const leyenda = screen.getByRole('list', { name: 'Qué significa cada huevo' })
    expect(leyenda).toHaveTextContent('Enviada')
    expect(leyenda).toHaveTextContent('Con alerta')
    expect(leyenda).toHaveTextContent('En borrador')
    expect(leyenda).toHaveTextContent('Pendiente')
  })

  it('celebra la trentera llena solo cuando todo está enviado', () => {
    const { rerender } = render(<Trentera variante="dia" huevos={huevos} />)
    expect(screen.queryByText('¡Trentera llena!')).not.toBeInTheDocument()
    rerender(<Trentera variante="dia" huevos={['enviado', 'alerta', 'enviado']} />)
    expect(screen.getByText('¡Trentera llena!')).toBeInTheDocument()
    expect(trenteraLlena([])).toBe(false)
  })

  it('con más de 30 rutinas dibuja 30 y avisa cuántas no caben', () => {
    const muchas: EstadoHuevo[] = Array.from({ length: 32 }, () => 'vacio')
    const { container } = render(<Trentera variante="dia" huevos={muchas} />)
    expect(huevosDibujados(container, 'vacio')).toBe(30)
    expect(screen.getByRole('img', { name: '0 de 32 rutinas enviadas' })).toBeInTheDocument()
    expect(screen.getByText(/2 rutinas más no caben/)).toBeInTheDocument()
  })
})

describe('Trentera del mes', () => {
  it('resume los 30 días', () => {
    const dias = [
      ...Array.from({ length: 20 }, () => 'completo' as const),
      ...Array.from({ length: 5 }, () => 'parcial' as const),
      ...Array.from({ length: 3 }, () => 'faltante' as const),
      ...Array.from({ length: 2 }, () => 'sin_dato' as const),
    ]
    const { container } = render(<Trentera variante="mes" dias={dias} />)
    expect(
      screen.getByRole('img', { name: 'Últimos 30 días: 20 completos, 5 parciales, 3 faltantes, 2 sin dato' }),
    ).toBeInTheDocument()
    expect(huevosDibujados(container, 'faltante')).toBe(3)
    expect(screen.queryByText('¡Trentera llena!')).not.toBeInTheDocument()
  })
})
