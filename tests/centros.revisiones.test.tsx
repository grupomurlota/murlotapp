import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import { dobleToque } from '../src/lib/dobleToque'
import type { DatoPorRevisar } from '../src/lib/dominio/datosPorRevisar'
import type { VisitaCentro } from '../src/lib/dominio/visitasCentro'
import { db, TIPO_DATO_REVISADO, TIPO_VISITA, TIPO_VISITA_SALIDA, type CapturaLocal, type PayloadRegistro } from '../src/lib/offline/db'
import { operacionVacia } from '../src/lib/offline/operacion'
import { detenerSincronizacion } from '../src/lib/offline/sincronizar'
import type { RolApp } from '../src/lib/supabase/roles'
import { crearClienteFalso, crearSesionFalsa, membresia, UID_PRUEBA } from './apoyo/clienteFalso'
import { montarApp } from './apoyo/montar'

/* Datos por revisar (RF-CEN-07) y visitas al centro (RF-CEN-19) en las pantallas de Centros, sin señal. Datos INVENTADOS. */
const VER = { id: 'c0000000-0000-4000-8000-000000000001', codigo: 'VER', nombre: 'Prueba', activo: true }
const HOY = '2026-12-22'
const VISITANTE = 'Visitante Inventado'

const dato = (clave: string, cambios: Partial<DatoPorRevisar> = {}): DatoPorRevisar => ({
  clave, regla: 'repite', tipo: 'repite', centro_id: VER.id, lugar: 'REP-01', captura_id: `cap-${clave}`, desde: '2026-12-18', hasta: '2026-12-21', cuantas: 4,
  km_antes: null, km_despues: null, motivo: null, revisado_por: null, revisado_en: null, ...cambios,
})
const KM = dato('km1', { regla: 'km', tipo: 'salto', lugar: 'Camioneta 1', km_antes: 45300, km_despues: 57300 })
const visita = (id: string, cambios: Partial<VisitaCentro> = {}): VisitaCentro => ({
  id, centro_id: VER.id, nombre: VISITANTE, viene_de: 'Empresa Inventada', otra_granja: 'si', ultima_granja: null, ultima_granja_el: '2026-12-20', desinfeccion: false,
  entro_en: `${HOY}T16:40:00Z`, salio_en: null, ...cambios,
})

async function guardar({ porRevisar = [], visitas = [], diasOtraGranja = null }: { porRevisar?: DatoPorRevisar[]; visitas?: VisitaCentro[]; diasOtraGranja?: number | null } = {}) {
  const sincronizadoEn = `${HOY}T12:00:00.000Z`
  await db.centros.put(VER)
  await db.sincronizaciones.put({ centroId: VER.id, sincronizadoEn, fechaTareas: HOY })
  await db.operacion.put({ ...operacionVacia(VER.id), sincronizadoEn, porRevisar })
  await db.visitasCentro.put({ centroId: VER.id, personaId: UID_PRUEBA, descargadoEn: sincronizadoEn, visitas, diasOtraGranja })
}
function abrir(ruta: string, rol: RolApp = 'responsable_centro') {
  const tablas = { membresias: [membresia(rol, VER.id)], centros: [VER] }
  return montarApp(crearClienteFalso({ sesion: crearSesionFalsa(), tablas }).comoSupabase, ruta)
}
const amarillos = () => [...document.querySelectorAll('main a.bg-yema, main button.bg-yema')].map((e) => e.textContent)
const enCola = async (tipo: string) => (await db.cola.toArray()).filter((e) => e.tipo === tipo).map((e) => (e.payload as PayloadRegistro).fila)

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(`${HOY}T18:00:00Z`))
  dobleToque.espera = 0
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
  await Promise.all(db.tables.map((t) => t.clear()))
})
afterEach(() => {
  detenerSincronizacion()
  vi.useRealTimers()
  Reflect.deleteProperty(navigator, 'onLine')
})

describe('Datos por revisar', () => {
  it('Hoy lo dice en un renglón neutro, que cuenta lo que se ve en la lista', async () => {
    const sin = { regla: 'vacia', tipo: 'alimento' } as const
    await guardar({ porRevisar: [dato('a'), KM, dato('b', sin), dato('c', { ...sin, hasta: '2026-12-20' })] })
    abrir('/centros/hoy')
    const renglon = await screen.findByRole('link', { name: /3 datos por revisar/ })
    expect(renglon).toHaveTextContent('Pueden estar bien. Solo échales un ojo.')
    expect(renglon).toHaveAttribute('href', '/centros/choques')
    expect(renglon.className).not.toMatch(/yema|error/)
  })

  it('«Está bien así» pide por qué, quita el renglón al momento y sale sola', async () => {
    await guardar({ porRevisar: [dato('a'), KM] })
    abrir('/centros/choques')
    const user = userEvent.setup()
    expect(await screen.findByRole('heading', { level: 1, name: 'Datos por revisar' })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'REP-01: los mismos números 4 días' })).toBeInTheDocument()
    expect(amarillos()).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Está bien así: REP-01: los mismos números 4 días' }))
    expect(screen.getByLabelText('¿Por qué está bien?')).toHaveFocus()
    expect(amarillos()).toEqual(['Guardar'])
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(screen.getByText('Escribe por qué está bien.')).toBeInTheDocument()
    await user.type(screen.getByLabelText('¿Por qué está bien?'), 'Se pesó igual (inventado)')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('Listo. Se envía sola al volver la señal.')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText(/REP-01/)).toBeNull())
    expect(screen.getByRole('heading', { name: 'Camioneta 1: 12,000 km de un jalón' })).toBeInTheDocument()
    expect(await enCola(TIPO_DATO_REVISADO)).toMatchObject([{ regla: 'repite', claves: ['a'], motivo: 'Se pesó igual (inventado)' }])
  })

  it('deja abrir la captura solo si está en este celular y es suya', async () => {
    await guardar({ porRevisar: [dato('a'), dato('b', { lugar: 'REP-02' }), KM] })
    const captura = (clave: string, autorId: string) => ({ id: `cap-${clave}`, centroId: VER.id, plantillaCodigo: 'R-01', fecha: HOY, datos: {}, fotoIds: [], estado: 'enviada', autorId, capturadoEn: `${HOY}T12:00:00.000Z` }) as unknown as CapturaLocal
    await db.capturas.bulkPut([captura('a', UID_PRUEBA), captura('b', 'otra-persona')])
    abrir('/centros/choques')
    expect(await screen.findByRole('link', { name: 'Abrir captura' })).toHaveAttribute('href', '/centros/capturas/cap-a')
    expect(screen.getAllByText('Si hay que corregirlo, hazlo en el celular donde se capturó.')).toHaveLength(2)
  })

  it('logística ve solo el kilometraje, sin la parte de choques', async () => {
    await guardar({ porRevisar: [dato('a'), KM] })
    abrir('/centros/choques', 'logistica')
    expect(await screen.findByRole('heading', { name: /Camioneta 1/ })).toBeInTheDocument()
    expect(screen.queryByText(/REP-01/)).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Datos distintos' })).toBeNull()
  })

  it('campo no entra ni ve el aviso en Hoy', async () => {
    await guardar({ porRevisar: [dato('a'), KM] })
    const { router } = abrir('/centros/hoy', 'campo')
    await screen.findByRole('heading', { level: 1 })
    expect(screen.queryByText(/por revisar/)).toBeNull()
    await act(() => router.navigate('/centros/choques'))
    expect(screen.queryByText(/REP-01/)).toBeNull()
  })

  it('sin nada por revisar lo dice sin celebrar, y sin señal dice de cuándo es', async () => {
    await guardar()
    abrir('/centros/choques')
    expect(await screen.findByText('Ningún número por revisar en lo guardado en tu celular, hoy a las 06:00. Con señal se actualiza.')).toBeInTheDocument()
    expect(document.querySelectorAll('main .font-marcador')).toHaveLength(0)
  })

  it('con señal y recién leído, lo dice; si no se pudo leer, no dice que no hay', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true })
    await guardar()
    abrir('/centros/choques')
    expect(await screen.findByText('Ningún número se repite ni deja de cuadrar.')).toBeInTheDocument()
    cleanup()
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
    await db.operacion.put({ ...operacionVacia(VER.id), sincronizadoEn: `${HOY}T12:00:00.000Z` })
    abrir('/centros/choques')
    expect(await screen.findByText('Con señal verás si hay números por revisar.')).toBeInTheDocument()
    expect(screen.queryByText(/Ningún número/)).toBeNull()
  })
})

describe('Visitas al centro', () => {
  const elegir = async (pregunta: string | RegExp, respuesta: string) =>
    userEvent.setup().click(within(screen.getByRole('group', { name: pregunta })).getByRole('radio', { name: respuesta }))

  it('se registra la entrada sin señal y queda en «Adentro ahora»; la salida la mueve a la lista', async () => {
    await guardar()
    const { router } = abrir('/centros/capturar')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('link', { name: /Registrar una visita/ }))
    expect(await screen.findByText('Entró a las 12:00')).toBeInTheDocument()
    expect(amarillos()).toEqual(['Guardar entrada'])
    await user.click(screen.getByRole('button', { name: 'Guardar entrada' }))
    expect(screen.getByText('Escribe el nombre.')).toBeInTheDocument()
    expect(screen.getAllByText('Elige una respuesta.')).toHaveLength(2)

    await user.type(screen.getByLabelText('Nombre'), VISITANTE)
    await user.type(screen.getByLabelText('¿De dónde viene?'), 'Empresa Inventada')
    await elegir(/otra granja con aves/, 'No')
    await elegir(/desinfectó/, 'Sí')
    await user.click(screen.getByRole('button', { name: 'Guardar entrada' }))

    expect(await screen.findByText('Entrada guardada')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/centros/visitas')
    const adentro = await screen.findByRole('region', { name: 'Adentro ahora' })
    expect(adentro).toHaveTextContent(`${VISITANTE}Entró a las 12:00`)
    expect(adentro).toHaveTextContent('Se desinfectó')
    expect(adentro).toHaveTextContent('No estuvo en otra granja')
    expect(amarillos()).toEqual(['Registrar visita'])

    await user.click(within(adentro).getByRole('button', { name: `Registrar salida de ${VISITANTE}` }))
    expect(await screen.findByText('Salida guardada a las 12:00')).toBeInTheDocument()
    expect(await screen.findByRole('region', { name: 'Últimos 30 días' })).toHaveTextContent('22 de diciembre, de 12:00 a 12:00')
    expect(screen.queryByRole('region', { name: 'Adentro ahora' })).toBeNull()
    const [alta] = await enCola(TIPO_VISITA)
    expect(await enCola(TIPO_VISITA_SALIDA)).toMatchObject([{ visita_id: alta!.id, centro_id: VER.id }])
    expect(alta).toMatchObject({ nombre: VISITANTE, otra_granja: 'no', ultima_granja: null, ultima_granja_el: null, desinfeccion: true, creado_por: UID_PRUEBA })

    // El nombre no sale en «Por enviar».
    await act(() => router.navigate('/centros/pendientes'))
    expect(await screen.findAllByText('Visita al centro')).toHaveLength(2)
    expect(document.body).toHaveTextContent('Entró a las 12:00')
    expect(document.body).not.toHaveTextContent(VISITANTE)
  })

  it('con «Sí» pide el día y dice hace cuántos fue; un día después de hoy no se acepta', async () => {
    await guardar()
    abrir('/centros/visitas/nueva')
    const user = userEvent.setup()
    await screen.findByLabelText('Nombre')
    await elegir(/otra granja con aves/, 'Sí')
    const dia = screen.getByLabelText('¿Qué día fue la última vez?')
    await user.type(dia, '2026-12-23')
    await user.click(screen.getByRole('button', { name: 'Guardar entrada' }))
    expect(screen.getByText('El día no puede ser después de hoy.')).toBeInTheDocument()
    await user.clear(dia)
    await user.type(dia, '2026-12-20')
    expect(screen.getByText('Fue hace 2 días.')).toBeInTheDocument()
    // Nadie ha definido cuántos días: no se inventa ninguno.
    expect(document.body).not.toHaveTextContent(/MVZ pide|72/)
  })

  it('con los días definidos avisa si pasaron menos, y deja guardar', async () => {
    await guardar({ diasOtraGranja: 5 })
    abrir('/centros/visitas/nueva')
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Nombre'), VISITANTE)
    await user.type(screen.getByLabelText('¿De dónde viene?'), 'Empresa Inventada')
    await elegir(/otra granja con aves/, 'Sí')
    await user.type(screen.getByLabelText('¿Qué día fue la última vez?'), '2026-12-20')
    await elegir(/desinfectó/, 'No')
    const aviso = 'El MVZ pide 5 días desde la otra granja y van 2. Háblale antes de que pase con las aves.'
    // Los días que pide el MVZ se leen del celular.
    expect(await screen.findByText(aviso)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Guardar entrada' }))
    const adentro = await screen.findByRole('region', { name: 'Adentro ahora' })
    expect(adentro).toHaveTextContent(aviso)
    expect(adentro).toHaveTextContent('No se desinfectó')
  })

  it('quien entró otro día sin salida se dice, y ya no se puede anotar', async () => {
    await guardar({ visitas: [visita('v1', { entro_en: '2026-12-21T16:40:00Z' }), visita('v2', { entro_en: '2026-11-01T16:40:00Z', nombre: 'De hace mucho' })] })
    abrir('/centros/visitas')
    expect(await screen.findByText('21 de diciembre, entró a las 10:40. Sin salida anotada')).toBeInTheDocument()
    expect(screen.getByText('Estuvo en otra granja 1 día antes')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Registrar salida/ })).toBeNull()
    expect(screen.queryByText('De hace mucho')).toBeNull()
    expect(screen.getByText('Estos nombres solo los ven el responsable del centro, el MVZ y Dirección.')).toBeInTheDocument()
  })

  it('campo no ve las entradas ni abre la lista', async () => {
    await guardar({ visitas: [visita('v1')] })
    const { router } = abrir('/centros/capturar', 'campo')
    await screen.findByRole('link', { name: /Pedir insumos/ })
    expect(screen.queryByRole('link', { name: /visita/ })).toBeNull()
    await act(() => router.navigate('/centros/visitas'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/centros/mas'))
    expect(document.body).not.toHaveTextContent(VISITANTE)
  })
})
