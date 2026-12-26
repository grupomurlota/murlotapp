import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { vi } from 'vitest'
import { PaginaCapturaGuardada, PaginaCapturaNueva } from '../src/features/centros/PaginaCaptura'
import { PaginaDetalleParvada } from '../src/features/centros/PaginaDetalleParvada'
import { PaginaInventario } from '../src/features/centros/PaginaInventario'
import { PaginaMas } from '../src/features/centros/PaginaMas'
import { PaginaParvadas } from '../src/features/centros/PaginaParvadas'
import { cuentaDeAlimento, semaforoDias } from '../src/features/centros/operacion/alimento'
import { PaginaCajaChica } from '../src/features/centros/operacion/PaginaCajaChica'
import { PaginaFormularioParvada } from '../src/features/centros/operacion/PaginaFormularioParvada'
import { PaginaIncubacion } from '../src/features/centros/operacion/PaginaIncubacion'
import { PaginaVacunas } from '../src/features/centros/operacion/PaginaVacunas'
import { PaginaAcopio, PaginaEntregas, PaginaVehiculos } from '../src/features/centros/operacion/PaginasLogistica'
import { avisoVacunas, cuandoToca, recordatorioVacunas } from '../src/features/centros/operacion/textos'
import { decisionesDelCelular } from '../src/features/centros/operacion/useDecisionesDeVacunas'
import { db, type CapturaLocal } from '../src/lib/offline/db'
import { PLANTILLAS_FASE_1 } from '../src/lib/routines/plantillasFase1'
import { operacionVacia, type AvesParvada, type Existencia, type LoteIncubacion, type MovimientoParvada, type Operacion, type VacunaCalendario } from '../src/lib/offline/operacion'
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
  const router = createMemoryRouter([{ path: '/', element: pantalla }, { path: '/parvadas/:id', element: pantalla }, { path: '/capturar/:codigo', element: pantalla }, { path: '/capturas/:capturaId', element: pantalla }], { initialEntries: [ruta] })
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

  it('el conteo es lo principal solo el día de conteo del centro y hasta que se hace', async () => {
    vi.setSystemTime(new Date('2026-12-21T18:00:00Z')) // lunes: el de los centros que no dicen otro
    await guardar(conAlimento)
    montar(<PaginaInventario />)
    expect(await screen.findByText('Hoy toca contar la bodega.')).toBeVisible()
    const contar = screen.getByRole('link', { name: 'Hacer conteo' })
    expect(contar).toHaveAttribute('href', '/centros/inventario/conteo')
    expect(amarillos()).toEqual([contar])
    await db.centros.put({ ...CENTRO, dia_conteo: 3 })
    await waitFor(() => expect(screen.queryByText(/toca contar/)).not.toBeInTheDocument())
    await db.centros.put(CENTRO)
    expect(await screen.findByText(/toca contar/)).toBeVisible()
    await db.operacion.put({ ...operacionVacia(CENTRO.id), sincronizadoEn: '2026-12-21T12:00:00.000Z', ...conAlimento, inventario: [movimiento('m1', 'conteo', 3101, '2026-12-21')] })
    await waitFor(() => expect(screen.queryByText(/toca contar/)).not.toBeInTheDocument())
    expect(amarillos()).toEqual([screen.getByRole('link', { name: 'Registrar entrada' })])
  })

  it('a quien no ve las bitácoras no le dice que «quedan» esos kilos', async () => {
    await guardar({ ...conAlimento, diasAlimento: { existencia_kg: 3101, consumo_diario_kg: null, ultimo_conteo: '2026-12-21' } })
    montar(<PaginaInventario />, ['logistica'])
    expect(await screen.findByText('Hay 3,101 kg, según el conteo del 21 dic, sin descontar lo que comen las aves.')).toBeVisible()
    expect(screen.getByText('Sin dato')).toBeVisible()
  })

  it('separa Alimento, Ingredientes y Otros, y lo que está en dos unidades son dos renglones', async () => {
    const prueba = { producto_clave: 'producto prueba', producto: 'Producto Prueba', categoria: null }
    await guardar({
      ...conAlimento,
      existencias: [
        existencia({}),
        existencia({ producto_clave: 'maíz', producto: 'Maíz', categoria: 'ingrediente', existencia: 120, ultimo_conteo_fecha: null }),
        existencia({ producto_clave: 'cajas', producto: 'Cajas', categoria: 'empaque', unidad_base: 'piezas', existencia: 30 }),
        existencia({ ...prueba, unidad_base: 'litros', existencia: 5 }),
        existencia({ ...prueba, unidad_base: 'kg', existencia: 40 }),
      ],
    })
    montar(<PaginaInventario />)
    const renglones = async (grupo: string) =>
      within(await screen.findByRole('region', { name: grupo })).getAllByRole('listitem').map((r) => r.textContent)
    expect(await renglones('Alimento')).toEqual([expect.stringContaining('Alimento crecimiento')])
    expect(await renglones('Ingredientes')).toEqual([expect.stringMatching(/^Maíz.*Sin conteo todavía.*120 kg$/)])
    expect(await renglones('Otros')).toEqual([
      expect.stringContaining('Cajas'),
      expect.stringMatching(/^Producto Prueba.*5 litros$/),
      expect.stringMatching(/^Producto Prueba.*40 kg$/),
    ])
    expect(screen.queryByText(/Anota como entrada/)).not.toBeInTheDocument()
    expect(amarillos()).toHaveLength(1)
  })

  it('sin alimento hecho y con ingredientes en bodega, pide anotar lo que se prepare', async () => {
    const maiz = existencia({ producto_clave: 'maíz', producto: 'Maíz', categoria: 'ingrediente', existencia: 120 })
    await guardar({ existencias: [existencia({ existencia: 0 }), maiz], diasAlimento: { existencia_kg: 0, consumo_diario_kg: 50, ultimo_conteo: '2026-12-21' } })
    montar(<PaginaInventario />)
    expect(await screen.findByText('Anota como entrada el alimento que prepares.')).toBeVisible()
    cleanup()
    // Quien no registra inventario no recibe la indicación.
    montar(<PaginaInventario />, ['mvz'])
    expect(await screen.findByText('Maíz')).toBeVisible()
    expect(screen.queryByText(/Anota como entrada/)).not.toBeInTheDocument()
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
      expect(fila.getByText('Ponedora Ejemplo, 700 vivos de 900 huevos que entraron')).toBeVisible()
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
    expect(fila.getByText('Ponedora Ejemplo, 700 vivos de 900 huevos que entraron')).toBeVisible()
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
  expect(screen.getByRole('link', { name: /Datos por revisar/ })).toHaveAttribute('href', '/centros/choques')
  expect(screen.getByRole('link', { name: 'Salir' })).toHaveAttribute('href', '/salir')
  expect(screen.getByRole('link', { name: /^Pendientes del centro/ })).toHaveTextContent('Lo que falta, lo que hay que enviar y lo que hay que arreglar')
  expect(screen.getByRole('link', { name: /^Clientes/ })).toHaveAttribute('href', '/centros/clientes')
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

  // El título se dibuja y el foco le llega un momento después: con la máquina cargada se alcanza a ver sin él.
  const guardado = await screen.findByRole('heading', { name: 'Guardado en tu celular' })
  await waitFor(() => expect(guardado).toHaveFocus())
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
    // Sin la rutina para decir «Ya se aplicó», R-05 la guardaría con fecha de hoy: el renglón solo se lee.
    expect(within(seccion).queryByRole('link')).not.toBeInTheDocument()
    antes(seccion, screen.getByRole('region', { name: 'Últimas aplicadas' }))
    // No cuenta como vencida.
    expect(screen.getByRole('region', { name: '1 vacuna vencida' })).not.toHaveTextContent('Gumboro')
  })

  it('con una copia del celular de antes, campo no las ve: no podía leer si se aplicaron', async () => {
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
    const sinRegistro = screen.getByRole('region', { name: 'Sin registro' })
    expect(sinRegistro).toHaveTextContent(DETALLE)
    const abrir = within(sinRegistro).getByRole('button', { name: 'Sin registro' })
    expect(abrir).toHaveAttribute('aria-expanded', 'false')
    expect(within(sinRegistro).queryByRole('listitem')).not.toBeInTheDocument()
    await userEvent.setup().click(abrir)
    expect(within(sinRegistro).getByRole('listitem')).toHaveTextContent('Tocaba el 14 nov')
    antes(vacunas.getByText('Marek'), sinRegistro)
    antes(screen.getByRole('region', { name: 'Movimientos' }), sinRegistro)
    expect(screen.queryByRole('link', { name: 'Registrar Gumboro' })).not.toBeInTheDocument()
    expect(amarillos()).toHaveLength(0)
    expect(vacunas.getByRole('link', { name: 'Registrar vacuna' })).toBeVisible()
  })

  it('una parvada recién dada de alta no dice que no tiene plan mientras llega el suyo', async () => {
    await guardar({}, parvadas)
    montar(<PaginaDetalleParvada />, ['mvz'], `/parvadas/${P1}`)
    expect(await screen.findByText('Con señal verás aquí sus vacunas.')).toBeVisible()
    expect(screen.queryByText(/Sin vacunas en el plan/)).not.toBeInTheDocument()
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

describe('Aplazar o aclarar una vacuna', () => {
  const R27 = PLANTILLAS_FASE_1.find((p) => p.codigo === 'R-27')!
  const conR27 = async (calendario: VacunaCalendario[]) => {
    await guardar({ calendario })
    await db.plantillas.put({ ...R27, id: 'r27' } as unknown as PlantillaRutinaFila)
  }
  const sinRegistro = vacuna({ plan_id: 'g2', vacuna: 'gumboro', nombre: 'Gumboro', semana_edad: 2, fecha_programada: '2026-11-02', fecha_efectiva: '2026-11-02', estado: 'sin_registro' })
  const enElCelular = (datos: Record<string, unknown>, extra: Partial<CapturaLocal> = {}): CapturaLocal => ({
    id: 'd1', tareaId: null, centroId: CENTRO.id, plantillaId: 'r27', plantillaVersion: 1, plantillaCodigo: 'R-27', fecha: '2026-12-22', areaId: null, parvadaId: null,
    datos: { parvada: P1, vacuna: 'viruela', semana_plan: 8, ...datos }, camposActualizadosEn: { decision: '2026-12-22T17:00:00.000Z' }, fotoIds: [],
    capturadoEn: '2026-12-22T17:00:00.000Z', estado: 'pendiente', intentos: 0, ...extra,
  })
  const APLAZADA = { decision: 'aplazada', nueva_fecha: '2027-01-04', motivo: 'clima' }
  const renglon = async (nombre: string) => (await screen.findByText(nombre, { selector: ':not(.sr-only)' })).closest('li')!

  it('cada renglón pendiente tiene «Registrar» y, aparte, «Aplazar» con la dosis puesta; las futuras, solo «Registrar»', async () => {
    await conR27([vacuna({}), vacuna({ plan_id: 'v3', vacuna: 'triple', nombre: 'Triple', semana_edad: 10, estado: 'futura', fecha_programada: '2026-12-31' })])
    montar(<PaginaVacunas />)
    const vencida = await renglon('Viruela')
    const [registrar, aplazar] = within(vencida).getAllByRole('link')
    expect(registrar).toHaveAttribute('href', expect.stringContaining('/nueva/R-05?'))
    expect(aplazar).toHaveAccessibleName('Aplazar Viruela, semana 8, CRE-DEMO-01')
    expect(aplazar).toHaveAttribute('href', `/centros/capturar/nueva/R-27?v.parvada=${P1}&v.vacuna=viruela&v.semana_plan=8&v.decision=aplazada`)
    expect(registrar?.contains(aplazar ?? null)).toBe(false)
    expect(aplazar?.className).toContain('min-h-12')
    expect(within(await renglon('Triple')).getAllByRole('link')).toHaveLength(1)
    expect(amarillos()).toHaveLength(0)
  })

  it('en una sin registro ofrece «Ya se aplicó»; a campo solo se la muestra', async () => {
    await conR27([sinRegistro])
    montar(<PaginaVacunas />)
    const ya = within(await renglon('Gumboro')).getByRole('link', { name: /^Ya se aplicó/ })
    expect(ya).toHaveAttribute('href', expect.stringContaining('v.semana_plan=2&v.decision=ya_aplicada'))
    cleanup()
    montar(<PaginaVacunas />, ['campo'])
    expect(await renglon('Gumboro')).toHaveTextContent('Tocaba el 2 nov')
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('sin la rutina guardada en el celular no ofrece aplazar', async () => {
    await guardar({ calendario: [vacuna({})] })
    montar(<PaginaVacunas />)
    expect(within(await renglon('Viruela')).getAllByRole('link')).toHaveLength(1)
  })

  it('el formulario toma los cuatro valores y encola la semana como número', async () => {
    await conR27([vacuna({})])
    montar(<PaginaCapturaNueva />, ['responsable_centro'], `/capturar/R-27?v.parvada=${P1}&v.vacuna=viruela&v.semana_plan=8&v.decision=aplazada`)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /Siguiente/ }))
    expect(screen.getByRole('radio', { name: 'Se aplaza' })).toBeChecked()
    await user.type(screen.getByLabelText(/Nueva fecha/), '2027-01-04')
    await user.click(screen.getByRole('radio', { name: 'No llegó el biológico' }))
    await user.click(screen.getByRole('button', { name: /Siguiente/ }))
    // Antes de enviar se lee de qué parvada y vacuna es, y para cuándo queda.
    expect(screen.getAllByRole('definition').map((d) => d.textContent)).toEqual(['CRE-DEMO-01', 'Viruela', 'Se aplaza', '4 de enero de 2027'])
    // No es una vacunación: el botón no puede decir que se envía una.
    await user.click(await screen.findByRole('button', { name: 'Enviar registro' }))
    await screen.findByRole('link', { name: 'Volver a Hoy' })
    const [captura] = await db.capturas.toArray()
    expect(captura).toMatchObject({ plantillaCodigo: 'R-27', estado: 'pendiente' })
    expect(captura?.datos).toEqual({ parvada: P1, vacuna: 'viruela', semana_plan: 8, decision: 'aplazada', nueva_fecha: '2027-01-04', motivo: 'falta_biologico' })
  })

  it('dice a cuándo se aplazó y por qué, la ordena por su nueva fecha y deja fuera la que pasa de 30 días', async () => {
    const aplazada = (plan_id: string, nombre: string, datos: Partial<VacunaCalendario>) =>
      vacuna({ plan_id, vacuna: plan_id, nombre, aplazada_motivo: 'falta_biologico', estado: 'futura', ...datos })
    await conR27([
      aplazada('a', 'Primera', { fecha_efectiva: '2027-01-10' }),
      aplazada('b', 'Lejana', { fecha_efectiva: '2027-02-20' }),
      vacuna({ plan_id: 'c', vacuna: 'c', nombre: 'Del plan', estado: 'futura', fecha_programada: '2027-01-05', fecha_efectiva: '2027-01-05' }),
      aplazada('d', 'Otra vez vencida', { estado: 'vencida', fecha_efectiva: '2026-12-20' }),
    ])
    montar(<PaginaVacunas />)
    const siguen = within(await screen.findByRole('region', { name: 'En las próximas semanas' })).getAllByRole('listitem')
    expect(siguen.map((f) => f.textContent)).toEqual([expect.stringContaining('Toca el 5\u00a0ene'), expect.stringContaining('Aplazada al 10\u00a0ene, no llegó el biológico')])
    expect(screen.queryByText('Lejana')).not.toBeInTheDocument()
    expect(await renglon('Otra vez vencida')).toHaveTextContent('Vencida desde el 20 dic, ya se había aplazado')
  })

  it('una declarada se distingue de una registrada', async () => {
    const aplicada = { estado: 'aplicada', fecha_aplicada: '2026-02-02' } as const
    await conR27([vacuna({ ...aplicada, declarada: true }), vacuna({ ...aplicada, plan_id: 'v2', nombre: 'Marek', declarada: false })])
    montar(<PaginaVacunas />)
    expect(await renglon('Viruela')).toHaveTextContent('aplicada el 2 feb, según el centro, sin foto')
    expect(await renglon('Marek')).not.toHaveTextContent('según el centro')
  })

  it('una copia vieja, sin la fecha efectiva, usa la del plan', () => {
    expect(cuandoToca(vacuna({}))).toBe('Vencida desde el 14\u00a0dic')
    expect(cuandoToca(vacuna({ estado: 'futura', fecha_programada: '2027-01-05' }))).toBe('Toca el 5\u00a0ene')
  })

  it('lo que está en la cola dice «Por enviar» solo en su dosis; a medias o con error no cuenta', async () => {
    await conR27([vacuna({}), vacuna({ plan_id: 'v16', semana_edad: 16, nombre: 'Viruela refuerzo' })])
    await db.capturas.put(enElCelular(APLAZADA))
    montar(<PaginaVacunas />)
    // Ya no cuenta como vencida: pasa a lo que sigue.
    const siguen = await screen.findByRole('region', { name: 'En las próximas semanas' })
    await waitFor(() => expect(siguen).toHaveTextContent('Por enviar: aplazada al 4 ene'))
    expect(within(siguen).queryByRole('link', { name: /^Aplazar/ })).not.toBeInTheDocument()
    expect(within(await screen.findByRole('region', { name: '1 vacuna vencida' })).getByRole('listitem')).toHaveTextContent('Viruela refuerzo')
    await db.capturas.update('d1', { estado: 'error' })
    expect(await screen.findByRole('region', { name: '2 vacunas vencidas' })).toBeVisible()
  })

  it('ya enviada y sin descargar, lo sigue diciendo; con una descarga más nueva manda la base', () => {
    const c = enElCelular(APLAZADA, { estado: 'enviada', enviadaEn: '2026-12-22T17:01:00.000Z' })
    expect(decisionesDelCelular([c], '2026-12-22T12:00:00.000Z').get(`${P1}|viruela|8`)).toEqual({ decision: 'aplazada', fecha: '2027-01-04', porEnviar: false })
    expect(decisionesDelCelular([c], '2026-12-22T17:30:00.000Z').size).toBe(0)
  })

  it('en el detalle, la que aquí se dijo que ya se aplicó no se pide registrar', async () => {
    await conR27([vacuna({})])
    await db.capturas.put(enElCelular({ decision: 'ya_aplicada', fecha_aplicacion: '2026-12-15' }))
    montar(<PaginaDetalleParvada />, ['responsable_centro'], `/parvadas/${P1}`)
    expect(await screen.findByText(/Por enviar: ya se aplicó el 15/)).toBeVisible()
    expect(screen.queryByRole('link', { name: /Registrar.*Viruela|Viruela.*Registrar/ })).not.toBeInTheDocument()
    expect(amarillos()).toHaveLength(0)
  })
})

it('Incubación: cada lote dice sobre qué huevos es su porcentaje', async () => {
  const nacido = { estado: 'eclosionado' } as const
  await guardar({
    lotes: [
      lote('v2', { ...nacido, plantilla_version: 2, huevos_ingresados: 1000, huevos_a_nacedora: 900, nacidos_vivos: 720, porcentaje_nacimiento: 80, porcentaje_sobre_ingresados: 72 }),
      lote('v1', { ...nacido, plantilla_version: 1, fecha_ingreso: '2026-11-10', huevos_ingresados: 1000, huevos_a_nacedora: null, nacidos_vivos: 820, porcentaje_nacimiento: 82, porcentaje_sobre_ingresados: 82 }),
      // Copia del celular de antes: sin las columnas nuevas.
      lote('viejo', { ...nacido, fecha_ingreso: '2026-11-03', huevos_ingresados: 500, nacidos_vivos: 400, porcentaje_nacimiento: 80 }),
    ],
  })
  montar(<PaginaIncubacion />)
  const filas = within(await screen.findByRole('region', { name: 'Lotes eclosionados' })).getAllByRole('listitem')
  expect(filas[0]).toHaveTextContent(/720 vivos de 900 huevos en nacedora.*80\s%/)
  expect(filas[1]).toHaveTextContent(/820 vivos de 1,000 huevos que entraron.*82\s%/)
  expect(filas[2]).toHaveTextContent(/400 vivos de 500 huevos que entraron.*80\s%/)
})

describe('Aves de una parvada: contar, cerrar y anular', () => {
  const R07 = PLANTILLAS_FASE_1.find((p) => p.codigo === 'R-07')!
  const M1 = 'd0000000-0000-4000-8000-000000000001'
  const M2 = 'd0000000-0000-4000-8000-000000000002'
  const DESCARTE = /Descarte/

  const aves = (datos: Partial<AvesParvada> = {}): AvesParvada => ({
    parvada_id: P1, hembras_actuales: 477, machos_actuales: 44, mortalidad_hembras_acumulada: 3, mortalidad_machos_acumulada: 1, salidas_acumuladas: 45,
    ultima_bitacora: null, aves_alojadas: 570, porcentaje_mortalidad_acumulada: 0.7, sin_cuadrar: 0, saldo_hembras: 477, saldo_machos: 44, ...datos,
  })
  const vacia = { hembras_actuales: 0, machos_actuales: 0, saldo_hembras: 0, saldo_machos: 0 }
  /** Un movimiento descargado, ya en el servidor. */
  const mov = (datos: Partial<MovimientoParvada> = {}): MovimientoParvada => ({
    id: M1, parvada_id: P1, fecha: '2026-12-20', tipo: 'descarte', de_area_id: 'a1', a_area_id: null, aves: 5, hembras: 5, machos: 0, cliente_granja: null,
    capturado_en: '2026-12-21T16:00:00+00:00', capturado_inicial_en: '2026-12-21T16:00:00+00:00', parvada_destino_id: null, anulado: false,
    plantilla_id: 'r07-v1', plantilla_version: 1, area_id: 'a1', fecha_captura: '2026-12-21', ...datos,
  })
  const enElCelular = (datos: Partial<CapturaLocal> = {}): CapturaLocal => ({
    id: M1, tareaId: null, centroId: CENTRO.id, plantillaId: 'r07-v1', plantillaVersion: 1, plantillaCodigo: 'R-07', fecha: '2026-12-21', areaId: 'a1', parvadaId: P1,
    datos: { parvada: P1, tipo: 'descarte', de_corral: 'a1', hembras: 5, machos: 0, aves: 5 }, camposActualizadosEn: { hembras: '2026-12-21T16:00:00.000Z' },
    fotoIds: ['f1'], capturadoEn: '2026-12-21T16:00:00.000Z', estado: 'enviada', enviadaEn: '2026-12-21T16:01:00.000Z', intentos: 0, ...datos,
  })
  const cerrada = (id = P1): Parvada => ({ ...parvada(id, 'CRE-DEMO-01'), activa: false, cerrada_en: '2026-12-21', motivo_cierre: 'Salieron todas' })

  async function preparar(operacion: Partial<Operacion> = {}, { version = 2, parvadas = [parvada(P1, 'CRE-DEMO-01'), parvada(P2, 'CRE-DEMO-02')] } = {}) {
    await guardar({ aves: [aves()], ...operacion }, parvadas)
    await db.plantillas.bulkPut([
      { ...R07, id: `r07-v${version}`, version, vigente: true } as unknown as PlantillaRutinaFila,
      ...(version > 1 ? [{ ...R07, id: 'r07-v1', version: 1, vigente: false } as unknown as PlantillaRutinaFila] : []),
    ])
  }
  const detalle = (roles?: RolApp[]) => montar(<PaginaDetalleParvada />, roles, `/parvadas/${P1}`)
  const filaDe = async (nombre: RegExp) => (await screen.findByText(nombre, { selector: ':not(.sr-only)' })).closest('li')!
  async function anular(nombre: RegExp, motivo?: string) {
    const user = userEvent.setup()
    const fila = within(await filaDe(nombre))
    await user.click(await fila.findByRole('button', { name: /^Anular/ }))
    if (motivo) await user.type(fila.getByLabelText('Motivo'), motivo)
    await user.click(fila.getByRole('button', { name: 'Sí, anular' }))
    return fila
  }

  it('dice las aves por sexo, la mortalidad con su porcentaje y el último conteo con su diferencia', async () => {
    await preparar({ aves: [aves({ ultimo_conteo_fecha: '2026-12-12', ultimo_conteo_diferencia: 3 })] })
    detalle()
    const cifras = await screen.findByLabelText('Aves')
    expect(cifras).toHaveTextContent('477')
    expect(cifras).toHaveTextContent('44')
    expect(cifras).toHaveTextContent(/muertas desde el inicio, 0\.7\s%/)
    expect(screen.getByText(/^Conteo del 12\sdic: 3 más que lo calculado$/)).toBeVisible()
    expect(screen.queryByText(/por cuadrar/)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Contar aves' })).toHaveAttribute('href', `/centros/capturar/nueva/R-07?v.parvada=${P1}&v.tipo=conteo`)
    expect(amarillos()).toHaveLength(0)
  })

  it('si faltan aves lo dice con ícono y palabra, y pide un conteo', async () => {
    await preparar({ aves: [aves({ sin_cuadrar: 5 })] })
    detalle()
    const aviso = (await screen.findByText('Faltan 5 aves por cuadrar. Haz un conteo.')).parentElement!.parentElement!
    expect(aviso).toHaveTextContent('Atención')
    expect(aviso.querySelector('svg')).toBeInTheDocument()
  })

  it('con 0 aves el único botón yema es Cerrar parvada, aunque haya una vacuna vencida', async () => {
    await preparar({ aves: [aves(vacia)], calendario: [vacuna({})] })
    detalle()
    const cerrar = await screen.findByRole('link', { name: 'Cerrar parvada' })
    expect(cerrar).toHaveAttribute('href', `/centros/capturar/nueva/R-07?v.parvada=${P1}&v.tipo=cierre`)
    expect(amarillos()).toEqual([cerrar])
  })

  it('con 0 aves y sin cuadrar: dice cuándo cerrar y cuándo contar, y el botón yema sigue siendo Cerrar parvada', async () => {
    await preparar({ aves: [aves({ ...vacia, saldo_hembras: -41, sin_cuadrar: 41 })] })
    detalle()
    expect(await screen.findByText('Faltan 41 aves por cuadrar. Si ya no queda ninguna, cierra la parvada; si quedan, haz un conteo.')).toBeVisible()
    expect(amarillos()).toEqual([screen.getByRole('link', { name: 'Cerrar parvada' })])
    expect(screen.getByRole('link', { name: 'Contar aves' })).toBeVisible()
  })

  it('al anular un cierre sin señal no se ofrece volver a cerrar: el celular no sabe cuántas aves hay', async () => {
    const hora = { ultimo_conteo_fecha: '2026-12-20', ultimo_conteo_orden: '2026-12-21T16:00:00+00:00' }
    await preparar({ aves: [aves({ ...vacia, ...hora })], movimientos: [mov({ tipo: 'cierre', aves: null, hembras: null, machos: null })] }, { parvadas: [cerrada()] })
    detalle()
    await anular(/Cierre de la parvada/, 'Se cerró por error')
    expect(await screen.findByText('Número aproximado. Se recalcula al enviar.')).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Cerrar parvada' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Contar aves' })).toBeVisible()
    expect(screen.getByText('Con señal verás aquí sus vacunas.')).toBeVisible()
    cleanup()
    montar(<PaginaParvadas />)
    expect(await screen.findByRole('link', { name: /CRE-DEMO-01/ })).toHaveTextContent('0 hembras, número aproximado')
  })

  it('una junta que trajo aves también sale en la parvada que las recibió, y se anula desde la otra', async () => {
    await preparar({ movimientos: [mov({ tipo: 'juntar', parvada_id: P2, parvada_destino_id: P1, aves: 60, hembras: 60 }), mov({ id: M2, tipo: 'entrada' })] })
    detalle()
    const fila = (await screen.findByText(/^Llegaron de/)).closest('li')!
    expect(fila).toHaveTextContent('Llegaron de CRE-DEMO-02')
    expect(fila).toHaveTextContent('60 aves')
    expect(fila).toHaveTextContent('Se anula desde CRE-DEMO-02.')
    // Solo se anula lo que salió de esta parvada.
    expect(within(await filaDe(/^Entrada$/)).getByRole('button', { name: /^Anular/ })).toBeVisible()
    expect(within(fila).queryByRole('button')).not.toBeInTheDocument()
  })

  it('una separación cuya parvada nueva ya se cerró no pide juntarla', async () => {
    await preparar({ movimientos: [mov({ tipo: 'separar' }), mov({ id: M2, tipo: 'cierre', parvada_id: M1 })] }, { parvadas: [parvada(P1, 'CRE-DEMO-01'), { ...cerrada(M1), codigo: 'CRE-DEMO-01-B', origen_parvada_id: P1 }] })
    detalle()
    expect(await filaDe(/Separación de aves/)).toHaveTextContent('CRE-DEMO-01-B')
    expect(screen.queryByText(/Júntala/)).not.toBeInTheDocument()
  })

  it('con el cierre por enviar no pide anularlo: dice que todavía no se envía', async () => {
    await preparar({ aves: [aves(vacia)], movimientos: [mov()] })
    await db.capturas.put(enElCelular({ id: M2, estado: 'pendiente', enviadaEn: undefined, datos: { parvada: P1, tipo: 'cierre', motivo: 'Salieron todas' } }))
    detalle()
    expect(await screen.findByText('El cierre todavía no se envía. Cuando llegue podrás anularlo.')).toBeVisible()
    expect(screen.queryByText(/anula primero el cierre/)).not.toBeInTheDocument()
  })

  it.each([
    [['campo'], 'Los movimientos los lleva el responsable del centro.'],
    [['responsable_centro'], 'Sin traslados, salidas ni descartes registrados.'],
  ] as [RolApp[], string][])('sin movimientos descargados, a %s le dice lo que sí sabe', async (roles, texto) => {
    await preparar()
    detalle(roles)
    expect(await screen.findByText(texto)).toBeVisible()
  })

  it('con R-07 versión 1 no aparecen Contar, Cerrar ni Anular', async () => {
    await preparar({ aves: [aves({ ...vacia, sin_cuadrar: 5 })], movimientos: [mov()] }, { version: 1 })
    detalle()
    expect(await screen.findByText(DESCARTE)).toBeVisible()
    expect(screen.getByRole('link', { name: 'Registrar movimiento' })).toBeVisible()
    expect(screen.queryByText(/Contar|Cerrar|Anular|por cuadrar/)).not.toBeInTheDocument()
  })

  it('a campo no se le ofrecen', async () => {
    await preparar({ aves: [aves(vacia)], movimientos: [mov()] })
    detalle(['campo'])
    expect(await screen.findByText(DESCARTE)).toBeVisible()
    expect(screen.queryByText(/Contar|Cerrar|Anular/)).not.toBeInTheDocument()
  })

  it('anular pide motivo y encola la misma captura con sus datos y marcas', async () => {
    await preparar({ movimientos: [mov()] })
    await db.capturas.put(enElCelular())
    detalle()
    const fila = await anular(DESCARTE)
    expect(fila.getByText('Escribe el motivo.')).toBeVisible()
    expect((await db.capturas.get(M1))?.datos).not.toHaveProperty('anulado')

    await userEvent.setup().type(fila.getByLabelText('Motivo'), 'Era de otra parvada')
    await userEvent.setup().click(fila.getByRole('button', { name: 'Sí, anular' }))
    expect(await fila.findByText('Anulado, por enviar')).toBeVisible()
    expect(fila.queryByRole('button', { name: /Anular/ })).not.toBeInTheDocument()
    const antes = enElCelular()
    const guardada = await db.capturas.get(M1)
    expect(guardada).toMatchObject({ estado: 'pendiente', plantillaId: 'r07-v1', plantillaVersion: 1, fecha: '2026-12-21', areaId: 'a1', parvadaId: P1, fotoIds: ['f1'] })
    expect(guardada?.datos).toEqual({ ...antes.datos, anulado: true, motivo_anulacion: 'Era de otra parvada' })
    expect(Object.keys(guardada!.camposActualizadosEn).sort()).toEqual(['anulado', 'hembras', 'motivo_anulacion'])
    // Las aves regresan al momento.
    expect(screen.getByLabelText('Aves')).toHaveTextContent('482')
  })

  it('anular un movimiento de otro celular encola datos con solo dos llaves', async () => {
    await preparar({ movimientos: [mov()] })
    detalle()
    const fila = await anular(DESCARTE, 'Se anotó dos veces')
    expect(await fila.findByText('Anulado, por enviar')).toBeVisible()
    const guardada = await db.capturas.get(M1)
    expect(guardada).toMatchObject({ id: M1, tareaId: null, plantillaId: 'r07-v1', plantillaVersion: 1, plantillaCodigo: 'R-07', fecha: '2026-12-21', areaId: 'a1', parvadaId: P1, fotoIds: [] })
    expect(guardada?.datos).toEqual({ anulado: true, motivo_anulacion: 'Se anotó dos veces' })
    expect(Object.keys(guardada!.camposActualizadosEn).sort()).toEqual(['anulado', 'motivo_anulacion'])
  })

  it('al anular una junta avisa que la otra parvada pudo contarse después', async () => {
    await preparar({ movimientos: [mov({ tipo: 'juntar', parvada_destino_id: P2 })] })
    detalle()
    const renglon = await filaDe(/Junta con otra parvada/)
    expect(renglon).toHaveTextContent('Con CRE-DEMO-02')
    const fila = within(renglon)
    await userEvent.setup().click(await fila.findByRole('button', { name: /^Anular/ }))
    expect(fila.getByRole('alertdialog')).toHaveTextContent('Si la otra parvada ya se contó después, su número no cambia.')
    expect(fila.getByRole('alertdialog')).toHaveTextContent('Se queda en la lista como anulada.')
  })

  it('lo ya anulado se queda en la lista con la palabra «Anulado»; lo que falta por enviar no se anula', async () => {
    await preparar({ movimientos: [mov({ anulado: true }), mov({ id: M2, tipo: 'entrada' })] })
    await db.capturas.put(enElCelular({ id: 'd0000000-0000-4000-8000-000000000003', estado: 'pendiente', datos: { parvada: P1, tipo: 'conteo', hembras: 470, machos: 44, aves: 514 } }))
    detalle()
    expect(within(await filaDe(DESCARTE)).getByText('Anulado')).toBeVisible()
    await screen.findByRole('button', { name: /^Anular/ })
    expect(screen.getAllByRole('button', { name: /^Anular/ })).toHaveLength(1)
    expect(within(await filaDe(/^Entrada$/)).getByRole('button', { name: /^Anular/ })).toBeVisible()
  })

  it.each([
    ['en este celular', {}, enElCelular({ id: 'd0000000-0000-4000-8000-000000000009', plantillaCodigo: 'R-02', parvadaId: M1, datos: { mortalidad: 1 }, estado: 'borrador' })],
    ['ya descargadas', { movimientos: [mov({ tipo: 'separar' }), mov({ id: M2, parvada_id: M1 })] }, null],
  ])('una separación con capturas de la parvada nueva (%s) no se anula y dice qué hacer', async (_, operacion, captura) => {
    await preparar({ movimientos: [mov({ tipo: 'separar' })], ...operacion }, { parvadas: [parvada(P1, 'CRE-DEMO-01'), { ...parvada(M1, 'CRE-DEMO-01-B'), origen_parvada_id: P1 }] })
    if (captura) await db.capturas.put(captura)
    detalle()
    const renglon = await filaDe(/Separación de aves/)
    expect(renglon).toHaveTextContent('Parvada nueva: CRE-DEMO-01-B')
    const fila = within(renglon)
    expect(await fila.findByText('Ya hay capturas en la parvada nueva. Júntala con la de origen.')).toBeVisible()
    expect(fila.queryByRole('button')).not.toBeInTheDocument()
  })

  it('con la parvada cerrada, la junta no se anula y dice que primero el cierre', async () => {
    await preparar({ aves: [aves(vacia)], movimientos: [mov({ tipo: 'cierre', aves: null, hembras: null, machos: null, motivo: 'Salieron todas' }), mov({ id: M2, tipo: 'juntar', parvada_destino_id: P2 })] }, { parvadas: [cerrada(), parvada(P2, 'CRE-DEMO-02')] })
    detalle()
    expect(await screen.findByText('Para anular otro movimiento, anula primero el cierre.')).toBeVisible()
    expect(within(await filaDe(/Junta con otra parvada/)).queryByRole('button')).not.toBeInTheDocument()
    expect(await within(await filaDe(/Cierre de la parvada/)).findByRole('button', { name: /^Anular/ })).toBeVisible()
    expect(screen.getByText(/^Cerrada el 21 de diciembre de 2026$/)).toBeVisible()
    // Ya no se le registra nada ni se le pide un conteo.
    expect(screen.queryByRole('link', { name: /Contar|Registrar|Cerrar/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/posterior al cierre/)).not.toBeInTheDocument()
  })

  it('cerrada con registros posteriores: dice que se anule el cierre, no que se cuente', async () => {
    await preparar({ aves: [aves({ ...vacia, saldo_hembras: -2, sin_cuadrar: 2, ultimo_conteo_fecha: '2026-12-21', ultimo_conteo_diferencia: -3 })] }, { parvadas: [cerrada()] })
    detalle()
    expect(await screen.findByText('Llegaron registros con fecha posterior al cierre. Si la parvada sigue, anula el cierre.')).toBeVisible()
    expect(screen.queryByText(/[Cc]onteo/)).not.toBeInTheDocument()
  })

  it('una anulación que el servidor no aceptó se dice en su renglón, y el movimiento sigue contando', async () => {
    await preparar({ movimientos: [mov()] })
    await db.capturas.put(enElCelular({ estado: 'error', datos: { anulado: true, motivo_anulacion: 'Prueba' }, ultimoError: 'El servidor no aceptó un dato.' }))
    detalle()
    const fila = within(await filaDe(DESCARTE))
    expect(await fila.findByText('No se pudo anular.')).toBeVisible()
    expect(fila.getByRole('link', { name: 'Ver en Por enviar' })).toHaveAttribute('href', '/centros/pendientes')
    expect(fila.queryByRole('button')).not.toBeInTheDocument()
  })

  it('una anulación con error no abre el formulario: solo reintentar o descartar', async () => {
    await preparar({ movimientos: [mov()] })
    await db.capturas.put(enElCelular({ estado: 'error', datos: { anulado: true, motivo_anulacion: 'Prueba' }, ultimoError: 'El servidor no aceptó un dato de esta captura. Detalle: Ya hay capturas en la parvada nueva. Júntala con la de origen.' }))
    montar(<PaginaCapturaGuardada />, ['responsable_centro'], `/capturas/${M1}`)
    expect(await screen.findByText('Ya hay capturas en la parvada nueva. Júntala con la de origen.')).toBeVisible()
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Reintentar', expect.stringMatching(/^Descartar/)])
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: /^Descartar/ }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('El movimiento se queda como estaba.')
  })

  it('una parvada cerrada sale en Cerradas y no en la lista para capturar', async () => {
    await preparar({}, { parvadas: [cerrada(), parvada(P2, 'CRE-DEMO-02')] })
    montar(<PaginaParvadas />)
    expect(await screen.findByRole('heading', { name: '1 parvada activa' })).toBeVisible()
    expect(screen.queryByText('CRE-DEMO-01')).not.toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Cerradas' }))
    const fila = within(screen.getByRole('region', { name: 'Cerradas' })).getByRole('link', { name: /CRE-DEMO-01/ })
    expect(fila).toHaveTextContent('Cerrada el 21 de diciembre de 2026')
    cleanup()
    montar(<PaginaCapturaNueva />, ['responsable_centro'], '/capturar/R-07')
    expect(await screen.findByRole('radio', { name: /CRE-DEMO-02/ })).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: /CRE-DEMO-01/ })).not.toBeInTheDocument()
  })

  it('si todas están cerradas no dice que aún no hay parvadas', async () => {
    await preparar({}, { parvadas: [cerrada()] })
    montar(<PaginaParvadas />)
    expect(await screen.findByText('No hay parvadas activas')).toBeVisible()
    expect(screen.queryByText('Aún no hay parvadas')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cerradas' })).toBeVisible()
  })

  it('al editar una parvada separada, las aves con que empezó no se cambian', async () => {
    await preparar({}, { parvadas: [{ ...parvada(P1, 'CRE-DEMO-01-B'), origen_parvada_id: P2 }, parvada(P2, 'CRE-DEMO-02')] })
    montar(<PaginaFormularioParvada />, ['responsable_centro'], `/parvadas/${P1}`)
    expect(await screen.findByText(/Vienen del movimiento/)).toBeVisible()
    expect(screen.getByText('560 hembras y 0 machos')).toBeVisible()
    expect(screen.queryByLabelText(/iniciales/)).not.toBeInTheDocument()
    cleanup()
    montar(<PaginaFormularioParvada />, ['responsable_centro'], `/parvadas/${P2}`)
    expect(await screen.findByLabelText('Hembras iniciales')).toBeVisible()
  })

  it('cerrar con aves avisa cuántas calcula la app y deja seguir', async () => {
    await preparar({ aves: [aves({ hembras_actuales: 12, machos_actuales: 0, saldo_hembras: 12, saldo_machos: 0 })] })
    montar(<PaginaCapturaNueva />, ['responsable_centro'], `/capturar/R-07?v.parvada=${P1}&v.tipo=cierre&v.motivo=Prueba`)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /Siguiente/ }))
    await user.click(screen.getByRole('button', { name: /Siguiente/ }))
    expect(await screen.findByText('La app calcula 12 aves. Al cerrar quedan en 0.')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Enviar registro' }))
    expect(await screen.findByRole('link', { name: 'Volver a Hoy' })).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Cerrar parvada' })).not.toBeInTheDocument()
  })

  it.each([
    ['12', true],
    ['10', false],
  ])('al terminar un descarte de %s de 12 aves, ofrece cerrar la parvada: %s', async (cuantas, ofrece) => {
    await preparar({ aves: [aves({ hembras_actuales: 12, machos_actuales: 0, saldo_hembras: 12, saldo_machos: 0 })] })
    montar(<PaginaCapturaNueva />, ['responsable_centro'], `/capturar/R-07?v.parvada=${P1}&v.tipo=descarte&v.de_corral=a1&v.hembras=${cuantas}&v.machos=0`)
    const user = userEvent.setup()
    for (const boton of [/Siguiente/, /Siguiente/, 'Enviar registro']) await user.click(await screen.findByRole('button', { name: boton }))
    const volver = await screen.findByRole('link', { name: 'Volver a Hoy' })
    expect(amarillos()).toEqual([volver])
    const cerrar = screen.queryByRole('link', { name: 'Cerrar parvada' })
    if (ofrece) expect(cerrar).toHaveAttribute('href', `/centros/capturar/nueva/R-07?v.parvada=${P1}&v.tipo=cierre`)
    else expect(cerrar).not.toBeInTheDocument()
  })
})
