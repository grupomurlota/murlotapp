import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { vi } from 'vitest'
import { LayoutCentros } from '../src/features/centros/LayoutCentros'
import { PaginaPendientes } from '../src/features/centros/PaginaPendientes'
import { claveBorrador, guardarBorrador, leerBorrador } from '../src/features/casos/borradores'
import { operacionVacia } from '../src/lib/offline/operacion'
import { db, TIPO_CAJA_CHICA, TIPO_ENTREGA, TIPO_INCIDENCIA, TIPO_INCIDENCIA_CAMBIO, type CapturaLocal, type EnvioCola } from '../src/lib/offline/db'
import type { EstadoCola } from '../src/lib/offline/useEstadoCola'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import type { CentroResumen, PlantillaRutinaFila } from '../src/lib/supabase/tipos'
import { crearClienteFalso } from './apoyo/clienteFalso'

/* Pendientes por enviar (RF-CEN-04) y barra de conexión con el conteo de la cola. */

const cola = vi.hoisted(() => ({
  pendientes: [] as CapturaLocal[],
  borradores: [] as CapturaLocal[],
  reintentarAhora: vi.fn(async () => undefined),
  descartarConError: vi.fn(async () => undefined),
  descartarBorrador: vi.fn(async () => undefined),
  dependientesDe: vi.fn(async (): Promise<CapturaLocal[]> => []),
}))
vi.mock('../src/lib/offline/cola', () => ({
  listarPendientes: vi.fn(async () => cola.pendientes),
  listarBorradores: vi.fn(async () => cola.borradores),
  reintentarAhora: cola.reintentarAhora,
  descartarConError: cola.descartarConError,
  descartarBorrador: cola.descartarBorrador,
  dependientesDe: cola.dependientesDe,
  esDe: (c: { autorId?: string | null }, persona: string | null | undefined) => persona === undefined || !c.autorId || c.autorId === persona,
}))

const estadoCola = vi.hoisted(() => ({ valor: { porEnviar: 0, conError: 0, enviando: false, deOtraPersona: 0, borradores: 0, contado: true, enLinea: true } as EstadoCola }))
vi.mock('../src/lib/offline/useEstadoCola', () => ({ useEstadoCola: () => estadoCola.valor }))

const sincronizar = vi.hoisted(() => ({
  iniciarSincronizacion: vi.fn(() => () => undefined),
  detenerSincronizacion: vi.fn(),
  intentarEnviar: vi.fn(async () => undefined),
  reanudarEnvios: vi.fn(async () => undefined),
}))
vi.mock('../src/lib/offline/sincronizar', () => sincronizar)

/* Datos INVENTADOS. */
const CENTRO: CentroResumen = { id: 'c0000000-0000-4000-8000-000000000001', codigo: 'VER', nombre: 'CIIDENNA Prueba', activo: true }
const PARVADA = 'p0000000-0000-4000-8000-000000000001'
const AREA = 'a0000000-0000-4000-8000-000000000001'

function captura(datos: Partial<CapturaLocal>): CapturaLocal {
  return {
    id: 'k0000000-0000-4000-8000-000000000001',
    tareaId: null,
    centroId: CENTRO.id,
    plantillaId: 't-R-01',
    plantillaVersion: 1,
    plantillaCodigo: 'R-01',
    fecha: '2026-12-18',
    areaId: null,
    parvadaId: PARVADA,
    datos: {},
    camposActualizadosEn: {},
    fotoIds: [],
    capturadoEn: '2026-12-18T16:05:00.000Z',
    estado: 'pendiente',
    intentos: 0,
    ...datos,
  }
}

function fijarEnLinea(valor: boolean) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => valor })
}

/** Persona con la sesión en el celular (inventada); nulo = sin datos de sesión. */
let personaSesion: string | null = null

function sesion(): EstadoSesion {
  const { comoSupabase } = crearClienteFalso({ errorConsultas: { message: 'Failed to fetch' } })
  return {
    cliente: comoSupabase,
    cargando: false,
    sesion: personaSesion ? ({ user: { id: personaSesion } } as EstadoSesion['sesion']) : null,
    sesionSinConexion: true,
    persona: null,
    errorPerfil: false,
    reintentarPerfil: () => undefined,
    membresias: [],
    roles: ['campo'],
    esRolDeRed: false,
    mustChangePassword: false,
    estadoAcceso: null,
    destinoAcceso: null,
    revisarAcceso: async () => undefined,
    centros: [CENTRO],
    centrosDeTrabajo: [CENTRO],
    centroActivo: CENTRO,
    elegirCentro: () => undefined,
    refrescarSesion: async () => undefined,
    salir: async () => undefined,
  }
}

function montar(ruta = '/centros/pendientes') {
  const router = createMemoryRouter(
    [
      {
        path: '/centros',
        element: <LayoutCentros />,
        children: [
          { path: 'pendientes', element: <PaginaPendientes />, handle: { titulo: 'Por enviar' } },
          { path: 'hoy', element: <p>Pantalla Hoy</p>, handle: { titulo: 'Hoy' } },
        ],
      },
    ],
    { initialEntries: [ruta] },
  )
  render(
    <SesionContexto.Provider value={sesion()}>
      <RouterProvider router={router} />
    </SesionContexto.Provider>,
  )
  return router
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-18T18:00:00Z'))
  fijarEnLinea(false)
  await Promise.all(db.tables.map((t) => t.clear()))
  await db.centros.put(CENTRO)
  await db.areas.put({ id: AREA, centro_id: CENTRO.id, modulo_id: null, nombre: 'Caseta Prueba 1', tipo_area: 'caseta', capacidad: 500, activa: true })
  await db.parvadas.put({
    id: PARVADA,
    centro_id: CENTRO.id,
    area_id: AREA,
    linea_id: null,
    codigo: 'REP-DEMO-01',
    lote_origen: null,
    fecha_nacimiento: '2025-12-19',
    hembras_iniciales: 410,
    machos_iniciales: 41,
    etapa: 'reproductora',
    destino: 'propia',
    activa: true,
  })
  await db.plantillas.put({
    id: 't-R-01',
    codigo: 'R-01',
    version: 1,
    vigente: true,
    nombre: 'Bitácora diaria de reproductoras',
    modulo: 'reproductora',
    centros: ['VER'],
    frecuencia: { tipo: 'diaria' },
    frecuencia_texto: null,
    por: 'parvada',
    quien_captura: null,
    roles_captura: ['campo'],
    campos: [],
    validaciones: [],
    foto: 'no',
    sop: null,
    indicador: null,
    fase: 1,
  } satisfies PlantillaRutinaFila)
  await db.sincronizaciones.put({ centroId: CENTRO.id, sincronizadoEn: '2026-12-18T12:00:00.000Z', fechaTareas: '2026-12-18' })
  cola.pendientes = []
  cola.borradores = []
  personaSesion = null
  estadoCola.valor = { porEnviar: 0, conError: 0, enviando: false, deOtraPersona: 0, borradores: 0, contado: true, enLinea: false }
  vi.clearAllMocks()
})

afterEach(() => {
  vi.useRealTimers()
  fijarEnLinea(true)
})

describe('Pendientes por enviar', () => {
  it('lista lo guardado sin enviar con su estado, hora y último intento, y reintenta', async () => {
    cola.pendientes = [
      captura({ id: 'k1', estado: 'pendiente' }),
      captura({
        id: 'k2',
        estado: 'error',
        tareaId: 'k2',
        intentos: 3,
        ultimoIntento: '2026-12-18T17:30:00.000Z',
        ultimoError: 'El servidor no aceptó un dato de esta captura. Revísala y vuelve a enviarla.',
      }),
      captura({ id: 'k3', estado: 'enviando', ultimoIntento: '2026-12-18T17:59:00.000Z' }),
    ]
    const user = userEvent.setup()
    montar()

    expect(await screen.findByRole('heading', { name: '2 capturas por enviar' })).toBeInTheDocument()
    // Nombres y lugares salen de lo guardado en el celular.
    expect(await screen.findAllByRole('heading', { name: 'REP-DEMO-01, Caseta Prueba 1' })).toHaveLength(3)
    expect(screen.queryByText(/R-01/)).not.toBeInTheDocument()
    expect(screen.getByText(/No hay señal\. Todo está guardado en tu celular/)).toBeInTheDocument()
    const tarjetas = screen.getAllByRole('article')
    expect(tarjetas).toHaveLength(3)
    // Lo que tiene error va primero y aparte: es lo único que espera a la persona.
    const [conError, pendiente, enviando] = tarjetas as [HTMLElement, HTMLElement, HTMLElement]
    expect(screen.getByRole('heading', { name: '1 captura con error' }).closest('section')).toContainElement(conError)
    expect(within(conError).getByText('Con error')).toBeInTheDocument()
    expect(conError).toHaveTextContent('Último intento: hoy a las 11:30')
    expect(conError).toHaveTextContent('El servidor no aceptó un dato de esta captura.')
    expect(within(conError).getByRole('link', { name: /Abrir y revisar/ })).toHaveAttribute('href', '/centros/capturas/k2')

    expect(pendiente).toHaveTextContent('Bitácora diaria de reproductoras')
    expect(pendiente).toHaveTextContent('REP-DEMO-01, Caseta Prueba 1')
    expect(pendiente).toHaveTextContent('Capturada hoy a las 10:05')
    expect(within(pendiente).getByText('Por enviar')).toBeInTheDocument()
    expect(within(pendiente).getByText('Aún no se intenta enviar.')).toBeInTheDocument()

    expect(within(enviando).getByText('Enviando…')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(cola.reintentarAhora).toHaveBeenCalledTimes(1)
  })

  it('una captura de una versión anterior dice el nombre que tenía su rutina', async () => {
    const actual = (await db.plantillas.get('t-R-01'))!
    await db.plantillas.put({ ...actual, id: 't-R-01-v1', vigente: false, nombre: 'Bitácora de antes' })
    await db.plantillas.put({ ...actual, version: 2 })
    cola.pendientes = [captura({ id: 'k1', estado: 'pendiente', plantillaId: 't-R-01-v1' })]
    montar()
    await waitFor(() => expect(screen.getByRole('article')).toHaveTextContent('Bitácora de antes'))
  })

  it('sin nada en espera pero con algo a medias, no celebra y deja seguir los borradores', async () => {
    cola.borradores = [captura({ id: 'b1', estado: 'borrador', tareaId: null, plantillaCodigo: 'R-01' })]
    montar()
    expect(await screen.findByText('Nada tuyo está esperando señal.')).toBeInTheDocument()
    expect(screen.queryByText('¡Todo enviado!')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'A medias' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Seguir capturando/ })).toHaveAttribute('href', '/centros/capturas/b1')
  })
})

describe('Pendientes: conteo de la bodega', () => {
  const filas = [
    { capturaId: 'k1', producto: 'Maíz', cantidad: '10', unidad: 'kg', contadoEn: '2026-12-18T16:05:00.000Z' },
    { capturaId: 'k2', producto: 'Cajas', cantidad: '0', unidad: 'piezas', contadoEn: '2026-12-18T16:06:00.000Z' },
    { capturaId: 'k3', producto: 'Aceite', cantidad: '', unidad: 'kg', contadoEn: null },
  ]
  const conteo = { centroId: CENTRO.id, autorId: 'persona-b', fecha: '2026-12-18', creadoEn: '2026-12-18T16:05:00.000Z', filas }

  it('a medias es un solo renglón que lleva al conteo, y no se celebra', async () => {
    personaSesion = 'persona-b'
    // El de otra persona no se muestra como propio, y el de otro centro no abre el del centro elegido.
    await db.conteos.bulkPut([conteo, { ...conteo, autorId: 'persona-a' }, { ...conteo, centroId: 'c-otro' }])
    montar()
    const seccion = (await screen.findByRole('heading', { name: 'A medias' })).closest('section') as HTMLElement
    const renglones = within(seccion).getAllByRole('article')
    expect(renglones).toHaveLength(2)
    for (const r of renglones) expect(r).toHaveTextContent('2 productos contados')
    expect(within(seccion).getAllByRole('link')).toEqual([within(seccion).getByRole('link', { name: /Seguir con el Conteo de la bodega/ })])
    expect(within(seccion).getByRole('link')).toHaveAttribute('href', '/centros/inventario/conteo')
    expect(seccion).toHaveTextContent('Elige ese centro para seguirlo.')
    expect(screen.queryByText('¡Todo enviado!')).not.toBeInTheDocument()
  })

  it('se descarta después de confirmar, y solo ese', async () => {
    personaSesion = 'persona-b'
    await db.conteos.bulkPut([conteo, { ...conteo, autorId: 'persona-a' }])
    montar()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Descartar el conteo de la bodega' }))
    expect(screen.getByRole('alertdialog', { name: '¿Descartar el conteo de la bodega?' })).toHaveTextContent('Se borra de tu celular lo que contaste de 2 productos y no se envía.')
    await user.click(screen.getByRole('button', { name: 'No, conservarlo' }))
    expect(await db.conteos.count()).toBe(2)
    await user.click(screen.getByRole('button', { name: 'Descartar el conteo de la bodega' }))
    await user.click(screen.getByRole('button', { name: 'Sí, descartar' }))
    await waitFor(() => expect(screen.queryByRole('article')).not.toBeInTheDocument())
    expect((await db.conteos.toArray()).map((c) => c.autorId)).toEqual(['persona-a'])
  })

  it('las capturas del conteo se distinguen por su producto', async () => {
    cola.pendientes = ['Maíz', 'Cajas'].map((producto, i) =>
      captura({ id: `k${i}`, plantillaCodigo: 'R-08', plantillaId: 't-R-08', parvadaId: null, datos: { producto, tipo_movimiento: 'conteo', cantidad: 5 } }),
    )
    montar()
    expect(await screen.findByRole('heading', { name: 'Maíz' })).toBeVisible()
    const cajas = screen.getByRole('heading', { name: 'Cajas' }).closest('article')
    expect(cajas).toHaveTextContent('Conteo')
  })
})

describe('Pendientes: caja chica', () => {
  const OTRO: CentroResumen = { id: 'c0000000-0000-4000-8000-000000000002', codigo: 'OTR', nombre: 'Otro Centro Prueba', activo: true }
  function movimiento(id: string, centroId: string, cambios: Partial<EnvioCola> = {}, autorId: string | null = 'persona-b'): EnvioCola {
    return {
      id,
      tipo: TIPO_CAJA_CHICA,
      payload: {
        movimiento: { id, centro_id: centroId, fecha: '2026-12-17', concepto: `Escobas ${id}`, categoria: 'limpieza', tipo: 'gasto', monto: 85.5 },
        fotoId: `foto-${id}`,
        autorId,
      },
      intentos: 0,
      estado: 'pendiente',
      ultimoError: null,
      siguienteIntento: null,
      creadoEn: '2026-12-18T16:05:00.000Z',
      ...cambios,
    }
  }
  const tarjeta = async (concepto: string) => (await screen.findByRole('heading', { name: concepto })).closest('article') as HTMLElement

  beforeEach(async () => {
    personaSesion = 'persona-b'
    await db.centros.put(OTRO)
  })

  it('lista los movimientos de todos los centros, sin decir que todo está enviado y sin el monto', async () => {
    await db.cola.bulkPut([
      movimiento('m1', OTRO.id),
      movimiento('m2', CENTRO.id),
      movimiento('m3', CENTRO.id, { estado: 'enviado' }),
      movimiento('m4', CENTRO.id, {}, 'persona-a'),
    ])
    const user = userEvent.setup()
    montar()
    expect(await screen.findByRole('heading', { name: '2 movimientos de caja chica por enviar' })).toBeInTheDocument()
    const enOtro = await tarjeta('Escobas m1')
    expect(enOtro).toHaveTextContent('Otro Centro Prueba, 17 de diciembre de 2026')
    expect(within(enOtro).getByText('Por enviar')).toBeInTheDocument()
    expect(await tarjeta('Escobas m2')).toHaveTextContent('CIIDENNA Prueba')
    expect(screen.queryByText('¡Todo enviado!')).toBeNull()
    expect(screen.queryByText(/85/)).toBeNull()
    expect(screen.queryByText(/Escobas m[34]/)).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(cola.reintentarAhora).toHaveBeenCalledTimes(1)
  })

  it('uno rechazado muestra su error, su comprobante y a quién pedir ayuda', async () => {
    const crear = vi.fn(() => 'blob:comprobante')
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: crear, revokeObjectURL: vi.fn() }))
    try {
      await db.cola.put(movimiento('m1', OTRO.id, { estado: 'error', ultimoError: 'No tienes permiso para enviar.' }))
      await db.fotos.put({
        id: 'foto-m1',
        colaId: 'm1',
        centroId: OTRO.id,
        blob: new Blob(['imagen'], { type: 'image/jpeg' }),
        tipoMime: 'image/jpeg',
        tamanoBytes: 6,
        tomadaEn: '2026-12-18T16:05:00.000Z',
        autorId: 'persona-b',
        ruta: null,
        estado: 'pendiente',
      })
      const user = userEvent.setup()
      montar()
      const suya = await tarjeta('Escobas m1')
      expect(within(suya).getByText('Con error')).toBeInTheDocument()
      expect(suya).toHaveTextContent('No tienes permiso para enviar.')
      expect(suya).toHaveTextContent('Enséñale este aviso y el comprobante a tu responsable o a Administración.')
      const boton = within(suya).getByRole('button', { name: /Ver comprobante/ })
      expect(boton).toHaveAttribute('aria-expanded', 'false')
      await user.click(boton)
      expect(await within(suya).findByRole('img', { name: 'Comprobante de Escobas m1' })).toHaveAttribute('src', 'blob:comprobante')
      await user.click(within(suya).getByRole('button', { name: /Ocultar comprobante/ }))
      expect(within(suya).queryByRole('img', { name: /Comprobante/ })).toBeNull()
    } finally {
      vi.unstubAllGlobals()
      Reflect.deleteProperty(URL, 'createObjectURL')
      Reflect.deleteProperty(URL, 'revokeObjectURL')
    }
  })

  it('si la foto ya no está en el celular, lo dice', async () => {
    await db.cola.put(movimiento('m1', OTRO.id, { estado: 'error', ultimoError: 'El servidor lo rechazó.' }))
    const user = userEvent.setup()
    montar()
    await user.click(await screen.findByRole('button', { name: /Ver comprobante/ }))
    expect(await screen.findByText('La foto del comprobante ya no está en este celular.')).toBeInTheDocument()
  })

  it('con todo enviado, incluida la caja chica, lo dice', async () => {
    await db.cola.put(movimiento('m1', OTRO.id, { estado: 'enviado' }))
    montar()
    expect(await screen.findByText('¡Todo enviado!')).toBeInTheDocument()
    expect(screen.getByText(/^No tienes capturas, pendientes del centro, visitas, datos revisados, entregas ni movimientos/)).toBeInTheDocument()
  })

  it('si no se puede leer lo guardado, no dice que todo está enviado', async () => {
    vi.spyOn(db.cola, 'where').mockImplementation(() => {
      throw new Error('base cerrada')
    })
    montar()
    expect(await screen.findByText(/No pudimos leer lo guardado en tu celular/)).toBeInTheDocument()
    expect(screen.queryByText('¡Todo enviado!')).toBeNull()
    vi.mocked(db.cola.where).mockRestore()
  })
})

describe('Por enviar: pendientes del centro', () => {
  const envio = (id: string, cambios: Partial<EnvioCola> = {}, autorId = 'persona-b'): EnvioCola => ({
    id,
    tipo: TIPO_INCIDENCIA,
    payload: { autorId, fotoId: `foto-${id}`, fila: { id, centro_id: CENTRO.id, categoria: 'abasto', texto: `Focos ${id} (inventado)`, estado: 'abierta' } },
    intentos: 0,
    estado: 'pendiente',
    ultimoError: null,
    siguienteIntento: null,
    creadoEn: '2026-12-18T16:05:00.000Z',
    ...cambios,
  })
  const cambio = (id: string, incidenciaId: string): EnvioCola =>
    envio(id, { tipo: TIPO_INCIDENCIA_CAMBIO, payload: { autorId: 'persona-b', fila: { id, incidencia_id: incidenciaId, centro_id: CENTRO.id, estado: 'resuelta', nota: 'Ya llegó (inventado)' } } })
  const renglon = async (texto: string) => (await screen.findByRole('heading', { name: texto })).closest('article') as HTMLElement

  beforeEach(() => {
    personaSesion = 'persona-b'
  })

  it('uno en espera muestra su texto y no se puede descartar; lo de otra persona no sale', async () => {
    await db.cola.bulkPut([envio('i1'), envio('i2', {}, 'persona-a'), envio('i3', { estado: 'enviado' })])
    montar()
    const suyo = await renglon('Focos i1 (inventado)')
    expect(suyo).toHaveTextContent('Pendiente del centro, CIIDENNA Prueba')
    expect(within(suyo).getByText('Por enviar')).toBeInTheDocument()
    expect(within(suyo).queryByRole('button')).toBeNull()
    expect(screen.queryByText('¡Todo enviado!')).toBeNull()
    expect(screen.queryByText(/Focos i[23]/)).toBeNull()
  })

  it('uno rechazado dice por qué, se envía otra vez o se descarta con confirmación, junto con el cambio que lo esperaba', async () => {
    await db.cola.bulkPut([envio('i1', { estado: 'error', ultimoError: 'No tienes permiso para enviar esto.' }), cambio('c1', 'i1')])
    const user = userEvent.setup()
    montar()
    await screen.findAllByRole('heading', { name: 'Focos i1 (inventado)' })
    const [alta, suCambio] = screen.getAllByRole('article') as HTMLElement[]
    expect(alta).toHaveTextContent('No tienes permiso para enviar esto.')
    expect(within(alta!).queryByRole('button', { name: /Enviar sin foto/ })).toBeNull()
    expect(suCambio).toHaveTextContent('Cambio a un pendiente del centro')
    expect(suCambio).toHaveTextContent('Estado: Recibido. Nota: Ya llegó (inventado)')
    expect(suCambio).toHaveTextContent('Espera a que se envíe su pendiente.')

    await user.click(within(alta!).getByRole('button', { name: /Enviar otra vez/ }))
    await waitFor(async () => expect(await db.cola.get('i1')).toMatchObject({ estado: 'pendiente', ultimoError: null }))
    expect(sincronizar.intentarEnviar).toHaveBeenCalled()

    await db.cola.update('i1', { estado: 'error', ultimoError: 'No tienes permiso para enviar esto.' })
    await user.click(await screen.findByRole('button', { name: /^Descartar/ }))
    expect(await db.cola.count()).toBe(2)
    await user.click(screen.getByRole('button', { name: 'Sí, descartar' }))
    expect(await screen.findByText('¡Todo enviado!')).toBeInTheDocument()
    expect(await db.cola.count()).toBe(0)
  })

  it('si lo rechazado fue la foto, se puede enviar sin ella, y antes de borrarla pregunta', async () => {
    await db.cola.put(envio('i1', { estado: 'error', ultimoError: 'El servidor no aceptó la foto (formato o tamaño).', fotoRechazada: true }))
    await db.fotos.put({ id: 'f1', colaId: 'i1', centroId: CENTRO.id, blob: new Blob(['x']), tipoMime: 'image/jpeg', tamanoBytes: 1, tomadaEn: '2026-12-18T16:05:00.000Z', autorId: null, ruta: null, estado: 'pendiente' })
    const user = userEvent.setup()
    montar()
    await user.click(await screen.findByRole('button', { name: /Enviar sin foto/ }))
    expect(screen.getByRole('alertdialog', { name: '¿Enviar el pendiente «Focos i1 (inventado)» sin foto?' })).toHaveTextContent('La foto se borra de tu celular. No se puede deshacer.')
    await user.click(screen.getByRole('button', { name: 'No, conservarla' }))
    expect(screen.getByRole('button', { name: /Enviar sin foto/ })).toHaveFocus()
    expect([await db.fotos.count(), (await db.cola.get('i1'))?.estado]).toEqual([1, 'error'])

    await user.click(screen.getByRole('button', { name: /Enviar sin foto/ }))
    await user.click(screen.getByRole('button', { name: 'Sí, enviar sin foto' }))
    await waitFor(async () => expect(await db.cola.get('i1')).toMatchObject({ estado: 'pendiente', payload: { fotoId: null } }))
    expect(await db.fotos.count()).toBe(0)
  })
})

describe('Pendientes: descartar y celular compartido', () => {
  it('una captura con error se descarta solo después de confirmar', async () => {
    cola.pendientes = [captura({ id: 'k9', estado: 'error', ultimoError: 'El servidor no aceptó un dato de esta captura.' })]
    const user = userEvent.setup()
    montar()
    const tarjeta = (await screen.findAllByRole('article'))[0] as HTMLElement
    await user.click(within(tarjeta).getByRole('button', { name: /Descartar/ }))
    expect(cola.descartarConError).not.toHaveBeenCalled()
    expect(within(tarjeta).getByText(/No se puede deshacer/)).toBeInTheDocument()
    await user.click(within(tarjeta).getByRole('button', { name: 'Sí, descartar' }))
    expect(cola.descartarConError).toHaveBeenCalledWith('k9')
  })

  it.each([
    [2, 'También se descartan 2 capturas de la parvada nueva.'],
    [1, 'También se descarta 1 captura de la parvada nueva.'],
  ])('al descartar la separación que creó una parvada avisa de lo que se va con ella (%i)', async (cuantas, texto) => {
    const separacion = captura({ id: 's1', plantillaCodigo: 'R-07', datos: { parvada: PARVADA, tipo: 'separar' }, estado: 'error' })
    cola.pendientes = [separacion]
    cola.dependientesDe.mockResolvedValueOnce(Array.from({ length: cuantas }, (_, i) => captura({ id: `d${i}`, parvadaId: 's1' })))
    const user = userEvent.setup()
    montar()
    await user.click(await screen.findByRole('button', { name: /Descartar/ }))
    expect(await screen.findByText(new RegExp(texto))).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Sí, descartar' }))
    expect(cola.descartarConError).toHaveBeenCalledWith('s1')
  })

  it('si lo que se va con la separación lo capturó otra persona, dice cuántas son', async () => {
    personaSesion = 'persona-a'
    cola.pendientes = [captura({ id: 's1', plantillaCodigo: 'R-07', datos: { parvada: PARVADA, tipo: 'separar' }, estado: 'error', autorId: 'persona-a' })]
    cola.dependientesDe.mockResolvedValueOnce([
      captura({ id: 'd1', parvadaId: 's1', autorId: 'persona-a' }),
      captura({ id: 'd2', parvadaId: 's1', autorId: 'persona-b' }),
      captura({ id: 'd3', parvadaId: 's1', autorId: 'persona-b' }),
    ])
    const user = userEvent.setup()
    montar()
    await user.click(await screen.findByRole('button', { name: /Descartar/ }))
    expect(await screen.findByText(/También se descartan 3 capturas de la parvada nueva \(2 de otra persona\)\./)).toBeInTheDocument()
  })

  it('una anulación con error no abre el formulario: se reintenta o se descarta', async () => {
    cola.pendientes = [captura({ id: 'k9', plantillaCodigo: 'R-07', datos: { anulado: true, motivo_anulacion: 'Prueba' }, estado: 'error', ultimoError: 'El servidor no aceptó un dato de esta captura. Detalle: Ya hay capturas en la parvada nueva. Júntala con la de origen.' })]
    const user = userEvent.setup()
    montar()
    const tarjeta = (await screen.findAllByRole('article'))[0] as HTMLElement
    expect(tarjeta).toHaveTextContent('Anulación de un movimiento')
    expect(within(tarjeta).getByText('Ya hay capturas en la parvada nueva. Júntala con la de origen.')).toBeInTheDocument()
    expect(within(tarjeta).queryByRole('link')).not.toBeInTheDocument()
    expect(screen.queryByText(/Ábrela/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument()
    await user.click(within(tarjeta).getByRole('button', { name: /Descartar/ }))
    expect(within(tarjeta).getByRole('alertdialog')).toHaveTextContent('El movimiento se queda como estaba.')
    await user.click(within(tarjeta).getByRole('button', { name: 'Sí, descartar' }))
    expect(cola.descartarConError).toHaveBeenCalledWith('k9')
  })

  it('lo de una parvada nueva dice que espera al movimiento que la creó', async () => {
    const separacion = captura({ id: 's1', plantillaCodigo: 'R-07', datos: { parvada: PARVADA, tipo: 'separar' }, estado: 'error' })
    await db.capturas.put(separacion)
    cola.pendientes = [separacion, captura({ id: 'b1', parvadaId: 's1' }), captura({ id: 'b2' })]
    montar()
    const [, espera, otra] = (await screen.findAllByRole('article')) as HTMLElement[]
    expect(espera).toHaveTextContent('Espera a que se envíe la separación que creó la parvada nueva')
    expect(espera).not.toHaveTextContent('Aún no se intenta enviar')
    expect(otra).not.toHaveTextContent('Espera a que se envíe')
  })

  it('dos movimientos de la misma parvada se distinguen por su tipo y sus aves', async () => {
    const m = (id: string, datos: Record<string, unknown>) => captura({ id, plantillaCodigo: 'R-07', datos })
    cola.pendientes = [m('m1', { tipo: 'descarte', aves: 60 }), m('m2', { tipo: 'cierre' }), m('m3', { tipo: 'juntar', aves: 5, anulado: true })]
    montar()
    const [descarte, cierre, anulada] = (await screen.findAllByRole('article')) as HTMLElement[]
    expect(descarte).toHaveTextContent('Descarte, 60 aves')
    expect(cierre).toHaveTextContent('Cierre de la parvada')
    expect(anulada).toHaveTextContent('Anulación: junta con otra parvada, 5 aves')
  })

  it('las anulaciones de algo hecho en otro celular dicen qué movimiento es, de qué día y por qué', async () => {
    const m = (id: string, tipo: string, aves: number, fecha: string) => ({ id, parvada_id: PARVADA, fecha, tipo, de_area_id: null, a_area_id: null, aves, cliente_granja: null })
    await db.operacion.put({ ...operacionVacia(CENTRO.id), sincronizadoEn: '2026-12-18T12:00:00.000Z', movimientos: [m('m1', 'descarte', 12, '2026-12-10'), m('m2', 'salida_cliente', 40, '2026-12-11')] })
    const anula = (id: string, motivo: string) => captura({ id, plantillaCodigo: 'R-07', datos: { anulado: true, motivo_anulacion: motivo } })
    cola.pendientes = [anula('m1', 'Se anotó dos veces'), anula('m2', 'Era otra parvada'), anula('m3', 'No se encontró')]
    montar()
    await screen.findByText('Anulación: descarte, 12 aves, del 10\u00a0dic', { normalizer: (t) => t })
    const [descarte, salida, otra] = screen.getAllByRole('article') as HTMLElement[]
    expect(descarte).toHaveTextContent('Motivo: Se anotó dos veces')
    expect(salida).toHaveTextContent('Anulación: salida a cliente, 40 aves, del 11 dic')
    expect(otra).toHaveTextContent('Anulación de un movimiento, del 18 dic')
    expect(otra).toHaveTextContent('Motivo: No se encontró')
  })

  it('un borrador también se puede descartar; una pendiente no', async () => {
    cola.pendientes = [captura({ id: 'k1', estado: 'pendiente' })]
    cola.borradores = [captura({ id: 'b2', estado: 'borrador' })]
    const user = userEvent.setup()
    montar()
    const [pendiente, borrador] = (await screen.findAllByRole('article')) as HTMLElement[]
    expect(within(pendiente!).queryByRole('button', { name: /Descartar/ })).not.toBeInTheDocument()
    await user.click(within(borrador!).getByRole('button', { name: /Descartar/ }))
    await user.click(within(borrador!).getByRole('button', { name: 'Sí, descartar' }))
    expect(cola.descartarBorrador).toHaveBeenCalledWith('b2')
  })

  it('lo de otra persona va aparte, sin abrir ni descartar', async () => {
    personaSesion = 'persona-b'
    cola.pendientes = [
      captura({ id: 'mia', estado: 'pendiente', autorId: 'persona-b' }),
      captura({ id: 'ajena', estado: 'error', autorId: 'persona-a', ultimoError: 'No tienes permiso.' }),
      captura({ id: 'ajena2', estado: 'pendiente', autorId: 'persona-a' }),
    ]
    cola.borradores = [captura({ id: 'ajena3', estado: 'borrador', autorId: 'persona-a' }), captura({ id: 'ajena4', estado: 'borrador', autorId: 'persona-a' })]
    montar()
    expect(await screen.findByRole('heading', { name: '1 captura por enviar' })).toBeInTheDocument()
    const seccion = screen.getByRole('heading', { name: 'De otra persona en este celular' }).closest('section') as HTMLElement
    expect(within(seccion).getAllByText(/^\d+ registros? /).map((p) => p.textContent)).toEqual([
      '1 registro espera a que vuelva a entrar en este celular quien lo guardó. Se envía con su sesión, no con la tuya.',
      '1 registro no se aceptó. Lo corrige quien lo guardó, con su sesión.',
      '2 registros quedaron a medias. No se envían hasta que los termine quien los guardó.',
    ])
    expect(await within(seccion).findAllByText('Bitácora diaria de reproductoras')).toHaveLength(4)
    expect([within(seccion).getAllByText('Con error'), within(seccion).getAllByText('Por enviar'), within(seccion).getAllByText('A medias')].map((x) => x.length)).toEqual([1, 1, 2])
    expect(within(seccion).queryByRole('button')).not.toBeInTheDocument()
    expect(within(seccion).queryByRole('link')).not.toBeInTheDocument()
    expect(screen.queryByText('No tienes permiso.')).not.toBeInTheDocument()
  })

  it('las entregas, la caja chica y los pendientes de otra persona también cuentan, sin decir qué son', async () => {
    personaSesion = 'persona-b'
    const ajeno = (id: string, tipo: string, payload: object, estado: EnvioCola['estado'] = 'pendiente'): EnvioCola => ({
      id, tipo, payload: { autorId: 'persona-a', ...payload }, intentos: 0, estado, ultimoError: null, siguienteIntento: null, creadoEn: '2026-12-18T16:05:00.000Z',
    })
    await db.cola.bulkPut([
      ajeno('e1', TIPO_ENTREGA, { entrega: { nombre: 'Cocina Inventada' } }, 'error'),
      ajeno('c1', TIPO_CAJA_CHICA, { movimiento: { concepto: 'Compra inventada' } }),
      ajeno('i1', TIPO_INCIDENCIA, { fila: { titulo: 'Focos inventados' } }),
      ajeno('ya', TIPO_ENTREGA, {}, 'enviado'),
    ])
    montar()
    const seccion = (await screen.findByRole('heading', { name: 'De otra persona en este celular' })).closest('section') as HTMLElement
    expect(seccion).toHaveTextContent('2 registros esperan a que vuelva a entrar en este celular quien los guardó')
    expect(seccion).toHaveTextContent('1 registro no se aceptó. Lo corrige quien lo guardó, con su sesión.')
    expect(seccion).toHaveTextContent('1 con error, 2 por enviar')
    expect(seccion).not.toHaveTextContent(/inventad/i)
    expect(screen.getByText('Nada tuyo está esperando señal.')).toBeInTheDocument()
    expect(screen.queryByText('¡Todo enviado!')).not.toBeInTheDocument()
  })
})

describe('Pendientes: respuestas a clientes y conteos de otra persona', () => {
  afterEach(() => localStorage.clear())
  const conteoDe = (autorId: string) => ({
    centroId: CENTRO.id, autorId, fecha: '2026-12-18', creadoEn: '2026-12-18T16:05:00.000Z',
    filas: [{ capturaId: 'f1', producto: 'Producto inventado', cantidad: '5', unidad: 'kg', contadoEn: '2026-12-18T16:05:00.000Z' }],
  })

  it('un conteo o una respuesta de otra persona cuenta como a medias, sin decir qué es, y no se celebra', async () => {
    personaSesion = 'persona-b'
    await db.conteos.put(conteoDe('persona-a'))
    guardarBorrador(claveBorrador('persona-a', 'caso-1'), { texto: 'Texto inventado', intento: null })
    montar()
    const seccion = (await screen.findByRole('heading', { name: 'De otra persona en este celular' })).closest('section') as HTMLElement
    expect(seccion).toHaveTextContent('2 registros quedaron a medias. No se envían hasta que los termine quien los guardó.')
    expect(within(seccion).queryByRole('list')).not.toBeInTheDocument()
    expect(document.body).not.toHaveTextContent(/inventado|conteo|respuesta/i)
    expect(screen.queryByText('¡Todo enviado!')).not.toBeInTheDocument()
  })

  it('una respuesta propia se lee sin señal, lleva a su caso y se descarta solo después de confirmar', async () => {
    personaSesion = 'persona-b'
    const clave = claveBorrador('persona-b', 'caso-1')
    guardarBorrador(clave, { texto: 'Sale el jueves', intento: null })
    montar()
    const user = userEvent.setup()
    const renglon = (await screen.findByRole('heading', { name: 'Respuesta a un cliente' })).closest('article') as HTMLElement
    expect(renglon).toHaveTextContent('Sale el jueves')
    expect(within(renglon).getByRole('link', { name: 'Abrir el caso' })).toHaveAttribute('href', '/centros/clientes/caso-1')
    expect(screen.queryByText('¡Todo enviado!')).not.toBeInTheDocument()
    await user.click(within(renglon).getByRole('button', { name: /Descartar/ }))
    expect(leerBorrador(clave)).not.toBeNull()
    await user.click(within(renglon).getByRole('button', { name: 'Sí, descartar' }))
    expect(leerBorrador(clave)).toBeNull()
    expect(await screen.findByText('¡Todo enviado!')).toBeInTheDocument()
  })
})

describe('Conexión con la cola, en la barra de arriba', () => {
  const enlace = () => screen.getByRole('link', { name: /Ver pendientes por enviar/ })
  const anuncio = () => screen.getAllByRole('status').find((s) => /En línea|Sin señal/.test(s.textContent ?? '')) as HTMLElement

  it('sin señal lo dice con el conteo, lleva a Pendientes y arranca el envío automático una vez', async () => {
    estadoCola.valor = { porEnviar: 3, conError: 0, enviando: false, deOtraPersona: 0, borradores: 0, contado: true, enLinea: false }
    montar('/centros/hoy')
    expect(await screen.findByText('Pantalla Hoy')).toBeInTheDocument()
    expect(anuncio()).toHaveTextContent('Sin señal. Lo que captures se guarda aquí y se envía solo. 3 por enviar.')
    expect(enlace()).toHaveTextContent('Sin señal')
    expect(enlace()).toHaveAttribute('href', '/centros/pendientes')
    expect(sincronizar.iniciarSincronizacion).toHaveBeenCalledTimes(1)
  })

  it('en línea y enviando dice «Enviando»', async () => {
    fijarEnLinea(true)
    estadoCola.valor = { porEnviar: 2, conError: 0, enviando: true, deOtraPersona: 0, borradores: 0, contado: true, enLinea: true }
    montar('/centros/hoy')
    expect(await screen.findByText('Pantalla Hoy')).toBeInTheDocument()
    expect(enlace()).toHaveTextContent('Enviando')
    expect(anuncio()).toHaveTextContent('En línea. Enviando.')
  })

  it('en línea y sin pendientes dice «En línea» y anuncia que nada está en espera', async () => {
    fijarEnLinea(true)
    montar('/centros/hoy')
    expect(await screen.findByText('Pantalla Hoy')).toBeInTheDocument()
    expect(enlace()).toHaveTextContent('En línea')
    expect(anuncio()).toHaveTextContent('En línea. Nada en espera.')
  })
})
