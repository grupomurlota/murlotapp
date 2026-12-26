import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { vi } from 'vitest'
import { PaginaCapturaGuardada, PaginaCapturaTarea } from '../src/features/centros/PaginaCaptura'
import { PaginaDiasAnteriores } from '../src/features/centros/PaginaDiasAnteriores'
import { PaginaFirmarInforme } from '../src/features/centros/PaginaFirmarInforme'
import { PaginaHoy } from '../src/features/centros/PaginaHoy'
import { PaginaInforme } from '../src/features/centros/PaginaInforme'
import type { FirmaInforme, InformeSemanal, TareaInforme } from '../src/lib/mando/informe'
import { db, type CapturaLocal } from '../src/lib/offline/db'
import { PLANTILLAS_FASE_1 } from '../src/lib/routines/plantillasFase1'
import { idTarea } from '../src/lib/routines/tareas'
import type { RolApp } from '../src/lib/supabase/roles'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import type { CentroResumen, PlantillaRutinaFila } from '../src/lib/supabase/tipos'
import { crearClienteFalso, crearSesionFalsa, RESPUESTA_SIN_FUNCION, respuestaEstado, UID_PRUEBA } from './apoyo/clienteFalso'

/*
 * Revisar y firmar el informe semanal en Centros. La cola y la base del celular son las de verdad; solo se simula el
 * envío. El corte es el sábado 19 de diciembre de 2026.
 */
vi.mock('../src/lib/offline/sincronizar', () => ({ intentarEnviar: async () => undefined, reintentarAhora: async () => undefined }))

/* Datos INVENTADOS. */
const CENTRO: CentroResumen = { id: 'c0000000-0000-4000-8000-000000000001', codigo: 'VER', nombre: 'CIIDENNA Prueba', activo: true }
const MODULO = 'm0000000-0000-4000-8000-000000000001'
const CORRAL = 'a0000000-0000-4000-8000-000000000001'
const PARVADA = 'p0000000-0000-4000-8000-000000000001'
const CORTE = '2026-12-19'
const FIRMA = idTarea(CENTRO.id, 'R-21', CORTE)
const CALCULADO = '2026-12-19T15:00:00.123456+00:00'
const DIAS = ['12', '13', '14', '15', '16', '17', '18'].map((d) => `2026-12-${d}`)
const r02 = (fecha: string) => idTarea(CENTRO.id, 'R-02', fecha, PARVADA)

function fila(codigo: string): PlantillaRutinaFila {
  const p = PLANTILLAS_FASE_1.find((x) => x.codigo === codigo)!
  return {
    id: `t-${codigo}`, codigo, version: p.version, vigente: true, nombre: p.nombre, modulo: p.modulo, centros: [...p.centros], frecuencia: p.frecuencia,
    frecuencia_texto: p.frecuenciaTexto, por: p.por, quien_captura: p.quienCaptura, roles_captura: [...p.rolesCaptura],
    campos: p.campos as unknown as PlantillaRutinaFila['campos'], validaciones: p.validaciones, foto: p.foto, sop: p.sop, indicador: p.indicador, fase: p.fase,
  }
}

const hecha = (fecha: string): TareaInforme => ({ id: r02(fecha), fecha, codigo: 'R-02', estado: 'enviada', motivo_omision: null })
const FIRMADO: FirmaInforme = { nombre: 'Persona Prueba', firmado_en: '2026-12-19T16:00:00+00:00', comentario: null, motivo_faltantes: null, rutinas_faltantes: null, llegaron_despues: 0, contenido: null }

/** Hechas todas menos las de los dos últimos días. */
const informe = (cambios: Partial<InformeSemanal> = {}): InformeSemanal => ({
  actual: {
    version: 1, centro: { id: CENTRO.id, codigo: 'VER', nombre: CENTRO.nombre }, corte: CORTE, desde: DIAS[0]!, hasta: DIAS[6]!, semana_iso: 51, calculado_en: CALCULADO, apartados: ['aves'],
    semana: { areas: [], observaciones_centro: [], incubacion: [], bodega: [], vacunas: [], movimientos: [], logistica: {} },
    al_dia: { existencias: [], dias_alimento: null, vacunas_pendientes: [] },
  },
  firma: null, tareas: DIAS.slice(0, 5).map(hecha), arranque: '2026-12-01', oculto: [], ...cambios,
})

const captura = (codigo: string, id: string, fecha: string, estado: CapturaLocal['estado'], datos: Record<string, unknown>): CapturaLocal => {
  const marca = `${fecha}T17:00:00.000Z`
  return {
    id, tareaId: id, centroId: CENTRO.id, plantillaId: `t-${codigo}`, plantillaVersion: 2, plantillaCodigo: codigo, fecha, areaId: null, parvadaId: codigo === 'R-02' ? PARVADA : null,
    datos, camposActualizadosEn: Object.fromEntries(Object.keys(datos).map((k) => [k, marca])), fotoIds: [], autorId: UID_PRUEBA, capturadoEn: marca, estado, intentos: 0,
    ...(estado === 'enviada' ? { enviadaEn: marca } : {}),
  }
}
const laFirma = (estado: CapturaLocal['estado'], datos: Record<string, unknown>) => captura('R-21', FIRMA, CORTE, estado, datos)
const enCatalogo = () => db.tareas.put({ id: FIRMA, centro_id: CENTRO.id, plantilla_id: 't-R-21', plantilla_version: 2, fecha: CORTE, area_id: null, parvada_id: null, estado: 'enviada', motivo_omision: null })
const conCopia = (cual = informe()) => db.informes.put({ centroId: CENTRO.id, personaId: UID_PRUEBA, corte: CORTE, informe: cual, descargadoEn: '2026-12-19T15:00:01.000Z' })

function conSenal(si: boolean) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => si })
}

interface Opciones {
  roles?: RolApp[]
  /** Con señal, lo que contesta `informe_semanal`. Sin esto no hay señal. */
  responde?: InformeSemanal | typeof RESPUESTA_SIN_FUNCION
}

function montar(ruta: string, { roles = ['responsable_centro'], responde }: Opciones = {}) {
  conSenal(responde !== undefined)
  // El catálogo no se vuelve a descargar: se queda el del celular.
  const { comoSupabase, control } = crearClienteFalso({ errorConsultas: { message: 'Failed to fetch' } })
  control.respuestasRpc = { mi_estado_de_acceso: respuestaEstado('activa'), ...(responde ? { informe_semanal: 'actual' in responde ? { data: responde, error: null } : responde } : {}) }
  const nada = () => undefined
  const nadaAsincrono = async () => undefined
  const sesion: EstadoSesion = {
    cliente: comoSupabase, cargando: false, sesion: crearSesionFalsa(), sesionSinConexion: false, persona: null, errorPerfil: false, reintentarPerfil: nada, membresias: [], roles,
    esRolDeRed: false, mustChangePassword: false, estadoAcceso: null, destinoAcceso: null, revisarAcceso: nadaAsincrono, centros: [CENTRO], centrosDeTrabajo: [CENTRO],
    centroActivo: CENTRO, elegirCentro: nada, refrescarSesion: nadaAsincrono, salir: nadaAsincrono,
  }
  const router = createMemoryRouter(
    [
      { path: '/centros/hoy', element: <PaginaHoy /> },
      { path: '/centros/dias-anteriores', element: <PaginaDiasAnteriores /> },
      { path: '/centros/capturar/:tareaId', element: <PaginaCapturaTarea /> },
      { path: '/centros/capturas/:capturaId', element: <PaginaCapturaGuardada /> },
      { path: '/centros/informe/:corte?', element: <PaginaInforme /> },
      { path: '/centros/informe/:corte/firmar', element: <PaginaFirmarInforme /> },
    ],
    { initialEntries: [ruta] },
  )
  render(
    <SesionContexto.Provider value={sesion}>
      <RouterProvider router={router} />
    </SesionContexto.Provider>,
  )
  return { router, control, user: userEvent.setup(), donde: () => router.state.location.pathname }
}

type Usuario = ReturnType<typeof userEvent.setup>
const siguiente = (user: Usuario) => user.click(screen.getByRole('button', { name: /Siguiente/ }))
const amarillos = () => [...screen.queryAllByRole('link'), ...screen.queryAllByRole('button')].filter((e) => e.className.split(/\s+/).includes('bg-yema'))
const irAFirmar = () => screen.findByRole('link', { name: 'Revisar y firmar' })
const verInforme = () => screen.findByRole('heading', { name: 'Sábado 12 a viernes 18 de diciembre de 2026' })
const enDia = (dia: string) => vi.setSystemTime(new Date(`${dia}T18:00:00Z`))

async function firmarConSi(user: Usuario) {
  await user.click(within(await screen.findByRole('group', { name: /Reviso y firmo/ })).getByRole('radio', { name: 'Sí' }))
  await siguiente(user)
  await user.click(screen.getByRole('button', { name: 'Enviar informe' }))
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  enDia(CORTE)
  await Promise.all(db.tables.map((t) => t.clear()))
  await db.centros.put({ ...CENTRO, fecha_arranque: '2026-12-01' })
  await db.modulos.put({ id: MODULO, centro_id: CENTRO.id, tipo: 'crecedora', activo: true })
  await db.areas.put({ id: CORRAL, centro_id: CENTRO.id, modulo_id: MODULO, nombre: 'Corral Ejemplo', tipo_area: 'corral', capacidad: 200, activa: true })
  await db.parvadas.put({
    id: PARVADA, centro_id: CENTRO.id, area_id: CORRAL, linea_id: null, codigo: 'CRE-DEMO-01', lote_origen: null, fecha_nacimiento: '2026-10-05',
    hembras_iniciales: 105, machos_iniciales: 0, etapa: 'crecimiento', destino: 'propia', activa: true,
  })
  await db.plantillas.bulkPut([fila('R-02'), fila('R-21')])
  await db.sincronizaciones.put({ centroId: CENTRO.id, sincronizadoEn: '2026-12-19T14:20:00.000Z', fechaTareas: CORTE })
})

afterEach(() => {
  vi.useRealTimers()
  conSenal(true)
})

describe('Del sábado al informe', () => {
  it('Hoy abre el informe, no el formulario', async () => {
    const { user, donde } = montar('/centros/hoy', { responde: informe() })
    await user.click(await screen.findByRole('link', { name: /Informe semanal/ }))
    expect(await verInforme()).toBeVisible()
    expect(donde()).toBe(`/centros/informe/${CORTE}`)
    expect(await irAFirmar()).toHaveAttribute('href', `/centros/informe/${CORTE}/firmar`)
    expect(amarillos()).toHaveLength(1)
  })

  it('la tarea y un borrador también; con error, directo a la firma', async () => {
    await conCopia()
    const tarea = montar(`/centros/capturar/${FIRMA}`)
    await waitFor(() => expect(tarea.donde()).toBe(`/centros/informe/${CORTE}`))
    await db.capturas.put(laFirma('borrador', { comentario: 'Va bien' }))
    const borrador = montar(`/centros/capturas/${FIRMA}`)
    await waitFor(() => expect(borrador.donde()).toBe(`/centros/informe/${CORTE}`))
    await db.capturas.put({ ...laFirma('error', { firma: true, faltaron_rutinas: 'si' }), ultimoError: 'Escribe por qué faltaron rutinas.' })
    const conError = montar(`/centros/capturas/${FIRMA}`)
    await waitFor(() => expect(conError.donde()).toBe(`/centros/informe/${CORTE}/firmar`))
    expect(await screen.findByLabelText(/Motivo de las rutinas faltantes/)).toBeInTheDocument()
  })

  it('una fecha a media semana se ajusta a su sábado; una que no llega o no es fecha abre el último', async () => {
    await conCopia()
    enDia('2026-12-21')
    const ajustada = montar('/centros/informe/2026-12-21')
    await waitFor(() => expect(ajustada.donde()).toBe(`/centros/informe/${CORTE}`))
    for (const mala of ['2027-01-02', '2026-02-31', 'nada']) {
      const { donde } = montar(`/centros/informe/${mala}`)
      await waitFor(() => expect(donde()).toBe('/centros/informe'))
    }
  })
})

describe('Firmar', () => {
  it('sin señal y con copia: lleva las rutinas que faltaron, pide el motivo y guarda la hora de las cifras que se vieron', async () => {
    await conCopia()
    const { user, donde } = montar(`/centros/informe/${CORTE}`)
    expect(await screen.findByText(/^Datos hasta el 19 de diciembre de 2026 a las 0?9:00/)).toBeVisible()
    expect(screen.getByText('Faltaron 2 rutinas.')).toBeVisible()
    await user.click(await irAFirmar())
    await user.type(await screen.findByLabelText(/Motivo de las rutinas faltantes/), 'Se fue la luz')
    await firmarConSi(user)
    const volver = await screen.findByRole('link', { name: 'Volver al informe' })
    expect(await db.capturas.toArray()).toMatchObject([
      { id: FIRMA, tareaId: FIRMA, fecha: CORTE, estado: 'pendiente', datos: { faltaron_rutinas: 'si', rutinas_faltantes: 2, motivo_faltantes: 'Se fue la luz', datos_hasta: CALCULADO, firma: true } },
    ])
    await user.click(volver)
    expect(await screen.findByText('La firma está guardada en tu celular.')).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Revisar y firmar' })).not.toBeInTheDocument()
    expect(donde()).toBe(`/centros/informe/${CORTE}`)
  }, 20_000)

  it('el viernes se ve, pero no se firma', async () => {
    enDia('2026-12-18')
    await conCopia()
    const { donde } = montar(`/centros/informe/${CORTE}/firmar`)
    expect(await screen.findByText('Se firma desde el sábado 19 de diciembre.')).toBeVisible()
    expect(donde()).toBe(`/centros/informe/${CORTE}`)
    expect(screen.queryByRole('link', { name: 'Revisar y firmar' })).not.toBeInTheDocument()
  })

  it('sin copia y sin señal no se firma', async () => {
    const { donde } = montar(`/centros/informe/${CORTE}/firmar`)
    expect(await screen.findByText('Necesitas señal una vez para ver el informe antes de firmarlo')).toBeVisible()
    expect(donde()).toBe(`/centros/informe/${CORTE}`)
    expect(amarillos()).toHaveLength(0)
  })

  it('campo lo lee y no lo firma', async () => {
    await conCopia()
    const { donde } = montar(`/centros/informe/${CORTE}/firmar`, { roles: ['campo'] })
    expect(await verInforme()).toBeVisible()
    expect(donde()).toBe(`/centros/informe/${CORTE}`)
    expect(screen.queryByRole('link', { name: 'Revisar y firmar' })).not.toBeInTheDocument()
  })

  it('lo que sigue en el celular se dice y no cuenta como faltante; lo ya enviado tampoco', async () => {
    await conCopia(informe({ tareas: DIAS.slice(0, 4).map(hecha) }))
    await db.capturas.bulkPut([
      captura('R-02', r02(DIAS[4]!), DIAS[4]!, 'enviada', {}),
      captura('R-02', r02(DIAS[5]!), DIAS[5]!, 'pendiente', {}),
      captura('R-02', r02(DIAS[6]!), DIAS[6]!, 'error', {}),
    ])
    const { user } = montar(`/centros/informe/${CORTE}`)
    expect(await screen.findByText('2 capturas de esta semana siguen en tu celular.')).toBeVisible()
    expect(screen.getByText('No faltó ninguna.')).toBeVisible()
    await user.click(await irAFirmar())
    await screen.findByLabelText(/Comentario de la semana/)
    expect(screen.queryByLabelText(/Motivo de las rutinas faltantes/)).not.toBeInTheDocument()
  })

  it('un «No» no es firma: se abre con sus datos y se corrige con el mismo id', async () => {
    enDia('2026-12-21')
    await conCopia(informe({ tareas: DIAS.map(hecha) }))
    await enCatalogo()
    await db.capturas.put(laFirma('enviada', { comentario: 'Semana tranquila', faltaron_rutinas: 'no', firma: false }))
    const { user } = montar('/centros/hoy')
    await user.click(await screen.findByRole('link', { name: /Falta firmar el informe del sábado 19/ }))
    expect(await screen.findByText(/se envió con «No» en la firma/)).toBeVisible()
    await user.click(await irAFirmar())
    expect(await screen.findByRole('radio', { name: 'No' })).not.toBeChecked()
    await firmarConSi(user)
    await waitFor(async () => expect(await db.capturas.toArray()).toMatchObject([{ id: FIRMA, fecha: CORTE, estado: 'pendiente', datos: { comentario: 'Semana tranquila', firma: true } }]))
  }, 20_000)

  it.each([
    ['con la misma versión', 2, ['datos_hasta', 'faltaron_rutinas', 'firma']],
    ['con la versión anterior', 1, ['firma']],
  ])('un «No» de otro celular, %s, se firma sin mandar vacío lo que aquí no se escribió', async (_caso, version, campos) => {
    const v1 = { ...fila('R-21'), id: 't-R-21-v1', version: 1, vigente: false }
    await db.plantillas.put({ ...v1, campos: v1.campos.filter((c) => ['comentario', 'firma'].includes(c.id)) })
    await enCatalogo()
    if (version === 1) await db.tareas.update(FIRMA, { plantilla_id: v1.id, plantilla_version: 1 })
    const { user, donde } = montar(`/centros/informe/${CORTE}`, { responde: informe({ tareas: DIAS.map(hecha) }) })
    await user.click(await irAFirmar())
    expect(await screen.findByLabelText(/Comentario de la semana/)).toBeInTheDocument()
    expect(donde()).toBe(`/centros/informe/${CORTE}/firmar`)
    await firmarConSi(user)
    await waitFor(async () => expect(await db.capturas.get(FIRMA)).toMatchObject({ estado: 'pendiente', plantillaVersion: version }))
    const { datos, camposActualizadosEn } = (await db.capturas.get(FIRMA))!
    // La base solo toca los campos que vienen: el comentario del otro celular se queda.
    expect([Object.keys(datos).sort(), Object.keys(camposActualizadosEn).sort()]).toEqual([campos, campos])
  }, 20_000)

  it.each([
    ['con lo que escribió', { nombre: 'Otra Persona', comentario: 'Semana tranquila', motivo_faltantes: 'Se fue la luz' }, 'Lo envió Otra Persona desde otro celular.', ['«Semana tranquila»', '«Se fue la luz»', /si escribes, lo reemplaza/]],
    ['sin nada escrito', { nombre: null, comentario: null, motivo_faltantes: null }, 'Se envió desde otro celular.', []],
    ['con una base que todavía no lo manda', undefined, /Si llevaba un comentario, sigue guardado/, []],
  ])('un «No» de otro celular, %s: se ve antes de firmar', async (_caso, sin_firmar, quien, escrito) => {
    await enCatalogo()
    montar(`/centros/informe/${CORTE}`, { responde: informe({ tareas: DIAS.map(hecha), sin_firmar }) })
    await irAFirmar()
    expect(screen.getByText(quien)).toBeVisible()
    for (const texto of escrito) expect(screen.getByText(texto)).toBeVisible()
    // Si no hay nada que reemplazar, no se dice.
    if (sin_firmar && !sin_firmar.comentario) expect(screen.queryByText(/reemplaza/)).not.toBeInTheDocument()
  })

  it('enviado desde otro celular y sin señal: no se ofrece firmar otra vez', async () => {
    await conCopia()
    await enCatalogo()
    montar(`/centros/informe/${CORTE}`)
    expect(await screen.findByText('El informe de esta semana ya se envió desde otro celular.')).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Revisar y firmar' })).not.toBeInTheDocument()
  })

  it('al llegar la firma, el informe se vuelve a pedir', async () => {
    await db.capturas.put(laFirma('pendiente', { firma: true, faltaron_rutinas: 'no' }))
    const { control } = montar(`/centros/informe/${CORTE}`, { responde: informe() })
    expect(await screen.findByText('La firma está guardada en tu celular.')).toBeVisible()
    control.respuestasRpc.informe_semanal = { data: informe({ firma: FIRMADO }), error: null }
    await db.capturas.put(laFirma('enviada', { firma: true, faltaron_rutinas: 'no' }))
    expect(await screen.findByText('Firmado por Persona Prueba')).toBeVisible()
  })

  it('si la base todavía no arma el informe, se firma como siempre', async () => {
    const { user, donde } = montar(`/centros/informe/${CORTE}`, { responde: RESPUESTA_SIN_FUNCION })
    expect(await screen.findByLabelText(/Comentario de la semana/)).toBeInTheDocument()
    expect(donde()).toBe(`/centros/informe/${CORTE}/firmar`)
    await user.click(within(screen.getByRole('group', { name: /¿Faltaron rutinas/ })).getByRole('radio', { name: 'No' }))
    await firmarConSi(user)
    expect(await screen.findByRole('link', { name: 'Volver a Hoy' })).toBeInTheDocument()
    expect((await db.capturas.get(FIRMA))?.datos).toMatchObject({ faltaron_rutinas: 'no', firma: true })
  }, 20_000)
})

describe('El recordatorio en Hoy', () => {
  const aviso = () => screen.queryByRole('link', { name: /Falta firmar el informe del sábado 19/ })
  /** Hoy ya leyó todo lo del celular: si el aviso fuera a salir, ya estaría. */
  const listo = async () => {
    await screen.findByRole('link', { name: /rutinas? de días anteriores/ })
    await new Promise((listo) => setTimeout(listo, 100))
  }

  it.each(['2026-12-20', '2026-12-25'])('sin firma sale el %s, y Días anteriores no lo repite', async (dia) => {
    enDia(dia)
    montar('/centros/hoy')
    await waitFor(() => expect(aviso()).toHaveAttribute('href', `/centros/informe/${CORTE}`))
    montar('/centros/dias-anteriores')
    const titulo = await screen.findByRole('heading', { name: 'sábado 19 de diciembre' })
    expect(within(titulo.closest('section')!).getAllByRole('article')).toHaveLength(1)
    expect(screen.queryByRole('link', { name: /Informe semanal/ })).not.toBeInTheDocument()
  })

  it('el sábado no: ya está en la lista', async () => {
    montar('/centros/hoy')
    await listo()
    expect(screen.getByRole('link', { name: /Informe semanal/ })).toHaveAttribute('href', `/centros/informe/${CORTE}`)
    expect(aviso()).not.toBeInTheDocument()
  })

  it.each([
    ['firmado en este celular', () => db.capturas.put(laFirma('pendiente', { firma: true }))],
    ['firmado según el informe', () => conCopia(informe({ firma: FIRMADO }))],
    ['enviado desde otro celular, sin saber más', enCatalogo],
    ['antes de que el centro arrancara', () => db.centros.put({ ...CENTRO, fecha_arranque: '2026-12-19' })],
  ])('no sale: %s', async (_caso, preparar) => {
    enDia('2026-12-21')
    await preparar()
    montar('/centros/hoy')
    await listo()
    expect(aviso()).not.toBeInTheDocument()
  })

  it('no sale para campo', async () => {
    enDia('2026-12-21')
    montar('/centros/hoy', { roles: ['campo'] })
    await listo()
    expect(aviso()).not.toBeInTheDocument()
  })

  it('con señal pregunta si lo enviado desde otro celular quedó firmado', async () => {
    enDia('2026-12-21')
    await enCatalogo()
    montar('/centros/hoy', { responde: informe() })
    await waitFor(() => expect(aviso()).toBeInTheDocument())
  })
})
