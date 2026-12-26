import { useState } from 'react'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, Link, Outlet, RouterProvider, type RouteObject } from 'react-router'
import { MarcoAcceso } from '../src/features/acceso/MarcoAcceso'
import { BarraInferior } from '../src/features/centros/BarraInferior'
import { nombreCentro } from '../src/lib/nombreCentro'
import { ContextoPantalla, usePantalla, type DatosPantalla } from '../src/lib/usePantalla'
import { useRegreso } from '../src/lib/useRegreso'
import { useManejoRuta } from '../src/lib/useTituloRuta'
import { Raiz } from '../src/Raiz'
import { rutas } from '../src/router'
import { crearClienteFalso, crearSesionFalsa, membresia } from './apoyo/clienteFalso'
import { montarApp } from './apoyo/montar'

/* El marco de la app: títulos, flecha para volver, barras y menú del Mando. Datos INVENTADOS. */

const CENTRO_A = '00000000-0000-4000-8000-0000000000a1'
const CENTRO_B = '00000000-0000-4000-8000-0000000000b2'
const centros = [
  { id: CENTRO_A, codigo: 'VER', nombre: 'Prueba Uno', activo: true },
  { id: CENTRO_B, codigo: 'CDMX', nombre: 'CIIDENNA Prueba Dos', activo: true },
]

function abrir(ruta: string, membresias = [membresia('responsable_centro', CENTRO_A)]) {
  return montarApp(crearClienteFalso({ sesion: crearSesionFalsa(), tablas: { membresias, centros } }).comoSupabase, ruta)
}

describe('nombreCentro', () => {
  it('antepone CIIDENNA sin repetirlo', () => {
    expect(nombreCentro('Veranda')).toBe('CIIDENNA Veranda')
    expect(nombreCentro(' CIIDENNA Veranda ')).toBe('CIIDENNA Veranda')
    expect(nombreCentro('Centro Prueba')).toBe('Centro Prueba')
  })
})

describe('Marco de Centros', () => {
  it('en una sección: sello, centro, un solo h1 y la barra de abajo', async () => {
    abrir('/centros/mas')
    expect(await screen.findByRole('heading', { level: 1, name: 'Más' })).toBeInTheDocument()
    const barra = screen.getByRole('banner')
    expect(within(barra).getByRole('img', { name: 'Grupo Murlota' })).toBeInTheDocument()
    expect(barra).toHaveTextContent('CIIDENNA Prueba Uno')
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.queryByRole('link', { name: /^Volver a/ })).toBeNull()
    expect(screen.getByRole('link', { name: 'Más', current: 'page' })).toBeInTheDocument()
  })

  it('en una pantalla interior: flecha y título en la barra, con su sección marcada', async () => {
    abrir('/centros/vacunas')
    const titulo = await screen.findByRole('heading', { level: 1, name: 'Vacunas' })
    const barra = screen.getByRole('banner')
    expect(barra).toContainElement(titulo)
    expect(within(barra).getByRole('link', { name: 'Volver a Más' })).toHaveAttribute('href', '/centros/mas')
    expect(within(barra).queryByRole('img', { name: 'Grupo Murlota' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Más', current: true })).toBeInTheDocument()
  })

  it('las barras no salen en papel', async () => {
    abrir('/centros/mas')
    await screen.findByRole('heading', { level: 1, name: 'Más' })
    for (const barra of [screen.getByRole('banner'), screen.getByRole('navigation', { name: 'Secciones de Centros' })]) expect(barra.closest('.print\\:hidden')).not.toBeNull()
  })

  it('durante una captura no hay barra de abajo', async () => {
    abrir('/centros/capturar/nueva/R-07')
    expect(await screen.findByRole('link', { name: 'Volver a Capturar' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Secciones de Centros' })).toBeNull()
  })

  it('con varios centros se puede cambiar de centro también en una pantalla interior', async () => {
    abrir('/centros/vacunas', [membresia('responsable_centro', CENTRO_A), membresia('responsable_centro', CENTRO_B)])
    const lista = await screen.findByRole('combobox', { name: 'Centro' })
    expect(within(lista).getAllByRole('option').map((o) => o.textContent)).toEqual(['CIIDENNA Prueba Uno', 'CIIDENNA Prueba Dos'])
    expect(screen.getByRole('banner')).toContainElement(lista)
    await userEvent.setup().selectOptions(lista, 'CIIDENNA Prueba Dos')
    expect(lista).toHaveValue(CENTRO_B)
  })
})

describe('Rutas', () => {
  const espacio = (path: string) => {
    const buscar = (lista: RouteObject[]): RouteObject | undefined => {
      for (const r of lista) {
        const r2 = r.path === path ? r : buscar(r.children ?? [])
        if (r2) return r2
      }
    }
    return buscar(rutas)!.children!.filter((r) => r.path && r.path !== '*')
  }

  it('toda pantalla de Centros está en la barra de abajo o tiene a dónde volver', () => {
    const secciones = ['hoy', 'capturar', 'parvadas', 'inventario', 'mas']
    for (const r of espacio('/centros')) {
      expect([r.path, Boolean(r.handle.volver)]).toEqual([r.path, !secciones.includes(r.path!)])
      expect(r.handle.titulo).toBeTruthy()
    }
  })

  it('solo las capturas, el conteo de la bodega agregar un pendiente y registrar una visita quitan la barra de abajo', () => {
    expect(espacio('/centros').filter((r) => r.handle.sinBarra).map((r) => r.path)).toEqual([
      'capturar/nueva/:codigo',
      'capturar/:tareaId',
      'capturas/:capturaId',
      'inventario/conteo',
      'informe/:corte/firmar',
      'pendientes-centro/nuevo',
      'visitas/nueva',
    ])
  })
})

/** Marco mínimo con las mismas piezas que los layouts. */
function MarcoDePrueba() {
  const [pantalla, setPantalla] = useState<DatosPantalla | null>(null)
  const manejo = useManejoRuta()
  const regreso = useRegreso()
  return (
    <ContextoPantalla value={setPantalla}>
      <h1>{pantalla?.titulo ?? manejo.titulo}</h1>
      <p data-testid="estado">{pantalla?.estado ?? 'sin estado'}</p>
      {regreso ? (
        <Link to={regreso.a} onClick={regreso.onClick}>
          Volver a {regreso.nombre}
        </Link>
      ) : null}
      <Outlet />
      <BarraInferior />
    </ContextoPantalla>
  )
}

function Parvada() {
  const [guardado, setGuardado] = useState(false)
  usePantalla({ titulo: 'Reproductoras de prueba', estado: guardado ? 'Guardado' : undefined })
  return <button onClick={() => setGuardado(true)}>Guardar</button>
}

function montarMarco(ruta: string) {
  const router = createMemoryRouter(
    [
      {
        element: <MarcoDePrueba />,
        children: [
          { path: '/centros/hoy', element: null, handle: { titulo: 'Hoy' } },
          { path: '/centros/parvadas', element: null, handle: { titulo: 'Parvadas' } },
          { path: '/centros/parvadas/:id', element: <Parvada />, handle: { titulo: 'Parvada', volver: { a: '/centros/parvadas', nombre: 'Parvadas' } } },
          { path: '/centros/parvadas/:id/editar', element: null, handle: { titulo: 'Editar parvada', volver: { a: '/centros/parvadas/:id', nombre: 'Parvada' } } },
          { path: '/centros/capturar/:id', element: null, handle: { titulo: 'Capturar', volver: { a: '/centros/hoy', nombre: 'Hoy' }, sinBarra: true } },
        ],
      },
    ],
    { initialEntries: [ruta] },
  )
  render(<RouterProvider router={router} />)
  const ir = (a: string | number, opciones?: { replace: boolean }) =>
    act(async () => void (await (typeof a === 'number' ? router.navigate(a) : router.navigate(a, opciones))))
  const volver = (nombre: string) => userEvent.setup().click(screen.getByRole('link', { name: `Volver a ${nombre}` }))
  return { ir, volver, ruta: () => router.state.location.pathname, tipo: () => router.state.historyAction }
}

describe('Flecha para volver', () => {
  it('regresa a la pantalla de donde se llegó, con el historial', async () => {
    const m = montarMarco('/centros/hoy')
    await m.ir('/centros/parvadas/p1')
    await m.volver('Hoy')
    expect(m.ruta()).toBe('/centros/hoy')
    expect(m.tipo()).toBe('POP')
  })

  it('si la app se abrió ahí, va a la pantalla que declara la ruta', async () => {
    const m = montarMarco('/centros/parvadas/p1/editar')
    await m.volver('Parvada')
    expect(m.ruta()).toBe('/centros/parvadas/p1')
    expect(m.tipo()).toBe('PUSH')
  })

  it('no regresa a una pantalla más profunda ni a una captura', async () => {
    const m = montarMarco('/centros/parvadas/p1/editar')
    await m.ir('/centros/parvadas/p1')
    expect(screen.getByRole('link', { name: 'Volver a Parvadas' })).toHaveAttribute('href', '/centros/parvadas')
    await m.ir('/centros/capturar/t1')
    await m.ir('/centros/parvadas/p2')
    await m.volver('Parvadas')
    expect(m.ruta()).toBe('/centros/parvadas')
  })

  it('al avanzar desde una más profunda, recuerda por dónde se había entrado', async () => {
    const m = montarMarco('/centros/hoy')
    await m.ir('/centros/parvadas/p1')
    await m.ir('/centros/parvadas/p1/editar')
    await m.ir('/centros/parvadas/p1')
    await m.volver('Hoy')
    expect(m.ruta()).toBe('/centros/hoy')
  })

  it('recuerda de dónde se llegó después de ir más adentro, volver y reemplazar la ruta', async () => {
    const m = montarMarco('/centros/hoy')
    await m.ir('/centros/parvadas/p1')
    await m.ir('/centros/parvadas/p1/editar')
    await m.ir(-1)
    expect(screen.getByRole('link', { name: 'Volver a Hoy' })).toBeInTheDocument()
    await m.ir('/centros/parvadas/p2', { replace: true })
    await m.volver('Hoy')
    expect(m.ruta()).toBe('/centros/hoy')
  })

  it('si un formulario se reemplaza por la pantalla desde donde se abrió, no regresa a ella misma', async () => {
    const m = montarMarco('/centros/hoy')
    await m.ir('/centros/parvadas/p1')
    await m.ir('/centros/parvadas/p1/editar')
    await m.ir('/centros/parvadas/p1', { replace: true })
    await m.volver('Hoy')
    expect(m.ruta()).toBe('/centros/hoy')
  })
})

describe('Posición al volver', () => {
  let altura = 0
  let crecer = () => {}
  const saltos: number[] = []

  beforeEach(() => {
    saltos.length = 0
    vi.stubGlobal('ResizeObserver', class {
      constructor(aviso: () => void) { crecer = aviso }
      observe() {}
      disconnect() {}
    })
    vi.stubGlobal('scrollY', 0)
    vi.spyOn(window, 'scrollTo').mockImplementation(((_x: number, y: number) => void saltos.push(y)) as typeof window.scrollTo)
    vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockImplementation(() => altura)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  async function bajarSalirYVolver() {
    const router = createMemoryRouter([{ element: <Raiz />, children: [{ path: '/a', element: null }, { path: '/b', element: null }] }], { initialEntries: ['/a'] })
    render(<RouterProvider router={router} />)
    vi.stubGlobal('scrollY', 500)
    act(() => void window.dispatchEvent(new Event('scroll')))
    await act(async () => void (await router.navigate('/b')))
    vi.stubGlobal('scrollY', 0)
    altura = window.innerHeight
    await act(async () => void (await router.navigate(-1)))
    saltos.length = 0
    crecer()
    expect(saltos).toEqual([])
    altura = window.innerHeight + 900
  }

  it('espera a que la lista cargue y regresa al punto donde estaba, una sola vez', async () => {
    await bajarSalirYVolver()
    crecer()
    crecer()
    expect(saltos).toEqual([500])
  })

  it('si la persona ya tocó la pantalla, no la mueve', async () => {
    await bajarSalirYVolver()
    window.dispatchEvent(new Event('touchstart'))
    crecer()
    expect(saltos).toEqual([])
  })
})

describe('usePantalla', () => {
  it('pone el título y el estado, y se quitan al salir', async () => {
    const m = montarMarco('/centros/parvadas/p1')
    expect(screen.getByRole('heading', { level: 1, name: 'Reproductoras de prueba' })).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Guardar' }))
    expect(screen.getByTestId('estado')).toHaveTextContent('Guardado')
    await m.ir('/centros/hoy')
    expect(screen.getByRole('heading', { level: 1, name: 'Hoy' })).toBeInTheDocument()
    expect(screen.getByTestId('estado')).toHaveTextContent('sin estado')
  })
})

describe('Marco del Mando', () => {
  it('pone el título en el contenido y marca en el menú dónde estás', async () => {
    abrir('/mando/alertas', [membresia('direccion', null)])
    expect(await screen.findByRole('heading', { level: 1, name: 'Alertas' })).toBeInTheDocument()
    const menu = screen.getByRole('navigation', { name: 'Secciones del Mando' })
    expect(within(menu).getByRole('link', { name: 'Alertas', current: 'page' })).toBeInTheDocument()
    expect(within(menu).getByRole('link', { name: 'Abasto' })).toBeInTheDocument()
    expect(within(menu).getByRole('link', { name: 'Reportes' })).toBeInTheDocument()
    expect(within(menu).getByRole('link', { name: 'Salir' })).toBeInTheDocument()
  })

  it.each(['comercial', 'administracion'] as const)('Reportes no existe para %s: ni en el menú ni por la dirección', async (rol) => {
    abrir('/mando/reportes', [membresia(rol, null)])
    const menu = await screen.findByRole('navigation', { name: 'Secciones del Mando' })
    expect(await within(menu).findByRole('link', { name: 'Red', current: 'page' })).toBeInTheDocument()
    expect(within(menu).queryByRole('link', { name: 'Reportes' })).not.toBeInTheDocument()
  })

  it('Abasto no existe para Comercial: ni en el menú ni por la dirección', async () => {
    abrir('/mando/abasto', [membresia('comercial', null)])
    const menu = await screen.findByRole('navigation', { name: 'Secciones del Mando' })
    expect(await within(menu).findByRole('link', { name: 'Red', current: 'page' })).toBeInTheDocument()
    expect(within(menu).queryByRole('link', { name: 'Abasto' })).not.toBeInTheDocument()
  })

  it('Pendientes va después de Alertas para quien los ve', async () => {
    abrir('/mando/red', [membresia('admin_app', null)])
    const menu = await screen.findByRole('navigation', { name: 'Secciones del Mando' })
    const enlaces = within(menu).getAllByRole('link').map((e) => e.textContent)
    expect(enlaces.slice(0, 4)).toEqual(['Red', 'Indicadores', 'Alertas', 'Pendientes'])
  })

  it.each(['comercial', 'administracion'] as const)('Pendientes no existe para %s: ni en el menú ni por la dirección', async (rol) => {
    abrir('/mando/pendientes', [membresia(rol, null)])
    const menu = await screen.findByRole('navigation', { name: 'Secciones del Mando' })
    expect(await within(menu).findByRole('link', { name: 'Red', current: 'page' })).toBeInTheDocument()
    expect(within(menu).queryByRole('link', { name: 'Pendientes' })).not.toBeInTheDocument()
  })
})

describe('MarcoAcceso', () => {
  it('siempre lleva el sello; la foto solo si se pide y sin texto alternativo', () => {
    const { container, rerender } = render(<MarcoAcceso titulo="Cambiar contraseña">x</MarcoAcceso>)
    expect(screen.getByRole('img', { name: 'Grupo Murlota' })).toBeInTheDocument()
    expect(container.querySelector('img[src$="canasta.jpg"]')).toBeNull()
    rerender(<MarcoAcceso titulo="Entrar a MurlotApp" foto>x</MarcoAcceso>)
    expect(screen.getByRole('heading', { level: 1, name: 'Entrar a MurlotApp' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Grupo Murlota' })).toBeInTheDocument()
    expect(container.querySelector('img[src$="canasta.jpg"]')).toHaveAttribute('alt', '')
  })
})
