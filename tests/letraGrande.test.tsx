import { render, screen, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { Boton } from '../src/components/Boton'
import { CampoNumero } from '../src/components/CampoNumero'
import { PasoCaptura } from '../src/components/PasoCaptura'
import { BarraInferior } from '../src/features/centros/BarraInferior'
import { crearClienteFalso, crearSesionFalsa, membresia } from './apoyo/clienteFalso'
import { montarApp } from './apoyo/montar'

/*
 * Con letra grande (115 a 200 %) o pantalla angosta nada importante se corta ni se sale de la pantalla.
 * jsdom no mide: aquí se cuida la estructura que lo logra (qué puede encogerse y qué no). Las medidas
 * reales se tomaron en un navegador a 240, 320 y 360 px. Datos INVENTADOS.
 */

const clases = (e: Element | null | undefined) => (e?.getAttribute('class') ?? '').split(/\s+/)

describe('CampoNumero con letra grande', () => {
  const montar = (valor: string, unidad = 'piezas') =>
    render(<CampoNumero id="n" etiqueta="Primera incubable" unidad={unidad} valor={valor} onCambio={() => undefined} />)

  it('el cuadro guarda lugar para todas las cifras del número (y para tres mientras está vacío)', () => {
    const { unmount } = montar('')
    expect(screen.getByRole('textbox', { name: /Primera incubable/ }).style.getPropertyValue('--cifras')).toBe('3')
    unmount()
    montar('12,500')
    const cuadro = screen.getByRole('textbox', { name: /Primera incubable/ })
    expect(cuadro.style.getPropertyValue('--cifras')).toBe('6')
    // El ancho mínimo sale de las cifras, no de lo que sobre junto a los botones.
    expect(clases(cuadro).some((c) => c.startsWith('min-w-[') && c.includes('var(--cifras)') && c.includes('1ch'))).toBe(true)
    expect(clases(cuadro)).not.toContain('min-w-0')
  })

  it('los botones − y + miden 60 px fijos: no crecen con la letra ni le quitan lugar al número', () => {
    montar('388')
    const restar = screen.getByRole('button', { name: 'Restar 1 a Primera incubable' })
    const sumar = screen.getByRole('button', { name: 'Sumar 1 a Primera incubable' })
    const caja = restar.parentElement!
    expect(sumar.parentElement).toBe(caja)
    expect(clases(caja)).toContain('grid-cols-[60px_minmax(0,1fr)_60px]')
    for (const boton of [restar, sumar]) expect(clases(boton).some((c) => /^w-\d/.test(c))).toBe(false)
  })

  it('la unidad baja de renglón antes que recortar el número', () => {
    montar('388')
    const cuadro = screen.getByRole('textbox', { name: /Primera incubable/ })
    const unidad = screen.getByText('piezas')
    expect(unidad.parentElement).toBe(cuadro.parentElement)
    expect(clases(cuadro.parentElement)).toEqual(expect.arrayContaining(['flex', 'flex-wrap', '@container', 'min-w-0']))
    expect(clases(unidad)).toContain('shrink-0')
    // Sigue ligada al campo para el lector de pantalla.
    expect(cuadro).toHaveAccessibleDescription('piezas')
  })
})

describe('Pie de la captura con letra grande', () => {
  it('Atrás y el botón principal se apilan cuando no caben; el texto no se sale de su botón', () => {
    const { container } = render(
      <PasoCaptura numero={2} total={7} titulo="Mortalidad" onAtras={() => undefined} accion={<Boton type="submit">Siguiente</Boton>}>
        <p>Campos</p>
      </PasoCaptura>,
    )
    const pie = container.querySelector<HTMLElement>('[data-pie-captura]')!
    const atras = within(pie).getByRole('button', { name: 'Atrás' })
    const principal = within(pie).getByRole('button', { name: 'Siguiente' })
    const fila = atras.parentElement!
    expect(clases(fila)).toEqual(expect.arrayContaining(['flex', 'flex-wrap']))
    // El principal pide el ancho de sus palabras completas: si no lo hay junto a Atrás, baja de renglón.
    const lugar = principal.parentElement!
    expect(lugar.parentElement).toBe(fila)
    expect(clases(lugar)).toEqual(expect.arrayContaining(['grow', 'basis-[min-content]', 'min-w-0']))
    expect(clases(lugar)).not.toContain('flex-1')
    // Atrás va primero y no se encoge.
    expect(atras.compareDocumentPosition(principal) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(clases(atras)).toContain('shrink-0')
  })
})

describe('Barra inferior con letra grande', () => {
  it('las cinco secciones caben siempre: columnas de 48 px o más y nombres que bajan de renglón en lugar de salirse', () => {
    const router = createMemoryRouter([{ path: '/centros/hoy', element: <BarraInferior />, handle: { titulo: 'Hoy' } }], {
      initialEntries: ['/centros/hoy'],
    })
    render(<RouterProvider router={router} />)
    const barra = screen.getByRole('navigation', { name: 'Secciones de Centros' })
    const enlaces = within(barra).getAllByRole('link')
    expect(enlaces.map((e) => e.textContent)).toEqual(['Hoy', 'Capturar', 'Parvadas', 'Inventario', 'Más'])
    // Cinco columnas que caben siempre. El mínimo va en pixeles: en rem crecía con la letra y «Más»
    // quedaba fuera de la pantalla.
    expect(clases(barra.querySelector('ul'))).toEqual(expect.arrayContaining(['grid', `grid-cols-[repeat(${enlaces.length},minmax(48px,auto))]`]))
    for (const enlace of enlaces) {
      const columna = enlace.closest('li')!
      expect(clases(columna)).toContain('min-w-0')
      expect(clases(columna).some((c) => /^min-w-[1-9[]/.test(c))).toBe(false)
      expect(clases(enlace)).toEqual(expect.arrayContaining(['min-w-0', 'min-h-16']))
      const nombre = enlace.querySelector('span')!
      expect(clases(nombre)).toEqual(expect.arrayContaining(['max-w-full', 'wrap-anywhere']))
      expect(clases(nombre)).not.toContain('truncate')
    }
  })
})

describe('Barra del Mando en el celular con letra grande', () => {
  it('el botón del menú no se encoge ni se sale: el nombre de la app es lo que se recorta', async () => {
    montarApp(
      crearClienteFalso({
        sesion: crearSesionFalsa(),
        tablas: {
          membresias: [membresia('direccion', null)],
          centros: [{ id: '00000000-0000-4000-8000-0000000000a1', codigo: 'VER', nombre: 'Prueba Uno', activo: true }],
        },
      }).comoSupabase,
      '/mando/alertas',
    )
    const boton = await screen.findByRole('button', { name: 'Menú' })
    expect(clases(boton)).toEqual(expect.arrayContaining(['shrink-0', 'min-h-12']))
    const fila = boton.parentElement!
    // La barra puede crecer hacia abajo, no tiene alto fijo.
    expect(clases(fila)).toContain('min-h-14')
    expect(clases(fila)).not.toContain('h-14')
    const nombre = within(fila).getByText('MurlotApp')
    expect(clases(nombre)).toEqual(expect.arrayContaining(['min-w-0', 'flex-1', 'truncate']))
    expect(clases(within(fila).getByRole('img', { name: 'Grupo Murlota' }))).toContain('shrink-0')
  })
})
