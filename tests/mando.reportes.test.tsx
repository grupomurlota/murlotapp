import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { vi } from 'vitest'
import { LayoutMando } from '../src/features/mando/LayoutMando'
import { PaginaReportes } from '../src/features/mando/PaginaReportes'
import { sumarDiasFecha } from '../src/lib/dominio/fechas'
import type { FirmaInforme, InformeSemanal } from '../src/lib/mando/informe'
import { PLANTILLAS_FASE_1 } from '../src/lib/routines/plantillasFase1'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import { crearClienteFalso, ERROR_SIN_SENAL, RESPUESTA_SIN_FUNCION } from './apoyo/clienteFalso'

/* Reportes del Mando: el informe semanal de cada centro. Datos INVENTADOS. Hoy es miércoles 23 de diciembre de 2026. */
const CENTROS = [
  { id: 'c1', codigo: 'CDMX', nombre: 'Prueba', activo: true },
  { id: 'c2', codigo: 'VER', nombre: 'Demo', activo: true },
  { id: 'c3', codigo: 'COL', nombre: 'Nuevo', activo: true },
]
const ARRANQUE: Record<string, string | null> = { c1: '2026-12-01', c2: '2026-11-01', c3: null }
const FIRMA: FirmaInforme = { nombre: 'Persona Prueba', firmado_en: '2026-12-19T16:00:00+00:00', comentario: null, motivo_faltantes: null, rutinas_faltantes: null, llegaron_despues: 0, contenido: null }

function informe(centroId: string, corte: string, firma: FirmaInforme | null = null): InformeSemanal {
  const { id, codigo, nombre } = CENTROS.find((c) => c.id === centroId)!
  return {
    actual: {
      version: 1, centro: { id, codigo, nombre }, corte, desde: sumarDiasFecha(corte, -7), hasta: sumarDiasFecha(corte, -1), semana_iso: 51, calculado_en: `${corte}T15:00:00+00:00`, apartados: ['aves'],
      semana: { areas: [], observaciones_centro: [], incubacion: [], bodega: [], vacunas: [], movimientos: [], logistica: {} },
      al_dia: { existencias: [], dias_alimento: null, vacunas_pendientes: [] },
    },
    firma, tareas: [], arranque: ARRANQUE[centroId]!, oculto: [],
  }
}

type Respuesta = { data: unknown; error: unknown }
function abrir(ruta = '/mando/reportes', responde: (centro: string, corte: string) => Respuesta = (c, k) => ({ data: informe(c, k), error: null })) {
  const { cliente, control } = crearClienteFalso({ tablas: { centros: CENTROS, plantillas_rutina: PLANTILLAS_FASE_1.filter((p) => p.codigo === 'R-19') } })
  control.respuestasRpc.arranque_centros = { data: CENTROS.map((c) => ({ centro_id: c.id, ve_rutinas: true, arranque: ARRANQUE[c.id] })), error: null }
  const pedidos: string[] = []
  const contesta = { con: responde }
  const rpc = async (nombre: string, args: { p_centro: string; p_corte: string }) => {
    if (nombre !== 'informe_semanal') return (cliente as unknown as SupabaseClient).rpc(nombre)
    pedidos.push(`${args.p_centro} ${args.p_corte}`)
    return contesta.con(args.p_centro, args.p_corte)
  }
  const sesion = { cliente: { ...cliente, rpc }, roles: ['direccion'], persona: null, membresias: [], centros: [], sesion: null } as unknown as EstadoSesion
  const router = createMemoryRouter(
    [{ element: <LayoutMando />, children: [{ path: '/mando/reportes', element: <PaginaReportes />, handle: { titulo: 'Reportes', tituloPropio: true } }] }],
    { initialEntries: [ruta] },
  )
  render(
    <SesionContexto value={sesion}>
      <RouterProvider router={router} />
    </SesionContexto>,
  )
  return { router, pedidos, contesta, user: userEvent.setup() }
}
const semana = (texto: string) => screen.findByRole('heading', { level: 2, name: texto })
const DEL_12 = 'Sábado 12 a viernes 18 de diciembre de 2026'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-23T18:00:00Z'))
})
afterEach(() => vi.useRealTimers())

describe('Reportes: qué semana y qué centro', () => {
  it('abre en el último corte y ofrece ocho semanas', async () => {
    const { pedidos } = abrir()
    expect(await semana(DEL_12)).toBeVisible()
    expect(pedidos).toEqual(['c1 2026-12-19'])
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Reportes'])
    const opciones = within(screen.getByRole('combobox', { name: /Semana/ })).getAllByRole('option')
    expect(opciones).toHaveLength(8)
    expect(opciones[7]).toHaveValue('2026-10-31')
  })

  it('el viernes todavía no abre el informe de mañana', async () => {
    vi.setSystemTime(new Date('2026-12-25T18:00:00Z'))
    const { pedidos } = abrir('/mando/reportes?corte=2026-12-26')
    expect(await semana(DEL_12)).toBeVisible()
    expect(pedidos).toEqual(['c1 2026-12-19'])
  })

  it('un día a media semana en la dirección se ajusta a su sábado, y uno viejo se puede abrir', async () => {
    const { pedidos } = abrir('/mando/reportes?centro=VER&corte=2026-12-16')
    expect(await semana('Sábado 5 a viernes 11 de diciembre de 2026')).toBeVisible()
    expect(pedidos).toEqual(['c2 2026-12-12'])
    expect(screen.getByRole('radio', { name: 'Demo' })).toBeChecked()
  })

  it('al cambiar de centro o de semana cambia el informe y la dirección', async () => {
    const { router, pedidos, user } = abrir()
    await semana(DEL_12)
    await user.click(screen.getByRole('radio', { name: 'Demo' }))
    await user.selectOptions(screen.getByRole('combobox', { name: /Semana/ }), '2026-12-05')
    expect(await semana('Sábado 28 de noviembre a viernes 4 de diciembre de 2026')).toBeVisible()
    expect(router.state.location.search).toBe('?centro=VER&corte=2026-12-05')
    expect(pedidos.at(-1)).toBe('c2 2026-12-05')
  })
})

describe('Reportes: lo que dice el informe', () => {
  it('dice si está firmado y por quién, o que falta la firma', async () => {
    const { user } = abrir(undefined, (c, k) => ({ data: informe(c, k, c === 'c2' ? FIRMA : null), error: null }))
    expect(await screen.findByText('Sin firma')).toBeVisible()
    await user.click(screen.getByRole('radio', { name: 'Demo' }))
    expect(await screen.findByText('Firmado por Persona Prueba')).toBeVisible()
    expect(screen.queryByText('Sin firma')).not.toBeInTheDocument()
  })

  it('cuenta las rutinas que faltaron con el catálogo de la red', async () => {
    abrir()
    expect(await screen.findByText('Faltaron 7 rutinas.')).toBeVisible()
  })

  it('un centro por arrancar lo dice, sin cifras', async () => {
    abrir('/mando/reportes?centro=COL')
    expect(await screen.findByText('CIIDENNA Nuevo todavía no usa la app')).toBeVisible()
    expect(screen.queryByText('Sin firma')).not.toBeInTheDocument()
  })

  it('una semana anterior al arranque lo dice', async () => {
    abrir('/mando/reportes?centro=CDMX&corte=2026-11-28')
    expect(await screen.findByText('CIIDENNA Prueba no usaba la app esa semana')).toBeVisible()
    expect(screen.getByText('Empezó el 1 de diciembre de 2026.')).toBeVisible()
  })

  it('si no se puede leer lo dice y se vuelve a intentar; al actualizar sin éxito no quita lo que había', async () => {
    const { contesta, user } = abrir(undefined, () => ({ data: null, error: ERROR_SIN_SENAL }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo leer el informe')
    const bien = contesta.con
    contesta.con = (c, k) => ({ data: informe(c, k), error: null })
    await user.click(screen.getByRole('button', { name: 'Volver a intentar' }))
    expect(await semana(DEL_12)).toBeVisible()
    contesta.con = bien
    await user.click(screen.getByRole('button', { name: 'Actualizar' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('No se pudo actualizar el informe'))
    expect(await semana(DEL_12)).toBeVisible()
  })

  it('si la base todavía no tiene el informe, no es un error', async () => {
    abrir(undefined, () => RESPUESTA_SIN_FUNCION)
    expect(await screen.findByText('Todavía no está listo')).toBeVisible()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('Reportes en papel', () => {
  it('solo sale el informe: ni menú, ni barras, ni filtros, ni avisos, ni botones', async () => {
    const { contesta, user } = abrir()
    const titulo = await semana(DEL_12)
    contesta.con = () => ({ data: null, error: ERROR_SIN_SENAL })
    await user.click(screen.getByRole('button', { name: 'Actualizar' }))
    await screen.findByRole('alert')
    const enPapel = (e: Element) => e.closest('.print\\:hidden') === null
    const marco = [...document.querySelectorAll('nav, aside, button, select, fieldset, h1, [role=alert], [role=status]')]
    expect(enPapel(titulo)).toBe(true)
    expect(marco.length).toBeGreaterThan(8)
    expect(marco.filter(enPapel)).toEqual([])
  })
})
