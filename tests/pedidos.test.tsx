/** Pedidos recurrentes de las empresas en pantalla (RF-POR-10), con respuestas inventadas de la base. */
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { vi } from 'vitest'
import type { Cliente } from '../src/features/clientes/datosClientes'
import { opcionesDeEntrega, permisosPedidos } from '../src/features/clientes/datosPedidos'
import { EntregaSinEnviar } from '../src/features/clientes/EntregaSinEnviar'
import { EntregasCentro } from '../src/features/clientes/EntregasCentro'
import { PedidosRecurrentes } from '../src/features/clientes/PedidosRecurrentes'
import { ContextoPortal, type OrganizacionPortal } from '../src/features/portal/contextoPortal'
import { MisPedidos, type MisPedidosPortal } from '../src/features/portal/MisPedidos'
import { fechaLarga, sumarDiasFecha } from '../src/lib/dominio/fechas'
import { frecuenciaEnPalabras } from '../src/lib/dominio/pedidos'
import { db, TIPO_ENTREGA, type EnvioCola } from '../src/lib/offline/db'
import { comprimirFoto } from '../src/lib/offline/fotos'
import { configurarSincronizacion, crearTransporteSupabase, detenerSincronizacion, obtenerMotor } from '../src/lib/offline/sincronizar'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import { fechaHoyMexico } from '../src/lib/supabase/tipos'
import { crearClienteFalso, crearSesionFalsa, membresia, type Respuesta } from './apoyo/clienteFalso'

vi.mock('../src/lib/offline/fotos', async (original) => ({ ...(await original<object>()), comprimirFoto: vi.fn(async () => new Blob(['redibujada'], { type: 'image/jpeg' })) }))

const ORG = '00000000-0000-4000-8000-0000000000a1'
const PEDIDO = '00000000-0000-4000-8000-0000000000b1'
const CENTRO = '00000000-0000-4000-8000-0000000000d1'
const HOY = fechaHoyMexico()
const dia = (n: number) => sumarDiasFecha(HOY, n)
const bien = (data: unknown): Respuesta => ({ data, error: null })
const SIN_SENAL: Respuesta = { data: null, error: { code: '', message: 'TypeError: Failed to fetch' } }

const pedido = {
  id: PEDIDO,
  folio: 'P-ABCD1234',
  organizacion_id: ORG,
  nombre: 'Cocina Inventada',
  centro_id: CENTRO,
  frecuencia: 'semanal',
  dias: [1, 4],
  inicio: dia(-30),
  fin: null,
  estado: 'activo',
  lugar_entrega: 'Calle Inventada 1',
  indicaciones: 'Tocar el timbre',
}
const linea = { pedido_id: PEDIDO, producto_id: 'h1', nombre: 'Huevo rojo', unidad: 'cajas', cantidad: 30 }
const entrega = (fecha: string, cambios = {}) => ({
  entrega_id: null,
  pedido_id: PEDIDO,
  carpeta: `${ORG}/${PEDIDO}`,
  folio: pedido.folio,
  nombre: pedido.nombre,
  lugar_entrega: pedido.lugar_entrega,
  indicaciones: pedido.indicaciones,
  centro_id: CENTRO,
  fecha,
  fecha_efectiva: fecha,
  estado: 'programada',
  lineas: [],
  nota_cliente: null,
  nota_interna: null,
  fotos: [],
  origenes: [],
  ...cambios,
})
const RECEPCION = { captura_id: 'r1', fecha: dia(-2), productor: 'Productora Inventada', piezas: 360, comunidad: 'San Ejemplo', municipio: null, estado: 'Puebla' }

function montar(pantalla: (cliente: ReturnType<typeof crearClienteFalso>['comoSupabase']) => ReactNode, membresias: ReturnType<typeof membresia>[], respuestas: Record<string, Respuesta>) {
  const sesion = crearSesionFalsa()
  const { cliente, comoSupabase, control } = crearClienteFalso({
    sesion,
    tablas: {
      pedidos_huevo: [pedido],
      lineas_pedido: [linea],
      productos_catalogo: [
        { id: 'h1', nombre: 'Huevo rojo', categoria: 'huevo', unidad: 'cajas', activo: true },
        { id: 'a1', nombre: 'Alimento Prueba', categoria: 'insumo', unidad: 'costales', activo: true },
      ],
    },
  })
  control.respuestasRpc = respuestas
  const upload = vi.fn(async (_ruta: string, _foto: Blob) => ({ data: {}, error: null }))
  Object.assign(cliente, { storage: { from: () => ({ upload }) } })
  // El envío del celular, con este mismo cliente.
  configurarSincronizacion({ transporte: crearTransporteSupabase(() => comoSupabase), usarLocks: false })
  const centro = { id: CENTRO, codigo: 'INV', nombre: 'Inventado', activo: true }
  render(
    <SesionContexto value={{ cliente: comoSupabase, sesion, membresias, centros: [centro], centroActivo: centro } as unknown as EstadoSesion}>
      <MemoryRouter>{pantalla(comoSupabase)}</MemoryRouter>
    </SesionContexto>,
  )
  const enviado = (funcion: string) => (cliente.rpc.mock.calls as unknown as [string, { p: Record<string, unknown> }][]).filter(([f]) => f === funcion).map(([, { p }]) => p)
  return { user: userEvent.setup(), rpc: cliente.rpc, control, upload, enviado }
}
/** Los que se ven: lo escondido mientras hay un formulario no cuenta. */
const amarillos = () => [...screen.queryAllByRole('button'), ...screen.queryAllByRole('link')].filter((b) => b.className.includes('bg-yema '))

beforeAll(() => {
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:inventada')
  vi.spyOn(URL, 'revokeObjectURL').mockReturnValue()
})
afterAll(() => vi.restoreAllMocks())
const conSenal = (si: boolean) => {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => si })
  window.dispatchEvent(new Event(si ? 'online' : 'offline'))
}
beforeEach(() => Promise.all(db.tables.map((t) => t.clear())))
afterEach(async () => {
  cleanup()
  detenerSincronizacion()
  await obtenerMotor().esperarInactivo()
  Reflect.deleteProperty(navigator, 'onLine')
})

it('cada rol puede lo que dice la base', () => {
  const de = (rol: string, centro: string | null = null, enCentro?: string) => {
    const p = permisosPedidos([membresia(rol, centro)] as Parameters<typeof permisosPedidos>[0], enCentro)
    return [p.ver, p.editar, p.registrar].map(Number).join('')
  }
  expect([de('comercial'), de('compras'), de('admin_app'), de('direccion'), de('administracion'), de('mvz')]).toEqual(['111', '101', '110', '100', '100', '000'])
  expect([de('logistica', CENTRO, CENTRO), de('responsable_centro', CENTRO, CENTRO), de('campo', CENTRO, CENTRO), de('formacion', CENTRO, CENTRO)]).toEqual(['101', '100', '000', '000'])
  // Un rol de centro no cuenta en el Mando ni en otro centro.
  expect([de('logistica', CENTRO), de('logistica', CENTRO, 'otro'), de('comercial', CENTRO, CENTRO)]).toEqual(['000', '000', '000'])
})

it('la frecuencia y lo que se puede hacer con una entrega', () => {
  const con = (frecuencia: 'semanal' | 'quincenal' | 'mensual', dias: number[], inicio = '2026-12-07') => frecuenciaEnPalabras({ frecuencia, dias, inicio })
  expect([con('semanal', [4, 1]), con('semanal', [1, 2, 3, 4, 5, 6, 7]), con('quincenal', [2]), con('mensual', []), con('mensual', [], '2026-12-31')]).toEqual([
    'Cada lunes y jueves',
    'Todos los días',
    'Cada dos semanas: martes',
    'El día 7 de cada mes',
    'El día 31 de cada mes, o el último',
  ])
  const hace = (dias: number) => new Date(Date.now() - dias * 86_400_000).toISOString()
  expect(opcionesDeEntrega({ estado: 'entregada', entregada_en: hace(6.9) })).toEqual(['entregada'])
  expect(opcionesDeEntrega({ estado: 'entregada', entregada_en: hace(7.1) })).toEqual([])
  expect(opcionesDeEntrega({ estado: 'cancelada', entregada_en: null })).toEqual(['programada'])
})

describe('Portal: Mis pedidos', () => {
  const EMPRESA: OrganizacionPortal = { id: ORG, nombre: 'Empresa Inventada', tipo: 'empresa', rol: 'cliente_usuario' }
  const portal = (respuesta: Respuesta) =>
    montar(
      () => (
        <ContextoPortal value={{ portal: { organizacion: EMPRESA, organizaciones: [EMPRESA], elegir: () => {} }, aviso: null, revisar: async () => true }}>
          <MisPedidos />
        </ContextoPortal>
      ),
      [],
      { portal_mis_pedidos: respuesta },
    )
  const lineas = [{ nombre: 'Huevo rojo', cantidad: 30, unidad: 'cajas' }]

  it('primero la próxima entrega; cada una entregada dice de dónde viene', async () => {
    const datos: MisPedidosPortal = {
      pedidos: [{ ...pedido, lineas } as MisPedidosPortal['pedidos'][number]],
      proximas: [{ pedido_id: PEDIDO, nombre: 'Cocina Inventada', fecha: dia(2), cambio_de: dia(1) }],
      entregas: [
        { id: 'e1', pedido_id: PEDIDO, nombre: 'Cocina Inventada', fecha: '2026-11-05', estado: 'entregada', lineas, nota: 'Llegó completa', fotos: [], origen: [{ comunidad: 'San Ejemplo', municipio: 'Municipio Inventado', estado: 'Puebla' }] },
        { id: 'e2', pedido_id: PEDIDO, nombre: 'Cocina Inventada', fecha: '2026-11-02', estado: 'cancelada', lineas: [], nota: null, fotos: [], origen: [] },
      ],
    }
    const { user, rpc } = portal(bien(datos))
    expect(await screen.findByText(fechaLarga(dia(2)))).toBeVisible()
    expect(rpc).toHaveBeenCalledWith('portal_mis_pedidos', { p_org: ORG })
    expect(screen.getByText(`Cambió de fecha: era el ${fechaLarga(dia(1))}.`)).toBeVisible()
    expect(screen.getByText('Cada lunes y jueves')).toBeVisible()
    expect(screen.getByText('Cancelada')).toBeVisible()
    await user.click(screen.getByRole('button', { name: /5 de noviembre/ }))
    expect(screen.getByRole('heading', { name: 'De dónde viene este huevo' })).toBeVisible()
    expect(screen.getByText('San Ejemplo, Municipio Inventado, Puebla')).toBeVisible()
    expect(amarillos().map((b) => b.getAttribute('href'))).toEqual(['/portal/incidencias/nueva?categoria=calidad'])
    expect(screen.getByRole('link', { name: 'Pedir un cambio' })).toHaveAttribute('href', '/portal/incidencias/nueva?categoria=administrativa')
  })

  it('sin pedidos ofrece una solicitud; si falla, deja intentar otra vez', async () => {
    portal(bien({ pedidos: [], proximas: [], entregas: [] }))
    expect(await screen.findByText('Aún no hay pedidos')).toBeVisible()
    expect(amarillos().map((b) => b.getAttribute('href'))).toEqual(['/portal/solicitudes/nueva'])
    cleanup()
    portal({ data: null, error: { code: 'XX000', message: 'no' } })
    expect(await screen.findByText('No pudimos traer sus pedidos.')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Intentar otra vez' })).toBeVisible()
  })
})

describe('Centros: entregas', () => {
  it('logística registra con foto redibujada y origen, y se envía sola', async () => {
    const { user, upload, enviado } = montar(() => <EntregasCentro />, [membresia('logistica', CENTRO)], {
      entregas_del_equipo: bien([entrega(HOY), entrega(dia(-3))]),
      recepciones_para_origen: bien([RECEPCION]),
      registrar_entrega: bien({ id: 'x' }),
    })
    expect((await screen.findAllByRole('heading', { level: 2 })).map((h) => h.textContent)).toEqual(['Atrasadas (1)', 'Hoy (1)'])
    // Lo que pide el pedido, aunque la entrega no lo traiga.
    expect(screen.getAllByText('Huevo rojo: 30 cajas')).toHaveLength(2)
    await user.click(within(screen.getByRole('region', { name: 'Atrasadas (1)' })).getByRole('button', { name: /Cocina Inventada/ }))
    await user.click(screen.getByRole('button', { name: 'Registrar o cambiar' }))
    expect(amarillos().map((b) => b.textContent)).toEqual(['Guardar'])

    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(screen.getByText('Escribe cuánto se entregó. Si no se entregó, pon 0.')).toBeVisible()
    expect(screen.getByLabelText('Huevo rojo que se entregó')).toHaveFocus()
    await user.click(screen.getByRole('button', { name: /Lo del pedido: 30 cajas/ }))
    const original = new File(['con ubicación'], 'foto.jpg', { type: 'image/jpeg' })
    await user.upload(screen.getByLabelText(/Agregar fotos/), original)
    expect(comprimirFoto).toHaveBeenCalledWith(original, { exigirRedibujo: true })
    await user.selectOptions(await screen.findByLabelText(/Tomar de lo recibido en acopio/), 'r1')
    expect(screen.getByLabelText('Comunidad')).toHaveValue('San Ejemplo')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(screen.getByLabelText('Municipio')).toHaveFocus()
    await user.type(screen.getByLabelText('Municipio'), 'Municipio Inventado')
    await user.type(screen.getByLabelText(/Nota para el cliente/), 'Llegó completa')

    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    // Con señal no se dice que la espera.
    expect(await screen.findByText('Guardamos la entrega de Cocina Inventada.')).toBeVisible()
    await waitFor(() => expect(enviado('registrar_entrega')).toHaveLength(1))
    const [enviada] = enviado('registrar_entrega')
    const ruta = upload.mock.calls[0]![0]
    expect(ruta).toMatch(new RegExp(`^${ORG}/${PEDIDO}/[0-9a-f-]{36}\\.jpg$`))
    expect(enviada).toMatchObject({
      antes: 'programada',
      pedido_id: PEDIDO,
      fecha: dia(-3),
      fecha_efectiva: dia(-3),
      estado: 'entregada',
      lineas: [{ nombre: 'Huevo rojo', cantidad: 30, unidad: 'cajas' }],
      nota_cliente: 'Llegó completa',
      nota_interna: null,
      fotos: [ruta],
      origenes: [{ captura_id: 'r1', productor: 'Productora Inventada', comunidad: 'San Ejemplo', municipio: 'Municipio Inventado', estado: 'Puebla' }],
    })
  })

  it('cambiar de fecha no manda cantidades; el responsable solo mira', async () => {
    const respuestas = { entregas_del_equipo: bien([entrega(dia(3), { nota_cliente: 'Nota anterior' })]), registrar_entrega: bien({ id: 'x' }) }
    const { user, enviado } = montar(() => <EntregasCentro />, [membresia('logistica', CENTRO)], respuestas)
    await user.click(await screen.findByRole('button', { name: /Cocina Inventada/ }))
    await user.click(screen.getByRole('button', { name: 'Registrar o cambiar' }))
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(screen.getByText('Elige qué pasó con esta entrega.')).toBeVisible()
    await user.click(screen.getByRole('radio', { name: 'Será otro día' }))
    // El cliente solo recibe la nota de una entregada o cancelada.
    expect(screen.queryByLabelText(/Nota para el cliente/)).toBeNull()
    const campo = screen.getByLabelText('¿Qué día se entregará?')
    await user.clear(campo)
    // Más lejos, saldría de la lista y ya nadie podría corregirla.
    await user.type(campo, dia(15))
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(screen.getByText(`Escribe la fecha completa, de hoy al ${fechaLarga(dia(14))}.`)).toBeVisible()
    expect(enviado('registrar_entrega')).toEqual([])
    await user.clear(campo)
    await user.type(campo, dia(5))
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText(`La entrega de Cocina Inventada quedó para el ${fechaLarga(dia(5))}.`)).toBeVisible()
    await waitFor(() => expect(enviado('registrar_entrega')).toHaveLength(1))
    expect(enviado('registrar_entrega')[0]).toMatchObject({ estado: 'programada', fecha: dia(3), fecha_efectiva: dia(5), nota_cliente: null, lineas: [], fotos: [], origenes: [] })

    cleanup()
    const mira = montar(() => <EntregasCentro />, [membresia('responsable_centro', CENTRO)], respuestas)
    await mira.user.click(await screen.findByRole('button', { name: /Cocina Inventada/ }))
    expect(screen.getByText('Tocar el timbre')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Registrar o cambiar' })).toBeNull()
  })

  const abrirFila = async (user: ReturnType<typeof userEvent.setup>) => user.click(await screen.findByRole('button', { name: /^Cocina Inventada/ }))

  it('sin señal: se ve lo guardado, se registra, se corrige con lo escrito y sale una sola vez al volver', async () => {
    const respuestas = { entregas_del_equipo: bien([entrega(HOY), entrega(dia(-9), { estado: 'entregada', nombre: 'Ya Entregada' })]), registrar_entrega: bien({ id: 'x' }) }
    montar(() => <EntregasCentro />, [membresia('logistica', CENTRO)], respuestas)
    expect(await screen.findByText('Entregadas y canceladas (1)')).toBeInTheDocument()
    cleanup()

    conSenal(false)
    const { user, rpc, enviado, upload } = montar(() => <EntregasCentro />, [membresia('logistica', CENTRO)], respuestas)
    expect(await screen.findByText(/^Esta lista es de hoy a las/)).toBeVisible()
    expect(screen.getByText('Puedes registrar entregas: se envían solas al volver la señal. Las ya entregadas se ven con señal.')).toBeVisible()
    expect(screen.queryByText('Entregadas y canceladas (1)')).toBeNull()
    await abrirFila(user)
    await user.click(screen.getByRole('button', { name: 'Registrar o cambiar' }))
    expect(await screen.findByText('Sin señal no podemos traer lo recibido en acopio. Escribe el origen, o agrégalo después.')).toBeVisible()
    await user.type(screen.getByLabelText('Huevo rojo que se entregó'), '28')
    await user.upload(screen.getByLabelText(/Agregar fotos/), new File(['x'], 'foto.jpg', { type: 'image/jpeg' }))
    await user.type(screen.getByLabelText(/Nota para el cliente/), 'Llegó completa')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('Guardamos la entrega de Cocina Inventada. Se envía sola cuando haya señal.')).toBeVisible()

    const region = within(await screen.findByRole('region', { name: 'Sin enviar (1)' }))
    expect(region.getByRole('button', { name: /^Cocina Inventada/ })).toHaveTextContent('Huevo rojo: 28 cajasPor enviar')
    await abrirFila(user)
    await user.click(screen.getByRole('button', { name: 'Corregir' }))
    expect(await screen.findByLabelText(/Nota para el cliente/)).toHaveValue('Llegó completa')
    expect(screen.getAllByAltText('Foto 1')).toHaveLength(1)
    await user.clear(screen.getByLabelText('Huevo rojo que se entregó'))
    await user.type(screen.getByLabelText('Huevo rojo que se entregó'), '29')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(async () => expect(await db.cola.count()).toBe(1))
    expect(await screen.findByText('Guardamos la entrega de Cocina Inventada. Se envía sola cuando haya señal.')).toBeVisible()
    expect(rpc).not.toHaveBeenCalledWith('recepciones_para_origen', expect.anything())
    expect(enviado('registrar_entrega')).toEqual([])

    await act(async () => {
      conSenal(true)
      await obtenerMotor().alVolverSenal()
    })
    expect(enviado('registrar_entrega')).toMatchObject([{ antes: 'programada', lineas: [{ cantidad: 29 }], nota_cliente: 'Llegó completa', fotos: [upload.mock.calls[0]![0]] }])
    expect(upload).toHaveBeenCalledOnce()
    // Ya se envió: la nota se quita, y no regresa si se vuelve a ir la señal.
    expect(await screen.findByText('Guardamos la entrega de Cocina Inventada.')).toBeVisible()
    await act(async () => conSenal(false))
    expect(screen.queryByText(/Se envía sola/)).toBeNull()
  })

  it('si la respuesta se perdió y alguien más la corrigió, la foto que ya había llegado no se repite', async () => {
    const id = '00000000-0000-4000-8000-0000000000f1'
    const enLaBase = `${ORG}/${PEDIDO}/${id}.jpg`
    const p = { pedido_id: PEDIDO, fecha: HOY, fecha_efectiva: HOY, estado: 'entregada', lineas: [{ nombre: 'Huevo rojo', unidad: 'cajas', cantidad: 28 }], nota_cliente: null, nota_interna: null, fotos: [], origenes: [] }
    await db.cola.put({
      id: 'x1', tipo: TIPO_ENTREGA, intentos: 2, estado: 'error', ultimoError: 'Alguien más ya registró esta entrega.', siguienteIntento: null, creadoEn: new Date().toISOString(),
      payload: { autorId: null, p, fotoIds: [id], entrega: entrega(HOY) },
    } as EnvioCola)
    await db.fotos.put({ id, colaId: 'x1', centroId: CENTRO, blob: new Blob(['x']), tipoMime: 'image/jpeg', tamanoBytes: 1, tomadaEn: new Date().toISOString(), autorId: null, ruta: null, estado: 'pendiente' })
    const { user, enviado } = montar(() => <EntregasCentro />, [membresia('logistica', CENTRO)], {
      entregas_del_equipo: bien([entrega(HOY, { entrega_id: 'e1', estado: 'entregada', entregada_en: new Date().toISOString(), lineas: [{ nombre: 'Huevo rojo', unidad: 'cajas', cantidad: 25 }], fotos: [enLaBase] })]),
      registrar_entrega: bien({ id: 'e1' }),
    })
    await waitFor(() => expect(screen.getByRole('button', { name: /^Cocina Inventada/ })).toHaveTextContent('Huevo rojo: 25 cajasCon error'))
    await abrirFila(user)
    await user.click(screen.getByRole('button', { name: 'Corregir y enviar' }))
    expect(await screen.findByLabelText('Huevo rojo que se entregó')).toHaveValue('28')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(enviado('registrar_entrega')).toHaveLength(1))
    expect(enviado('registrar_entrega')[0]).toMatchObject({ fotos: [enLaBase], lineas: [{ cantidad: 28 }] })
  })

  it('si alguien más ya la registró se dice, y se corrige desde lo que anotó o se descarta', async () => {
    const RECHAZO = 'Alguien más ya registró esta entrega. Revisa lo que anotó antes de cambiarla.'
    const { user, control, enviado } = montar(() => <EntregasCentro />, [membresia('logistica', CENTRO)], {
      entregas_del_equipo: bien([entrega(HOY)]),
      registrar_entrega: { data: null, error: { code: '22023', message: RECHAZO } },
    })
    await abrirFila(user)
    await user.click(screen.getByRole('button', { name: 'Registrar o cambiar' }))
    await user.type(screen.getByLabelText('Huevo rojo que se entregó'), '28')
    control.respuestasRpc.entregas_del_equipo = bien([
      entrega(HOY, { entrega_id: 'e1', estado: 'entregada', entregada_en: new Date().toISOString(), lineas: [{ nombre: 'Huevo rojo', unidad: 'cajas', cantidad: 25 }], fotos: ['de-otra.jpg'] }),
    ])
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(screen.getByRole('button', { name: /^Cocina Inventada/ })).toHaveTextContent('Con error'))
    // Lo de la otra persona llega con la siguiente descarga.
    cleanup()
    const otra = montar(() => <EntregasCentro />, [membresia('logistica', CENTRO)], control.respuestasRpc)
    await waitFor(() => expect(screen.getByRole('button', { name: /^Cocina Inventada/ })).toHaveTextContent('Huevo rojo: 25 cajasCon error'))
    await abrirFila(otra.user)
    expect(screen.getByText(RECHAZO)).toBeVisible()
    expect(amarillos().map((b) => b.textContent)).toEqual(['Corregir y enviar'])
    expect(screen.queryByRole('button', { name: /Enviar sin fotos/ })).toBeNull()

    otra.control.respuestasRpc = { ...otra.control.respuestasRpc, registrar_entrega: bien({ id: 'e1' }) }
    await otra.user.click(screen.getByRole('button', { name: 'Corregir y enviar' }))
    expect(await screen.findByLabelText('Huevo rojo que se entregó')).toHaveValue('28')
    await otra.user.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(otra.enviado('registrar_entrega')).toHaveLength(1))
    // Dice que ya la vio entregada, y no se lleva las fotos de la otra persona.
    expect(otra.enviado('registrar_entrega')[0]).toMatchObject({ id: 'e1', antes: 'entregada', fotos: ['de-otra.jpg'] })
    expect(enviado('registrar_entrega')).toMatchObject([{ antes: 'programada' }])
  })

  it('si alguien más la canceló y sí se entregó, se corrige sin perder lo escrito', async () => {
    const respuestas = {
      entregas_del_equipo: bien([entrega(HOY)]),
      registrar_entrega: { data: null, error: { code: '22023', message: 'Alguien más ya registró esta entrega. Revisa lo que anotó antes de cambiarla.' } } as Respuesta,
    }
    const { user, control, enviado } = montar(() => <EntregasCentro />, [membresia('logistica', CENTRO)], respuestas)
    await abrirFila(user)
    await user.click(screen.getByRole('button', { name: 'Registrar o cambiar' }))
    await user.type(screen.getByLabelText('Huevo rojo que se entregó'), '28')
    control.respuestasRpc.entregas_del_equipo = bien([entrega(HOY, { entrega_id: 'e1', estado: 'cancelada', actualizado_en: '2026-12-21T18:00:00Z', nota_interna: 'Cerraron por hoy' })])
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(screen.getByRole('button', { name: /^Cocina Inventada/ })).toHaveTextContent(/Cancelada.*Con error/), { timeout: 5_000 })
    await abrirFila(user)
    expect(screen.getByText('Cerraron por hoy')).toBeVisible()
    control.respuestasRpc.registrar_entrega = bien({ id: 'e1' })
    await user.click(screen.getByRole('button', { name: 'Corregir y enviar' }))
    expect(await screen.findByLabelText('Huevo rojo que se entregó')).toHaveValue('28')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(enviado('registrar_entrega')).toHaveLength(2))
    expect(enviado('registrar_entrega')[1]).toMatchObject({ id: 'e1', estado: 'entregada', antes: 'cancelada', visto_en: '2026-12-21T18:00:00Z', lineas: [{ cantidad: 28 }] })
  })

  it('enviar sin fotos pregunta antes de borrarlas', async () => {
    conSenal(false)
    const envio: EnvioCola = {
      id: 'x1', tipo: TIPO_ENTREGA, intentos: 1, estado: 'error', ultimoError: 'El servidor no aceptó una de las fotos (formato o tamaño).', siguienteIntento: null,
      creadoEn: new Date().toISOString(), fotoRechazada: true, payload: { autorId: null, p: { pedido_id: PEDIDO, fecha: HOY, fotos: [] }, fotoIds: ['f1'], entrega: entrega(HOY) },
    }
    await db.cola.put(envio)
    await db.fotos.put({ id: 'f1', colaId: 'x1', centroId: CENTRO, blob: new Blob(['x']), tipoMime: 'image/jpeg', tamanoBytes: 1, tomadaEn: envio.creadoEn, autorId: null, ruta: null, estado: 'pendiente' })
    const { user } = montar(() => <EntregaSinEnviar envio={envio} />, [membresia('logistica', CENTRO)], {})
    await user.click(screen.getByRole('button', { name: /^Enviar sin fotos/ }))
    expect(screen.getByRole('alertdialog', { name: '¿Enviar la entrega de Cocina Inventada sin fotos?' })).toHaveTextContent('No se puede deshacer.')
    expect(await db.fotos.count()).toBe(1)
    await user.click(screen.getByRole('button', { name: 'No, conservarlas' }))
    expect(screen.getByRole('button', { name: /^Enviar sin fotos/ })).toHaveFocus()
    expect(await db.cola.get('x1')).toMatchObject({ estado: 'error', payload: { fotoIds: ['f1'] } })

    await user.click(screen.getByRole('button', { name: /^Enviar sin fotos/ }))
    await user.click(screen.getByRole('button', { name: 'Sí, enviar sin fotos' }))
    await waitFor(async () => expect(await db.cola.get('x1')).toMatchObject({ estado: 'pendiente', payload: { fotoIds: [] } }))
    expect(await db.fotos.count()).toBe(0)
  })

  it('sin señal y sin haberlas bajado nunca, lo dice', async () => {
    conSenal(false)
    montar(() => <EntregasCentro />, [membresia('logistica', CENTRO)], {})
    expect(await screen.findByText('Necesitas señal una vez para ver las entregas')).toBeVisible()
  })
})

describe('Mando: pedidos', () => {
  const empresa = (id: string, nombre: string, tipo = 'empresa') => ({ id, nombre, tipo, municipio: null, estado: null, contacto_principal: null, activa: true }) as Cliente
  const organizaciones = [empresa(ORG, 'Empresa Inventada'), empresa('o2', 'Otra Inventada'), empresa('o3', 'Productor Inventado', 'productor')]
  const mando = (rol: string, respuestas: Record<string, Respuesta> = {}, hayAviso = true) =>
    montar((c) => <PedidosRecurrentes cliente={c} organizaciones={organizaciones} hayAviso={hayAviso} />, [membresia(rol)], { entregas_del_equipo: bien([entrega(HOY)]), ...respuestas })

  it('una entrega se guarda directo, con cómo se veía; si se va la señal no pierde lo escrito', async () => {
    const { user, control, enviado } = mando('comercial', { registrar_entrega: SIN_SENAL })
    await user.click(within(await screen.findByRole('region', { name: 'Hoy (1)' })).getByRole('button', { name: /Cocina Inventada/ }))
    await user.click(screen.getByRole('button', { name: 'Registrar o cambiar' }))
    await user.click(await screen.findByRole('button', { name: /Lo del pedido: 30 cajas/ }))
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText(/No hay conexión/)).toBeVisible()
    expect(screen.getByLabelText('Huevo rojo que se entregó')).toHaveValue('30')
    control.respuestasRpc.registrar_entrega = bien({ id: 'x' })
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('Guardamos la entrega de Cocina Inventada.')).toBeVisible()
    expect(enviado('registrar_entrega')).toMatchObject([{ antes: 'programada', fecha: HOY }, { antes: 'programada', fecha: HOY }])
    expect(await db.cola.count()).toBe(0)
  })

  it('si alguien más la cambió, trae otra vez la lista: al abrirla de nuevo sale como quedó', async () => {
    const RECHAZO = 'Alguien más ya registró esta entrega. Revisa lo que anotó antes de cambiarla.'
    const { user, control, enviado } = mando('comercial', { registrar_entrega: { data: null, error: { code: '22023', message: RECHAZO } } })
    await user.click(within(await screen.findByRole('region', { name: 'Hoy (1)' })).getByRole('button', { name: /Cocina Inventada/ }))
    await user.click(screen.getByRole('button', { name: 'Registrar o cambiar' }))
    await user.click(await screen.findByRole('button', { name: /Lo del pedido: 30 cajas/ }))
    control.respuestasRpc.entregas_del_equipo = bien([entrega(HOY, { entrega_id: 'e1', actualizado_en: '2026-12-21T18:00:00Z', nota_interna: 'De logística' })])
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText(RECHAZO)).toBeVisible()
    expect(screen.getByLabelText('Huevo rojo que se entregó')).toHaveValue('30')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(await screen.findByText('De logística')).toBeVisible()
    control.respuestasRpc.registrar_entrega = bien({ id: 'e1' })
    await user.click(screen.getByRole('button', { name: 'Registrar o cambiar' }))
    await user.click(await screen.findByRole('button', { name: /Lo del pedido: 30 cajas/ }))
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('Guardamos la entrega de Cocina Inventada.')).toBeVisible()
    expect(enviado('registrar_entrega').map((p) => (p as { visto_en: string | null }).visto_en)).toEqual([null, '2026-12-21T18:00:00Z'])
  })

  it('Comercial da de alta; un folio repetido se intenta con otro identificador', async () => {
    const { user, rpc, enviado } = mando('comercial')
    await user.click(await screen.findByRole('button', { name: 'Agregar pedido' }))
    const opciones = within(screen.getByLabelText('Empresa')).getAllByRole('option').map((o) => o.textContent)
    expect(opciones).toEqual(['Elige una empresa', 'Empresa Inventada', 'Otra Inventada'])
    await user.selectOptions(screen.getByLabelText('Empresa'), 'Otra Inventada')
    await user.type(screen.getByLabelText('Lugar que recibe'), 'Comedor Inventado')
    expect(screen.queryByRole('checkbox', { name: 'Alimento Prueba' })).toBeNull()
    await user.click(await screen.findByRole('checkbox', { name: 'Huevo rojo' }))
    await user.type(screen.getByLabelText('Huevo rojo en cada entrega'), '12')
    await user.type(screen.getByLabelText('Lugar de entrega'), 'Calle Inventada 2')
    await user.click(screen.getByRole('button', { name: 'Guardar pedido' }))
    expect(screen.getByText('Elige al menos un día.')).toBeVisible()
    await user.click(screen.getByRole('checkbox', { name: 'Martes' }))
    expect(amarillos()).toHaveLength(1)

    rpc.mockImplementationOnce(async () => ({ data: null, error: { code: '23505', message: 'folio' } }))
    await user.click(screen.getByRole('button', { name: 'Guardar pedido' }))
    expect(await screen.findByText('Guardamos el pedido de Comedor Inventado.')).toBeVisible()
    const [primero, segundo] = enviado('guardar_pedido')
    expect(segundo!.id).not.toBe(primero!.id)
    expect(segundo).toMatchObject({
      organizacion_id: 'o2',
      nombre: 'Comedor Inventado',
      centro_id: null,
      frecuencia: 'semanal',
      dias: [2],
      inicio: HOY,
      fin: null,
      estado: 'activo',
      lugar_entrega: 'Calle Inventada 2',
      indicaciones: null,
      lineas: [{ producto_id: 'h1', cantidad: 12 }],
    })
  })

  it('al cambiarlo conserva empresa e identificador; Dirección y sin aviso no lo cambian', async () => {
    const { user, enviado } = mando('admin_app')
    const pedidos = await screen.findByRole('region', { name: 'Pedidos (1)' })
    await user.click(within(pedidos).getByRole('button', { name: /Cocina Inventada/ }))
    await user.click(within(pedidos).getByRole('button', { name: 'Cambiar el pedido' }))
    expect(screen.queryByLabelText('Empresa')).toBeNull()
    await user.click(screen.getByRole('radio', { name: 'Cada mes' }))
    await user.click(screen.getByRole('radio', { name: /En pausa/ }))
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(enviado('guardar_pedido')[0]).toMatchObject({ id: PEDIDO, organizacion_id: ORG, frecuencia: 'mensual', dias: [], estado: 'pausado' }))

    for (const [rol, aviso, texto] of [
      ['direccion', true, /los cambian Comercial/],
      ['comercial', false, /falta que Dirección publique/],
    ] as const) {
      cleanup()
      mando(rol, {}, aviso)
      expect(await screen.findByText(texto)).toBeVisible()
      expect(screen.queryByRole('button', { name: 'Agregar pedido' })).toBeNull()
    }
  })
})
