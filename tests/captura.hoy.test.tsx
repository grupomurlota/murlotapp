import { render, screen, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { vi } from 'vitest'
import { PaginaHoy } from '../src/features/centros/PaginaHoy'
import { momentoCorto, ordenarRutinas, type EstadoTarjeta } from '../src/features/centros/estadoHoy'
import type { CapturaLocal } from '../src/lib/offline/db'
import { db } from '../src/lib/offline/db'
import { idTarea } from '../src/lib/routines/tareas'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import type { CentroResumen, PlantillaRutinaFila } from '../src/lib/supabase/tipos'
import { crearClienteFalso } from './apoyo/clienteFalso'

/* Hoy combina las tareas del servidor con lo capturado en el celular (borrador, por enviar, enviada). */

const cola = vi.hoisted(() => ({
  delDia: [] as CapturaLocal[],
  ayer: null as Record<string, unknown> | null,
}))

vi.mock('../src/lib/offline/cola', () => ({
  listarCapturasDelDia: vi.fn(async () => cola.delDia),
  capturaAnterior: vi.fn(async () => cola.ayer),
}))

/* Datos INVENTADOS. */
const CENTRO: CentroResumen = { id: 'c0000000-0000-4000-8000-000000000001', codigo: 'VER', nombre: 'CIIDENNA Prueba', activo: true }
const HOY = '2026-12-18'
const AREAS = ['a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000003']

function plantilla(codigo: string, nombre: string, campos: PlantillaRutinaFila['campos'], validaciones: unknown[] = []): PlantillaRutinaFila {
  return {
    id: `t-${codigo}`,
    codigo,
    version: 1,
    vigente: true,
    nombre,
    modulo: 'centro',
    centros: ['VER'],
    frecuencia: { tipo: 'diaria' },
    frecuencia_texto: null,
    por: 'area',
    quien_captura: null,
    roles_captura: ['campo'],
    campos,
    validaciones,
    foto: 'no',
    sop: null,
    indicador: null,
    fase: 1,
  }
}

const CAMPOS: PlantillaRutinaFila['campos'] = [{ id: 'agua', etiqueta: 'Agua', tipo: 'decimal', unidad: 'L', obligatorio: true }]

function captura(areaId: string, estado: CapturaLocal['estado'], datos: Record<string, unknown> = { agua: 40 }): CapturaLocal {
  const id = idTarea(CENTRO.id, 'R-30', HOY, areaId)
  return {
    id,
    tareaId: id,
    centroId: CENTRO.id,
    plantillaId: 't-R-30',
    plantillaVersion: 1,
    plantillaCodigo: 'R-30',
    fecha: HOY,
    areaId,
    parvadaId: null,
    datos,
    camposActualizadosEn: {},
    fotoIds: [],
    capturadoEn: '2026-12-18T17:00:00.000Z',
    estado,
    intentos: 0,
  }
}

function sesion(): EstadoSesion {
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

async function guardarCatalogo(validaciones: unknown[] = []) {
  await db.centros.put(CENTRO)
  await db.areas.bulkPut(
    AREAS.map((id, i) => ({ id, centro_id: CENTRO.id, modulo_id: null, nombre: `Corral Prueba ${i + 1}`, tipo_area: 'corral', capacidad: 100, activa: true })),
  )
  await db.plantillas.put(plantilla('R-30', 'Revisión de bebederos', CAMPOS, validaciones))
  await db.sincronizaciones.put({ centroId: CENTRO.id, sincronizadoEn: '2026-12-18T12:00:00.000Z', fechaTareas: HOY })
}

function montar() {
  const router = createMemoryRouter([{ path: '/centros/hoy', element: <PaginaHoy /> }], { initialEntries: ['/centros/hoy'] })
  render(
    <SesionContexto.Provider value={sesion()}>
      <RouterProvider router={router} />
    </SesionContexto.Provider>,
  )
}

function tarjeta(lugar: string): HTMLElement {
  return screen.getAllByRole('article').find((a) => a.textContent?.includes(lugar)) as HTMLElement
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-18T18:00:00Z'))
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false })
  await Promise.all(db.tables.map((t) => t.clear()))
  cola.delDia = []
  cola.ayer = null
})

afterEach(() => {
  vi.useRealTimers()
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => true })
})

describe('Momento y orden de las rutinas de Hoy', () => {
  it('las notas largas del catálogo no se muestran como hora', () => {
    expect(momentoCorto('16:15')).toBe('16:15')
    expect(momentoCorto('Cierre del día')).toBe('Cierre del día')
    expect(momentoCorto('Lunes equipo y nidos; viernes corrales (plan de Veranda)')).toBeNull()
    expect(momentoCorto('Sábado')).toBeNull()
    expect(momentoCorto(null)).toBeNull()
  })

  it('primero lo que está a medias, luego lo pendiente por hora, lo omitido y al final lo ya hecho', () => {
    const r = (id: string, estadoTarjeta: EstadoTarjeta, horaSugerida: string | null = null) => ({ id, estadoTarjeta, horaSugerida })
    const orden = ordenarRutinas([
      r('enviada', 'enviada', '6:00'),
      r('cierre', 'pendiente', 'Cierre del día'),
      r('por enviar', 'por_enviar'),
      r('omitida', 'omitida', '5:00'),
      r('sin hora', 'pendiente'),
      r('tarde', 'pendiente', '16:15'),
      r('mañana', 'pendiente', '6:45'),
      r('a medias', 'borrador', 'Cierre del día'),
      r('con error', 'con_error'),
    ])
    expect(orden.map((x) => x.id)).toEqual(['con error', 'a medias', 'mañana', 'tarde', 'sin hora', 'cierre', 'omitida', 'por enviar', 'enviada'])
  })
})

describe('Hoy con lo capturado en el celular', () => {
  it('borrador → «A medias», por enviar → «Por enviar» y enviada → «Enviada», y la trentera lo refleja', async () => {
    await guardarCatalogo()
    cola.delDia = [captura(AREAS[0], 'borrador'), captura(AREAS[1], 'pendiente'), captura(AREAS[2], 'enviada')]
    montar()

    expect(await screen.findByRole('img', { name: '1 de 3 rutinas enviadas, 1 por enviar, 1 a medias' })).toBeInTheDocument()
    expect(within(tarjeta('Corral Prueba 1')).getByText('A medias')).toBeInTheDocument()
    expect(within(tarjeta('Corral Prueba 1')).getByRole('link', { name: /Seguir capturando/ })).toBeInTheDocument()
    expect(within(tarjeta('Corral Prueba 2')).getByText('Por enviar')).toBeInTheDocument()
    expect(within(tarjeta('Corral Prueba 3')).getByText('Enviada')).toBeInTheDocument()
    expect(screen.getByText('1 guardada en tu celular, se envía sola.')).toBeInTheDocument()
  })

  it('una captura enviada con avisos (igual que ayer) se marca con aviso en la trentera', async () => {
    await guardarCatalogo([{ tipo: 'repite_ayer', campos: ['agua'] }])
    cola.ayer = { agua: 40 }
    cola.delDia = [captura(AREAS[0], 'enviada', { agua: 40 })]
    montar()

    expect(await screen.findByRole('img', { name: '1 de 3 rutinas enviadas, 1 con aviso' })).toBeInTheDocument()
    expect(within(tarjeta('Corral Prueba 1')).getByText('Con aviso')).toBeInTheDocument()
  })

  it('lo capturado se revisa con la versión con la que se hizo, no con la vigente', async () => {
    await guardarCatalogo([{ tipo: 'repite_ayer', campos: ['agua'] }])
    const v1 = (await db.plantillas.get('t-R-30'))!
    await db.plantillas.bulkPut([
      { ...v1, vigente: false },
      { ...v1, id: 't-R-30-v2', version: 2, validaciones: [] },
    ])
    cola.ayer = { agua: 40 }
    cola.delDia = [captura(AREAS[0], 'enviada', { agua: 40 })]
    montar()
    expect(await screen.findByRole('img', { name: '1 de 3 rutinas enviadas, 1 con aviso' })).toBeInTheDocument()
  })

  it('con todo capturado pero sin llegar, no ofrece otra rutina ni celebra', async () => {
    await guardarCatalogo()
    cola.delDia = [captura(AREAS[0], 'enviada'), captura(AREAS[1], 'pendiente'), captura(AREAS[2], 'enviando')]
    montar()

    expect(await screen.findByRole('heading', { name: 'Todo lo de hoy ya está capturado' })).toBeInTheDocument()
    expect(screen.getByText('2 guardadas en tu celular, se envían solas.')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /^(Capturar|Seguir con)/ })).not.toBeInTheDocument()
    expect(screen.queryByText('¡Trentera llena!')).not.toBeInTheDocument()
  })

  it('lo que no se pudo enviar va primero, dice que hay que revisarlo y no promete enviarse solo', async () => {
    await guardarCatalogo()
    cola.delDia = [captura(AREAS[0], 'enviada'), captura(AREAS[1], 'pendiente'), captura(AREAS[2], 'error')]
    montar()

    expect(await screen.findByRole('heading', { name: 'Te falta revisar 1 rutina' })).toBeInTheDocument()
    expect(screen.queryByText('Todo lo de hoy ya está capturado')).not.toBeInTheDocument()
    expect(screen.getByText('1 no se pudo enviar. Revísala en la lista.')).toBeInTheDocument()
    expect(screen.getByText('1 guardada en tu celular, se envía sola.')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '1 de 3 rutinas enviadas, 1 con error, 1 por enviar' })).toBeInTheDocument()
    expect(screen.getAllByRole('article')[0]).toBe(tarjeta('Corral Prueba 3'))
    expect(within(tarjeta('Corral Prueba 3')).getByText('Con error, revísala')).toBeInTheDocument()
    // El botón de arriba y el renglón llevan a la misma captura, para corregirla.
    const enlaces = screen.getAllByRole('link', { name: /^Revisar corral prueba 3/i }).map((e) => e.getAttribute('href'))
    expect(enlaces).toHaveLength(2)
    expect(new Set(enlaces).size).toBe(1)
  })

  it('con algo por capturar, el botón sigue con eso aunque otra no se haya podido enviar', async () => {
    await guardarCatalogo()
    cola.delDia = [captura(AREAS[0], 'error'), captura(AREAS[1], 'enviada')]
    montar()

    expect(await screen.findByRole('heading', { name: 'Te falta 1 de 3 rutinas' })).toBeInTheDocument()
    expect(screen.getByText('1 no se pudo enviar. Revísala en la lista.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^Capturar corral prueba 3, revisión de bebederos/i })).toBeInTheDocument()
  })

  it('lo enviado desde este celular dice a qué hora, y con todo enviado celebra', async () => {
    await guardarCatalogo()
    cola.delDia = AREAS.map((a) => ({ ...captura(a, 'enviada'), enviadaEn: '2026-12-18T14:10:00.000Z' }))
    montar()

    expect(await screen.findByText('¡Trentera llena!')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Todo lo de hoy ya se envió' })).toBeInTheDocument()
    expect(tarjeta('Corral Prueba 1')).toHaveTextContent('Enviada a las 08:10')
  })
})
