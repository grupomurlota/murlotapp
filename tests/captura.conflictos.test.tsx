import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { vi } from 'vitest'
import { PaginaConflictos } from '../src/features/centros/PaginaConflictos'
import { db } from '../src/lib/offline/db'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import type { CentroResumen } from '../src/lib/supabase/tipos'

/* Choques de datos (RF-CEN-05): lista del centro y «Marcar revisado». Datos INVENTADOS. */

const CENTRO: CentroResumen = { id: 'c0000000-0000-4000-8000-000000000001', codigo: 'VER', nombre: 'CIIDENNA Prueba', activo: true }
const CAPTURA = 'k0000000-0000-4000-8000-000000000001'

const CONFLICTO = {
  id: 'x0000000-0000-4000-8000-000000000001',
  captura_id: CAPTURA,
  centro_id: CENTRO.id,
  campo: 'mortalidad_hembras',
  valor_a: 2,
  valor_b: 4,
  valor_final: 4,
  dispositivo_a: 'celular-a',
  dispositivo_b: 'celular-b',
  ocurrido_en: '2026-12-18T15:00:00.000Z',
  revisado_por: null,
  revisado_en: null,
}

/** Cliente mínimo: responde por tabla y registra los cambios. */
function clienteDePrueba(cambiosFila: Partial<Record<keyof typeof CONFLICTO, unknown>> = {}) {
  const cambios: Array<{ tabla: string; valores: unknown; id: unknown }> = []
  const filas: Record<string, unknown[]> = {
    conflictos_sincronizacion: [{ ...CONFLICTO, ...cambiosFila }],
    capturas: [{ id: CAPTURA, plantilla_id: 't-R-01', fecha: '2026-12-18', area_id: null, parvada_id: null }],
  }
  const cliente = {
    from(tabla: string) {
      let valores: unknown = null
      let id: unknown = null
      const consulta = {
        select: () => consulta,
        eq: (columna: string, valor: unknown) => {
          if (columna === 'id') id = valor
          return consulta
        },
        in: () => consulta,
        order: () => consulta,
        limit: () => consulta,
        update: (v: unknown) => {
          valores = v
          return consulta
        },
        then: (ok: (r: { data: unknown; error: null }) => unknown) => {
          if (valores) {
            cambios.push({ tabla, valores, id })
            return Promise.resolve({ data: [{ id }], error: null }).then(ok)
          }
          return Promise.resolve({ data: filas[tabla] ?? [], error: null }).then(ok)
        },
      }
      return consulta
    },
  }
  return { cliente: cliente as unknown as SupabaseClient, cambios }
}

function sesion(cliente: SupabaseClient): EstadoSesion {
  return {
    cliente,
    cargando: false,
    sesion: null,
    sesionSinConexion: false,
    persona: { id: 'r0000000-0000-4000-8000-000000000001' } as EstadoSesion['persona'],
    errorPerfil: false,
    reintentarPerfil: () => undefined,
    membresias: [],
    roles: ['responsable_centro'],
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

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  await db.centros.put(CENTRO)
  await db.plantillas.put({
    id: 't-R-01',
    codigo: 'R-01',
    version: 1,
    vigente: true,
    nombre: 'Bitácora diaria de reproductoras',
    modulo: 'reproductora',
    centros: ['VER'],
    frecuencia: { tipo: 'diaria' },
    frecuencia_texto: null,
    por: 'parvada',
    quien_captura: null,
    roles_captura: ['campo'],
    campos: [{ id: 'mortalidad_hembras', etiqueta: 'Hembras muertas', tipo: 'entero', unidad: 'aves' }],
    validaciones: [],
    foto: 'no',
    sop: null,
    indicador: null,
    fase: 1,
  })
  await db.sincronizaciones.put({ centroId: CENTRO.id, sincronizadoEn: '2026-12-18T12:00:00.000Z', fechaTareas: '2026-12-18' })
})

describe('Datos distintos', () => {
  it('muestra el campo, los dos valores y cuál quedó, y lo marca revisado', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { cliente, cambios } = clienteDePrueba()
    const user = userEvent.setup()
    const router = createMemoryRouter([{ path: '/centros/choques', element: <PaginaConflictos /> }], { initialEntries: ['/centros/choques'] })
    render(
      <SesionContexto.Provider value={sesion(cliente)}>
        <RouterProvider router={router} />
      </SesionContexto.Provider>,
    )

    expect(await screen.findByText('1 por revisar')).toBeInTheDocument()
    const choque = screen.getByRole('article')
    expect(within(choque).getByRole('heading', { name: 'Hembras muertas' })).toBeInTheDocument()
    expect(choque).toHaveTextContent('Bitácora diaria de reproductoras')
    // Las claves internas de la rutina no se muestran.
    expect(choque).not.toHaveTextContent('R-01')
    // Primero el valor que quedó, con su unidad, y luego el otro.
    expect(choque).toHaveTextContent(/Quedó4 aves.*No quedó2 aves/)

    await user.click(within(choque).getByRole('button', { name: /Marcar revisado/ }))
    expect(await screen.findByText('Ya revisaste estos')).toBeInTheDocument()
    expect(within(choque).getByText('Revisado')).toBeInTheDocument()
    // El botón desaparece: el foco no se pierde.
    expect(within(choque).getByRole('heading', { name: 'Hembras muertas' })).toHaveFocus()
    expect(cambios).toHaveLength(1)
    expect(cambios[0]).toMatchObject({
      tabla: 'conflictos_sincronizacion',
      id: CONFLICTO.id,
      valores: { revisado_por: 'r0000000-0000-4000-8000-000000000001' },
    })
  })

  it('si la rutina ya cambió de versión, usa los nombres de la versión con la que se capturó', async () => {
    const v1 = (await db.plantillas.get('t-R-01'))!
    await db.plantillas.bulkPut([
      { ...v1, vigente: false },
      { ...v1, id: 't-R-01-v2', version: 2, nombre: 'Bitácora nueva', campos: [] },
    ])
    const { cliente } = clienteDePrueba()
    const router = createMemoryRouter([{ path: '/centros/choques', element: <PaginaConflictos /> }], { initialEntries: ['/centros/choques'] })
    render(
      <SesionContexto.Provider value={sesion(cliente)}>
        <RouterProvider router={router} />
      </SesionContexto.Provider>,
    )
    expect(await screen.findByRole('heading', { name: 'Hembras muertas' })).toBeInTheDocument()
    expect(screen.getByRole('article')).toHaveTextContent('Bitácora diaria de reproductoras')
  })

  it('con 1, la unidad va en singular', async () => {
    const { cliente } = clienteDePrueba({ valor_a: 1 })
    const router = createMemoryRouter([{ path: '/centros/choques', element: <PaginaConflictos /> }], { initialEntries: ['/centros/choques'] })
    render(
      <SesionContexto.Provider value={sesion(cliente)}>
        <RouterProvider router={router} />
      </SesionContexto.Provider>,
    )
    expect(await screen.findByText('1 ave')).toBeInTheDocument()
  })
})
