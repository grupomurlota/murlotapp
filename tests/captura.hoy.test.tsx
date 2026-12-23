import { render, screen, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { vi } from 'vitest'
import { PaginaHoy } from '../src/features/centros/PaginaHoy'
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

describe('Hoy con lo capturado en el celular', () => {
  it('borrador → «En borrador», por enviar → «Por enviar» y enviada → «Enviada», y la trentera lo refleja', async () => {
    await guardarCatalogo()
    cola.delDia = [captura(AREAS[0], 'borrador'), captura(AREAS[1], 'pendiente'), captura(AREAS[2], 'enviada')]
    montar()

    expect(await screen.findByRole('img', { name: '2 de 3 rutinas enviadas, 1 en borrador' })).toBeInTheDocument()
    expect(within(tarjeta('Corral Prueba 1')).getByText('En borrador')).toBeInTheDocument()
    expect(within(tarjeta('Corral Prueba 1')).getByRole('link', { name: /Seguir capturando/ })).toBeInTheDocument()
    expect(within(tarjeta('Corral Prueba 2')).getByText('Por enviar')).toBeInTheDocument()
    expect(within(tarjeta('Corral Prueba 3')).getByText('Enviada')).toBeInTheDocument()
    expect(screen.getByText('1 rutina guardada en tu celular; se envía sola.')).toBeInTheDocument()
  })

  it('una captura enviada con avisos (igual que ayer) se marca con alerta en la trentera', async () => {
    await guardarCatalogo([{ tipo: 'repite_ayer', campos: ['agua'] }])
    cola.ayer = { agua: 40 }
    cola.delDia = [captura(AREAS[0], 'enviada', { agua: 40 })]
    montar()

    expect(await screen.findByRole('img', { name: '1 de 3 rutinas enviadas, 1 con alerta' })).toBeInTheDocument()
    expect(within(tarjeta('Corral Prueba 1')).getByText('Con aviso')).toBeInTheDocument()
  })
})
