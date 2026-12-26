import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import { mensajeErrorCaso } from '../src/features/casos/enviar'
import { claveReporte, leerReporte } from '../src/features/portal/borradorReporte'
import { textoEstado, textoProveedor } from '../src/features/portal/datosSolicitudes'
import { CATEGORIAS_CASO, NOMBRE_CATEGORIA_CASO } from '../src/lib/dominio/casos'
import { POR_MEDIO, type Medio } from '../src/lib/dominio/medios'
import { CATEGORIAS_CATALOGO, cantidadConUnidad, enPesos, resumenProductos, unidadParaLeer, type EstadoSolicitud } from '../src/lib/dominio/solicitudes'
import ingles from '../src/lib/idioma/en'
import { faltantes, marcarEspacio, t } from '../src/lib/idioma/idioma'
import { crearClienteFalso, crearSesionFalsa, membresia, UID_PRUEBA, type Respuesta } from './apoyo/clienteFalso'
import { enEspanol, enIngles } from './apoyo/ingles'
import { montarApp } from './apoyo/montar'

/* Casos, solicitudes y cotizaciones del portal en inglés (RF-POR-15). Datos INVENTADOS; los montos son 1, 2 y 3. */

const ORG = '00000000-0000-4000-8000-0000000000c1'
const GRANJA = '00000000-0000-4000-8000-0000000000d1'
const id = (n: number) => `00000000-0000-4000-8000-0000000001${String(n).padStart(2, '0')}`
const bien = (data: unknown): Respuesta => ({ data, error: null })
const mal = (code: string, message: string): Respuesta => ({ data: null, error: { code, message } })
const SIN_SENAL = mal('', 'TypeError: Failed to fetch')
const DIA = '2026-01-05T18:05:00Z'

const caso = (n: number, cambios: object = {}) => ({
  id: id(n), folio: `C-${n}`, categoria: 'equipo', urgencia: 'normal', estado: 'abierta', granja: 'Los Mezquites', abierta_en: DIA, ultimo_en: DIA, ultimo_del_equipo: false,
  organizacion_id: ORG, calificacion: null, mensajes: [{ id: id(90), del_cliente: true, texto: 'Se rompió un bebedero', fotos: [], enviado_en: DIA }], ...cambios,
})
const solicitud = (n: number, cambios: object = {}) => ({
  id: id(n), folio: `S-${n}`, estado: 'recibida', fecha_deseada: null, fecha_programada: null, creada_en: DIA, productos: ['Alimento Prueba'], medio: null, cotizacion: null,
  granja: 'Los Mezquites', lugar_entrega: null, notas: null, se_puede_cancelar: false,
  lineas: [{ nombre: 'Alimento Prueba', cantidad: 2, unidad: 'costales de 40 kg', vende_murlota: true, proveedor_recomendado: null }], ...cambios,
})
const producto = (n: number, cambios: object = {}) => ({ id: id(n), nombre: `Producto ${n}`, categoria: 'insumo', unidad: 'piezas', vende_murlota: true, proveedor_recomendado: null, ...cambios })

async function abrir(ruta: string, respuestas: Record<string, Respuesta> = {}, granjas = ['Los Mezquites', 'El Tejocote']) {
  await enIngles()
  const falso = crearClienteFalso({
    sesion: crearSesionFalsa(),
    tablas: { personas: [{ id: UID_PRUEBA, nombre: 'Rosa Prueba', activa: true }], membresias: [membresia('cliente_admin')] },
  })
  const organizacion = { id: ORG, nombre: 'Cliente Inventado', tipo: 'productor', rol: 'cliente_admin' }
  Object.assign(falso.control.respuestasRpc, {
    portal_inicio: bien({ estado: 'abierto', organizaciones: [organizacion], aviso: { version: 1, texto: 'Aviso inventado.' } }),
    portal_mi_granja: bien(granjas.map((nombre, i) => ({ id: i ? id(80 + i) : GRANJA, nombre, vacunas: [], parvadas: [] }))),
    portal_incidencias: bien([]),
    portal_solicitudes: bien([]),
    portal_avisos: bien({ calculado_en: new Date().toISOString(), visto_hasta: null, faltaron: [], avisos: [] }),
    ...respuestas,
  })
  Object.assign(falso.cliente, { storage: { from: () => ({ upload: async () => ({ data: {}, error: null }) }) } })
  const { router } = montarApp(falso.comoSupabase, ruta)
  const enviado = (funcion: string) => (falso.cliente.rpc.mock.calls as unknown as [string, unknown][]).filter(([nombre]) => nombre === funcion).map(([, valores]) => valores)
  return { user: userEvent.setup({ applyAccept: false }), respuestas: falso.control.respuestasRpc, enviado, router }
}
const boton = (name: string | RegExp) => screen.findByRole('button', { name })

beforeEach(() => {
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:prueba')
  vi.stubGlobal('createImageBitmap', async () => ({ width: 40, height: 30, close: () => undefined }))
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      getContext = () => ({ fillStyle: '', fillRect: () => undefined, drawImage: () => undefined })
      convertToBlob = async () => new Blob([new Uint8Array(20)], { type: 'image/jpeg' })
    },
  )
})
afterEach(() => {
  cleanup()
  act(enEspanol)
  marcarEspacio(false)
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  expect([...faltantes]).toEqual([])
})

describe('Casos en inglés', () => {
  it('se reporta en tres pasos; lo que se guarda y se envía no cambia', async () => {
    const { user, respuestas, enviado } = await abrir('/portal/incidencias/nueva', { portal_abrir_incidencia: SIN_SENAL })
    expect(await screen.findByRole('heading', { name: /What is happening\?/ })).toBeVisible()
    await screen.findByRole('radio', { name: 'It is not about a farm' })
    await user.click(await boton('Next'))
    for (const falta of ['Please choose what is happening.', 'Please choose the farm.', 'Please write what is happening.']) expect(screen.getByText(falta)).toBeVisible()
    await user.click(screen.getByRole('radio', { name: 'Equipment or facilities' }))
    await user.click(screen.getByRole('radio', { name: 'Los Mezquites' }))
    await user.type(screen.getByLabelText(/Tell us what is happening/), 'A drinker broke')
    await user.click(await boton('Next'))

    await user.upload(await screen.findByLabelText('Add photos'), Array.from({ length: 4 }, () => new File([new Uint8Array(10)], 'foto.jpg', { type: 'image/jpeg' })))
    expect(await screen.findByText('You already have 3 photos')).toBeVisible()
    expect(screen.getByText('You can add up to 3 photos. The others were not added.')).toBeVisible()
    expect(screen.getByRole('img', { name: 'Photo 1' })).toBeInTheDocument()
    await user.click(await boton('Remove photo 3'))
    expect(screen.getByLabelText('Add another photo')).toBeInTheDocument()
    await user.click(await boton('Next'))
    await user.click(await screen.findByRole('radio', { name: 'It is urgent' }))
    expect(screen.getByText('Send it and please also call your contact at Grupo Murlota.')).toBeVisible()
    await user.click(await boton('Send'))
    expect(await screen.findByText(/^There is no signal\. What you wrote is saved on this phone.*The photos are not saved\.$/)).toBeVisible()
    expect(leerReporte(UID_PRUEBA, ORG)).toMatchObject({ categoria: 'equipo', granja: GRANJA, texto: 'A drinker broke', urgencia: 'urgente' })

    Object.assign(respuestas, { portal_abrir_incidencia: bien(null), portal_incidencia: bien(caso(1, { urgencia: 'urgente' })) })
    await user.click(await boton('Send'))
    expect(await screen.findByText('We received your report')).toBeVisible()
    expect(screen.getByText('Your reference number is C-1. We reply during office hours.')).toBeVisible()
    expect(enviado('portal_abrir_incidencia').at(-1)).toMatchObject({ p: { organizacion_id: ORG, granja_id: GRANJA, categoria: 'equipo', urgencia: 'urgente', texto: 'A drinker broke' } })
  })

  it('el reporte que quedó en el celular se retoma o se empieza de nuevo', async () => {
    localStorage.setItem(
      claveReporte(UID_PRUEBA, ORG),
      JSON.stringify({ categoria: 'entrega', granja: GRANJA, texto: 'Falta un bulto', urgencia: 'normal', fecha: DIA, intento: null, sinRespuesta: false }),
    )
    const { user } = await abrir('/portal/incidencias/nueva')
    expect(await screen.findByText('Here is what you wrote on 5 January 2026. Photos are not saved: please add them again.')).toBeVisible()
    expect(screen.getByRole('radio', { name: 'Deliveries' })).toBeChecked()
    await user.click(await boton('Start over'))
    expect(screen.getByText('What you wrote will be deleted and will not be sent.')).toBeVisible()
    await user.click(await boton('Yes, delete what I wrote'))
    expect(screen.getByLabelText(/Tell us what is happening/)).toHaveValue('')
  })

  it('la lista dice en qué va cada uno', async () => {
    const casos = [
      caso(1, { ultimo_del_equipo: true, estado: 'esperando_cliente' }),
      caso(2, { categoria: 'sanitaria', estado: 'en_atencion', medio: 'llamada' }),
      caso(3, { estado: 'cerrada' }),
    ]
    await abrir('/portal/incidencias', { portal_incidencias: bien(casos) })
    const abiertos = within(await screen.findByRole('list', { name: 'Open cases' }))
    expect(abiertos.getByRole('link', { name: /Equipment or facilities.*Los Mezquites, Case C-1/ })).toHaveTextContent(/Last message: 5 January 2026 at 12:05.*New reply.*Waiting for your reply/)
    expect(abiertos.getByRole('link', { name: /Bird health/ })).toHaveTextContent(/Recorded by Murlota at your request.*In progress/)
    expect(screen.getByText('Closed')).toBeVisible()
    expect(screen.getByText('1 case')).toBeVisible()
  })

  it('sin casos, y cuando no se pudieron traer', async () => {
    const { respuestas, router } = await abrir('/portal/incidencias')
    expect(await screen.findByText('No cases yet')).toBeVisible()
    respuestas.portal_incidencia = mal('XX000', 'falla')
    await act(() => router.navigate(`/portal/incidencias/${id(1)}`))
    expect(await screen.findByText('We could not load your case.')).toBeVisible()
    respuestas.portal_incidencia = mal('42501', 'no')
    await userEvent.click(await boton('Try again'))
    expect(await screen.findByText('We could not find this case')).toBeVisible()
    expect(screen.getByRole('link', { name: 'See my cases' })).toBeVisible()
  })

  it('se contesta, y ya resuelto se califica y se cierra', async () => {
    const resuelto = caso(1, { estado: 'resuelta', medio: 'visita', mensajes: [...caso(1).mensajes, { id: id(91), del_cliente: false, texto: 'Ya quedó', fotos: [], enviado_en: DIA }] })
    const { user, respuestas, enviado } = await abrir(`/portal/incidencias/${id(1)}`, { portal_incidencia: bien(resuelto), portal_cerrar_incidencia: mal('22023', 'Este caso ya está cerrado.') })
    expect(await screen.findByText('We recorded it at your request, during a visit, 5 January 2026 at 12:05')).toBeVisible()
    const conversacion = within(screen.getByRole('region', { name: 'Conversation' }))
    expect(conversacion.getByText('What you told us')).toBeVisible()
    expect(conversacion.getByText('Murlota team')).toBeVisible()
    // Lo que escribió una persona no se traduce.
    expect(conversacion.getByText('Ya quedó')).toBeVisible()

    await user.click(await boton('No, I still have the problem'))
    await user.click(await boton('Send message'))
    expect(screen.getByText('Please write a message or add a photo.')).toBeVisible()
    await user.type(screen.getByLabelText(/Your message/), 'Still leaking')
    await user.click(await boton('Send message'))
    expect(await screen.findByText('We sent your message. We reply during office hours.')).toBeVisible()
    expect(enviado('portal_responder_incidencia')).toMatchObject([{ p: { incidencia_id: id(1), texto: 'Still leaking' } }])

    await user.click(await boton('It is resolved, close the case'))
    await user.click(screen.getByRole('radio', { name: '4' }))
    await user.click(await boton('Yes, close the case'))
    expect(await screen.findByText('This case is already closed.')).toBeVisible()
    Object.assign(respuestas, { portal_cerrar_incidencia: bien(null), portal_incidencia: bien({ ...resuelto, estado: 'cerrada', calificacion: 4 }) })
    await user.click(await boton('Yes, close the case'))
    expect(await screen.findByText('Thank you. This case is now closed.')).toBeVisible()
    expect(screen.getByText('Your rating: 4 out of 5.')).toBeVisible()
    expect(enviado('portal_cerrar_incidencia').at(-1)).toEqual({ p_id: id(1), p_calificacion: 4 })
  })
})

describe('Solicitudes en inglés', () => {
  it('se pide con lo mismo de siempre y al llegar se dice el folio', async () => {
    const catalogo = [
      producto(1, { nombre: 'Alimento Prueba', unidad: 'costales de 40 kg' }),
      producto(2, { nombre: 'Báscula Prueba', categoria: 'equipo', vende_murlota: false, proveedor_recomendado: 'Proveedor Inventado' }),
      ...Array.from({ length: 9 }, (_, i) => producto(i + 3)),
    ]
    const { user, respuestas, enviado } = await abrir('/portal/solicitudes', { portal_catalogo: bien(catalogo), portal_crear_solicitud: mal('22023', 'Un producto está repetido en la solicitud.') })
    expect(await screen.findByText('No requests yet')).toBeVisible()
    await user.click(screen.getByRole('link', { name: 'Make a request' }))
    expect(await screen.findByRole('form', { name: 'New request' })).toBeVisible()
    expect(screen.getByRole('region', { name: 'Supplies' })).toBeVisible()
    expect(screen.getByText('You have not chosen any products yet.')).toBeVisible()
    await user.type(screen.getByLabelText('Search for a product'), 'nada')
    expect(screen.getByText('No product matches your search.')).toBeVisible()
    await user.click(await boton('Send request'))
    expect(screen.getByText('Please choose at least one product.')).toBeVisible()
    expect(screen.getByText('Please choose which farm it is for.')).toBeVisible()
    await user.clear(screen.getByLabelText('Search for a product'))

    await user.click(screen.getByRole('checkbox', { name: 'Báscula Prueba' }))
    expect(screen.getByText('Murlota does not sell it, so it will not be in the quote. We recommend: Proveedor Inventado.')).toBeVisible()
    await user.click(await boton('Send request'))
    expect(screen.getByText('Please also choose at least one product sold by Murlota.')).toBeVisible()
    await user.click(screen.getByRole('checkbox', { name: 'Báscula Prueba' }))
    await user.click(screen.getByRole('checkbox', { name: 'Alimento Prueba' }))
    expect(screen.getByText('1 product chosen')).toBeVisible()
    await user.click(await boton('Send request'))
    expect(screen.getByText('Write how much you need, with a number greater than zero.')).toBeVisible()
    expect(screen.getByText('sacks of 40 kg')).toBeVisible()
    await user.type(screen.getByLabelText('Quantity of Alimento Prueba'), '2')
    await user.click(screen.getByRole('radio', { name: 'None of my farms' }))
    await user.type(screen.getByLabelText(/Anything else we should know\?/), 'Ring the bell')
    await user.click(await boton('Send request'))
    expect(await screen.findByText('What you wrote is still here.')).toBeVisible()
    expect(screen.queryByText(/producto está repetido/)).toBeNull()

    Object.assign(respuestas, { portal_crear_solicitud: bien({ folio: 'S-1' }), portal_solicitud: bien(solicitud(1)) })
    await user.click(await boton('Send request'))
    expect(await screen.findByText('We received your request. Your reference number is S-1. We reply during office hours.')).toBeVisible()
    expect(enviado('portal_crear_solicitud').at(-1)).toEqual({
      p: { id: expect.any(String), organizacion_id: ORG, granja_id: null, fecha_deseada: null, lugar_entrega: null, notas: 'Ring the bell', lineas: [{ producto_id: id(1), cantidad: 2 }] },
    })
  })

  it('la lista separa lo que sigue de lo anterior', async () => {
    const lista = [solicitud(1, { productos: ['Uno', 'Dos', 'Tres', 'Cuatro'] }), solicitud(2, { estado: 'programada', fecha_programada: '2026-01-09', medio: 'correo' }), solicitud(3, { estado: 'cancelada' })]
    await abrir('/portal/solicitudes', { portal_solicitudes: bien(lista) })
    const enCurso = within(await screen.findByRole('region', { name: 'In progress' }))
    expect(enCurso.getByRole('link', { name: /Uno, Dos and 2 more/ })).toHaveTextContent(/Received\. The quote is pending\..*Reference number S-1, 5 Jan/)
    expect(enCurso.getByRole('link', { name: /Alimento Prueba/ })).toHaveTextContent(/Delivery scheduled for 9 January 2026\..*Recorded by Murlota at your request/)
    expect(within(screen.getByRole('region', { name: 'Earlier' })).getByText('Canceled.')).toBeVisible()
  })

  it('la cotización se acepta, y la solicitud se cancela', async () => {
    const cotizacion = { id: id(50), numero: 'COT-1', conceptos: [{ descripcion: 'Alimento Prueba', cantidad: 1, unidad: 'costales de 40 kg', importe: 3 }], total: 3, vigente_hasta: '2099-01-09', aceptada_en: null }
    const cotizada = solicitud(1, { estado: 'cotizada', cotizacion: 'vigente', se_puede_cancelar: true, medio: 'llamada', fecha_deseada: '2026-01-09', notas: 'Tocar el timbre' })
    const { user, enviado } = await abrir(`/portal/solicitudes/${id(1)}`, { portal_solicitud: bien(cotizada), portal_cotizacion: bien(cotizacion) })
    expect(await screen.findByText('Your quote is ready. Please review it.')).toBeVisible()
    expect(screen.getByRole('heading', { name: 'Request S-1' })).toBeVisible()
    const quote = within(screen.getByRole('list', { name: 'Quote items' }))
    expect(quote.getByText('1 sack of 40 kg')).toBeVisible()
    expect(quote.getAllByText('MX$3.00')).toHaveLength(2)
    expect(screen.getByText('2 sacks of 40 kg')).toBeVisible()
    expect(screen.getByText('We recorded it at your request').nextSibling).toHaveTextContent('by phone, on 5 January 2026')
    expect(screen.getByText('Requested for').nextSibling).toHaveTextContent('9 January 2026')
    expect(screen.getByText('What you told us').nextSibling).toHaveTextContent('Tocar el timbre')
    expect(screen.getByText('You can accept it until 9 January 2099.')).toBeVisible()

    await user.click(await boton('Accept the quote'))
    expect(screen.getByText('Accept the quote for MX$3.00?')).toBeVisible()
    await user.click(await boton('Yes, accept'))
    expect(await screen.findByText('You accepted the quote. You will see the delivery date here.')).toBeVisible()
    expect(enviado('portal_aceptar_cotizacion')).toEqual([{ p_cotizacion: id(50) }])
    await user.click(await boton('Cancel the request'))
    expect(screen.getByText('If you need it later, you will have to make another one.')).toBeVisible()
    await user.click(await boton('Yes, cancel the request'))
    expect(await screen.findByText('We canceled your request.')).toBeVisible()
    expect(enviado('portal_cancelar_solicitud')).toEqual([{ p_id: id(1) }])
  })

  it('si venció, se pide otra', async () => {
    const cotizacion = { id: id(50), numero: 'COT-1', conceptos: [], total: 1, vigente_hasta: '2026-01-06', aceptada_en: null }
    const { user } = await abrir(`/portal/solicitudes/${id(1)}`, { portal_solicitud: bien(solicitud(1, { estado: 'cotizada', cotizacion: 'vencida' })), portal_cotizacion: bien(cotizacion) })
    expect(await screen.findByText('This quote was valid until 6 January 2026.')).toBeVisible()
    await user.click(await boton('Ask for a new quote'))
    await waitFor(() => expect(screen.getByText('We noted that you want a new quote.')).toBeVisible())
  })
})

describe('Palabras sueltas en inglés', () => {
  beforeEach(async () => {
    await enIngles()
    marcarEspacio(true)
  })

  it('las unidades conocidas se traducen; lo demás se queda como lo escribieron', () => {
    expect(cantidadConUnidad(1, 'cajas')).toBe('1 box')
    expect(cantidadConUnidad(1500, 'piezas')).toBe('1,500 pieces')
    expect(cantidadConUnidad(3, 'paquetes de 50 cajas')).toBe('3 packs of 50 boxes')
    expect(cantidadConUnidad(3, 'cajas de cartón')).toBe('3 cajas de cartón')
    expect(cantidadConUnidad(3, 'kg')).toBe('3 kg')
    expect(unidadParaLeer('aves')).toBe('birds')
    marcarEspacio(false)
    expect(cantidadConUnidad(1, 'costales de 40 kg')).toBe('1 costal de 40 kg')
    expect(unidadParaLeer('aves')).toBe('aves')
    expect(enPesos(1)).toBe('$1.00')
    expect(resumenProductos(['A', 'B', 'C', 'D'])).toBe('A, B y 2 más')
  })

  it('cada categoría, medio y estado tiene su texto', () => {
    const listas = [...CATEGORIAS_CASO.map((c) => NOMBRE_CATEGORIA_CASO[c]), ...Object.values(CATEGORIAS_CATALOGO), ...(Object.keys(POR_MEDIO) as Medio[]).map((x) => POR_MEDIO[x])]
    for (const texto of listas) expect(t(texto), texto).toBe(ingles[texto])
    for (const estado of ['recibida', 'cotizada', 'confirmada', 'programada', 'entregada', 'cancelada'] as EstadoSolicitud[])
      for (const cotizacion of ['vigente', 'vencida', 'nueva_pedida'] as const)
        for (const admin of [true, false]) expect(textoEstado({ estado, cotizacion, fecha_programada: null }, admin)).not.toMatch(/ación|ada\.|entrega/)
    expect(textoProveedor(null)).toBe('Murlota does not sell it, so it will not be in the quote.')
  })

  it('los errores al enviar; un aviso de la base que no se conoce se dice como llegó', () => {
    expect(mensajeErrorCaso({ message: 'Failed to fetch' }, true)).toMatch(/^There is no signal/)
    expect(mensajeErrorCaso({ code: '42501' }, true)).toBe('Your account cannot make this change.')
    expect(mensajeErrorCaso({ code: 'XX000' }, true)).toBe('We could not send it. Please try again in a moment.')
    expect(mensajeErrorCaso({ code: '22023', message: 'Algo nuevo.' }, true)).toBe('Algo nuevo.')
  })
})
