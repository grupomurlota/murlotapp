import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { LayoutMando } from '../src/features/mando/LayoutMando'
import { PaginaAlertas } from '../src/features/mando/PaginaAlertas'
import { PaginaRed } from '../src/features/mando/PaginaRed'
import { sumarDiasFecha } from '../src/lib/dominio/fechas'
import type { RolApp } from '../src/lib/supabase/roles'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import { recargarSinPerder } from '../src/lib/actualizacion'
import { PLANTILLAS_FASE_1 } from '../src/lib/routines/plantillasFase1'
import { idTarea } from '../src/lib/routines/tareas'
import { fechaHoyMexico } from '../src/lib/supabase/tipos'
import { crearClienteFalso, ERROR_SIN_SENAL } from './apoyo/clienteFalso'

/* Red y Alertas del Mando. Datos INVENTADOS. */
const HOY = fechaHoyMexico()
const hace = (dias: number) => sumarDiasFecha(HOY, -dias)
const CENTROS = [
  { id: 'c1', codigo: 'CDMX', nombre: 'Prueba', activo: true },
  { id: 'c2', codigo: 'VER', nombre: 'Demo', activo: true },
  { id: 'c3', codigo: 'COL', nombre: 'Inactivo', activo: false },
]
const base = { umbral: 1, severidad: 'critica', por_definir: true, roles_aviso: ['mvz'], estado: 'abierta', accion: null, atendida_por: null, atendida_en: null }
const mortalidad = (parvada: string, centro: string, dias: number, valor: number, cambios = {}) => ({
  ...base, clave: `mortalidad_diaria:${parvada}:${hace(dias)}`, indicador: 'mortalidad_diaria', centro_id: centro, parvada_id: parvada, lugar: `REP-${parvada.toUpperCase()}-01`, fecha: hace(dias), valor, ...cambios,
})
const DOMI = [mortalidad('domi', 'c2', 2, 2.58), mortalidad('domi', 'c2', 13, 3.28)]
const CRE = mortalidad('cre', 'c1', 3, 1.85)
const AVISO = { ...mortalidad('domi', 'c2', 5, 0.5), severidad: 'aviso' }

function abrir(ruta: string, { alertas = [...DOMI, CRE, AVISO] as unknown[], roles = ['direccion'] as RolApp[], veRutinas = true, error = null as unknown, tablas = {} as Record<string, unknown[]> } = {}) {
  const { cliente, control } = crearClienteFalso({ tablas: { centros: CENTROS, v_alertas: alertas, ...tablas }, errorConsultas: error })
  control.respuestasRpc.arranque_centros = { data: CENTROS.map((c) => ({ centro_id: c.id, ve_rutinas: veRutinas, arranque: c.activo ? hace(20) : null })), error: null }
  const guardado = { error: null as unknown }
  const upsert = vi.fn(async (_fila: Record<string, unknown>, _opciones: unknown) => guardado)
  const conGuardar = { ...cliente, from: (tabla: string) => Object.assign(cliente.from(tabla), { upsert }) } as unknown as SupabaseClient
  const sesion = { cliente: conGuardar, roles, persona: null, membresias: [], centros: [], sesion: null } as unknown as EstadoSesion
  const router = createMemoryRouter(
    [
      {
        element: <LayoutMando />,
        children: [
          { path: '/mando/red', element: <PaginaRed />, handle: { titulo: 'Red', tituloPropio: true } },
          { path: '/mando/alertas', element: <PaginaAlertas />, handle: { titulo: 'Alertas' } },
          { path: '/mando/*', element: <p>Otra pantalla</p>, handle: { titulo: 'Otra' } },
        ],
      },
    ],
    { initialEntries: [ruta] },
  )
  render(
    <SesionContexto value={sesion}>
      <RouterProvider router={router} />
    </SesionContexto>,
  )
  return { control, upsert, guardado, user: userEvent.setup() }
}
const titulo = (name: string) => screen.findByRole('heading', { level: 1, name })
const amarillos = () => [...document.querySelectorAll('main .bg-yema')]

describe('Red', () => {
  it('abre con el estado de la red, un solo botón amarillo y el motivo de cada centro', async () => {
    abrir('/mando/red')
    expect(await titulo('Tres alertas críticas en dos centros')).toBeInTheDocument()
    expect(amarillos()).toEqual([screen.getByRole('link', { name: 'Atender alertas' })])
    const demo = screen.getByRole('region', { name: 'CIIDENNA Demo' })
    expect(within(demo).getByText('2 críticas')).toBeInTheDocument()
    expect(within(demo).getByText('Mortalidad alta en', { exact: false })).toHaveTextContent('Mortalidad alta en REP-DOMI-01: 3.28 %, 2 días')
    expect(within(demo).getByRole('link', { name: 'Ver sus 3 alertas de CIIDENNA Demo' })).toHaveAttribute('href', '/mando/alertas?centro=VER')
    expect(screen.getByText('Sin usar la app todavía: Inactivo.')).toBeInTheDocument()
  })

  it('«Primero estas» lleva a esa alerta, ya abierta', async () => {
    const { user } = abrir('/mando/red')
    const primeras = await screen.findByRole('region', { name: 'Primero estas' })
    expect(within(primeras).getAllByRole('listitem')).toHaveLength(2)
    await user.click(within(primeras).getByRole('link', { name: /^Atender Mortalidad en Prueba/ }))
    const fila = await screen.findByRole('button', { name: /^Atender REP-CRE-01/, expanded: true })
    await waitFor(() => expect(fila).toHaveFocus())
    expect(screen.getByLabelText('Qué se hizo')).toBeInTheDocument()
  })

  it('sin alertas no hay botón amarillo ni lista', async () => {
    abrir('/mando/red', { alertas: [] })
    expect(await titulo('No hay alertas abiertas')).toBeInTheDocument()
    expect(amarillos()).toEqual([])
    expect(screen.queryByRole('region', { name: 'Primero estas' })).not.toBeInTheDocument()
  })

  it('dice cuántas rutinas de la semana se capturaron después; si no hay, no dice nada', async () => {
    const cierre = { id: idTarea('c2', 'R-19', hace(1)), centro_id: 'c2', fecha: hace(1), estado: 'enviada' }
    const tablas = { plantillas_rutina: PLANTILLAS_FASE_1.filter((p) => p.codigo === 'R-19'), tareas_rutina: [cierre] }
    const { control, user } = abrir('/mando/red', { alertas: [], tablas: { ...tablas, v_tareas_tardias: [{ tarea_id: cierre.id, centro_id: 'c2', fecha: hace(1) }] } })
    const demo = await screen.findByRole('region', { name: 'CIIDENNA Demo' })
    expect(within(demo).getByText('1 capturada después')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'CIIDENNA Prueba' })).queryByText(/después/)).not.toBeInTheDocument()
    control.tablas.v_tareas_tardias = []
    await user.click(screen.getByRole('button', { name: 'Actualizar' }))
    await waitFor(() => expect(screen.queryByText(/capturadas? después/)).not.toBeInTheDocument())
  })

  it('quien no ve rutinas ni alertas no lee que no hay alertas', async () => {
    abrir('/mando/red', { alertas: [], veRutinas: false, roles: ['administracion'] })
    expect(await screen.findAllByText('Tu rol no incluye ver el cumplimiento de rutinas de este centro.')).toHaveLength(2)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Red de centros')
    expect(screen.queryByText(/No hay alertas|Sin usar la app/)).not.toBeInTheDocument()
  })

  it('si falla al abrir lo dice, con su título, y se puede volver a intentar', async () => {
    const { control, user } = abrir('/mando/red', { error: ERROR_SIN_SENAL })
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo leer la red')
    expect(screen.getByRole('heading', { level: 1, name: 'Red de centros' })).toBeInTheDocument()
    control.errorConsultas = null
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await titulo('Tres alertas críticas en dos centros')).toBeInTheDocument()
  })

  it('si falla al actualizar, avisa y deja los datos que había', async () => {
    const { control, user } = abrir('/mando/red')
    await titulo('Tres alertas críticas en dos centros')
    control.errorConsultas = ERROR_SIN_SENAL
    await user.click(screen.getByRole('button', { name: 'Actualizar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo actualizar')
    expect(await titulo('Tres alertas críticas en dos centros')).toBeInTheDocument()
  })
})

describe('Datos al día', () => {
  const volverALaVentana = () => act(() => void document.dispatchEvent(new Event('visibilitychange')))

  it('al volver a la ventana se leen otra vez, solo si ya son viejos', async () => {
    const { control } = abrir('/mando/red')
    await titulo('Tres alertas críticas en dos centros')
    control.errorConsultas = ERROR_SIN_SENAL
    volverALaVentana()
    expect(screen.queryByText('Leyendo los datos otra vez…')).not.toBeInTheDocument()
    const ahora = Date.now()
    const reloj = vi.spyOn(Date, 'now').mockReturnValue(ahora + 6 * 60_000)
    // El título sale un instante antes de que la pantalla empiece a escuchar: se vuelve hasta que escuche.
    await waitFor(() => {
      volverALaVentana()
      expect(screen.getByText('Leyendo los datos otra vez…')).toBeInTheDocument()
    })
    reloj.mockRestore()
    // No llegó nada nuevo: lo dice y deja lo que había.
    expect(await screen.findByText('No se pudo actualizar')).toBeInTheDocument()
    expect(await titulo('Tres alertas críticas en dos centros')).toBeInTheDocument()
  })
})

describe('Alertas', () => {
  it('un renglón por parvada; los avisos esperan y los límites provisionales se dicen una vez', async () => {
    const { user } = abrir('/mando/alertas')
    expect(await titulo('Dos parvadas en alerta crítica')).toBeInTheDocument()
    expect(screen.getAllByText(/provisional/i)).toHaveLength(1)
    // Enlace con zona táctil de 48 px, en su propio renglón.
    const limites = screen.getByRole('link', { name: 'Ver los límites' })
    expect(limites).toHaveAttribute('href', '/mando/administracion/umbrales')
    expect(limites.className.split(' ')).toEqual(expect.arrayContaining(['min-h-12', 'underline']))
    expect(limites.closest('p')).toBeNull()
    const criticas = screen.getByRole('region', { name: 'Críticas' })
    expect(within(criticas).getAllByRole('button')).toHaveLength(2)
    expect(within(criticas).getByRole('button', { name: /^Atender REP-DOMI-01/ })).toHaveTextContent('Mortalidad alta, 2 díasDemo, desde hace 13 días3.28 %límite 1 %')
    expect(screen.queryByRole('region', { name: 'Avisos' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Ver el aviso' }))
    expect(within(screen.getByRole('region', { name: 'Avisos' })).getByRole('button', { name: /^Atender REP-DOMI-01/ })).toHaveFocus()
  })

  it('Compras tiene Administración en el menú, pero no el enlace a los límites', async () => {
    abrir('/mando/alertas', { roles: ['compras'] })
    expect(await screen.findByText(/Los límites son provisionales/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Ver los límites' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Administración' })).toHaveAttribute('href', '/mando/administracion')
  })

  it('«Atender la más antigua» abre ese día y guarda solo esa alerta, con su clave', async () => {
    const { user, upsert, control } = abrir('/mando/alertas')
    await user.click(await screen.findByRole('button', { name: 'Atender la más antigua' }))
    // Un solo amarillo: ahora es el del formulario.
    expect(amarillos()).toEqual([screen.getByRole('button', { name: 'Marcar atendida' })])
    await user.click(screen.getByRole('button', { name: 'Marcar atendida' }))
    expect(upsert).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Qué se hizo')).toHaveFocus()
    expect(screen.getByText('Escribe qué se hizo.')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Qué se hizo'), '  Se revisó la caseta ')
    control.tablas.v_alertas = [DOMI[0], { ...DOMI[1], estado: 'atendida', accion: 'Se revisó la caseta' }, CRE, AVISO]
    await user.click(screen.getByRole('button', { name: 'Marcar atendida' }))
    expect(upsert.mock.calls).toEqual([
      [{ clave: DOMI[1]!.clave, centro_id: 'c2', indicador: 'mortalidad_diaria', estado: 'atendida', accion: 'Se revisó la caseta' }, { onConflict: 'clave' }],
    ])
    const aviso = await screen.findByText(/^REP-DOMI-01, .+: alerta atendida\.$/)
    expect(aviso.closest('[tabindex="-1"]')).toHaveFocus()
    expect(await screen.findByText('2 alertas críticas y 1 aviso por atender.')).toBeInTheDocument()
  })

  it('cada día se atiende por separado y su botón dice cuál es', async () => {
    const { user } = abrir('/mando/alertas')
    await user.click(await screen.findByRole('button', { name: /^Atender REP-DOMI-01/ }))
    const dias = screen.getAllByRole('button', { name: /^Atender REP-DOMI-01, \d+ \w+$/ })
    expect(dias).toHaveLength(2)
    expect(new Set(dias.map((b) => b.textContent)).size).toBe(2)
    await user.click(dias[0]!)
    expect(screen.getByLabelText('Qué se hizo')).toHaveFocus()
  })

  it('lo escrito no se pierde al cerrar el renglón, filtrar, actualizar ni si falla el guardado', async () => {
    const { user, guardado } = abrir('/mando/alertas')
    const fila = () => screen.findByRole('button', { name: /^Atender REP-CRE-01/ })
    await user.click(await fila())
    await user.type(screen.getByLabelText('Qué se hizo'), 'A medio escribir')
    await user.click(await fila())
    expect(await fila()).toHaveTextContent('Texto sin guardar')
    await user.click(screen.getByRole('radio', { name: 'Atendidas' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Alertas atendidas' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Ver todas las abiertas' }))
    await user.click(screen.getByRole('button', { name: 'Actualizar' }))
    await user.click(await fila())
    expect(screen.getByLabelText('Qué se hizo')).toHaveValue('A medio escribir')
    guardado.error = { code: '42501' }
    await user.click(screen.getByRole('button', { name: 'Cerrar alerta' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No tienes permiso para atender alertas de este centro.')
    expect(screen.getByLabelText('Qué se hizo')).toHaveValue('A medio escribir')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(await fila()).toHaveFocus()
    await user.click(await fila())
    expect(screen.getByLabelText('Qué se hizo')).toHaveValue('A medio escribir')
  })

  it('tras cancelar y volver a abrir, lo escrito detiene otra vez una versión nueva de la app', async () => {
    const { user } = abrir('/mando/alertas', { alertas: [CRE] })
    const fila = () => screen.findByRole('button', { name: /^Atender REP-CRE-01/ })
    await user.click(await fila())
    await user.type(screen.getByLabelText('Qué se hizo'), 'Se cambió el agua')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    await user.click(await fila())
    expect(screen.getByLabelText('Qué se hizo')).toHaveValue('Se cambió el agua')
    const recargar = vi.fn()
    try {
      // Llega una versión nueva con ese texto a la vista: la página no se recarga.
      act(() => recargarSinPerder(recargar))
      expect(recargar).not.toHaveBeenCalled()
      // Cancelado otra vez, ya no la detiene. La recarga espera unos segundos; aquí no se espera.
      await user.click(screen.getByRole('button', { name: 'Cancelar' }))
      expect(await fila()).not.toHaveTextContent('Texto sin guardar')
    } finally {
      recargarSinPerder(() => undefined)
    }
  })

  describe('si se abre otra alerta mientras una se guarda', () => {
    /** Escribe en REP-CRE-01, la manda a guardar sin que termine y se pone a escribir en un día de REP-DOMI-01. */
    async function guardarYAbrirOtra(error: unknown) {
      const montado = abrir('/mando/alertas')
      const { user, upsert, guardado } = montado
      await user.click(await screen.findByRole('button', { name: /^Atender REP-CRE-01/ }))
      await user.type(screen.getByLabelText('Qué se hizo'), 'Se cambió el agua')
      let terminar!: () => void
      upsert.mockImplementationOnce(async () => {
        await new Promise<void>((listo) => (terminar = listo))
        return { error } as typeof guardado
      })
      await user.click(screen.getByRole('button', { name: 'Marcar atendida' }))
      await user.click(screen.getByRole('button', { name: /^Atender REP-DOMI-01/, expanded: false }))
      expect(screen.getByRole('button', { name: /^Atender REP-CRE-01/ })).toHaveTextContent('Guardando…')
      await user.click(screen.getAllByRole('button', { name: /^Atender REP-DOMI-01, \d+ \w+$/ })[0]!)
      await user.type(screen.getByLabelText('Qué se hizo'), 'Escribiendo la otra')
      await act(async () => terminar())
      return montado
    }

    it('y sale bien: lo dice sin cerrar la que se está escribiendo ni quitarle el foco', async () => {
      await guardarYAbrirOtra(null)
      expect(await screen.findByText(/^REP-CRE-01, .+: alerta atendida\.$/)).toBeInTheDocument()
      expect(screen.getByLabelText('Qué se hizo')).toHaveValue('Escribiendo la otra')
      expect(screen.getByLabelText('Qué se hizo')).toHaveFocus()
    })

    it('y falla: se avisa, el renglón lo marca y al abrirlo están el error y el texto', async () => {
      const { user, upsert } = await guardarYAbrirOtra({ code: 'XX', message: 'sin red' })
      // No se interrumpe lo que se está escribiendo.
      expect(screen.getByLabelText('Qué se hizo')).toHaveValue('Escribiendo la otra')
      expect(screen.getByLabelText('Qué se hizo')).toHaveFocus()
      expect(screen.getByRole('alert')).toHaveTextContent(/^No se pudo guardar lo que escribiste en REP-CRE-01, .+\. Tu texto sigue ahí\.$/)
      const fila = screen.getByRole('button', { name: /^Atender REP-CRE-01/ })
      expect(fila).toHaveTextContent('No se guardó')
      expect(screen.queryByText(/alerta atendida/)).not.toBeInTheDocument()

      await user.click(fila)
      expect(screen.getByLabelText('Qué se hizo')).toHaveValue('Se cambió el agua')
      expect(screen.getByRole('alert')).toHaveTextContent('No se pudo guardarRevisa tu conexión e inténtalo de nuevo. Tu texto sigue aquí.')
      // Se puede volver a intentar, y entonces sí queda.
      await user.click(screen.getByRole('button', { name: 'Marcar atendida' }))
      expect(upsert).toHaveBeenCalledTimes(2)
      expect(await screen.findByText(/^REP-CRE-01, .+: alerta atendida\.$/)).toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('en otro día de la misma parvada, el error se queda junto a su día', async () => {
      const { user, upsert, guardado } = abrir('/mando/alertas')
      await user.click(await screen.findByRole('button', { name: /^Atender REP-DOMI-01/ }))
      const dias = () => screen.getAllByRole('button', { name: /^Atender REP-DOMI-01, \d+ \w+$/ })
      await user.click(dias()[0]!)
      await user.type(screen.getByLabelText('Qué se hizo'), 'Primer día')
      let terminar!: () => void
      upsert.mockImplementationOnce(async () => {
        await new Promise<void>((listo) => (terminar = listo))
        return { error: { code: '42501' } } as unknown as typeof guardado
      })
      await user.click(screen.getByRole('button', { name: 'Marcar atendida' }))
      // El otro día sigue con su botón «Atender»: el primero cambió por el formulario.
      await user.click(dias()[0]!)
      await user.type(screen.getByLabelText('Qué se hizo'), 'Segundo día')
      await act(async () => terminar())
      expect(screen.getByRole('alert')).toHaveTextContent('No se pudo guardar lo que escribisteNo tienes permiso para atender alertas de este centro.')
      expect(screen.getByLabelText('Qué se hizo')).toHaveValue('Segundo día')
      expect(screen.getByLabelText('Qué se hizo')).toHaveFocus()
    })
  })

  it('filtra por centro (también desde Red) y por las que le tocan', async () => {
    const { user } = abrir('/mando/alertas?centro=CDMX')
    expect(await titulo('Una parvada en alerta crítica')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /REP-DOMI-01/ })).not.toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: 'Solo las que me tocan' }))
    expect(screen.getByText('No hay alertas con estos filtros')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Ver todas las abiertas' }))
    expect(await titulo('Dos parvadas en alerta crítica')).toBeInTheDocument()
  })

  it('quien no atiende ve el detalle, sin botones para atender', async () => {
    const { user } = abrir('/mando/alertas', { roles: ['compras'] })
    await user.click(await screen.findByRole('button', { name: /^Ver REP-CRE-01/ }))
    expect(screen.getByText(/1\.85 %, el límite es 1 %/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Atender/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Ver los límites' })).not.toBeInTheDocument()
  })

  it('una caída de postura dice cuánto bajó y contra qué promedio', async () => {
    const caida = { ...mortalidad('domi', 'c2', 1, 0), clave: `caida_postura:domi:${hace(1)}`, indicador: 'caida_postura', severidad: 'aviso', valor: '15.0', umbral: '10', referencia: '75.0' }
    const { user } = abrir('/mando/alertas', { alertas: [caida] })
    const fila = await screen.findByRole('button', { name: /^Atender REP-DOMI-01/ })
    expect(fila).toHaveTextContent('Caída de postura, ayerDemo15 puntoslímite 10 puntos')
    await user.click(fila)
    expect(screen.getByText(/Bajó 15 puntos: 60 % contra 75 % de promedio/)).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent(/undefined|NaN/)
  })

  it('una alerta de un indicador que esta versión no conoce no aparece ni rompe la pantalla', async () => {
    abrir('/mando/alertas', { alertas: [CRE, { ...CRE, clave: `algo_nuevo:cre:${hace(3)}`, indicador: 'algo_nuevo' }] })
    expect(await titulo('Una parvada en alerta crítica')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /^Atender REP-CRE-01/ })).toHaveLength(1)
  })

  it('sin nada abierto lo dice, sin botón amarillo', async () => {
    abrir('/mando/alertas', { alertas: [] })
    expect(await screen.findByText('Nada por atender')).toBeInTheDocument()
    expect(amarillos()).toEqual([])
  })
})
