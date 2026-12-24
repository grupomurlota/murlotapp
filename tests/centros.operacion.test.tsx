import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { vi } from 'vitest'
import { PaginaDetalleParvada } from '../src/features/centros/PaginaDetalleParvada'
import { PaginaInventario } from '../src/features/centros/PaginaInventario'
import { PaginaMas } from '../src/features/centros/PaginaMas'
import { PaginaParvadas } from '../src/features/centros/PaginaParvadas'
import { cuentaDeAlimento, semaforoDias } from '../src/features/centros/operacion/alimento'
import { PaginaCajaChica } from '../src/features/centros/operacion/PaginaCajaChica'
import { PaginaIncubacion } from '../src/features/centros/operacion/PaginaIncubacion'
import { PaginaVacunas } from '../src/features/centros/operacion/PaginaVacunas'
import { PaginaAcopio, PaginaEntregas, PaginaVehiculos } from '../src/features/centros/operacion/PaginasLogistica'
import { avisoVacunas, recordatorioVacunas } from '../src/features/centros/operacion/textos'
import { db, type CapturaLocal } from '../src/lib/offline/db'
import { PLANTILLAS_FASE_1 } from '../src/lib/routines/plantillasFase1'
import { operacionVacia, type Existencia, type LoteIncubacion, type Operacion, type VacunaCalendario } from '../src/lib/offline/operacion'
import type { RolApp } from '../src/lib/supabase/roles'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import type { CentroResumen, Parvada, PlantillaRutinaFila } from '../src/lib/supabase/tipos'
import { crearClienteFalso } from './apoyo/clienteFalso'

/* Pantallas de operación de Centros con lo guardado en el celular, sin señal. Datos INVENTADOS. */
const CENTRO: CentroResumen = { id: 'c0000000-0000-4000-8000-000000000001', codigo: 'VER', nombre: 'Prueba', activo: true }
const P1 = 'p0000000-0000-4000-8000-000000000001'
const P2 = 'p0000000-0000-4000-8000-000000000002'

const parvada = (id: string, codigo: string): Parvada => ({
  id, centro_id: CENTRO.id, area_id: 'a1', linea_id: null, codigo, lote_origen: null, fecha_nacimiento: '2026-10-19',
  hembras_iniciales: 560, machos_iniciales: 0, etapa: 'crecimiento', destino: 'propia', activa: true,
})
const vacuna = (datos: Partial<VacunaCalendario>): VacunaCalendario => ({
  parvada_id: P1, parvada_codigo: 'CRE-DEMO-01', plan_id: 'v1', vacuna: 'viruela', nombre: 'Viruela', via: 'puncion_ala',
  semana_edad: 8, fecha_programada: '2026-12-14', fecha_aplicada: null, estado: 'vencida', ...datos,
})
const existencia = (datos: Partial<Existencia>): Existencia => ({
  producto_clave: 'alimento', producto: 'Alimento crecimiento', unidad_base: 'kg', categoria: 'alimento', existencia: 3101,
  ultimo_conteo_fecha: '2026-12-21', ultimo_movimiento_fecha: null, ...datos,
})
const movimiento = (id: string, tipo: string, cantidad: number, fecha = '2026-12-16') => ({
  id, fecha, producto: 'Alimento crecimiento', tipo, cantidad, unidad: 'kg', cantidad_base: cantidad, unidad_base: 'kg',
})
const lote = (id: string, datos: Partial<LoteIncubacion>): LoteIncubacion => ({
  id, fecha: '2026-12-17', incubadora_area_id: 'a1', fecha_ingreso: '2026-12-17', linea: null, huevos_ingresados: 900, descartados: 0,
  nacedora_area_id: null, fecha_nacedora: null, fecha_eclosion: null, nacidos_vivos: null, porcentaje_nacimiento: null, estado: 'cargado', datos: {}, ...datos,
})

async function guardar(operacion: Partial<Operacion> = {}, parvadas = [parvada(P1, 'CRE-DEMO-01'), parvada(P2, 'CRE-DEMO-02')]) {
  await db.centros.put(CENTRO)
  await db.modulos.put({ id: 'm1', centro_id: CENTRO.id, tipo: 'incubacion', activo: true })
  await db.areas.put({ id: 'a1', centro_id: CENTRO.id, modulo_id: 'm1', nombre: 'Corral Prueba', tipo_area: 'corral', capacidad: 500, activa: true })
  await db.parvadas.bulkPut(parvadas)
  await db.sincronizaciones.put({ centroId: CENTRO.id, sincronizadoEn: '2026-12-22T12:00:00.000Z', fechaTareas: '2026-12-22' })
  await db.operacion.put({ ...operacionVacia(CENTRO.id), sincronizadoEn: '2026-12-22T12:00:00.000Z', ...operacion })
}

function montar(pantalla: ReactElement, roles: RolApp[] = ['responsable_centro'], ruta = '/') {
  const sesion: EstadoSesion = {
    cliente: crearClienteFalso({ errorConsultas: { message: 'Failed to fetch' } }).comoSupabase,
    cargando: false, sesion: null, sesionSinConexion: true, persona: null, errorPerfil: false, reintentarPerfil: () => undefined,
    membresias: [], roles, esRolDeRed: false, mustChangePassword: false, estadoAcceso: null, destinoAcceso: null,
    revisarAcceso: async () => undefined, centros: [CENTRO], centrosDeTrabajo: [CENTRO], centroActivo: CENTRO,
    elegirCentro: () => undefined, refrescarSesion: async () => undefined, salir: async () => undefined,
  }
  const router = createMemoryRouter([{ path: '/', element: pantalla }, { path: '/parvadas/:id', element: pantalla }], { initialEntries: [ruta] })
  render(
    <SesionContexto value={sesion}>
      <RouterProvider router={router} />
    </SesionContexto>,
  )
}

const amarillos = () => [...document.querySelectorAll('main, body')].flatMap((m) => [...m.querySelectorAll('a.bg-yema, button.bg-yema')])

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-22T18:00:00Z')) // martes
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
  await Promise.all(db.tables.map((t) => t.clear()))
})
afterEach(() => {
  vi.useRealTimers()
  Reflect.deleteProperty(navigator, 'onLine')
})

describe('Parvadas', () => {
  it('avisa la vacuna vencida en el renglón de su parvada y solo en ese', async () => {
    await guardar({ calendario: [vacuna({}), vacuna({ parvada_id: P2, plan_id: 'v2', estado: 'proxima' })] })
    montar(<PaginaParvadas />)
    expect(await screen.findByText('Vacuna vencida: Viruela')).toBeVisible()
    expect(screen.getByRole('link', { name: /CRE-DEMO-01/ })).toHaveTextContent('Vacuna vencida: Viruela')
    expect(screen.getByRole('link', { name: /CRE-DEMO-02/ })).not.toHaveTextContent('vencida')
  })

  it('«Nueva parvada» va después de la lista y no es el botón amarillo', async () => {
    await guardar()
    montar(<PaginaParvadas />)
    const nueva = await screen.findByRole('link', { name: 'Nueva parvada' })
    const ultima = screen.getByRole('link', { name: /CRE-DEMO-02/ })
    expect(ultima.compareDocumentPosition(nueva) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(amarillos()).toHaveLength(0)
  })

  it('sin parvadas dice quién las da de alta; a quien puede, le da el botón', async () => {
    await guardar({}, [])
    montar(<PaginaParvadas />, ['campo'])
    expect(await screen.findByText('Aún no hay parvadas')).toBeVisible()
    expect(screen.getByText(/Las da de alta el responsable del centro o el MVZ/)).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Nueva parvada' })).not.toBeInTheDocument()
  })

  it('a quien no puede ver parvadas se lo dice, en lugar de decir que no hay', async () => {
    await guardar({}, [])
    montar(<PaginaParvadas />, ['logistica'])
    expect(await screen.findByText('Tu rol no incluye ver las parvadas')).toBeVisible()
    expect(screen.queryByText('Aún no hay parvadas')).not.toBeInTheDocument()
  })

  it('el detalle ofrece como lo primero la vacuna vencida, ya elegida', async () => {
    await guardar({ calendario: [vacuna({})] })
    montar(<PaginaDetalleParvada />, ['responsable_centro'], `/parvadas/${P1}`)
    const registrar = await screen.findByRole('link', { name: 'Registrar Viruela' })
    expect(registrar).toHaveAttribute('href', expect.stringContaining('R-05?v.parvada=' + P1 + '&v.vacuna=viruela'))
    expect(amarillos()).toEqual([registrar])
    expect(screen.getByText(/Viruela: vencida desde el 14 dic/)).toBeVisible()
  })

  it('el detalle no ofrece registrar a quien no puede y no inventa bajas si faltan las aves de hoy', async () => {
    await guardar({ calendario: [vacuna({})] })
    montar(<PaginaDetalleParvada />, ['campo'], `/parvadas/${P1}`)
    expect(await screen.findByText(/Viruela: vencida desde el 14 dic/)).toBeVisible()
    expect(screen.queryByRole('link', { name: /Registrar/ })).not.toBeInTheDocument()
    expect(screen.getByText('hembras al inicio')).toBeVisible()
    expect(screen.queryByText('muertas desde el inicio')).not.toBeInTheDocument()
    expect(screen.getByText('Con señal se calculan las aves de hoy.')).toBeVisible()
  })
})

describe('Inventario', () => {
  const conAlimento = {
    existencias: [existencia({}), existencia({ producto_clave: 'cal', producto: 'Cal hidratada', categoria: 'limpieza', existencia: -12 })],
    diasAlimento: { existencia_kg: 3050.6, consumo_diario_kg: 138.7, ultimo_conteo: '2026-12-21' },
    inventario: Array.from({ length: 9 }, (_, i) => movimiento(`m${i}`, i % 2 ? 'salida' : 'entrada', 100 + i)),
  }

  it('explica por qué lo que queda no es lo que dice Existencias, y la resta cuadra', async () => {
    await guardar(conAlimento)
    montar(<PaginaInventario />)
    const alimento = await screen.findByRole('region', { name: '21 días de alimento' })
    expect(alimento).toHaveTextContent('Suficiente')
    expect(alimento).toHaveTextContent('En existencias3,101 kg')
    expect(alimento).toHaveTextContent('Servido desde el conteo del 21 dic− 50 kg')
    expect(alimento).toHaveTextContent('Quedan3,051 kg')
  })

  it('una existencia negativa lleva palabra, no solo color', async () => {
    await guardar(conAlimento)
    montar(<PaginaInventario />)
    const fila = (await screen.findByText('Cal hidratada')).closest('li')!
    expect(fila).toHaveTextContent('−12 kg')
    expect(fila).toHaveTextContent('Salió más de lo que había')
  })

  it('muestra 5 movimientos y el resto al pedirlo', async () => {
    await guardar(conAlimento)
    montar(<PaginaInventario />)
    const lista = within(await screen.findByRole('region', { name: 'Movimientos recientes' }))
    expect(lista.getAllByRole('listitem')).toHaveLength(5)
    await userEvent.setup().click(lista.getByRole('button', { name: 'Ver 4 más movimientos' }))
    expect(lista.getAllByRole('listitem')).toHaveLength(9)
    expect(lista.getByRole('button', { name: 'Ver menos movimientos' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('el conteo es lo principal solo el lunes y hasta que se hace', async () => {
    vi.setSystemTime(new Date('2026-12-21T18:00:00Z')) // lunes
    await guardar(conAlimento)
    montar(<PaginaInventario />)
    expect(await screen.findByText(/Hoy es lunes/)).toBeVisible()
    expect(amarillos()).toEqual([screen.getByRole('link', { name: 'Hacer conteo' })])
    await db.operacion.put({ ...operacionVacia(CENTRO.id), sincronizadoEn: '2026-12-21T12:00:00.000Z', ...conAlimento, inventario: [movimiento('m1', 'conteo', 3101, '2026-12-21')] })
    await waitFor(() => expect(screen.queryByText(/Hoy es lunes/)).not.toBeInTheDocument())
    expect(amarillos()).toEqual([screen.getByRole('link', { name: 'Registrar entrada' })])
  })

  it('a quien no ve las bitácoras no le dice que «quedan» esos kilos', async () => {
    await guardar({ ...conAlimento, diasAlimento: { existencia_kg: 3101, consumo_diario_kg: null, ultimo_conteo: '2026-12-21' } })
    montar(<PaginaInventario />, ['logistica'])
    expect(await screen.findByText('Hay 3,101 kg, según el conteo del 21 dic, sin descontar lo que comen las aves.')).toBeVisible()
    expect(screen.getByText('Sin dato')).toBeVisible()
  })

  it('la cuenta solo se muestra si cuadra', () => {
    expect(cuentaDeAlimento([existencia({ existencia: 100.4 }), existencia({ categoria: 'limpieza', existencia: 900 })], 60.6)).toEqual({ enExistencias: 100, servido: 39, quedan: 61 })
    expect(cuentaDeAlimento([existencia({ existencia: 100 })], 100)).toBeNull()
    expect(cuentaDeAlimento([existencia({ existencia: 100 })], 0)).toBeNull()
    expect([semaforoDias(14), semaforoDias(13), semaforoDias(6), semaforoDias(null)].map((s) => s.palabra)).toEqual(['Suficiente', 'Pocos días', 'Se acaba', 'Sin dato'])
  })
})

describe('Un solo estado vacío por pantalla', () => {
  it.each([
    ['Inventario', () => <PaginaInventario />, 'Aún no hay inventario', 'Lo registran el responsable del centro, campo y logística.'],
    ['Vehículos', () => <PaginaVehiculos />, 'Aún no hay vehículos', 'Los de tu centro los agrega el equipo de la app.'],
    ['Entregas', () => <PaginaEntregas />, 'Aún no hay entregas', 'Las registra logística.'],
    ['Acopio', () => <PaginaAcopio />, 'Aún no hay recepciones', 'Las registra logística.'],
    ['Incubación', () => <PaginaIncubacion />, 'Aún no hay lotes', 'Los registran el responsable del centro y campo.'],
  ])('%s: dice que no hay y quién lo hace, sin secciones huecas', async (_, Pantalla, nota, detalle) => {
    await guardar()
    montar(<Pantalla />, ['mvz'])
    expect(await screen.findByText(nota)).toBeVisible()
    expect(screen.getByText(detalle)).toBeVisible()
    expect(screen.queryByRole('heading')).not.toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('si nunca se descargó, no dice que está vacío', async () => {
    await guardar({ sincronizadoEn: null })
    montar(<PaginaAcopio />, ['logistica'])
    expect(await screen.findByText('Necesitas señal la primera vez')).toBeVisible()
    expect(screen.queryByText(/Aún no hay/)).not.toBeInTheDocument()
  })

  it('en Incubación, aunque nunca se haya descargado, se puede capturar una carga', async () => {
    await guardar({ sincronizadoEn: null })
    montar(<PaginaIncubacion />)
    expect(await screen.findByText('Necesitas señal la primera vez')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Nueva carga' })).toHaveAttribute('href', '/centros/capturar/nueva/R-04')
  })
})

it('Vacunas: el renglón vencido abre la captura con todo elegido', async () => {
  await guardar({ calendario: [vacuna({}), vacuna({ plan_id: 'v2', nombre: 'Marek', estado: 'aplicada', fecha_aplicada: '2026-10-19' })] })
  montar(<PaginaVacunas />)
  const vencidas = within(await screen.findByRole('region', { name: '1 vacuna vencida' }))
  expect(vencidas.getByRole('link', { name: /Viruela.*CRE-DEMO-01.*Registrar/ })).toHaveAttribute('href', `/centros/capturar/nueva/R-05?v.parvada=${P1}&v.vacuna=viruela&v.via=puncion_ala`)
  expect(within(screen.getByRole('region', { name: 'Últimas aplicadas' })).queryByRole('link')).not.toBeInTheDocument()
})

it('Incubación: el lote con más días va primero y cada botón dice de qué carga es', async () => {
  await guardar({ lotes: [lote('l1', {}), lote('l2', { fecha: '2026-12-10', fecha_ingreso: '2026-12-10' }), lote('l3', { fecha: '2026-12-03', fecha_ingreso: '2026-12-03', estado: 'en_nacedora' })] })
  montar(<PaginaIncubacion />)
  const botones = await screen.findAllByRole('button')
  ;['Registrar eclosión de la carga del 3 dic', 'Pasar a nacedora la carga del 10 dic', 'Pasar a nacedora la carga del 17 dic'].forEach((nombre, i) =>
    expect(botones[i]).toHaveAccessibleName(nombre.replace(/ dic$/, '\u00a0dic')),
  )
})

it.each([
  ['Registrar eclosión', 'en_nacedora'],
  ['Pasar a nacedora', 'cargado'],
] as const)('Incubación: «%s» de un lote sin versión lo abre con la primera, no con la vigente', async (boton, estado) => {
  const r04 = PLANTILLAS_FASE_1.find((p) => p.codigo === 'R-04')!
  // La vigente queda primero al leerlas del celular (van por id): no basta con tomar la primera.
  const version = (id: string, numero: number, vigente: boolean) => ({ ...r04, id, version: numero, vigente }) as unknown as PlantillaRutinaFila
  await guardar({ lotes: [lote('l1', { estado })] })
  await db.plantillas.bulkPut([version('a-vigente', 2, true), version('b-anterior', 1, false)])
  montar(<PaginaIncubacion />)
  await userEvent.setup().click(await screen.findByRole('button', { name: new RegExp(boton) }))
  await waitFor(async () => expect(await db.capturas.get('l1')).toMatchObject({ estado: 'borrador', plantillaId: 'b-anterior', plantillaVersion: 1 }))
})

describe('Incubación: línea y fechas de cada lote', () => {
  async function abrir(hoy: string, datos: Partial<LoteIncubacion> = {}, operacion: Partial<Operacion> = {}) {
    vi.setSystemTime(new Date(`${hoy}T18:00:00Z`))
    await guardar({ lotes: [lote('l1', { fecha: '2026-03-05', fecha_ingreso: '2026-03-05', linea: 'domi', ...datos })], ...operacion })
    await db.areas.put({ id: 'a1', centro_id: CENTRO.id, modulo_id: 'm1', nombre: 'Incubadora Ejemplo', tipo_area: 'incubadora', capacidad: 5000, activa: true })
    // La etiqueta no se parece al valor guardado: con «Domi» y «domi» no se notaría si la página enseña el valor.
    const r04 = PLANTILLAS_FASE_1.find((p) => p.codigo === 'R-04')!
    const campos = r04.campos.map((c) => (c.id === 'linea' ? { ...c, opciones: [{ valor: 'domi', etiqueta: 'Ponedora Ejemplo' }] } : c))
    await db.plantillas.put({ ...r04, id: 'r04', campos } as unknown as PlantillaRutinaFila)
    montar(<PaginaIncubacion />)
    return (await screen.findByText(/^Carga del/)).closest('li')!
  }

  it('dice la línea con su nombre, los huevos, el lugar y cuándo pasa a nacedora', async () => {
    const fila = within(await abrir('2026-03-23'))
    expect(fila.getByText('Ponedora Ejemplo, 900 huevos en Incubadora Ejemplo')).toBeVisible()
    expect(fila.getByText('Pasa a nacedora el 24 mar')).toBeVisible()
    expect(fila.queryByText(/domi/i)).not.toBeInTheDocument()
  })

  it.each([
    ['2026-03-24', {}, 'Pasa hoy a nacedora'],
    ['2026-03-24', { estado: 'en_nacedora' }, 'Nace el 26 mar'],
    ['2026-03-26', { estado: 'en_nacedora' }, 'Nace hoy'],
  ] as const)('el %s, con %o, dice «%s»', async (hoy, datos, texto) => {
    expect(within(await abrir(hoy, datos)).getByText(texto)).toBeVisible()
  })

  it.each([
    [{}, 'Debía pasar a nacedora el 24 mar'],
    [{ estado: 'en_nacedora' }, 'Debía nacer el 26 mar'],
  ] as const)('lo atrasado, con %o, lleva ícono y palabra', async (datos, texto) => {
    const aviso = within(await abrir('2026-03-28', datos)).getByText(texto)
    expect(aviso).toBeVisible()
    expect(aviso.querySelector('svg')).toBeInTheDocument()
  })

  /** Guarda en el celular la captura del lote: lleva su mismo id. */
  const enElCelular = (estado: CapturaLocal['estado'], datos: Record<string, unknown>, cambios: Partial<CapturaLocal> = {}) =>
    db.capturas.put({
      id: 'l1', tareaId: null, centroId: CENTRO.id, plantillaId: 'r04', plantillaVersion: 1, plantillaCodigo: 'R-04', fecha: '2026-03-05',
      areaId: null, parvadaId: null, datos, camposActualizadosEn: {}, fotoIds: [], capturadoEn: '2026-03-24T16:00:00.000Z', estado, intentos: 0, ...cambios,
    })

  it.each([
    ['pendiente', 'cargado', { nacedora: 'a1' }, 'Por enviar: paso a nacedora'],
    ['enviando', 'cargado', { nacedora: 'a1' }, 'Por enviar: paso a nacedora'],
    ['pendiente', 'en_nacedora', { nacedora: 'a1', nacidos_vivos: 700 }, 'Por enviar: eclosión'],
  ] as const)('lo ya capturado en este celular (%s, lote %s) dice que está por enviar, no que ya debía', async (local, estado, datos, texto) => {
    await enElCelular(local, datos)
    const fila = within(await abrir('2026-03-25', { estado }))
    const aviso = await fila.findByText(texto)
    expect(aviso).toBeVisible()
    expect(aviso.parentElement?.querySelector('svg')).toBeInTheDocument()
    expect(fila.queryByText(/Debía|Pasa /)).not.toBeInTheDocument()
    // El botón no ofrece hacer otra vez lo mismo.
    expect(fila.getByRole('button')).toHaveAccessibleName('Ver lo guardado de la carga del 5\u00a0mar')
  })

  it('con el paso a nacedora por enviar, sigue diciendo cuándo nace', async () => {
    await enElCelular('pendiente', { nacedora: 'a1' })
    const fila = within(await abrir('2026-03-28'))
    expect(await fila.findByText('Por enviar: paso a nacedora')).toBeVisible()
    expect(fila.getByText('Debía nacer el 26 mar')).toBeVisible()
    expect(fila.queryByText(/Debía pasar/)).not.toBeInTheDocument()
  })

  it.each([
    ['borrador', { nacedora: 'a1' }],
    ['error', { nacedora: 'a1' }],
    ['pendiente', { huevos_ingresados: 900 }],
  ] as const)('una captura %s con %o no cuenta como hecha', async (local, datos) => {
    await enElCelular(local, datos)
    const fila = within(await abrir('2026-03-25'))
    expect(await fila.findByText('Debía pasar a nacedora el 24 mar')).toBeVisible()
    expect(fila.queryByText(/Por enviar/)).not.toBeInTheDocument()
    expect(fila.getByRole('button', { name: /Pasar a nacedora/ })).toBeVisible()
  })

  it.each(['pendiente', 'enviando'] as const)('al abrir un lote con algo por enviar (%s) no se pierde lo capturado', async (local) => {
    await enElCelular(local, { nacedora: 'a1' })
    const fila = within(await abrir('2026-03-25'))
    const antes = await db.capturas.get('l1')
    await userEvent.setup().click(await fila.findByRole('button', { name: /Ver lo guardado/ }))
    await waitFor(() => expect(screen.queryByText(/^Carga del/)).not.toBeInTheDocument())
    expect(await db.capturas.get('l1')).toEqual(antes)
  })

  describe('lo que se envió después de la última descarga', () => {
    const DESCARGA = { sincronizadoEn: '2026-03-24T12:00:00.000Z' }
    const PASO = { incubadora: 'a1', huevos_ingresados: 900, nacedora: 'a1', fecha_nacedora: '2026-03-24' }
    const MARCAS = { nacedora: '2026-03-24T16:00:00.000Z', fecha_nacedora: '2026-03-24T16:00:00.000Z' }
    const ENVIADA = { enviadaEn: '2026-03-24T17:00:00.000Z', camposActualizadosEn: MARCAS }
    const DEL_SERVIDOR = { datos: { incubadora: 'a1', huevos_ingresados: 900 } }

    it('el lote ya sale en su paso nuevo, sin «Por enviar» y sin pedirlo otra vez', async () => {
      await enElCelular('enviada', PASO, ENVIADA)
      const fila = within(await abrir('2026-03-24', DEL_SERVIDOR, DESCARGA))
      expect(fila.getByText('Nace el 26 mar')).toBeVisible()
      expect(fila.getByText('Ponedora Ejemplo, 900 huevos en Incubadora Ejemplo')).toBeVisible()
      expect(screen.getByRole('region', { name: 'En nacedora' })).toBeVisible()
      expect(screen.queryByText(/Por enviar|Pasa hoy/)).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Pasar a nacedora/ })).not.toBeInTheDocument()
    })

    it('al abrirlo se sigue con lo enviado y su versión, no con lo descargado', async () => {
      await enElCelular('enviada', PASO, ENVIADA)
      const fila = within(await abrir('2026-03-24', { ...DEL_SERVIDOR, plantilla_id: 'no-esta' }, DESCARGA))
      await userEvent.setup().click(fila.getByRole('button', { name: /Registrar eclosión/ }))
      await waitFor(async () => expect((await db.capturas.get('l1'))?.estado).toBe('borrador'))
      expect(await db.capturas.get('l1')).toMatchObject({ datos: PASO, camposActualizadosEn: MARCAS, plantillaId: 'r04', fecha: '2026-03-05' })
    })

    it('al abrirlo también trae lo que se descargó de otro celular', async () => {
      await enElCelular('enviada', { incubadora: 'a1', huevos_ingresados: 890 }, { ...ENVIADA, camposActualizadosEn: { huevos_ingresados: '2026-03-24T16:00:00.000Z' } })
      const fila = within(await abrir('2026-03-24', { estado: 'en_nacedora', datos: PASO }, DESCARGA))
      await userEvent.setup().click(fila.getByRole('button', { name: /Registrar eclosión/ }))
      await waitFor(async () => expect((await db.capturas.get('l1'))?.estado).toBe('borrador'))
      expect((await db.capturas.get('l1'))?.datos).toEqual({ ...PASO, huevos_ingresados: 890 })
    })

    it('si se abrió y se dejó a medias, sigue en su paso; lo cambiado desde entonces no cuenta', async () => {
      await enElCelular('borrador', { ...PASO, nacidos_vivos: 700 }, { ...ENVIADA, camposActualizadosEn: { ...MARCAS, nacidos_vivos: '2026-03-24T17:30:00.000Z' } })
      const fila = within(await abrir('2026-03-24', DEL_SERVIDOR, DESCARGA))
      expect(fila.getByText('Nace el 26 mar')).toBeVisible()
      expect(fila.getByRole('button', { name: /Registrar eclosión/ })).toBeVisible()
    })

    it('con la eclosión enviada, pasa a los eclosionados con sus números', async () => {
      await enElCelular('enviada', { ...PASO, nacidos_vivos: 700, porcentaje_nacimiento: 77.8 }, ENVIADA)
      const fila = within(await abrir('2026-03-26', { ...DEL_SERVIDOR, estado: 'en_nacedora' }, DESCARGA))
      expect(fila.getByText('Ponedora Ejemplo, 700 vivos de 900 huevos')).toBeVisible()
      expect(fila.getByText(/77\.8/)).toBeVisible()
    })

    it('si la descarga es más nueva que el envío, manda lo descargado', async () => {
      await enElCelular('enviada', PASO, ENVIADA)
      const fila = within(await abrir('2026-03-25', DEL_SERVIDOR, { sincronizadoEn: '2026-03-25T12:00:00.000Z' }))
      await userEvent.setup().click(fila.getByRole('button', { name: /Pasar a nacedora/ }))
      await waitFor(async () => expect((await db.capturas.get('l1'))?.estado).toBe('borrador'))
      expect((await db.capturas.get('l1'))?.datos).toEqual(DEL_SERVIDOR.datos)
    })
  })

  it('el lote que ya nació dice su línea y no lo que sigue', async () => {
    const fila = within(await abrir('2026-03-28', { estado: 'eclosionado', nacidos_vivos: 700, porcentaje_nacimiento: 77.8 }))
    expect(fila.getByText('Ponedora Ejemplo, 700 vivos de 900 huevos')).toBeVisible()
    expect(fila.queryByText(/nacedora|Nace /)).not.toBeInTheDocument()
  })
})

it('Incubación: si la versión del lote no está en el celular, lo dice y no crea nada', async () => {
  await guardar({ lotes: [lote('l1', { plantilla_id: 'incubacion-v3' })] })
  montar(<PaginaIncubacion />)
  await userEvent.setup().click(await screen.findByRole('button', { name: /Pasar a nacedora/ }))
  expect(await screen.findByText('Conéctate a internet para descargar la rutina de este lote y vuelve a abrirlo.')).toBeVisible()
  expect(screen.queryByText('No pudimos abrir el lote en tu celular')).not.toBeInTheDocument()
  expect(await db.capturas.count()).toBe(0)
})

it('Incubación: si el celular no pudo guardar, lo dice sin pedir internet', async () => {
  await guardar({ lotes: [lote('l1', {})] })
  await db.plantillas.put({ ...PLANTILLAS_FASE_1.find((p) => p.codigo === 'R-04')!, id: 'r04' } as unknown as PlantillaRutinaFila)
  const guardarFalla = vi.spyOn(db.capturas, 'put').mockRejectedValue(new Error('Sin espacio'))
  try {
    montar(<PaginaIncubacion />)
    await userEvent.setup().click(await screen.findByRole('button', { name: /Pasar a nacedora/ }))
    expect(await screen.findByText('No pudimos abrir el lote en tu celular')).toBeVisible()
    expect(screen.queryByText(/Conéctate a internet/)).not.toBeInTheDocument()
  } finally {
    guardarFalla.mockRestore()
  }
})

it('Más: renglones con palabras simples, sin anuncios de lo que falta', async () => {
  await guardar()
  montar(<PaginaMas />)
  expect(await screen.findByRole('link', { name: /Por enviar/ })).toHaveTextContent('Nada en espera')
  expect(screen.getByRole('link', { name: /Datos distintos/ })).toHaveAttribute('href', '/centros/choques')
  expect(screen.getByRole('link', { name: 'Salir' })).toHaveAttribute('href', '/salir')
  expect(screen.queryByText(/muy pronto/)).not.toBeInTheDocument()
})

it('Caja chica: al guardar, la confirmación toma el lugar del formulario y «Registrar otro» lo regresa vacío', async () => {
  await guardar()
  montar(<PaginaCajaChica />, ['campo'])
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText('Concepto'), 'Escobas (inventado)')
  await user.click(screen.getByRole('radio', { name: 'Limpieza' }))
  await user.type(screen.getByLabelText('Monto'), '85.50')
  await user.upload(screen.getByLabelText(/Tomar foto/), new File(['imagen'], 'ticket.jpg', { type: 'image/jpeg' }))
  await screen.findByText('Foto guardada en tu celular')
  await user.click(screen.getByRole('button', { name: 'Guardar movimiento' }))

  expect(await screen.findByRole('heading', { name: 'Guardado en tu celular' })).toHaveFocus()
  expect(screen.queryByLabelText('Concepto')).not.toBeInTheDocument()
  // La confirmación no repite el monto.
  expect(screen.getByRole('region', { name: 'Guardado en tu celular' })).not.toHaveTextContent('85.50')

  await user.click(screen.getByRole('button', { name: 'Registrar otro' }))
  expect(screen.getByRole('heading', { name: 'Nuevo movimiento' })).toHaveFocus()
  expect(screen.getByLabelText('Concepto')).toHaveValue('')
  expect(screen.getByLabelText('Monto')).toHaveValue('')
  expect(await db.cola.count()).toBe(1)
})

describe('Vacunas sin registro', () => {
  const CODIGO = 'CRE-EJEMPLO'
  // Semana 2 de una parvada nacida el 31 oct (inventada).
  const gumboro = (datos: Partial<VacunaCalendario> = {}) =>
    vacuna({ parvada_codigo: CODIGO, plan_id: 'g2', vacuna: 'gumboro', nombre: 'Gumboro', via: 'ocular', semana_edad: 2, fecha_programada: '2026-11-14', estado: 'sin_registro', ...datos })
  const aplicada = vacuna({ parvada_codigo: CODIGO, plan_id: 'v0', nombre: 'Marek', semana_edad: 0, estado: 'aplicada', fecha_programada: '2026-10-31', fecha_aplicada: '2026-10-31' })
  const DETALLE = 'Pasó su fecha y no sabemos si se aplicó.'
  const parvadas = [parvada(P1, CODIGO)]
  const antes = (a: Element, b: Element) => expect(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

  it('quien registra vacunas las ve antes de las aplicadas, con su fecha y sin rojo', async () => {
    await guardar({ calendario: [aplicada, gumboro(), vacuna({ parvada_codigo: CODIGO })] }, parvadas)
    montar(<PaginaVacunas />)
    const seccion = await screen.findByRole('region', { name: 'Sin registro' })
    expect(seccion).toHaveTextContent(DETALLE)
    const renglon = within(seccion).getByRole('listitem')
    expect(renglon).toHaveTextContent('Gumboro')
    expect(renglon).toHaveTextContent(CODIGO)
    expect(renglon).toHaveTextContent('Tocaba el 14 nov')
    expect(renglon.querySelector('.text-error')).toBeNull()
    // R-05 la guardaría con fecha de hoy: el renglón solo se lee.
    expect(within(seccion).queryByRole('link')).not.toBeInTheDocument()
    antes(seccion, screen.getByRole('region', { name: 'Últimas aplicadas' }))
    // No cuenta como vencida.
    expect(screen.getByRole('region', { name: '1 vacuna vencida' })).not.toHaveTextContent('Gumboro')
  })

  it('campo no las ve', async () => {
    await guardar({ calendario: [aplicada, gumboro()] }, parvadas)
    montar(<PaginaVacunas />, ['campo'])
    expect(await screen.findByRole('region', { name: 'Últimas aplicadas' })).toBeVisible()
    expect(screen.queryByText('Sin registro')).not.toBeInTheDocument()
    expect(screen.queryByText(/Gumboro/)).not.toBeInTheDocument()
  })

  it('si solo hay de esas, no dice que no hay vacunas', async () => {
    await guardar({ calendario: [gumboro()] }, parvadas)
    montar(<PaginaVacunas />)
    expect(await screen.findByRole('region', { name: 'Sin registro' })).toBeVisible()
    expect(screen.getByText('No hay vacunas vencidas')).toBeVisible()
    expect(screen.queryByText('Aún no hay vacunas')).not.toBeInTheDocument()
  })

  it('si son muchas, empieza con las más recientes y el resto se pide', async () => {
    const varias = Array.from({ length: 9 }, (_, i) => gumboro({ plan_id: `s${i}`, nombre: `Dosis ${i + 1}`, fecha_programada: `2026-11-0${i + 1}` }))
    await guardar({ calendario: varias }, parvadas)
    montar(<PaginaVacunas />)
    const seccion = within(await screen.findByRole('region', { name: 'Sin registro' }))
    expect(seccion.getAllByRole('listitem')).toHaveLength(5)
    expect(seccion.getAllByRole('listitem')[0]).toHaveTextContent('Dosis 9')
    await userEvent.setup().click(seccion.getByRole('button', { name: 'Ver 4 más vacunas sin registro' }))
    expect(seccion.getAllByRole('listitem')).toHaveLength(9)
  })

  it('el detalle de la parvada las deja al final y no las toma como lo urgente', async () => {
    await guardar({ calendario: [aplicada, gumboro()] }, parvadas)
    montar(<PaginaDetalleParvada />, ['responsable_centro'], `/parvadas/${P1}`)
    const vacunas = within(await screen.findByRole('region', { name: 'Vacunas' }))
    const sinRegistro = vacunas.getByRole('region', { name: 'Sin registro' })
    expect(sinRegistro).toHaveTextContent(DETALLE)
    expect(within(sinRegistro).getByRole('listitem')).toHaveTextContent('Tocaba el 14 nov')
    antes(vacunas.getByText('Marek'), sinRegistro)
    expect(screen.queryByRole('link', { name: 'Registrar Gumboro' })).not.toBeInTheDocument()
    expect(amarillos()).toHaveLength(0)
    expect(vacunas.getByRole('link', { name: 'Registrar vacuna' })).toBeVisible()
  })

  it('el detalle no dice que no hay plan si solo hay de esas; a campo no se las muestra', async () => {
    await guardar({ calendario: [gumboro()] }, parvadas)
    montar(<PaginaDetalleParvada />, ['mvz'], `/parvadas/${P1}`)
    expect(await screen.findByRole('region', { name: 'Sin registro' })).toBeVisible()
    expect(screen.queryByText(/Sin vacunas en el plan/)).not.toBeInTheDocument()
    cleanup()
    montar(<PaginaDetalleParvada />, ['campo'], `/parvadas/${P1}`)
    expect(await screen.findByRole('region', { name: 'Vacunas' })).toBeVisible()
    expect(screen.queryByText('Sin registro')).not.toBeInTheDocument()
  })

  it('no suman en los avisos de la parvada', () => {
    expect(avisoVacunas([gumboro()])).toBeNull()
    expect(recordatorioVacunas([gumboro()])).toBeNull()
  })
})
