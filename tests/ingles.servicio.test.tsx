import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { vi } from 'vitest'
import { ContextoPortal, type OrganizacionPortal } from '../src/features/portal/contextoPortal'
import { MiCentro } from '../src/features/portal/MiCentro'
import { MiGranja } from '../src/features/portal/MiGranja'
import { MiPrograma } from '../src/features/portal/MiPrograma'
import { MisPedidos, type MisPedidosPortal } from '../src/features/portal/MisPedidos'
import { TIPOS_DOCUMENTO_PROGRAMA, vigencia, type ProgramaPortal } from '../src/features/portal/programasPortal'
import { TIPOS_DOCUMENTO, type GranjaPortal, type SemanaCentroPortal } from '../src/features/portal/tiposPortal'
import { fechaConAnio, fechaLarga, sumarDiasFecha } from '../src/lib/dominio/fechas'
import { DIAS_PEDIDO, NOMBRE_FRECUENCIA, frecuenciaEnPalabras } from '../src/lib/dominio/pedidos'
import { EspacioIdioma } from '../src/lib/idioma/EspacioIdioma'
import { faltantes, t } from '../src/lib/idioma/idioma'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import { fechaHoyMexico, type TipoCliente } from '../src/lib/supabase/tipos'
import { crearClienteFalso, crearSesionFalsa } from './apoyo/clienteFalso'
import { enEspanol, enIngles } from './apoyo/ingles'

/* Mi granja, Mi centro, Mis pedidos y Mi programa en inglés (RF-POR-15). Datos INVENTADOS. */

const ORG = '00000000-0000-4000-8000-0000000000a1'
const HOY = fechaHoyMexico()
const dia = (n: number) => sumarDiasFecha(HOY, n)
const FALLA = { code: 'XX000', message: 'no' }

function montar(pantalla: ReactNode, tipo: TipoCliente, funcion: string, data: unknown, error: unknown = null) {
  const organizacion: OrganizacionPortal = { id: ORG, nombre: 'Cliente Inventado', tipo, rol: 'cliente_usuario' }
  const sesion = crearSesionFalsa()
  const falso = crearClienteFalso({ sesion })
  falso.control.respuestasRpc[funcion] = { data, error } as (typeof falso.control.respuestasRpc)[string]
  render(
    <SesionContexto value={{ cliente: falso.comoSupabase, sesion } as unknown as EstadoSesion}>
      <ContextoPortal value={{ portal: { organizacion, organizaciones: [organizacion], elegir: () => undefined }, aviso: null, revisar: async () => true }}>
        <MemoryRouter>
          <EspacioIdioma>{pantalla}</EspacioIdioma>
        </MemoryRouter>
      </ContextoPortal>
    </SesionContexto>,
  )
  return { rpc: falso.cliente.rpc, user: userEvent.setup() }
}
const dato = (nombre: string) => screen.getByText(nombre, { selector: 'dt' }).nextElementSibling?.textContent
const enLinea = (valor: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => valor })

beforeEach(async () => {
  localStorage.clear()
  await enIngles()
})
afterEach(() => {
  cleanup()
  const sinTraducir = [...faltantes]
  enEspanol()
  localStorage.clear()
  vi.restoreAllMocks()
  Reflect.deleteProperty(navigator, 'onLine')
  expect(sinTraducir).toEqual([])
})

describe('Mi granja en inglés', () => {
  const granja: GranjaPortal = {
    id: 'g1',
    nombre: 'Los Mezquites',
    paquete: 'miniempresarial',
    aves_entregadas: 1200,
    fecha_entrega: '2026-10-05',
    semanas_edad: 22,
    centro: 'Centro Prueba',
    municipio: 'Municipio Prueba',
    estado: 'Puebla',
    proximas_vacunas: [{ nombre: 'Vacuna inventada', fecha: '2027-01-04' }],
    seguimientos: [
      { tipo: 'visita', fecha: '2026-11-10', modalidad: 'presencial', tema: 'Ventilación', recomendaciones: 'Abrir las cortinas.' },
      { tipo: 'visita', fecha: '2026-11-09', modalidad: 'remota', tema: null, recomendaciones: null },
      { tipo: 'visita', fecha: '2026-11-08', modalidad: null, tema: null, recomendaciones: null },
      { tipo: 'capacitacion', fecha: '2026-11-07', modalidad: null, tema: null, recomendaciones: null },
    ],
  }
  const abrir = (granjas: unknown, error: unknown = null) => montar(<MiGranja />, 'productor', 'portal_mi_granja', granjas, error)

  it('muestra sus datos; lo que escribió una persona se queda igual', async () => {
    const { rpc, user } = abrir([granja, { ...granja, id: 'g2', nombre: 'La Loma', semanas_edad: 1, seguimientos: [], proximas_vacunas: [] }])
    expect(await screen.findByRole('heading', { name: 'Los Mezquites' })).toBeVisible()
    expect(screen.getByRole('heading', { name: 'My farm', level: 1 })).toBeVisible()
    expect(rpc).toHaveBeenCalledWith('portal_mi_granja', { p_org: ORG })
    expect(screen.getByRole('link', { name: 'Something is wrong with my birds' })).toHaveAttribute('href', '/portal/incidencias/nueva?categoria=sanitaria')
    expect(['Birds delivered', 'Age of the birds', 'Delivery date', 'Package', 'Center that serves you'].map(dato)).toEqual(['1,200', '22 weeks', '5 October 2026', 'Small business', 'Centro Prueba'])
    for (const titulo of ['Visit to your farm', 'Remote visit', 'Visit', 'Training']) expect(screen.getByText(titulo)).toBeVisible()
    expect(screen.getByText('We recommend:').parentElement).toHaveTextContent('We recommend: Abrir las cortinas.')
    expect(screen.getByText('4 January 2027')).toBeVisible()

    await user.click(within(screen.getByRole('group', { name: 'Choose a farm' })).getByRole('radio', { name: 'La Loma' }))
    expect(dato('Age of the birds')).toBe('1 week')
    expect(screen.getByText('There are no upcoming vaccines.')).toBeVisible()
    expect(screen.getByText('No visits yet')).toBeVisible()
  })

  it('sin granjas y sin respuesta', async () => {
    abrir([])
    expect(await screen.findByText('No farms yet')).toBeVisible()
    cleanup()
    abrir(null, FALLA)
    expect(await screen.findByText('We could not load your farm’s information.')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeVisible()
    cleanup()
    enLinea(false)
    abrir([granja])
    expect(await screen.findByText('Your farm’s information will appear when the signal is back.')).toBeVisible()
  })
})

describe('Mi centro en inglés', () => {
  const firmada: SemanaCentroPortal = {
    corte: '2026-12-12',
    firmado: true,
    aves: { hembras: 1200, machos: 110, mortalidad: null },
    postura: { postura_num: 5880, postura_den: 8400 },
    incubacion: { nacimiento_num: 80, nacimiento_den: 100 },
    sanidad: { tocaban: 3, a_tiempo: 2, atrasadas: 1 },
    bitacoras: { dias_bitacora: 41, dias_posibles: 42 },
  }
  const sinTocar: SemanaCentroPortal = {
    corte: '2026-12-05',
    firmado: true,
    sanidad: { tocaban: 0, a_tiempo: 0, atrasadas: 0 },
    bitacoras: { dias_bitacora: null, dias_posibles: null },
  }
  const centro = (cambios = {}) => ({
    id: 'c1',
    nombre: 'Prueba',
    bloques: ['aves'],
    semanas: [{ corte: '2026-11-28', firmado: true }, sinTocar, firmada, { corte: '2026-12-19', firmado: false }],
    ...cambios,
  })
  const abrir = (centros: unknown[], error: unknown = null) => montar(<MiCentro />, 'socio_ciidenna', 'portal_mi_centro', { centros }, error)

  it('dice cada semana y cada dato con palabras claras', async () => {
    const { rpc, user } = abrir([centro(), centro({ id: 'c2', nombre: 'Ejemplo' })])
    expect(await screen.findByRole('heading', { name: 'CIIDENNA Prueba' })).toBeVisible()
    expect(screen.getByRole('heading', { name: 'My center', level: 1 })).toBeVisible()
    expect(rpc).toHaveBeenCalledWith('portal_mi_centro', { p_org: ORG, p_semanas: 8 })
    expect(screen.getByRole('group', { name: 'Choose a center' })).toBeVisible()
    expect(screen.getByText('By week, Saturday to Friday')).toBeVisible()
    expect(screen.getByText('12 Dec to 18 Dec')).toBeVisible()
    expect(screen.getByText('This week’s report is not ready yet')).toBeVisible()
    expect([...document.querySelectorAll('dl > div')].map((d) => [...d.children].map((x) => x.textContent))).toEqual([
      ['Females', '1,200'],
      ['Males', '110'],
      ['Birds that died', 'No data'],
      ['Laying rate', '70%'],
      ['Hatch rate', '80%'],
      ['Vaccines due', '3'],
      ['Vaccines given on time', '2'],
      ['Vaccines overdue', '1'],
      ['Daily logs completed', '41 of 42'],
    ])

    await user.click(screen.getByRole('button', { name: /28 Nov to 4 Dec/ }))
    expect([dato('Vaccines'), dato('Daily logs completed')]).toEqual(['None were due', 'No data'])
    await user.click(screen.getByRole('button', { name: /21 Nov to 27 Nov/ }))
    expect(screen.getByText('There is no information for this week.')).toBeVisible()
  })

  it.each([
    ['sin centro', [], 'No center yet'],
    ['sin bloques encendidos', [centro({ bloques: [] })], 'No information yet'],
    ['sin semanas', [centro({ semanas: [] })], 'No weeks yet'],
  ])('%s', async (_caso, centros, texto) => {
    abrir(centros)
    expect(await screen.findByText(texto)).toBeVisible()
  })

  it('sin respuesta y sin señal', async () => {
    abrir([], FALLA)
    expect(await screen.findByText('We could not load your center’s information.')).toBeVisible()
    cleanup()
    enLinea(false)
    abrir([])
    expect(await screen.findByText('Your center’s information will appear when the signal is back.')).toBeVisible()
  })
})

describe('Mis pedidos en inglés', () => {
  const pedido = {
    id: 'p1',
    folio: 'P-ABCD1234',
    nombre: 'Cocina Inventada',
    frecuencia: 'semanal',
    dias: [4, 1],
    inicio: dia(-30),
    fin: dia(60),
    estado: 'pausado',
    lugar_entrega: 'Calle Inventada 1',
    indicaciones: 'Tocar el timbre',
    lineas: [{ nombre: 'Huevo rojo', cantidad: 30, unidad: 'cajas' }],
  }
  const entrega = { pedido_id: 'p1', nombre: 'Cocina Inventada', lineas: [], nota: null, fotos: null, origen: null }
  const datos = {
    pedidos: [pedido, { ...pedido, id: 'p2', nombre: 'Otra Cocina', estado: 'terminado', inicio: dia(5) }],
    proximas: [
      { pedido_id: 'p1', nombre: 'Cocina Inventada', fecha: HOY, cambio_de: null },
      { pedido_id: 'p1', nombre: 'Cocina Inventada', fecha: dia(4), cambio_de: dia(3) },
    ],
    entregas: [
      { ...entrega, id: 'e1', fecha: '2026-11-05', estado: 'entregada', nota: 'Llegó completa', origen: [{ comunidad: 'San Ejemplo', municipio: 'Municipio Inventado', estado: 'Puebla' }] },
      { ...entrega, id: 'e2', fecha: '2026-11-02', estado: 'cancelada' },
    ],
  } as MisPedidosPortal
  const abrir = (data: unknown) => montar(<MisPedidos />, 'empresa', 'portal_mis_pedidos', data)

  it('dice la próxima entrega, cada pedido y de dónde vino el huevo', async () => {
    const { rpc, user } = abrir(datos)
    expect(await screen.findByRole('heading', { name: 'Next delivery' })).toBeVisible()
    expect(screen.getByRole('heading', { name: 'My orders', level: 1 })).toBeVisible()
    expect(rpc).toHaveBeenCalledWith('portal_mis_pedidos', { p_org: ORG })
    expect(screen.getByText(`Today, ${fechaLarga(HOY)}`)).toBeVisible()
    expect(fechaLarga(HOY)).toMatch(/^[A-Z][a-z]+day, \d+ [A-Z][a-z]+$/)
    expect(within(screen.getByRole('list', { name: 'Later deliveries' })).getByText(`The date changed: it was ${fechaLarga(dia(3))}.`)).toBeVisible()
    expect(screen.getByRole('link', { name: 'Report a problem' })).toHaveAttribute('href', '/portal/incidencias/nueva?categoria=calidad')
    expect(screen.getByRole('link', { name: 'Ask for a change' })).toHaveAttribute('href', '/portal/incidencias/nueva?categoria=administrativa')
    expect(screen.getAllByText('Every Monday and Thursday')).toHaveLength(2)
    for (const estado of ['Paused', 'Ended', 'Canceled']) expect(screen.getByText(estado)).toBeVisible()

    await user.click(screen.getByRole('button', { name: /^Cocina Inventada/ }))
    expect(['Delivered to', 'Instructions', 'Started', 'Ends', 'Reference number'].map(dato)).toEqual([
      'Calle Inventada 1',
      'Tocar el timbre',
      fechaConAnio(dia(-30)),
      fechaConAnio(dia(60)),
      'P-ABCD1234',
    ])
    await user.click(screen.getByRole('button', { name: /^Otra Cocina/ }))
    expect(dato('Starts')).toBe(fechaConAnio(dia(5)))

    await user.click(screen.getByRole('button', { name: /5 November 2026/ }))
    expect(screen.getByRole('heading', { name: 'Where these eggs come from' })).toBeVisible()
    expect(screen.getByText('San Ejemplo, Municipio Inventado, Puebla')).toBeVisible()
    expect(screen.getByText('Llegó completa')).toBeVisible()
    await user.click(screen.getByRole('button', { name: /2 November 2026/ }))
    expect(screen.getByText('This delivery was canceled.')).toBeVisible()
  })

  it('sin pedidos ofrece una solicitud; sin entregas lo dice', async () => {
    abrir({ pedidos: [], proximas: [], entregas: [] })
    expect(await screen.findByText('No orders yet')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Make a request' })).toHaveAttribute('href', '/portal/solicitudes/nueva')
    cleanup()
    abrir({ ...datos, proximas: [], entregas: [] })
    expect(await screen.findByText('There are no deliveries scheduled right now.')).toBeVisible()
    expect(screen.getByText('Here you will see each delivery, with what you received and where it came from.')).toBeVisible()
  })

  it('cada cuándo se entrega', () => {
    render(<EspacioIdioma>{null}</EspacioIdioma>)
    const con = (frecuencia: 'semanal' | 'quincenal' | 'mensual', dias: number[], inicio = '2026-12-07') => frecuenciaEnPalabras({ frecuencia, dias, inicio })
    expect([con('semanal', [5, 1, 3]), con('semanal', [1, 2, 3, 4, 5, 6, 7]), con('quincenal', [2]), con('mensual', []), con('mensual', [], '2026-12-31')]).toEqual([
      'Every Monday, Wednesday, and Friday',
      'Every day',
      'Every two weeks: Tuesday',
      'On day 7 of each month',
      'On day 31 of each month, or the last day',
    ])
    expect(DIAS_PEDIDO.map((d) => t(d)).slice(5)).toEqual(['Saturday', 'Sunday'])
    expect(Object.values(NOMBRE_FRECUENCIA).map((f) => t(f))).toEqual(['Every week', 'Every two weeks', 'Every month'])
  })
})

describe('Mi programa en inglés', () => {
  const programa: ProgramaPortal = {
    id: 'g1',
    nombre: 'Programa Inventado',
    convenio: 'INV-1',
    inicio: '2026-01-15',
    fin: '2026-12-31',
    estado: 'cerrado',
    metas: { granjas: 40, aves: null, capacitaciones: 4 },
    avance: { beneficiarios: 30, granjas_entregadas: 21, aves_entregadas: 1260, granjas_visitadas: 18, visitas: 35, capacitaciones: 5, asistentes: 1 },
    municipios: [
      { municipio: 'Villa Inventada', beneficiarios: 28, granjas_entregadas: 1 },
      { municipio: null, beneficiarios: 1, granjas_entregadas: 2 },
    ],
    meses_6: { cumplen: 23, medidas: 21, activas: 18, aves_vivas: 900, aves_entregadas: 1000 },
    meses_12: { cumplen: 1, medidas: 0, activas: 0, aves_vivas: 0, aves_entregadas: 0 },
    capacitaciones: [
      { fecha: '2026-03-02', tema: 'Tema inventado', municipio: 'Villa Inventada', asistentes: 12 },
      { fecha: '2026-03-01', tema: 'Otro tema', municipio: null, asistentes: 1 },
    ],
    documentos: [{ id: 'd1', titulo: 'Informe inventado', tipo: 'informe', version: 2, publicado_en: '2026-04-01T18:00:00Z', archivo: 'g1/d1/2.pdf' }],
  }
  const abrir = (data: unknown, error: unknown = null) => montar(<MiPrograma />, 'gobierno', 'portal_mi_programa', data, error)

  it('dice el avance, lo medido, las capacitaciones y los documentos, también en papel', async () => {
    const { rpc, user } = abrir([programa])
    expect(await screen.findByRole('heading', { name: 'Programa Inventado' })).toBeVisible()
    expect(rpc).toHaveBeenCalledWith('portal_mi_programa', { p_org: ORG })
    expect(screen.getByText('Agreement INV-1. From 15 January 2026 to 31 December 2026')).toBeVisible()
    expect(screen.getByText('This program has ended.')).toBeVisible()
    expect(['Farms delivered', 'Birds delivered', 'Training sessions', 'Beneficiaries', 'Farms visited', 'Farm visits', 'Training attendees'].map(dato)).toEqual([
      '21 of 40',
      '1,260',
      '5 of 4',
      '30',
      '18',
      '35',
      '1',
    ])
    expect(screen.getByText('52% of the goal')).toBeVisible()

    const medidas = screen.getByRole('region', { name: 'Farms that still have birds' })
    expect(medidas).toHaveTextContent('Farms with birds at the 6-month visit: 18 of 21 measured')
    expect(medidas).toHaveTextContent('Live birds on the farms where they were counted: 900 of 1,000 delivered')
    expect(medidas).toHaveTextContent('23 farms have reached 6 months.')
    expect(medidas).toHaveTextContent('Not enough farms have been measured yet.')
    expect(medidas).toHaveTextContent('1 farm has reached 12 months.')
    expect(screen.getByText('28 beneficiaries, 1 farm delivered')).toBeVisible()
    expect(screen.getByText('Other municipalities')).toBeVisible()
    expect(screen.getByText('1 beneficiary, 2 farms delivered')).toBeVisible()
    expect(screen.getByText('2 March 2026, Villa Inventada')).toBeVisible()
    expect([screen.getByText('12 attendees'), screen.getByText('1 attendee')]).toHaveLength(2)
    expect(screen.getByText('Report, version 2, 1 April 2026')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Read Informe inventado' })).toBeVisible()

    const imprimir = vi.spyOn(window, 'print').mockImplementation(() => {
      window.dispatchEvent(new Event('beforeprint'))
      expect(document.title).toBe('Progress of Programa Inventado')
      window.dispatchEvent(new Event('afterprint'))
    })
    await user.click(screen.getByRole('button', { name: 'Print or save as PDF' }))
    expect(imprimir).toHaveBeenCalledOnce()
    expect(screen.getByText('Progress of Programa Inventado').parentElement).toHaveClass('hidden', 'print:block')
  })

  it('sin programas, sin nada registrado y sin respuesta', async () => {
    abrir([])
    expect(await screen.findByText('No programs yet')).toBeVisible()
    cleanup()
    abrir([{ ...programa, convenio: null, municipios: [], capacitaciones: [], documentos: [] }])
    for (const texto of ['There are no beneficiaries registered yet.', 'There are no training sessions recorded yet.', 'There are no published documents yet.'])
      expect(await screen.findByText(texto)).toBeVisible()
    expect(vigencia({ convenio: null, inicio: '2026-01-15', fin: null })).toBe('From 15 January 2026')
    cleanup()
    abrir(null, FALLA)
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeVisible()
  })

  it('los tipos de documento tienen su nombre', () => {
    render(<EspacioIdioma>{null}</EspacioIdioma>)
    expect(Object.values(TIPOS_DOCUMENTO_PROGRAMA).map((x) => t(x))).toEqual(['Agreement', 'Report', 'Certificate', 'Other document'])
    expect(Object.values(TIPOS_DOCUMENTO).map((x) => t(x))).toEqual(['Manual', 'Murlota folder', 'Form', 'Procedure', 'Video', 'Frequently asked question'])
  })
})
