import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router'
import { vi } from 'vitest'
import { LayoutCentros } from '../src/features/centros/LayoutCentros'
import { ConfirmacionEnvio } from '../src/features/centros/captura/ConfirmacionEnvio'
import { FormularioCaptura } from '../src/features/centros/captura/FormularioCaptura'
import { CampoCaptura } from '../src/features/centros/captura/CampoCaptura'
import { preguntaPaso } from '../src/features/centros/captura/logica'
import { rutinasDeHoy, rutinasPorEvento } from '../src/features/centros/rutinasCentro'
import { PaginaCapturaGuardada, PaginaCapturaNueva, PaginaCapturaTarea } from '../src/features/centros/PaginaCaptura'
import { capturaAnterior as buscarAnterior } from '../src/lib/offline/anterior'
import { leerCatalogo } from '../src/lib/offline/cache'
import { capturaAnterior } from '../src/lib/offline/cola'
import type { CapturaLocal } from '../src/lib/offline/db'
import type { Insumo, InsumoNombre } from '../src/lib/dominio/insumos'
import { dobleToque } from '../src/lib/dobleToque'
import { db } from '../src/lib/offline/db'
import { operacionVacia } from '../src/lib/offline/operacion'
import { leerMemoria, yaVisto } from '../src/lib/recorrido/memoria'
import { PLANTILLAS_FASE_1 } from '../src/lib/routines/plantillasFase1'
import { idTarea } from '../src/lib/routines/tareas'
import type { Campo, Plantilla, ValoresCaptura } from '../src/lib/routines/tipos'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import type { CentroResumen, PlantillaRutinaFila } from '../src/lib/supabase/tipos'
import { crearClienteFalso } from './apoyo/clienteFalso'

/*
 * Captura por pasos (RF-CEN-04 a 07). La cola sin señal y las fotos se simulan: aquí se prueba la
 * pantalla (pasos, cálculos, validaciones, borrador, envío y foto obligatoria).
 */

const cola = vi.hoisted(() => {
  const guardadas = new Map<string, CapturaLocal>()
  return {
    guardadas,
    ayer: null as Record<string, unknown> | null,
    dependientes: [] as Partial<CapturaLocal>[],
    guardarBorrador: vi.fn(async (c: CapturaLocal) => {
      guardadas.set(c.id, { ...c, estado: 'borrador' })
    }),
    encolarCaptura: vi.fn(async (c: CapturaLocal) => {
      guardadas.set(c.id, { ...c, estado: 'pendiente' })
    }),
  }
})

vi.mock('../src/lib/offline/cola', () => ({
  guardarBorrador: cola.guardarBorrador,
  encolarCaptura: cola.encolarCaptura,
  leerCapturaLocal: vi.fn(async (id: string) => cola.guardadas.get(id)),
  listarBorradores: vi.fn(async () => [...cola.guardadas.values()].filter((c) => c.estado === 'borrador')),
  listarCapturasDeTarea: vi.fn(async (tareaId: string) => [...cola.guardadas.values()].filter((c) => c.tareaId === tareaId)),
  capturaAnterior: vi.fn(async () => cola.ayer),
  dependientesDe: vi.fn(async () => cola.dependientes),
}))

const fotos = vi.hoisted(() => ({
  comprimirFoto: vi.fn(async (b: Blob) => b),
  guardarFoto: vi.fn(async () => 'foto-local-1'),
  urlLocalFoto: vi.fn(async () => null),
  fotoAceptable: vi.fn(() => true),
}))
vi.mock('../src/lib/offline/fotos', () => fotos)

// El marco (barra de arriba) se monta en algunas pruebas: sin envíos ni conteo de la cola.
vi.mock('../src/lib/offline/useEstadoCola', () => ({
  useEstadoCola: () => ({ porEnviar: 0, conError: 0, enviando: false, deOtraPersona: 0, borradores: 0, contado: true, enLinea: false }),
}))
vi.mock('../src/lib/offline/sincronizar', () => ({
  iniciarSincronizacion: () => () => undefined,
  detenerSincronizacion: () => undefined,
  reanudarEnvios: async () => undefined,
}))

/* Datos INVENTADOS. */
const CENTRO: CentroResumen = { id: 'c0000000-0000-4000-8000-000000000001', codigo: 'VER', nombre: 'CIIDENNA Prueba', activo: true }
const MOD_REPRO = 'm0000000-0000-4000-8000-000000000001'
const AREA_REPRO = 'a0000000-0000-4000-8000-000000000001'
const PARVADA = 'p0000000-0000-4000-8000-000000000001'
const HOY = '2026-12-18'
const ID_TAREA_R01 = idTarea(CENTRO.id, 'R-01', HOY, PARVADA)

function aFila(p: Plantilla, cambios: Partial<PlantillaRutinaFila> = {}): PlantillaRutinaFila {
  return {
    id: `t-${p.codigo}`,
    codigo: p.codigo,
    version: p.version,
    vigente: true,
    nombre: p.nombre,
    modulo: p.modulo,
    centros: [...p.centros],
    frecuencia: p.frecuencia,
    frecuencia_texto: p.frecuenciaTexto,
    por: p.por,
    quien_captura: p.quienCaptura,
    roles_captura: [...p.rolesCaptura],
    campos: p.campos as unknown as PlantillaRutinaFila['campos'],
    validaciones: p.validaciones,
    foto: p.foto,
    sop: p.sop,
    indicador: p.indicador,
    fase: p.fase,
    ...cambios,
  }
}

const plantilla = (codigo: string) => PLANTILLAS_FASE_1.find((p) => p.codigo === codigo) as Plantilla

/** Lo de «ayer» de la parvada: mismos números que se capturan en la prueba (para el aviso). */
const AYER = {
  hembras_presentes: 400,
  machos_presentes: 40,
  mortalidad_hembras: 1,
  mortalidad_machos: 0,
  alimento_cantidad: 2,
  agua_litros: 50,
  huevo_primera_incubable: 300,
  huevo_primera_no_incubable: 10,
  huevo_jumbo: 5,
  huevo_canica: 3,
  huevo_fragil: 2,
  huevo_deforme: 0,
  huevo_roto: 0,
  huevo_picado: 0,
}

async function guardarCatalogo() {
  await db.centros.put(CENTRO)
  await db.modulos.put({ id: MOD_REPRO, centro_id: CENTRO.id, tipo: 'reproductora', activo: true })
  await db.areas.put({ id: AREA_REPRO, centro_id: CENTRO.id, modulo_id: MOD_REPRO, nombre: 'Caseta Prueba 1', tipo_area: 'caseta', capacidad: 500, activa: true })
  await db.parvadas.put({
    id: PARVADA,
    centro_id: CENTRO.id,
    area_id: AREA_REPRO,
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
  await db.plantillas.bulkPut([
    aFila(plantilla('R-01')),
    // Vacunación como rutina por evento para probar la foto obligatoria del frasco.
    aFila(plantilla('R-05'), { frecuencia: { tipo: 'por_evento' } }),
  ])
  await db.sincronizaciones.put({ centroId: CENTRO.id, sincronizadoEn: '2026-12-18T12:00:00.000Z', fechaTareas: HOY })
}

function fijarEnLinea(valor: boolean) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => valor })
}

function sesion(uid?: string): EstadoSesion {
  const { comoSupabase } = crearClienteFalso({ errorConsultas: { message: 'Failed to fetch' } })
  return {
    cliente: comoSupabase,
    cargando: false,
    sesion: uid ? ({ user: { id: uid } } as EstadoSesion['sesion']) : null,
    sesionSinConexion: true,
    persona: null,
    errorPerfil: false,
    reintentarPerfil: () => undefined,
    membresias: [],
    roles: ['campo', 'responsable_centro'],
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

function montar(ruta: string, uid?: string) {
  const router = createMemoryRouter(
    [
      { path: '/centros/hoy', element: <p>Pantalla Hoy</p> },
      { path: '/centros/pendientes', element: <p>Pantalla Pendientes</p> },
      { path: '/centros/capturar/nueva/:codigo', element: <PaginaCapturaNueva /> },
      { path: '/centros/capturar/:tareaId', element: <PaginaCapturaTarea /> },
      { path: '/centros/capturas/:capturaId', element: <PaginaCapturaGuardada /> },
    ],
    { initialEntries: [ruta] },
  )
  return render(
    <SesionContexto.Provider value={sesion(uid)}>
      <RouterProvider router={router} />
    </SesionContexto.Provider>,
  )
}

function montarConMarco(ruta = `/centros/capturar/${ID_TAREA_R01}`) {
  const volver = { a: '/centros/hoy', nombre: 'Hoy' }
  const router = createMemoryRouter(
    [
      {
        path: '/centros',
        element: <LayoutCentros />,
        children: [{ path: 'capturar/:tareaId', element: <PaginaCapturaTarea />, handle: { titulo: 'Capturar', volver, sinBarra: true } }],
      },
    ],
    { initialEntries: [ruta] },
  )
  render(
    <SesionContexto.Provider value={sesion()}>
      <RouterProvider router={router} />
    </SesionContexto.Provider>,
  )
}

const pasoActual = () => screen.getByRole('heading', { level: 2, name: /^Paso \d+ de \d+:/ })

async function escribir(user: ReturnType<typeof userEvent.setup>, etiqueta: string, valor: string) {
  const campo = screen.getByLabelText(etiqueta)
  await user.clear(campo)
  await user.type(campo, valor)
}

async function siguiente(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: /Siguiente/ }))
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-18T18:00:00Z'))
  fijarEnLinea(false)
  await Promise.all(db.tables.map((t) => t.clear()))
  cola.guardadas.clear()
  cola.ayer = null
  cola.dependientes = []
  vi.clearAllMocks()
})

afterEach(() => {
  vi.useRealTimers()
  fijarEnLinea(true)
})

/** Llena R-01 hasta el resumen con los mismos números de ayer. */
async function llenarR01(user: ReturnType<typeof userEvent.setup>, { agua = '50' } = {}) {
  expect(await screen.findByText('Paso 1 de 7')).toBeInTheDocument()
  expect(pasoActual()).toHaveTextContent('¿Cuántas aves hay?')
  await escribir(user, 'Hembras presentes', '400')
  await escribir(user, 'Machos presentes', '40')
  await siguiente(user)

  expect(pasoActual()).toHaveTextContent('¿Cuántas aves murieron?')
  await escribir(user, 'Hembras muertas', '1')
  await escribir(user, 'Machos muertos', '0')
  await siguiente(user)

  expect(pasoActual()).toHaveTextContent('¿Cuánto alimento serviste?')
  await user.click(screen.getByRole('radio', { name: 'Reproductora' }))
  await escribir(user, 'Alimento servido', '2')
  await user.click(screen.getByRole('radio', { name: /Costales de 25 kg/ }))
  // Conversión de costales a kg al vuelo.
  expect(screen.getByText('50 kg')).toBeInTheDocument()
  expect(screen.getByText('costales de 25 kg')).toBeInTheDocument()
  await user.click(screen.getByRole('radio', { name: 'Lo pesé o conté costales' }))
  await siguiente(user)

  expect(pasoActual()).toHaveTextContent('¿Cuánta agua usaste?')
  if (agua) await escribir(user, 'Agua (opcional)', agua)
  await siguiente(user)

  expect(pasoActual()).toHaveTextContent('¿Cuánto huevo hubo?')
  await escribir(user, 'Primera incubable', '300')
  await escribir(user, 'Primera no incubable', '10')
  await escribir(user, 'Jumbo', '5')
  await escribir(user, 'Canica', '3')
  await escribir(user, 'Frágil', '2')
  for (const e of ['Deforme', 'Roto', 'Picado']) await escribir(user, e, '0')
  // Total y % de postura se calculan solos: 320 piezas / 400 hembras = 80 %.
  expect(screen.getByText('320 piezas')).toBeInTheDocument()
  expect(screen.getByText('80 %')).toBeInTheDocument()
  await siguiente(user)

  expect(pasoActual()).toHaveTextContent('¿Algo que anotar?')
  await siguiente(user)
  expect(pasoActual()).toHaveTextContent('Revisa y envía')
}

describe('Captura de la bitácora R-01 por pasos', () => {
  it('avanza por pasos, calcula total y % de postura, avisa «igual que ayer» y envía sin señal', async () => {
    cola.ayer = AYER
    await guardarCatalogo()
    const user = userEvent.setup()
    montar(`/centros/capturar/${ID_TAREA_R01}`)

    // La parvada la fija la tarea: se ve arriba, no se pregunta.
    expect(await screen.findByText('Bitácora diaria de reproductoras, Caseta Prueba 1')).toBeInTheDocument()
    expect(screen.queryByText(/R-01/)).not.toBeInTheDocument()
    // El valor de ayer se sugiere.
    expect(await screen.findByText('Ayer 400')).toBeInTheDocument()

    await llenarR01(user)

    // Resumen: calculados y el aviso de ayer, que no impide enviar.
    expect(screen.getByText('% de postura')).toBeInTheDocument()
    expect(screen.getByText(/iguales a los de ayer/)).toBeInTheDocument()
    const enviar = screen.getByRole('button', { name: /Enviar bitácora/ })
    expect(enviar).toBeEnabled()

    // Doble toque: se encola una sola vez.
    await user.dblClick(enviar)
    expect(await screen.findByText('No hay señal. Tu bitácora quedó guardada y se enviará sola.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Volver a Hoy/ })).toHaveAttribute('href', '/centros/hoy')
    expect(cola.encolarCaptura).toHaveBeenCalledTimes(1)

    const enviada = cola.encolarCaptura.mock.calls[0][0]
    // El id de la captura es el de la tarea (UUID v5): reenviar o capturar en otro celular nunca duplica.
    expect(enviada).toMatchObject({
      id: ID_TAREA_R01,
      tareaId: ID_TAREA_R01,
      centroId: CENTRO.id,
      plantillaId: 't-R-01',
      plantillaVersion: 2,
      plantillaCodigo: 'R-01',
      fecha: HOY,
      parvadaId: PARVADA,
      estado: 'pendiente',
    })
    expect(enviada.datos).toMatchObject({
      parvada: PARVADA,
      hembras_presentes: 400,
      alimento_unidad: 'costal_25',
      alimento_kg: 50,
      total_huevo: 320,
      porcentaje_postura: 80,
    })
    expect(enviada.camposActualizadosEn.hembras_presentes).toMatch(/^2026-12-18T/)
  })

  it('sin medir el agua se envía sin ese dato, y el resumen lo dice', async () => {
    await guardarCatalogo()
    const user = userEvent.setup()
    montar(`/centros/capturar/${ID_TAREA_R01}`)
    await llenarR01(user, { agua: '' })
    expect(screen.getByText('Agua: sin medir')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Enviar bitácora/ }))
    await waitFor(() => expect(cola.encolarCaptura).toHaveBeenCalledTimes(1))
    const { datos } = cola.encolarCaptura.mock.calls[0][0]
    expect(datos).not.toHaveProperty('agua_litros')
    expect(datos).toMatchObject({ alimento_como: 'pesado', alimento_kg: 50, porcentaje_postura: 80 })
  })

  it('propone cómo se sacó el alimento la vez anterior, a la vista y con su marca; la primera vez sale vacío', async () => {
    await guardarCatalogo()
    const user = userEvent.setup()
    const alAlimento = async () => {
      await screen.findByText('Paso 1 de 7')
      await escribir(user, 'Hembras presentes', '400')
      await escribir(user, 'Machos presentes', '40')
      await siguiente(user)
      await escribir(user, 'Hembras muertas', '1')
      await escribir(user, 'Machos muertos', '0')
      await siguiente(user)
    }
    const como = (nombre: RegExp) => screen.getByRole('radio', { name: nombre })
    const vista = montar(`/centros/capturar/${ID_TAREA_R01}`)
    await alAlimento()
    expect(como(/^Lo pesé/)).not.toBeChecked()
    expect(como(/^Lo calculé/)).not.toBeChecked()
    vista.unmount()

    cola.guardadas.clear()
    cola.ayer = { ...AYER, alimento_como: 'calculado' }
    montar(`/centros/capturar/${ID_TAREA_R01}`)
    await alAlimento()
    expect(como(/^Lo calculé/)).toBeChecked()
    await waitFor(() => expect(cola.guardarBorrador.mock.calls.at(-1)?.[0]).toMatchObject({ datos: { alimento_como: 'calculado' }, camposActualizadosEn: { alimento_como: '2026-12-18T18:00:00.000Z' } }))
    // Las cantidades no se proponen.
    expect(screen.getByLabelText('Alimento servido')).toHaveValue('')
    await user.click(como(/^Lo pesé/))
    await waitFor(() => expect(cola.guardarBorrador.mock.calls.at(-1)?.[0].datos).toMatchObject({ alimento_como: 'pesado' }))
  })

  it('un doble toque en el último «Siguiente» muestra el resumen, no envía', async () => {
    await guardarCatalogo()
    const user = userEvent.setup()
    montar(`/centros/capturar/${ID_TAREA_R01}`)
    await llenarR01(user)
    await user.click(screen.getByRole('button', { name: /Atrás/ }))
    expect(pasoActual()).toHaveTextContent('¿Algo que anotar?')

    const pausa = () => new Promise((listo) => setTimeout(listo, 550))
    dobleToque.espera = 500
    try {
      await pausa()
      // «Enviar bitácora» aparece en el mismo lugar: el segundo toque le cae encima.
      await user.dblClick(screen.getByRole('button', { name: /Siguiente/ }))
      expect(pasoActual()).toHaveTextContent('Revisa y envía')
      expect(cola.encolarCaptura).not.toHaveBeenCalled()

      await pausa()
      await user.click(screen.getByRole('button', { name: /Enviar bitácora/ }))
      expect(cola.encolarCaptura).toHaveBeenCalledTimes(1)
    } finally {
      dobleToque.espera = 0
    }
  })

  it('bloquea el paso si las hembras muertas son más que las presentes y pone el foco en el campo', async () => {
    await guardarCatalogo()
    const user = userEvent.setup()
    montar(`/centros/capturar/${ID_TAREA_R01}`)
    await screen.findByText('Paso 1 de 7')

    // Sin datos no se avanza: el mensaje va junto al campo.
    await siguiente(user)
    expect(pasoActual()).toHaveTextContent('¿Cuántas aves hay?')
    expect(screen.getAllByRole('alert')[0]).toHaveTextContent('Escribe «Hembras presentes».')
    expect(screen.getByLabelText('Hembras presentes')).toHaveFocus()

    await escribir(user, 'Hembras presentes', '400')
    await escribir(user, 'Machos presentes', '40')
    await siguiente(user)
    await escribir(user, 'Hembras muertas', '500')
    await escribir(user, 'Machos muertos', '0')
    await siguiente(user)

    expect(pasoActual()).toHaveTextContent('¿Cuántas aves murieron?')
    expect(screen.getByRole('alert')).toHaveTextContent('Las hembras muertas no pueden ser más que las presentes.')
    expect(screen.getByLabelText('Hembras muertas')).toHaveFocus()
    expect(screen.getByLabelText('Hembras muertas')).toHaveAttribute('aria-invalid', 'true')

    await escribir(user, 'Hembras muertas', '2')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await siguiente(user)
    expect(pasoActual()).toHaveTextContent('¿Cuánto alimento serviste?')
    // Atrás regresa sin perder lo capturado.
    await user.click(screen.getByRole('button', { name: /Atrás/ }))
    expect(screen.getByLabelText('Hembras muertas')).toHaveValue('2')
  })

  it('los botones + y − parten del valor de ayer', async () => {
    cola.ayer = AYER
    await guardarCatalogo()
    const user = userEvent.setup()
    montar(`/centros/capturar/${ID_TAREA_R01}`)
    await screen.findByText('Ayer 400')
    await user.click(screen.getByRole('button', { name: 'Restar 1 a Hembras presentes' }))
    expect(screen.getByLabelText('Hembras presentes')).toHaveValue('399')
    await user.click(screen.getByRole('button', { name: 'Sumar 1 a Hembras presentes' }))
    await user.click(screen.getByRole('button', { name: 'Sumar 1 a Hembras presentes' }))
    expect(screen.getByLabelText('Hembras presentes')).toHaveValue('401')
  })

  it('ofrece el número de ayer en las aves presentes, nunca en la mortalidad', async () => {
    cola.ayer = AYER
    await guardarCatalogo()
    const user = userEvent.setup()
    montar(`/centros/capturar/${ID_TAREA_R01}`)
    await user.click(await screen.findByRole('button', { name: /^Usar 400, como ayer/ }))
    await user.click(screen.getByRole('button', { name: /^Usar 40, como ayer/ }))
    expect(screen.getByLabelText('Hembras presentes')).toHaveValue('400')
    expect(screen.getByLabelText('Machos presentes')).toHaveValue('40')
    await siguiente(user)
    expect(pasoActual()).toHaveTextContent('¿Cuántas aves murieron?')
    expect(screen.getByText('Ayer 1')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /como ayer/ })).not.toBeInTheDocument()
  })

  it('el alimento de ayer dice en qué se midió: 2 costales no son 2 kilos', async () => {
    cola.ayer = { ...AYER, alimento_unidad: 'costal_25' }
    await guardarCatalogo()
    const user = userEvent.setup()
    montar(`/centros/capturar/${ID_TAREA_R01}`)
    await user.click(await screen.findByRole('button', { name: /^Usar 400, como ayer/ }))
    await user.click(screen.getByRole('button', { name: /^Usar 40, como ayer/ }))
    await siguiente(user)
    await user.type(screen.getByLabelText('Hembras muertas'), '0')
    await user.type(screen.getByLabelText('Machos muertos'), '0')
    await siguiente(user)
    expect(pasoActual()).toHaveTextContent('¿Cuánto alimento serviste?')
    expect(screen.getByText('Ayer 2 costales de 25 kg')).toBeInTheDocument()
  })

  it('guarda el borrador en cada cambio y lo retoma al volver a abrir la rutina', async () => {
    await guardarCatalogo()
    const user = userEvent.setup()
    const vista = montar(`/centros/capturar/${ID_TAREA_R01}`)
    await screen.findByText('Paso 1 de 7')
    await escribir(user, 'Hembras presentes', '398')

    await waitFor(() => expect(cola.guardarBorrador).toHaveBeenCalled())
    const ultimo = cola.guardarBorrador.mock.calls.at(-1)?.[0] as CapturaLocal
    expect(ultimo).toMatchObject({ id: ID_TAREA_R01, estado: 'borrador', datos: { hembras_presentes: 398, parvada: PARVADA } })
    expect(ultimo.camposActualizadosEn.hembras_presentes).toBe('2026-12-18T18:00:00.000Z')
    expect(cola.encolarCaptura).not.toHaveBeenCalled()

    vista.unmount()
    montar(`/centros/capturar/${ID_TAREA_R01}`)
    expect(await screen.findByText('Seguiste donde te quedaste.')).toBeInTheDocument()
    expect(screen.getByText('Lo que habías capturado sigue aquí.')).toBeInTheDocument()
    // Retoma en el primer paso que falta, con lo capturado.
    expect(pasoActual()).toHaveTextContent('¿Cuántas aves hay?')
    expect(screen.getByLabelText('Hembras presentes')).toHaveValue('398')
  })

  it('con señal, mientras la cola la manda dice «Enviando…», no «Enviada»', async () => {
    fijarEnLinea(true)
    await guardarCatalogo()
    const user = userEvent.setup()
    montar(`/centros/capturar/${ID_TAREA_R01}`)
    await llenarR01(user)
    await user.click(screen.getByRole('button', { name: /Enviar bitácora/ }))
    expect(await screen.findByRole('heading', { name: 'Enviando…' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Enviada' })).not.toBeInTheDocument()
  })

  it('«Enviada» solo cuando el servidor la confirmó', async () => {
    fijarEnLinea(true)
    cola.encolarCaptura.mockImplementationOnce(async (c: CapturaLocal) => {
      cola.guardadas.set(c.id, { ...c, estado: 'enviada' })
    })
    await guardarCatalogo()
    const user = userEvent.setup()
    montar(`/centros/capturar/${ID_TAREA_R01}`)
    await llenarR01(user)
    await user.click(screen.getByRole('button', { name: /Enviar bitácora/ }))
    expect(await screen.findByRole('heading', { name: 'Enviada' })).toBeInTheDocument()
  })

  it('con señal pero con un intento fallido, avisa que quedó guardada en el celular', async () => {
    fijarEnLinea(true)
    cola.encolarCaptura.mockImplementationOnce(async (c: CapturaLocal) => {
      cola.guardadas.set(c.id, { ...c, estado: 'pendiente', intentos: 1, ultimoError: 'No hay señal o el servidor no respondió.' })
    })
    await guardarCatalogo()
    const user = userEvent.setup()
    montar(`/centros/capturar/${ID_TAREA_R01}`)
    await llenarR01(user)
    await user.click(screen.getByRole('button', { name: /Enviar bitácora/ }))
    expect(await screen.findByRole('heading', { name: 'Guardada en tu celular' })).toBeInTheDocument()
    expect(screen.getByText(/Todavía no se ha enviado/)).toBeInTheDocument()
  })

  it('con señal, si espera a que se cree su parvada, no dice «Enviando…»', async () => {
    fijarEnLinea(true)
    const base = {
      tareaId: null, centroId: CENTRO.id, plantillaVersion: 1, fecha: HOY, areaId: null, camposActualizadosEn: {}, fotoIds: [],
      capturadoEn: `${HOY}T17:00:00.000Z`, intentos: 0,
    }
    await db.capturas.put({ ...base, id: 's1', plantillaId: 't-R-07', plantillaCodigo: 'R-07', parvadaId: PARVADA, datos: { parvada: PARVADA, tipo: 'separar' }, estado: 'error' })
    const bitacora: CapturaLocal = { ...base, id: 'b1', plantillaId: 't-R-01', plantillaCodigo: 'R-01', parvadaId: 's1', datos: {}, estado: 'pendiente' }
    cola.guardadas.set('b1', bitacora)
    render(<ConfirmacionEnvio capturaId="b1" nombre="Bitácora diaria" volverA="/centros/pendientes" volverTexto="Volver" />, { wrapper: MemoryRouter })
    expect(await screen.findByText('Espera a que se envíe la separación que creó la parvada nueva. Se envía sola después.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Guardada en tu celular' })).toBeInTheDocument()
  })

  it('una rutina que ya está por enviar no se vuelve a capturar', async () => {
    await guardarCatalogo()
    cola.guardadas.set(ID_TAREA_R01, {
      id: ID_TAREA_R01,
      tareaId: ID_TAREA_R01,
      centroId: CENTRO.id,
      plantillaId: 't-R-01',
      plantillaVersion: 1,
      plantillaCodigo: 'R-01',
      fecha: HOY,
      areaId: null,
      parvadaId: PARVADA,
      datos: {},
      camposActualizadosEn: {},
      fotoIds: [],
      capturadoEn: '2026-12-18T17:00:00.000Z',
      estado: 'pendiente',
      intentos: 1,
    })
    montar(`/centros/capturar/${ID_TAREA_R01}`)
    expect(await screen.findByRole('heading', { name: 'Ya está por enviar' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ver lo que está por enviar' })).toHaveAttribute('href', '/centros/pendientes')
  })
})

describe('Barra de arriba durante la captura', () => {
  it('dice de qué parvada es, y «Guardado» solo cuando el cambio ya quedó en el celular', async () => {
    await guardarCatalogo()
    const user = userEvent.setup()
    montarConMarco()
    await screen.findByText('Paso 1 de 7')
    expect(screen.getByRole('heading', { level: 1, name: 'REP-DEMO-01' })).toBeInTheDocument()
    expect(screen.queryByText('Guardado')).not.toBeInTheDocument()

    await escribir(user, 'Hembras presentes', '398')
    expect(await screen.findByText('Guardado')).toBeInTheDocument()
  })

  it('si el celular no pudo guardar, la barra dice «Sin guardar» y se explica qué hacer', async () => {
    cola.guardarBorrador.mockRejectedValueOnce(new Error('sin espacio'))
    await guardarCatalogo()
    const user = userEvent.setup()
    montarConMarco()
    await screen.findByText('Paso 1 de 7')
    await user.type(screen.getByLabelText('Hembras presentes'), '3')
    expect(await screen.findByText('Sin guardar')).toBeInTheDocument()
    expect(screen.queryByText('Guardado')).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Revisa que tengas espacio libre.')
    // El siguiente cambio sí se guarda: el aviso se quita solo.
    await user.type(screen.getByLabelText('Hembras presentes'), '9')
    expect(await screen.findByText('Guardado')).toBeInTheDocument()
    expect(screen.queryByText('Sin guardar')).not.toBeInTheDocument()
  })
})

describe('Capturas guardadas de otro día', () => {
  it('una captura de ayer que regresó con error se abre con sus datos para corregirla', async () => {
    await guardarCatalogo()
    const ayer = '2026-12-17'
    const tareaAyer = idTarea(CENTRO.id, 'R-01', ayer, PARVADA)
    cola.guardadas.set(tareaAyer, {
      id: tareaAyer,
      tareaId: tareaAyer,
      centroId: CENTRO.id,
      plantillaId: 't-R-01',
      plantillaVersion: 1,
      plantillaCodigo: 'R-01',
      fecha: ayer,
      areaId: null,
      parvadaId: PARVADA,
      datos: { parvada: PARVADA, hembras_presentes: 400 },
      camposActualizadosEn: { hembras_presentes: '2026-12-17T18:00:00.000Z' },
      fotoIds: [],
      capturadoEn: '2026-12-17T18:00:00.000Z',
      estado: 'error',
      intentos: 1,
      ultimoError: 'El servidor no aceptó un dato de esta captura.',
    })
    // Desde la tarea (ya no es de hoy) se redirige a la captura guardada.
    montar(`/centros/capturar/${tareaAyer}`)
    expect(await screen.findByText('El servidor no aceptó un dato de esta captura.')).toBeInTheDocument()
    expect(screen.getByText('Tus datos siguen guardados aquí.')).toBeInTheDocument()
    // Se dice de qué día es: no es la de hoy.
    expect(screen.getByText(/del jueves 17 de diciembre$/)).toBeInTheDocument()
    expect(screen.queryByText('Esta rutina ya no está en tu lista de hoy')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: /^Paso \d+ de \d+:/ })).toBeInTheDocument()
  })

  it('una tarea de otro día sin nada guardado dice que ya no está en la lista', async () => {
    await guardarCatalogo()
    montar(`/centros/capturar/${idTarea(CENTRO.id, 'R-01', '2026-12-10', PARVADA)}`)
    expect(await screen.findByText('Esta rutina ya no está en tu lista de hoy')).toBeInTheDocument()
  })
})

describe('Una rutina que cambió de versión', () => {
  const ETIQUETA_V1 = 'Hembras en caseta'
  const V1 = 't-R-01'
  const V2 = 't-R-01-v2'

  /** R-01 v1 ya no está vigente (su primer campo se llamaba distinto) y v2 sí. */
  async function guardarDosVersiones() {
    await guardarCatalogo()
    const r01 = plantilla('R-01')
    const campos = r01.campos.map((c) => (c.id === 'hembras_presentes' ? { ...c, etiqueta: ETIQUETA_V1 } : c))
    await db.plantillas.bulkPut([
      aFila(r01, { id: V1, version: 1, vigente: false, campos: campos as unknown as PlantillaRutinaFila['campos'] }),
      aFila(r01, { id: V2, version: 2 }),
    ])
  }

  function borradorV1(fecha: string): CapturaLocal {
    const id = idTarea(CENTRO.id, 'R-01', fecha, PARVADA)
    return {
      id,
      tareaId: id,
      centroId: CENTRO.id,
      plantillaId: V1,
      plantillaVersion: 1,
      plantillaCodigo: 'R-01',
      fecha,
      areaId: null,
      parvadaId: PARVADA,
      datos: { parvada: PARVADA, hembras_presentes: 400 },
      camposActualizadosEn: { hembras_presentes: `${fecha}T17:00:00.000Z` },
      fotoIds: [],
      capturadoEn: `${fecha}T17:00:00.000Z`,
      estado: 'borrador',
      intentos: 0,
    }
  }

  it('un borrador de la versión anterior abre su formulario', async () => {
    await guardarDosVersiones()
    const borrador = borradorV1('2026-12-17')
    cola.guardadas.set(borrador.id, borrador)
    montar(`/centros/capturas/${borrador.id}`)
    expect(await screen.findByLabelText(ETIQUETA_V1)).toHaveValue('400')
    expect(screen.queryByText('Esta rutina ya no está en tu celular')).not.toBeInTheDocument()
  })

  it('el borrador de hoy, abierto desde Hoy, sigue en su versión', async () => {
    await guardarDosVersiones()
    cola.guardadas.set(ID_TAREA_R01, borradorV1(HOY))
    const user = userEvent.setup()
    montar(`/centros/capturar/${ID_TAREA_R01}`)
    expect(await screen.findByLabelText(ETIQUETA_V1)).toHaveValue('400')
    await escribir(user, 'Machos presentes', '40')
    await waitFor(() => expect(cola.guardarBorrador).toHaveBeenCalled())
    expect(cola.guardarBorrador.mock.calls.at(-1)?.[0]).toMatchObject({ id: ID_TAREA_R01, plantillaId: V1, plantillaVersion: 1 })
  })

  it('el borrador de una rutina por evento también sigue en su versión', async () => {
    await guardarCatalogo()
    const r05 = plantilla('R-05')
    const porEvento = { frecuencia: { tipo: 'por_evento' as const } }
    await db.plantillas.bulkPut([
      aFila(r05, { ...porEvento, version: 1, vigente: false }),
      aFila(r05, { ...porEvento, id: 't-R-05-v2', version: 2 }),
    ])
    cola.guardadas.set('vacuna-1', {
      ...borradorV1(HOY), id: 'vacuna-1', tareaId: null, plantillaId: 't-R-05', plantillaCodigo: 'R-05', datos: { parvada: PARVADA },
    })
    const user = userEvent.setup()
    montar('/centros/capturar/nueva/R-05')
    await user.click(await screen.findByRole('radio', { name: 'Gumboro' }))
    await waitFor(() => expect(cola.guardarBorrador).toHaveBeenCalled())
    expect(cola.guardarBorrador.mock.calls.at(-1)?.[0]).toMatchObject({ id: 'vacuna-1', plantillaId: 't-R-05', plantillaVersion: 1 })
  })

  it('un borrador de vacuna de la versión 1 abre y se envía como versión 1 después de publicar la 2', async () => {
    await guardarCatalogo()
    const r05 = plantilla('R-05')
    expect(r05.version).toBe(2)
    const porEvento = { frecuencia: { tipo: 'por_evento' as const } }
    await db.plantillas.bulkPut([aFila(r05, { ...porEvento, version: 1, vigente: false }), aFila(r05, { ...porEvento, id: 't-R-05-v2' })])
    cola.guardadas.set('vacuna-2', {
      ...borradorV1(HOY),
      id: 'vacuna-2',
      tareaId: null,
      plantillaId: 't-R-05',
      plantillaCodigo: 'R-05',
      datos: { parvada: PARVADA, vacuna: 'gumboro', via: 'agua', frascos: 1, lote_biologico: 'LOTE-DEMO-8', aves_vacunadas: 300, foto_frasco: 'foto-local-1' },
    })
    const user = userEvent.setup()
    montar('/centros/capturas/vacuna-2')
    await user.click(await screen.findByRole('button', { name: /Enviar vacunación/ }))
    await waitFor(() => expect(cola.encolarCaptura).toHaveBeenCalledTimes(1))
    expect(cola.encolarCaptura.mock.calls[0][0]).toMatchObject({ id: 'vacuna-2', plantillaId: 't-R-05', plantillaVersion: 1 })
  })

  it('una plantilla conservada no vigente no sale en Capturar ni genera tareas en Hoy', async () => {
    await guardarCatalogo()
    await db.plantillas.bulkPut([
      aFila(plantilla('R-01'), { vigente: false }),
      aFila(plantilla('R-07'), { version: 1, vigente: false }),
    ])
    const catalogo = await leerCatalogo(CENTRO.id)
    expect(catalogo.plantillasAnteriores.map((p) => p.codigo).sort()).toEqual(['R-01', 'R-07'])
    expect(rutinasPorEvento(catalogo, CENTRO).flatMap((g) => g.plantillas.map((p) => p.codigo))).toEqual(['R-05'])
    expect(rutinasDeHoy(catalogo, CENTRO, HOY)).toEqual([])
  })

  it('una captura nueva empieza con la versión vigente', async () => {
    await guardarDosVersiones()
    const user = userEvent.setup()
    montar(`/centros/capturar/${ID_TAREA_R01}`)
    await screen.findByText('Paso 1 de 7')
    expect(screen.queryByLabelText(ETIQUETA_V1)).not.toBeInTheDocument()
    await escribir(user, 'Hembras presentes', '4')
    await waitFor(() => expect(cola.guardarBorrador).toHaveBeenCalled())
    expect(cola.guardarBorrador.mock.calls.at(-1)?.[0]).toMatchObject({ plantillaId: V2, plantillaVersion: 2 })
  })

  it('si la versión nueva llega a media captura, se termina con la que se empezó', async () => {
    await guardarCatalogo()
    await db.plantillas.put(aFila(plantilla('R-01'), { version: 1 }))
    const user = userEvent.setup()
    montar(`/centros/capturar/${ID_TAREA_R01}`)
    await screen.findByText('Paso 1 de 7')
    await escribir(user, 'Hembras presentes', '4')
    await db.plantillas.bulkPut([
      aFila(plantilla('R-01'), { version: 1, vigente: false }),
      aFila(plantilla('R-01'), { id: V2, version: 2, nombre: 'Bitácora nueva' }),
    ])
    // Tiempo para que la pantalla reciba el catálogo nuevo.
    await new Promise((listo) => setTimeout(listo, 100))
    await escribir(user, 'Machos presentes', '40')
    await waitFor(() => expect(cola.guardarBorrador.mock.calls.at(-1)?.[0].datos).toMatchObject({ machos_presentes: 40 }))
    expect(cola.guardarBorrador.mock.calls.at(-1)?.[0]).toMatchObject({ plantillaId: V1, plantillaVersion: 1 })
  })

  it('«como ayer» encuentra lo que otro celular capturó ayer con la versión anterior', async () => {
    await guardarDosVersiones()
    const enServidor = [{ plantilla_id: V1, fecha: '2026-12-17', capturado_en: '2026-12-17T18:00:00Z', datos: AYER }]
    let filas = enServidor
    const consulta = {
      select: () => consulta,
      eq: (columna: string, valor: unknown) => {
        if (columna === 'plantilla_id') filas = filas.filter((f) => f.plantilla_id === valor)
        return consulta
      },
      in: (columna: string, valores: unknown[]) => {
        if (columna === 'plantilla_id') filas = filas.filter((f) => valores.includes(f.plantilla_id))
        return consulta
      },
      is: () => consulta,
      lt: () => consulta,
      order: () => consulta,
      limit: async () => ({ data: filas, error: null }),
    }
    const cliente = { from: () => consulta } as unknown as SupabaseClient
    vi.mocked(capturaAnterior).mockImplementationOnce((c) => buscarAnterior(c, { cliente, enLinea: true }))
    montar(`/centros/capturar/${ID_TAREA_R01}`)
    expect(await screen.findByRole('button', { name: /^Usar 400, como ayer/ })).toBeInTheDocument()
  })
})

describe('Foto obligatoria', () => {
  it('sin la foto del frasco no se avanza ni se envía; con la foto, sí', async () => {
    await guardarCatalogo()
    const user = userEvent.setup()
    montar('/centros/capturar/nueva/R-05')

    // Paso 1: la parvada se elige de las del centro (guardadas en el celular).
    expect(await screen.findByText('Paso 1 de 3')).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: /REP-DEMO-01/ }))
    await user.click(screen.getByRole('radio', { name: 'Gumboro' }))
    await user.click(screen.getByRole('radio', { name: 'Ocular' }))
    await siguiente(user)

    expect(pasoActual()).toHaveTextContent('¿Qué frasco usaste?')
    expect(screen.getByText('Que se vea el frasco con su lote.')).toBeInTheDocument()
    await escribir(user, 'Frascos', '2')
    await user.type(screen.getByLabelText(/Lote del biológico/), 'LOTE-DEMO-7')
    await escribir(user, 'Aves vacunadas', '300')
    await siguiente(user)

    expect(pasoActual()).toHaveTextContent('¿Qué frasco usaste?')
    expect(screen.getByRole('alert')).toHaveTextContent('Falta la foto del frasco con el lote.')
    expect(cola.encolarCaptura).not.toHaveBeenCalled()

    // Tomar foto: se comprime y se guarda en el celular.
    const archivo = new File(['imagen'], 'frasco.jpg', { type: 'image/jpeg' })
    await user.upload(screen.getByLabelText(/Tomar foto/), archivo)
    expect(await screen.findByText('Foto guardada en tu celular')).toBeInTheDocument()
    expect(fotos.comprimirFoto).toHaveBeenCalledWith(archivo)
    expect(fotos.guardarFoto).toHaveBeenCalledWith(archivo, expect.objectContaining({ centroId: CENTRO.id, campoId: 'foto_frasco' }))
    expect(screen.getByLabelText(/Repetir foto/)).toHaveAttribute('capture', 'environment')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    await siguiente(user)
    expect(pasoActual()).toHaveTextContent('Revisa y envía')
    // Antes de enviar se lee de qué parvada es y qué vacuna.
    expect(screen.getAllByRole('definition').map((d) => d.textContent)).toEqual(['REP-DEMO-01', 'Gumboro'])
    expect(screen.getByText('1 foto guardada')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Enviar vacunación/ }))
    await waitFor(() => expect(cola.encolarCaptura).toHaveBeenCalledTimes(1))
    const enviada = cola.encolarCaptura.mock.calls[0][0]
    expect(enviada).toMatchObject({ tareaId: null, parvadaId: PARVADA, fotoIds: ['foto-local-1'], plantillaCodigo: 'R-05' })
    expect(enviada.datos).toMatchObject({ foto_frasco: 'foto-local-1', lote_biologico: 'LOTE-DEMO-7', frascos: 2 })
    expect(await screen.findByText(/Tu vacunación quedó guardada y se enviará sola/)).toBeInTheDocument()
  })
})

it('solo un número que puede ser menor que cero abre un teclado con signo menos', () => {
  const campo = (id: string, min?: number): Campo => ({ id, etiqueta: id, tipo: 'decimal', paso: 'Ambiente', unidad: '°C', ...(min === undefined ? {} : { min }) })
  const campos = [campo('Cuarto frío'), campo('Exterior', -10), campo('Criadora', 0)]
  render(
    campos.map((c) => (
      <CampoCaptura key={c.id} plantilla={{ campos } as Plantilla} campo={c} valores={{}} calculados={{}} ayer={null} errores={[]} avisos={[]} onCambio={() => undefined} parvadas={[]} areas={[]} datosFoto={null} />
    )),
  )
  expect(screen.getAllByRole('textbox').map((c) => c.getAttribute('inputmode'))).toEqual(['text', 'text', 'decimal'])
})

describe('Foto que el servidor no aceptaría', () => {
  it('si no se pudo convertir (por ejemplo, HEIC), pide tomarla otra vez y no la guarda', async () => {
    await guardarCatalogo()
    fotos.fotoAceptable.mockReturnValueOnce(false)
    const user = userEvent.setup()
    montar('/centros/capturar/nueva/R-05')
    expect(await screen.findByText('Paso 1 de 3')).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: /REP-DEMO-01/ }))
    await user.click(screen.getByRole('radio', { name: 'Gumboro' }))
    await user.click(screen.getByRole('radio', { name: 'Ocular' }))
    await siguiente(user)
    await user.upload(screen.getByLabelText(/Tomar foto/), new File(['imagen'], 'frasco.heic', { type: 'image/heic' }))
    expect(await screen.findByText('No pudimos usar esta foto. Tómala otra vez con la cámara.')).toBeInTheDocument()
    expect(fotos.guardarFoto).not.toHaveBeenCalled()
  })
})

describe('Indicación de la primera foto', () => {
  const ANA = '00000000-0000-4000-8000-0000000000a1'
  const TITULO = 'La foto se toma aquí mismo'
  const foto = () => new File(['imagen'], 'prueba.jpg', { type: 'image/jpeg' })

  beforeEach(() => localStorage.clear())

  /** Rutinas que empiezan en la foto: R-05 pide una y R-15, dos en el mismo paso. */
  async function guardarRutinasDeFoto() {
    await guardarCatalogo()
    const soloFotos = (codigo: string) =>
      aFila(plantilla(codigo), {
        frecuencia: { tipo: 'por_evento' },
        por: 'centro',
        centros: [CENTRO.codigo],
        roles_captura: ['campo'],
        campos: plantilla(codigo).campos.filter((c) => c.tipo === 'foto') as unknown as PlantillaRutinaFila['campos'],
        validaciones: [],
      })
    await db.plantillas.bulkPut([soloFotos('R-05'), soloFotos('R-15')])
  }

  it('la primera foto trae una indicación, con la letra de las capturas', async () => {
    await guardarRutinasDeFoto()
    montar('/centros/capturar/nueva/R-05', ANA)
    const titulo = await screen.findByText(TITULO)
    expect(
      screen.getByText('Toca «Tomar foto» y se abre la cámara. Se guarda en tu celular y se envía con la captura, aunque no haya señal.'),
    ).toBeInTheDocument()
    expect(titulo.closest('.border-2')).toHaveClass('text-lg')
    // Va antes del botón y no interrumpe al lector de pantalla.
    expect(titulo.compareDocumentPosition(screen.getByLabelText(/Tomar foto/))).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(titulo.closest('[role="status"], [role="alert"]')).toBeNull()
  })

  it('al cerrarla no vuelve, tampoco en otra captura', async () => {
    await guardarRutinasDeFoto()
    const user = userEvent.setup()
    const vista = montar('/centros/capturar/nueva/R-05', ANA)
    await screen.findByText(TITULO)
    await user.click(screen.getByRole('button', { name: 'Cerrar aviso' }))
    expect(screen.queryByText(TITULO)).not.toBeInTheDocument()
    expect(leerMemoria(ANA).porSubir).toEqual(['indicacion.foto'])

    vista.unmount()
    montar('/centros/capturar/nueva/R-15', ANA)
    expect(await screen.findAllByLabelText(/Tomar foto/)).toHaveLength(2)
    expect(screen.queryByText(TITULO)).not.toBeInTheDocument()
  })

  it('al tomar la foto deja de salir', async () => {
    await guardarRutinasDeFoto()
    const user = userEvent.setup()
    const vista = montar('/centros/capturar/nueva/R-05', ANA)
    await screen.findByText(TITULO)
    await user.upload(screen.getByLabelText(/Tomar foto/), foto())
    expect(await screen.findByText('Foto guardada en tu celular')).toBeInTheDocument()
    expect(screen.queryByText(TITULO)).not.toBeInTheDocument()
    expect(yaVisto(leerMemoria(ANA), 'indicacion.foto', 1)).toBe(true)

    vista.unmount()
    montar('/centros/capturar/nueva/R-15', ANA)
    expect(await screen.findAllByLabelText(/Tomar foto/)).toHaveLength(2)
    expect(screen.queryByText(TITULO)).not.toBeInTheDocument()
  })

  it('con dos fotos en el mismo paso sale una sola vez, y se quita con cualquiera de las dos', async () => {
    await guardarRutinasDeFoto()
    const user = userEvent.setup()
    montar('/centros/capturar/nueva/R-15', ANA)
    expect(await screen.findAllByText(TITULO)).toHaveLength(1)
    await user.upload(screen.getAllByLabelText(/Tomar foto/)[1], foto())
    expect(await screen.findByText('Foto guardada en tu celular')).toBeInTheDocument()
    expect(screen.queryByText(TITULO)).not.toBeInTheDocument()
  })

  it('la indicación no cambia la captura ni crea un borrador', async () => {
    await guardarRutinasDeFoto()
    const antes = await db.capturas.toArray()
    const user = userEvent.setup()
    const vista = montar('/centros/capturar/nueva/R-05', ANA)
    await screen.findByText(TITULO)
    await user.click(screen.getByRole('button', { name: 'Cerrar aviso' }))
    vista.unmount()
    expect(await db.capturas.toArray()).toEqual(antes)
    expect(cola.guardarBorrador).not.toHaveBeenCalled()
    expect(cola.encolarCaptura).not.toHaveBeenCalled()
  })
})

describe('Otra área de limpieza el mismo día', () => {
  const CORRALES = ['Corral Ejemplo A', 'Corral Ejemplo B', 'Corral Ejemplo C']
  const ID_CORRAL = CORRALES.map((_, i) => `a0000000-0000-4000-8000-00000000001${i}`)
  // El 18 de diciembre de 2026 es viernes: toca limpieza.
  const ID_TAREA_R10 = idTarea(CENTRO.id, 'R-10', HOY)
  const RUTA_TAREA = `/centros/capturar/${ID_TAREA_R10}`
  const RUTA_NUEVA = '/centros/capturar/nueva/R-10'

  async function guardarLimpieza() {
    await guardarCatalogo()
    await db.areas.bulkPut(
      CORRALES.map((nombre, i) => ({ id: ID_CORRAL[i], centro_id: CENTRO.id, modulo_id: null, nombre, tipo_area: 'corral', capacidad: 100, activa: true })),
    )
    await db.plantillas.bulkPut([aFila(plantilla('R-10')), aFila(plantilla('R-19'))])
  }

  function limpieza(id: string, estado: CapturaLocal['estado'], cambios: Partial<CapturaLocal> = {}): CapturaLocal {
    return {
      id,
      tareaId: ID_TAREA_R10,
      centroId: CENTRO.id,
      plantillaId: 't-R-10',
      plantillaVersion: 1,
      plantillaCodigo: 'R-10',
      fecha: HOY,
      areaId: ID_CORRAL[0],
      parvadaId: null,
      datos: { area: ID_CORRAL[0], producto: 'Producto de ejemplo' },
      camposActualizadosEn: { area: '2026-12-18T15:55:00.000Z' },
      fotoIds: [],
      capturadoEn: '2026-12-18T16:00:00.000Z',
      estado,
      intentos: 0,
      ...cambios,
    }
  }

  const amarillos = () => [...document.querySelectorAll('a, button')].filter((e) => /(^|\s)bg-yema(\s|$)/.test(e.className))

  async function llenarLimpieza(user: ReturnType<typeof userEvent.setup>, corral: string) {
    await waitFor(() => expect(pasoActual()).toHaveTextContent('¿Qué limpiaste?'))
    // Empieza vacío: ningún área elegida.
    for (const c of CORRALES) expect(screen.getByRole('radio', { name: c })).not.toBeChecked()
    await user.click(screen.getByRole('radio', { name: corral }))
    await user.click(screen.getByRole('radio', { name: 'Equipo' }))
    await user.type(screen.getByLabelText(/^Producto usado/), 'Jabón')
    await siguiente(user)
    for (const n of [0, 1]) {
      await user.upload(screen.getAllByLabelText(/(Tomar|Repetir) foto/)[n], new File(['imagen'], `foto-${n}.jpg`, { type: 'image/jpeg' }))
      await waitFor(() => expect(screen.getAllByText('Foto guardada en tu celular')).toHaveLength(n + 1))
    }
    await siguiente(user)
    await user.click(screen.getByRole('button', { name: 'Enviar limpieza' }))
    expect(await screen.findByRole('heading', { name: 'Guardada en tu celular' })).toBeInTheDocument()
  }

  it('la limpieza de hoy ya enviada ofrece registrar otra área, y al tocarlo el formulario sale vacío', async () => {
    await guardarLimpieza()
    cola.guardadas.set('limpieza-1', limpieza('limpieza-1', 'enviada'))
    const user = userEvent.setup()
    montar(RUTA_TAREA)
    expect(await screen.findByRole('heading', { name: 'Ya se envió' })).toBeInTheDocument()
    // El amarillo sigue siendo «Volver a Hoy».
    expect(amarillos().map((e) => e.textContent)).toEqual(['Volver a Hoy'])

    await user.click(screen.getByRole('link', { name: 'Registrar otra área' }))
    await waitFor(() => expect(pasoActual()).toHaveTextContent('¿Qué limpiaste?'))
    for (const c of CORRALES) expect(screen.getByRole('radio', { name: c })).not.toBeChecked()
    expect(screen.getByLabelText(/^Producto usado/)).toHaveValue('')
    expect(screen.queryByText('Ya se envió')).not.toBeInTheDocument()
    expect(amarillos()).toHaveLength(1)
  })

  it('si la envió otro celular, también deja registrar otra área', async () => {
    await guardarLimpieza()
    await db.tareas.put({ id: ID_TAREA_R10, centro_id: CENTRO.id, plantilla_id: 't-R-10', fecha: HOY, estado: 'enviada' } as never)
    const user = userEvent.setup()
    montar(RUTA_TAREA)
    expect(await screen.findByRole('heading', { name: 'Ya se envió' })).toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'Registrar otra área' }))
    await waitFor(() => expect(pasoActual()).toHaveTextContent('¿Qué limpiaste?'))
  })

  it.each([
    ['desde su tarea', RUTA_TAREA, ID_TAREA_R10],
    ['sin tarea', RUTA_NUEVA, null],
  ])('tres áreas seguidas dejan tres capturas distintas (%s)', async (_, ruta, tareaId) => {
    await guardarLimpieza()
    const user = userEvent.setup()
    montar(ruta)
    for (const [i, corral] of CORRALES.entries()) {
      if (i > 0) {
        expect(amarillos().map((e) => e.textContent)).toEqual(['Volver a Hoy'])
        await user.click(screen.getByRole('link', { name: 'Registrar otra área' }))
      }
      await llenarLimpieza(user, corral)
    }
    const enviadas = cola.encolarCaptura.mock.calls.map(([c]) => c)
    expect(enviadas.map((c) => c.areaId)).toEqual(ID_CORRAL)
    expect(new Set(enviadas.map((c) => c.id)).size).toBe(3)
    expect(enviadas.map((c) => c.tareaId)).toEqual([tareaId, tareaId, tareaId])
    expect(cola.guardadas.size).toBe(3)
  }, 20_000)

  it('retoma el área que quedó a medias en lugar de empezar otra', async () => {
    await guardarLimpieza()
    cola.guardadas.set('limpieza-1', limpieza('limpieza-1', 'enviada'))
    cola.guardadas.set('limpieza-2', limpieza('limpieza-2', 'borrador', { areaId: ID_CORRAL[1], datos: { area: ID_CORRAL[1] } }))
    montar(`${RUTA_TAREA}?otra=1`)
    expect(await screen.findByText('Seguiste donde te quedaste.')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Corral Ejemplo B' })).toBeChecked()
  })

  it('si una no se pudo enviar y otra quedó a medias, abre primero la del error, como dice Hoy', async () => {
    await guardarLimpieza()
    cola.guardadas.set('limpieza-1', limpieza('limpieza-1', 'borrador'))
    cola.guardadas.set('limpieza-2', limpieza('limpieza-2', 'error', { ultimoError: 'El servidor no aceptó un dato de esta captura.' }))
    montar(RUTA_TAREA)
    expect(await screen.findByText('El servidor no aceptó un dato de esta captura.')).toBeInTheDocument()
  })

  it.each(['pendiente', 'enviando'] as const)('si una sigue por enviar (%s) y otra más nueva ya se envió, dice que está por enviar, como Hoy', async (estado) => {
    await guardarLimpieza()
    // La cola las da de la más nueva a la más antigua.
    cola.guardadas.set('limpieza-2', limpieza('limpieza-2', 'enviada', { capturadoEn: '2026-12-18T17:00:00.000Z' }))
    cola.guardadas.set('limpieza-1', limpieza('limpieza-1', estado))
    montar(RUTA_TAREA)
    expect(await screen.findByRole('heading', { name: 'Ya está por enviar' })).toBeInTheDocument()
    expect(screen.queryByText('Ya se envió')).not.toBeInTheDocument()
  })

  it('otra área no abre la que tuvo error ni la cambia: empieza una nueva', async () => {
    await guardarLimpieza()
    const conError = limpieza('limpieza-1', 'error', { ultimoError: 'El servidor no aceptó un dato de esta captura.' })
    cola.guardadas.set('limpieza-1', conError)
    const user = userEvent.setup()
    montar(`${RUTA_TAREA}?otra=1`)
    await llenarLimpieza(user, CORRALES[1])
    expect(cola.guardadas.size).toBe(2)
    expect(cola.guardadas.get('limpieza-1')).toEqual(conError)
    expect(cola.encolarCaptura.mock.calls.at(-1)?.[0]).toMatchObject({ areaId: ID_CORRAL[1], tareaId: ID_TAREA_R10 })
  })

  it('al tocar «Registrar otra área», el foco va al título del formulario nuevo', async () => {
    await guardarLimpieza()
    cola.guardadas.set('limpieza-1', limpieza('limpieza-1', 'enviada'))
    const user = userEvent.setup()
    montarConMarco(RUTA_TAREA)
    await user.click(await screen.findByRole('link', { name: 'Registrar otra área' }))
    await waitFor(() => expect(pasoActual()).toHaveTextContent('¿Qué limpiaste?'))
    await waitFor(() => expect(pasoActual()).toHaveFocus())
  })

  it('un borrador de otro día, retomado desde Capturar, se queda en su día y lo dice', async () => {
    await guardarLimpieza()
    cola.guardadas.set('limpieza-1', limpieza('limpieza-1', 'borrador', { tareaId: null, fecha: '2026-12-16' }))
    const user = userEvent.setup()
    montar(RUTA_NUEVA)
    expect(await screen.findByText('Seguiste donde te quedaste.')).toBeInTheDocument()
    expect(screen.getByText('del miércoles 16 de diciembre')).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'Equipo' }))
    await waitFor(() => expect(cola.guardarBorrador).toHaveBeenCalled())
    expect(cola.guardarBorrador.mock.calls.at(-1)?.[0]).toMatchObject({ id: 'limpieza-1', fecha: '2026-12-16' })
  })

  describe('si la pantalla se quedó abierta y ya es otro día', () => {
    async function otraAreaEl(dia: string) {
      vi.setSystemTime(new Date(`${dia}T18:00:00Z`))
      const user = userEvent.setup()
      await user.click(await screen.findByRole('link', { name: 'Registrar otra área' }))
      await user.click(await screen.findByRole('radio', { name: CORRALES[1] }))
      await waitFor(() => expect(cola.guardarBorrador).toHaveBeenCalled())
      return cola.guardarBorrador.mock.calls.at(-1)?.[0]
    }

    it.each([
      ['el lunes, que sí toca, va a la tarea del lunes', '2026-12-21', idTarea(CENTRO.id, 'R-10', '2026-12-21')],
      ['el sábado, que no toca, va sin tarea', '2026-12-19', null],
    ])('la otra área es de ese día: %s', async (_, dia, tareaId) => {
      await guardarLimpieza()
      cola.guardadas.set('limpieza-1', limpieza('limpieza-1', 'enviada'))
      montar(RUTA_TAREA)
      await screen.findByRole('heading', { name: 'Ya se envió' })
      expect(await otraAreaEl(dia)).toMatchObject({ fecha: dia, tareaId })
    })

    it('desde una limpieza sin tarea, el viernes va a la tarea del viernes', async () => {
      vi.setSystemTime(new Date('2026-12-17T18:00:00Z'))
      await guardarLimpieza()
      const user = userEvent.setup()
      montar(RUTA_NUEVA)
      await llenarLimpieza(user, CORRALES[0])
      cola.guardarBorrador.mockClear()
      expect(await otraAreaEl(HOY)).toMatchObject({ fecha: HOY, tareaId: ID_TAREA_R10 })
    })

    it('a las 00:00 una captura empezada no cambia de día', async () => {
      vi.setSystemTime(new Date('2026-12-18T18:00:00Z'))
      await guardarLimpieza()
      const user = userEvent.setup()
      montar(RUTA_NUEVA)
      await user.click(await screen.findByRole('radio', { name: CORRALES[0] }))
      vi.setSystemTime(new Date('2026-12-19T18:00:00Z'))
      // Llega el catálogo nuevo y la página se vuelve a dibujar.
      await db.areas.update(ID_CORRAL[2], { nombre: 'Corral Ejemplo D' })
      await user.click(await screen.findByRole('radio', { name: 'Corral Ejemplo D' }))
      await waitFor(() => expect(cola.guardarBorrador.mock.calls.at(-1)?.[0].areaId).toBe(ID_CORRAL[2]))
      expect(cola.guardarBorrador.mock.calls.at(-1)?.[0]).toMatchObject({ fecha: HOY })
    })
  })

  it('una rutina sin área que elegir no ofrece otra, y «otra» en la dirección no hace nada', async () => {
    await guardarLimpieza()
    const id = idTarea(CENTRO.id, 'R-19', HOY)
    cola.guardadas.set(id, limpieza(id, 'enviada', { tareaId: id, plantillaId: 't-R-19', plantillaCodigo: 'R-19', areaId: null, datos: {} }))
    montar(`/centros/capturar/${id}?otra=1`)
    expect(await screen.findByRole('heading', { name: 'Ya se envió' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Registrar otra área' })).not.toBeInTheDocument()
    expect(amarillos()).toHaveLength(1)
  })
})

describe('Movimientos de parvada', () => {
  const DESTINO = 'p0000000-0000-4000-8000-000000000002'
  const CERRADA = 'p0000000-0000-4000-8000-000000000003'
  const R07 = '/centros/capturar/nueva/R-07'

  async function guardarMovimientos({ soloUna = false } = {}) {
    await guardarCatalogo()
    const parvada = (await db.parvadas.get(PARVADA))!
    if (!soloUna) {
      await db.parvadas.bulkPut([
        { ...parvada, id: DESTINO, codigo: 'REP-DEMO-02' },
        { ...parvada, id: CERRADA, codigo: 'REP-DEMO-03', activa: false },
      ])
    }
    await db.plantillas.put(aFila(plantilla('R-07')))
    const aves = { mortalidad_hembras_acumulada: 0, mortalidad_machos_acumulada: 0, salidas_acumuladas: 0, ultima_bitacora: null }
    await db.operacion.put({
      ...operacionVacia(CENTRO.id),
      sincronizadoEn: '2026-12-18T12:00:00.000Z',
      aves: [{ ...aves, parvada_id: PARVADA, hembras_actuales: 498, machos_actuales: 50 }],
    })
  }

  const elegir = (user: ReturnType<typeof userEvent.setup>, nombre: string | RegExp) => user.click(screen.getByRole('radio', { name: nombre }))
  const opcionesDe = (grupo: RegExp) =>
    within(screen.getByRole('group', { name: grupo })).getAllByRole('radio').map((r) => (r as HTMLInputElement).value)

  it('en juntar, la lista de destino no trae la parvada de origen ni las cerradas', async () => {
    await guardarMovimientos()
    const user = userEvent.setup()
    montar(R07)
    await user.click(await screen.findByRole('radio', { name: /REP-DEMO-01/ }))
    await elegir(user, 'Juntar con otra parvada')
    expect(opcionesDe(/Parvada que las recibe/)).toEqual([DESTINO])
    await user.click(within(screen.getByRole('group', { name: /Parvada que las recibe/ })).getByRole('radio'))

    // Si después la de origen pasa a ser esa misma, el destino se vuelve a preguntar.
    await user.click(within(screen.getByRole('group', { name: /^Parvada$/ })).getByRole('radio', { name: /REP-DEMO-02/ }))
    expect(opcionesDe(/Parvada que las recibe/)).toEqual([PARVADA])
    await waitFor(() => expect(cola.guardarBorrador.mock.calls.at(-1)?.[0]).toMatchObject({ parvadaId: DESTINO }))
    expect(cola.guardarBorrador.mock.calls.at(-1)?.[0].datos).not.toHaveProperty('parvada_destino')
  })

  it('un borrador de una parvada que se cerró mientras tanto la conserva elegida, y dice que está cerrada', async () => {
    await guardarMovimientos()
    const ID = 'e0000000-0000-4000-8000-000000000009'
    cola.guardadas.set(ID, {
      id: ID, tareaId: null, centroId: CENTRO.id, plantillaId: 't-R-07', plantillaVersion: 2, plantillaCodigo: 'R-07', fecha: HOY,
      areaId: null, parvadaId: CERRADA, datos: { parvada: CERRADA }, camposActualizadosEn: {}, fotoIds: [], capturadoEn: '2026-12-18T15:00:00.000Z',
      estado: 'borrador', intentos: 0,
    })
    montar(`/centros/capturas/${ID}`)
    const elegida = await screen.findByRole('radio', { name: /REP-DEMO-03/ })
    expect(elegida).toBeChecked()
    expect(elegida).toHaveAccessibleName(/Cerrada/)
  })

  it('si no hay otra parvada activa, lo dice', async () => {
    await guardarMovimientos({ soloUna: true })
    const user = userEvent.setup()
    montar(R07)
    await user.click(await screen.findByRole('radio', { name: /REP-DEMO-01/ }))
    await elegir(user, 'Juntar con otra parvada')
    expect(screen.getByText('No hay otra parvada activa en tu centro.')).toBeInTheDocument()
  })

  it('salida a otro centro ofrece los demás centros y no el propio', async () => {
    await guardarMovimientos()
    const catalogo = await leerCatalogo(CENTRO.id)
    const OTRO = { id: 'c0000000-0000-4000-8000-000000000002', codigo: 'CDMX', nombre: 'CIIDENNA Ejemplo' }
    await db.operacion.update(CENTRO.id, { centrosRed: [CENTRO, OTRO] })
    const user = userEvent.setup()
    render(
      <SesionContexto.Provider value={sesion()}>
        <FormularioCaptura
          fila={aFila(plantilla('R-07'))}
          centro={CENTRO}
          catalogo={catalogo}
          tareaId={null}
          fecha={HOY}
          lugar={{ areaId: null, parvadaId: null }}
          textoLugar={null}
          volverA="/centros/capturar"
          volverTexto="Volver"
          valoresIniciales={{ parvada: PARVADA, tipo: 'salida_centro', de_corral: AREA_REPRO }}
        />
      </SesionContexto.Provider>,
    )
    await screen.findByRole('radio', { name: 'Salida a otro centro' })
    await siguiente(user)
    await escribir(user, 'Hembras', '10')
    await escribir(user, 'Machos', '0')
    await siguiente(user)
    // La lista de centros se lee del celular.
    await waitFor(() => expect(opcionesDe(/Centro al que van/)).toEqual([OTRO.id]))
    await elegir(user, 'CIIDENNA Ejemplo')
    await waitFor(() => expect(cola.guardarBorrador.mock.calls.at(-1)?.[0].datos).toMatchObject({ centro_destino: OTRO.id, aves: 10 }))
  })

  it('al elegir la parvada se llena «De corral» con el suyo, sin cambiar el que puso la persona', async () => {
    const OTRO_CORRAL = 'a0000000-0000-4000-8000-0000000000f2'
    const MIO = 'a0000000-0000-4000-8000-0000000000f3'
    await guardarMovimientos()
    const area = (await db.areas.get(AREA_REPRO))!
    await db.areas.bulkPut([{ ...area, id: OTRO_CORRAL, nombre: 'Corral Dos' }, { ...area, id: MIO, nombre: 'Corral Tres' }])
    await db.parvadas.update(DESTINO, { area_id: OTRO_CORRAL })
    const ultimos = () => cola.guardarBorrador.mock.calls.at(-1)?.[0].datos
    const user = userEvent.setup()
    montar(R07)
    await screen.findByRole('radio', { name: /^REP-DEMO-01/ })
    await elegir(user, /^REP-DEMO-01/)
    await elegir(user, /^Descarte/)
    await waitFor(() => expect(ultimos()).toMatchObject({ parvada: PARVADA, de_corral: AREA_REPRO }))
    // Cambia la parvada: el corral la sigue.
    await elegir(user, /^REP-DEMO-02/)
    await waitFor(() => expect(ultimos()).toMatchObject({ parvada: DESTINO, de_corral: OTRO_CORRAL }))
    // La persona pone otro: ya no se toca.
    await elegir(user, 'Corral Tres')
    await elegir(user, /^REP-DEMO-01/)
    await waitFor(() => expect(ultimos()).toMatchObject({ parvada: PARVADA, de_corral: MIO }))
  })

  it.each([
    ['separar', true],
    ['juntar', true],
    ['salida_cliente', true],
    ['salida_centro', true],
    ['descarte', false],
    ['conteo', false],
    ['entrada', false],
  ])('%s: ofrece «Todas» con las aves de hoy (%s), sin llenarlo solo', async (tipo, ofrece) => {
    await guardarMovimientos()
    const user = userEvent.setup()
    montar(`${R07}?v.parvada=${PARVADA}&v.tipo=${tipo}&v.de_corral=${AREA_REPRO}&v.a_corral=${AREA_REPRO}&v.parvada_destino=${DESTINO}`)
    await screen.findByRole('radio', { name: 'Separar aves en otra parvada' })
    await siguiente(user)
    expect(await screen.findByLabelText('Hembras')).toHaveValue('')
    expect(screen.getByLabelText('Machos')).toHaveValue('')
    if (!ofrece) {
      expect(screen.queryByRole('button', { name: /^Tod[ao]s/ })).not.toBeInTheDocument()
      return
    }
    await user.click(await screen.findByRole('button', { name: /^Todas: 498/ }))
    await user.click(screen.getByRole('button', { name: /^Todos: 50/ }))
    expect(screen.getByLabelText('Hembras')).toHaveValue('498')
    expect(screen.getByLabelText('Machos')).toHaveValue('50')
    expect(screen.getByText('548 aves')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Tod[ao]s/ })).not.toBeInTheDocument()
  })

  it('el conteo dice qué contar antes de los números; los demás movimientos no', async () => {
    const AYUDA = 'Primero saca las muertas del día. Luego cuenta solo las vivas.'
    await guardarMovimientos()
    const user = userEvent.setup()
    montar(`${R07}?v.parvada=${PARVADA}&v.tipo=conteo`)
    await screen.findByRole('radio', { name: 'Conteo de aves' })
    await siguiente(user)
    const ayuda = await screen.findByText(AYUDA)
    expect(ayuda.compareDocumentPosition(screen.getByLabelText('Hembras'))).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    await user.click(screen.getByRole('button', { name: /Atrás/ }))
    await elegir(user, 'Entrada o reposición')
    await siguiente(user)
    expect(await screen.findByLabelText('Hembras')).toBeInTheDocument()
    expect(screen.queryByText(AYUDA)).not.toBeInTheDocument()
  })

  it('antes de enviar dice parvada, tipo y destino, y el aviso distingue hembras de machos', async () => {
    await guardarMovimientos()
    const user = userEvent.setup()
    montar(`${R07}?v.parvada=${PARVADA}&v.tipo=juntar&v.de_corral=${AREA_REPRO}&v.parvada_destino=${DESTINO}`)
    await screen.findByRole('radio', { name: 'Juntar con otra parvada' })
    await siguiente(user)
    await screen.findByRole('button', { name: /^Todas: 498/ })
    await escribir(user, 'Hembras', '499')
    await escribir(user, 'Machos', '51')
    expect(screen.getByText('La app calcula 498 hembras. Si contaste bien, sigue; después registra un conteo.')).toBeInTheDocument()
    await siguiente(user)
    expect(await screen.findByRole('heading', { name: /Revisa y envía/ })).toBeInTheDocument()
    const dato = (etiqueta: string) => screen.getByText(etiqueta, { selector: 'dt' }).nextElementSibling
    expect(dato('Parvada')).toHaveTextContent('REP-DEMO-01')
    expect(dato('Tipo de movimiento')).toHaveTextContent('Juntar con otra parvada')
    expect(dato('Parvada que las recibe')).toHaveTextContent('REP-DEMO-02')
    expect(screen.getByText(/La app calcula 498 hembras/)).toBeInTheDocument()
    expect(screen.getByText(/La app calcula 50 machos/)).toBeInTheDocument()
  })

  it('el código de la parvada nueva es de un renglón, y el conteo no pregunta «¿Por qué?»', async () => {
    await guardarMovimientos()
    const user = userEvent.setup()
    montar(`${R07}?v.parvada=${PARVADA}&v.tipo=separar`)
    expect((await screen.findByLabelText(/Código de la parvada nueva/)).tagName).toBe('INPUT')
    await elegir(user, 'Conteo de aves')
    await siguiente(user)
    await escribir(user, 'Hembras', '490')
    await escribir(user, 'Machos', '50')
    await siguiente(user)
    expect(await screen.findByRole('heading', { name: /¿Algo que anotar\?/ })).toBeInTheDocument()
  })

  it('la salida de un vehículo guardada a medias se retoma en el regreso', async () => {
    await guardarCatalogo()
    await db.plantillas.put(aFila(plantilla('R-14'), { centros: [CENTRO.codigo] }))
    const ID = 'e0000000-0000-4000-8000-000000000014'
    const datos = { vehiculo: 'Camioneta prueba', chofer: 'Persona Prueba', km_inicial: 100, combustible: '4', destino: 'Centro Ejemplo', foto_odometro: 'f1' }
    cola.guardadas.set(ID, {
      id: ID, tareaId: null, centroId: CENTRO.id, plantillaId: 't-R-14', plantillaVersion: 1, plantillaCodigo: 'R-14', fecha: HOY,
      areaId: null, parvadaId: null, datos, camposActualizadosEn: {}, fotoIds: ['f1'], capturadoEn: '2026-12-18T15:00:00.000Z', estado: 'borrador', intentos: 0,
    })
    montar(`/centros/capturas/${ID}`)
    expect(await screen.findByRole('heading', { name: /Regreso/ })).toBeInTheDocument()
    expect(screen.getByLabelText(/^Kilometraje final/)).toHaveValue('')
  })

  describe('corregir una separación que el servidor rechazó', () => {
    const SEPARACION = 'e0000000-0000-4000-8000-000000000001'

    async function abrirMovimiento(datos: Record<string, unknown> = {}, estado: CapturaLocal['estado'] = 'error') {
      await guardarMovimientos()
      const completos = { parvada: PARVADA, tipo: 'separar', de_corral: AREA_REPRO, a_corral: AREA_REPRO, codigo_nuevo: 'REP-DEMO-04', hembras: 60, machos: 5, aves: 65, ...datos }
      cola.guardadas.set(SEPARACION, {
        id: SEPARACION,
        tareaId: null,
        centroId: CENTRO.id,
        plantillaId: 't-R-07',
        plantillaVersion: 2,
        plantillaCodigo: 'R-07',
        fecha: HOY,
        areaId: null,
        parvadaId: PARVADA,
        datos: completos,
        camposActualizadosEn: Object.fromEntries(Object.keys(completos).map((k) => [k, `${HOY}T17:00:00.000Z`])),
        fotoIds: [],
        capturadoEn: `${HOY}T17:00:00.000Z`,
        estado,
        intentos: 1,
        ultimoError: estado === 'error' ? 'El servidor no aceptó un dato de esta captura.' : undefined,
      })
      const user = userEvent.setup()
      montar(`/centros/capturas/${SEPARACION}`)
      await screen.findByRole('heading', { level: 2, name: /^Paso \d+ de \d+:/ })
      for (let atras = screen.queryByRole('button', { name: /Atrás/ }); atras; atras = screen.queryByRole('button', { name: /Atrás/ })) await user.click(atras)
      return user
    }

    it.each(['error', 'borrador'] as const)('en «%s», con capturas que dependen de ella, no se puede cambiar el tipo ni la parvada', async (estado) => {
      cola.dependientes = [{ id: 'bitacora-nueva' }]
      const user = await abrirMovimiento({}, estado)
      expect(screen.queryByRole('radio', { name: 'Conteo de aves' })).not.toBeInTheDocument()
      expect(screen.queryByRole('radio', { name: /REP-DEMO-02/ })).not.toBeInTheDocument()
      expect(screen.getByText('Separar aves en otra parvada')).toBeInTheDocument()
      expect(screen.getByText('REP-DEMO-01')).toBeInTheDocument()
      expect(screen.getAllByText('Ya no se puede cambiar: en este celular hay capturas de la parvada nueva.')).toHaveLength(2)

      // Lo demás sí se corrige, y lo fijo viaja igual.
      await siguiente(user)
      await escribir(user, 'Hembras', '50')
      await waitFor(() =>
        expect(cola.guardarBorrador.mock.calls.at(-1)?.[0]).toMatchObject({ id: SEPARACION, parvadaId: PARVADA, datos: { parvada: PARVADA, tipo: 'separar', hembras: 50, machos: 5 } }),
      )
    })

    it('sin capturas que dependan de ella, sí se pueden cambiar', async () => {
      const user = await abrirMovimiento()
      expect(screen.getByRole('radio', { name: 'Separar aves en otra parvada' })).toBeChecked()
      expect(screen.getByRole('radio', { name: 'Conteo de aves' })).toBeEnabled()
      const lista = within(screen.getByRole('group', { name: /^Parvada$/ }))
      await user.click(lista.getByRole('radio', { name: /REP-DEMO-02/ }))
      await waitFor(() => expect(cola.guardarBorrador.mock.calls.at(-1)?.[0]).toMatchObject({ parvadaId: DESTINO }))
    })
  })

  describe('la hora de un movimiento que se corrige antes de llegar al servidor', () => {
    const DESCARTE = 'e0000000-0000-4000-8000-000000000002'
    const CAPTURADO = `${HOY}T15:00:00.000Z`
    const AHORA = `${HOY}T18:00:00.000Z`

    it.each<[string, Partial<CapturaLocal>, string]>([
      ['lo rechazó el servidor: conserva la hora en que se capturó', { estado: 'error', ultimoIntento: CAPTURADO }, CAPTURADO],
      ['se empezó a corregir y quedó como borrador: también', { estado: 'borrador', ultimoIntento: CAPTURADO }, CAPTURADO],
      ['un borrador que nunca se envió: la hora en que se termina', { estado: 'borrador' }, AHORA],
      [
        'el servidor ya la tenía: la hora de la corrección',
        { estado: 'error', ultimoIntento: CAPTURADO, enviadaEn: CAPTURADO, resultado: { id: DESCARTE, resultado: 'creada', conflictos: 0 } },
        AHORA,
      ],
    ])('%s', async (_nombre, cambios, esperada) => {
      await guardarMovimientos()
      const datos = { parvada: PARVADA, tipo: 'descarte', de_corral: AREA_REPRO, hembras: 5, machos: 0, aves: 5 }
      cola.guardadas.set(DESCARTE, {
        id: DESCARTE, tareaId: null, centroId: CENTRO.id, plantillaId: 't-R-07', plantillaVersion: 2, plantillaCodigo: 'R-07', fecha: HOY,
        areaId: null, parvadaId: PARVADA, datos, camposActualizadosEn: Object.fromEntries(Object.keys(datos).map((k) => [k, CAPTURADO])),
        fotoIds: [], capturadoEn: CAPTURADO, estado: 'error', intentos: 1, ...cambios,
      })
      const user = userEvent.setup()
      montar(`/centros/capturas/${DESCARTE}`)
      await user.click(await screen.findByRole('button', { name: /^Enviar/ }))
      await waitFor(() => expect(cola.encolarCaptura).toHaveBeenCalledTimes(1))
      expect(cola.encolarCaptura.mock.calls[0]?.[0]).toMatchObject({ id: DESCARTE, capturadoEn: esperada })
    })

    it.each(['conteo', 'salida'])('en la bodega también: un movimiento de «%s» rechazado y corregido otro día conserva su hora y su día', async (tipo) => {
      await guardarMovimientos()
      await db.plantillas.put(aFila(plantilla('R-08')))
      const ANTES = '2026-12-15T15:00:00.000Z'
      const datos = { producto: 'Maíz', tipo_movimiento: tipo, cantidad: 80, unidad: 'kg', cantidad_kg: 80 }
      cola.guardadas.set(DESCARTE, {
        id: DESCARTE, tareaId: null, centroId: CENTRO.id, plantillaId: 't-R-08', plantillaVersion: 2, plantillaCodigo: 'R-08', fecha: '2026-12-15',
        areaId: null, parvadaId: null, datos, camposActualizadosEn: Object.fromEntries(Object.keys(datos).map((k) => [k, ANTES])),
        fotoIds: [], capturadoEn: ANTES, estado: 'error', intentos: 1, ultimoIntento: ANTES,
      })
      const user = userEvent.setup()
      montar(`/centros/capturas/${DESCARTE}`)
      await user.click(await screen.findByRole('button', { name: /^Enviar/ }))
      await waitFor(() => expect(cola.encolarCaptura).toHaveBeenCalledTimes(1))
      expect(cola.encolarCaptura.mock.calls[0]?.[0]).toMatchObject({ id: DESCARTE, fecha: '2026-12-15', capturadoEn: ANTES })
    })
  })

  describe('un borrador de otro día que nunca se envió', () => {
    const ID = 'e0000000-0000-4000-8000-000000000003'
    it.each([
      ['un conteo cuenta desde que se termina', { tipo: 'conteo', hembras: 491, machos: 0, aves: 491 }, HOY],
      ['un cierre también', { tipo: 'cierre', motivo: 'Salieron todas' }, HOY],
      ['un descarte se queda en su día, y lo dice', { tipo: 'descarte', de_corral: AREA_REPRO, hembras: 5, machos: 0, aves: 5 }, '2026-12-08'],
    ])('%s', async (_nombre, propios, fecha) => {
      await guardarMovimientos()
      const datos = { parvada: PARVADA, ...propios }
      cola.guardadas.set(ID, {
        id: ID, tareaId: null, centroId: CENTRO.id, plantillaId: 't-R-07', plantillaVersion: 2, plantillaCodigo: 'R-07', fecha: '2026-12-08', areaId: null, parvadaId: PARVADA,
        datos, camposActualizadosEn: { tipo: '2026-12-08T15:00:00.000Z' }, fotoIds: [], capturadoEn: '2026-12-08T15:00:00.000Z', estado: 'borrador', intentos: 0,
      })
      const user = userEvent.setup()
      montar(`${R07}?v.parvada=${PARVADA}&v.tipo=${propios.tipo}`)
      expect(await screen.findByText('Seguiste donde te quedaste.')).toBeInTheDocument()
      expect(screen.queryAllByText(/del martes 8 de diciembre/)).toHaveLength(fecha === HOY ? 0 : 1)
      await user.click(await screen.findByRole('button', { name: /^Enviar/ }))
      await waitFor(() => expect(cola.encolarCaptura).toHaveBeenCalledTimes(1))
      expect(cola.encolarCaptura.mock.calls[0]?.[0]).toMatchObject({ id: ID, fecha })
    })
  })

  it('una fecha del movimiento que todavía no llega no deja avanzar y dice qué hacer', async () => {
    await guardarMovimientos()
    const user = userEvent.setup()
    montar(`${R07}?v.parvada=${PARVADA}&v.tipo=conteo&v.fecha_movimiento=2026-12-19`)
    await screen.findByRole('radio', { name: 'Conteo de aves' })
    await siguiente(user)
    expect(screen.getByText(/El movimiento no puede tener una fecha posterior a la de esta captura/)).toBeInTheDocument()
    expect(pasoActual()).toHaveTextContent('¿Qué movimiento fue?')
  })

  it('la salida de aves pregunta a dónde van; la de un vehículo conserva su título', () => {
    const titulos = (codigo: string) => [...new Set(plantilla(codigo).campos.map((c) => preguntaPaso(c.paso ?? '')))]
    expect(titulos('R-07')).toContain('¿A dónde van?')
    expect(titulos('R-14')).toContain('Salida')
    expect(titulos('R-14')).not.toContain('¿A dónde van?')
  })

  it('en el cierre el motivo es obligatorio y en el conteo dice que es opcional', async () => {
    await guardarMovimientos()
    const user = userEvent.setup()
    montar(`${R07}?v.parvada=${PARVADA}&v.tipo=cierre`)
    await screen.findByRole('radio', { name: 'Cerrar la parvada' })
    await siguiente(user)
    expect(screen.getByLabelText('Motivo')).toBeInTheDocument()
    await siguiente(user)
    expect(screen.getByRole('alert')).toHaveTextContent('Escribe «Motivo».')
  })
})

describe('Producto de la bodega', () => {
  const R08 = '/centros/capturar/nueva/R-08?v.tipo_movimiento=consumo'
  // Productos y cantidades INVENTADOS.
  const insumo = (id: string, nombre: string, extra: Partial<Insumo> = {}): Insumo => ({ id, nombre, categoria: 'ingrediente', unidad_base: 'kg', unidad_habitual: null, activo: true, ...extra })
  const INSUMOS = [
    insumo('i-cajas', 'Cajas', { categoria: 'empaque', unidad_base: 'piezas' }),
    insumo('i-maiz', 'Maíz', { unidad_habitual: 'bulto_50' }),
    insumo('i-paja', 'Paja', { categoria: 'otro', unidad_habitual: 'bulto_40' }),
    insumo('i-viejo', 'Producto Retirado', { activo: false }),
  ]
  const NOMBRES: InsumoNombre[] = [{ id: 'n1', nombre: 'Grano Prueba', clave: 'grano prueba', insumo_id: 'i-maiz', activo: true }]

  async function guardarBodega({ insumos = INSUMOS, version = 2 } = {}) {
    await guardarCatalogo()
    const r08 = plantilla('R-08')
    expect(r08.version).toBe(2)
    await db.plantillas.put(aFila(r08))
    if (version === 1) {
      // Como la versión 1: el producto es texto libre y no hay costales de 40 y 50.
      const campos = r08.campos.map((c) => (c.id === 'producto' ? { ...c, catalogo: undefined } : c.id === 'unidad' ? { ...c, opciones: c.opciones!.filter((o) => ['bulto_20', 'bulto_25', 'kg', 'piezas'].includes(o.valor)) } : c))
      await db.plantillas.put(aFila(r08, { version: 1, campos: campos as unknown as PlantillaRutinaFila['campos'] }))
    }
    await db.operacion.put({
      ...operacionVacia(CENTRO.id),
      sincronizadoEn: '2026-12-18T12:00:00.000Z',
      insumos,
      insumosNombres: NOMBRES,
      existencias: [{ producto_clave: 'paja', producto: 'Paja', unidad_base: 'kg', categoria: 'otro', existencia: 100, ultimo_conteo_fecha: null, ultimo_movimiento_fecha: null }],
    })
  }
  const producto = () => within(screen.getByRole('group', { name: 'Producto' }))
  const radio = (nombre: string | RegExp) => screen.getByRole('radio', { name: nombre })
  const guardado = () => cola.guardarBorrador.mock.calls.at(-1)?.[0].datos
  const unidades = () => within(screen.getByRole('group', { name: 'Unidad' })).getAllByRole('radio').map((r) => (r as HTMLInputElement).value)

  it('al elegirlo se pone su unidad habitual, y las dos cosas se guardan; la que elige la persona no se le cambia', async () => {
    await guardarBodega()
    const user = userEvent.setup()
    montar(R08)
    await screen.findByRole('group', { name: 'Producto' })
    // Primero los que ya se mueven en el centro; los retirados no salen.
    expect(producto().getAllByRole('radio').map((r) => (r as HTMLInputElement).value)).toEqual(['i-paja', 'i-cajas', 'i-maiz', 'otro'])
    await user.click(radio('Paja'))
    await waitFor(() => expect(guardado()).toMatchObject({ producto: 'Paja', unidad: 'bulto_40', tipo_movimiento: 'consumo' }))
    expect(cola.guardarBorrador.mock.calls.at(-1)?.[0].camposActualizadosEn).toMatchObject({ producto: expect.any(String), unidad: expect.any(String) })
    await siguiente(user)
    expect(unidades()).toEqual(['bulto_20', 'bulto_25', 'bulto_40', 'bulto_50', 'kg'])
    await escribir(user, 'Cantidad', '3')
    expect(screen.getByText('120 kg')).toBeInTheDocument()
    // Se compara con la existencia del producto reconocido.
    expect(screen.getByText(/la existencia queda negativa/)).toBeInTheDocument()

    await user.click(radio('Kilos'))
    await user.click(screen.getByRole('button', { name: /Atrás/ }))
    await user.click(radio('Paja'))
    await waitFor(() => expect(guardado()).toMatchObject({ producto: 'Paja', unidad: 'kg' }))
    await user.click(radio('Maíz'))
    await waitFor(() => expect(guardado()).toMatchObject({ producto: 'Maíz', unidad: 'kg' }))
    // En piezas no hay kilos: esa unidad ya no va.
    await user.click(radio('Cajas'))
    await waitFor(() => expect(guardado()).toMatchObject({ producto: 'Cajas' }))
    expect(guardado()).not.toHaveProperty('unidad')
    // La que puso la app sí cambia con el producto.
    await user.click(radio('Paja'))
    await user.click(radio('Maíz'))
    await waitFor(() => expect(guardado()).toMatchObject({ producto: 'Maíz', unidad: 'bulto_50' }))
  })

  it('no sugiere la cantidad de ayer: era de otro producto', async () => {
    cola.ayer = { tipo_movimiento: 'consumo', producto: 'Maíz', unidad: 'kg', cantidad: 800 }
    await guardarBodega()
    const user = userEvent.setup()
    montar(R08)
    await screen.findByRole('group', { name: 'Producto' })
    await user.click(radio('Paja'))
    await siguiente(user)
    expect(screen.getByLabelText('Cantidad')).toBeInTheDocument()
    expect(screen.queryByText(/^Ayer/)).not.toBeInTheDocument()
  })

  it('se encuentra buscando, también por otro de sus nombres, y con el teclado', async () => {
    await guardarBodega()
    const user = userEvent.setup()
    montar(R08)
    await user.type(await screen.findByRole('searchbox', { name: /Buscar en la lista/ }), 'grano{Enter}')
    expect(pasoActual()).toHaveTextContent('¿Qué movimiento fue?')
    expect(producto().getAllByRole('radio')).toHaveLength(2)
    await user.tab()
    await user.keyboard(' ')
    expect(radio('Maíz')).toBeChecked()
    expect(radio('Maíz')).toHaveFocus()
  })

  it('«Otro»: lo escrito que es de la lista se guarda con su nombre; lo demás se guarda y avisa', async () => {
    await guardarBodega()
    const user = userEvent.setup()
    montar(R08)
    await screen.findByRole('group', { name: 'Producto' })
    await user.click(radio(/^Otro/))
    await siguiente(user)
    // Vacío no avanza y el foco va al cuadro.
    const nombre = screen.getByLabelText('Nombre del producto')
    expect(nombre).toHaveFocus()
    await user.type(nombre, 'MAIZ')
    expect(nombre).toHaveValue('MAIZ')
    expect(screen.getByRole('status')).toHaveTextContent('Sí está en la lista: se guarda como «Maíz».')
    await waitFor(() => expect(guardado()).toMatchObject({ producto: 'Maíz', unidad: 'bulto_50' }))
    await escribir(user, 'Nombre del producto', 'Producto Prueba')
    expect(screen.getByText('No está en la lista: no contará para los días de alimento hasta que Compras lo ligue.')).toBeInTheDocument()
    await waitFor(() => expect(guardado()).toMatchObject({ producto: 'Producto Prueba' }))
    expect(guardado()).not.toHaveProperty('unidad')
    await siguiente(user)
    expect(unidades()).toHaveLength(8)
    await user.click(screen.getByRole('button', { name: /Atrás/ }))
    expect(radio(/^Otro/)).toBeChecked()
    expect(screen.getByLabelText('Nombre del producto')).toHaveValue('Producto Prueba')
  })

  it.each([
    ['con la versión 1 de la rutina', { version: 1 }],
    ['sin el catálogo en el celular', { insumos: [] }],
  ])('%s, el producto se escribe', async (_caso, opciones) => {
    await guardarBodega(opciones)
    const user = userEvent.setup()
    montar(R08)
    await user.type(await screen.findByRole('textbox', { name: /^Producto/ }), 'MAIZ')
    expect(screen.queryByRole('radio', { name: 'Maíz' })).not.toBeInTheDocument()
    await waitFor(() => expect(guardado()).toEqual({ producto: 'MAIZ', tipo_movimiento: 'consumo' }))
    await siguiente(user)
    expect(unidades()).toContain('piezas')
  })
})

describe('Lo que la app ya sabe al firmar el informe', () => {
  const CORTE = '2026-12-19'
  const ID = idTarea(CENTRO.id, 'R-21', CORTE)
  const HASTA = '2026-12-19T15:00:00.123456+00:00'
  const guardada = () => cola.guardadas.get(ID)

  async function montarFirma(valoresApp?: ValoresCaptura, fila = aFila(plantilla('R-21'))) {
    vi.setSystemTime(new Date('2026-12-19T16:00:00Z'))
    await guardarCatalogo()
    await db.plantillas.put(fila)
    render(
      <SesionContexto.Provider value={sesion()}>
        <MemoryRouter>
          <FormularioCaptura
            fila={fila}
            centro={CENTRO}
            catalogo={await leerCatalogo(CENTRO.id)}
            tareaId={ID}
            fecha={CORTE}
            lugar={{ areaId: null, parvadaId: null }}
            textoLugar={null}
            volverA="/centros/hoy"
            volverTexto="Volver a Hoy"
            valoresApp={valoresApp}
          />
        </MemoryRouter>
      </SesionContexto.Provider>,
    )
    await screen.findByRole('button', { name: /Siguiente/ })
  }

  const opcion = (pregunta: RegExp, cual: string) => within(screen.getByRole('group', { name: pregunta })).getByRole('radio', { name: cual })

  async function firmarYEnviar(user: ReturnType<typeof userEvent.setup>) {
    await user.click(opcion(/Reviso y firmo/, 'Sí'))
    await siguiente(user)
    await user.click(screen.getByRole('button', { name: 'Enviar informe' }))
    await waitFor(() => expect(cola.encolarCaptura).toHaveBeenCalledTimes(1))
  }

  it('no se pregunta y se guarda con su hora; el motivo sí se pide', async () => {
    const user = userEvent.setup()
    await montarFirma({ faltaron_rutinas: 'si', rutinas_faltantes: 2, datos_hasta: HASTA })
    expect(screen.queryByText(/¿Faltaron rutinas/)).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/¿Cuántas rutinas faltaron/)).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/Datos hasta/)).not.toBeInTheDocument()
    await siguiente(user)
    await user.type(screen.getByLabelText(/Motivo de las rutinas faltantes/), 'Se fue la luz')
    await firmarYEnviar(user)
    expect(guardada()).toMatchObject({
      id: ID,
      fecha: CORTE,
      datos: { faltaron_rutinas: 'si', rutinas_faltantes: 2, datos_hasta: HASTA, motivo_faltantes: 'Se fue la luz', firma: true },
      camposActualizadosEn: { faltaron_rutinas: expect.any(String), rutinas_faltantes: expect.any(String), datos_hasta: expect.any(String) },
    })
  })

  const borrador = (datos: Record<string, unknown>): CapturaLocal => ({
    id: ID, tareaId: ID, centroId: CENTRO.id, plantillaId: 't-R-21', plantillaVersion: 2, plantillaCodigo: 'R-21', fecha: CORTE, areaId: null, parvadaId: null,
    datos, camposActualizadosEn: Object.fromEntries(Object.keys(datos).map((k) => [k, '2026-12-19T14:00:00.000Z'])), fotoIds: [],
    capturadoEn: '2026-12-19T14:00:00.000Z', estado: 'borrador', intentos: 0,
  })

  it('manda sobre lo que decía el borrador, con la hora de ahora', async () => {
    const user = userEvent.setup()
    cola.guardadas.set(ID, borrador({ faltaron_rutinas: 'si', rutinas_faltantes: 3 }))
    await montarFirma({ faltaron_rutinas: 'si', rutinas_faltantes: 1, datos_hasta: HASTA })
    await user.type(screen.getByLabelText(/Motivo de las rutinas faltantes/), 'Se fue la luz')
    await firmarYEnviar(user)
    expect(guardada()?.datos).toMatchObject({ rutinas_faltantes: 1 })
    expect(guardada()!.camposActualizadosEn.rutinas_faltantes! > '2026-12-19T15:00').toBe(true)
  })

  it('si ya no falta ninguna, el motivo y el número del borrador no viajan', async () => {
    const user = userEvent.setup()
    cola.guardadas.set(ID, borrador({ comentario: 'Semana tranquila', faltaron_rutinas: 'si', rutinas_faltantes: 3 }))
    await montarFirma({ faltaron_rutinas: 'no', datos_hasta: HASTA })
    await user.click(await screen.findByRole('radio', { name: 'Sí' }))
    await siguiente(user)
    await user.click(screen.getByRole('button', { name: 'Enviar informe' }))
    await waitFor(() => expect(cola.encolarCaptura).toHaveBeenCalledTimes(1))
    expect(guardada()?.datos).toEqual({ comentario: 'Semana tranquila', faltaron_rutinas: 'no', datos_hasta: HASTA, firma: true })
  })

  it('si la app no lo sabe, lo pregunta y no se esconde al contestar', async () => {
    const user = userEvent.setup()
    await montarFirma()
    await user.click(opcion(/¿Faltaron rutinas/, 'Sí'))
    await user.type(screen.getByRole('textbox', { name: /¿Cuántas rutinas faltaron/ }), '12')
    expect(opcion(/¿Faltaron rutinas/, 'Sí')).toBeChecked()
    expect(screen.getByRole('textbox', { name: /¿Cuántas rutinas faltaron/ })).toHaveValue('12')
    expect(screen.getByLabelText(/Motivo de las rutinas faltantes/)).toBeInTheDocument()
  })

  it('la versión 1, que no tiene esos campos, se firma como siempre', async () => {
    const user = userEvent.setup()
    const campos = plantilla('R-21').campos.filter((c) => ['comentario', 'firma'].includes(c.id))
    await montarFirma({ faltaron_rutinas: 'no', datos_hasta: HASTA }, aFila(plantilla('R-21'), { version: 1, campos: campos as unknown as PlantillaRutinaFila['campos'] }))
    await firmarYEnviar(user)
    expect(guardada()?.datos).toEqual({ firma: true })
  })

  it('con «No» no se envía', async () => {
    const user = userEvent.setup()
    await montarFirma({ faltaron_rutinas: 'no', datos_hasta: HASTA })
    expect(screen.getByRole('heading', { name: /Comentario y firma/ })).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'No' }))
    await siguiente(user)
    expect(screen.getByText(/Para firmar, elige Sí/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Enviar informe' })).not.toBeInTheDocument()
  })
})
