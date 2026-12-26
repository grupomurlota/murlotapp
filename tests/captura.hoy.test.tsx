import { render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { vi } from 'vitest'
import { PaginaCapturar } from '../src/features/centros/PaginaCapturar'
import { PaginaHoy } from '../src/features/centros/PaginaHoy'
import { elegirCapturaDeTarea, momentoCorto, ordenarRutinas, type EstadoTarjeta } from '../src/features/centros/estadoHoy'
import type { CapturaLocal } from '../src/lib/offline/db'
import { db } from '../src/lib/offline/db'
import { operacionVacia, type LoteIncubacion } from '../src/lib/offline/operacion'
import { idTarea } from '../src/lib/routines/tareas'
import type { RolApp } from '../src/lib/supabase/roles'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import type { CentroResumen, EstadoTareaRutina, PlantillaRutinaFila } from '../src/lib/supabase/tipos'
import { crearClienteFalso } from './apoyo/clienteFalso'

/* Hoy combina las tareas del servidor con lo capturado en el celular (borrador, por enviar, enviada). */

const cola = vi.hoisted(() => ({
  delDia: [] as CapturaLocal[],
  deLotes: [] as CapturaLocal[],
  ayer: null as Record<string, unknown> | null,
}))

vi.mock('../src/lib/offline/cola', () => ({
  listarCapturasDelDia: vi.fn(async () => cola.delDia),
  listarCapturasDeRutina: vi.fn(async () => cola.deLotes),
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

function sesion(roles: RolApp[], uid?: string): EstadoSesion {
  const { comoSupabase } = crearClienteFalso({ errorConsultas: { message: 'Failed to fetch' } })
  return {
    cliente: comoSupabase,
    cargando: false,
    sesion: uid ? ({ user: { id: uid } } as EstadoSesion['sesion']) : null,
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

async function guardarCatalogo(validaciones: unknown[] = []) {
  await db.centros.put(CENTRO)
  await db.areas.bulkPut(
    AREAS.map((id, i) => ({ id, centro_id: CENTRO.id, modulo_id: null, nombre: `Corral Prueba ${i + 1}`, tipo_area: 'corral', capacidad: 100, activa: true })),
  )
  await db.plantillas.put(plantilla('R-30', 'Revisión de bebederos', CAMPOS, validaciones))
  await db.sincronizaciones.put({ centroId: CENTRO.id, sincronizadoEn: '2026-12-18T12:00:00.000Z', fechaTareas: HOY })
}

function montar(ruta = '/centros/hoy', roles: RolApp[] = ['campo'], uid?: string) {
  const router = createMemoryRouter(
    [
      { path: '/centros/hoy', element: <PaginaHoy /> },
      { path: '/centros/capturar', element: <PaginaCapturar /> },
    ],
    { initialEntries: [ruta] },
  )
  return render(
    <SesionContexto.Provider value={sesion(roles, uid)}>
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
  cola.deLotes = []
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

  it('el día en que una parvada cambia de módulo, la bitácora ya hecha cubre el día y no se pide la otra', async () => {
    await guardarCatalogo()
    const parvada = 'p0000000-0000-4000-8000-000000000001'
    const reproductora = 'm0000000-0000-4000-8000-000000000002'
    const diaria = (codigo: string, modulo: string) => ({ ...plantilla(codigo, `Bitácora ${modulo}`, CAMPOS), modulo, por: 'parvada' as const })
    await db.modulos.bulkPut([
      { id: 'm0000000-0000-4000-8000-000000000001', centro_id: CENTRO.id, tipo: 'crecedora', activo: true },
      { id: reproductora, centro_id: CENTRO.id, tipo: 'reproductora', activo: true },
    ])
    await db.areas.update(AREAS[0], { modulo_id: reproductora })
    await db.plantillas.bulkPut([diaria('R-01', 'reproductora'), diaria('R-02', 'crecedora')])
    await db.parvadas.put({ id: parvada, centro_id: CENTRO.id, codigo: 'P-PRUEBA', area_id: AREAS[0], etapa: 'reproductora', activa: true } as never)

    const sinHacer = montar()
    expect(await screen.findByText('Bitácora reproductora')).toBeInTheDocument()
    sinHacer.unmount()

    // Se hizo la de crecedora por la mañana, todavía sin enviar, y luego se movió la parvada.
    const id = idTarea(CENTRO.id, 'R-02', HOY, parvada)
    const hecha = { ...captura(AREAS[0], 'pendiente'), id, tareaId: id, plantillaId: 't-R-02', plantillaCodigo: 'R-02', parvadaId: parvada }
    cola.delDia = [hecha]
    const enCola = montar()
    await screen.findAllByText('Revisión de bebederos')
    expect(screen.queryByText('Bitácora reproductora')).toBeNull()
    enCola.unmount()

    // Una bitácora a medias no cubre nada.
    cola.delDia = [{ ...hecha, estado: 'borrador' }]
    montar()
    expect(await screen.findByText('Bitácora reproductora')).toBeInTheDocument()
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

describe('Varias áreas de limpieza el mismo día', () => {
  const LIMPIEZA: PlantillaRutinaFila = {
    ...plantilla('R-10', 'Limpieza y desinfección', [{ id: 'area', etiqueta: 'Área', tipo: 'area', obligatorio: true }]),
    por: 'centro',
    frecuencia: { tipo: 'semanal', dias: [1, 5], momento: 'Lunes equipo; viernes corrales' },
  }

  function limpieza(id: string, fecha: string, estado: CapturaLocal['estado'], capturadoEn = `${fecha}T17:00:00.000Z`): CapturaLocal {
    return {
      ...captura(AREAS[0], estado, { area: AREAS[0] }),
      id,
      tareaId: idTarea(CENTRO.id, 'R-10', fecha),
      plantillaId: 't-R-10',
      plantillaCodigo: 'R-10',
      fecha,
      capturadoEn,
    }
  }

  async function guardarLimpieza() {
    await guardarCatalogo()
    await db.plantillas.clear()
    await db.plantillas.put(LIMPIEZA)
  }

  it('manda el error, luego lo que está por enviar, lo enviado y al final el borrador; entre iguales, lo más nuevo', () => {
    const de = (id: string, estado: CapturaLocal['estado'], hora = '10') => ({ captura: limpieza(id, HOY, estado, `${HOY}T${hora}:00:00.000Z`), ayer: null })
    const borrador = de('borrador', 'borrador')
    const enviada = de('enviada', 'enviada')
    const porEnviar = de('por enviar', 'pendiente')
    const enviando = de('enviando', 'enviando')
    const error = de('error', 'error')
    const elegida = (...lista: Parameters<typeof elegirCapturaDeTarea>[0]) => elegirCapturaDeTarea(lista)?.captura.id
    expect(elegida(borrador, enviada, porEnviar, error)).toBe('error')
    expect(elegida(borrador, enviada, porEnviar)).toBe('por enviar')
    expect(elegida(enviada, enviando)).toBe('enviando')
    expect(elegida(enviada, borrador)).toBe('enviada')
    expect(elegida(borrador)).toBe('borrador')
    expect(elegida(enviada, de('más nueva', 'enviada', '12'))).toBe('más nueva')
    expect(elegida()).toBeUndefined()
  })

  it('un borrador de otra área no le quita lo enviado a la rutina ni resta del avance, pero se dice y se puede abrir', async () => {
    await guardarLimpieza()
    cola.delDia = [limpieza('l-1', HOY, 'enviada'), limpieza('l-2', HOY, 'borrador')]
    montar()
    expect(await screen.findByRole('heading', { name: 'Te falta terminar 1 captura' })).toBeInTheDocument()
    expect(within(tarjeta('Limpieza y desinfección')).getByText('Enviada')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '1 de 1 rutina enviada' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '1 a medias en tu celular. Termínala para que se envíe.' })).toHaveAttribute('href', '/centros/capturas/l-2')
    // Queda algo por terminar: ni se dice que todo se envió ni se celebra.
    expect(screen.queryByText('Todo lo de hoy ya se envió')).not.toBeInTheDocument()
    expect(screen.queryByText('¡Trentera llena!')).not.toBeInTheDocument()
  })

  it('si son varias a medias, lleva a Por enviar; las de otra persona no cuentan', async () => {
    await guardarLimpieza()
    cola.delDia = [limpieza('l-1', HOY, 'pendiente'), limpieza('l-2', HOY, 'borrador'), limpieza('l-3', HOY, 'borrador')]
    const { unmount } = montar()
    expect(await screen.findByRole('heading', { name: 'Te falta terminar 2 capturas' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '2 a medias en tu celular. Termínalas para que se envíen.' })).toHaveAttribute('href', '/centros/pendientes')
    unmount()

    cola.delDia = [limpieza('l-1', HOY, 'enviada'), { ...limpieza('l-2', HOY, 'borrador'), autorId: 'otra-persona' }]
    montar('/centros/hoy', ['campo'], 'yo')
    expect(await screen.findByRole('heading', { name: 'Todo lo de hoy ya se envió' })).toBeInTheDocument()
    expect(screen.queryByText(/a medias en tu celular/)).not.toBeInTheDocument()
  })

  it('si el renglón ya dice «A medias», no se repite arriba', async () => {
    await guardarLimpieza()
    cola.delDia = [limpieza('l-1', HOY, 'borrador')]
    montar()
    expect(await screen.findByRole('heading', { name: 'Te falta 1 rutina' })).toBeInTheDocument()
    expect(within(tarjeta('Limpieza y desinfección')).getByText('A medias')).toBeInTheDocument()
    expect(screen.queryByText(/a medias en tu celular/)).not.toBeInTheDocument()
  })

  /** Como queda el catálogo al volver la señal: el servidor ya tiene la limpieza del día. */
  async function guardarTareaDelServidor(fecha: string, estado: EstadoTareaRutina) {
    await db.tareas.put({
      id: idTarea(CENTRO.id, 'R-10', fecha),
      centro_id: CENTRO.id,
      plantilla_id: 't-R-10',
      plantilla_version: 1,
      fecha,
      area_id: null,
      parvada_id: null,
      estado,
      motivo_omision: null,
    })
  }

  it.each(['enviada', 'revisada'] as const)('con la tarea %s en el servidor, otra área que no se pudo enviar se avisa', async (servidor) => {
    await guardarLimpieza()
    await guardarTareaDelServidor(HOY, servidor)
    cola.delDia = [limpieza('l-1', HOY, 'enviada'), limpieza('l-2', HOY, 'error')]
    montar()
    expect(await screen.findByRole('heading', { name: 'Te falta revisar 1 rutina' })).toBeInTheDocument()
    expect(screen.getByText('1 no se pudo enviar. Revísala en la lista.')).toBeInTheDocument()
    expect(within(tarjeta('Limpieza y desinfección')).getByText('Con error, revísala')).toBeInTheDocument()
    // El botón de arriba y el renglón.
    expect(screen.getAllByRole('link', { name: /^Revisar limpieza y desinfección/i })).toHaveLength(2)
    expect(screen.queryByText('¡Trentera llena!')).not.toBeInTheDocument()
  })

  it.each([
    ['enviada', 'pendiente'],
    ['enviada', 'enviando'],
    ['revisada', 'pendiente'],
  ] as const)('con la tarea %s en el servidor, otra área %s se ve por enviar y no se celebra', async (servidor, local) => {
    await guardarLimpieza()
    await guardarTareaDelServidor(HOY, servidor)
    cola.delDia = [limpieza('l-1', HOY, 'enviada'), limpieza('l-2', HOY, local)]
    montar()
    expect(await screen.findByRole('heading', { name: 'Todo lo de hoy ya está capturado' })).toBeInTheDocument()
    expect(screen.getByText('1 guardada en tu celular, se envía sola.')).toBeInTheDocument()
    expect(within(tarjeta('Limpieza y desinfección')).getByText('Por enviar')).toBeInTheDocument()
    expect(screen.queryByText('¡Trentera llena!')).not.toBeInTheDocument()
  })

  it.each([
    ['enviada', 'borrador', 'Enviada', 'Te falta terminar 1 captura'],
    ['revisada', 'borrador', 'Revisada', 'Te falta terminar 1 captura'],
    ['revisada', 'enviada', 'Revisada', 'Todo lo de hoy ya se envió'],
  ] as const)('con la tarea %s en el servidor, otra área %s en el celular no le baja el estado', async (servidor, local, texto, titulo) => {
    await guardarLimpieza()
    await guardarTareaDelServidor(HOY, servidor)
    cola.delDia = [limpieza('l-2', HOY, local)]
    montar()
    expect(await screen.findByRole('heading', { name: titulo })).toBeInTheDocument()
    expect(within(tarjeta('Limpieza y desinfección')).getByText(texto)).toBeInTheDocument()
  })

  const enlaceLimpieza = () => screen.findByRole('link', { name: /Limpieza y desinfección/ })

  it('un miércoles, Capturar lleva a una limpieza sin tarea', async () => {
    vi.setSystemTime(new Date('2026-12-16T18:00:00Z'))
    await guardarLimpieza()
    montar('/centros/capturar')
    const enlace = await enlaceLimpieza()
    expect(enlace).toHaveAttribute('href', '/centros/capturar/nueva/R-10')
    // Las notas del catálogo no se muestran.
    expect(enlace).not.toHaveTextContent('Lunes equipo')
  })

  it('un lunes, Capturar lleva a la tarea; con una ya capturada, a otra área', async () => {
    const lunes = '2026-12-14'
    vi.setSystemTime(new Date(`${lunes}T18:00:00Z`))
    await guardarLimpieza()
    const { unmount } = montar('/centros/capturar')
    const ruta = `/centros/capturar/${idTarea(CENTRO.id, 'R-10', lunes)}`
    expect(await enlaceLimpieza()).toHaveAttribute('href', ruta)
    unmount()

    // También sin señal: lo que está por enviar ya está capturado. Lo que tiene error se revisa desde Hoy.
    for (const estado of ['enviada', 'pendiente', 'error'] as const) {
      cola.delDia = [limpieza('l-1', lunes, estado)]
      const vista = montar('/centros/capturar')
      await waitFor(async () => expect(await enlaceLimpieza()).toHaveAttribute('href', `${ruta}?otra=1`))
      vista.unmount()
    }
  })

  it.each(['enviada', 'revisada'] as const)('si la limpieza de hoy ya está %s desde otro celular, Capturar lleva a otra área', async (servidor) => {
    await guardarLimpieza()
    await guardarTareaDelServidor(HOY, servidor)
    montar('/centros/capturar')
    expect(await enlaceLimpieza()).toHaveAttribute('href', `/centros/capturar/${idTarea(CENTRO.id, 'R-10', HOY)}?otra=1`)
  })

  it('un borrador solo no cuenta como capturado, y a quien no hace limpieza no se le ofrece', async () => {
    await guardarLimpieza()
    cola.delDia = [limpieza('l-1', HOY, 'borrador')]
    const { unmount } = montar('/centros/capturar')
    expect(await enlaceLimpieza()).toHaveAttribute('href', `/centros/capturar/${idTarea(CENTRO.id, 'R-10', HOY)}`)
    unmount()
    await db.plantillas.put({ ...LIMPIEZA, roles_captura: ['logistica'] })
    const { unmount: quitar } = montar('/centros/capturar')
    // Pedir insumos lo tienen todos los que agregan pendientes.
    expect((await screen.findAllByRole('link')).map((e) => e.getAttribute('href'))).toEqual(['/centros/pendientes-centro/nuevo?tipo=abasto'])
    quitar()
    montar('/centros/capturar', ['formacion'])
    expect(await screen.findByText('Tu centro no tiene rutinas por evento')).toBeInTheDocument()
  })
})

describe('Aviso de incubación en Hoy', () => {
  const lote = (id: string, fecha: string, estado: LoteIncubacion['estado']) => ({ id, fecha, fecha_ingreso: fecha, estado }) as LoteIncubacion
  // Hoy es 18 de diciembre: el día 19 de lo cargado el 29 de noviembre y el 21 de lo del 27.
  const PASA_HOY = lote('l1', '2026-11-29', 'cargado')
  const NACE_HOY = lote('l2', '2026-11-27', 'en_nacedora')

  async function guardarLotes(lotes: LoteIncubacion[], activo = true, calendario: unknown[] = []) {
    await guardarCatalogo()
    await db.modulos.put({ id: 'm1', centro_id: CENTRO.id, tipo: 'incubacion', activo })
    await db.operacion.put({ ...operacionVacia(CENTRO.id), lotes, calendario, sincronizadoEn: '2026-12-18T12:00:00.000Z' })
  }

  it('dice cuántos lotes pasan hoy a nacedora y lleva a Incubación', async () => {
    await guardarLotes([PASA_HOY, lote('l3', '2026-12-10', 'cargado')])
    montar()
    const aviso = await screen.findByRole('link', { name: /1 lote pasa hoy a nacedora.*Registrar$/ })
    expect(aviso).toHaveAttribute('href', '/centros/incubacion')
    expect(aviso).not.toHaveClass('bg-yema')
    // Debajo de la trentera y antes de las rutinas.
    expect(screen.getByRole('img', { name: /rutinas enviadas/ }).compareDocumentPosition(aviso) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(aviso.compareDocumentPosition(tarjeta('Corral Prueba 1')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('a quien no captura incubación le dice «Ver», también sin rutinas de hoy', async () => {
    await guardarLotes([PASA_HOY])
    montar('/centros/hoy', ['mvz'])
    expect(await screen.findByRole('link', { name: /1 lote pasa hoy a nacedora.*Ver$/ })).toHaveAttribute('href', '/centros/incubacion')
    expect(screen.getByText('Hoy no tienes rutinas programadas')).toBeInTheDocument()
  })

  it('todos los lotes van en un solo renglón: primero lo atrasado, que no dice «hoy»', async () => {
    await guardarLotes([PASA_HOY, NACE_HOY, lote('l3', '2026-11-28', 'cargado'), lote('l4', '2026-11-28', 'cargado')])
    montar()
    const aviso = await screen.findByRole('link', { name: /nacedora/ })
    expect(within(aviso).getByText('2 lotes ya debían pasar a nacedora')).toBeInTheDocument()
    expect(within(aviso).getByText('1 lote pasa hoy a nacedora, 1 lote nace hoy')).toBeInTheDocument()
  })

  it('va después de las vacunas', async () => {
    await guardarLotes([NACE_HOY], true, [{ parvada_id: 'p1', vacuna: 'gumboro', estado: 'hoy' }])
    montar()
    const renglones = within(await screen.findByRole('region', { name: 'Avisos' })).getAllByRole('link')
    expect(renglones.map((r) => r.getAttribute('href'))).toEqual(['/centros/vacunas', '/centros/incubacion'])
    expect(renglones[0]).toHaveTextContent('1 vacuna toca hoy')
    expect(renglones[1]).toHaveTextContent('1 lote nace hoy')
  })

  /** Lo capturado de un lote en este celular: lleva el mismo id que el lote. */
  const delLote = (l: LoteIncubacion, estado: CapturaLocal['estado'], datos: Record<string, unknown>): CapturaLocal => ({
    ...captura(AREAS[0], estado, datos),
    id: l.id,
    tareaId: null,
    plantillaId: 't-R-04',
    plantillaCodigo: 'R-04',
    fecha: l.fecha,
  })
  const VACUNA_HOY = [{ parvada_id: 'p1', vacuna: 'gumboro', estado: 'hoy' }]

  it.each([
    ['el paso a nacedora', 'pendiente', PASA_HOY, { nacedora: 'a1' }],
    ['el paso a nacedora', 'enviando', PASA_HOY, { fecha_nacedora: HOY }],
    ['la eclosión', 'pendiente', NACE_HOY, { nacedora: 'a1', nacidos_vivos: 700 }],
  ] as const)('ya no avisa si %s ya se capturó y espera enviarse (%s)', async (_, estado, elLote, datos) => {
    await guardarLotes([elLote], true, VACUNA_HOY)
    cola.deLotes = [delLote(elLote, estado, datos)]
    montar()
    expect(await screen.findByText('1 vacuna toca hoy')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Avisos' })).getAllByRole('link')).toHaveLength(1)
  })

  it.each([
    ['si no se pudo enviar', 'error', { nacedora: 'a1' }],
    ['si quedó a medias', 'borrador', { nacedora: 'a1' }],
    ['si lo que espera no lo pasa a nacedora', 'pendiente', { huevos_ingresados: 900 }],
  ] as const)('sigue avisando %s', async (_, estado, datos) => {
    await guardarLotes([PASA_HOY])
    cola.deLotes = [delLote(PASA_HOY, estado, datos)]
    montar()
    expect(await screen.findByText('1 lote pasa hoy a nacedora')).toBeInTheDocument()
  })

  // La operación se descargó a las 12:00.
  it.each([
    ['ya enviado', {}],
    ['enviado y vuelto a abrir sin terminar', { estado: 'borrador' }],
  ] as const)('tampoco avisa con el paso a nacedora %s, si se envió después de la última descarga', async (_, cambios) => {
    await guardarLotes([PASA_HOY], true, VACUNA_HOY)
    cola.deLotes = [{ ...delLote(PASA_HOY, 'enviada', { nacedora: 'a1', fecha_nacedora: HOY }), enviadaEn: '2026-12-18T17:00:00.000Z', ...cambios }]
    montar()
    expect(await screen.findByText('1 vacuna toca hoy')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Avisos' })).getAllByRole('link')).toHaveLength(1)
  })

  it('si se envió antes de la última descarga, manda lo descargado', async () => {
    await guardarLotes([PASA_HOY])
    cola.deLotes = [{ ...delLote(PASA_HOY, 'enviada', { nacedora: 'a1' }), enviadaEn: '2026-12-18T11:00:00.000Z' }]
    montar()
    expect(await screen.findByText('1 lote pasa hoy a nacedora')).toBeInTheDocument()
  })

  it('con el paso a nacedora por enviar, avisa el nacimiento si ya toca', async () => {
    const elLote = lote('l5', '2026-11-27', 'cargado')
    await guardarLotes([elLote])
    cola.deLotes = [delLote(elLote, 'pendiente', { nacedora: 'a1' })]
    montar()
    expect(await screen.findByText('1 lote nace hoy')).toBeInTheDocument()
    expect(screen.queryByText(/nacedora/)).not.toBeInTheDocument()
  })

  it.each([
    ['sin el módulo de incubación activo', PASA_HOY, false],
    ['si a ningún lote le toca', lote('l3', '2026-12-10', 'cargado'), true],
  ] as const)('no sale %s', async (_, elLote, activo) => {
    // La vacuna confirma que la operación ya se leyó del celular.
    await guardarLotes([elLote], activo, [{ parvada_id: 'p1', vacuna: 'gumboro', estado: 'hoy' }])
    montar()
    expect(await screen.findByText('1 vacuna toca hoy')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Avisos' })).getAllByRole('link')).toHaveLength(1)
  })
})
