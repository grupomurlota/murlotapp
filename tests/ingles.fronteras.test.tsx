import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter } from 'react-router'
import { vi } from 'vitest'
import { App } from '../src/App'
import ingles from '../src/lib/idioma/en'
import { idiomaElegido } from '../src/lib/idioma/idioma'
import { rutas, type RouterApp } from '../src/router'
import { crearClienteFalso, crearSesionFalsa, membresia, UID_PRUEBA } from './apoyo/clienteFalso'
import { enEspanol, enIngles } from './apoyo/ingles'

/* El inglés es solo del portal (RF-POR-15): Centros, Mando, la entrada y la contraseña se quedan en español. Datos INVENTADOS. */

const CENTRO = '00000000-0000-4000-8000-0000000000a1'
const EMPRESA = { id: '00000000-0000-4000-8000-0000000000c1', nombre: 'Empresa Inventada', tipo: 'empresa', rol: 'cliente_admin' }
const bien = (data: unknown) => ({ data, error: null })

/** Lo que solo puede venir de la traducción: se dice distinto en los dos idiomas. */
const EN_INGLES = new Set(Object.entries(ingles).filter(([es, en]) => es !== en && !(en in ingles)).map(([, en]) => en))
/** Cada texto a la vista o para el lector de pantalla que está en inglés. */
function enOtroIdioma(): string[] {
  const textos: string[] = [document.title]
  const nodos = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (nodos.nextNode()) textos.push(nodos.currentNode.textContent ?? '')
  for (const nombre of ['aria-label', 'title', 'alt', 'placeholder']) document.querySelectorAll(`[${nombre}]`).forEach((e) => textos.push(e.getAttribute(nombre)!))
  return textos.map((x) => x.trim()).filter((x) => EN_INGLES.has(x))
}

function montar(rol: string, ruta: string) {
  const falso = crearClienteFalso({
    sesion: crearSesionFalsa(),
    tablas: {
      personas: [{ id: UID_PRUEBA, nombre: 'Rosa Prueba', activa: true }],
      membresias: [membresia(rol, rol === 'campo' ? CENTRO : null)],
      centros: [{ id: CENTRO, codigo: 'VER', nombre: 'Centro Prueba', activo: true }],
    },
  })
  Object.assign(falso.control.respuestasRpc, {
    portal_inicio: bien({ estado: 'abierto', organizaciones: [EMPRESA], suyas: [EMPRESA.id], aviso: { version: 1, texto: 'Aviso inventado.' } }),
    portal_avisos: bien({ calculado_en: new Date().toISOString(), visto_hasta: null, faltaron: [], avisos: [] }),
    portal_mis_pedidos: bien({ pedidos: [], proximas: [], entregas: [] }),
    portal_incidencias: bien([]),
  })
  // En modo demostración su aviso sale en todas las pantallas: es la pieza compartida que más se ve.
  const router = createMemoryRouter(rutas, { initialEntries: [ruta] }) as unknown as RouterApp
  render(<App cliente={falso.comoSupabase} router={router} modoDemo />)
  return { router, user: userEvent.setup() }
}

beforeEach(async () => {
  localStorage.clear()
  await enIngles()
})
afterEach(() => {
  enEspanol()
  localStorage.clear()
  vi.restoreAllMocks()
})

it.each([
  ['campo', '/centros/hoy'],
  ['campo', '/centros/avisos'],
  ['campo', '/centros/ayuda'],
  ['campo', '/salir'],
  ['campo', '/cambiar-contrasena'],
  ['direccion', '/mando'],
  ['direccion', '/mando/ayuda'],
])('el equipo (%s) ve %s en español aunque ese celular tenga elegido el inglés', async (rol, ruta) => {
  montar(rol, ruta)
  expect((await screen.findAllByRole('heading')).length).toBeGreaterThan(0)
  await act(async () => new Promise((listo) => setTimeout(listo, 50)))
  expect(idiomaElegido()).toBe('en')
  expect(enOtroIdioma()).toEqual([])
  expect(document.documentElement.lang).not.toBe('en')
})

it('al salir del portal en inglés, la contraseña y la entrada se ven completas en español', async () => {
  const { user, router } = montar('cliente_admin', '/portal/cuenta')
  await user.click(await screen.findByRole('link', { name: 'Change password' }))
  expect(await screen.findByRole('heading', { name: 'Cambiar contraseña' })).toBeVisible()
  expect(enOtroIdioma()).toEqual([])
  await user.click(screen.getByRole('link', { name: 'Volver' }))
  // De regreso, el portal sigue en inglés.
  expect(await screen.findByRole('heading', { level: 1, name: 'Account' })).toBeVisible()
  await user.click(screen.getByRole('link', { name: 'Sign out' }))
  await user.click(await screen.findByRole('button', { name: 'Sign out' }))
  await waitFor(() => expect(router.state.location.pathname).toBe('/entrar'))
  expect(await screen.findByRole('link', { name: 'Instalar la app' })).toBeVisible()
  expect(enOtroIdioma()).toEqual([])
})

it('si el inglés no se pudo descargar se ve en español, y al volver a tocarlo se intenta otra vez', async () => {
  vi.resetModules()
  const idioma = await import('../src/lib/idioma/idioma')
  const { EspacioIdioma: Espacio } = await import('../src/lib/idioma/EspacioIdioma')
  const { CambiarIdioma } = await import('../src/features/portal/CambiarIdioma')
  let haySenal = false
  vi.doMock('../src/lib/idioma/en/index.ts', () => {
    if (!haySenal) throw new Error('Sin señal')
    return { default: ingles }
  })
  try {
    localStorage.clear()
    const user = userEvent.setup()
    render(
      <Espacio>
        <CambiarIdioma />
      </Espacio>,
    )
    await user.click(screen.getByRole('button', { name: 'View in English' }))
    expect(await screen.findByRole('button', { name: 'View in English' })).toHaveFocus()
    expect(idioma.inglesListo()).toBe(false)
    haySenal = true
    await user.click(screen.getByRole('button', { name: 'View in English' }))
    expect(await screen.findByRole('button', { name: 'Ver en español' })).toHaveFocus()
  } finally {
    vi.doUnmock('../src/lib/idioma/en/index.ts')
    vi.resetModules()
  }
})
