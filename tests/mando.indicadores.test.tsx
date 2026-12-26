import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PaginaIndicadores } from '../src/features/mando/PaginaIndicadores'
import { fechaHoyMexico } from '../src/lib/supabase/tipos'

const HOY = fechaHoyMexico()
const estado = vi.hoisted(() => ({
  veRutinas: true,
  arranque: null as string | null,
  dia: {} as Record<string, unknown>,
  filas: [] as unknown[],
  alertas: [] as unknown[],
  falla: false,
  cargaFalla: false,
  lecturas: 0,
  recargar: vi.fn(),
}))

vi.mock('../supabase/functions/_shared/paginas', () => ({
  leerTodo: async () => {
    estado.lecturas += 1
    if (estado.falla) throw new Error('sin señal')
    return estado.filas
  },
}))
vi.mock('../src/lib/supabase/sesionContexto', () => {
  const sesion = { cliente: {}, roles: [] }
  return { useSesion: () => sesion }
})
vi.mock('../src/features/mando/useDatosMando', () => ({
  useDatosMando: () => ({
    recargar: estado.recargar,
    actualizando: false,
    fallo: false,
    carga: estado.cargaFalla
      ? { estado: 'error', mensaje: 'Falta configurar la conexión con la base.' }
      : {
          estado: 'listo',
          datos: {
            hoy: HOY,
            leido: new Date().toISOString(),
            alertas: estado.alertas,
            centros: [
              {
                centro: { id: 'c1', codigo: 'VER', nombre: 'Centro Prueba' },
                veRutinas: estado.veRutinas,
                arranque: estado.arranque,
                dias: [{ fecha: HOY, esperadas: 0, hechas: 0, tardias: 0, enBorrador: 0, faltantes: 0, estado: 'sin_dato', ...estado.dia }],
              },
            ],
          },
        },
  }),
}))

// Red enlaza así: con el centro ya elegido.
const abrir = () =>
  render(
    <MemoryRouter initialEntries={['/mando/indicadores?centro=VER']}>
      <PaginaIndicadores />
    </MemoryRouter>,
  )

const FILA = { centro_id: 'c1', fecha: HOY, aves: 500, mortalidad: 5, porcentaje_postura: null, alimento_kg: 40 }
const AVISO = 'Tu rol no incluye ver el cumplimiento de rutinas de Centro Prueba.'

beforeEach(() => {
  estado.veRutinas = true
  estado.arranque = null
  estado.dia = {}
  estado.filas = [FILA]
  estado.alertas = []
  estado.falla = false
  estado.cargaFalla = false
  estado.lecturas = 0
  estado.recargar.mockClear()
})

describe('Indicadores según lo que la persona puede ver', () => {
  it('quien ve rutinas tiene la columna y el aviso de «antes del arranque»', async () => {
    abrir()
    expect(await screen.findByRole('columnheader', { name: 'Rutinas' })).toBeInTheDocument()
    expect(screen.getByText('Antes del arranque')).toBeInTheDocument()
    expect(screen.queryByText(AVISO)).not.toBeInTheDocument()
  })

  it('quien ve bitácoras pero no el cumplimiento conserva aves y alimento, sin la columna Rutinas', async () => {
    estado.veRutinas = false
    abrir()
    expect(await screen.findByText(AVISO)).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Aves' })).toBeInTheDocument()
    expect(screen.getByText('40 kg')).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Rutinas' })).not.toBeInTheDocument()
    expect(screen.queryByText('Antes del arranque')).not.toBeInTheDocument()
  })

  it('quien no ve nada del centro lee por qué y puede salir de ahí', async () => {
    estado.veRutinas = false
    estado.filas = []
    abrir()
    expect(await screen.findByText('Tu rol no incluye el detalle diario de Centro Prueba')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ver toda la red' })).toHaveAttribute('href', '/mando/indicadores')
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })
})

describe('Indicadores: rutinas capturadas después de su día', () => {
  it('dice cuántas fueron; si no hay, no dice nada', async () => {
    estado.arranque = HOY
    estado.dia = { esperadas: 4, hechas: 4, tardias: 1 }
    const { unmount } = abrir()
    expect(await screen.findByRole('cell', { name: '4 de 4, 1 después de su día' })).toBeInTheDocument()
    // En celular va en el segundo renglón del día.
    expect(screen.getByText('500 aves, 40 kg de alimento, 4 de 4 rutinas, 1 después de su día')).toBeInTheDocument()
    unmount()
    estado.dia = { esperadas: 4, hechas: 4, tardias: 0 }
    abrir()
    expect(await screen.findByRole('cell', { name: '4 de 4' })).toBeInTheDocument()
    expect(screen.queryByText(/después/)).not.toBeInTheDocument()
  })
})

describe('Indicadores: lo que se sale de su límite y la hora de los datos', () => {
  const alerta = { clave: 'a', centro_id: 'c1', indicador: 'mortalidad_diaria', fecha: HOY, severidad: 'critica', valor: 2.59, lugar: 'REP-DEMO-01' }

  it('marca la celda con la palabra y dice qué parvada y cuánto', async () => {
    estado.alertas = [alerta, { ...alerta, clave: 'b', centro_id: 'otro', lugar: 'REP-OTRA-01' }]
    abrir()
    const celda = (await screen.findByText('Crítica')).closest('td')!
    expect(celda).toHaveTextContent('1 %Crítica' + 'REP-DEMO-01 2.59 %')
    expect(screen.queryByText('REP-OTRA-01')).not.toBeInTheDocument()
    expect(screen.getByText(/^Mortalidad fuera de límite el /)).toBeInTheDocument()
  })

  it('sin nada fuera de límite no marca nada', async () => {
    abrir()
    expect(await screen.findByText('Ningún día con mortalidad fuera de límite.')).toBeInTheDocument()
    expect(within(screen.getByRole('table')).queryByText(/Crítica|Aviso/)).not.toBeInTheDocument()
  })

  it('la mortalidad y la postura van primero; sin datos de postura no hay columna vacía', async () => {
    estado.filas = [{ ...FILA, porcentaje_postura: 80 }]
    const { unmount } = abrir()
    await screen.findByRole('table')
    expect(screen.getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['Día', 'Mortalidad', 'Postura', 'Aves', 'Alimento', 'Rutinas'])
    unmount()
    estado.filas = [FILA]
    abrir()
    await screen.findByRole('table')
    expect(screen.queryByRole('columnheader', { name: 'Postura' })).not.toBeInTheDocument()
  })

  it('la postura del centro cuenta cada parvada según sus gallinas; si no se sabe cuántas son, promedio simple', async () => {
    const parvadas = [{ ...FILA, porcentaje_postura: 80 }, { ...FILA, porcentaje_postura: 60 }]
    estado.filas = [{ ...parvadas[0], hembras: 100 }, { ...parvadas[1], hembras: 300 }]
    const { unmount } = abrir()
    expect(await screen.findByRole('cell', { name: '65 %' })).toBeInTheDocument()
    expect(screen.getByText(/cada parvada cuenta según sus gallinas presentes\. «Crítica»/)).toBeInTheDocument()
    unmount()
    for (const filas of [parvadas, [{ ...parvadas[0], hembras: 100 }, { ...parvadas[1], hembras: null }]]) {
      estado.filas = filas
      const { unmount: cerrar } = abrir()
      expect(await screen.findByRole('cell', { name: '70 %' })).toBeInTheDocument()
      expect(screen.getByText(/la postura es el promedio de sus parvadas\./)).toBeInTheDocument()
      cerrar()
    }
  })

  it('la celda de postura marca también la parvada que bajó contra su promedio', async () => {
    estado.filas = [{ ...FILA, porcentaje_postura: 60, hembras: 200 }]
    estado.alertas = [{ ...alerta, clave: 'c', indicador: 'caida_postura', severidad: 'aviso', valor: 15 }]
    abrir()
    const celda = (await screen.findByText('Aviso')).closest('td')!
    expect(celda).toHaveTextContent(/^60 %Aviso\s?REP-DEMO-01 bajó 15 puntos$/)
    expect(screen.getByText(/^Postura fuera de límite el /)).toBeInTheDocument()
  })

  it('«Actualizar» vuelve a leer las rutinas y también las aves', async () => {
    abrir()
    await screen.findByText('500')
    expect(screen.getByText(/^Datos leídos hoy a las \d+:\d\d$/)).toBeInTheDocument()
    estado.filas = [{ ...FILA, aves: 480 }]
    await userEvent.setup().click(screen.getByRole('button', { name: 'Actualizar' }))
    expect(await screen.findByText('480')).toBeInTheDocument()
    expect(estado.recargar).toHaveBeenCalledTimes(1)
    expect(estado.lecturas).toBe(2)
  })

  it('si no se puede actualizar, avisa y deja los datos que había', async () => {
    abrir()
    await screen.findByText('500')
    estado.falla = true
    await userEvent.setup().click(screen.getByRole('button', { name: 'Actualizar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo actualizar')
    expect(screen.getByText('500')).toBeInTheDocument()
  })

  it('si no se pudo leer al abrir, se puede volver a intentar', async () => {
    estado.falla = true
    abrir()
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudieron leer los indicadores')
    estado.falla = false
    await userEvent.setup().click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText('500')).toBeInTheDocument()
  })

  it('un error de la red se dice aunque las aves sigan sin llegar', async () => {
    estado.cargaFalla = true
    abrir()
    expect(screen.getByRole('alert')).toHaveTextContent('Falta configurar la conexión con la base.')
    await screen.findByRole('alert')
  })
})
