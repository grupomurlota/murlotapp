import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import { claveReporte } from '../src/features/portal/borradorReporte'
import { mensajePortal } from '../src/features/portal/usePedidoPortal'
import { avisoEnIdioma, type AvisoApp } from '../src/lib/dominio/avisos'
import { CLAVE_IDIOMA, faltantes, marcarEspacio } from '../src/lib/idioma/idioma'
import { ERROR_SIN_SENAL, UID_PRUEBA, crearClienteFalso, crearSesionFalsa, membresia } from './apoyo/clienteFalso'
import { enEspanol, enIngles } from './apoyo/ingles'
import { montarApp } from './apoyo/montar'

/* El portal en inglés (RF-POR-15): entrada, Inicio, Cuenta, avisos, Biblioteca y Salir. Datos INVENTADOS. */

const EMPRESA = { id: '00000000-0000-4000-8000-0000000000c1', nombre: 'Empresa Inventada', tipo: 'empresa', rol: 'cliente_admin' }
const GRANJA = { id: '00000000-0000-4000-8000-0000000000c2', nombre: 'Granja Inventada', tipo: 'productor', rol: 'cliente_admin' }
const AVISO = { version: 3, texto: 'Texto inventado del aviso.' }
const abierto = { estado: 'abierto', organizaciones: [EMPRESA], suyas: [EMPRESA.id], aviso: AVISO, contacto: { telefono: '2290000000', horario: 'De 9 a 5' } }
const bien = (data: unknown) => ({ data, error: null })
const hace = (horas: number) => new Date(Date.now() - horas * 3_600_000).toISOString()
const aviso = (tipo: string, titulo: string, detalle: string, horas = 1): AvisoApp => ({
  id: `${tipo}:${titulo}`, tipo, critico: false, titulo, detalle, centro_id: null, centro: null, fecha: hace(horas), ruta: '/portal',
})
const documento = { id: 'd1', titulo: 'Manual inventado', resumen: null, tipo: 'manual', version: 2, publicado_en: '2026-11-10T18:00:00Z', archivo: 'd1/2.pdf', texto: null, enlace: null }

function montar({ inicio = abierto as unknown, ruta = '/portal', avisos = [] as AvisoApp[], casos = [] as unknown[] } = {}) {
  const falso = crearClienteFalso({
    sesion: crearSesionFalsa(),
    tablas: { personas: [{ id: UID_PRUEBA, nombre: 'Rosa Prueba', activa: true }], membresias: [membresia('cliente_admin')] },
  })
  Object.assign(falso.control.respuestasRpc, {
    portal_inicio: bien(inicio),
    portal_avisos: bien({ calculado_en: hace(0), visto_hasta: hace(24), faltaron: [], avisos }),
    portal_mis_pedidos: bien({ pedidos: [], proximas: [], entregas: [] }),
    portal_mi_granja: bien([]),
    portal_incidencias: bien(casos),
    portal_biblioteca: bien([documento]),
  })
  const { router, ...app } = montarApp(falso.comoSupabase, ruta)
  return { ...falso, ...app, router, user: userEvent.setup() }
}
const amarillos = () => document.querySelectorAll('.bg-yema').length

beforeEach(async () => {
  localStorage.clear()
  await enIngles()
})
afterEach(() => {
  enEspanol()
  localStorage.clear()
  Reflect.deleteProperty(navigator, 'onLine')
  vi.restoreAllMocks()
})

it('Inicio, la barra y los títulos; el botón del final regresa al español', async () => {
  const caso = { id: 'i1', folio: 'PRUEBA01', categoria: 'entrega', urgencia: 'normal', estado: 'en_atencion', granja: null, abierta_en: hace(9), ultimo_en: hace(2), ultimo_del_equipo: true }
  localStorage.setItem(claveReporte(UID_PRUEBA, EMPRESA.id), '{"texto":"Inventado"}')
  const { user, router } = montar({ casos: [caso], avisos: [aviso('documento', 'Hay un documento nuevo', 'Uno')] })
  expect(await screen.findByText('1 case with a new reply')).toBeVisible()
  expect(await screen.findByRole('link', { name: 'Notifications: 1 new' })).toBeVisible()
  expect(screen.getByRole('link', { name: 'Continue the report' })).toBeVisible()
  const barra = within(screen.getByRole('navigation', { name: 'Portal sections' }))
  expect(barra.getAllByRole('link').map((l) => l.textContent)).toEqual(['Home', 'Library', 'Cases. New reply', 'Requests'])
  expect(document.documentElement.lang).toBe('en')
  expect([...faltantes]).toEqual([])

  await user.click(screen.getByRole('link', { name: /^Account/ }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Account' })).toBeVisible()
  expect(screen.getByRole('link', { name: 'Back to Home' })).toBeVisible()
  await waitFor(() => expect(document.title).toBe('Account · MurlotApp'))

  await act(() => router.navigate('/portal'))
  const boton = await screen.findByRole('button', { name: 'Ver en español' })
  expect(boton).toHaveClass('min-h-12')
  await user.click(boton)
  expect(await screen.findByText('1 caso con respuesta nueva')).toBeVisible()
  expect(screen.getByRole('button', { name: 'View in English' })).toHaveFocus()
  expect(localStorage.getItem(CLAVE_IDIOMA)).toBe('es')
})

it('Cuenta: organización, aviso aceptado sin traducir y otra organización con avisos', async () => {
  const { user, cliente } = montar({ inicio: { ...abierto, organizaciones: [EMPRESA, GRANJA] }, ruta: '/portal/cuenta', avisos: [aviso('caso', 'Resolvimos su caso I-1', 'Ábralo para ver la conversación.')] })
  expect(await screen.findByRole('radio', { name: /Granja Inventada.*Has new notifications/ })).toBeVisible()
  expect(screen.getByRole('button', { name: 'Ver en español' })).toBeVisible()
  await user.click(screen.getByRole('button', { name: /Privacy notice/ }))
  expect(screen.getByText(AVISO.texto)).toHaveAttribute('lang', 'es-MX')
  expect(screen.getByRole('link', { name: 'Change password' })).toBeVisible()
  expect(amarillos()).toBe(0)
  await user.click(screen.getByRole('link', { name: 'Back to Home' }))
  expect(await screen.findByRole('link', { name: 'Empresa Inventada Change organization' })).toBeVisible()
  await user.click(await screen.findByRole('button', { name: 'Switch to Granja Inventada' }))
  await waitFor(() => expect(cliente.rpc).toHaveBeenCalledWith('portal_mi_granja', { p_org: GRANJA.id }))
  expect([...faltantes]).toEqual([])
})

it('el aviso de privacidad dice, antes del texto, que está en español; aceptarlo manda lo mismo', async () => {
  const { user, control, cliente } = montar({ inicio: { ...abierto, estado: 'aviso' } })
  const nota = await screen.findByText(/^The notice is shown in Spanish, the language in which Murlota approved it\. If anything is unclear, please ask Murlota before you accept it\.$/)
  const texto = screen.getByText(AVISO.texto)
  expect(nota.compareDocumentPosition(texto) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(texto).toHaveAttribute('lang', 'es-MX')
  expect(screen.getByRole('link', { name: 'Call +52 229 000 0000' })).toHaveAttribute('href', 'tel:+522290000000')
  expect(screen.getByText('Hours: De 9 a 5')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Ver en español' })).toBeVisible()
  expect(amarillos()).toBe(1)
  control.respuestasRpc.portal_inicio = bien(abierto)
  await user.click(screen.getByRole('button', { name: 'I accept' }))
  await waitFor(() => expect(cliente.rpc).toHaveBeenCalledWith('portal_aceptar_aviso', { p_version: 3 }))
  expect(await screen.findByRole('navigation', { name: 'Portal sections' })).toBeVisible()
  expect([...faltantes]).toEqual([])
})

it('en español el aviso no lleva esa nota', async () => {
  enEspanol()
  montar({ inicio: { ...abierto, estado: 'aviso' } })
  expect(await screen.findByRole('button', { name: 'Acepto' })).toBeVisible()
  expect(screen.queryByText(/idioma en que Murlota/)).toBeNull()
})

it('cerrado: lo dice, y se puede cambiar de idioma ahí mismo', async () => {
  localStorage.setItem(claveReporte(UID_PRUEBA, EMPRESA.id), '{"texto":"Inventado"}')
  const { user } = montar({ inicio: { estado: 'cerrado', organizaciones: [], suyas: [EMPRESA.id], aviso: null } })
  expect(await screen.findByRole('heading', { name: 'The portal is not open for you right now' })).toBeVisible()
  expect(
    screen.getByText(
      'So is the report you have not sent, on this phone. When it opens, sign in with this same email and password. If you have questions, talk to your contact at Grupo Murlota.',
    ),
  ).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Check again' }))
  expect(await screen.findByText('It is still closed for now.')).toBeVisible()
  expect([...faltantes]).toEqual([])
  await user.click(screen.getByRole('button', { name: 'Ver en español' }))
  expect(await screen.findByRole('heading', { name: 'Por ahora el portal no está abierto para usted' })).toBeVisible()
})

it('la Biblioteca dice en qué idioma están los documentos, y sin señal lo explica', async () => {
  const { user } = montar({ ruta: '/portal/biblioteca' })
  expect(await screen.findByText('Manual, version 2, 10 November 2026')).toBeVisible()
  expect(screen.getByText('Documents are in the language they were written in.')).toBeVisible()
  // Sin `caches` en las pruebas, guardar falla y lo dice.
  await user.click(screen.getByRole('button', { name: 'Save to read without a signal Manual inventado' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('We could not save it.')
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  act(() => void window.dispatchEvent(new Event('offline')))
  expect(await screen.findByText(/^You have no documents saved on this phone/)).toBeVisible()
  expect(screen.getByText('No signal.')).toBeVisible()
  expect([...faltantes]).toEqual([])
})

it('Salir: con un reporte sin enviar, lo amarillo es seguir con él', async () => {
  localStorage.setItem(claveReporte(UID_PRUEBA, EMPRESA.id), '{"texto":"Inventado"}')
  const { user } = montar()
  await user.click(await screen.findByRole('link', { name: /^Account/ }))
  await user.click(await screen.findByRole('link', { name: 'Sign out' }))
  expect(await screen.findByRole('heading', { name: 'Do you want to sign out?' })).toBeVisible()
  expect(screen.getByText('You have an unsent report')).toBeVisible()
  expect(screen.getByText('If you sign out, it will be deleted.')).toBeVisible()
  expect(document.querySelector('.bg-yema')).toHaveTextContent('Continue the report')
  expect(screen.getByRole('button', { name: 'Sign out' })).toBeVisible()
  expect([...faltantes]).toEqual([])
})

describe('Avisos', () => {
  it('se separan, se marcan como vistos igual, y el título de un documento no se traduce', async () => {
    const avisos = [aviso('documento', 'Hay un documento nuevo', 'Será el 3 dic.'), aviso('caso', 'Le respondimos en su caso I-UNO', 'Ábralo para ver la conversación.', 72)]
    const { cliente } = montar({ ruta: '/portal/avisos', avisos })
    expect(await screen.findByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible()
    expect(await screen.findByRole('region', { name: 'New' })).toBeVisible()
    const de = (seccion: string) => within(screen.getByRole('region', { name: seccion })).getAllByRole('link').map((l) => l.textContent)
    expect(de('New')).toEqual([expect.stringContaining('There is a new documentSerá el 3 dic.')])
    expect(de('Earlier')).toEqual(['We replied to your case I-UNOOpen it to see the conversation.3 days ago'])
    await waitFor(() => expect(cliente.rpc).toHaveBeenCalledWith('portal_marcar_avisos_vistos', { p_org: EMPRESA.id, p_hasta: expect.any(String) }))
    expect([...faltantes]).toEqual([])
  })

  it('si falla lo dice', async () => {
    const { control } = montar()
    await screen.findByRole('link', { name: 'Notifications. None new' })
    control.respuestasRpc.portal_avisos = { data: null, error: ERROR_SIN_SENAL }
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    await userEvent.click(screen.getByRole('link', { name: 'Notifications. None new' }))
    expect(await screen.findByText('It could not be updated')).toBeVisible()
    expect(screen.getByText(/^This list is from today at \d+:\d\d\.$/)).toBeVisible()
    expect(screen.getByText('What happened in the last 30 days appears here.')).toBeVisible()
    expect([...faltantes]).toEqual([])
  })

  // Cada frase de `portal_avisos` (0046).
  it.each([
    ['caso', 'Resolvimos su caso I-1', 'Ábralo para ver la conversación.', 'We resolved your case I-1', 'Open it to see the conversation.'],
    ['caso', 'Registramos el problema que nos contó: caso I-1', 'Ábralo para ver lo que anotamos. Si algo no es correcto, escríbanos ahí.', 'We recorded the problem you told us about: case I-1', 'Open it to see what we wrote down. If something is not right, write to us there.'],
    ['solicitud', 'Su cotización de la solicitud S-1 está lista', 'Ábrala para revisarla.', 'Your quote for request S-1 is ready', 'Open it to review it.'],
    ['solicitud', 'La cotización de su solicitud S-1 ya no está vigente', 'Si todavía la necesita, pídanos una nueva desde la solicitud.', 'The quote for your request S-1 is no longer valid', 'If you still need it, ask us for a new one from the request.'],
    ['solicitud', 'Registramos la solicitud que nos hizo: S-1', 'Ábrala para ver lo que anotamos.', 'We recorded the request you made: S-1', 'Open it to see what we wrote down.'],
    ['solicitud', 'Programamos la entrega de su solicitud S-1', 'Es para el 5 ene.', 'We scheduled the delivery of your request S-1', 'It is set for 5 Jan.'],
    ['solicitud', 'Entregamos su solicitud S-1', 'Ábrala para ver qué incluyó.', 'We delivered your request S-1', 'Open it to see what it included.'],
    ['solicitud', 'Cancelamos su solicitud S-1', 'Si tiene dudas, escríbanos en Incidencias.', 'We canceled your request S-1', 'If you have questions, write to us in Cases.'],
    ['entrega', 'Entregamos su pedido de Comedor (Norte)', 'Fue el 18 dic.', 'We delivered your order for Comedor (Norte)', 'It was on 18 Dec.'],
    ['entrega', 'No habrá entrega en Comedor', 'Era la del 1 ago.', 'There will be no delivery at Comedor', 'It was the one for 1 Aug.'],
    ['entrega', 'Sí habrá entrega en Comedor', 'Será el 2 abr.', 'There will be a delivery at Comedor after all', 'It will be on 2 Apr.'],
    ['entrega', 'Cambió la fecha de una entrega de Comedor', 'Era el 30 dic. Será el 2 ene.', 'The date of a delivery for Comedor changed', 'It was set for 30 Dec. It will now be on 2 Jan.'],
    ['documento', 'Actualizamos un documento', 'Título inventado', 'We updated a document', 'Título inventado'],
    ['seguimiento', 'Registramos una visita a La Loma', 'Del 3 sep.', 'We recorded a visit to La Loma', 'On 3 Sep.'],
    ['seguimiento', 'Registramos una capacitación de La Loma', 'Del 3 sep.', 'We recorded a training session for La Loma', 'On 3 Sep.'],
    ['nuevo_tipo', 'Una frase que la app no conoce', 'Otra.', 'Una frase que la app no conoce', 'Otra.'],
  ])('%s: %s', (tipo, titulo, detalle, title, detail) => {
    const original = aviso(tipo, titulo, detalle)
    // Fuera del portal, y en español, queda igual.
    expect(avisoEnIdioma(original)).toBe(original)
    marcarEspacio(true)
    try {
      expect(avisoEnIdioma(original)).toEqual({ ...original, titulo: title, detalle: detail })
    } finally {
      marcarEspacio(false)
    }
    expect([...faltantes]).toEqual([])
  })
})

it('por qué no se guardó: lo que explica la base también se traduce; lo desconocido sale como llegó', () => {
  marcarEspacio(true)
  try {
    expect(mensajePortal({ code: '22023', message: 'Esta solicitud ya no se puede confirmar.' })).toBe('This request can no longer be confirmed.')
    expect(mensajePortal({ code: '22023', message: 'Algo nuevo.' })).toBe('Algo nuevo.')
    expect(mensajePortal({ code: '42501', message: 'no' })).toBe('You cannot make this change.')
    expect(mensajePortal({ code: 'XX000', message: 'no' })).toBe('We could not save the change. Please try again in a moment.')
  } finally {
    marcarEspacio(false)
  }
  expect([...faltantes]).toEqual([])
})
