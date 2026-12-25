import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { vi } from 'vitest'
import { LayoutMando } from '../src/features/mando/LayoutMando'
import { PaginaIndicadores } from '../src/features/mando/PaginaIndicadores'
import { PaginaRed } from '../src/features/mando/PaginaRed'
import { cargarTablero } from '../src/features/mando/useTablero'
import type { Alerta } from '../src/features/mando/useDatosMando'
import { fraseDeCriticas, topeDeEscala, tramosConDato } from '../src/features/mando/vistaTablero'
import { sumarDiasFecha } from '../src/lib/dominio/fechas'
import type { BloqueRed, CentroRed, IndicadoresRed, SemanaCentro } from '../src/lib/mando/tablero'
import type { RolApp } from '../src/lib/supabase/roles'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import { crearClienteFalso, ERROR_SIN_SENAL, RESPUESTA_SIN_FUNCION, type Respuesta } from './apoyo/clienteFalso'

/* Mando → Indicadores: toda la red por semana. Datos INVENTADOS. Hoy es lunes 14 de diciembre de 2026. */
const HOY = '2026-12-14'
const COMPLETA = '2026-12-12'
const EN_CURSO = '2026-12-19'
const CENTROS = [
  { id: 'c1', codigo: 'VER', nombre: 'Alfa', activo: true },
  { id: 'c2', codigo: 'CDMX', nombre: 'Beta', activo: true },
]
const PRODUCCION: BloqueRed[] = ['produccion', 'incubacion', 'crecimiento', 'sanidad', 'bodega', 'informe']

/** Alfa pone 700 + 10 por semana de 1000 gallinas; `hueco` es una semana sin captura. */
function semanaDe(corte: string, i: number, sin: readonly BloqueRed[], hueco: boolean): SemanaCentro {
  const ve = (b: BloqueRed) => !sin.includes(b)
  const huevo = hueco ? null : 700 + 10 * i
  return {
    corte,
    produccion: ve('produccion')
      ? {
          hembras: 1000, machos: 100, mortalidad: 2, mortalidad_num: 2, mortalidad_den: 1000, huevo_reproductoras: huevo, postura_num: huevo, postura_den: huevo === null ? null : 1000,
          incubable_num: null, incubable_den: null, huevo_ponedoras: null, alimento_kg: 500, dias_bitacora: hueco ? 0 : 6, dias_posibles: 7,
        }
      : null,
    incubacion: ve('incubacion') ? { lotes: 1, huevos_cargados: 500, nacidos: 400, nacimiento_num: 400, nacimiento_den: 500 } : null,
    crecimiento: null,
    sanidad: ve('sanidad') ? { tocaban: 3, a_tiempo: 1, tarde: 1, por_aplicar: 0, atrasadas: 1, sin_registro: 0 } : null,
    logistica: { acopio: ve('acopio') ? { recepciones: 2, piezas: 900, merma_num: 9, merma_den: 900 } : null, entregas: ve('entregas') ? { hechas: 4, con_incidencia: 1 } : null, vehiculos: null },
    informe: ve('informe') ? { firmado: true, firmado_en: `${corte}T16:00:00Z`, a_tiempo: true } : null,
  }
}

function red(corte: string, cuantas: number, { sin = [] as BloqueRed[], hueco = '' } = {}): IndicadoresRed {
  const semanas = Array.from({ length: cuantas }, (_, i) => sumarDiasFecha(corte, -7 * (cuantas - 1 - i)))
  const base = { sin_permiso: sin, al_dia: { dias_alimento: sin.includes('bodega') ? null : { existencia_kg: 700, consumo_diario_kg: 70 }, cumplen_12_semanas: null } }
  const centros: CentroRed[] = [
    { ...base, id: 'c1', codigo: 'VER', nombre: 'Alfa', arrancado: true, arranque: '2026-01-01', semanas: semanas.map((c, i) => semanaDe(c, i, sin, c === hueco)) },
    { ...base, id: 'c2', codigo: 'CDMX', nombre: 'Beta', arrancado: false, arranque: null, semanas: [], al_dia: { dias_alimento: null, cumplen_12_semanas: null } },
  ]
  return {
    version: 1, hoy: HOY, corte, centros,
    semanas: semanas.map((c) => ({ corte: c, desde: sumarDiasFecha(c, -7), hasta: sumarDiasFecha(c, -1), semana_iso: 1, en_curso: c > HOY, dias: c > HOY ? 3 : 7 })),
  }
}

interface Opciones {
  ruta?: string
  roles?: RolApp[]
  responde?: (corte: string, semanas: number) => Respuesta
  alertas?: unknown[]
  veRutinas?: boolean
}
function abrir({ ruta = '/mando/indicadores', roles = ['direccion'], responde = (c, n) => ({ data: red(c, n), error: null }), alertas = [], veRutinas = true }: Opciones = {}) {
  const { cliente, control } = crearClienteFalso({
    tablas: {
      centros: CENTROS,
      v_alertas: alertas,
      movimientos_caja: [
        { id: 'm1', centro_id: 'c1', categoria: 'combustible', tipo: 'gasto', monto: '100.10' },
        { id: 'm2', centro_id: 'c1', categoria: 'combustible', tipo: 'gasto', monto: '50.20' },
        { id: 'm3', centro_id: 'c1', categoria: 'reposicion', tipo: 'ingreso', monto: '300' },
      ],
    },
  })
  control.respuestasRpc.arranque_centros = { data: CENTROS.map((c) => ({ centro_id: c.id, ve_rutinas: veRutinas, arranque: c.id === 'c1' ? '2026-01-01' : null })), error: null }
  const pedidos: string[] = []
  const contesta = { con: responde }
  const rpc = async (nombre: string, args: { p_corte: string; p_semanas: number }) => {
    if (nombre !== 'indicadores_red') return (cliente as unknown as SupabaseClient).rpc(nombre)
    pedidos.push(`${args.p_corte} ${args.p_semanas}`)
    return contesta.con(args.p_corte, args.p_semanas)
  }
  const sesion = { cliente: { ...cliente, rpc }, roles, persona: null, membresias: [], centros: [], sesion: null } as unknown as EstadoSesion
  const router = createMemoryRouter(
    [
      {
        element: <LayoutMando />,
        children: [
          { path: '/mando/red', element: <PaginaRed />, handle: { titulo: 'Red', tituloPropio: true } },
          { path: '/mando/indicadores', element: <PaginaIndicadores />, handle: { titulo: 'Indicadores' } },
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
  return { router, pedidos, contesta, cliente, user: userEvent.setup() }
}
const seccion = (nombre: string) => screen.findByRole('region', { name: nombre })
const cifra = (donde: HTMLElement, nombre: string) => within(donde).getByText(nombre, { selector: 'dt' }).parentElement!

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(`${HOY}T18:00:00Z`))
})
afterEach(() => vi.useRealTimers())

describe('Toda la red: la semana', () => {
  it('abre en la última completa con 12 semanas y la compara en palabras', async () => {
    const { pedidos } = abrir()
    const toda = await seccion('Toda la red')
    expect(pedidos).toEqual([`${COMPLETA} 12`])
    expect(screen.getByText('La postura subió 1 punto contra la semana anterior: 81 %.')).toBeVisible()
    expect(cifra(toda, 'Postura')).toHaveTextContent('Postura81 %Subió 1 punto; la semana anterior, 80 %')
    expect(cifra(toda, 'Huevo')).toHaveTextContent('Bitácoras hechas: 6 de 7')
    expect(cifra(toda, 'Informes firmados')).toHaveTextContent('1 de 1')
    expect(screen.getByRole('option', { name: '12 dic a 18 dic, en curso, día 3 de 7' })).toHaveValue(EN_CURSO)
  })

  it('la semana en curso lo dice y no se compara; el periodo pide más semanas', async () => {
    const { pedidos, router, user } = abrir()
    await seccion('Toda la red')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Semana' }), EN_CURSO)
    const toda = await seccion('Toda la red')
    expect(toda).toHaveTextContent('en curso, día 3 de 7')
    expect(toda).not.toHaveTextContent(/Subió|menos que|Igual que/)
    expect(cifra(toda, 'Informes firmados')).toHaveTextContent('Todavía noSe firman el sábado 19 dic')
    await user.click(screen.getByRole('radio', { name: '26' }))
    await waitFor(() => expect(pedidos.at(-1)).toBe(`${EN_CURSO} 26`))
    expect(router.state.location.search).toBe(`?corte=${EN_CURSO}&semanas=26`)
  })
})

describe('Toda la red: los centros', () => {
  it('uno sin arrancar «Todavía no usa la app», sin cifras ni ceros', async () => {
    abrir()
    const centros = await seccion('Por centro')
    const beta = within(centros).getByRole('heading', { name: 'Beta' }).closest('li')!
    expect(beta).toHaveTextContent(/^BetaTodavía no usa la app$/)
  })

  it('la postura de toda la red dice qué centros no entran y por qué', async () => {
    abrir({
      responde: (c, n) => {
        const r = red(c, n)
        const [alfa] = r.centros
        const otro = (id: string, nombre: string, produccion: object, crecimiento: object | null) =>
          ({ ...alfa!, id, codigo: id, nombre, semanas: alfa!.semanas.map((s) => ({ ...s, produccion: { ...s.produccion!, huevo_reproductoras: null, postura_num: null, postura_den: null, ...produccion }, crecimiento })) }) as typeof r.centros[number]
        r.centros.push(otro('c8', 'Gama', { huevo_ponedoras: 900 }, null))
        r.centros.push(otro('c9', 'Delta', { hembras: 500, machos: 0 }, { aves: 500, mortalidad_acumulada_num: 1, mortalidad_acumulada_den: 501 }))
        return { data: r, error: null }
      },
    })
    const postura = cifra(await seccion('Toda la red'), 'Postura')
    expect(postura).toHaveTextContent('No entra Gama, ahí no se mide')
    expect(postura).toHaveTextContent('No entra Delta, no tiene gallinas en postura')
    expect(postura).not.toHaveTextContent('Sin dato')
  })

  it('en celular los centros sin alerta crítica y las áreas empiezan plegados; las seis cifras y las alertas, a la vista', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    const alerta = { indicador: 'mortalidad_diaria', centro_id: 'c1', parvada_id: 'p', lugar: 'REP-DEMO-01', valor: 3, umbral: 1, estado: 'abierta', roles_aviso: [], clave: 'a', fecha: '2026-12-08' }
    try {
      const { user } = abrir({ alertas: [{ ...alerta, severidad: 'aviso' }] })
      const alfa = within(await seccion('Por centro')).getByRole('heading', { name: 'Alfa' }).closest('li')!
      expect(cifra(await seccion('Toda la red'), 'Postura')).toBeVisible()
      expect(within(alfa).getByText('1 aviso')).toBeVisible()
      expect(cifra(alfa, 'Huevo')).not.toBeVisible()
      expect(within(screen.getByRole('region', { name: 'Bodega' })).getByRole('list')).not.toBeVisible()
      await user.click(within(alfa).getByRole('heading', { name: 'Alfa' }))
      expect(cifra(alfa, 'Huevo')).toBeVisible()
      cleanup()
      abrir({ alertas: [{ ...alerta, severidad: 'critica' }] })
      expect(cifra(within(await seccion('Por centro')).getByRole('heading', { name: 'Alfa' }).closest('li')!, 'Huevo')).toBeVisible()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('uno que solo junta huevo por área no tiene postura que falte: se dice por qué', async () => {
    abrir({
      responde: (c, n) => {
        const r = red(c, n)
        for (const s of r.centros[0]!.semanas) Object.assign(s.produccion!, { huevo_reproductoras: null, huevo_ponedoras: 900, postura_num: null, postura_den: null })
        return { data: r, error: null }
      },
    })
    const alfa = within(await seccion('Por centro')).getByRole('heading', { name: 'Alfa' }).closest('li')!
    expect(cifra(alfa, 'Postura')).toHaveTextContent('PosturaNo se mideSu recolección no pide cuántas aves hay')
    expect(cifra(screen.getByRole('region', { name: 'Toda la red' }), 'Postura')).not.toHaveTextContent('Alfa')
  })

  it('solo marca lo que una alerta abierta de esa semana ya marca', async () => {
    const alerta = { indicador: 'mortalidad_diaria', centro_id: 'c1', parvada_id: 'p', lugar: 'REP-DEMO-01', valor: 3, umbral: 1, severidad: 'critica', estado: 'abierta', roles_aviso: [] }
    abrir({ alertas: [{ ...alerta, clave: 'a', fecha: '2026-12-08' }, { ...alerta, clave: 'b', indicador: 'postura_minima', fecha: '2026-12-01' }] })
    const alfa = within(await seccion('Por centro')).getByRole('heading', { name: 'Alfa' }).closest('li')!
    expect(cifra(alfa, 'Mortalidad')).toHaveTextContent('Crítica')
    expect(cifra(alfa, 'Postura')).not.toHaveTextContent(/Crítica|Aviso/)
    expect(within(alfa).getByText('1 alerta crítica')).toBeVisible()
    expect(screen.getByText('Alfa necesita atención: 1 alerta crítica abierta del 5 dic a 11 dic.')).toBeVisible()
  })

  it('la frase nombra a todos los centros con alertas críticas, no solo al primero', () => {
    const r = red(COMPLETA, 1)
    const de = (centro_id: string, severidad = 'critica') => ({ centro_id, severidad, estado: 'abierta', fecha: '2026-12-08' }) as Alerta
    expect(fraseDeCriticas(r, r.semanas[0]!, [de('c1'), de('c2'), de('c2')])).toBe('Beta y Alfa necesitan atención: 3 alertas críticas abiertas del 5 dic a 11 dic.')
    expect(fraseDeCriticas(r, r.semanas[0]!, [de('c1', 'aviso')])).toBeNull()
  })

  it('de Red se llega al detalle de 14 días y de ahí a toda la red', async () => {
    const { user, router } = abrir({ ruta: '/mando/red' })
    await user.click(await screen.findByRole('link', { name: 'Ver indicadores de CIIDENNA Alfa' }))
    expect(await screen.findByRole('heading', { name: 'CIIDENNA Alfa, últimos 14 días' })).toBeVisible()
    await user.click(screen.getByRole('link', { name: 'Toda la red' }))
    await seccion('Toda la red')
    expect(router.state.location.pathname + router.state.location.search).toBe('/mando/indicadores')
    await user.click(screen.getByRole('link', { name: 'Ver sus últimos 14 días en Alfa' }))
    expect(await screen.findByRole('heading', { name: 'CIIDENNA Alfa, últimos 14 días' })).toBeVisible()
  })
})

describe('Toda la red: según el rol', () => {
  it('Dirección ve la caja chica por centro y categoría; la tabla que se descarga no la lleva', async () => {
    const archivos: Blob[] = []
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (b: Blob) => (archivos.push(b), 'blob:x'), revokeObjectURL: () => undefined }))
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    const { user } = abrir()
    const caja = await seccion('Caja chica del mes')
    expect(await within(caja).findByText('Combustible')).toBeVisible()
    expect(within(caja).getAllByText('$150.30')).toHaveLength(2)
    expect(within(caja).getByText('$300.00')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Descargar tabla' }))
    const texto = await archivos[0]!.text()
    expect(texto).toContain('Alfa')
    expect(texto).not.toMatch(/150\.3|caja|Combustible|\$/i)
  })

  it.each(['mvz', 'compras', 'admin_app', 'comercial'] as RolApp[])('%s no ve la caja chica ni la pide', async (rol) => {
    const { cliente } = abrir({ roles: [rol] })
    await seccion('Por centro')
    expect(screen.queryByText(/caja chica/i)).not.toBeInTheDocument()
    expect(cliente.schema).not.toHaveBeenCalled()
  })

  it('MVZ: se dice que no incluye la logística y no sale ese apartado', async () => {
    abrir({ roles: ['mvz'], responde: (c, n) => ({ data: red(c, n, { sin: ['acopio', 'entregas', 'vehiculos'] }), error: null }) })
    expect(await screen.findByText('Tu rol no incluye: acopio, entregas y vehículos.')).toBeVisible()
    expect(screen.queryByRole('region', { name: 'Acopio y entregas' })).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Incubación' })).toHaveTextContent('80 %')
    expect(screen.getByRole('region', { name: 'Bodega' })).toHaveTextContent('10 días')
  })

  it('Administración: sin cifras de producción, ni en cero ni como falta de captura', async () => {
    abrir({ roles: ['administracion'], veRutinas: false, responde: (c, n) => ({ data: red(c, n, { sin: PRODUCCION }), error: null }) })
    expect(await screen.findByText('Tu rol no incluye: producción, incubación, crecimiento, vacunas, bodega, informe y rutinas.')).toBeVisible()
    expect(screen.queryByRole('region', { name: 'Toda la red' })).not.toBeInTheDocument()
    // Sin ninguna cifra que ver de Alfa, no sale vacío.
    expect(within(screen.getByRole('region', { name: 'Por centro' })).queryByRole('heading', { name: 'Alfa' })).not.toBeInTheDocument()
    expect(screen.queryByText(/No hay datos de esa semana/)).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Acopio y entregas' })).toHaveTextContent('900 piezas en 2 recepciones, merma 1 %')
    expect(await seccion('Caja chica del mes')).toBeVisible()
  })
})

describe('Toda la red: la tendencia', () => {
  it('la línea se corta donde no hay dato, se recorre con el teclado y trae su tabla', async () => {
    const hueco = '2026-11-28'
    const { user } = abrir({ ruta: '/mando/indicadores?semanas=4', responde: (c, n) => ({ data: red(c, n, { hueco }), error: null }) })
    const parte = await seccion('Tendencia por semana')
    const grafica = within(parte).getByRole('slider', { name: 'Postura de Alfa, semana' })
    expect(grafica).toHaveAttribute('aria-valuetext', '5 dic a 11 dic: 73 %')
    // Semanas 1, hueco, 3 y 4: un punto suelto y un tramo.
    expect(grafica.querySelectorAll('path')).toHaveLength(1)
    grafica.focus()
    await user.keyboard('{Home}{ArrowRight}')
    expect(grafica).toHaveAttribute('aria-valuetext', '21 nov a 27 nov: Sin dato')
    const filas = within(within(parte).getByRole('table')).getAllByRole('row').map((f) => f.textContent)
    expect(filas).toEqual(['SemanaAlfa', '14 nov a 20 nov70 %', '21 nov a 27 novSin dato', '28 nov a 4 dic72 %', '5 dic a 11 dic73 %'])
    await user.selectOptions(within(parte).getByRole('combobox', { name: 'Indicador' }), 'aves')
    expect(within(parte).getByRole('slider', { name: 'Aves de Alfa, semana' })).toHaveAttribute('aria-valuetext', '21 nov a 27 nov: 1,100')
  })

  it('una sola escala para todos los centros, con un tope redondo', () => {
    const punto = (valor: number | null) => ({ corte: COMPLETA, valor, en_curso: false })
    expect(topeDeEscala('huevo', [[punto(120)], [punto(4100)]])).toBe(5000)
    expect(topeDeEscala('postura', [[punto(97), punto(null)]])).toBe(100)
    expect(topeDeEscala('mortalidad', [[punto(0.07)]])).toBe(0.08)
    expect(tramosConDato([punto(1), punto(null), punto(0), punto(2)])).toEqual([[0], [2, 3]])
  })
})

describe('Toda la red: cuando algo falla', () => {
  it('si la base no trae la función abre el detalle por centro, como antes', async () => {
    abrir({ responde: () => RESPUESTA_SIN_FUNCION })
    expect(await screen.findByRole('heading', { name: 'CIIDENNA Alfa, últimos 14 días' })).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Toda la red' })).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('si no se pudo leer lo dice y se vuelve a intentar; al actualizar sin éxito deja lo que había', async () => {
    const { contesta, user } = abrir({ responde: () => ({ data: null, error: ERROR_SIN_SENAL }) })
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudieron leer los indicadores')
    contesta.con = (c, n) => ({ data: red(c, n), error: null })
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    await seccion('Toda la red')
    contesta.con = () => ({ data: null, error: ERROR_SIN_SENAL })
    await user.click(screen.getByRole('button', { name: 'Actualizar' }))
    expect(await screen.findByText('No se pudo actualizar')).toBeVisible()
    expect(screen.getByRole('region', { name: 'Toda la red' })).toBeVisible()
  })
})

it('las rutinas se leen de todas las semanas pedidas, por páginas y sin repetir días', async () => {
  const rangos: string[] = []
  const paginas: number[] = []
  const consulta = () => {
    const yo = { desde: '', select: () => yo, order: () => yo, gte: (_: string, f: string) => ((yo.desde = f), yo), lte: (_: string, f: string) => (rangos.push(`${yo.desde} ${f}`), yo),
      range: async (de: number) => {
        paginas.push(de)
        // La primera página de cada tramo viene llena: hay que pedir la siguiente.
        return { data: Array.from({ length: de === 0 ? 1000 : 1 }, (_, i) => ({ id: `${yo.desde}-${de + i}`, centro_id: 'c1', fecha: yo.desde, estado: 'enviada' })), error: null }
      } }
    return yo
  }
  const cliente = { from: (tabla: string) => (tabla === 'tareas_rutina' ? consulta() : { ...consulta(), select: () => { const c = consulta(); c.lte = () => c; c.range = async () => ({ data: [], error: null }); return c } }), rpc: async () => ({ data: red(COMPLETA, 26), error: null }) }
  const datos = await cargarTablero(cliente as unknown as SupabaseClient, COMPLETA, 26)
  const dias = [...new Set(rangos)].map((r) => r.split(' ') as [string, string]).sort()
  expect(dias[0]![0]).toBe(sumarDiasFecha(COMPLETA, -7 * 26))
  expect(dias.at(-1)![1]).toBe(sumarDiasFecha(COMPLETA, -1))
  for (let i = 1; i < dias.length; i += 1) expect(dias[i]![0]).toBe(sumarDiasFecha(dias[i - 1]![1], 1))
  expect(datos!.tareas).toHaveLength(7 * 1001)
  expect(paginas.filter((p) => p === 1000)).toHaveLength(7)
})
