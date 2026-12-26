/** Conteo de la bodega en su pantalla (RF-CEN-10), con lo guardado en el celular y sin señal. Datos INVENTADOS. */
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router'
import { vi } from 'vitest'
import { recargarSinPerder } from '../src/lib/actualizacion'
import { guardarConteo, leerConteo } from '../src/lib/offline/conteos'
import { db, type CapturaLocal, type ConteoBorrador } from '../src/lib/offline/db'
import { operacionVacia, type Existencia, type Operacion } from '../src/lib/offline/operacion'
import { leerEstadoCola } from '../src/lib/offline/useEstadoCola'
import { PLANTILLAS_FASE_1 } from '../src/lib/routines/plantillasFase1'
import { idTarea } from '../src/lib/routines/tareas'
import type { RolApp } from '../src/lib/supabase/roles'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import type { CentroResumen, ModuloCentro, PlantillaRutinaFila } from '../src/lib/supabase/tipos'
import { rutas } from '../src/router'
import { crearClienteFalso } from './apoyo/clienteFalso'

const CENTRO: CentroResumen = { id: 'c0000000-0000-4000-8000-000000000001', codigo: 'VER', nombre: 'CIIDENNA Prueba', activo: true }
const ANA = 'd0000000-0000-4000-8000-000000000001'
const BETO = 'd0000000-0000-4000-8000-000000000002'
const HOY = '2026-12-23' // miércoles
const RUTA = '/centros/inventario/conteo'

/** La rutina como está en la base antes y después de sus unidades nuevas y su lista de productos. */
function r08(version: 1 | 2): PlantillaRutinaFila {
  const p = PLANTILLAS_FASE_1.find((x) => x.codigo === 'R-08')!
  const nuevas = ['bulto_40', 'bulto_50', 'litros', 'frascos']
  const campos = p.campos.map(({ catalogo, ...c }) => (version === 2 ? { ...c, catalogo } : { ...c, opciones: c.opciones?.filter((o) => !nuevas.includes(o.valor)) }))
  return { ...p, id: `t-R-08-v${version}`, version, campos, roles_captura: p.rolesCaptura, frecuencia_texto: null, quien_captura: null } as unknown as PlantillaRutinaFila
}

const insumo = (id: string, nombre: string, categoria: string, unidad_base = 'kg', mas = {}) => ({ id, nombre, categoria, unidad_base, activo: true, ...mas })
const existencia = (producto: string, insumo_id: string, categoria: string, mas: Partial<Existencia> = {}): Existencia => ({
  producto_clave: producto.toLowerCase(), producto, unidad_base: 'kg', categoria, existencia: 200, ultimo_conteo_fecha: '2026-12-16',
  ultimo_movimiento_fecha: null, insumo_id, esperado_hoy: 155, ...mas,
})
const OPERACION: Partial<Operacion> = {
  insumos: [
    insumo('i1', 'Alimento crecimiento', 'alimento'),
    insumo('i2', 'Maíz', 'ingrediente', 'kg', { unidad_habitual: 'bulto_40' }),
    insumo('i3', 'Cajas', 'empaque', 'piezas'),
    insumo('i4', 'Sal', 'ingrediente'),
  ],
  existencias: [
    existencia('Alimento crecimiento', 'i1', 'alimento'),
    existencia('Maíz', 'i2', 'ingrediente'),
    existencia('Cajas', 'i3', 'empaque', { unidad_base: 'piezas', esperado_hoy: null }),
  ],
}

async function guardar({ version = 1, centro = {}, operacion = {} }: { version?: 1 | 2; centro?: Partial<CentroResumen>; operacion?: Partial<Operacion> } = {}) {
  await db.centros.put({ ...CENTRO, ...centro })
  await db.plantillas.put(r08(version))
  await db.sincronizaciones.put({ centroId: CENTRO.id, sincronizadoEn: `${HOY}T12:00:00.000Z`, fechaTareas: HOY })
  await db.operacion.put({ ...operacionVacia(CENTRO.id), sincronizadoEn: `${HOY}T12:00:00.000Z`, ...OPERACION, ...operacion })
}

function montar({ uid = ANA, roles = ['campo'] as RolApp[], ruta = RUTA } = {}) {
  const sesion: EstadoSesion = {
    cliente: crearClienteFalso({ errorConsultas: { message: 'Failed to fetch' } }).comoSupabase,
    cargando: false, sesion: { user: { id: uid } } as EstadoSesion['sesion'], sesionSinConexion: true, persona: null, errorPerfil: false,
    reintentarPerfil: () => undefined, membresias: [], roles, esRolDeRed: false, mustChangePassword: false, estadoAcceso: null, destinoAcceso: null,
    // El centro de la sesión no trae el día de conteo.
    revisarAcceso: async () => undefined, centros: [CENTRO], centrosDeTrabajo: [CENTRO], centroActivo: CENTRO,
    elegirCentro: () => undefined, refrescarSesion: async () => undefined, salir: async () => undefined,
  }
  // Las rutas de verdad, sin el marco.
  const buscar = (lista: RouteObject[]): RouteObject | undefined => lista.find((r) => r.path === '/centros') ?? lista.map((r) => buscar(r.children ?? [])).find(Boolean)
  const router = createMemoryRouter([{ path: '/centros', children: buscar(rutas)!.children }], { initialEntries: [ruta] })
  render(
    <SesionContexto value={sesion}>
      <RouterProvider router={router} />
    </SesionContexto>,
  )
  return router
}

/**
 * Cierra la pantalla cuando ya no tiene nada por guardar. Lo que va en camino al celular se termina de guardar aunque se
 * cierre (así debe ser); si no se espera, cae encima de lo que se borra después y aparece en la siguiente pantalla.
 */
async function salir() {
  await waitFor(() => {
    const recargar = vi.fn()
    recargarSinPerder(recargar)
    expect(recargar, 'hay algo sin guardar').toHaveBeenCalled()
  })
  cleanup()
}

/** El foco pasa al buscador un momento después de tocar el botón: si no se espera, llega a media palabra y se lleva las demás letras. */
async function abrirAgregar(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Agregar otro producto' }))
  await waitFor(() => expect(screen.getByLabelText(/^Buscar en la lista/)).toHaveFocus())
}

const renglon = (producto: string) => screen.getByLabelText(producto).closest('li')!
const amarillos = () => [...document.querySelectorAll('a.bg-yema, button.bg-yema')]
const capturas = () => db.capturas.orderBy('capturadoEn').toArray()
const aLas = (hora: string, dia = HOY) => vi.setSystemTime(new Date(`${dia}T${hora}:00-06:00`))
const movimientoLocal = (codigo: string, datos: Record<string, unknown>, mas: Partial<CapturaLocal> = {}): CapturaLocal => ({
  id: crypto.randomUUID(), tareaId: null, centroId: CENTRO.id, plantillaId: `t-${codigo}`, plantillaVersion: 1, plantillaCodigo: codigo, fecha: HOY,
  areaId: null, parvadaId: null, datos, camposActualizadosEn: {}, fotoIds: [], autorId: ANA, capturadoEn: `${HOY}T13:00:00.000Z`, estado: 'pendiente', intentos: 0, ...mas,
})

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  aLas('12:00')
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
  await Promise.all(db.tables.map((t) => t.clear()))
})
afterEach(async () => {
  await salir()
  vi.useRealTimers()
  Reflect.deleteProperty(navigator, 'onLine')
})

describe('contar y enviar', () => {
  it.each([1, 2] as const)('con la versión %i: una captura por producto con la hora en que se contó; el vacío no se envía, el 0 sí y un doble toque no duplica', async (version) => {
    await guardar({ version })
    montar()
    const user = userEvent.setup()
    expect(await screen.findByText('Cuenta después de dar de comer.')).toBeVisible()
    expect(screen.getAllByRole('textbox').map((c) => (c as HTMLInputElement).labels![0]!.textContent)).toEqual(['Alimento crecimiento', 'Maíz', 'Cajas'])
    aLas('12:10')
    await user.type(screen.getByLabelText('Alimento crecimiento'), '150')
    aLas('12:20')
    await user.type(screen.getByLabelText('Cajas'), '0')
    aLas('12:45')
    const enviar = screen.getByRole('button', { name: 'Enviar conteo de 2 productos' })
    expect(amarillos()).toEqual([enviar])
    await user.dblClick(enviar)
    expect(await screen.findByText(/Contaste 2 productos\. 1 quedó sin contar\./)).toBeVisible()
    // El foco llega un momento después de dibujarse.
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Conteo guardado en tu celular' })).toHaveFocus())
    expect((await capturas()).map((c) => [c.datos, c.fecha, c.capturadoEn, c.plantillaId, c.estado])).toEqual([
      [{ producto: 'Alimento crecimiento', tipo_movimiento: 'conteo', cantidad: 150, unidad: 'kg', cantidad_kg: 150 }, HOY, `${HOY}T18:10:00.000Z`, `t-R-08-v${version}`, 'pendiente'],
      [{ producto: 'Cajas', tipo_movimiento: 'conteo', cantidad: 0, unidad: 'piezas' }, HOY, `${HOY}T18:20:00.000Z`, `t-R-08-v${version}`, 'pendiente'],
    ])
    expect(await db.conteos.count()).toBe(0)
    expect(amarillos()).toEqual([screen.getByRole('link', { name: 'Volver a Inventario' })])
    // «Enviado» solo cuando el servidor las tiene todas.
    const [una, otra] = await capturas()
    await db.capturas.update(una!.id, { estado: 'enviada' })
    await db.capturas.update(otra!.id, { estado: 'enviada' })
    expect(await screen.findByRole('heading', { name: 'Conteo enviado' })).toBeVisible()
  })

  it('cambiar la unidad cuenta como volver a escribir, y borrar la cantidad la deja sin contar', async () => {
    await guardar({ version: 2 })
    montar()
    const user = userEvent.setup()
    const maiz = await screen.findByLabelText('Maíz')
    expect(renglon('Maíz')).toHaveTextContent('bultos de 40 kg')
    await user.type(maiz, '2.5')
    aLas('12:30')
    await user.click(screen.getByRole('button', { name: 'Cambiar unidad de Maíz' }))
    await user.click(within(renglon('Maíz')).getByRole('radio', { name: 'Bultos de 50 kg' }))
    await waitFor(async () => expect((await leerConteo(CENTRO.id, ANA))?.filas[1]).toMatchObject({ cantidad: '2.5', unidad: 'bulto_50', contadoEn: `${HOY}T18:30:00.000Z` }))
    await user.clear(maiz)
    await waitFor(async () => expect((await leerConteo(CENTRO.id, ANA))?.filas[1]).toMatchObject({ cantidad: '', contadoEn: null }))
    await user.click(screen.getByRole('button', { name: 'Enviar conteo' }))
    expect(screen.getByText('Anota al menos un producto.')).toBeVisible()
    expect(await db.capturas.count()).toBe(0)
  })

  it('si una cantidad no se entiende o no se puede guardar, no se envía ninguna y lo contado sigue ahí', async () => {
    await guardar()
    montar()
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Alimento crecimiento'), '80')
    await user.type(screen.getByLabelText('Maíz'), 'dos')
    await user.click(screen.getByRole('button', { name: /Enviar conteo/ }))
    await waitFor(() => expect(screen.getByLabelText('Maíz')).toHaveFocus())
    expect(screen.getByLabelText('Maíz')).toBeInvalid()
    expect(await db.capturas.count()).toBe(0)

    await user.clear(screen.getByLabelText('Maíz'))
    await user.type(screen.getByLabelText('Maíz'), '2')
    const poner = vi.spyOn(db.capturas, 'put').mockRejectedValueOnce(new Error('Sin espacio'))
    await user.click(screen.getByRole('button', { name: 'Enviar conteo de 2 productos' }))
    expect(await screen.findByText(/No pudimos guardar tu conteo/)).toBeVisible()
    expect(await db.capturas.count()).toBe(0)
    // También lo último que se escribió, justo antes de enviar.
    expect((await leerConteo(CENTRO.id, ANA))?.filas.map((f) => f.cantidad)).toEqual(['80', '2', ''])
    poner.mockRestore()
    await user.click(screen.getByRole('button', { name: 'Enviar conteo de 2 productos' }))
    expect(await screen.findByText(/Contaste 2 productos/)).toBeVisible()
    expect(await db.capturas.count()).toBe(2)
  })
})

describe('a medias', () => {
  it('sobrevive a cerrar, cuenta como 1 a medias y cada persona tiene el suyo', async () => {
    await guardar()
    montar()
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Maíz'), '7')
    await waitFor(async () => expect((await leerConteo(CENTRO.id, ANA))?.filas[1]?.cantidad).toBe('7'))
    expect(await leerEstadoCola(db, ANA)).toMatchObject({ borradores: 1, porEnviar: 0 })
    await salir()
    montar({ uid: BETO })
    const deBeto = await screen.findByLabelText('Maíz')
    expect(deBeto).toHaveValue('')
    await user.type(deBeto, '9')
    await waitFor(async () => expect((await leerConteo(CENTRO.id, BETO))?.filas[1]?.cantidad).toBe('9'))
    await salir()
    montar()
    expect(await screen.findByLabelText('Maíz')).toHaveValue('7')
  })

  const SABADO = '2026-12-19'
  const deSabado = (): ConteoBorrador => ({
    centroId: CENTRO.id, autorId: ANA, fecha: SABADO, creadoEn: `${SABADO}T16:00:00.000Z`,
    filas: [
      { capturaId: crypto.randomUUID(), producto: 'Alimento crecimiento', cantidad: '90', unidad: 'kg', contadoEn: `${SABADO}T16:05:00.000Z` },
      { capturaId: crypto.randomUUID(), producto: 'Maíz', cantidad: '', unidad: 'kg', contadoEn: null },
    ],
  })

  it('el de otro día pregunta; al seguirlo, cada renglón conserva el día en que se contó', async () => {
    await guardar()
    await guardarConteo(deSabado())
    montar()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /Seguir con el del 19\sdic/ }))
    expect((await screen.findByLabelText('Alimento crecimiento')).closest('li')).toHaveTextContent(/Contado el 19\sdic/)
    // Lo que comieron desde el sábado no es un faltante.
    expect(renglon('Alimento crecimiento')).not.toHaveTextContent('La app esperaba')
    // Un producto que se empezó a mover después también sale.
    expect(screen.getByLabelText('Cajas')).toHaveValue('')
    await user.type(screen.getByLabelText('Maíz'), '4')
    await user.click(screen.getByRole('button', { name: 'Enviar conteo de 2 productos' }))
    await screen.findByText(/Contaste 2 productos/)
    expect((await capturas()).map((c) => [c.datos.producto, c.fecha])).toEqual([['Alimento crecimiento', SABADO], ['Maíz', HOY]])
  })

  it('al seguirlo ya no vuelve a preguntar ese día; al otro, sí', async () => {
    await guardar()
    await guardarConteo(deSabado())
    montar()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /Seguir con el del 19\sdic/ }))
    await user.type(await screen.findByLabelText('Maíz'), '4')
    await salir()
    montar()
    expect(await screen.findByLabelText('Maíz')).toHaveValue('4')
    expect(screen.getByLabelText('Alimento crecimiento')).toHaveValue('90')
    await salir()
    aLas('12:00', '2026-12-24')
    montar()
    expect(await screen.findByRole('button', { name: /Seguir con el del 19\sdic/ })).toBeVisible()
  })

  it('«Empezar de nuevo» borra lo de ese día', async () => {
    await guardar()
    await guardarConteo(deSabado())
    montar()
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Empezar de nuevo' }))
    expect(await screen.findByLabelText('Alimento crecimiento')).toHaveValue('')
    expect(await db.conteos.count()).toBe(0)
  })
})

describe('lo que esperaba la app', () => {
  it('sale después de escribir, y en ingredientes dice que se pudieron usar', async () => {
    await guardar()
    montar()
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Alimento crecimiento'), '150')
    // Mientras se escribe ya tiene su lugar: si apareciera al salir del cuadro, movería «Enviar conteo» a medio toque y ese toque se perdería.
    // La comparación espera a leer lo guardado en el celular.
    expect(await within(renglon('Alimento crecimiento')).findByText(/La app esperaba/)).not.toBeVisible()
    await user.type(screen.getByLabelText('Maíz'), '35')
    expect(renglon('Alimento crecimiento')).toHaveTextContent(/La app esperaba 155\skg, contaste 150\skg: faltan 5\skg\./)
    expect(within(renglon('Alimento crecimiento')).getByText(/La app esperaba/)).toBeVisible()
    await user.type(screen.getByLabelText('Cajas'), '3')
    expect(renglon('Maíz')).toHaveTextContent(/se usaron o faltan 120\skg\./)
    // Sin esperado (tampoco lo tiene logística en el alimento) no hay comparación.
    await user.click(screen.getByText('Cuenta después de dar de comer.'))
    expect(renglon('Cajas')).not.toHaveTextContent('esperaba')
  })

  it('con movimientos del producto por enviar, lo dice en lugar de comparar', async () => {
    await guardar()
    await db.capturas.put(movimientoLocal('R-08', { producto: 'MAIZ', tipo_movimiento: 'entrada', cantidad: 5, unidad: 'kg' }))
    montar()
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Maíz'), '35')
    await user.type(screen.getByLabelText('Alimento crecimiento'), '150')
    await waitFor(() => expect(renglon('Maíz')).toHaveTextContent('Hay movimientos por enviar; compara cuando se envíen.'))
    await user.click(screen.getByText('Cuenta después de dar de comer.'))
    expect(renglon('Alimento crecimiento')).toHaveTextContent('La app esperaba')
  })
})

describe('el alimento, si faltan bitácoras', () => {
  const PARVADA = 'a0000000-0000-4000-8000-000000000001'
  const tarea = (fecha: string) => idTarea(CENTRO.id, 'R-02', fecha, PARVADA)
  /** Una parvada en crecimiento y el último conteo del 21: tocaban las bitácoras del 22 y del 23. */
  async function conParvada(enviadas: string[]) {
    const crecimiento = PLANTILLAS_FASE_1.find((x) => x.codigo === 'R-02')!
    await guardar({ operacion: { existencias: OPERACION.existencias!.map((e) => ({ ...e, ultimo_conteo_fecha: '2026-12-21' })) } })
    await db.plantillas.put({ ...crecimiento, id: 't-R-02', roles_captura: crecimiento.rolesCaptura, frecuencia_texto: null, quien_captura: null } as unknown as PlantillaRutinaFila)
    await db.modulos.put({ id: 'm1', centro_id: CENTRO.id, tipo: 'crecedora', activo: true } as ModuloCentro)
    await db.parvadas.put({
      id: PARVADA, centro_id: CENTRO.id, area_id: null, linea_id: null, codigo: 'CRE-DEMO-01', lote_origen: null, fecha_nacimiento: '2026-11-01',
      hembras_iniciales: 100, machos_iniciales: 0, etapa: 'crecimiento', destino: null, activa: true,
    })
    await db.tareas.bulkPut(
      enviadas.map((fecha) => ({ id: tarea(fecha), centro_id: CENTRO.id, plantilla_id: 't-R-02', plantilla_version: 1, fecha, area_id: null, parvada_id: PARVADA, estado: 'enviada' as const, motivo_omision: null })),
    )
  }
  async function contar() {
    montar()
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Alimento crecimiento'), '130')
    await user.type(screen.getByLabelText('Maíz'), '150')
    await user.click(screen.getByText('Cuenta después de dar de comer.'))
    // La comparación espera a leer lo guardado en el celular.
    await waitFor(() => expect(renglon('Maíz')).toHaveTextContent('La app esperaba'))
  }

  it('sin la de hoy no dice que falta alimento: dice qué bitácora falta, y los ingredientes sí se comparan', async () => {
    await conParvada(['2026-12-22'])
    await contar()
    expect(renglon('Alimento crecimiento')).toHaveTextContent('Falta la bitácora de hoy; compara cuando se capture.')
    expect(renglon('Alimento crecimiento')).not.toHaveTextContent('La app esperaba')
    expect(renglon('Maíz')).toHaveTextContent('La app esperaba')
    // Al capturarla, sin salir de la pantalla: falta que se envíe.
    await db.capturas.put(movimientoLocal('R-02', {}, { tareaId: tarea(HOY), parvadaId: PARVADA }))
    await waitFor(() => expect(renglon('Alimento crecimiento')).toHaveTextContent('Hay bitácoras por enviar; compara cuando se envíen.'))
  })

  it('sin la de un día anterior tampoco; con todas, compara', async () => {
    await conParvada([HOY])
    await contar()
    expect(renglon('Alimento crecimiento')).toHaveTextContent(/Falta la bitácora del 22\sdic; compara cuando se capture\./)
    await salir()
    await db.conteos.clear()
    await conParvada(['2026-12-22', HOY])
    await contar()
    expect(renglon('Alimento crecimiento')).toHaveTextContent(/La app esperaba 155\skg, contaste 130\skg: faltan 25\skg\./)
  })
})

describe('agregar otro producto', () => {
  it('uno que ya está lleva a su renglón, aunque se escriba distinto; uno nuevo agrega el suyo', async () => {
    await guardar()
    montar()
    const user = userEvent.setup()
    await abrirAgregar(user)
    await user.click(screen.getByRole('radio', { name: /Otro/ }))
    await user.type(screen.getByLabelText('Nombre del producto'), 'MAIZ')
    await user.click(screen.getByRole('button', { name: 'Agregar al conteo' }))
    await waitFor(() => expect(screen.getByLabelText('Maíz')).toHaveFocus())

    await abrirAgregar(user)
    await user.click(screen.getByRole('radio', { name: 'Sal' }))
    await user.click(screen.getByRole('button', { name: 'Agregar al conteo' }))
    await waitFor(() => expect(screen.getByLabelText('Sal')).toHaveFocus())

    // Fuera de la lista: la unidad la dice la persona.
    await abrirAgregar(user)
    await user.click(screen.getByRole('radio', { name: /Otro/ }))
    await user.type(screen.getByLabelText('Nombre del producto'), 'Producto Prueba')
    await user.click(screen.getByRole('button', { name: 'Agregar al conteo' }))
    await user.type(await screen.findByLabelText('Producto Prueba'), '6')
    await user.click(screen.getByRole('button', { name: 'Enviar conteo de 1 producto' }))
    expect(await db.capturas.count()).toBe(0)
    await user.click(within(renglon('Producto Prueba')).getByRole('radio', { name: 'Piezas' }))
    await user.click(screen.getByRole('button', { name: 'Enviar conteo de 1 producto' }))
    await screen.findByText(/Contaste 1 producto\. 4 quedaron sin contar\./)
    expect((await capturas()).map((c) => c.datos)).toEqual([{ producto: 'Producto Prueba', tipo_movimiento: 'conteo', cantidad: 6, unidad: 'piezas' }])
  })
})

describe('el día de conteo', () => {
  const aviso = () => screen.queryByRole('link', { name: /Hoy toca contar la bodega/ })

  it('avisa en Hoy el día del centro, solo a quien cuenta, y se quita al contarla, aunque siga sin enviarse', async () => {
    await guardar({ centro: { dia_conteo: 3 } })
    montar({ ruta: '/centros/hoy' })
    const enlace = await screen.findByRole('link', { name: /Hoy toca contar la bodega.*Contar/ })
    expect(enlace).toHaveAttribute('href', RUTA)
    expect(enlace).not.toHaveClass('bg-yema')
    // De tres productos, con dos ya está contada.
    await db.capturas.bulkPut(['Maíz', 'Cajas'].map((producto) => movimientoLocal('R-08', { producto, tipo_movimiento: 'conteo', cantidad: 5, unidad: 'kg' })))
    await waitFor(() => expect(aviso()).not.toBeInTheDocument())
    await db.capturas.clear()
    await salir()
    montar({ ruta: '/centros/hoy', roles: ['mvz'] })
    expect(await screen.findByText('Hoy no tienes rutinas programadas')).toBeVisible()
    expect(aviso()).not.toBeInTheDocument()
    await salir()
    aLas('12:00', '2026-12-21') // lunes
    montar({ ruta: '/centros/hoy' })
    expect(await screen.findByText('Hoy no tienes rutinas programadas')).toBeVisible()
    expect(aviso()).not.toBeInTheDocument()
  })

  it('quien no cuenta la bodega no entra a la pantalla', async () => {
    await guardar()
    const router = montar({ roles: ['mvz'] })
    await waitFor(() => expect(router.state.location.pathname).toBe('/centros/inventario'))
  })
})

describe('desde Capturar', () => {
  it('el conteo es un renglón aparte que lleva a su pantalla', async () => {
    await guardar({ version: 2 })
    await db.modulos.put({ id: 'm1', centro_id: CENTRO.id, tipo: 'bodega', activo: true } as unknown as ModuloCentro)
    montar({ ruta: '/centros/capturar' })
    expect(await screen.findByRole('link', { name: /Inventario de alimento e insumos.*Entradas y salidas al momento$/ })).toHaveAttribute('href', '/centros/capturar/nueva/R-08')
    expect(screen.getByRole('link', { name: /Conteo de la bodega/ })).toHaveAttribute('href', RUTA)
  })

  it('un movimiento nuevo ya no ofrece contar un solo producto, y la liga anterior lleva al conteo', async () => {
    await guardar({ version: 2 })
    montar({ ruta: '/centros/capturar/nueva/R-08' })
    expect(within(await screen.findByRole('group', { name: 'Tipo de movimiento' })).getAllByRole('radio').map((r) => (r as HTMLInputElement).value)).toEqual(['entrada', 'salida', 'consumo'])
    await salir()
    const router = montar({ ruta: '/centros/capturar/nueva/R-08?v.tipo_movimiento=conteo' })
    await waitFor(() => expect(router.state.location.pathname).toBe(RUTA))
  })

  it('un conteo de un producto que ya estaba a medias se puede terminar', async () => {
    await guardar({ version: 2 })
    await db.capturas.put(movimientoLocal('R-08', { producto: 'Maíz', tipo_movimiento: 'conteo' }, { plantillaId: 't-R-08-v2', plantillaVersion: 2, estado: 'borrador' }))
    montar({ ruta: '/centros/capturar/nueva/R-08' })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /Atrás/ }))
    expect(await screen.findByRole('radio', { name: 'Conteo físico' })).toBeChecked()
  })
})
