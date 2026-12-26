import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { AvisosHoy, type AvisoHoy } from '../src/features/centros/AvisosHoy'
import { ORDEN_AVISOS, type IdAviso } from '../src/features/centros/ordenAvisos'

/* Los avisos de Hoy: pocos a la vista y lo grave primero. Datos INVENTADOS. */

const aviso = (id: IdAviso, datos: Partial<AvisoHoy> = {}): AvisoHoy => ({
  id,
  icono: 'informacion',
  tono: 'normal',
  titulo: `Aviso de ${id}`,
  a: `/centros/${id}`,
  textoAccion: 'Ver',
  ...datos,
})

const montar = (avisos: AvisoHoy[]) =>
  render(
    <MemoryRouter>
      <AvisosHoy avisos={avisos} />
    </MemoryRouter>,
  )

const destinos = () => screen.getAllByRole('link').map((e) => e.getAttribute('href')?.replace('/centros/', ''))
const clases = (e: Element | null | undefined) => (e?.getAttribute('class') ?? '').split(/\s+/)

describe('Avisos de Hoy', () => {
  it('sin avisos no pinta nada', () => {
    expect(montar([]).container).toBeEmptyDOMElement()
  })

  it('van siempre en el mismo orden, sin importar cómo lleguen', () => {
    montar([aviso('informe'), aviso('vacunas'), aviso('incubacion')])
    expect(destinos()).toEqual(['vacunas', 'incubacion', 'informe'])
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('con cinco se ven tres, el de error primero; los demás salen al pedirlos', async () => {
    const cinco = ORDEN_AVISOS.slice(0, 5).map((id) => aviso(id, id === 'conteo' ? { tono: 'error' } : {}))
    montar(cinco)
    expect(destinos()).toEqual(['conteo', 'vacunas', 'incubacion'])
    const boton = screen.getByRole('button', { name: 'Ver 2 avisos más' })
    expect(boton).toHaveAttribute('aria-expanded', 'false')
    const user = userEvent.setup()
    await user.click(boton)
    expect(destinos()).toEqual(['conteo', 'vacunas', 'incubacion', 'informe', 'dias_anteriores'])
    await user.click(screen.getByRole('button', { name: 'Ver menos avisos' }))
    expect(destinos()).toHaveLength(3)
  })

  it('con cuatro, el que falta se dice en singular', () => {
    montar(ORDEN_AVISOS.slice(0, 4).map((id) => aviso(id)))
    expect(screen.getByRole('button', { name: 'Ver 1 aviso más' })).toBeInTheDocument()
  })

  it('ninguno es amarillo y cada uno es un renglón de la lista con su detalle y su acción', () => {
    montar([aviso('vacunas', { titulo: '1 vacuna vencida', detalle: '1 vacuna toca hoy', textoAccion: 'Registrar', tono: 'error' })])
    const lista = within(screen.getByRole('region', { name: 'Avisos' }))
    expect(lista.getAllByRole('listitem')).toHaveLength(1)
    expect(lista.getByRole('link')).toHaveTextContent('1 vacuna vencida1 vacuna toca hoyRegistrar')
    expect(document.querySelector('.bg-yema')).toBeNull()
  })

  // jsdom no mide: se cuida la estructura que deja crecer y bajar de renglón al texto.
  it('con letra al doble nada se corta: el texto baja de renglón y el botón crece desde 48 px', () => {
    montar(ORDEN_AVISOS.map((id) => aviso(id)))
    for (const enlace of screen.getAllByRole('link')) {
      expect(clases(enlace)).toEqual(expect.arrayContaining(['flex', 'flex-wrap', 'min-h-16']))
    }
    const boton = screen.getByRole('button', { name: 'Ver 4 avisos más' })
    expect(clases(boton)).toContain('min-h-12')
    for (const e of [boton, ...screen.getAllByRole('link')]) {
      expect(clases(e).some((c) => /^(h-\d|truncate|whitespace-nowrap|line-clamp)/.test(c))).toBe(false)
    }
  })
})
