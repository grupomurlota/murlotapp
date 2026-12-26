import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ALTO_RENGLON, ampliarZona, ANCHO_ZONA, PAIS, posicionCentro, RADIO } from '../src/features/mando/geografia'
import { MapaRed } from '../src/features/mando/MapaRed'
import type { Alerta, CentroRed, ResumenCentro } from '../src/features/mando/useDatosMando'
import semilla from '../supabase/seed/seed.sql?raw'

/* Mapa de la red (RF-MAN-01). Los centros y sus lugares son los supuestos de la semilla; lo demás es INVENTADO. */
const centro = (codigo: string, nombre: string, estado: string | null, municipio: string | null): CentroRed => ({ id: codigo, codigo, nombre, activo: true, estado, municipio })
const CDMX = centro('CDMX', 'CDMX', 'Ciudad de México', 'Tlalpan')
const VER = centro('VER', 'Veranda', 'Veracruz', 'Xalapa')
const VCZ = centro('VCZ', 'Veracruz', 'Veracruz', 'Veracruz')
const TET = centro('TET', 'Tetela', 'Puebla', 'Tetela de Ocampo')
const COL = centro('COL', 'Colmena', 'Puebla', 'Zacatlán')
const CINCO = [CDMX, VER, VCZ, TET, COL]

const dia = (fecha: string) => ({ fecha, faltantes: 0 })
const resumen = (c: CentroRed, severidades: Alerta['severidad'][] = []) =>
  ({ centro: c, veRutinas: true, arranque: '2026-01-01', dias: [dia('2026-03-01'), dia('2026-03-02')], alertasAbiertas: severidades.map((severidad) => ({ severidad })) }) as unknown as ResumenCentro

function Destino() {
  const { pathname, search } = useLocation()
  return <p>Estás en {pathname + search}</p>
}

function abrir(centros: ResumenCentro[], sinUsar: CentroRed[] = []) {
  const router = createMemoryRouter([
    { path: '/', element: <MapaRed datos={{ centros, sinUsar }} /> },
    { path: '*', element: <Destino /> },
  ])
  render(<RouterProvider router={router} />)
  return userEvent.setup()
}
const punto = (codigo: string) => document.querySelector(`[data-punto="${codigo}"]`)!

afterEach(() => vi.unstubAllGlobals())

describe('dónde va cada centro', () => {
  it('reconoce todos los municipios de la semilla', () => {
    const lugares = [...semilla.matchAll(/^\s+\('\w+',\s+'[^']+',\s+'([^']+)',\s+'([^']+)',\s+'America/gm)]
    expect(lugares).toHaveLength(5)
    for (const [, estado, municipio] of lugares) expect(posicionCentro({ estado, municipio })).toMatchObject({ soloEstado: false })
  })

  it('no le importan acentos, mayúsculas ni espacios', () => {
    expect(posicionCentro({ estado: ' cdmx ', municipio: 'TLALPAN' })).toEqual(posicionCentro(CDMX))
    expect(posicionCentro({ estado: 'puebla', municipio: 'zacatlan' })).toEqual(posicionCentro(COL))
  })

  it('con un municipio desconocido usa el centro del estado; sin estado conocido, nada', () => {
    expect(posicionCentro({ estado: 'Yucatán', municipio: 'Inventado' })).toMatchObject({ soloEstado: true })
    for (const estado of [null, undefined, '', 'Atlántida', 'constructor']) expect(posicionCentro({ estado, municipio: 'Xalapa' })).toBeNull()
  })
})

describe('el dibujo', () => {
  const lugar = (c: CentroRed) => posicionCentro(c)!.lonLat
  const casos = {
    'los cinco centros': CINCO.map(lugar),
    'uno solo': [lugar(VER)],
    'tres en el mismo lugar': [lugar(VER), lugar(VER), lugar(VER)],
    'uno muy lejos': [...CINCO.map(lugar), posicionCentro({ estado: 'Baja California' })!.lonLat],
  }

  it.each(Object.entries(casos))('%s: puntos y nombres dentro del recuadro, sin encimarse', (_caso, posiciones) => {
    const zona = ampliarZona(posiciones)!
    expect(zona.renglones.map((r) => r.indice).sort()).toEqual(posiciones.map((_, i) => i))
    zona.renglones.forEach(({ punto: a, fin }, i) => {
      expect(a.x).toBeGreaterThanOrEqual(RADIO)
      expect(a.x).toBeLessThanOrEqual(ANCHO_ZONA - RADIO)
      expect(a.y).toBeGreaterThanOrEqual(RADIO)
      expect(a.y).toBeLessThanOrEqual(zona.alto - RADIO)
      for (const { punto: b, fin: otro } of zona.renglones.slice(i + 1)) {
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(RADIO * 2)
        expect(otro.y - fin.y).toBeGreaterThanOrEqual(ALTO_RENGLON - 0.01)
      }
    })
    const { recuadro } = zona
    expect(recuadro.x).toBeGreaterThan(0)
    expect(recuadro.y).toBeGreaterThan(0)
    expect(recuadro.x + recuadro.ancho).toBeLessThan(PAIS.ancho)
    expect(recuadro.y + recuadro.alto).toBeLessThan(PAIS.alto)
  })

  it('sin posiciones no hay recuadro', () => {
    expect(ampliarZona([])).toBeNull()
  })
})

describe('MapaRed', () => {
  it('cada centro lleva su nombre, la palabra del semáforo y el enlace a sus indicadores', () => {
    abrir([resumen(CDMX), resumen(VER, ['critica', 'aviso'])], [VCZ, TET, COL])
    const mapa = screen.getByRole('region', { name: 'Mapa de la red' })
    expect(within(mapa).getAllByRole('listitem')).toHaveLength(5)
    expect(within(mapa).getAllByRole('link')).toHaveLength(2)
    expect(within(mapa).getByRole('link', { name: /Veranda.*Crítico.*Ver indicadores/ })).toHaveAttribute('href', '/mando/indicadores?centro=VER')
    expect(within(mapa).getByRole('link', { name: /CDMX.*Al día.*Ver indicadores/ })).toHaveAttribute('href', '/mando/indicadores?centro=CDMX')
    // Los que no usan la app no tienen indicadores: van con su palabra, sin enlace.
    expect(within(mapa).getAllByText('Por arrancar')).toHaveLength(3)
    expect(within(mapa).getByText('1 crítico, 1 al día, 3 por arrancar')).toBeInTheDocument()
    // El dibujo no repite nada al lector de pantalla ni al teclado.
    for (const svg of mapa.querySelectorAll('svg:not(svg svg)')) expect(svg).toHaveAttribute('aria-hidden', 'true')
    expect(mapa.querySelectorAll('svg a, svg [tabindex]')).toHaveLength(0)
  })

  it('tocar el punto lleva a sus indicadores; el de un centro sin usar no lleva a nada', async () => {
    const user = abrir([resumen(VER)], [TET])
    await user.click(punto('TET'))
    expect(screen.getByRole('region', { name: 'Mapa de la red' })).toBeInTheDocument()
    await user.click(punto('VER'))
    expect(screen.getByText('Estás en /mando/indicadores?centro=VER')).toBeInTheDocument()
  })

  it('con el teclado se llega por el nombre', async () => {
    const user = abrir([resumen(VER)])
    screen.getByRole('link', { name: /Veranda/ }).focus()
    await user.keyboard('{Enter}')
    expect(screen.getByText('Estás en /mando/indicadores?centro=VER')).toBeInTheDocument()
  })

  it('un centro sin posición no rompe el mapa y se dice debajo', () => {
    abrir([resumen(VER), resumen(centro('P1', 'Prueba', null, null)), resumen(centro('P2', 'Demo', 'Yucatán', 'Inventado'))])
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    expect(screen.getByText('Sin lugar en el mapa, porque falta su estado o no se reconoce: Prueba.')).toBeInTheDocument()
    expect(screen.getByText('Al centro de su estado, porque no se reconoce su municipio: Demo.')).toBeInTheDocument()
  })

  it('si ninguno tiene posición, no dibuja nada y lo dice', () => {
    abrir([resumen(centro('P1', 'Prueba', null, null))])
    expect(document.querySelector('[data-punto]')).toBeNull()
    expect(screen.getByText(/^Sin lugar en el mapa/)).toBeInTheDocument()
  })

  it('en celular empieza plegado, con el resumen a la vista; en computadora, abierto', () => {
    const ancha = vi.fn(() => ({ matches: true }))
    vi.stubGlobal('matchMedia', ancha)
    abrir([resumen(VER, ['critica'])])
    expect(document.querySelector('details')).toHaveAttribute('open')
    cleanup()
    ancha.mockReturnValue({ matches: false })
    abrir([resumen(VER, ['critica'])])
    expect(document.querySelector('details')).not.toHaveAttribute('open')
    expect(screen.getByText('1 crítico')).toBeVisible()
  })
})
