import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { onTestFinished, vi } from 'vitest'
import { escucharInstalacion } from '../src/lib/instalar'
import { db, TIPO_CAJA_CHICA, type CapturaLocal, type EstadoCaptura } from '../src/lib/offline/db'
import { detenerSincronizacion, obtenerMotor } from '../src/lib/offline/sincronizar'
import { crearClienteFalso, crearSesionFalsa, membresia } from './apoyo/clienteFalso'
import { montarApp } from './apoyo/montar'

/* Instalar la app: botón del navegador, pasos en iPhone y lo que falta por enviar. Datos INVENTADOS. */

const CENTRO = { id: '00000000-0000-4000-8000-0000000000a1', codigo: 'CDMX', nombre: 'Prueba Uno', activo: true }
const BETO = '00000000-0000-4000-8000-0000000000b2'
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'

const PASO_1 = 'Abrir esta página en Safari y tocar Compartir.'

function captura(estado: EstadoCaptura, cambios: Partial<CapturaLocal> = {}): CapturaLocal {
  return {
    id: 'k0000000-0000-4000-8000-000000000001',
    tareaId: null,
    centroId: CENTRO.id,
    plantillaId: 't-R-01',
    plantillaVersion: 1,
    plantillaCodigo: 'R-01',
    fecha: '2026-12-18',
    areaId: null,
    parvadaId: null,
    datos: {},
    camposActualizadosEn: {},
    fotoIds: [],
    autorId: BETO,
    capturadoEn: '2026-12-18T16:05:00.000Z',
    estado,
    intentos: 0,
    ...cambios,
  }
}

function enIphone() {
  vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(IPHONE)
}

/** El aviso con el que el navegador ofrece instalar, con la respuesta de la persona. */
function avisoDelNavegador(outcome: 'accepted' | 'dismissed') {
  const prompt = vi.fn(async () => undefined)
  const evento = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt,
    userChoice: Promise.resolve({ outcome, platform: 'web' }),
  })
  act(() => void window.dispatchEvent(evento))
  return { evento, prompt }
}

/** `/instalar` sin sesión, con la pantalla ya dibujada. */
async function abrirInstalar() {
  const app = montarApp(crearClienteFalso().comoSupabase, '/instalar')
  await screen.findByRole('heading', { level: 1, name: 'Instalar la app' })
  return { ...app, user: userEvent.setup() }
}

/** Ayuda con la sesión de Ana, que trabaja en un centro. */
function abrirAyudaDeAna() {
  const { comoSupabase } = crearClienteFalso({
    sesion: crearSesionFalsa(),
    tablas: { membresias: [membresia('campo', CENTRO.id)], centros: [CENTRO] },
  })
  return montarApp(comoSupabase, '/centros/ayuda')
}

const pasos = () => screen.getAllByRole('listitem').map((li) => li.textContent)

beforeAll(() => escucharInstalacion())

beforeEach(async () => {
  localStorage.clear()
  await Promise.all(db.tables.map((t) => t.clear()))
})

afterEach(async () => {
  act(() => void window.dispatchEvent(new Event('appinstalled')))
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  detenerSincronizacion()
  await obtenerMotor().esperarInactivo()
})

describe('Según el navegador', () => {
  it('instalada: lo dice y no muestra pasos', async () => {
    vi.stubGlobal('matchMedia', (consulta: string) => ({ matches: consulta === '(display-mode: standalone)' }))
    await abrirInstalar()
    expect(screen.getByText('Esta ya es la app instalada.')).toBeInTheDocument()
    expect(screen.queryByRole('list')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Instalar la app' })).toBeNull()
  })

  it('con el aviso del navegador, el botón lo usa y dice que quedó lista', async () => {
    const { user } = await abrirInstalar()
    const { evento, prompt } = avisoDelNavegador('accepted')
    expect(evento.defaultPrevented).toBe(true)
    const boton = await screen.findByRole('button', { name: 'Instalar la app' })
    expect([...document.querySelectorAll('.bg-yema')]).toEqual([boton])

    await user.click(boton)
    expect(prompt).toHaveBeenCalledOnce()
    expect(await screen.findByText('Lista. Ya se puede abrir desde la pantalla de inicio.')).toBeInTheDocument()
    // Al terminar de instalar, el navegador avisa: el mensaje se queda.
    act(() => void window.dispatchEvent(new Event('appinstalled')))
    expect(screen.getByText('Lista. Ya se puede abrir desde la pantalla de inicio.')).toBeInTheDocument()
    expect(screen.queryByRole('list')).toBeNull()
  })

  it('si la persona dice que no, el botón sigue ahí', async () => {
    const { user } = await abrirInstalar()
    const { prompt } = avisoDelNavegador('dismissed')
    await user.click(await screen.findByRole('button', { name: 'Instalar la app' }))
    expect(prompt).toHaveBeenCalledOnce()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Instalar la app' })).not.toHaveAttribute('aria-busy'))
    expect(screen.queryByText(/^Lista\./)).toBeNull()
  })

  it('si el navegador ya no deja usar su aviso, quedan los pasos en palabras', async () => {
    const { user } = await abrirInstalar()
    const { prompt } = avisoDelNavegador('dismissed')
    prompt.mockRejectedValueOnce(new Error('ya se usó'))
    await user.click(await screen.findByRole('button', { name: 'Instalar la app' }))
    expect(await screen.findByText('Abrir el menú del navegador (los tres puntos).')).toBeInTheDocument()
  })

  it('en otro navegador da los pasos en palabras', async () => {
    await abrirInstalar()
    expect(pasos()).toEqual([
      'Abrir el menú del navegador (los tres puntos).',
      'Elegir «Instalar app» o «Agregar a pantalla principal».',
      'Confirmar y abrir MurlotApp desde la pantalla de inicio.',
    ])
  })

  it('un iPad que se presenta como Mac también recibe los pasos de iPhone', async () => {
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')
    vi.spyOn(window.navigator, 'platform', 'get').mockReturnValue('MacIntel')
    // jsdom no trae `maxTouchPoints`.
    Object.defineProperty(window.navigator, 'maxTouchPoints', { configurable: true, value: 5 })
    onTestFinished(() => void Reflect.deleteProperty(window.navigator, 'maxTouchPoints'))
    await abrirInstalar()
    expect(await screen.findByText(PASO_1)).toBeInTheDocument()
  })

  it('`/instalar` abre sin sesión y vuelve a Entrar', async () => {
    const { user, router } = await abrirInstalar()
    await user.click(screen.getByRole('link', { name: 'Volver' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Entrar a MurlotApp' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/entrar')
  })
})

describe('En iPhone', () => {
  beforeEach(enIphone)

  it('en iPhone sin nada pendiente muestra los tres pasos y recomienda instalar antes de entrar', async () => {
    await db.capturas.put(captura('enviada'))
    await abrirInstalar()
    expect(await screen.findByText(PASO_1)).toBeInTheDocument()
    expect(pasos()).toEqual([PASO_1, 'Elegir «Agregar a Inicio».', 'Tocar «Agregar» y abrir MurlotApp desde la pantalla de inicio.'])
    expect(screen.getByText(/guarda sus datos aparte de Safari: primero se instala y después se entra/)).toBeInTheDocument()
  })

  it('en iPhone con capturas por enviar no da los pasos ni cómo saltarse el aviso', async () => {
    await db.capturas.put(captura('pendiente'))
    await abrirInstalar()
    expect(await screen.findByText(/Hay 1 por enviar/)).toBeInTheDocument()
    expect(screen.queryByRole('list')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Ver los pasos de todos modos' })).toBeNull()
  })

  it('lo que falta por enviar manda sobre las capturas a medias', async () => {
    await db.capturas.bulkPut([captura('error'), captura('borrador', { id: 'k0000000-0000-4000-8000-000000000002' })])
    await abrirInstalar()
    expect(await screen.findByText(/Hay 1 por enviar/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ver los pasos de todos modos' })).toBeNull()
  })

  it('una captura por enviar de otra persona también detiene los pasos', async () => {
    await db.capturas.put(captura('pendiente'))
    const { unmount } = abrirAyudaDeAna()
    const seccion = await screen.findByRole('region', { name: 'Instalar la app' })
    expect(await within(seccion).findByText(/Hay 1 por enviar/)).toBeInTheDocument()
    expect(within(seccion).queryByRole('list')).toBeNull()
    expect(within(seccion).getByRole('link', { name: 'Abrir Por enviar' })).toHaveAttribute('href', '/centros/pendientes')
    unmount()

    await abrirInstalar()
    expect(await screen.findByText(/Hay 1 por enviar/)).toBeInTheDocument()
    expect(screen.queryByRole('list')).toBeNull()
    expect(screen.getByRole('link', { name: 'Entrar para enviarlas' })).toHaveAttribute('href', '/entrar')
  })

  it('un movimiento de caja chica por enviar también los detiene', async () => {
    await db.cola.put({
      id: 'e0000000-0000-4000-8000-000000000001',
      tipo: TIPO_CAJA_CHICA,
      payload: { autorId: BETO },
      intentos: 0,
      estado: 'pendiente',
      ultimoError: null,
      siguienteIntento: null,
      creadoEn: '2026-12-18T16:05:00.000Z',
    })
    await abrirInstalar()
    expect(await screen.findByText(/Hay 1 por enviar/)).toBeInTheDocument()
    expect(screen.queryByRole('list')).toBeNull()
  })

  it('cuando lo pendiente se envía, aparecen los pasos', async () => {
    const pendiente = captura('pendiente')
    await db.capturas.put(pendiente)
    await abrirInstalar()
    await screen.findByText(/Hay 1 por enviar/)
    await act(() => db.capturas.update(pendiente.id, { estado: 'enviada' }))
    expect(await screen.findByText(PASO_1)).toBeInTheDocument()
    expect(screen.queryByText(/por enviar/)).toBeNull()
  })

  it('sus avisos no hablan de «tú» ni de «usted»: los leen el equipo y los clientes', async () => {
    const otra = 'k0000000-0000-4000-8000-000000000002'
    for (const estado of ['pendiente', 'borrador'] as const) {
      for (const cuantas of [1, 2]) {
        await db.capturas.clear()
        await db.capturas.bulkPut([captura(estado), captura(estado, { id: otra })].slice(0, cuantas))
        await abrirInstalar()
        const aviso = await screen.findByText(new RegExp(`Hay ${cuantas} `))
        expect(aviso.parentElement!.textContent).not.toMatch(/(?<!\p{L})(tú|tu|tus|tienes|envía|envíalas?|termínalas?|sigue|vuelve|necesitas|usted|su)(?!\p{L})/iu)
        cleanup()
      }
    }
  })

  it('en iPhone con solo capturas a medias avisa, y los pasos salen al pedirlos', async () => {
    await db.capturas.put(captura('borrador'))
    const { user } = await abrirInstalar()
    expect(await screen.findByText('Hay capturas a medias')).toBeInTheDocument()
    expect(screen.queryByRole('list')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Ver los pasos de todos modos' }))
    expect(screen.getByText(PASO_1)).toBeInTheDocument()
  })
})
