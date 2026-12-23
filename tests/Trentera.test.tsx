import { render, screen } from '@testing-library/react'
import { Trentera } from '../src/components/Trentera'
import { contarDia, resumenDia, trenteraLlena, type EstadoDiaMes, type EstadoHuevo, type EstadoHuevoDia } from '../src/components/trenteraConteo'

function huevosDibujados(contenedor: HTMLElement, estado: string): number {
  return contenedor.querySelectorAll(`svg[role="img"] g[data-estado="${estado}"]`).length
}

describe('Trentera del día', () => {
  const huevos: EstadoHuevo[] = ['enviado', 'enviado', 'enviado', 'alerta', 'borrador', 'vacio', 'vacio', 'vacio', 'vacio']

  it('es una imagen con el resumen en palabras', () => {
    render(<Trentera variante="dia" huevos={huevos} />)
    expect(screen.getByRole('img', { name: '4 de 9 rutinas enviadas, 1 con aviso, 1 a medias' })).toBeInTheDocument()
  })

  it('dibuja un huevo por rutina y ningún hueco de más', () => {
    const { container } = render(<Trentera variante="dia" huevos={huevos} />)
    expect(huevosDibujados(container, 'enviado')).toBe(3)
    expect(huevosDibujados(container, 'alerta')).toBe(1)
    expect(huevosDibujados(container, 'borrador')).toBe(1)
    expect(huevosDibujados(container, 'vacio')).toBe(4)
    expect(container.querySelectorAll('svg[role="img"] g[data-estado]')).toHaveLength(huevos.length)
  })

  it('usa 6 columnas y solo los renglones que hacen falta; con 5 o menos, una fila de 5', () => {
    const lugares = (cuantos: number) => {
      const { container, unmount } = render(<Trentera variante="dia" huevos={Array.from({ length: cuantos }, () => 'vacio' as const)} />)
      const puntos = [...container.querySelectorAll('g[data-estado]')].map((g) => g.getAttribute('transform')!.match(/translate\((\d+) (\d+)\)/)!)
      unmount()
      return { columnas: new Set(puntos.map((p) => p[1])).size, renglones: new Set(puntos.map((p) => p[2])).size }
    }
    expect(lugares(5)).toEqual({ columnas: 5, renglones: 1 })
    expect(lugares(6)).toEqual({ columnas: 6, renglones: 1 })
    expect(lugares(9)).toEqual({ columnas: 6, renglones: 2 })
    expect(lugares(30)).toEqual({ columnas: 6, renglones: 5 })
  })

  it('lo guardado en el celular se cuenta como «por enviar», no como enviado', () => {
    const dia: EstadoHuevoDia[] = ['enviado', 'por_enviar', 'por_enviar', 'vacio']
    expect(contarDia(dia)).toMatchObject({ enviadas: 1, porEnviar: 2, pendientes: 1 })
    render(<Trentera variante="dia" huevos={dia} />)
    expect(screen.getByRole('img', { name: '1 de 4 rutinas enviadas, 2 por enviar' })).toBeInTheDocument()
    expect(trenteraLlena(['enviado', 'por_enviar'])).toBe(false)
  })

  it('cuenta los estados', () => {
    expect(contarDia(huevos)).toEqual({ total: 9, enviadas: 4, alertas: 1, borradores: 1, porEnviar: 0, conError: 0, pendientes: 4 })
    expect(resumenDia(['vacio'])).toBe('0 de 1 rutina enviada')
    expect(resumenDia([])).toBe('Sin rutinas para hoy')
  })

  it('debajo dice con palabras lo que hay, sin mencionar lo que no hay', () => {
    render(<Trentera variante="dia" huevos={huevos} />)
    expect(screen.getByText('4 enviadas, 1 a medias y 4 por hacer')).toBeInTheDocument()
  })

  it('cada estado tiene un dibujo distinto, no solo otro color', () => {
    const estados: EstadoHuevoDia[] = ['vacio', 'borrador', 'por_enviar', 'con_error', 'enviado', 'alerta']
    const { container } = render(<Trentera variante="dia" huevos={estados} />)
    const formas = [...container.querySelectorAll('g[data-estado]')].map((g) =>
      [...g.querySelectorAll('path')].map((p) => p.getAttribute('d')).join('|'),
    )
    expect(new Set(formas).size).toBe(estados.length)
  })

  it('sin rutinas no dibuja una charola vacía', () => {
    render(<Trentera variante="dia" huevos={[]} />)
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(screen.getByText('Sin rutinas para hoy')).toBeInTheDocument()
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
      screen.getByRole('img', { name: 'Últimos 30 días: 20 completos, 5 a medias, 3 sin capturar, 2 sin dato' }),
    ).toBeInTheDocument()
    expect(huevosDibujados(container, 'faltante')).toBe(3)
    expect(screen.getByText('Últimos 30 días: 20 completos, 5 a medias, 3 sin capturar y 2 sin dato')).toBeInTheDocument()
    expect(screen.queryByText('¡Trentera llena!')).not.toBeInTheDocument()
  })

  it('marca el huevo de hoy y lo dice', () => {
    const dias: EstadoDiaMes[] = Array.from({ length: 30 }, (_, i) => (i < 29 ? 'completo' : 'parcial'))
    const { container, rerender } = render(<Trentera variante="mes" dias={dias} hoy />)
    expect(container.querySelectorAll('g[data-hoy]')).toHaveLength(1)
    expect(container.querySelector('g[data-hoy]')).toHaveAttribute('data-estado', 'parcial')
    expect(screen.getByRole('img', { name: /1 a medias.*El último es hoy$/ })).toBeInTheDocument()
    expect(screen.getByText('Últimos 30 días: 29 completos y 1 a medias. El del aro es hoy.')).toBeInTheDocument()
    rerender(<Trentera variante="mes" dias={dias} />)
    expect(container.querySelector('g[data-hoy]')).toBeNull()
  })
})
