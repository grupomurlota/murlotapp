import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { vi } from 'vitest'
import { LayoutMando } from '../src/features/mando/LayoutMando'
import { PaginaReportes } from '../src/features/mando/PaginaReportes'
import { sumarDiasFecha } from '../src/lib/dominio/fechas'
import type { FirmaInforme, InformeSemanal } from '../src/lib/mando/informe'
import type { BloqueRed, IndicadoresRed, SemanaCentro } from '../src/lib/mando/tablero'
import { PLANTILLAS_FASE_1 } from '../src/lib/routines/plantillasFase1'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import { crearClienteFalso, ERROR_SIN_SENAL, RESPUESTA_SIN_FUNCION } from './apoyo/clienteFalso'

/* Reportes del Mando: la red en una hoja y el informe semanal de cada centro. Datos INVENTADOS. Hoy es miércoles 23 de diciembre de 2026. */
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

/** Dos semanas de la red: Prueba firmó tarde, Demo no ha firmado y Nuevo no usa la app. */
function red(corte: string, cuantas: number, sin: BloqueRed[] = []): IndicadoresRed {
  const cortes = Array.from({ length: cuantas }, (_, i) => sumarDiasFecha(corte, -7 * (cuantas - 1 - i)))
  const semanaDe = (id: string, c: string): SemanaCentro => ({
    corte: c,
    produccion: {
      hembras: id === 'c1' ? 1000 : 500, machos: 0, mortalidad: 3, mortalidad_num: 3, mortalidad_den: 1000, huevo_reproductoras: c === corte ? 800 : 700, postura_num: c === corte ? 800 : 700,
      postura_den: 1000, incubable_num: null, incubable_den: null, huevo_ponedoras: null, alimento_kg: null, dias_bitacora: 6, dias_posibles: 7,
    },
    incubacion: null, crecimiento: null, sanidad: null,
    logistica: { acopio: id === 'c1' && !sin.includes('acopio') ? { recepciones: 1, piezas: 900, merma_num: 0, merma_den: 900 } : null, entregas: null, vehiculos: null },
    informe: id === 'c1' ? { firmado: true, firmado_en: '2026-12-20T16:00:00+00:00', a_tiempo: false } : { firmado: false, firmado_en: null, a_tiempo: null },
  })
  return {
    version: 1, hoy: '2026-12-23', corte,
    semanas: cortes.map((c) => ({ corte: c, desde: sumarDiasFecha(c, -7), hasta: sumarDiasFecha(c, -1), semana_iso: 51, en_curso: false, dias: 7 })),
    centros: CENTROS.map(({ id, codigo, nombre }) => ({
      id, codigo, nombre, arrancado: id !== 'c3', arranque: ARRANQUE[id]!, sin_permiso: sin,
      semanas: id === 'c3' ? [] : cortes.map((c) => semanaDe(id, c)), al_dia: { dias_alimento: null, cumplen_12_semanas: null },
    })),
  }
}

type Respuesta = { data: unknown; error: unknown }
const DE_PRUEBA = '/mando/reportes?centro=CDMX'
function abrir(
  ruta = DE_PRUEBA,
  responde: (centro: string, corte: string) => Respuesta = (c, k) => ({ data: informe(c, k), error: null }),
  respondeRed: (corte: string, semanas: number) => Respuesta = (k, n) => ({ data: red(k, n), error: null }),
) {
  const { cliente, control } = crearClienteFalso({ tablas: { centros: CENTROS, plantillas_rutina: PLANTILLAS_FASE_1.filter((p) => p.codigo === 'R-19') } })
  control.respuestasRpc.arranque_centros = { data: CENTROS.map((c) => ({ centro_id: c.id, ve_rutinas: true, arranque: ARRANQUE[c.id] })), error: null }
  const pedidos: string[] = []
  const contesta = { con: responde, red: respondeRed }
  const rpc = async (nombre: string, args: { p_centro: string; p_corte: string; p_semanas: number }) => {
    if (nombre === 'indicadores_red') {
      pedidos.push(`red ${args.p_corte} ${args.p_semanas}`)
      return contesta.red(args.p_corte, args.p_semanas)
    }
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
  return { router, pedidos, contesta, cliente, user: userEvent.setup() }
}
const semana = (texto: string) => screen.findByRole('heading', { level: 2, name: texto })
const DEL_12 = 'Sábado 12 a viernes 18 de diciembre de 2026'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-23T18:00:00Z'))
})
afterEach(() => vi.useRealTimers())

const hoja = () => screen.findByRole('region', { name: 'La red en una hoja' })
const enPapel = (e: Element) => e.closest('.print\\:hidden') === null
/** El nombre que propone el navegador al guardar en PDF. */
function nombreDelPdf(): string {
  window.dispatchEvent(new Event('beforeprint'))
  const nombre = document.title
  window.dispatchEvent(new Event('afterprint'))
  return nombre
}

describe('Reportes: la red en una hoja', () => {
  it('abre con quién firmó, quién falta y las cifras de la red y de cada centro, sin pedir ningún informe', async () => {
    const { pedidos } = abrir('/mando/reportes')
    expect(await hoja()).toHaveTextContent('Firmó 1 de 2 centros. Falta Demo.')
    expect(pedidos).toEqual(['red 2026-12-19 2'])
    const toda = screen.getByRole('region', { name: 'Toda la red' })
    expect(toda).toHaveTextContent('Aves1,500')
    expect(toda).toHaveTextContent('Postura80 %Subió 10 puntos; la semana anterior, 70 %')
    expect(toda).toHaveTextContent('Bitácoras hechas: 12 de 14. Huevo de acopio: 900 piezas.')
    const renglon = (nombre: string) => screen.getByRole('heading', { level: 3, name: nombre }).closest('li')!
    expect(renglon('Prueba')).toHaveTextContent('Firmado el 20 dic, después del sábado')
    expect(renglon('Prueba')).toHaveTextContent('Huevo800Antes 700')
    expect(renglon('Demo')).toHaveTextContent('Falta la firma')
    expect(renglon('Demo')).not.toHaveTextContent('acopio')
    expect(renglon('Nuevo')).toHaveTextContent(/^NuevoTodavía no usa la app$/)
  })

  it('al tocar un centro se ve solo su informe, de la misma semana, y se puede regresar', async () => {
    const { router, pedidos, user } = abrir('/mando/reportes?corte=2026-12-12')
    await user.click(await screen.findByRole('link', { name: 'Ver su informe de Demo' }))
    expect(await semana('Sábado 5 a viernes 11 de diciembre de 2026')).toBeVisible()
    expect(pedidos.at(-1)).toBe('c2 2026-12-12')
    expect(screen.queryByRole('region', { name: 'La red en una hoja' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'La red en una hoja' }))
    await hoja()
    expect(router.state.location.search).toBe('?corte=2026-12-12')
  })

  it('a un centro que solo cría no se le echa en falta el huevo', async () => {
    abrir('/mando/reportes', undefined, (k, n) => {
      const data = red(k, n)
      for (const s of data.centros[1]!.semanas) {
        Object.assign(s.produccion!, { huevo_reproductoras: null, postura_num: null, postura_den: null })
        s.crecimiento = { aves: 500, mortalidad_acumulada_num: 5, mortalidad_acumulada_den: 505 }
      }
      return { data, error: null }
    })
    await hoja()
    expect(screen.getByRole('heading', { level: 3, name: 'Demo' }).closest('li')).toHaveTextContent('HuevoNo aplicaPosturaNo aplica')
    expect(screen.getByRole('region', { name: 'Toda la red' })).not.toHaveTextContent('Sin dato')
  })

  it('dice lo que el rol no incluye', async () => {
    abrir('/mando/reportes', undefined, (k, n) => ({ data: red(k, n, ['acopio', 'entregas', 'vehiculos']), error: null }))
    expect(await hoja()).toHaveTextContent('Tu rol no incluye: acopio, entregas y vehículos.')
    expect(screen.queryByText(/Huevo de acopio/)).not.toBeInTheDocument()
  })

  it('«Actualizar» vuelve a leer las cifras; si falla, deja las de antes y lo dice', async () => {
    const { contesta, user } = abrir('/mando/reportes')
    await hoja()
    contesta.red = () => ({ data: null, error: ERROR_SIN_SENAL })
    await user.click(screen.getByRole('button', { name: 'Actualizar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudieron actualizar las cifras')
    expect(await hoja()).toBeVisible()
  })

  it('si la base todavía no trae las cifras de la red, queda el informe por centro', async () => {
    abrir('/mando/reportes', undefined, () => RESPUESTA_SIN_FUNCION)
    expect(await semana(DEL_12)).toBeVisible()
    expect(screen.getByRole('radio', { name: 'Prueba' })).toBeChecked()
  })

  it('en papel sale sola y con su nombre; el informe del centro, con el suyo', async () => {
    const { user } = abrir('/mando/reportes')
    expect(enPapel(await hoja())).toBe(true)
    expect([...document.querySelectorAll('nav, aside, button, select, fieldset, h1, main a')].filter(enPapel)).toEqual([])
    await waitFor(() => expect(nombreDelPdf()).toBe('Informe de la red, 2026-12-19'))
    await user.click(screen.getByRole('link', { name: 'Ver su informe de Demo' }))
    await semana(DEL_12)
    await waitFor(() => expect(nombreDelPdf()).toBe('Informe semanal, CIIDENNA Demo, 2026-12-19'))
  })
})

describe('Reportes: qué semana y qué centro', () => {
  it('abre en el último corte y ofrece ocho semanas', async () => {
    const { pedidos } = abrir()
    expect(await semana(DEL_12)).toBeVisible()
    expect(pedidos).toEqual(['c1 2026-12-19'])
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Informe de CIIDENNA Prueba'])
    const opciones = within(screen.getByRole('combobox', { name: /Semana/ })).getAllByRole('option')
    expect(opciones).toHaveLength(8)
    expect(opciones[7]).toHaveValue('2026-10-31')
  })

  it('para abrir el informe de un centro no lee las rutinas ni las alertas de toda la red', async () => {
    const { cliente } = abrir()
    await semana(DEL_12)
    const tablas = cliente.from.mock.calls.map(([tabla]) => tabla)
    expect(tablas).toContain('centros')
    for (const pesada of ['tareas_rutina', 'v_tareas_tardias', 'v_alertas', 'alertas_atencion']) expect(tablas).not.toContain(pesada)
  })

  it('la semana dice el año solo si no es el de hoy', async () => {
    vi.setSystemTime(new Date('2027-01-06T18:00:00Z'))
    abrir()
    const opciones = within(await screen.findByRole('combobox', { name: /Semana/ })).getAllByRole('option').map((o) => o.textContent)
    expect(opciones.slice(0, 2)).toEqual(['26 dic a 1 ene', '19 dic a 25 dic de 2026'])
  })

  it('el viernes todavía no abre el informe de mañana', async () => {
    vi.setSystemTime(new Date('2026-12-25T18:00:00Z'))
    const { pedidos } = abrir(`${DE_PRUEBA}&corte=2026-12-26`)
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
    const marco = [...document.querySelectorAll('nav, aside, button, select, fieldset, h1, [role=alert], [role=status]')]
    expect(enPapel(titulo)).toBe(true)
    expect(marco.length).toBeGreaterThan(8)
    expect(marco.filter(enPapel)).toEqual([])
  })
})
