import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { vi } from 'vitest'
import { buscarRutinaReciente, diasConFaltantes } from '../src/features/centros/diasAnteriores'
import { PaginaCapturaNueva, PaginaCapturaTarea } from '../src/features/centros/PaginaCaptura'
import { PaginaDiasAnteriores } from '../src/features/centros/PaginaDiasAnteriores'
import { PaginaHoy } from '../src/features/centros/PaginaHoy'
import { leerCatalogo } from '../src/lib/offline/cache'
import { db, type CapturaLocal } from '../src/lib/offline/db'
import { operacionVacia } from '../src/lib/offline/operacion'
import { PLANTILLAS_FASE_1 } from '../src/lib/routines/plantillasFase1'
import { idTarea } from '../src/lib/routines/tareas'
import type { RolApp } from '../src/lib/supabase/roles'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import type { CentroResumen, EstadoTareaRutina, Parvada, PlantillaRutinaFila } from '../src/lib/supabase/tipos'
import { crearClienteFalso } from './apoyo/clienteFalso'

/*
 * Capturar una rutina de los últimos días. La cola y la base del celular son las de verdad; solo se simula el
 * envío al servidor. Hoy es viernes 13 de marzo de 2026.
 */
vi.mock('../src/lib/offline/sincronizar', () => ({ intentarEnviar: async () => undefined, reintentarAhora: async () => undefined }))

/* Datos INVENTADOS. */
const CENTRO: CentroResumen = { id: 'c0000000-0000-4000-8000-000000000001', codigo: 'VER', nombre: 'CIIDENNA Prueba', activo: true }
const MODULO = 'm0000000-0000-4000-8000-000000000001'
const CORRALES = ['a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002']
const PARVADA = 'p0000000-0000-4000-8000-000000000001'
const HOY = '2026-03-13'
const r02 = (fecha: string, parvada = PARVADA) => idTarea(CENTRO.id, 'R-02', fecha, parvada)

const PARVADA_BASE: Parvada = {
  id: PARVADA, centro_id: CENTRO.id, area_id: CORRALES[0], linea_id: null, codigo: 'CRE-DEMO-01', lote_origen: null, fecha_nacimiento: '2026-01-05',
  hembras_iniciales: 105, machos_iniciales: 0, etapa: 'crecimiento', destino: 'propia', activa: true,
}

function fila(codigo: string, cambios: Partial<PlantillaRutinaFila> = {}): PlantillaRutinaFila {
  const p = PLANTILLAS_FASE_1.find((x) => x.codigo === codigo)!
  return {
    id: `t-${codigo}`, codigo, version: p.version, vigente: true, nombre: p.nombre, modulo: p.modulo, centros: [...p.centros], frecuencia: p.frecuencia,
    frecuencia_texto: p.frecuenciaTexto, por: p.por, quien_captura: p.quienCaptura, roles_captura: [...p.rolesCaptura],
    campos: p.campos as unknown as PlantillaRutinaFila['campos'], validaciones: p.validaciones, foto: p.foto, sop: p.sop, indicador: p.indicador, fase: p.fase,
    ...cambios,
  }
}

interface Opciones {
  arranque?: string | null
  plantillas?: PlantillaRutinaFila[]
  parvadas?: Parvada[]
}

async function guardar({ arranque = '2026-03-10', plantillas = [fila('R-02')], parvadas = [PARVADA_BASE] }: Opciones = {}) {
  await db.centros.put({ ...CENTRO, fecha_arranque: arranque })
  await db.modulos.put({ id: MODULO, centro_id: CENTRO.id, tipo: 'crecedora', activo: true })
  await db.areas.bulkPut(
    CORRALES.map((id, i) => ({ id, centro_id: CENTRO.id, modulo_id: MODULO, nombre: `Corral Ejemplo ${i + 1}`, tipo_area: 'corral', capacidad: 200, activa: true })),
  )
  await db.parvadas.bulkPut(parvadas)
  await db.plantillas.bulkPut(plantillas)
  await db.sincronizaciones.put({ centroId: CENTRO.id, sincronizadoEn: '2026-03-13T14:20:00.000Z', fechaTareas: HOY })
}

const enServidor = (id: string, codigo: string, fecha: string, estado: EstadoTareaRutina) =>
  db.tareas.put({ id, centro_id: CENTRO.id, plantilla_id: `t-${codigo}`, plantilla_version: 1, fecha, area_id: null, parvada_id: null, estado, motivo_omision: null })

const DATOS = {
  parvada: PARVADA, hembras_presentes: 100, mortalidad: 1, alimento_etapa: 'crecimiento', alimento_cantidad: 3, alimento_unidad: 'kg', alimento_como: 'pesado', agua_litros: 20, comportamiento: 'normal',
}

function captura(fecha: string, estado: CapturaLocal['estado'], cambios: Partial<CapturaLocal> = {}): CapturaLocal {
  const marca = `${fecha}T20:00:00.000Z`
  return {
    id: r02(fecha), tareaId: r02(fecha), centroId: CENTRO.id, plantillaId: 't-R-02', plantillaVersion: 1, plantillaCodigo: 'R-02', fecha, areaId: null,
    parvadaId: PARVADA, datos: DATOS, camposActualizadosEn: Object.fromEntries(Object.keys(DATOS).map((k) => [k, marca])), fotoIds: [], capturadoEn: marca,
    estado, intentos: 0, ...(estado === 'enviada' ? { enviadaEn: marca } : {}), ...cambios,
  }
}

function sesion(roles: RolApp[]): EstadoSesion {
  const { comoSupabase } = crearClienteFalso({ errorConsultas: { message: 'Failed to fetch' } })
  const nada = () => undefined
  const nadaAsincrono = async () => undefined
  return {
    cliente: comoSupabase, cargando: false, sesion: null, sesionSinConexion: true, persona: null, errorPerfil: false, reintentarPerfil: nada, membresias: [], roles,
    esRolDeRed: false, mustChangePassword: false, estadoAcceso: null, destinoAcceso: null, revisarAcceso: nadaAsincrono, centros: [CENTRO], centrosDeTrabajo: [CENTRO],
    centroActivo: CENTRO, elegirCentro: nada, refrescarSesion: nadaAsincrono, salir: nadaAsincrono,
  }
}

function montar(ruta: string, roles: RolApp[] = ['campo']) {
  const router = createMemoryRouter(
    [
      { path: '/centros/hoy', element: <PaginaHoy /> },
      { path: '/centros/dias-anteriores', element: <PaginaDiasAnteriores /> },
      { path: '/centros/capturar/nueva/:codigo', element: <PaginaCapturaNueva /> },
      { path: '/centros/capturar/:tareaId', element: <PaginaCapturaTarea /> },
    ],
    { initialEntries: [ruta] },
  )
  return render(
    <SesionContexto.Provider value={sesion(roles)}>
      <RouterProvider router={router} />
    </SesionContexto.Provider>,
  )
}

const faltantes = async (hoy = HOY, roles: RolApp[] = ['campo', 'responsable_centro'], locales: CapturaLocal[] = []) =>
  diasConFaltantes(await leerCatalogo(CENTRO.id), CENTRO, hoy, roles, locales)
const fechas = (dias: { fecha: string }[]) => dias.map((d) => d.fecha)
const codigos = (dias: { fecha: string; rutinas: { codigo: string }[] }[]) => dias.map((d) => [d.fecha, ...d.rutinas.map((r) => r.codigo)])

type Usuario = ReturnType<typeof userEvent.setup>
const siguiente = (user: Usuario) => user.click(screen.getByRole('button', { name: /Siguiente/ }))
const escribir = async (user: Usuario, etiqueta: string, valor: string) => user.type(await screen.findByLabelText(etiqueta), valor)
const amarillos = () => [...screen.queryAllByRole('link'), ...screen.queryAllByRole('button')].filter((e) => e.className.split(/\s+/).includes('bg-yema'))

async function llenarR02(user: Usuario) {
  await escribir(user, 'Hembras presentes', '100')
  await siguiente(user)
  await escribir(user, 'Aves muertas', '1')
  await siguiente(user)
  await user.click(await screen.findByRole('radio', { name: 'Crecimiento' }))
  await escribir(user, 'Cantidad de alimento', '3')
  await user.click(screen.getByRole('radio', { name: /^Kilos/ }))
  await user.click(screen.getByRole('radio', { name: /^Lo pesé/ }))
  await siguiente(user)
  await escribir(user, 'Agua (opcional)', '20')
  await siguiente(user)
  await user.click(await screen.findByRole('radio', { name: 'Normal' }))
  await siguiente(user)
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(`${HOY}T18:00:00Z`))
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false })
  await Promise.all(db.tables.map((t) => t.clear()))
})

afterEach(() => {
  vi.useRealTimers()
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => true })
})

describe('Qué días y qué rutinas faltan', () => {
  it('del más reciente al más antiguo, sin hoy y nunca antes del arranque', async () => {
    await guardar()
    expect(fechas(await faltantes())).toEqual(['2026-03-12', '2026-03-11', '2026-03-10'])
  })

  it('son 7 días aunque el centro haya arrancado mucho antes', async () => {
    await guardar({ arranque: '2026-01-02' })
    const dias = fechas(await faltantes())
    expect(dias).toHaveLength(7)
    expect(dias.at(-1)).toBe('2026-03-06')
  })

  it('sin fecha de arranque cuenta desde la tarea más antigua del celular; sin tareas no falta nada', async () => {
    await guardar({ arranque: null })
    expect(await faltantes()).toEqual([])
    await enServidor(r02('2026-03-11'), 'R-02', '2026-03-11', 'enviada')
    expect(fechas(await faltantes())).toEqual(['2026-03-12'])
  })

  it('solo las rutinas que captura su rol', async () => {
    await guardar({ plantillas: [fila('R-02'), fila('R-19')] })
    expect(codigos(await faltantes(HOY, ['campo']))[0]).toEqual(['2026-03-12', 'R-02'])
    expect(codigos(await faltantes(HOY, ['responsable_centro']))[0]).toEqual(['2026-03-12', 'R-02', 'R-19'])
    expect(await faltantes(HOY, ['comercial'])).toEqual([])
  })

  it('el reporte del sábado sigue el lunes y el jueves, y el domingo de la otra semana ya no', async () => {
    await guardar({ arranque: '2026-03-01', plantillas: [fila('R-21')] })
    for (const hoy of ['2026-03-09', '2026-03-12']) {
      const dias = await faltantes(hoy)
      expect(fechas(dias)).toEqual(['2026-03-07'])
      expect(dias[0].rutinas[0]).toMatchObject({ id: idTarea(CENTRO.id, 'R-21', '2026-03-07'), nombre: 'Reporte del sábado 7 de marzo' })
    }
    expect(fechas(await faltantes('2026-03-15'))).toEqual(['2026-03-14'])
  })

  it('cada parvada, solo los días en que se le esperaba bitácora', async () => {
    const otra = (n: number, cambios: Partial<Parvada>): Parvada => ({ ...PARVADA_BASE, id: `p0000000-0000-4000-8000-00000000000${n}`, codigo: `CRE-DEMO-0${n}`, ...cambios })
    const cerrada = otra(2, { activa: false, cerrada_en: '2026-03-12' })
    const cerradaSinFecha = otra(3, { activa: false })
    const nueva = otra(4, { fecha_alta: '2026-03-12' })
    const separada = otra(5, { fecha_alta: '2026-03-10', origen_parvada_id: PARVADA, creado_en: '2026-03-12T16:00:00.000Z' })
    const sinNacer = otra(6, { fecha_nacimiento: '2026-03-12' })
    await guardar({ parvadas: [cerrada, cerradaSinFecha, nueva, separada, sinNacer] })
    const dias = await faltantes()
    expect(dias.map((d) => [d.fecha, ...d.rutinas.map((r) => r.parvadaId)])).toEqual([
      ['2026-03-12', nueva.id, separada.id, sinNacer.id],
      ['2026-03-11', cerrada.id],
      ['2026-03-10', cerrada.id],
    ])
  })

  it('una rutina nueva no falta antes del día en que se empezó a esperar', async () => {
    await guardar({ plantillas: [fila('R-02'), fila('R-19', { esperada_desde: '2026-03-12' })] })
    expect(codigos(await faltantes())).toEqual([['2026-03-12', 'R-02', 'R-19'], ['2026-03-11', 'R-02'], ['2026-03-10', 'R-02']])
  })

  it.each(['enviada', 'revisada', 'omitida'] as const)('lo que el servidor ya tiene (%s) no falta', async (estado) => {
    await guardar()
    await enServidor(r02('2026-03-11'), 'R-02', '2026-03-11', estado)
    expect(fechas(await faltantes())).toEqual(['2026-03-12', '2026-03-10'])
  })

  it.each(['pendiente', 'enviando', 'error', 'enviada'] as const)('lo que está en el celular (%s) no falta; un borrador sí, y se dice', async (estado) => {
    await guardar()
    const dias = await faltantes(HOY, ['campo'], [captura('2026-03-11', estado), captura('2026-03-10', 'borrador')])
    expect(dias.map((d) => [d.fecha, d.rutinas[0].estado])).toEqual([['2026-03-12', 'pendiente'], ['2026-03-10', 'borrador']])
  })

  it('al pasar una parvada de crecedora a reproductora, los días con su bitácora anterior no piden la otra', async () => {
    const r01 = (fecha: string) => idTarea(CENTRO.id, 'R-01', fecha, PARVADA)
    const corral = 'a0000000-0000-4000-8000-000000000009'
    const reproductora = 'm0000000-0000-4000-8000-000000000009'
    await guardar({ plantillas: [fila('R-01'), fila('R-02')], parvadas: [{ ...PARVADA_BASE, area_id: corral }] })
    await db.modulos.put({ id: reproductora, centro_id: CENTRO.id, tipo: 'reproductora', activo: true })
    await db.areas.put({ id: corral, centro_id: CENTRO.id, modulo_id: reproductora, nombre: 'Caseta Ejemplo', tipo_area: 'caseta', capacidad: 200, activa: true })
    await enServidor(r02('2026-03-12'), 'R-02', '2026-03-12', 'enviada')
    // La del 11 sigue en la cola; la del 10 no se hizo y sí falta.
    expect(codigos(await faltantes(HOY, ['campo'], [captura('2026-03-11', 'pendiente')]))).toEqual([['2026-03-10', 'R-01']])
    const buscar = async (fecha: string) => buscarRutinaReciente(await leerCatalogo(CENTRO.id), CENTRO, HOY, r01(fecha), ['campo'])
    expect(await buscar('2026-03-12')).toBeNull()
    expect((await buscar('2026-03-10'))?.rutina.codigo).toBe('R-01')
    // Una que ya se hizo se sigue abriendo.
    await enServidor(r01('2026-03-12'), 'R-01', '2026-03-12', 'enviada')
    expect((await buscar('2026-03-12'))?.rutina.codigo).toBe('R-01')
  })

  it('una tarea se encuentra con su día; la de hace 9 días o de antes del arranque, no', async () => {
    await guardar({ arranque: '2026-03-07' })
    const buscar = async (fecha: string) => buscarRutinaReciente(await leerCatalogo(CENTRO.id), CENTRO, HOY, r02(fecha), ['campo'])
    expect((await buscar(HOY))?.fecha).toBe(HOY)
    expect(await buscar('2026-03-07')).toMatchObject({ fecha: '2026-03-07', rutina: { codigo: 'R-02', parvadaId: PARVADA } })
    expect(await buscar('2026-03-06')).toBeNull()
    expect(await buscar('2026-03-04')).toBeNull()
  })

})

describe('Capturar un día anterior sin señal', () => {
  it('Hoy avisa cuántas faltan sin tocar el avance, y la lista dice de cuándo es', async () => {
    await guardar()
    await db.capturas.put(captura('2026-03-11', 'pendiente'))
    const { unmount } = montar('/centros/hoy')
    expect(await screen.findByRole('link', { name: /Faltan 2 rutinas de días anteriores/ })).toHaveAttribute('href', '/centros/dias-anteriores')
    expect(screen.getByRole('heading', { name: 'Te falta 1 rutina' })).toBeInTheDocument()
    expect(amarillos()).toHaveLength(1)
    unmount()

    montar('/centros/dias-anteriores')
    expect(await screen.findByText('Esta lista es de hoy a las 08:20.')).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['jueves 12 de marzo', 'martes 10 de marzo'])
    const enlaces = screen.getAllByRole('article').map((a) => within(a).getByRole('link').getAttribute('href'))
    expect(enlaces).toEqual([`/centros/capturar/${r02('2026-03-12')}`, `/centros/capturar/${r02('2026-03-10')}`])
  })

  it('dice de qué día es antes de empezar, la encola con su fecha y su id, y deja de faltar', async () => {
    await guardar()
    const user = userEvent.setup()
    montar(`/centros/capturar/${r02('2026-03-11')}`)
    expect(await screen.findByText('Esta captura es del miércoles 11 de marzo. Quedará como capturada después.')).toBeInTheDocument()
    await llenarR02(user)
    await user.click(screen.getByRole('button', { name: /^Enviar/ }))
    const volver = await screen.findByRole('link', { name: 'Volver a Días anteriores' })
    const guardadas = await db.capturas.toArray()
    expect(guardadas).toHaveLength(1)
    expect(guardadas[0]).toMatchObject({ id: r02('2026-03-11'), tareaId: r02('2026-03-11'), fecha: '2026-03-11', parvadaId: PARVADA, estado: 'pendiente' })
    // La hora es la de ahora: no se hace pasar por una captura a tiempo.
    expect(guardadas[0].capturadoEn.slice(0, 10)).toBe(HOY)

    await user.click(volver)
    await screen.findByText(/Esto faltó en los últimos 7 días/)
    expect(screen.queryByText('miércoles 11 de marzo')).not.toBeInTheDocument()
  }, 20_000)

  it('un borrador de ayer se retoma en su día y también avisa', async () => {
    await guardar()
    await db.capturas.put(captura('2026-03-12', 'borrador'))
    const user = userEvent.setup()
    montar(`/centros/capturar/${r02('2026-03-12')}`)
    expect(await screen.findByText(/Esta captura es del jueves 12 de marzo\. Quedará como capturada después\./)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^Enviar/ }))
    await waitFor(async () => expect(await db.capturas.get(r02('2026-03-12'))).toMatchObject({ estado: 'pendiente', fecha: '2026-03-12' }))
  })

  it.each([
    ['2026-03-13T09:59:59Z', false],
    ['2026-03-13T10:00:00Z', true],
  ])('la de ayer avisa que queda después solo desde las 4:00 (%s: %s)', async (ahora, avisa) => {
    vi.setSystemTime(new Date(ahora))
    await guardar()
    montar(`/centros/capturar/${r02('2026-03-12')}`)
    await screen.findByLabelText('Hembras presentes')
    expect(Boolean(screen.queryByText(/Quedará como capturada después/))).toBe(avisa)
  })

  it('la de hoy no dice nada de otro día', async () => {
    await guardar()
    montar(`/centros/capturar/${r02(HOY)}`)
    await screen.findByLabelText('Hembras presentes')
    expect(screen.queryByText(/Quedará como capturada después/)).not.toBeInTheDocument()
  })

  it('«igual que ayer» compara con el día anterior al capturado, no con lo más nuevo', async () => {
    await guardar()
    const otros = { ...DATOS, hembras_presentes: 98, mortalidad: 0, alimento_cantidad: 7, agua_litros: 44 }
    await db.capturas.bulkPut([captura('2026-03-10', 'enviada'), captura('2026-03-11', 'borrador'), captura('2026-03-12', 'enviada', { datos: otros })])
    const { unmount } = montar(`/centros/capturar/${r02('2026-03-11')}`)
    expect(await screen.findByText(/iguales a los de ayer/)).toBeInTheDocument()
    unmount()

    // Si el día anterior tuvo otros números, no avisa aunque el siguiente sea igual.
    await db.capturas.bulkPut([captura('2026-03-10', 'enviada', { datos: otros }), captura('2026-03-12', 'enviada')])
    montar(`/centros/capturar/${r02('2026-03-11')}`)
    expect(await screen.findByText('Todo se ve bien.')).toBeInTheDocument()
  })

  it('las aves de hoy no se comparan con una captura de hace 3 días', async () => {
    await guardar()
    await db.operacion.put({
      ...operacionVacia(CENTRO.id),
      sincronizadoEn: '2026-03-13T14:20:00.000Z',
      aves: [{
        parvada_id: PARVADA, hembras_actuales: 95, machos_actuales: 0, mortalidad_hembras_acumulada: 0, mortalidad_machos_acumulada: 0, salidas_acumuladas: 0, ultima_bitacora: '2026-03-12',
      }],
    })
    const user = userEvent.setup()
    const { unmount } = montar(`/centros/capturar/${r02(HOY)}`)
    await escribir(user, 'Hembras presentes', '100')
    expect(await screen.findByText(/Anotaste más aves/)).toBeInTheDocument()
    unmount()

    montar(`/centros/capturar/${r02('2026-03-10')}`)
    await escribir(user, 'Hembras presentes', '100')
    // Ya se guardó y ya se leyeron las aves del celular.
    await waitFor(async () => expect((await db.capturas.get(r02('2026-03-10')))?.datos.hembras_presentes).toBe(100))
    expect(screen.queryByText(/Anotaste más aves/)).not.toBeInTheDocument()
  })

  it('una tarea de hace 9 días dice que ya no está en la lista', async () => {
    await guardar({ arranque: '2026-01-02' })
    montar(`/centros/capturar/${r02('2026-03-04')}`)
    expect(await screen.findByText('Esta rutina ya no está en tu lista de hoy')).toBeInTheDocument()
  })

  it('en la limpieza del lunes, otra área sigue siendo del lunes', async () => {
    const lunes = '2026-03-09'
    const tarea = idTarea(CENTRO.id, 'R-10', lunes)
    await guardar({ arranque: '2026-03-01', plantillas: [fila('R-10')] })
    await db.capturas.put(captura(lunes, 'enviada', { id: 'limpieza-1', tareaId: tarea, plantillaId: 't-R-10', plantillaCodigo: 'R-10', areaId: CORRALES[0], parvadaId: null, datos: { area: CORRALES[0] } }))
    const user = userEvent.setup()
    montar(`/centros/capturar/${tarea}`)
    await user.click(await screen.findByRole('link', { name: 'Registrar otra área' }))
    await user.click(await screen.findByRole('radio', { name: 'Corral Ejemplo 2' }))
    await waitFor(async () => expect(await db.capturas.count()).toBe(2))
    expect((await db.capturas.toArray()).find((c) => c.id !== 'limpieza-1')).toMatchObject({ tareaId: tarea, fecha: lunes, areaId: CORRALES[1] })
  })
})

describe('Un borrador sin tarea que se retoma otro día', () => {
  const RUTA = '/centros/capturar/nueva/R-10'
  const porId = (id: string) => db.capturas.get(id)

  /** El miércoles no toca limpieza: se empieza sin tarea y se deja a medias. */
  async function empezarElMiercoles(user: Usuario) {
    vi.setSystemTime(new Date('2026-03-11T18:00:00Z'))
    await guardar({ plantillas: [fila('R-10', { frecuencia: { tipo: 'semanal', dias: [1] } })] })
    const { unmount } = montar(RUTA)
    await user.click(await screen.findByRole('radio', { name: 'Corral Ejemplo 1' }))
    await waitFor(async () => expect(await db.capturas.count()).toBe(1))
    unmount()
    vi.setSystemTime(new Date(`${HOY}T18:00:00Z`))
    return (await db.capturas.toArray())[0].id
  }

  it('conserva la fecha en que se empezó, y lo dice', async () => {
    const user = userEvent.setup()
    const id = await empezarElMiercoles(user)
    montar(RUTA)
    expect(await screen.findByText('La empezaste otro día y se guarda con esa fecha.')).toBeInTheDocument()
    expect(screen.getByText('del miércoles 11 de marzo')).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'Corral Ejemplo 2' }))
    await waitFor(async () => expect((await porId(id))?.areaId).toBe(CORRALES[1]))
    expect(await porId(id)).toMatchObject({ fecha: '2026-03-11', tareaId: null })
    expect(await db.capturas.count()).toBe(1)
  })

  it('deja empezar una de hoy sin tocar la del otro día', async () => {
    const user = userEvent.setup()
    const id = await empezarElMiercoles(user)
    const antes = await porId(id)
    montar(RUTA)
    await user.click(await screen.findByRole('link', { name: 'Empezar una de hoy' }))
    await waitFor(() => expect(screen.queryByText('Seguiste donde te quedaste.')).not.toBeInTheDocument())
    const corral = await screen.findByRole('radio', { name: 'Corral Ejemplo 2' })
    expect(screen.getByRole('radio', { name: 'Corral Ejemplo 1' })).not.toBeChecked()
    await user.click(corral)
    await waitFor(async () => expect(await db.capturas.count()).toBe(2))
    expect((await db.capturas.toArray()).find((c) => c.id !== id)).toMatchObject({ fecha: HOY, areaId: CORRALES[1] })
    expect(await porId(id)).toEqual(antes)
  })
})
