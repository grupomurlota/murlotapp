import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { AvisoApp, Bandeja } from '../src/lib/dominio/avisos'
import { crearClienteFalso, crearSesionFalsa, membresia, RESPUESTA_SIN_FUNCION, UID_PRUEBA, type Respuesta } from './apoyo/clienteFalso'
import { montarApp } from './apoyo/montar'

/* Avisos de los clientes en el portal (RF-AVI-01). Datos INVENTADOS. */
const GRANJA = { id: '00000000-0000-4000-8000-0000000000c1', nombre: 'Granja Inventada', tipo: 'productor', rol: 'cliente_admin' }
const EMPRESA = { id: '00000000-0000-4000-8000-0000000000c2', nombre: 'Empresa Inventada', tipo: 'empresa', rol: 'cliente_usuario' }
const hace = (horas: number) => new Date(Date.now() - horas * 3_600_000).toISOString()
const aviso = (id: string, horas: number, mas: Partial<AvisoApp> = {}): AvisoApp => ({
  id, tipo: 'caso', critico: false, titulo: `Le respondimos en su caso ${id}`, detalle: 'Ábralo para ver la conversación.', centro_id: null, centro: null, fecha: hace(horas), ruta: '/portal/incidencias', ...mas,
})
const bandeja = (mas: Partial<Bandeja> = {}): Bandeja => ({
  calculado_en: hace(0), visto_hasta: hace(24), faltaron: [], avisos: [aviso('I-UNO', 1), aviso('I-DOS', 2), aviso('I-TRES', 72)], ...mas,
})
const bien = (data: unknown): Respuesta => ({ data, error: null })

/** `avisos`: lo que contesta `portal_avisos` para cada organización. */
function abrir(ruta: string, avisos: Respuesta | Record<string, Respuesta> = bien(bandeja())) {
  const falso = crearClienteFalso({
    sesion: crearSesionFalsa(),
    tablas: { personas: [{ id: UID_PRUEBA, nombre: 'Rosa Prueba', activa: true }], membresias: [membresia('cliente_admin')] },
  })
  Object.assign(falso.control.respuestasRpc, {
    portal_inicio: bien({ estado: 'abierto', organizaciones: [GRANJA, EMPRESA], aviso: { version: 1, texto: 'Aviso inventado.' } }),
    portal_mi_granja: bien([]),
    portal_mis_pedidos: bien({ pedidos: [], proximas: [], entregas: [] }),
    portal_incidencias: bien([]),
  })
  const respuestas = { avisos }
  const original = falso.cliente.rpc.getMockImplementation()!
  falso.cliente.rpc.mockImplementation((async (nombre: string, p: { p_org: string }) => {
    if (nombre !== 'portal_avisos') return original(nombre)
    return 'data' in respuestas.avisos ? respuestas.avisos : (respuestas.avisos as Record<string, Respuesta>)[p.p_org]
  }) as typeof original)
  const { router } = montarApp(falso.comoSupabase, ruta)
  const llamadas = (nombre: string) => (falso.cliente.rpc.mock.calls as unknown as [string, unknown][]).filter(([n]) => n === nombre).map(([, p]) => p)
  return { control: falso.control, respuestas, router, llamadas, user: userEvent.setup() }
}
const sinSenal = (valor: boolean) => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(!valor)
  act(() => void window.dispatchEvent(new Event(valor ? 'offline' : 'online')))
}
const renglones = (seccion: string) => within(screen.getByRole('region', { name: seccion })).getAllByRole('link').map((a) => a.textContent)

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

it('la campana dice cuántos hay; la página los separa, los marca como vistos y cada uno lleva a su pantalla', async () => {
  const lista = bandeja()
  const { llamadas, router, user } = abrir('/portal', bien(lista))
  await user.click(await screen.findByRole('link', { name: 'Avisos: 2 nuevos' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Avisos' })).toBeInTheDocument()
  expect(renglones('Nuevos')).toEqual([expect.stringContaining('I-UNO'), expect.stringContaining('I-DOS')])
  expect(renglones('Anteriores')).toEqual([expect.stringContaining('Hace 3 días')])
  expect(screen.getByText('De los últimos 30 días')).toBeInTheDocument()
  await waitFor(() => expect(llamadas('portal_marcar_avisos_vistos')).toContainEqual({ p_org: GRANJA.id, p_hasta: lista.calculado_en }))
  // Siguen en «Nuevos» mientras la página está abierta; ninguno es botón amarillo.
  expect(renglones('Nuevos')).toHaveLength(2)
  expect(document.querySelectorAll('main .bg-yema')).toHaveLength(0)
  await user.click(screen.getByRole('link', { name: /I-UNO/ }))
  expect(router.state.location.pathname).toBe('/portal/incidencias')
  expect(await screen.findByRole('link', { name: 'Avisos. Ninguno nuevo' })).toBeInTheDocument()
})

it('si la marca de vistos no llega, se manda otra vez antes de la siguiente lectura', async () => {
  const lista = bandeja()
  const { control, llamadas } = abrir('/portal/avisos', bien(lista))
  control.respuestasRpc.portal_marcar_avisos_vistos = { data: null, error: { code: '', message: 'Failed to fetch' } }
  const marca = { p_org: GRANJA.id, p_hasta: lista.calculado_en }
  // Al abrir la página se lee otra vez: ahí va el primer reintento, que también falla.
  await waitFor(() => expect(llamadas('portal_marcar_avisos_vistos')).toEqual([marca, marca]))
  control.respuestasRpc.portal_marcar_avisos_vistos = bien(null)
  const volver = () => act(() => void document.dispatchEvent(new Event('visibilitychange')))
  volver()
  await waitFor(() => expect(llamadas('portal_marcar_avisos_vistos')).toEqual([marca, marca, marca]))
  // Ya confirmada, no se repite.
  const lecturas = llamadas('portal_avisos').length
  volver()
  await waitFor(() => expect(llamadas('portal_avisos').length).toBeGreaterThan(lecturas))
  expect(llamadas('portal_marcar_avisos_vistos')).toHaveLength(3)
})

it('al cambiar de organización enseña solo los de esa', async () => {
  const { user, router } = abrir('/portal/cuenta', {
    [GRANJA.id]: bien(bandeja()),
    [EMPRESA.id]: bien(bandeja({ visto_hasta: null, avisos: [aviso('e1', 1, { tipo: 'entrega', titulo: 'Entregamos su pedido de Comedor Inventado', ruta: '/portal' })] })),
  })
  await user.click(await screen.findByRole('radio', { name: /Empresa Inventada/ }))
  await act(() => router.navigate('/portal/avisos'))
  expect(await screen.findByText('Entregamos su pedido de Comedor Inventado')).toBeInTheDocument()
  expect(screen.queryByText(/I-UNO/)).not.toBeInTheDocument()
})

it('con dos organizaciones, la barra lleva a cambiar, y se dice cuál de las otras tiene avisos nuevos', async () => {
  const { user, router } = abrir('/portal', {
    [GRANJA.id]: bien(bandeja({ avisos: [] })),
    [EMPRESA.id]: bien(bandeja()),
  })
  expect(await screen.findByText('Hay avisos nuevos en Empresa Inventada')).toBeVisible()
  await user.click(screen.getByRole('link', { name: 'Granja Inventada Cambiar de organización' }))
  expect(router.state.location.pathname).toBe('/portal/cuenta')
  expect(await screen.findByRole('radio', { name: /Empresa Inventada.*Tiene avisos nuevos/ })).toBeInTheDocument()
  expect(screen.getByRole('radio', { name: 'Granja Inventada' })).toBeChecked()

  await act(() => router.navigate('/portal'))
  await user.click(await screen.findByRole('button', { name: 'Cambiar a Empresa Inventada' }))
  expect(await screen.findByRole('link', { name: 'Avisos: 2 nuevos' })).toBeInTheDocument()
  expect(screen.queryByText(/^Hay avisos nuevos en/)).toBeNull()
  expect(document.getElementById('contenido')).toHaveFocus()
})

it('lo ya visto de la otra organización no se anuncia, y si falla tampoco', async () => {
  const { llamadas } = abrir('/portal', { [GRANJA.id]: bien(bandeja()), [EMPRESA.id]: { data: null, error: { code: 'XX000', message: 'falla inventada' } } })
  expect(await screen.findByRole('link', { name: 'Avisos: 2 nuevos' })).toBeInTheDocument()
  await waitFor(() => expect(llamadas('portal_avisos')).toContainEqual({ p_org: EMPRESA.id }))
  expect(screen.queryByText(/^Hay avisos nuevos en/)).toBeNull()
  expect(screen.queryByRole('alert')).toBeNull()
})

it('si la base todavía no tiene la función, no hay campana ni error, y la página regresa a Inicio', async () => {
  const { llamadas, router } = abrir('/portal/avisos', RESPUESTA_SIN_FUNCION)
  await waitFor(() => expect(router.state.location.pathname).toBe('/portal'))
  expect(llamadas('portal_avisos').length).toBeGreaterThan(0)
  expect(screen.queryByRole('link', { name: /^Avisos/ })).not.toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('si falla, lo dice de usted y se puede reintentar', async () => {
  const { respuestas, user } = abrir('/portal/avisos', { data: null, error: { code: 'XX000', message: 'falla inventada' } })
  expect(await screen.findByText('No pudimos leer sus avisos')).toBeInTheDocument()
  expect(screen.getByText('Revise su conexión e intente de nuevo.')).toBeInTheDocument()
  respuestas.avisos = bien(bandeja({ avisos: [] }))
  await user.click(screen.getByRole('button', { name: 'Reintentar' }))
  expect(await screen.findByText('No hay avisos')).toBeInTheDocument()
  expect(screen.getByText('Aquí aparece lo que pasó en los últimos 30 días.')).toBeInTheDocument()
})

it('sin señal lo dice, y aparecen solos cuando vuelve', async () => {
  const { respuestas } = abrir('/portal/avisos', { data: null, error: { code: 'XX000', message: 'falla inventada' } })
  await screen.findByText('No pudimos leer sus avisos')
  sinSenal(true)
  expect(await screen.findByText('Necesita señal para ver sus avisos')).toBeInTheDocument()
  expect(screen.getByText('Aparecen solos cuando vuelva.')).toBeInTheDocument()
  respuestas.avisos = bien(bandeja())
  sinSenal(false)
  expect(await screen.findByText(/I-UNO/)).toBeInTheDocument()
})
