import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { ReactElement } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { vi } from 'vitest'
import { PantallaCambiarContrasena } from '../src/features/acceso/PantallaCambiarContrasena'
import { PantallaEntrar } from '../src/features/acceso/PantallaEntrar'
import { DatosCentroFormulario } from '../src/features/admin/DatosCentroFormulario'
import { FormularioArea } from '../src/features/admin/FormularioArea'
import { LineasGeneticas } from '../src/features/admin/LineasGeneticas'
import { PlanSemanal } from '../src/features/admin/PlanSemanal'
import { SeccionProductos } from '../src/features/admin/SeccionProductos'
import { SeccionRutinas } from '../src/features/admin/SeccionRutinas'
import { SeccionUmbrales } from '../src/features/admin/SeccionUmbrales'
import { SeccionUsuarios } from '../src/features/admin/SeccionUsuarios'
import { PaginaCapturaNueva } from '../src/features/centros/PaginaCaptura'
import { PaginaCajaChica } from '../src/features/centros/operacion/PaginaCajaChica'
import { PaginaFormularioParvada } from '../src/features/centros/operacion/PaginaFormularioParvada'
import { FormularioVisita } from '../src/features/centros/FormularioVisita'
import { FormularioPendiente } from '../src/features/centros/pendientes/FormularioPendiente'
import { PaginaDetallePendiente } from '../src/features/centros/pendientes/PaginaDetallePendiente'
import { PaginaAlertas } from '../src/features/mando/PaginaAlertas'
import * as cola from '../src/lib/offline/cola'
import { db } from '../src/lib/offline/db'
import * as fotos from '../src/lib/offline/fotos'
import { PLANTILLAS_FASE_1 } from '../src/lib/routines/plantillasFase1'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import type { CentroResumen, PlantillaRutinaFila } from '../src/lib/supabase/tipos'
import { crearClienteFalso, crearSesionFalsa } from './apoyo/clienteFalso'
import { arrancarApp, llegaVersionNueva, recargar } from './apoyo/versionNueva'

/*
 * Una versión nueva de la app nunca borra lo que alguien escribió o fotografió, y siempre llega.
 * Datos INVENTADOS.
 */
vi.mock('virtual:pwa-register', async () => ({ registerSW: (await import('./apoyo/versionNueva')).registerSW }))
vi.mock('../src/App', () => ({ App: () => null }))
vi.mock('../src/lib/offline/cola', { spy: true })
vi.mock('../src/lib/offline/fotos', { spy: true })

const CENTRO: CentroResumen = { id: 'c0000000-0000-4000-8000-000000000001', codigo: 'VER', nombre: 'CIIDENNA Prueba', activo: true }
const PERSONA = '00000000-0000-4000-8000-0000000000a1'
/** Más de lo que tarda la recarga pospuesta en hacerse. */
const UN_RATO = 60_000

function sesionCon(cliente: SupabaseClient): EstadoSesion {
  return {
    cliente,
    cargando: false,
    sesion: null,
    sesionSinConexion: false,
    persona: null,
    errorPerfil: false,
    reintentarPerfil: () => undefined,
    membresias: [],
    roles: ['campo', 'responsable_centro'],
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

function montar(pantalla: ReactElement, tablas: Record<string, unknown[]> = {}, ruta = '/') {
  const { cliente, comoSupabase } = crearClienteFalso({ sesion: crearSesionFalsa(), tablas })
  const router = createMemoryRouter(
    [
      { path: '/', element: pantalla },
      { path: '/capturar/:codigo', element: pantalla },
      { path: '/pendiente/:id', element: pantalla },
      { path: '/otra', element: <p>Otra pantalla</p> },
    ],
    { initialEntries: [ruta] },
  )
  render(
    <SesionContexto value={sesionCon(comoSupabase)}>
      <RouterProvider router={router} />
    </SesionContexto>,
  )
  return { cliente, router }
}

async function guardarCatalogo() {
  const r05 = PLANTILLAS_FASE_1.find((p) => p.codigo === 'R-05')!
  await db.centros.put(CENTRO)
  await db.modulos.put({ id: 'm1', centro_id: CENTRO.id, tipo: 'reproductora', activo: true })
  await db.areas.put({ id: 'a1', centro_id: CENTRO.id, modulo_id: 'm1', nombre: 'Caseta Prueba', tipo_area: 'caseta', capacidad: 500, activa: true })
  await db.plantillas.put({
    ...r05,
    id: 't-R-05',
    vigente: true,
    frecuencia: { tipo: 'por_evento' },
    roles_captura: [...r05.rolesCaptura],
    quien_captura: r05.quienCaptura,
  } as unknown as PlantillaRutinaFila)
  await db.sincronizaciones.put({ centroId: CENTRO.id, sincronizadoEn: '2026-12-18T12:00:00.000Z', fechaTareas: '2026-12-18' })
}

const guardarPendiente = () =>
  db.pendientesCentro.put({
    centroId: CENTRO.id,
    sincronizadoEn: '2026-12-18T12:00:00.000Z',
    enviadas: [],
    cambios: [],
    incidencias: [
      {
        id: 'i1', centro_id: CENTRO.id, area_id: null, categoria: 'otra', texto: 'Foco fundido (inventado)', cantidad: null, para_el: null, prioridad: 'normal',
        le_toca_a: 'centro', estado: 'abierta', foto_ruta: null, abierta_el: '2026-12-18', cerrada_el: null, creado_por: null,
      },
    ],
  })

function fijarEnLinea(valor: boolean) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => valor })
}

/** Deja pasar un rato sin esperarlo de verdad. */
async function pasaUnRato() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  return {
    pasar: () => act(async () => void vi.advanceTimersByTime(UN_RATO)),
    [Symbol.dispose]: () => void vi.useRealTimers(),
  }
}

beforeAll(arrancarApp)
beforeEach(async () => {
  // Sin señal el catálogo se queda como está en el celular.
  fijarEnLinea(false)
  recargar.mockClear()
  await Promise.all(db.tables.map((t) => t.clear()))
})
afterEach(() => {
  vi.useRealTimers()
  cleanup()
  fijarEnLinea(true)
})

const ticket = () => new File(['imagen'], 'ticket.jpg', { type: 'image/jpeg' })

describe('Caja chica al llegar una versión nueva', () => {
  async function abrirCaja() {
    await guardarCatalogo()
    const { router } = montar(<PaginaCajaChica />)
    await screen.findByLabelText('Concepto')
    return { router, user: userEvent.setup() }
  }

  it('a medio llenar conserva lo escrito y la foto; al guardar, se actualiza', async () => {
    const { user } = await abrirCaja()
    await user.type(screen.getByLabelText('Concepto'), 'Escobas (inventado)')
    await user.click(screen.getByRole('radio', { name: 'Limpieza' }))
    await user.type(screen.getByLabelText('Monto'), '85.50')
    await user.upload(screen.getByLabelText(/Tomar foto/), ticket())
    await screen.findByText('Foto guardada en tu celular')

    await llegaVersionNueva()
    expect(recargar).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Concepto')).toHaveValue('Escobas (inventado)')
    expect(screen.getByText('Foto guardada en tu celular')).toBeVisible()

    await user.click(screen.getByRole('button', { name: /Guardar movimiento/ }))
    // Primero se alcanza a leer que quedó guardado; después llega la versión nueva.
    expect(await screen.findByText(/Guardado en tu celular/)).toBeVisible()
    expect(recargar).not.toHaveBeenCalled()
    expect(await db.cola.count()).toBe(1)
    await waitFor(() => expect(recargar).toHaveBeenCalledTimes(1), { timeout: 8000 })
  })

  it('espera el tiempo que haga falta y se actualiza al salir de la pantalla', async () => {
    const { user, router } = await abrirCaja()
    await user.type(screen.getByLabelText('Concepto'), 'Escobas (inventado)')
    await llegaVersionNueva()
    using reloj = await pasaUnRato()
    await reloj.pasar()
    expect(recargar).not.toHaveBeenCalled()
    await act(() => router.navigate('/otra'))
    await reloj.pasar()
    expect(recargar).toHaveBeenCalledTimes(1)
  })

  it('si empieza otro movimiento antes de la recarga, vuelve a esperar', async () => {
    const { user } = await abrirCaja()
    await user.type(screen.getByLabelText('Concepto'), 'Escobas (inventado)')
    await user.click(screen.getByRole('radio', { name: 'Limpieza' }))
    await user.type(screen.getByLabelText('Monto'), '85.50')
    await user.upload(screen.getByLabelText(/Tomar foto/), ticket())
    await screen.findByText('Foto guardada en tu celular')
    await llegaVersionNueva()
    await user.click(screen.getByRole('button', { name: /Guardar movimiento/ }))
    await user.click(await screen.findByRole('button', { name: 'Registrar otro' }))
    await user.type(screen.getByLabelText('Concepto'), 'Jabón (inventado)')
    using reloj = await pasaUnRato()
    await reloj.pasar()
    expect(recargar).not.toHaveBeenCalled()
  })

  it('sin nada escrito se actualiza en ese momento', async () => {
    await abrirCaja()
    await llegaVersionNueva()
    expect(recargar).toHaveBeenCalledTimes(1)
  })

  it('con la cámara abierta espera; si se cancela la foto, se actualiza', async () => {
    await abrirCaja()
    const foto = screen.getByLabelText(/Tomar foto/)
    fireEvent.click(foto)
    await llegaVersionNueva()
    using reloj = await pasaUnRato()
    await reloj.pasar()
    expect(recargar).not.toHaveBeenCalled()
    fireEvent(foto, new Event('cancel'))
    await reloj.pasar()
    expect(recargar).toHaveBeenCalledTimes(1)
  })
})

describe('Rutinas al llegar una versión nueva', () => {
  async function abrirVacuna() {
    await guardarCatalogo()
    montar(<PaginaCapturaNueva />, {}, '/capturar/R-05')
    await userEvent.setup().click(await screen.findByRole('radio', { name: 'Gumboro' }))
  }

  it('con el borrador ya guardado se actualiza sin esperar', async () => {
    await abrirVacuna()
    await waitFor(async () => expect(await db.capturas.count()).toBe(1))
    await llegaVersionNueva()
    expect(recargar).toHaveBeenCalledTimes(1)
  })

  it('si el borrador no se pudo guardar en el celular, espera', async () => {
    vi.mocked(cola.guardarBorrador).mockRejectedValueOnce(new Error('Sin espacio'))
    await abrirVacuna()
    await screen.findByText(/No pudimos guardar lo que llevas/)
    await llegaVersionNueva()
    expect(recargar).not.toHaveBeenCalled()
  })

  it('mientras el borrador se está guardando, espera', async () => {
    let terminar!: () => void
    vi.mocked(cola.guardarBorrador).mockReturnValueOnce(new Promise<void>((r) => (terminar = r)))
    await abrirVacuna()
    await llegaVersionNueva()
    using reloj = await pasaUnRato()
    await reloj.pasar()
    expect(recargar).not.toHaveBeenCalled()
    await act(async () => terminar())
    await reloj.pasar()
    expect(recargar).toHaveBeenCalledTimes(1)
  })
})

it('mientras se comprime y guarda una foto, espera', async () => {
  await guardarCatalogo()
  vi.mocked(fotos.comprimirFoto).mockReturnValueOnce(new Promise(() => undefined))
  montar(<PaginaCajaChica />)
  const user = userEvent.setup()
  await user.upload(await screen.findByLabelText(/Tomar foto/), ticket())
  await llegaVersionNueva()
  expect(recargar).not.toHaveBeenCalled()
})

const escribir = async (etiqueta: string | RegExp, texto: string) => userEvent.setup().type(await screen.findByLabelText(etiqueta), texto)
const centroAdmin = { ...CENTRO, estado: null, municipio: null, zona_horaria: 'America/Mexico_City', fecha_arranque: null, socio_id: null, archivado_en: null }
const umbral = { id: 'u1', indicador: 'postura_minima', etapa: null, centro_id: null, severidad: 'aviso', valor: 70, por_definir: true, activo: true, notas: null }
const alerta = {
  clave: 'x1', indicador: 'postura_minima', centro_id: CENTRO.id, parvada_id: null, lugar: null, fecha: '2026-12-18', valor: 60, umbral: 70,
  severidad: 'aviso', por_definir: true, roles_aviso: [], estado: 'abierta', accion: null, atendida_por: null, atendida_en: null,
}
const usuarios = {
  personas: [{ id: PERSONA, nombre: 'Ana Prueba', correo: 'ana@ejemplo.test', activa: true }],
  membresias: [{ persona_id: PERSONA, rol: 'campo', centro_id: CENTRO.id, organizacion_id: null, hasta: null }],
  centros: [CENTRO],
}
const nada = () => undefined

/** Pantallas que no guardan borrador: [nombre, cómo se abre, lo que la persona hace]. */
const PANTALLAS: [string, () => void | Promise<void>, () => Promise<void>][] = [
  ['Nueva parvada', async () => { await guardarCatalogo(); montar(<PaginaFormularioParvada />) }, () => escribir('Código', 'CRE-DEMO')],
  [
    'Nueva parvada, con los botones de más y menos',
    async () => { await guardarCatalogo(); montar(<PaginaFormularioParvada />) },
    async () => userEvent.setup().click(await screen.findByRole('button', { name: 'Sumar 1 a Hembras iniciales' })),
  ],
  ['Pendiente del centro', async () => { await guardarCatalogo(); montar(<FormularioPendiente />) }, () => escribir('¿Qué falta o qué pasó?', 'Foco fundido (inventado)')],
  ['Visita al centro', async () => { await guardarCatalogo(); montar(<FormularioVisita />) }, () => escribir('Nombre', 'Visitante Inventado')],
  [
    'Nota de un pendiente del centro',
    async () => { await guardarCatalogo(); await guardarPendiente(); montar(<PaginaDetallePendiente />, {}, '/pendiente/i1') },
    async () => {
      await userEvent.setup().click(await screen.findByRole('button', { name: 'Agregar nota' }))
      await escribir('Nota', 'Ya se midió (inventado)')
    },
  ],
  ['Entrar', () => { fijarEnLinea(true); montar(<PantallaEntrar />) }, () => escribir('Correo o usuario', 'ana.prueba')],
  ['Cambiar contraseña', () => void montar(<PantallaCambiarContrasena />), () => escribir('Contraseña nueva', 'inventada')],
  ['Datos del centro', () => void montar(<DatosCentroFormulario cliente={{} as SupabaseClient} centro={centroAdmin} alGuardar={nada} />), () => escribir(/^Municipio/, 'Prueba')],
  ['Área', () => void montar(<FormularioArea modulos={[]} error={null} guardando={false} alGuardar={nada} alCancelar={nada} />), () => escribir(/Nombre del área/, 'Corral')],
  ['Plan semanal', () => void montar(<PlanSemanal cliente={{} as SupabaseClient} centroId={CENTRO.id} plan={[]} alGuardar={nada} />), () => escribir('Lunes', 'Limpieza')],
  [
    'Línea genética',
    () => void montar(<LineasGeneticas cliente={crearClienteFalso().comoSupabase} />),
    async () => {
      await userEvent.setup().click(await screen.findByRole('button', { name: 'Agregar línea genética' }))
      await escribir(/Nombre/, 'Línea Demo')
    },
  ],
  [
    'Producto de la bodega',
    () => void montar(<SeccionProductos puedeEditar cliente={crearClienteFalso().comoSupabase} />),
    async () => {
      await userEvent.setup().click(await screen.findByRole('button', { name: 'Agregar producto' }))
      await escribir('Nombre', 'Producto Demo')
    },
  ],
  [
    'Una rutina que no se ha guardado en su borrador',
    () => {
      const fila = { ...PLANTILLAS_FASE_1.find((p) => p.codigo === 'R-05')!, id: 't-R-05', vigente: true }
      const falso = crearClienteFalso({ tablas: { plantillas_rutina: [fila] } })
      falso.control.respuestasRpc.libertades_de_plantilla = { data: { orden: false, obligatoria: [], quitar: [], opciones: [], cuando: null, centros: false, nuevas: 'si' }, error: null }
      falso.control.respuestasRpc.guardar_borrador_plantilla = { data: null, error: { status: 0, message: 'Failed to fetch' } }
      void montar(<SeccionRutinas puedeEditar cliente={falso.comoSupabase} />, {}, '/?rutina=R-05')
    },
    () => escribir('Título de la rutina', ' nuevo'),
  ],
  ['Umbrales', () => void montar(<SeccionUmbrales puedeEditar cliente={crearClienteFalso({ tablas: { umbrales_alerta: [umbral] } }).comoSupabase} />), () => escribir(/Valor/, '5')],
  [
    'Atender una alerta',
    () => void montar(<PaginaAlertas />, { centros: [CENTRO], v_alertas: [alerta] }),
    async () => {
      await userEvent.setup().click(await screen.findByRole('button', { name: /^Atender/, expanded: false }))
      await escribir('Qué se hizo', 'Se revisó')
    },
  ],
  ['Nueva cuenta', () => void montarUsuarios(), async () => { await abrirAlta(); await escribir('Nombre completo', 'Beto Prueba') }],
  [
    'Nueva cuenta, solo con otro rol',
    () => void montarUsuarios(),
    async () => {
      await abrirAlta()
      await userEvent.setup().click(screen.getByRole('button', { name: 'Agregar rol' }))
    },
  ],
  [
    'Cambiar roles',
    () => void montarUsuarios(),
    async () => {
      const user = await administrarAna()
      await user.click(screen.getByRole('button', { name: /^Cambiar roles\s*de Ana Prueba$/ }))
      await user.click(screen.getByRole('button', { name: 'Agregar rol' }))
    },
  ],
  [
    'Contraseña temporal sin entregar',
    () => void montarUsuarios({ data: { contrasena_temporal: 'Inventada2026' }, error: null }),
    async () => {
      await darOtraContrasena()
      await screen.findByText('Inventada2026')
    },
  ],
  [
    'Contraseña temporal en camino',
    () => void montarUsuarios(new Promise(() => undefined)),
    async () => void (await darOtraContrasena()),
  ],
]

const abrirAlta = async () => userEvent.setup().click(await screen.findByRole('button', { name: 'Nueva cuenta' }))
async function administrarAna() {
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: /^Administrar\s*a Ana Prueba$/ }))
  return user
}
async function darOtraContrasena() {
  const user = await administrarAna()
  await user.click(screen.getByRole('button', { name: /^Nueva contraseña temporal\s*para Ana Prueba$/ }))
  await user.click(screen.getByRole('button', { name: 'Sí, dar otra contraseña' }))
  return user
}

function montarUsuarios(respuesta: unknown = null) {
  const { cliente } = crearClienteFalso({ tablas: usuarios })
  const conFunciones = { ...cliente, functions: { invoke: async () => respuesta } } as unknown as SupabaseClient
  montar(<SeccionUsuarios cliente={conFunciones} puedeEditar puedeReservados={false} miId={null} />)
}

describe.each(PANTALLAS)('%s', (_nombre, abrir, usar) => {
  it('con algo sin guardar espera y se actualiza al salir', async () => {
    await abrir()
    await usar()
    await llegaVersionNueva()
    using reloj = await pasaUnRato()
    await reloj.pasar()
    expect(recargar).not.toHaveBeenCalled()
    cleanup()
    await reloj.pasar()
    expect(recargar).toHaveBeenCalledTimes(1)
  })
})

it('una contraseña temporal ya entregada no detiene la versión nueva', async () => {
  montarUsuarios({ data: { contrasena_temporal: 'Inventada2026' }, error: null })
  const user = await darOtraContrasena()
  await user.click(await screen.findByRole('button', { name: 'Ya la entregué' }))
  await llegaVersionNueva()
  expect(recargar).toHaveBeenCalledTimes(1)
})
