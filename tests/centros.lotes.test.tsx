import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { vi } from 'vitest'
import { PaginaCapturaGuardada, PaginaCapturaNueva } from '../src/features/centros/PaginaCaptura'
import { PaginaPendientes } from '../src/features/centros/PaginaPendientes'
import { PaginaIncubacion } from '../src/features/centros/operacion/PaginaIncubacion'
import { db, type CapturaLocal } from '../src/lib/offline/db'
import { operacionVacia, type LoteIncubacion } from '../src/lib/offline/operacion'
import { PLANTILLAS_FASE_1 } from '../src/lib/routines/plantillasFase1'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import type { CentroResumen, PlantillaRutinaFila } from '../src/lib/supabase/tipos'
import { crearClienteFalso } from './apoyo/clienteFalso'

/*
 * Un lote de incubación de punta a punta: del botón de Incubación (o de Por enviar) al paso del formulario y al
 * envío (RF-CEN-04 y 11), con lo guardado en el celular y sin señal. Datos INVENTADOS.
 */
const CENTRO: CentroResumen = { id: 'c0000000-0000-4000-8000-000000000001', codigo: 'VER', nombre: 'Prueba', activo: true }
const INCUBADORA = 'a0000000-0000-4000-8000-000000000001'
const NACEDORA = 'a0000000-0000-4000-8000-000000000002'
const ID = 'b0000000-0000-4000-8000-000000000001'

/** Entró el jueves 5 de marzo: pasa a nacedora el 24 y nace el 26. */
const CARGA = { incubadora: INCUBADORA, fecha_ingreso: '2026-03-05', hora_ingreso: '08:00', huevos_ingresados: 900, linea: 'domi' }
const EN_NACEDORA = { ...CARGA, nacedora: NACEDORA, fecha_nacedora: '2026-03-24' }
const DESCARGA = '2026-03-04T12:00:00.000Z'

const r04 = PLANTILLAS_FASE_1.find((p) => p.codigo === 'R-04')!
/** La única foto de la rutina va en el paso de la eclosión, pero se puede tomar desde la carga. */
const FOTO = r04.campos.find((c) => c.tipo === 'foto')!.id

function lote(datos: Record<string, unknown>, estado: LoteIncubacion['estado']): LoteIncubacion {
  return {
    id: ID, fecha: '2026-03-05', incubadora_area_id: INCUBADORA, fecha_ingreso: '2026-03-05', linea: 'domi', huevos_ingresados: 900, descartados: null,
    nacedora_area_id: null, fecha_nacedora: null, fecha_eclosion: null, nacidos_vivos: null, porcentaje_nacimiento: null, estado, datos,
  }
}

const CARGADO = lote(CARGA, 'cargado')
const POR_NACER = lote(EN_NACEDORA, 'en_nacedora')

async function guardar(hoy: string, lotes: LoteIncubacion[], sinPaso?: string) {
  vi.setSystemTime(new Date(`${hoy}T18:00:00Z`))
  await db.centros.put(CENTRO)
  await db.modulos.put({ id: 'm1', centro_id: CENTRO.id, tipo: 'incubacion', activo: true })
  await db.areas.bulkPut([
    { id: INCUBADORA, centro_id: CENTRO.id, modulo_id: 'm1', nombre: 'Incubadora Ejemplo', tipo_area: 'incubadora', capacidad: 5000, activa: true },
    { id: NACEDORA, centro_id: CENTRO.id, modulo_id: 'm1', nombre: 'Nacedora Ejemplo', tipo_area: 'nacedora', capacidad: 5000, activa: true },
  ])
  const campos = r04.campos.filter((c) => c.paso !== sinPaso)
  await db.plantillas.put({ ...r04, id: 'r04', campos } as unknown as PlantillaRutinaFila)
  await db.sincronizaciones.put({ centroId: CENTRO.id, sincronizadoEn: DESCARGA, fechaTareas: hoy })
  await db.operacion.put({ ...operacionVacia(CENTRO.id), sincronizadoEn: DESCARGA, lotes })
}

/** Lo del lote en este celular: lleva su mismo id. */
const enElCelular = (estado: CapturaLocal['estado'], datos: Record<string, unknown>, cambios: Partial<CapturaLocal> = {}) =>
  db.capturas.put({
    id: ID, tareaId: null, centroId: CENTRO.id, plantillaId: 'r04', plantillaVersion: 1, plantillaCodigo: 'R-04', fecha: '2026-03-05',
    areaId: null, parvadaId: null, datos, camposActualizadosEn: {}, fotoIds: [], capturadoEn: '2026-03-05T16:00:00.000Z', estado, intentos: 0, ...cambios,
  })

function montar(ruta: string) {
  const sesion: EstadoSesion = {
    cliente: crearClienteFalso({ errorConsultas: { message: 'Failed to fetch' } }).comoSupabase,
    cargando: false, sesion: null, sesionSinConexion: true, persona: null, errorPerfil: false, reintentarPerfil: () => undefined,
    membresias: [], roles: ['responsable_centro'], esRolDeRed: false, mustChangePassword: false, estadoAcceso: null, destinoAcceso: null,
    revisarAcceso: async () => undefined, centros: [CENTRO], centrosDeTrabajo: [CENTRO], centroActivo: CENTRO,
    elegirCentro: () => undefined, refrescarSesion: async () => undefined, salir: async () => undefined,
  }
  // Como al recargar o al salir y volver: no queda nada de la pantalla anterior, solo lo guardado.
  cleanup()
  const router = createMemoryRouter(
    [
      { path: '/centros/hoy', element: <p>Pantalla Hoy</p> },
      { path: '/centros/incubacion', element: <PaginaIncubacion /> },
      { path: '/centros/pendientes', element: <PaginaPendientes /> },
      { path: '/centros/capturar/nueva/:codigo', element: <PaginaCapturaNueva /> },
      { path: '/centros/capturas/:capturaId', element: <PaginaCapturaGuardada /> },
    ],
    { initialEntries: [ruta] },
  )
  render(
    <SesionContexto value={sesion}>
      <RouterProvider router={router} />
    </SesionContexto>,
  )
}

type Usuario = ReturnType<typeof userEvent.setup>
const titulo = () => screen.findByRole('heading', { level: 2, name: /^Paso \d+ de \d+:/ })
const siguiente = (user: Usuario) => user.click(screen.getByRole('button', { name: /Siguiente/ }))
const atras = (user: Usuario) => user.click(screen.getByRole('button', { name: /Atrás/ }))
const guardada = () => db.capturas.get(ID) as Promise<CapturaLocal>
const AVISO = 'Seguiste donde te quedaste.'

async function abrirDesdeIncubacion(user: Usuario, boton: RegExp) {
  montar('/centros/incubacion')
  await user.click(await screen.findByRole('button', { name: boton }))
  return titulo()
}

/** Las tres maneras de volver a lo que quedó a medias. */
const VOLVER: [string, (user: Usuario, boton: RegExp) => Promise<unknown>][] = [
  ['desde Incubación', (user, boton) => abrirDesdeIncubacion(user, boton)],
  [
    'desde Por enviar',
    async (user) => {
      montar('/centros/pendientes')
      await user.click(await screen.findByRole('link', { name: /Lote de incubación/ }))
    },
  ],
  ['al recargar', async () => montar(`/centros/capturas/${ID}`)],
]

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
  await Promise.all(db.tables.map((t) => t.clear()))
})
afterEach(() => {
  vi.useRealTimers()
  Reflect.deleteProperty(navigator, 'onLine')
})

describe('«Pasar a nacedora»', () => {
  it('abre el paso de la nacedora y no deja seguir hasta decir cuál y cuándo', async () => {
    await guardar('2026-03-24', [CARGADO])
    const user = userEvent.setup()
    expect(await abrirDesdeIncubacion(user, /Pasar a nacedora/)).toHaveTextContent('¿Cuándo pasó a la nacedora?')
    // Nadie había empezado nada: no se dice que se siguió.
    expect(screen.queryByText(AVISO)).not.toBeInTheDocument()
    expect(screen.queryByText('Elige «Nacedora».')).not.toBeInTheDocument()

    await siguiente(user)
    expect(await titulo()).toHaveTextContent('¿Cuándo pasó a la nacedora?')
    expect(screen.getByText('Elige «Nacedora».')).toBeInTheDocument()
    expect(screen.getByText('Elige «Fecha a nacedora».')).toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: 'Nacedora Ejemplo' }))
    await siguiente(user)
    expect(await titulo()).toHaveTextContent('¿Cuándo pasó a la nacedora?')
    await user.type(screen.getByLabelText('Fecha a nacedora'), '2026-03-24')
    await siguiente(user)
    // La eclosión todavía no se pide.
    expect(await titulo()).toHaveTextContent('¿Cuántas aves nacieron?')
    await siguiente(user)
    await user.click(await screen.findByRole('button', { name: 'Enviar registro' }))
    expect(await screen.findByRole('heading', { name: 'Guardada en tu celular' })).toBeInTheDocument()
    expect(await guardada()).toMatchObject({ estado: 'pendiente', datos: EN_NACEDORA })
  })

  it('el borrador se guarda aunque falte la fecha', async () => {
    await guardar('2026-03-24', [CARGADO])
    const user = userEvent.setup()
    await abrirDesdeIncubacion(user, /Pasar a nacedora/)
    await user.click(await screen.findByRole('radio', { name: 'Nacedora Ejemplo' }))
    await waitFor(async () => expect(await guardada()).toMatchObject({ estado: 'borrador', datos: { ...CARGA, nacedora: NACEDORA } }))
  })

  it('si la versión del lote no tiene ese paso, se abre en el resumen y se puede enviar', async () => {
    await guardar('2026-03-24', [CARGADO], 'Nacedora')
    expect(await abrirDesdeIncubacion(userEvent.setup(), /Pasar a nacedora/)).toHaveTextContent('Revisa y envía')
    expect(screen.getByText('Todo se ve bien.')).toBeInTheDocument()
  })
})

describe('«Registrar eclosión»', () => {
  it('abre el paso de la eclosión y no deja seguir sin la fecha y los nacidos vivos', async () => {
    await guardar('2026-03-26', [POR_NACER])
    const user = userEvent.setup()
    expect(await abrirDesdeIncubacion(user, /Registrar eclosión/)).toHaveTextContent('¿Cuántas aves nacieron?')
    expect(screen.queryByText(AVISO)).not.toBeInTheDocument()

    await siguiente(user)
    expect(screen.getByText('Elige «Fecha de eclosión».')).toBeInTheDocument()
    expect(screen.getByText('Escribe «Nacidos vivos».')).toBeInTheDocument()

    await user.type(screen.getByLabelText('Fecha de eclosión'), '2026-03-26')
    // Cero también es una respuesta.
    await user.type(screen.getByLabelText('Nacidos vivos'), '0')
    await siguiente(user)
    expect(await titulo()).toHaveTextContent('Revisa y envía')
    await user.click(screen.getByRole('button', { name: 'Enviar registro' }))
    await waitFor(async () => expect(await guardada()).toMatchObject({ estado: 'pendiente', datos: { fecha_eclosion: '2026-03-26', nacidos_vivos: 0 } }))
  })

  it('un lote enviado desde este celular y vuelto a abrir pide la eclosión, no la nacedora', async () => {
    await guardar('2026-03-26', [CARGADO])
    const marca = '2026-03-24T16:00:00.000Z'
    await enElCelular('enviada', EN_NACEDORA, { enviadaEn: '2026-03-24T17:00:00.000Z', camposActualizadosEn: { nacedora: marca, fecha_nacedora: marca } })
    expect(await abrirDesdeIncubacion(userEvent.setup(), /Registrar eclosión/)).toHaveTextContent('¿Cuántas aves nacieron?')
    expect(screen.queryByText(AVISO)).not.toBeInTheDocument()
  })
})

describe('Los dos pasos de un lote atrasado en la misma visita', () => {
  async function hastaLaEclosion(user: Usuario) {
    await abrirDesdeIncubacion(user, /Pasar a nacedora/)
    await user.click(await screen.findByRole('radio', { name: 'Nacedora Ejemplo' }))
    await user.type(screen.getByLabelText('Fecha a nacedora'), '2026-03-24')
    await siguiente(user)
    expect(await titulo()).toHaveTextContent('¿Cuántas aves nacieron?')
  }

  it('si se empieza la eclosión, se pide su fecha antes de seguir', async () => {
    await guardar('2026-03-26', [CARGADO])
    const user = userEvent.setup()
    await hastaLaEclosion(user)
    await user.type(screen.getByLabelText(/^Nacidos vivos/), '700')
    await siguiente(user)
    expect(await titulo()).toHaveTextContent('¿Cuántas aves nacieron?')
    expect(screen.getByText('Elige «Fecha de eclosión».')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Fecha de eclosión'), '2026-03-26')
    await siguiente(user)
    await user.click(await screen.findByRole('button', { name: 'Enviar registro' }))
    await waitFor(async () =>
      expect(await guardada()).toMatchObject({ estado: 'pendiente', datos: { ...EN_NACEDORA, nacidos_vivos: 700, fecha_eclosion: '2026-03-26' } }),
    )
  })

  it('al retomarlo se abre en la eclosión, y si se borra lo escrito deja de pedirse', async () => {
    await guardar('2026-03-26', [CARGADO])
    const marca = '2026-03-26T17:00:00.000Z'
    const datos = { ...EN_NACEDORA, nacidos_vivos: 700, resultado_total: 700, porcentaje_nacimiento: 77.8 }
    await enElCelular('borrador', datos, { camposActualizadosEn: { nacedora: marca, fecha_nacedora: marca, nacidos_vivos: marca } })
    const user = userEvent.setup()
    montar(`/centros/capturas/${ID}`)
    expect(await titulo()).toHaveTextContent('¿Cuántas aves nacieron?')
    await siguiente(user)
    expect(screen.getByText('Elige «Fecha de eclosión».')).toBeInTheDocument()
    await user.clear(screen.getByLabelText('Nacidos vivos'))
    await siguiente(user)
    expect(await titulo()).toHaveTextContent('Revisa y envía')
  })
})

describe('Volver a un lote que quedó a medias', () => {
  it.each(VOLVER)('%s abre la nacedora, que es lo que falta', async (_, volver) => {
    await guardar('2026-03-24', [CARGADO])
    await enElCelular('borrador', { ...CARGA, nacedora: NACEDORA }, { camposActualizadosEn: { nacedora: '2026-03-24T17:00:00.000Z' } })
    const user = userEvent.setup()
    await volver(user, /Pasar a nacedora/)
    expect(await titulo()).toHaveTextContent('¿Cuándo pasó a la nacedora?')
    expect(screen.getByText(AVISO)).toBeInTheDocument()
    await siguiente(user)
    expect(screen.getByText('Elige «Fecha a nacedora».')).toBeInTheDocument()
  })

  it.each(VOLVER)('%s, si solo se abrió, sigue en la nacedora y no dice que ya se había empezado', async (_, volver) => {
    await guardar('2026-03-24', [CARGADO])
    await enElCelular('borrador', CARGA)
    await volver(userEvent.setup(), /Pasar a nacedora/)
    expect(await titulo()).toHaveTextContent('¿Cuándo pasó a la nacedora?')
    expect(screen.queryByText(AVISO)).not.toBeInTheDocument()
  })

  it.each(VOLVER)('%s abre la eclosión, que es lo que falta', async (_, volver) => {
    await guardar('2026-03-26', [POR_NACER])
    await enElCelular('borrador', { ...EN_NACEDORA, nacidos_vivos: 700 }, { camposActualizadosEn: { nacidos_vivos: '2026-03-26T17:00:00.000Z' } })
    await volver(userEvent.setup(), /Registrar eclosión/)
    expect(await titulo()).toHaveTextContent('¿Cuántas aves nacieron?')
    expect(screen.getByText(AVISO)).toBeInTheDocument()
  })

  it('con la nacedora ya completa se abre en el resumen: solo falta enviar', async () => {
    await guardar('2026-03-24', [CARGADO])
    const marca = '2026-03-24T17:00:00.000Z'
    await enElCelular('borrador', EN_NACEDORA, { camposActualizadosEn: { nacedora: marca, fecha_nacedora: marca } })
    montar(`/centros/capturas/${ID}`)
    expect(await titulo()).toHaveTextContent('Revisa y envía')
    expect(screen.getByText(AVISO)).toBeInTheDocument()
  })

  it('si la carga tiene un error, va primero', async () => {
    await guardar('2026-03-24', [CARGADO])
    await enElCelular('borrador', { ...CARGA, huevos_ingresados: 0 }, { camposActualizadosEn: { huevos_ingresados: '2026-03-24T17:00:00.000Z' } })
    montar(`/centros/capturas/${ID}`)
    expect(await titulo()).toHaveTextContent('¿Qué entró a la incubadora?')
  })
})

describe('Corregir la carga de un lote', () => {
  async function corregirHuevos(user: Usuario) {
    await user.click(screen.getByRole('button', { name: /Atrás/ }))
    expect(await titulo()).toHaveTextContent('¿Qué entró a la incubadora?')
    await user.clear(screen.getByLabelText('Huevos ingresados'))
    await user.type(screen.getByLabelText('Huevos ingresados'), '880')
    await siguiente(user)
    expect(await titulo()).toHaveTextContent('¿Cuándo pasó a la nacedora?')
    await siguiente(user)
  }

  it('antes de que toque la nacedora se puede enviar solo la corrección', async () => {
    await guardar('2026-03-10', [CARGADO])
    const user = userEvent.setup()
    await abrirDesdeIncubacion(user, /Pasar a nacedora/)
    // Sin haber corregido nada, el paso que dice el botón sí se pide.
    await siguiente(user)
    expect(screen.getByText('Elige «Nacedora».')).toBeInTheDocument()
    await corregirHuevos(user)
    expect(await titulo()).toHaveTextContent('¿Cuántas aves nacieron?')
    await siguiente(user)
    await user.click(await screen.findByRole('button', { name: 'Enviar registro' }))
    await waitFor(async () => expect(await guardada()).toMatchObject({ estado: 'pendiente', datos: { ...CARGA, huevos_ingresados: 880 } }))
  })

  it('si además se empezó el paso a nacedora, se termina', async () => {
    await guardar('2026-03-10', [CARGADO])
    const user = userEvent.setup()
    await abrirDesdeIncubacion(user, /Pasar a nacedora/)
    await user.click(await screen.findByRole('radio', { name: 'Nacedora Ejemplo' }))
    await corregirHuevos(user)
    expect(screen.getByText('Elige «Fecha a nacedora».')).toBeInTheDocument()
  })

  it('un toque por error en la nacedora se puede quitar, y la corrección que esperaba señal sale sola otra vez', async () => {
    await guardar('2026-03-10', [CARGADO])
    const corregida = { ...CARGA, huevos_ingresados: 880 }
    await enElCelular('pendiente', corregida, { camposActualizadosEn: { huevos_ingresados: '2026-03-10T16:00:00.000Z' }, capturadoEn: '2026-03-10T16:00:00.000Z' })
    const user = userEvent.setup()
    await abrirDesdeIncubacion(user, /Pasar a nacedora/)
    expect(screen.queryByRole('button', { name: 'Quitar lo de este paso' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'Nacedora Ejemplo' }))
    await user.click(screen.getByRole('button', { name: 'Quitar lo de este paso' }))
    expect(screen.getByRole('radio', { name: 'Nacedora Ejemplo' })).not.toBeChecked()
    expect(await titulo()).toHaveFocus()
    await waitFor(async () => expect((await guardada()).datos).toEqual(corregida))
    expect((await guardada()).camposActualizadosEn).toEqual({ huevos_ingresados: '2026-03-10T16:00:00.000Z' })
    await siguiente(user)
    expect(await titulo()).toHaveTextContent('¿Cuántas aves nacieron?')
    await siguiente(user)
    await user.click(await screen.findByRole('button', { name: 'Enviar registro' }))
    await waitFor(async () => expect(await guardada()).toMatchObject({ estado: 'pendiente', datos: corregida }))
  })

  it('al quitar lo de un paso se queda lo que el servidor ya tiene, como la foto de la carga', async () => {
    const conFoto = { ...EN_NACEDORA, [FOTO]: 'f1' }
    await guardar('2026-03-25', [lote(conFoto, 'en_nacedora')])
    const user = userEvent.setup()
    await abrirDesdeIncubacion(user, /Registrar eclosión/)
    await user.type(screen.getByLabelText('Nacidos vivos'), '7')
    await user.click(screen.getByRole('button', { name: 'Quitar lo de este paso' }))
    expect(screen.getByLabelText('Nacidos vivos')).toHaveValue('')
    await waitFor(async () => expect((await guardada()).datos).toEqual(conFoto))
  })

  it('sin nada que quitar no se ofrece: la foto de la carga ya la tiene el servidor', async () => {
    const conFoto = { ...EN_NACEDORA, [FOTO]: 'f1' }
    await guardar('2026-03-25', [lote(conFoto, 'en_nacedora')])
    await enElCelular('enviada', conFoto, { fotoIds: ['f1'], camposActualizadosEn: { [FOTO]: '2026-03-24T16:00:00.000Z' }, enviadaEn: '2026-03-24T16:00:10.000Z' })
    const user = userEvent.setup()
    await abrirDesdeIncubacion(user, /Registrar eclosión/)
    expect(screen.getByText('Foto guardada')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Quitar lo de este paso' })).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('Nacidos vivos'), '7')
    expect(screen.getByRole('button', { name: 'Quitar lo de este paso' })).toBeInTheDocument()
  })

  it('una foto repetida y quitada regresa a la que tiene el servidor', async () => {
    const conFoto = { ...EN_NACEDORA, [FOTO]: 'f1' }
    await guardar('2026-03-25', [lote(conFoto, 'en_nacedora')])
    const user = userEvent.setup()
    await abrirDesdeIncubacion(user, /Registrar eclosión/)
    await user.upload(screen.getByLabelText(/Repetir foto/), new File(['otra'], 'otra.jpg', { type: 'image/jpeg' }))
    await waitFor(async () => expect((await guardada()).fotoIds).not.toEqual(['f1']))
    await user.click(screen.getByRole('button', { name: 'Quitar lo de este paso' }))
    expect(screen.getByText('Foto guardada')).toBeInTheDocument()
    await waitFor(async () => expect(await guardada()).toMatchObject({ datos: conFoto, fotoIds: ['f1'] }))
  })

  it('el día de la nacedora no se ofrece quitar lo del paso: hay que registrarlo', async () => {
    await guardar('2026-03-24', [CARGADO])
    const user = userEvent.setup()
    await abrirDesdeIncubacion(user, /Pasar a nacedora/)
    await user.click(screen.getByRole('radio', { name: 'Nacedora Ejemplo' }))
    expect(screen.queryByRole('button', { name: 'Quitar lo de este paso' })).not.toBeInTheDocument()
  })

  it('escribir y borrar la fecha a nacedora no cuenta como corregir otro paso', async () => {
    await guardar('2026-03-10', [CARGADO])
    const user = userEvent.setup()
    await abrirDesdeIncubacion(user, /Pasar a nacedora/)
    const fecha = screen.getByLabelText('Fecha a nacedora')
    await user.type(fecha, '2026-03-10')
    await user.clear(fecha)
    expect(fecha).toHaveValue('')
    await siguiente(user)
    expect(await titulo()).toHaveTextContent('¿Cuándo pasó a la nacedora?')
    expect(screen.getByText('Elige «Nacedora».')).toBeInTheDocument()
  })

  it('lo ya enviado desde este celular y sin descargar no cuenta como corrección', async () => {
    await guardar('2026-03-25', [CARGADO])
    const marca = '2026-03-24T16:00:00.000Z'
    await enElCelular('enviada', EN_NACEDORA, { enviadaEn: '2026-03-24T17:00:00.000Z', camposActualizadosEn: { nacedora: marca, fecha_nacedora: marca } })
    const user = userEvent.setup()
    await abrirDesdeIncubacion(user, /Registrar eclosión/)
    await siguiente(user)
    expect(await titulo()).toHaveTextContent('¿Cuántas aves nacieron?')
    expect(screen.getByText('Escribe «Nacidos vivos».')).toBeInTheDocument()
  })

  it.each(['pendiente', 'enviando'] as const)('con la corrección por enviar (%s) se puede agregar la nacedora sin señal', async (estado) => {
    await guardar('2026-03-23', [CARGADO])
    await enElCelular(estado, { ...CARGA, huevos_ingresados: 880 }, {
      camposActualizadosEn: { huevos_ingresados: '2026-03-23T16:00:00.000Z' }, capturadoEn: '2026-03-23T16:05:00.000Z',
    })
    const antes = await guardada()
    const user = userEvent.setup()
    expect(await abrirDesdeIncubacion(user, /Pasar a nacedora/)).toHaveTextContent('¿Cuándo pasó a la nacedora?')
    expect(screen.queryByText(AVISO)).not.toBeInTheDocument()
    // Falta un día, pero la corrección ya estaba en la cola: lo que se vino a hacer es el paso.
    await siguiente(user)
    expect(screen.getByText('Elige «Nacedora».')).toBeInTheDocument()
    // Solo abrirla no la saca de la cola.
    expect(await guardada()).toEqual(antes)

    await user.click(screen.getByRole('radio', { name: 'Nacedora Ejemplo' }))
    await user.type(screen.getByLabelText('Fecha a nacedora'), '2026-03-23')
    await siguiente(user)
    await siguiente(user)
    await user.click(await screen.findByRole('button', { name: 'Enviar registro' }))
    await waitFor(async () =>
      expect(await guardada()).toMatchObject({ estado: 'pendiente', datos: { ...CARGA, huevos_ingresados: 880, nacedora: NACEDORA, fecha_nacedora: '2026-03-23' } }),
    )
  })

  it('con el paso ya por enviar se ve lo guardado, no el formulario', async () => {
    await guardar('2026-03-24', [CARGADO])
    await enElCelular('pendiente', EN_NACEDORA)
    montar(`/centros/capturas/${ID}`)
    expect(await screen.findByRole('heading', { name: 'Ya está por enviar' })).toBeInTheDocument()
  })

  it('la incubadora de un lote ya enviado no se cambia, y dice por qué', async () => {
    await guardar('2026-03-10', [CARGADO])
    const user = userEvent.setup()
    await abrirDesdeIncubacion(user, /Pasar a nacedora/)
    await atras(user)
    expect(await titulo()).toHaveTextContent('¿Qué entró a la incubadora?')
    expect(screen.getByText('Incubadora Ejemplo')).toBeInTheDocument()
    expect(screen.getByText('Ya no se puede cambiar: el lote se envió con esta incubadora.')).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: 'Incubadora Ejemplo' })).not.toBeInTheDocument()
  })

  it.each([
    ['descargado', [CARGADO], CARGA],
    ['sin descargar', [], CARGA],
  ] as const)('en una carga nueva sí se elige la incubadora; en un lote enviado (%s) no', async (_, lotes, datos) => {
    await guardar('2026-03-10', [...lotes])
    await enElCelular('borrador', datos, { enviadaEn: '2026-03-05T17:00:00.000Z' })
    const user = userEvent.setup()
    montar(`/centros/capturas/${ID}`)
    await titulo()
    while (!screen.queryByText(/el lote se envió con esta incubadora/)) await atras(user)
    cleanup()
    await db.capturas.clear()
    montar('/centros/capturar/nueva/R-04')
    expect(await screen.findByRole('radio', { name: 'Incubadora Ejemplo' })).toBeInTheDocument()
  })

  it('un lote rechazado por cambiar de incubadora vuelve a la suya y ya se puede enviar', async () => {
    await guardar('2026-03-24', [CARGADO])
    const marca = '2026-03-24T16:00:00.000Z'
    await enElCelular('error', { ...EN_NACEDORA, incubadora: NACEDORA }, {
      areaId: NACEDORA, ultimoError: 'Ya hay una captura con este id para otro lugar.',
      camposActualizadosEn: { incubadora: marca, nacedora: marca, fecha_nacedora: marca },
    })
    const user = userEvent.setup()
    await abrirDesdeIncubacion(user, /Pasar a nacedora/)
    await user.click(screen.getByRole('button', { name: 'Enviar registro' }))
    await waitFor(async () => expect(await guardada()).toMatchObject({ estado: 'pendiente', areaId: INCUBADORA, datos: EN_NACEDORA }))
  })

  it('cuando ya toca la nacedora, corregir la carga no la deja sin registrar', async () => {
    await guardar('2026-03-24', [CARGADO])
    const user = userEvent.setup()
    await abrirDesdeIncubacion(user, /Pasar a nacedora/)
    await corregirHuevos(user)
    expect(screen.getByText('Elige «Nacedora».')).toBeInTheDocument()
  })
})

it('un lote que el servidor rechazó se abre como antes, con el motivo', async () => {
  await guardar('2026-03-24', [CARGADO])
  await enElCelular('error', { ...CARGA, huevos_ingresados: 880 }, { ultimoError: 'El servidor no aceptó un dato de esta captura.' })
  expect(await abrirDesdeIncubacion(userEvent.setup(), /Pasar a nacedora/)).toHaveTextContent('Revisa y envía')
  expect(screen.getByText('El servidor no aceptó un dato de esta captura.')).toBeInTheDocument()
  expect(screen.queryByText(AVISO)).not.toBeInTheDocument()
  // Al enviar se dice lo que falta del paso; no se va vacío.
  await userEvent.setup().click(screen.getByRole('button', { name: 'Enviar registro' }))
  const faltan = within((await screen.findByRole('heading', { name: 'Falta corregir' })).closest('section')!)
  expect(faltan.getByText('Elige «Nacedora».')).toBeInTheDocument()
  expect(faltan.getByText('Elige «Fecha a nacedora».')).toBeInTheDocument()
  expect((await guardada()).estado).toBe('error')
})

describe('«Nueva carga»', () => {
  async function nuevaCarga(user: Usuario) {
    montar('/centros/incubacion')
    await user.click(await screen.findByRole('link', { name: /Nueva carga/ }))
    return titulo()
  }

  it('una carga completa y sin enviar se retoma en el resumen: la nacedora no se le pide', async () => {
    await guardar('2026-03-05', [])
    await enElCelular('borrador', CARGA, { camposActualizadosEn: { incubadora: '2026-03-05T16:00:00.000Z' } })
    expect(await nuevaCarga(userEvent.setup())).toHaveTextContent('Revisa y envía')
    expect(screen.getByText(AVISO)).toBeInTheDocument()
    expect(screen.getByText('Todo se ve bien.')).toBeInTheDocument()
  })

  it('una foto en el paso de la eclosión no obliga a registrarla: la carga se puede enviar', async () => {
    await guardar('2026-03-05', [])
    await enElCelular('borrador', { ...CARGA, [FOTO]: 'f1' }, { fotoIds: ['f1'], camposActualizadosEn: { [FOTO]: '2026-03-05T16:00:00.000Z' } })
    const user = userEvent.setup()
    expect(await nuevaCarga(user)).toHaveTextContent('Revisa y envía')
    await user.click(screen.getByRole('button', { name: 'Enviar registro' }))
    await waitFor(async () => expect(await guardada()).toMatchObject({ estado: 'pendiente', fotoIds: ['f1'] }))
  })

  it('un lote viejo que se registra completo no se cierra sin la fecha de eclosión', async () => {
    await guardar('2026-03-28', [])
    await enElCelular('borrador', { ...EN_NACEDORA, nacidos_vivos: 700 }, { camposActualizadosEn: { nacidos_vivos: '2026-03-28T16:00:00.000Z' } })
    const user = userEvent.setup()
    expect(await nuevaCarga(user)).toHaveTextContent('¿Cuántas aves nacieron?')
    await siguiente(user)
    expect(screen.getByText('Elige «Fecha de eclosión».')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Fecha de eclosión'), '2026-03-26')
    await siguiente(user)
    expect(await titulo()).toHaveTextContent('Revisa y envía')
  })

  it.each([
    ['descargado', [CARGADO], {}],
    ['enviado desde aquí y sin descargar', [], { enviadaEn: '2026-03-05T17:00:00.000Z' }],
  ] as const)('no abre un lote que ya existe (%s) y quedó a medias: empieza vacía', async (_, lotes, cambios) => {
    await guardar('2026-03-24', [...lotes])
    await enElCelular('borrador', CARGA, cambios)
    const antes = await guardada()
    const user = userEvent.setup()
    expect(await nuevaCarga(user)).toHaveTextContent('¿Qué entró a la incubadora?')
    const huevos = screen.getByLabelText('Huevos ingresados')
    expect(huevos).toHaveValue('')
    await user.type(huevos, '5')
    await waitFor(async () => expect(await db.capturas.count()).toBe(2))
    expect(await guardada()).toEqual(antes)
    expect(within(document.body).queryByText(AVISO)).not.toBeInTheDocument()
  })
})
