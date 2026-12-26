import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Navigate, createMemoryRouter, type RouteObject } from 'react-router'
import { App } from '../src/App'
import { LayoutPortal } from '../src/features/portal/LayoutPortal'
import { PaginaCuenta } from '../src/features/portal/PaginaCuenta'
import { PaginaInicioPortal } from '../src/features/portal/PaginaInicioPortal'
import { RequierePortal } from '../src/features/portal/RequierePortal'
import { esSoloCliente, rutaInicio } from '../src/lib/supabase/roles'
import { PREFIJO_PORTAL } from '../src/lib/supabase/sesion'
import { rutas, type RouterApp } from '../src/router'
import { ERROR_SIN_SENAL, UID_PRUEBA, crearClienteFalso, crearSesionFalsa, membresia } from './apoyo/clienteFalso'

/* Portal de clientes: quién entra, el aviso de privacidad, Mi granja y Cuenta. Datos INVENTADOS. */

const GRANJA = { id: '00000000-0000-4000-8000-0000000000c1', nombre: 'Granja Inventada', tipo: 'productor', rol: 'cliente_admin' }
const SOCIA = { id: '00000000-0000-4000-8000-0000000000c2', nombre: 'Socia Inventada', tipo: 'socio_ciidenna', rol: 'cliente_usuario' }
const AVISO = { version: 1, texto: 'Primer párrafo inventado.\n\nÚltimo párrafo inventado.' }
const abierto = { estado: 'abierto', organizaciones: [GRANJA], aviso: AVISO }
const porAceptar = { ...abierto, estado: 'aviso' }
const cerrado = { estado: 'cerrado', organizaciones: [], aviso: null }
const DATOS_GRANJA = {
  id: 'g1',
  nombre: 'Los Mezquites',
  paquete: 'autoconsumo',
  aves_entregadas: 30,
  fecha_entrega: '2026-10-05',
  semanas_edad: 22,
  centro: 'Centro Prueba',
  municipio: 'Municipio Prueba',
  estado: 'Estado Prueba',
  proximas_vacunas: null,
  seguimientos: [{ tipo: 'visita', fecha: '2026-11-10', modalidad: 'presencial', tema: 'Ventilación', recomendaciones: 'Abrir las cortinas por la mañana.' }],
}
const bien = (data: unknown) => ({ data, error: null })

const portal: RouteObject = {
  path: '/portal',
  element: (
    <RequierePortal>
      <LayoutPortal />
    </RequierePortal>
  ),
  children: [
    { index: true, element: <PaginaInicioPortal />, handle: { titulo: 'Inicio', tituloPropio: true } },
    { path: 'cuenta', element: <PaginaCuenta />, handle: { titulo: 'Cuenta' } },
    { path: '*', element: <Navigate to="/portal" replace /> },
  ],
}
/** Las rutas de la app más la del portal, dentro de la guarda de sesión. */
const conPortal = rutas.map((raiz): RouteObject => {
  if (raiz.index) return raiz
  return {
    ...raiz,
    children: raiz.children?.map((r): RouteObject => (r.children && !r.index ? { ...r, children: [...r.children, portal] } : r)),
  }
})

function montar({ inicio = abierto as unknown, ruta = '/portal', roles = ['cliente_admin'], granjas = [DATOS_GRANJA] as unknown, estadoAcceso = 'activa' } = {}) {
  const falso = crearClienteFalso({
    sesion: crearSesionFalsa(),
    estadoAcceso,
    tablas: { personas: [{ id: UID_PRUEBA, nombre: 'Rosa Prueba', activa: true }], membresias: roles.map((r) => membresia(r)) },
  })
  falso.control.respuestasRpc.portal_inicio = bien(inicio)
  falso.control.respuestasRpc.portal_mi_granja = bien(granjas)
  const router = createMemoryRouter(conPortal, { initialEntries: [ruta] }) as unknown as RouterApp
  const app = render(<App cliente={falso.comoSupabase} router={router} />)
  return { ...falso, ...app, ruta: () => router.state.location.pathname, user: userEvent.setup() }
}

const guardado = () => localStorage.getItem(PREFIJO_PORTAL + UID_PRUEBA)
const volverALaApp = () => act(async () => void document.dispatchEvent(new Event('visibilitychange')))

beforeEach(() => localStorage.clear())

describe('Quién entra al portal', () => {
  it('un rol interno gana sobre el de cliente', () => {
    expect(esSoloCliente(['cliente_usuario'])).toBe(true)
    expect(esSoloCliente(['cliente_admin', 'campo'])).toBe(false)
    expect(esSoloCliente([])).toBe(false)
    expect(rutaInicio(['cliente_admin'])).toBe('/portal')
    expect(rutaInicio(['cliente_admin', 'campo'])).toBe('/centros/hoy')
  })

  it.each(['/mando/red', '/centros/hoy', '/sin-acceso', '/'])('un cliente que abre %s llega a /portal', async (ruta) => {
    const app = montar({ ruta })
    expect(await screen.findByRole('heading', { name: 'Mi granja', level: 1 })).toBeVisible()
    expect(app.ruta()).toBe('/portal')
  })

  it.each([
    [['direccion'], '/mando/red'],
    [['direccion', 'cliente_admin'], '/mando/red'],
  ])('%s no entra a /portal', async (roles, destino) => {
    const app = montar({ roles })
    await waitFor(() => expect(app.ruta()).toBe(destino))
    expect(app.cliente.rpc).not.toHaveBeenCalledWith('portal_inicio')
  })
})

describe('Lo que contesta portal_inicio', () => {
  it('cerrado: lo dice, y al abrirse entra', async () => {
    const { control, user } = montar({ inicio: cerrado })
    expect(await screen.findByRole('heading', { name: 'El portal todavía no está abierto para usted' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Revisar otra vez' }))
    expect(await screen.findByText('Todavía no está abierto.')).toBeVisible()
    control.respuestasRpc.portal_inicio = bien(abierto)
    await user.click(screen.getByRole('button', { name: 'Revisar otra vez' }))
    expect(await screen.findByRole('heading', { name: 'Mi granja' })).toBeVisible()
  })

  it('aviso: muestra el texto completo y «Acepto» manda esa versión', async () => {
    const { control, cliente, user } = montar({ inicio: porAceptar })
    expect(await screen.findByText(/Primer párrafo inventado\.[\s\S]*Último párrafo inventado\./)).toBeVisible()
    control.respuestasRpc.portal_inicio = bien(abierto)
    await user.click(screen.getByRole('button', { name: 'Acepto' }))
    expect(await screen.findByRole('heading', { name: 'Mi granja' })).toBeVisible()
    expect(cliente.rpc).toHaveBeenCalledWith('portal_aceptar_aviso', { p_version: 1 })
  })

  it.each([null, { version: 1, texto: ' ' }])('sin el texto del aviso no aparece «Acepto»', async (aviso) => {
    montar({ inicio: { ...porAceptar, aviso } })
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos mostrar el aviso completo')
    expect(screen.queryByRole('button', { name: 'Acepto' })).toBeNull()
  })

  it('si el aviso cambió mientras lo leía, muestra el nuevo y lo dice', async () => {
    const { control, user } = montar({ inicio: porAceptar })
    const acepto = await screen.findByRole('button', { name: 'Acepto' })
    control.respuestasRpc.portal_aceptar_aviso = { data: null, error: { code: '42501', message: 'cambió' } }
    control.respuestasRpc.portal_inicio = bien({ ...porAceptar, aviso: { version: 2, texto: 'Texto nuevo inventado.' } })
    await user.click(acepto)
    expect(await screen.findByText('Texto nuevo inventado.')).toBeVisible()
    expect(await screen.findByRole('alert')).toHaveTextContent('El aviso cambió')
  })

  it('sin señal abre con lo guardado; si después dice cerrado, se cierra y se borra', async () => {
    const primera = montar()
    await screen.findByText('Los Mezquites')
    expect(guardado()).toContain('Granja Inventada')
    primera.unmount()

    const { control } = montar()
    control.respuestasRpc.portal_inicio = { data: null, error: ERROR_SIN_SENAL }
    expect(await screen.findByText('Granja Inventada')).toBeVisible()
    control.respuestasRpc.portal_inicio = bien(cerrado)
    await volverALaApp()
    expect(await screen.findByRole('heading', { name: /todavía no está abierto/ })).toBeVisible()
    expect(guardado()).toBeNull()
  })

  it('sin respuesta y sin nada guardado ofrece revisar otra vez', async () => {
    const { control, user } = montar({ inicio: null })
    expect(await screen.findByRole('heading', { name: 'No pudimos abrir el portal' })).toBeVisible()
    control.respuestasRpc.portal_inicio = bien(abierto)
    await user.click(screen.getByRole('button', { name: 'Revisar otra vez' }))
    expect(await screen.findByRole('heading', { name: 'Mi granja' })).toBeVisible()
  })
})

describe('Inicio y Cuenta', () => {
  it('Mi granja muestra aves, edad y recomendaciones; las vacunas sin aprobar no aparecen', async () => {
    const { cliente } = montar()
    expect(await screen.findByText('22 semanas')).toBeVisible()
    expect(screen.getByText('30')).toBeVisible()
    expect(screen.getByText('5 de octubre de 2026')).toBeVisible()
    expect(screen.getByText(/Abrir las cortinas por la mañana/)).toBeVisible()
    expect(screen.queryByText(/vacunas/i)).toBeNull()
    expect(cliente.rpc).toHaveBeenCalledWith('portal_mi_granja', { p_org: GRANJA.id })
  })

  it('con varias granjas se elige una, y sin edad no se inventa', async () => {
    const otra = { ...DATOS_GRANJA, id: 'g2', nombre: 'La Loma', semanas_edad: null, seguimientos: [], proximas_vacunas: [] }
    const { user } = montar({ granjas: [DATOS_GRANJA, otra] })
    await user.click(await screen.findByRole('radio', { name: 'La Loma' }))
    expect(screen.getByRole('heading', { name: 'La Loma' })).toBeVisible()
    expect(screen.queryByText('Edad de las aves')).toBeNull()
    expect(screen.getByText('No hay vacunas próximas.')).toBeVisible()
    expect(screen.getByText('Aún no hay visitas')).toBeVisible()
  })

  it('si Mi granja ya no tiene acceso, vuelve a preguntar por el portal', async () => {
    const { control } = montar({ granjas: null })
    await screen.findByText('Aún no hay granjas')
    control.respuestasRpc.portal_mi_granja = { data: null, error: { code: '42501', message: 'no' } }
    control.respuestasRpc.portal_inicio = bien(cerrado)
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
    await act(async () => void window.dispatchEvent(new Event('offline')))
    Reflect.deleteProperty(navigator, 'onLine')
    await act(async () => void window.dispatchEvent(new Event('online')))
    expect(await screen.findByRole('heading', { name: /todavía no está abierto/ })).toBeVisible()
  })

  it('en Cuenta cambia de organización, lee el aviso y sale; al salir se borra lo guardado', async () => {
    const app = montar({ inicio: { ...abierto, organizaciones: [GRANJA, SOCIA] }, ruta: '/portal/cuenta' })
    await app.user.click(await screen.findByRole('radio', { name: 'Socia Inventada' }))
    expect(JSON.parse(guardado()!).elegida).toBe(SOCIA.id)
    await app.user.click(screen.getByRole('button', { name: /Aviso de privacidad/ }))
    expect(screen.getByText(/Último párrafo inventado/)).toBeVisible()
    await app.user.click(screen.getByRole('link', { name: 'Inicio' }))
    expect(await screen.findByRole('heading', { name: 'Hola, Rosa Prueba' })).toBeVisible()

    await app.user.click(screen.getAllByRole('link', { name: /Cuenta/ })[0]!)
    await app.user.click(await screen.findByRole('link', { name: 'Salir' }))
    expect(await screen.findByRole('heading', { name: '¿Quiere salir?' })).toBeVisible()
    await app.user.click(screen.getByRole('button', { name: 'Salir' }))
    await waitFor(() => expect(app.ruta()).toBe('/entrar'))
    expect(guardado()).toBeNull()
  })
})
