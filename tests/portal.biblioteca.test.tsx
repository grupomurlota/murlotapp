import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Blob as BlobDeNode } from 'node:buffer'
import { Navigate, createMemoryRouter, type RouteObject } from 'react-router'
import { vi } from 'vitest'
import { App } from '../src/App'
import { LayoutPortal } from '../src/features/portal/LayoutPortal'
import { PaginaBiblioteca } from '../src/features/portal/PaginaBiblioteca'
import { RequierePortal } from '../src/features/portal/RequierePortal'
import { rutas, type RouterApp } from '../src/router'
import { crearCachesFalsas } from './apoyo/cachesFalsas'
import { UID_PRUEBA, crearClienteFalso, crearSesionFalsa, membresia } from './apoyo/clienteFalso'

/* Biblioteca del portal: leer, buscar y guardar para leer sin señal. Datos INVENTADOS. */

const GRANJA = { id: '00000000-0000-4000-8000-0000000000c1', nombre: 'Granja Inventada', tipo: 'productor', rol: 'cliente_admin' }
const MANUAL = 'a0000000-0000-4000-8000-000000000001'
const base = { resumen: null, version: 1, publicado_en: '2026-11-10T18:00:00Z', archivo: null, texto: null, enlace: null }
const manual = { ...base, id: MANUAL, titulo: 'Manual inventado', tipo: 'manual', archivo: `${MANUAL}/1.pdf` }
const pregunta = { ...base, id: 'a0000000-0000-4000-8000-000000000002', titulo: '¿Cómo limpio los bebederos?', tipo: 'faq', texto: 'Respuesta inventada.' }
const video = { ...base, id: 'a0000000-0000-4000-8000-000000000003', titulo: 'Video inventado', tipo: 'video', enlace: 'https://videos.ejemplo.test/1' }
const bien = (data: unknown) => ({ data, error: null })
const inicio = bien({ estado: 'abierto', organizaciones: [GRANJA], aviso: { version: 1, texto: 'Inventado.' } })

const portal: RouteObject = {
  path: '/portal',
  element: (
    <RequierePortal>
      <LayoutPortal />
    </RequierePortal>
  ),
  children: [
    { path: 'biblioteca', element: <PaginaBiblioteca />, handle: { titulo: 'Biblioteca' } },
    { path: '*', element: <Navigate to="/portal/biblioteca" replace /> },
  ],
}
const conPortal = rutas.map((raiz): RouteObject =>
  raiz.index ? raiz : { ...raiz, children: raiz.children?.map((r): RouteObject => (r.children && !r.index ? { ...r, children: [...r.children, portal] } : r)) },
)

let celular: ReturnType<typeof crearCachesFalsas>
const descargar = vi.fn(async (_ruta: string): Promise<{ data: unknown; error: unknown }> => bien(new BlobDeNode(['%PDF-inventado'])))

function fijarEnLinea(valor: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => valor })
}

function montar(documentos: unknown[] = [manual, pregunta, video]) {
  const falso = crearClienteFalso({
    sesion: crearSesionFalsa(),
    tablas: { personas: [{ id: UID_PRUEBA, nombre: 'Rosa Prueba', activa: true }], membresias: [membresia('cliente_admin')] },
  })
  Object.assign(falso.cliente, { storage: { from: () => ({ download: descargar }) } })
  falso.control.respuestasRpc.portal_inicio = inicio
  falso.control.respuestasRpc.portal_biblioteca = bien(documentos)
  const router = createMemoryRouter(conPortal, { initialEntries: ['/portal/biblioteca'] }) as unknown as RouterApp
  const app = render(<App cliente={falso.comoSupabase} router={router} />)
  return { ...falso, ...app, router, user: userEvent.setup() }
}

const GUARDAR = { name: 'Guardar para leer sin señal Manual inventado' }
const LEER = { name: 'Leer Manual inventado' }

beforeEach(() => {
  localStorage.clear()
  descargar.mockClear()
  celular = crearCachesFalsas()
  vi.stubGlobal('caches', celular.caches)
  URL.createObjectURL = vi.fn(() => 'blob:inventado')
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => {
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'onLine')
})

describe('Biblioteca del portal', () => {
  it('muestra versión y fecha, abre el PDF, el texto y el enlace', async () => {
    const abrir = vi.spyOn(window, 'open').mockReturnValueOnce({} as Window).mockReturnValueOnce(null)
    const { cliente, user } = montar()
    expect(await screen.findByText('Manual, versión 1 del 10 de noviembre de 2026')).toBeVisible()
    expect(cliente.rpc).toHaveBeenCalledWith('portal_biblioteca', { p_org: GRANJA.id })
    await user.click(screen.getByRole('button', LEER))
    await waitFor(() => expect(abrir).toHaveBeenCalledWith('blob:inventado', '_blank'))
    expect(descargar).toHaveBeenCalledWith(manual.archivo)
    // Si el navegador no lo deja abrirse solo, queda un enlace para tocarlo.
    await user.click(await screen.findByRole('button', LEER))
    expect(await screen.findByRole('link', { name: 'Ya está listo. Abrir Manual inventado' })).toHaveAttribute('href', 'blob:inventado')

    await user.click(screen.getByRole('button', { name: /bebederos/ }))
    expect(screen.getByText('Respuesta inventada.')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Ver el video Video inventado' })).toHaveAttribute('href', video.enlace)
    expect(celular.pdf()).toEqual([])
  })

  it('lo guardado se lee sin señal; sin señal no aparece lo que no se puede leer', async () => {
    const primera = montar()
    await primera.user.click(await screen.findByRole('button', GUARDAR))
    expect(await screen.findByText('Guardado en este celular')).toBeVisible()
    expect(celular.pdf()).toEqual([manual.archivo])
    primera.unmount()
    descargar.mockClear()

    fijarEnLinea(false)
    const abrir = vi.spyOn(window, 'open').mockReturnValue({} as Window)
    const { user } = montar()
    const lista = await screen.findByRole('list', { name: 'Documentos' })
    expect(within(lista).getAllByRole('listitem')).toHaveLength(2)
    expect(screen.queryByText('Video inventado')).toBeNull()
    await user.click(screen.getByRole('button', LEER))
    await waitFor(() => expect(abrir).toHaveBeenCalled())
    expect(descargar).not.toHaveBeenCalled()
  })

  it('un error al guardar lo dice y no deja nada a medias', async () => {
    descargar.mockResolvedValueOnce({ data: null, error: { message: 'Failed to fetch' } })
    const { user } = montar()
    await user.click(await screen.findByRole('button', GUARDAR))
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos guardarlo')
    expect(celular.pdf()).toEqual([])
  })

  it('al llegar otra versión borra la guardada y lo dice; al retirarse, no queda', async () => {
    const primera = montar()
    await primera.user.click(await screen.findByRole('button', GUARDAR))
    await screen.findByText('Guardado en este celular')
    primera.unmount()

    const nueva = { ...manual, version: 2, archivo: `${MANUAL}/2.pdf` }
    const segunda = montar([nueva])
    expect(await screen.findByText(/Hay una versión nueva/)).toBeVisible()
    expect(celular.pdf()).toEqual([])
    await segunda.user.click(screen.getByRole('button', GUARDAR))
    await waitFor(() => expect(celular.pdf()).toEqual([nueva.archivo]))
    segunda.unmount()

    montar([])
    expect(await screen.findByText('Aún no hay documentos')).toBeVisible()
    expect(celular.pdf()).toEqual([])
  })

  it('al salir no queda ningún archivo, tampoco de una descarga que termina después', async () => {
    const { user, router } = montar()
    await user.click(await screen.findByRole('button', GUARDAR))
    await user.click(await screen.findByRole('button', { name: /Quitar de este celular/ }))
    await waitFor(() => expect(celular.pdf()).toEqual([]))
    await user.click(screen.getByRole('button', GUARDAR))
    await waitFor(() => expect(celular.pdf()).toHaveLength(1))
    // Quitarlo y volver a guardarlo, con la descarga detenida.
    await user.click(screen.getByRole('button', { name: /Quitar de este celular/ }))
    let terminar!: (r: { data: unknown; error: unknown }) => void
    descargar.mockReturnValueOnce(new Promise((r) => void (terminar = r)))
    await user.click(await screen.findByRole('button', GUARDAR))
    await act(async () => void (await router.navigate('/salir')))
    await user.click(await screen.findByRole('button', { name: 'Salir' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/entrar'))
    expect(celular.cajas.size).toBe(0)
    await act(async () => terminar(bien(new BlobDeNode(['%PDF-inventado']))))
    expect(celular.cajas.size).toBe(0)
  })

  it('si el portal se cierra, al abrir la app se borra lo guardado', async () => {
    const { user, control } = montar()
    await user.click(await screen.findByRole('button', GUARDAR))
    await waitFor(() => expect(celular.pdf()).toHaveLength(1))
    control.respuestasRpc.portal_inicio = bien({ estado: 'cerrado', organizaciones: [], aviso: null })
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')))
    expect(await screen.findByRole('heading', { name: /todavía no está abierto/ })).toBeVisible()
    await waitFor(() => expect(celular.cajas.size).toBe(0))
  })
})
