import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PaginaIndicadores } from '../src/features/mando/PaginaIndicadores'
import { fechaHoyMexico } from '../src/lib/supabase/tipos'

const HOY = fechaHoyMexico()
const estado = vi.hoisted(() => ({ veRutinas: true, filas: [] as unknown[] }))

vi.mock('../supabase/functions/_shared/paginas', () => ({ leerTodo: async () => estado.filas }))
vi.mock('../src/lib/supabase/sesionContexto', () => {
  const sesion = { cliente: {} }
  return { useSesion: () => sesion }
})
vi.mock('../src/features/mando/useDatosMando', () => ({
  useDatosMando: () => ({
    recargar: () => undefined,
    carga: {
      estado: 'listo',
      datos: {
        hoy: HOY,
        centros: [
          {
            centro: { id: 'c1', codigo: 'VER', nombre: 'Centro Prueba' },
            veRutinas: estado.veRutinas,
            arranque: null,
            dias: [{ fecha: HOY, esperadas: 0, hechas: 0, enBorrador: 0, faltantes: 0, estado: 'sin_dato' }],
          },
        ],
      },
    },
  }),
}))

const FILA = { centro_id: 'c1', fecha: HOY, aves: 500, mortalidad: 5, porcentaje_postura: null, alimento_kg: 40 }
const AVISO = 'Tu rol no incluye ver el cumplimiento de rutinas de Centro Prueba.'

beforeEach(() => {
  estado.veRutinas = true
  estado.filas = [FILA]
})

describe('Indicadores según lo que la persona puede ver', () => {
  it('quien ve rutinas tiene la columna y el aviso de «antes del arranque»', async () => {
    render(<PaginaIndicadores />)
    expect(await screen.findByRole('columnheader', { name: 'Rutinas' })).toBeInTheDocument()
    expect(screen.getByText('Antes del arranque')).toBeInTheDocument()
    expect(screen.queryByText(AVISO)).not.toBeInTheDocument()
  })

  it('quien ve bitácoras pero no el cumplimiento conserva aves y alimento, sin la columna Rutinas', async () => {
    estado.veRutinas = false
    render(<PaginaIndicadores />)
    expect(await screen.findByText(AVISO)).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Aves' })).toBeInTheDocument()
    expect(screen.getByText('40 kg')).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Rutinas' })).not.toBeInTheDocument()
    expect(screen.queryByText('Antes del arranque')).not.toBeInTheDocument()
  })

  it('quien no ve nada del centro solo lee el aviso', async () => {
    estado.veRutinas = false
    estado.filas = []
    render(<PaginaIndicadores />)
    expect(await screen.findByText(AVISO)).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })
})
