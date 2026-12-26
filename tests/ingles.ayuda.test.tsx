import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { vi } from 'vitest'
import { EnlaceInstalar } from '../src/features/ayuda/EnlaceInstalar'
import { InstalarApp } from '../src/features/ayuda/InstalarApp'
import { temasPortal } from '../src/features/ayuda/temasPortal'
import { ESTADO_REPETIR } from '../src/features/recorrido/contexto'
import { recorridoPortal } from '../src/features/recorrido/pasos'
import { Recorrido } from '../src/features/recorrido/Recorrido'
import ingles from '../src/lib/idioma/en'
import { EspacioIdioma } from '../src/lib/idioma/EspacioIdioma'
import { faltantes, t } from '../src/lib/idioma/idioma'
import { escucharInstalacion } from '../src/lib/instalar'
import { leerMemoria } from '../src/lib/recorrido/memoria'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import type { TipoCliente } from '../src/lib/supabase/tipos'
import { crearClienteFalso, crearSesionFalsa, membresia, UID_PRUEBA, type Respuesta } from './apoyo/clienteFalso'
import { enEspanol, enIngles } from './apoyo/ingles'
import { medirAnclas } from './apoyo/medirAnclas'
import { montarApp } from './apoyo/montar'

/* Ayuda, recorrido e instalación del portal en inglés (RF-POR-15). Datos INVENTADOS. */

const cola = vi.hoisted(() => ({ porEnviar: 0, borradores: 0 }))
vi.mock('../src/lib/offline/useEstadoCola', async (original) => ({
  ...(await original<object>()),
  leerEstadoCola: async () => ({ ...cola, conError: 0, enviando: false, deOtraPersona: 0 }),
}))

const TIPOS: TipoCliente[] = ['productor', 'empresa', 'gobierno', 'fundacion', 'socio_ciidenna']
const bien = (data: unknown): Respuesta => ({ data, error: null })

function abrir(tipo: TipoCliente) {
  const falso = crearClienteFalso({
    sesion: crearSesionFalsa(),
    tablas: { personas: [{ id: UID_PRUEBA, nombre: 'Rosa Prueba', activa: true }], membresias: [membresia('cliente_usuario')] },
  })
  const organizacion = { id: '00000000-0000-4000-8000-0000000000c1', nombre: 'Cliente Inventado', tipo, rol: 'cliente_usuario' }
  Object.assign(falso.control.respuestasRpc, {
    portal_inicio: bien({ estado: 'abierto', organizaciones: [organizacion], aviso: { version: 1, texto: 'Aviso inventado.' } }),
    portal_mi_granja: bien([]),
    portal_incidencias: bien([]),
    portal_avisos: bien({ calculado_en: new Date().toISOString(), visto_hasta: null, faltaron: [], avisos: [] }),
  })
  montarApp(falso.comoSupabase, '/portal/ayuda')
  return userEvent.setup()
}

const enPortal = (hijo: React.ReactNode) =>
  render(
    <SesionContexto value={{ cliente: null, sesion: null, roles: [], destinoAcceso: null, sesionSinConexion: false } as unknown as EstadoSesion}>
      <MemoryRouter>
        <EspacioIdioma>{hijo}</EspacioIdioma>
      </MemoryRouter>
    </SesionContexto>,
  )

const enIphone = () => vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')

let medidas: ReturnType<typeof medirAnclas>
beforeEach(async () => {
  localStorage.clear()
  Object.assign(cola, { porEnviar: 0, borradores: 0 })
  medidas = medirAnclas({})
  await enIngles()
})
afterEach(() => {
  cleanup()
  medidas.deshacer()
  vi.restoreAllMocks()
  enEspanol()
  localStorage.clear()
})

it.each<[TipoCliente, string[]]>([
  ['productor', ['Notifications', 'My farm', 'Cases', 'Requests', 'Your account']],
  ['empresa', ['Notifications', 'My orders', 'Cases', 'Requests', 'Your account']],
  ['gobierno', ['Notifications', 'My program', 'Cases', 'Your account']],
  ['fundacion', ['Notifications', 'My program', 'Cases', 'Your account']],
  ['socio_ciidenna', ['Notifications', 'Cases', 'Requests', 'Your account']],
])('la Ayuda de %s se lee en inglés, con cada respuesta', async (tipo, pantallas) => {
  const user = abrir(tipo)
  expect(await screen.findByRole('button', { name: 'Repeat the tour' })).toBeVisible()
  const dudas = within(screen.getByRole('region', { name: 'Questions by screen' }))
  expect(dudas.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(pantallas)
  for (const { pregunta, respuesta } of temasPortal(tipo)) {
    await user.click(dudas.getByRole('button', { name: ingles[pregunta] }))
    expect(dudas.getByText(ingles[respuesta]!)).toBeVisible()
  }
  expect(within(screen.getByRole('region', { name: 'Install the app' })).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
    'Open the browser menu (the three dots).',
    'Choose “Install app” or “Add to Home screen”.',
    'Confirm, then open MurlotApp from the home screen.',
  ])
  expect([...faltantes]).toEqual([])
})

it('la Ayuda y el recorrido nombran las pantallas y los botones como se leen en inglés', () => {
  const NOMBRES = ['Inicio', 'Biblioteca', 'Incidencias', 'Solicitudes', 'Cuenta', 'Ayuda', '«Cambiar»', '«Imprimir o guardar PDF»']
  const textos = TIPOS.flatMap((tipo) => [
    ...temasPortal(tipo).map((tema) => tema.respuesta),
    ...recorridoPortal(tipo).pasos.flatMap((p) => [p.titulo, p.texto, p.sinAncla?.titulo ?? '', p.sinAncla?.texto ?? '']),
  ])
  for (const nombre of NOMBRES) {
    const con = textos.filter((texto) => new RegExp(`(?<!\\p{L})${nombre}(?!\\p{L})`, 'u').test(texto))
    expect(con.length, nombre).toBeGreaterThan(0)
    for (const texto of con) expect(ingles[texto]).toContain(ingles[nombre.replace(/[«»]/g, '')])
  }
})

it('«Repeat the tour» lo abre en Inicio, y lo visto se guarda con la misma clave', async () => {
  const user = abrir('productor')
  await user.click(await screen.findByRole('button', { name: 'Repeat the tour' }))
  const { pasos } = recorridoPortal('productor')
  for (const [i, { titulo }] of pasos.entries()) {
    const paso = await screen.findByRole('dialog', { name: ingles[titulo], description: new RegExp(`^Step ${i + 1} of 5 `) })
    expect(within(paso).queryByRole('button', { name: 'Skip the tour' }) === null).toBe(i === 4)
    expect(within(paso).queryByRole('button', { name: ingles['Atrás'] }) === null).toBe(i === 0)
    await user.click(within(paso).getByRole('button', { name: ingles[i === 4 ? 'Terminar' : 'Siguiente'] }))
  }
  expect(screen.queryByRole('dialog')).toBeNull()
  await waitFor(() => expect(leerMemoria(UID_PRUEBA).vistos).toEqual({ 'portal.productor': 1 }))
})

it.each(TIPOS)('el recorrido de %s dice en inglés lo que hay aunque no pueda señalarlo', async (tipo) => {
  const user = userEvent.setup()
  render(
    <SesionContexto value={{ cliente: null, sesion: crearSesionFalsa(), roles: ['cliente_usuario'], destinoAcceso: null, sesionSinConexion: false } as unknown as EstadoSesion}>
      <MemoryRouter initialEntries={[{ pathname: '/portal', state: ESTADO_REPETIR }]}>
        <EspacioIdioma>
          <main id="contenido" tabIndex={-1}>
            <div data-recorrido-lista />
          </main>
          <Recorrido espacio="portal" tipo={tipo} />
        </EspacioIdioma>
      </MemoryRouter>
    </SesionContexto>,
  )
  const { pasos } = recorridoPortal(tipo)
  for (const [i, paso] of pasos.entries()) {
    const { titulo, texto } = paso.sinAncla ?? paso
    const dialogo = await screen.findByRole('dialog', { name: ingles[titulo] })
    expect(dialogo).toHaveTextContent(ingles[texto]!)
    await user.click(within(dialogo).getByRole('button', { name: ingles[i === pasos.length - 1 ? 'Terminar' : 'Siguiente'] }))
  }
  expect(screen.queryByRole('dialog')).toBeNull()
  expect([...faltantes]).toEqual([])
})

describe('Instalar la app', () => {
  it('en iPhone da los pasos con los nombres de Safari en inglés', async () => {
    enIphone()
    enPortal(<InstalarApp />)
    expect((await screen.findAllByRole('listitem')).map((li) => li.textContent)).toEqual([
      'Open this page in Safari and tap Share.',
      'Choose “Add to Home Screen”.',
      'Tap “Add”, then open MurlotApp from the home screen.',
    ])
    expect(screen.getByText(/^On iPhone, the installed app keeps its data separate from Safari/)).toBeVisible()
    expect([...faltantes]).toEqual([])
  })

  it.each([
    [1, 'There is 1 unfinished entry on this phone.'],
    [3, 'There are 3 unfinished entries on this phone.'],
  ])('en iPhone avisa de %i sin terminar, y deja ver los pasos', async (borradores, frase) => {
    cola.borradores = borradores
    enIphone()
    enPortal(<InstalarApp />)
    expect(await screen.findByText(new RegExp(`^${frase}`))).toBeVisible()
    expect(screen.getByText('There are unfinished entries')).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: 'See the steps anyway' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
    expect([...faltantes]).toEqual([])
  })

  it.each([
    [1, 'There is 1 entry waiting to be sent on this phone.'],
    [2, 'There are 2 entries waiting to be sent on this phone.'],
  ])('en iPhone, con %i por enviar, primero hay que enviarlo', async (porEnviar, frase) => {
    cola.porEnviar = porEnviar
    enIphone()
    enPortal(<InstalarApp />)
    expect(await screen.findByText(new RegExp(`^${frase}`))).toBeVisible()
    expect(screen.getByText('Send what is pending first')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Sign in to send them' })).toHaveAttribute('href', '/entrar')
    expect([...faltantes]).toEqual([])
  })

  it('con el aviso del navegador, el botón instala y lo confirma', async () => {
    escucharInstalacion()
    window.dispatchEvent(Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: async () => undefined, userChoice: Promise.resolve({ outcome: 'accepted' }) }))
    enPortal(
      <>
        <EnlaceInstalar />
        <InstalarApp />
      </>,
    )
    expect(await screen.findByText('It stays on the home screen and opens faster.')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Install the app' })).toHaveAttribute('href', '/instalar')
    await userEvent.click(screen.getByRole('button', { name: 'Install the app' }))
    expect(await screen.findByText('Done. You can now open it from the home screen.')).toBeVisible()
    window.dispatchEvent(new Event('appinstalled'))
    expect([...faltantes]).toEqual([])
  })

  it('fuera del portal sigue en español, aunque se haya elegido inglés', () => {
    render(
      <MemoryRouter>
        <InstalarApp />
      </MemoryRouter>,
    )
    expect(screen.getByText('Abrir el menú del navegador (los tres puntos).')).toBeVisible()
    expect(t('Instalar la app')).toBe('Instalar la app')
  })
})
