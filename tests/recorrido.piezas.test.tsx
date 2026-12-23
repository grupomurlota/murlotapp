import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'
import { vi } from 'vitest'
import { colocar, SEPARACION, type Colocacion } from '../src/features/recorrido/colocar'
import { Resaltado } from '../src/features/recorrido/Resaltado'
import { TarjetaPaso } from '../src/features/recorrido/TarjetaPaso'

/* Piezas del recorrido: solo dibujan lo que reciben. Datos INVENTADOS. */

const TITULO = 'Esta es tu trentera'
const TEXTO = 'Cada hueco es una rutina de hoy.'

function pintarTarjeta(otras: Partial<ComponentProps<typeof TarjetaPaso>> = {}) {
  const acciones = { alSeguir: vi.fn(), alVolver: vi.fn(), alSaltar: vi.fn() }
  render(
    <TarjetaPaso
      titulo={TITULO}
      texto={TEXTO}
      numero={2}
      total={4}
      tamano="captura"
      principal
      lugar="abajo"
      altoMaximo={464}
      {...acciones}
      {...otras}
    />,
  )
  return { ...acciones, dialogo: screen.getByRole('dialog') }
}

describe('TarjetaPaso', () => {
  it('trae, en orden, el avance, «Paso 2 de 4», el título, el texto y sus botones', async () => {
    const user = userEvent.setup()
    const { dialogo, alSeguir, alVolver, alSaltar } = pintarTarjeta()
    const huevos = [...dialogo.querySelectorAll('[data-huevo]')]
    expect(huevos.map((h) => h.getAttribute('data-huevo'))).toEqual(['enviado', 'enviado', 'vacio', 'vacio'])
    for (const huevo of huevos) expect(huevo).toHaveAttribute('aria-hidden', 'true')
    expect(dialogo).toHaveTextContent(
      new RegExp(`^Paso 2 de 4\\s*${TITULO}\\s*${TEXTO}\\s*Siguiente\\s*Atrás\\s*Saltar recorrido$`),
    )
    expect(huevos[3].compareDocumentPosition(screen.getByText('Paso 2 de 4'))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
    expect(within(dialogo).getByRole('heading', { level: 2, name: TITULO })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    expect(alSeguir).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: 'Atrás' }))
    expect(alVolver).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: 'Saltar recorrido' }))
    expect(alSaltar).toHaveBeenCalledTimes(1)
    expect(alSeguir).toHaveBeenCalledTimes(1)
  })

  it('el primer paso no lleva Atrás; el último dice Terminar y no lleva Saltar', () => {
    const nombres = () => screen.getAllByRole('button').map((b) => b.textContent)
    const acciones = { alSeguir: vi.fn(), alVolver: vi.fn(), alSaltar: vi.fn() }
    const comunes = {
      ...acciones,
      titulo: TITULO,
      texto: TEXTO,
      total: 4,
      tamano: 'normal',
      principal: true,
      lugar: 'abajo',
      altoMaximo: 464,
    } as const
    const { rerender } = render(<TarjetaPaso {...comunes} numero={1} />)
    expect(nombres()).toEqual(['Siguiente', 'Saltar recorrido'])

    rerender(<TarjetaPaso {...comunes} numero={4} />)
    expect(nombres()).toEqual(['Terminar', 'Atrás'])
    fireEvent.click(screen.getByRole('button', { name: 'Terminar' }))
    expect(acciones.alSeguir).toHaveBeenCalledTimes(1)
  })

  it('es un diálogo que se llama como el título y se describe con «Paso 2 de 4» y el texto', () => {
    const { dialogo } = pintarTarjeta()
    expect(dialogo).toHaveAttribute('aria-modal', 'true')
    expect(dialogo).toHaveAccessibleName(TITULO)
    expect(dialogo).toHaveAccessibleDescription(`Paso 2 de 4 ${TEXTO}`)
    dialogo.focus()
    expect(dialogo).toHaveFocus()
  })

  it('con principal en falso, el botón de seguir no es amarillo', () => {
    const { dialogo } = pintarTarjeta({ principal: false })
    expect(screen.getByRole('button', { name: 'Siguiente' })).toBeInTheDocument()
    expect(dialogo.querySelector('.bg-yema')).toBeNull()
  })

  it('con principal, solo el botón de seguir es amarillo', () => {
    const { dialogo } = pintarTarjeta()
    expect([...dialogo.querySelectorAll('.bg-yema')]).toEqual([screen.getByRole('button', { name: 'Siguiente' })])
  })

  it('dice dónde va y cuánto puede medir', () => {
    const { dialogo } = pintarTarjeta({ lugar: 'arriba', altoMaximo: 357 })
    expect(dialogo).toHaveAttribute('data-lugar', 'arriba')
    expect(dialogo.style.maxHeight).toBe('357px')
  })

  it('el dibujo de la foto no se lee', () => {
    const { dialogo } = pintarTarjeta({ dibujo: 'foto' })
    const dibujo = screen.getByRole('heading', { name: TITULO }).nextElementSibling
    expect(dibujo?.tagName.toLowerCase()).toBe('svg')
    expect(dibujo).toHaveAttribute('aria-hidden', 'true')
    expect(dibujo).toHaveTextContent('')
    expect(dialogo).toHaveAccessibleDescription(`Paso 2 de 4 ${TEXTO}`)
  })
})

describe('Resaltado', () => {
  const rect = { top: 137, bottom: 252, left: 16, right: 344, width: 328, height: 115, x: 16, y: 137 } as DOMRect

  function pintarVelo(suRect: DOMRect | null, ancla: string | null = 'hoy-trentera') {
    const alTocarHueco = vi.fn()
    const { container } = render(<Resaltado ancla={ancla} rect={suRect} alTocarHueco={alTocarHueco} />)
    const raiz = container.querySelector<HTMLElement>('[data-resalta]')!
    return { alTocarHueco, raiz, hueco: raiz.querySelector<HTMLElement>('[data-hueco]') }
  }

  it('el hueco lleva su marco y mide lo mismo que lo señalado', () => {
    const { raiz, hueco } = pintarVelo(rect)
    expect(raiz).toHaveAttribute('data-resalta', 'hoy-trentera')
    expect(raiz).toHaveAttribute('aria-hidden', 'true')
    expect(hueco).toHaveStyle({ top: '137px', left: '16px', width: '328px', height: '115px' })
    expect(hueco).toHaveClass('fixed', 'outline-3', 'outline-costal')
  })

  it('tocar el hueco avisa; tocar el velo no hace nada', () => {
    const { raiz, hueco, alTocarHueco } = pintarVelo(rect)
    const franjas = [...raiz.children].filter((hijo) => hijo !== hueco)
    expect(franjas).toHaveLength(4)
    for (const franja of franjas) fireEvent.click(franja)
    expect(alTocarHueco).not.toHaveBeenCalled()
    fireEvent.click(hueco!)
    expect(alTocarHueco).toHaveBeenCalledTimes(1)
  })

  it('sin nada que señalar hay un solo velo y ningún hueco', () => {
    const { raiz, hueco, alTocarHueco } = pintarVelo(null, null)
    expect(raiz).toHaveAttribute('data-resalta', '')
    expect(hueco).toBeNull()
    expect(raiz.children).toHaveLength(1)
    fireEvent.click(raiz.children[0])
    expect(alTocarHueco).not.toHaveBeenCalled()
  })
})

describe('colocar', () => {
  const CASOS: [Parameters<typeof colocar>[0], Partial<Colocacion>][] = [
    // 360 × 740, hueco de 137 a 252, tarjeta de 316
    [
      { rect: { top: 137, bottom: 252 }, altoVentana: 740, altoTarjeta: 316, yaMovida: false },
      { lugar: 'abajo', altoMaximo: 464, mover: false, conHueco: true },
    ],
    // 360 × 640 con la barra del navegador (560 a la vista): hay que mover
    [{ rect: { top: 137, bottom: 252 }, altoVentana: 560, altoTarjeta: 316, yaMovida: false }, { mover: true }],
    // …y ya movida bajo la barra, cabe abajo
    [
      { rect: { top: 64, bottom: 179 }, altoVentana: 560, altoTarjeta: 316, yaMovida: true },
      { lugar: 'abajo', altoMaximo: 357, conHueco: true },
    ],
    // 320 × 568 con letras en más renglones: se limita el alto y no tapa lo señalado
    [
      { rect: { top: 64, bottom: 179 }, altoVentana: 568, altoTarjeta: 370, yaMovida: true },
      { lugar: 'abajo', altoMaximo: 365, conHueco: true },
    ],
    // acostado, 640 × 360: no queda lugar, sale al centro sin hueco
    [
      { rect: { top: 0, bottom: 180 }, altoVentana: 360, altoTarjeta: 316, yaMovida: true },
      { lugar: 'centro', altoMaximo: 336, conHueco: false },
    ],
    // lo señalado está en la barra de abajo
    [
      { rect: { top: 676, bottom: 740 }, altoVentana: 740, altoTarjeta: 316, yaMovida: false },
      { lugar: 'arriba', altoMaximo: 652, conHueco: true },
    ],
    [
      { rect: null, altoVentana: 640, altoTarjeta: 316, yaMovida: false },
      { lugar: 'centro', altoMaximo: 616, conHueco: false },
    ],
  ]

  it.each(CASOS)('colocar(%o) responde %o', (entrada, salida) => {
    expect(colocar(entrada)).toMatchObject(salida)
  })

  it('una vez movida, ya no pide mover otra vez', () => {
    for (const [entrada] of CASOS) expect(colocar({ ...entrada, yaMovida: true }).mover).toBe(false)
  })

  it('si no cabe, la tarjeta nunca tapa lo señalado', () => {
    const lados = new Set<string>()
    for (const [entrada] of CASOS) {
      const { lugar, altoMaximo, mover, conHueco } = colocar(entrada)
      if (!entrada.rect || mover || !conHueco) continue
      lados.add(lugar)
      if (lugar === 'abajo') {
        const arribaDeLaTarjeta = entrada.altoVentana - SEPARACION - altoMaximo
        expect(arribaDeLaTarjeta - entrada.rect.bottom).toBeGreaterThanOrEqual(SEPARACION)
      } else {
        const abajoDeLaTarjeta = SEPARACION + altoMaximo
        expect(entrada.rect.top - abajoDeLaTarjeta).toBeGreaterThanOrEqual(SEPARACION)
      }
    }
    expect([...lados].sort()).toEqual(['abajo', 'arriba'])
  })
})
