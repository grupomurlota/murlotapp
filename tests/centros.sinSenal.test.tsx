import { cleanup, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState, type ReactNode } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { vi } from 'vitest'
import { PaginaCapturar } from '../src/features/centros/PaginaCapturar'
import { PaginaDetalleParvada } from '../src/features/centros/PaginaDetalleParvada'
import { PaginaHoy } from '../src/features/centros/PaginaHoy'
import { PaginaParvadas } from '../src/features/centros/PaginaParvadas'
import { PaginaPendientes } from '../src/features/centros/PaginaPendientes'
import { PaginaCajaChica } from '../src/features/centros/operacion/PaginaCajaChica'
import { PaginaFormularioParvada } from '../src/features/centros/operacion/PaginaFormularioParvada'
import type { CapturaLocal, PayloadCajaLocal } from '../src/lib/offline/db'
import { db } from '../src/lib/offline/db'
import { operacionVacia, useOperacionCentro, type AvesParvada } from '../src/lib/offline/operacion'
import { useCatalogoCentro } from '../src/lib/offline/useCatalogoCentro'
import { idTarea } from '../src/lib/routines/tareas'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import type { RolApp } from '../src/lib/supabase/roles'
import type { CentroResumen, PlantillaRutinaFila } from '../src/lib/supabase/tipos'
import { ContextoPantalla, type DatosPantalla } from '../src/lib/usePantalla'
import { crearClienteFalso } from './apoyo/clienteFalso'

/* Datos INVENTADOS (no corresponden a ningún centro, corral ni parvada real). */
const CENTRO: CentroResumen = { id: 'c0000000-0000-4000-8000-000000000001', codigo: 'VER', nombre: 'CIIDENNA Prueba', activo: true }
const MOD_REPRO = 'm0000000-0000-4000-8000-000000000001'
const MOD_CRECE = 'm0000000-0000-4000-8000-000000000002'
const MOD_INCUBA = 'm0000000-0000-4000-8000-000000000003'
const AREA_REPRO = 'a0000000-0000-4000-8000-000000000001'
const AREA_CRECE = 'a0000000-0000-4000-8000-000000000002'
const LINEA = 'l0000000-0000-4000-8000-000000000001'
const PARVADA_REPRO = 'p0000000-0000-4000-8000-000000000001'
const PARVADA_CRECE = 'p0000000-0000-4000-8000-000000000002'
const ID_TAREA_R01 = idTarea(CENTRO.id, 'R-01', '2026-12-18', PARVADA_REPRO)

function plantilla(datos: Partial<PlantillaRutinaFila> & Pick<PlantillaRutinaFila, 'codigo' | 'nombre'>): PlantillaRutinaFila {
  return {
    id: `t-${datos.codigo}`,
    version: 1,
    vigente: true,
    modulo: 'centro',
    centros: ['VER'],
    frecuencia: { tipo: 'diaria' },
    frecuencia_texto: null,
    por: 'centro',
    quien_captura: null,
    roles_captura: ['responsable_centro', 'campo'],
    campos: [],
    validaciones: [],
    foto: 'no',
    sop: null,
    indicador: null,
    fase: 1,
    ...datos,
  }
}

const PLANTILLAS: PlantillaRutinaFila[] = [
  plantilla({
    codigo: 'R-01',
    nombre: 'Bitácora diaria de reproductoras',
    modulo: 'reproductora',
    por: 'parvada',
    frecuencia: { tipo: 'diaria', momento: 'Cierre del día' },
    campos: [
      { id: 'hembras', etiqueta: 'Hembras presentes', tipo: 'entero', obligatorio: true, min: 0 },
      { id: 'agua', etiqueta: 'Agua', tipo: 'decimal', unidad: 'L' },
    ],
    foto: 'opcional',
  }),
  plantilla({
    codigo: 'R-02',
    nombre: 'Bitácora diaria de crecimiento',
    modulo: 'crecedora',
    por: 'parvada',
    frecuencia: { tipo: 'diaria', momento: 'Cierre del día' },
  }),
  plantilla({ codigo: 'R-19', nombre: 'Apertura y cierre del centro', frecuencia: { tipo: 'diaria', momento: '6:45 y 16:15' } }),
  // El viernes 18 de diciembre de 2026 (día 5) toca limpieza; el sábado, el informe semanal.
  plantilla({ codigo: 'R-10', nombre: 'Limpieza y desinfección', modulo: 'centro', por: 'area', frecuencia: { tipo: 'semanal', dias: [1, 5] } }),
  plantilla({ codigo: 'R-21', nombre: 'Informe semanal', frecuencia: { tipo: 'semanal', dias: [6] } }),
  // Por evento: van a Capturar, no a Hoy.
  plantilla({ codigo: 'R-04', nombre: 'Lote de incubación', modulo: 'incubacion', frecuencia: { tipo: 'por_evento' } }),
  plantilla({ codigo: 'R-07', nombre: 'Movimiento de parvada', modulo: 'crecedora,reproductora', frecuencia: { tipo: 'por_evento' } }),
  plantilla({
    codigo: 'R-17',
    nombre: 'Caja chica',
    modulo: 'administracion',
    frecuencia: { tipo: 'por_evento' },
    roles_captura: ['responsable_centro', 'administracion'],
  }),
  // No aplica a este centro ni a la fase del piloto.
  plantilla({ codigo: 'R-16', nombre: 'Recepción de acopio', modulo: 'acopio', centros: ['CDMX'], frecuencia: { tipo: 'por_evento' } }),
  plantilla({ codigo: 'R-13', nombre: 'Visitas y bioseguridad', frecuencia: { tipo: 'por_evento' }, fase: 3 }),
]

async function guardarCatalogo({ conTareas = true } = {}) {
  await db.centros.put(CENTRO)
  await db.modulos.bulkPut([
    { id: MOD_REPRO, centro_id: CENTRO.id, tipo: 'reproductora', activo: true },
    { id: MOD_CRECE, centro_id: CENTRO.id, tipo: 'crecedora', activo: true },
    { id: MOD_INCUBA, centro_id: CENTRO.id, tipo: 'incubacion', activo: true },
  ])
  await db.areas.bulkPut([
    { id: AREA_REPRO, centro_id: CENTRO.id, modulo_id: MOD_REPRO, nombre: 'Caseta Prueba 1', tipo_area: 'caseta', capacidad: 500, activa: true },
    { id: AREA_CRECE, centro_id: CENTRO.id, modulo_id: MOD_CRECE, nombre: 'Corral Prueba 2', tipo_area: 'corral', capacidad: 800, activa: true },
  ])
  await db.lineas.put({ id: LINEA, nombre: 'Línea Demo', color_huevo: 'café' })
  await db.planSemanal.bulkPut([
    { centro_id: CENTRO.id, dia_semana: 5, actividad: 'limpieza de corrales' },
    { centro_id: CENTRO.id, dia_semana: 3, actividad: 'vacunas' },
  ])
  await db.parvadas.bulkPut([
    {
      id: PARVADA_REPRO,
      centro_id: CENTRO.id,
      area_id: AREA_REPRO,
      linea_id: LINEA,
      codigo: 'REP-DEMO-01',
      lote_origen: 'DEMO-01',
      fecha_nacimiento: '2025-12-19',
      hembras_iniciales: 410,
      machos_iniciales: 41,
      etapa: 'reproductora',
      destino: 'propia',
      activa: true,
    },
    {
      id: PARVADA_CRECE,
      centro_id: CENTRO.id,
      area_id: AREA_CRECE,
      linea_id: LINEA,
      codigo: 'CRE-DEMO-02',
      lote_origen: null,
      fecha_nacimiento: '2026-09-25',
      hembras_iniciales: 1520,
      machos_iniciales: 0,
      etapa: 'crecimiento',
      destino: 'cliente',
      activa: true,
    },
  ])
  await db.plantillas.bulkPut(PLANTILLAS)
  if (conTareas) {
    await db.tareas.bulkPut([
      {
        id: idTarea(CENTRO.id, 'R-19', '2026-12-18'),
        centro_id: CENTRO.id,
        plantilla_id: 't-R-19',
        plantilla_version: 1,
        fecha: '2026-12-18',
        area_id: null,
        parvada_id: null,
        estado: 'enviada',
        motivo_omision: null,
      },
      {
        id: ID_TAREA_R01,
        centro_id: CENTRO.id,
        plantilla_id: 't-R-01',
        plantilla_version: 1,
        fecha: '2026-12-18',
        area_id: AREA_REPRO,
        parvada_id: PARVADA_REPRO,
        estado: 'borrador',
        motivo_omision: null,
      },
    ])
  }
  await db.sincronizaciones.put({ centroId: CENTRO.id, sincronizadoEn: '2026-12-18T12:00:00.000Z', fechaTareas: '2026-12-18' })
}

function fijarEnLinea(valor: boolean) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => valor })
}

function sesion(roles: RolApp[] = ['campo']): EstadoSesion {
  const { comoSupabase } = crearClienteFalso({ errorConsultas: { message: 'Failed to fetch' } })
  return {
    cliente: comoSupabase,
    cargando: false,
    sesion: null,
    sesionSinConexion: true,
    persona: null,
    errorPerfil: false,
    reintentarPerfil: () => undefined,
    membresias: [],
    roles,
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

/** Pone el título que pide la pantalla, como la barra de LayoutCentros. */
function ConTitulo({ children }: { children: ReactNode }) {
  const [pantalla, setPantalla] = useState<DatosPantalla | null>(null)
  return (
    <ContextoPantalla value={setPantalla}>
      <h1>{pantalla?.titulo}</h1>
      {children}
    </ContextoPantalla>
  )
}

function montar(ruta: string, roles?: RolApp[]) {
  const router = createMemoryRouter(
    [
      { path: '/centros/hoy', element: <PaginaHoy /> },
      { path: '/centros/capturar', element: <PaginaCapturar /> },
      { path: '/centros/parvadas', element: <PaginaParvadas /> },
      { path: '/centros/parvadas/nueva', element: <PaginaFormularioParvada /> },
      { path: '/centros/parvadas/:id', element: <ConTitulo><PaginaDetalleParvada /></ConTitulo> },
      { path: '/centros/caja', element: <PaginaCajaChica /> },
      { path: '/centros/pendientes', element: <PaginaPendientes /> },
    ],
    { initialEntries: [ruta] },
  )
  render(
    <SesionContexto.Provider value={sesion(roles)}>
      <RouterProvider router={router} />
    </SesionContexto.Provider>,
  )
  return router
}

beforeEach(async () => {
  // Solo se finge la fecha: Dexie y fake-indexeddb siguen con sus temporizadores reales.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-18T18:00:00Z')) // viernes 18 de diciembre, mediodía en la Ciudad de México
  fijarEnLinea(false)
  await Promise.all(db.tables.map((t) => t.clear()))
})

afterEach(() => {
  vi.useRealTimers()
  fijarEnLinea(true)
})

describe('Hoy sin señal', () => {
  it('muestra la fecha, lo que toca y la trentera con lo guardado en el celular', async () => {
    await guardarCatalogo()
    montar('/centros/hoy')

    expect(await screen.findByRole('heading', { level: 1, name: 'viernes 18 de diciembre' })).toBeInTheDocument()
    expect(await screen.findByText('Hoy toca limpieza de corrales')).toBeInTheDocument()

    // R-01 (1 parvada reproductora) + R-02 (1 parvada de crecimiento) + R-10 (2 áreas) + R-19 = 5 rutinas.
    expect(await screen.findByRole('img', { name: '1 de 5 rutinas enviadas, 1 a medias' })).toBeInTheDocument()
    expect(screen.getByText('Te faltan 4 de 5 rutinas')).toBeInTheDocument()

    const lista = screen.getByRole('heading', { name: 'Tus rutinas de hoy' }).nextElementSibling as HTMLElement
    const tarjetas = within(lista).getAllByRole('article')
    expect(tarjetas).toHaveLength(5)
    expect(within(lista).queryByText('Informe semanal')).not.toBeInTheDocument()
    expect(within(lista).queryByText('Lote de incubación')).not.toBeInTheDocument()

    const repro = tarjetas.find((t) => within(t).queryByText('Bitácora diaria de reproductoras'))!
    expect(repro).toHaveTextContent('REP-DEMO-01, Caseta Prueba 1')
    expect(repro).toHaveTextContent('al cierre del día')
    expect(within(repro).getByText('A medias')).toBeInTheDocument()
    expect(within(repro).getByRole('link', { name: /Seguir capturando/ })).toHaveAttribute('href', `/centros/capturar/${ID_TAREA_R01}`)

    const apertura = tarjetas.find((t) => within(t).queryByRole('heading', { name: /Apertura y cierre del centro/ }))!
    expect(within(apertura).getByText('Enviada')).toBeInTheDocument()

    const limpieza = tarjetas.filter((t) => within(t).queryByText('Limpieza y desinfección'))
    expect(limpieza).toHaveLength(2)
    expect(within(limpieza[0]).getByText('Pendiente')).toBeInTheDocument()
    expect(within(limpieza[0]).getByRole('link', { name: /^Capturar/ })).toBeInTheDocument()
  })

  it('un solo botón dice qué sigue (primero lo que quedó a medias) y lo enviado va al final', async () => {
    await guardarCatalogo()
    montar('/centros/hoy')
    const charola = (await screen.findByRole('heading', { name: 'Te faltan 4 de 5 rutinas' })).closest('section') as HTMLElement
    expect(within(charola).getAllByRole('link')).toHaveLength(1)
    const sigue = within(charola).getByRole('link', { name: /^Seguir con REP-DEMO-01/ })
    expect(sigue).toHaveAttribute('href', `/centros/capturar/${ID_TAREA_R01}`)

    const tarjetas = screen.getAllByRole('article')
    expect(tarjetas[0]).toHaveTextContent('A medias')
    expect(tarjetas.at(-1)).toHaveTextContent('Enviada')
    // Lo enviado se puede abrir.
    expect(within(tarjetas.at(-1) as HTMLElement).getByRole('link')).toHaveAttribute('href', expect.stringMatching(/^\/centros\/capturar\//))
  })

  it('sin nada a medias, sigue la que tiene la hora más temprana', async () => {
    await guardarCatalogo({ conTareas: false })
    await db.plantillas.put(
      plantilla({ codigo: 'R-19', nombre: 'Apertura y cierre del centro', frecuencia: { tipo: 'diaria', momento: '16:15' } }),
    )
    montar('/centros/hoy')
    const sigue = await screen.findByRole('link', { name: 'Capturar apertura y cierre del centro' })
    expect(sigue).toHaveAttribute('href', `/centros/capturar/${idTarea(CENTRO.id, 'R-19', '2026-12-18')}`)
    expect(screen.getAllByRole('article')[0]).toHaveTextContent('Pendiente, a las 16:15')
  })

  it('una vacuna vencida es un renglón que lleva a Vacunas; solo dice «Registrar» a quien puede', async () => {
    await guardarCatalogo()
    const vacuna = (estado: string) => ({ parvada_id: PARVADA_REPRO, vacuna: 'gumboro', estado })
    await db.operacion.put({
      centroId: CENTRO.id,
      calendario: [vacuna('vencida'), vacuna('hoy'), vacuna('futura')],
      sincronizadoEn: '2026-12-18T12:00:00.000Z',
    })
    montar('/centros/hoy', ['campo'])
    const aviso = await screen.findByRole('region', { name: 'Avisos' })
    expect(aviso).toHaveTextContent('1 vacuna vencida')
    expect(aviso).toHaveTextContent('1 vacuna toca hoy')
    expect(within(aviso).getByRole('link', { name: /Ver$/ })).toHaveAttribute('href', '/centros/vacunas')
    cleanup()
    montar('/centros/hoy', ['campo', 'responsable_centro'])
    expect(within(await screen.findByRole('region', { name: 'Avisos' })).getByRole('link', { name: /Registrar$/ })).toBeInTheDocument()
  })

  it('sin tareas guardadas, todas las rutinas quedan pendientes', async () => {
    await guardarCatalogo({ conTareas: false })
    montar('/centros/hoy')
    expect(await screen.findByRole('img', { name: '0 de 5 rutinas enviadas' })).toBeInTheDocument()
  })

  it('si nunca se descargó el centro, explica que se necesita señal la primera vez', async () => {
    montar('/centros/hoy')
    expect(await screen.findByText('Necesitas señal la primera vez')).toBeInTheDocument()
    // La fecha sigue siendo el título de la pantalla.
    expect(screen.getByRole('heading', { level: 1, name: 'viernes 18 de diciembre' })).toBeInTheDocument()
  })

  it('si hoy no toca nada, lo dice con una nota a mano', async () => {
    await guardarCatalogo()
    await db.plantillas.clear()
    montar('/centros/hoy')
    expect(await screen.findByText('Hoy no tienes rutinas programadas')).toBeInTheDocument()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Ir a Capturar/ })).toHaveAttribute('href', '/centros/capturar')
  })

  it('solo cuenta las rutinas que tu rol captura (roles_captura), igual que la base', async () => {
    await guardarCatalogo()
    // R-19 la captura solo el responsable: a campo no le toca ni cuenta en «Te faltan».
    await db.plantillas.put(
      plantilla({ codigo: 'R-19', nombre: 'Apertura y cierre del centro', frecuencia: { tipo: 'diaria' }, roles_captura: ['responsable_centro'] }),
    )
    montar('/centros/hoy', ['campo'])
    expect(await screen.findByRole('img', { name: '0 de 4 rutinas enviadas, 1 a medias' })).toBeInTheDocument()
    expect(screen.queryByText('Apertura y cierre del centro')).not.toBeInTheDocument()
  })

  it('a logística no le tocan las bitácoras: Hoy queda vacío y la manda a Capturar', async () => {
    await guardarCatalogo()
    montar('/centros/hoy', ['logistica'])
    expect(await screen.findByText('Hoy no tienes rutinas programadas')).toBeInTheDocument()
    expect(screen.queryByText('Bitácora diaria de reproductoras')).not.toBeInTheDocument()
  })
})

describe('Capturar sin señal', () => {
  it('lista por módulo las rutinas por evento que tu rol puede capturar, y al final la limpieza', async () => {
    await guardarCatalogo()
    montar('/centros/capturar', ['campo'])

    // Un renglón por rutina, en el orden de sus módulos; sin «cuándo», dice su módulo.
    const lista = await screen.findByRole('list', { name: 'Qué puedes capturar' })
    expect(within(lista).getAllByRole('link').map((e) => e.textContent)).toEqual([
      'Lote de incubaciónIncubación',
      'Movimiento de parvadaCrecedora y reproductora',
      'Pedir insumosLo que falta en tu centro',
      // Siempre a la mano, también los días sin limpieza programada.
      'Limpieza y desinfecciónCualquier día, una por cada área',
    ])
    expect(screen.getByRole('link', { name: /Lote de incubación/ })).toHaveAttribute('href', '/centros/capturar/nueva/R-04')
    // La clave interna no se muestra.
    expect(screen.queryByText(/R-04/)).not.toBeInTheDocument()
    // Caja chica no es para el rol campo; acopio no aplica a este centro; visitas es de fase 3.
    expect(screen.queryByText('Caja chica')).not.toBeInTheDocument()
    expect(screen.queryByText('Recepción de acopio')).not.toBeInTheDocument()
    expect(screen.queryByText('Visitas y bioseguridad')).not.toBeInTheDocument()
    // Las diarias no se repiten aquí.
    expect(screen.queryByText('Bitácora diaria de reproductoras')).not.toBeInTheDocument()
  })

  it('el responsable del centro también ve caja chica', async () => {
    await guardarCatalogo()
    montar('/centros/capturar', ['responsable_centro'])
    expect(await screen.findByRole('link', { name: /Caja chica/ })).toHaveAttribute('href', '/centros/capturar/nueva/R-17')
  })
})

describe('Parvadas sin señal', () => {
  it('lista las parvadas activas con línea, área, etapa, edad y aves iniciales', async () => {
    await guardarCatalogo()
    montar('/centros/parvadas')

    expect(await screen.findByRole('heading', { name: '2 parvadas activas' })).toBeInTheDocument()
    const crece = screen.getByRole('link', { name: /CRE-DEMO-02/ })
    expect(crece).toHaveTextContent('Línea Demo, Corral Prueba 2')
    expect(crece).toHaveTextContent('Crecimiento')
    expect(crece).toHaveTextContent('12 semanas')
    expect(crece).toHaveTextContent('1,520')
    expect(crece).toHaveAttribute('href', `/centros/parvadas/${PARVADA_CRECE}`)

    const repro = screen.getByRole('link', { name: /REP-DEMO-01/ })
    expect(repro).toHaveTextContent('52 semanas')
  })

  it('el detalle muestra los datos y muestra que aún no hay movimientos', async () => {
    await guardarCatalogo()
    montar(`/centros/parvadas/${PARVADA_REPRO}`, ['responsable_centro'])
    expect(await screen.findByRole('heading', { name: 'REP-DEMO-01' })).toBeInTheDocument()
    expect(screen.getByText('19 de diciembre de 2025')).toBeInTheDocument()
    expect(screen.getByText('Línea Demo (huevo café)')).toBeInTheDocument()
    expect(screen.getByText(/Sin traslados, salidas ni descartes/)).toBeInTheDocument()
  })
})

describe('Aves sin señal: lo capturado se ve al momento', () => {
  const NUEVA = 'e0000000-0000-4000-8000-000000000001'
  const aves = (cambios: Partial<AvesParvada> = {}): AvesParvada => ({
    parvada_id: PARVADA_CRECE, hembras_actuales: 1500, machos_actuales: 0, mortalidad_hembras_acumulada: 20, mortalidad_machos_acumulada: 0,
    salidas_acumuladas: 0, ultima_bitacora: '2026-12-17', ...cambios,
  })
  const movimiento = (id: string, codigo: string, parvadaId: string, datos: Record<string, unknown>, cambios: Partial<CapturaLocal> = {}): CapturaLocal => ({
    id, tareaId: null, centroId: CENTRO.id, plantillaId: `t-${codigo}`, plantillaVersion: 1, plantillaCodigo: codigo, fecha: '2026-12-18', areaId: null,
    parvadaId, datos: { parvada: parvadaId, ...datos }, camposActualizadosEn: {}, fotoIds: [], capturadoEn: '2026-12-18T17:00:00.000Z', estado: 'pendiente', intentos: 0, ...cambios,
  })
  const separar = (cambios: Partial<CapturaLocal> = {}) =>
    movimiento(NUEVA, 'R-07', PARVADA_CRECE, { tipo: 'separar', codigo_nuevo: 'CRE-DEMO-03', hembras: 60, machos: 0, aves: 60 }, cambios)

  async function guardarAves(cambios: Partial<AvesParvada> = {}) {
    await guardarCatalogo()
    await db.operacion.put({ ...operacionVacia(CENTRO.id), sincronizadoEn: '2026-12-18T12:00:00.000Z', aves: [aves(cambios)] })
  }

  it('se puede capturar la bitácora de la parvada nueva: sale en Hoy, en Parvadas y con su código en Por enviar', async () => {
    await guardarAves()
    await db.capturas.bulkPut([separar(), movimiento('e0000000-0000-4000-8000-000000000002', 'R-02', NUEVA, { mortalidad: 1 })])
    montar('/centros/hoy')
    const tarjeta = (await screen.findAllByRole('article')).find((t) => t.textContent?.includes('CRE-DEMO-03'))!
    expect(within(tarjeta).getByRole('link')).toHaveAttribute('href', `/centros/capturar/${idTarea(CENTRO.id, 'R-02', '2026-12-18', NUEVA)}`)
    cleanup()

    montar('/centros/parvadas')
    expect(await screen.findByRole('link', { name: /CRE-DEMO-03/ })).toHaveTextContent('59 hembras')
    expect(screen.getByRole('link', { name: /CRE-DEMO-02/ })).toHaveTextContent('1,440 hembras')
    cleanup()

    montar('/centros/pendientes')
    expect(await screen.findByRole('heading', { name: /CRE-DEMO-03/ })).toBeInTheDocument()
    expect(screen.getByText('Espera a que se envíe la separación que creó la parvada nueva.')).toBeInTheDocument()
  })

  it('la parvada nueva hereda la vacuna vencida de su origen; sin nada que heredar no dice que no debe ninguna', async () => {
    const vencida = { parvada_id: PARVADA_CRECE, parvada_codigo: 'CRE-DEMO-02', plan_id: 'v1', vacuna: 'viruela', nombre: 'Viruela', via: null, semana_edad: 8, fecha_programada: '2026-12-14', fecha_aplicada: null, estado: 'vencida' }
    await guardarAves()
    await db.capturas.put(separar())
    montar(`/centros/parvadas/${NUEVA}`)
    expect(await screen.findByText('Con señal verás aquí sus vacunas.')).toBeInTheDocument()
    expect(screen.queryByText(/Sin vacunas en el plan/)).not.toBeInTheDocument()
    await db.operacion.update(CENTRO.id, { calendario: [vencida] })
    expect(await screen.findByText(/Viruela: vencida desde el 14\sdic/)).toBeInTheDocument()
  })

  it('el detalle marca lo que falta por enviar y avisa si el número es aproximado', async () => {
    await guardarAves({ ultimo_evento_fecha: '2026-12-18', ultimo_evento_orden: '2026-12-18T17:30:00+00:00' })
    await db.capturas.put(movimiento(NUEVA, 'R-07', PARVADA_CRECE, { tipo: 'conteo', hembras: 1490, machos: 0, aves: 1490 }))
    montar(`/centros/parvadas/${PARVADA_CRECE}`)
    expect(await screen.findByText('Número aproximado. Se recalcula al enviar.')).toBeInTheDocument()
    expect(screen.getByText(/, por enviar$/)).toBeInTheDocument()
  })

  it('a quien solo ve las aves de hoy no se le inventan muertas ni salidas en 0', async () => {
    await guardarAves({ mortalidad_hembras_acumulada: null, mortalidad_machos_acumulada: null, salidas_acumuladas: null })
    montar(`/centros/parvadas/${PARVADA_CRECE}`, ['comercial'])
    expect(await screen.findByText('1,500')).toBeInTheDocument()
    expect(screen.queryByText('muertas desde el inicio')).not.toBeInTheDocument()
    expect(screen.queryByText('en salidas y descartes')).not.toBeInTheDocument()
  })

  it.each([
    ['', '2026-12-18T18:00:09.000Z'],
    [', aunque el reloj estuviera una hora adelantado', '2026-12-18T19:00:09.000Z'],
    [', aunque el reloj estuviera adelantado en la descarga anterior', '2026-12-18T17:00:09.000Z'],
  ])('al enviarse un movimiento se vuelven a descargar una vez la operación y el catálogo%s', async (_, enviadaEn) => {
    await guardarAves()
    fijarEnLinea(true)
    const { cliente, comoSupabase } = crearClienteFalso({ tablas: { centros: [CENTRO] } })
    const estado = { ...sesion(), cliente: comoSupabase }
    const veces = (tabla: string) => cliente.from.mock.calls.filter(([t]) => t === tabla).length
    renderHook(() => [useOperacionCentro(CENTRO.id, '2026-12-18'), useCatalogoCentro(CENTRO.id)], {
      wrapper: ({ children }: { children: ReactNode }) => <SesionContexto.Provider value={estado}>{children}</SesionContexto.Provider>,
    })
    await waitFor(() => expect([veces('v_aves_parvada'), veces('parvadas')]).toEqual([1, 1]))
    vi.setSystemTime(new Date('2026-12-18T18:00:10Z'))
    await db.capturas.put(separar({ estado: 'enviada', enviadaEn }))
    await waitFor(() => expect([veces('v_aves_parvada'), veces('parvadas')]).toEqual([2, 2]), { timeout: 4000 })
    await new Promise((listo) => setTimeout(listo, 2500))
    expect([veces('v_aves_parvada'), veces('parvadas')]).toEqual([2, 2])
  }, 10_000)
})

describe('Operación sin señal (bloque 3)', () => {
  it('Nueva parvada: solo responsable y MVZ; sin señal avisa y no deja guardar', async () => {
    await guardarCatalogo()
    montar('/centros/parvadas', ['campo'])
    expect(await screen.findByText('REP-DEMO-01')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Nueva parvada/ })).not.toBeInTheDocument()
  })

  it('el responsable ve «Nueva parvada» y el formulario pide señal', async () => {
    await guardarCatalogo()
    montar('/centros/parvadas/nueva', ['responsable_centro'])
    expect(await screen.findByText(/Necesitas señal para dar de alta una parvada/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Dar de alta/ })).toBeDisabled()
  })

  it('caja chica: sin comprobante no se guarda; con él queda en el celular por enviar y sin totales', async () => {
    await guardarCatalogo()
    const user = userEvent.setup()
    montar('/centros/caja', ['campo'])
    await user.click(await screen.findByRole('button', { name: /Guardar movimiento/ }))
    expect(screen.getByText('Falta la foto del comprobante.')).toBeInTheDocument()
    expect(screen.getByText('Escribe el monto (mayor que cero).')).toBeInTheDocument()
    expect(await db.cola.count()).toBe(0)

    await user.type(screen.getByLabelText('Concepto'), 'Escobas (inventado)')
    await user.click(screen.getByRole('radio', { name: 'Limpieza' }))
    await user.type(screen.getByLabelText('Monto'), '85.50')
    await user.upload(screen.getByLabelText(/Tomar foto/), new File(['imagen'], 'ticket.jpg', { type: 'image/jpeg' }))
    expect(await screen.findByText('Foto guardada en tu celular')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Guardar movimiento/ }))

    const confirmacion = await screen.findByRole('region', { name: 'Guardado en tu celular' })
    expect(confirmacion).toHaveTextContent('Escobas (inventado)')
    expect(confirmacion).toHaveTextContent('Se enviará solo cuando haya señal.')
    await waitFor(async () => expect(await db.cola.count()).toBe(1))
    const [envio] = await db.cola.toArray()
    expect(envio).toMatchObject({ tipo: 'caja_chica', estado: 'pendiente' })
    expect((envio!.payload as PayloadCajaLocal).movimiento).toMatchObject({ centro_id: CENTRO.id, monto: 85.5, categoria: 'limpieza', tipo: 'gasto' })
    // Nunca va a la tabla general de capturas.
    expect(await db.capturas.count()).toBe(0)
    expect(await screen.findByText('Por enviar')).toBeInTheDocument()
    expect(screen.queryByText(/saldo|total de caja|total gastado/i)).not.toBeInTheDocument()
  })

  it('caja chica: un rol sin permiso ve un aviso y no el formulario', async () => {
    await guardarCatalogo()
    montar('/centros/caja', ['mvz'])
    expect(await screen.findByText(/La caja chica la manejan/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Guardar movimiento/ })).not.toBeInTheDocument()
  })
})
