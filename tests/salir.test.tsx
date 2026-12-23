import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import { db, TIPO_CAJA_CHICA, type CapturaLocal, type EstadoCaptura } from '../src/lib/offline/db'
import { configurarSincronizacion, detenerSincronizacion, obtenerMotor, type Transporte } from '../src/lib/offline/sincronizar'
import { UID_PRUEBA, crearClienteFalso, crearSesionFalsa, membresia } from './apoyo/clienteFalso'
import { montarApp } from './apoyo/montar'

/* «Salir» (/salir): qué queda en el celular y confirmación antes de cerrar la sesión. Datos INVENTADOS. */

const CENTRO = '00000000-0000-4000-8000-0000000000a1'
const OTRA = '00000000-0000-4000-8000-000000000002'
const SIN_SENAL = 'No tienes señal. Si sales, no podrás volver a entrar hasta tenerla.'
const SE_QUEDAN = 'Se quedan guardadas en este celular y se envían cuando vuelvas a entrar aquí.'
const NADA = 'No tienes nada pendiente.'

/** Quién dice el envío que tiene la sesión; nulo = no se manda nada (el conteo no cambia solo). */
let usuarioEnvio: string | null = null
const transporte = {
  subirFoto: vi.fn(async () => 'ok' as const),
  enviarCaptura: vi.fn(async (p: { id: string }) => ({ id: p.id, resultado: 'creada' as const, conflictos: 0 })),
  usuarioActual: async () => usuarioEnvio,
} satisfies Transporte

function fijarEnLinea(valor: boolean) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => valor })
}

let numero = 0
function captura(estado: EstadoCaptura, autorId: string): CapturaLocal {
  numero += 1
  return {
    id: `k0000000-0000-4000-8000-${String(numero).padStart(12, '0')}`,
    tareaId: null,
    centroId: CENTRO,
    plantillaId: 't-R-01',
    plantillaVersion: 1,
    plantillaCodigo: 'R-01',
    fecha: '2026-12-18',
    areaId: null,
    parvadaId: null,
    datos: {},
    camposActualizadosEn: {},
    fotoIds: [],
    autorId,
    capturadoEn: '2026-12-18T16:05:00.000Z',
    estado,
    intentos: 0,
  }
}

async function guardarLocal({ pendientes = 0, conError = 0, borradores = 0, deOtraPersona = 0 }) {
  const varias = (n: number, estado: EstadoCaptura, autor = UID_PRUEBA) => Array.from({ length: n }, () => captura(estado, autor))
  await db.capturas.bulkPut([
    ...varias(pendientes, 'pendiente'),
    ...varias(conError, 'error'),
    ...varias(borradores, 'borrador'),
    ...varias(deOtraPersona, 'pendiente', OTRA),
  ])
}

function abrirSalir({ enLinea = true, rol = 'campo', ruta = '/salir' } = {}) {
  fijarEnLinea(enLinea)
  const falso = crearClienteFalso({
    sesion: crearSesionFalsa(),
    tablas: {
      membresias: [membresia(rol, rol === 'campo' ? CENTRO : null)],
      centros: [{ id: CENTRO, codigo: 'VER', nombre: 'Centro Prueba', activo: true }],
    },
  })
  const app = montarApp(falso.comoSupabase, ruta)
  return { ...falso, ...app, signOut: falso.cliente.auth.signOut, user: userEvent.setup() }
}

const titulo = () => screen.findByRole('heading', { name: '¿Quieres salir?', level: 1 })

beforeEach(async () => {
  localStorage.clear()
  usuarioEnvio = null
  transporte.enviarCaptura.mockClear()
  configurarSincronizacion({ transporte, usarLocks: false })
  await Promise.all(db.tables.map((t) => t.clear()))
})

afterEach(async () => {
  detenerSincronizacion()
  await obtenerMotor().esperarInactivo()
  vi.restoreAllMocks()
  fijarEnLinea(true)
})

describe('Salir', () => {
  it('muestra lo pendiente, lo que tiene error y los borradores, y no sale hasta confirmar', async () => {
    await guardarLocal({ pendientes: 2, conError: 1, borradores: 1, deOtraPersona: 3 })
    const { signOut, user } = abrirSalir()
    expect(await screen.findByText('2 por enviar')).toBeVisible()
    expect(screen.getByText('1 con error')).toBeVisible()
    expect(screen.getByText('1 borrador')).toBeVisible()
    expect(screen.getByText(SE_QUEDAN)).toBeVisible()
    expect(screen.queryByText(/3/)).toBeNull()
    expect(signOut).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Salir' }))
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeVisible()
    expect(signOut).toHaveBeenCalledOnce()
    expect(await db.capturas.count()).toBe(7)
    expect(obtenerMotor().iniciado).toBe(false)
  })

  it('cuenta la caja chica propia y escribe en plural los borradores', async () => {
    await guardarLocal({ borradores: 2 })
    const envio = (id: string, autorId: string) => ({
      id,
      tipo: TIPO_CAJA_CHICA,
      payload: { autorId },
      intentos: 0,
      estado: 'pendiente' as const,
      ultimoError: null,
      siguienteIntento: null,
      creadoEn: '2026-12-18T16:05:00.000Z',
    })
    await db.cola.bulkPut([envio('caja-propia', UID_PRUEBA), envio('caja-ajena', OTRA)])
    abrirSalir()
    expect(await screen.findByText('1 por enviar')).toBeVisible()
    expect(screen.getByText('2 borradores')).toBeVisible()
  })

  it('sin nada guardado lo dice y no ofrece «Enviar ahora»', async () => {
    await guardarLocal({ deOtraPersona: 2 })
    abrirSalir()
    expect(await screen.findByText(NADA)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Enviar ahora' })).toBeNull()
    expect(screen.queryByText(SE_QUEDAN)).toBeNull()
  })

  it('con señal ofrece «Enviar ahora» y actualiza el conteo al enviar', async () => {
    await guardarLocal({ pendientes: 1, conError: 1 })
    const { user, signOut } = abrirSalir()
    const boton = await screen.findByRole('button', { name: 'Enviar ahora' })
    expect(screen.queryByText(SIN_SENAL)).toBeNull()
    usuarioEnvio = UID_PRUEBA
    await user.click(boton)
    expect(await screen.findByText(NADA)).toBeVisible()
    expect(transporte.enviarCaptura).toHaveBeenCalledTimes(2)
    expect(signOut).not.toHaveBeenCalled()
  })

  it('sin señal explica que no podrá volver a entrar', async () => {
    await guardarLocal({ pendientes: 1 })
    abrirSalir({ enLinea: false })
    expect(await screen.findByText('1 por enviar')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Enviar ahora' })).toBeNull()
    expect(screen.getByText(SIN_SENAL)).toBeVisible()
  })

  it('mientras cuenta no dice que todo está enviado, y se puede salir', async () => {
    vi.spyOn(db.capturas, 'each').mockReturnValue(new Promise<void>(() => undefined) as never)
    const { signOut, user } = abrirSalir()
    expect(await titulo()).toBeVisible()
    expect(screen.getByText('Revisando lo guardado en tu celular…')).toBeVisible()
    expect(screen.queryByText(NADA)).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Salir' }))
    expect(signOut).toHaveBeenCalledOnce()
  })

  it('«Salir» se desactiva al tocarlo y «Quedarme» sigue disponible', async () => {
    const { signOut, user } = abrirSalir()
    signOut.mockReturnValue(new Promise<never>(() => undefined))
    await titulo()
    await user.click(screen.getByRole('button', { name: 'Salir' }))
    expect(screen.getByRole('button', { name: 'Saliendo…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Quedarme' })).toBeEnabled()
    expect(signOut).toHaveBeenCalledOnce()
  })

  it('si no se puede cerrar la sesión en el servidor, igual sale de este celular', async () => {
    const { signOut, user } = abrirSalir()
    signOut.mockRejectedValue(new Error('Failed to fetch'))
    await titulo()
    await user.click(screen.getByRole('button', { name: 'Salir' }))
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeVisible()
  })

  it.each(['desactivada', 'contrasena_temporal', 'activa'])('se puede salir con la cuenta en «%s» y sin roles', async (estadoAcceso) => {
    const { comoSupabase } = crearClienteFalso({ sesion: crearSesionFalsa(), estadoAcceso })
    const { router } = montarApp(comoSupabase, '/salir')
    await titulo()
    expect(router.state.location.pathname).toBe('/salir')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Salir' }))
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeVisible()
  })

  it('«Quedarme» regresa a Centros sin cerrar la sesión y el envío queda encendido', async () => {
    const { router, signOut, user } = abrirSalir({ ruta: '/centros/mas' })
    await user.click(await screen.findByRole('link', { name: 'Salir' }))
    await titulo()
    await user.click(screen.getByRole('button', { name: 'Quedarme' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/centros/mas'))
    expect(await screen.findByRole('link', { name: 'Salir' })).toBeVisible()
    expect(obtenerMotor().iniciado).toBe(true)
    expect(signOut).not.toHaveBeenCalled()
  })

  it('abierta desde Mando, al quedarse no deja el envío encendido', async () => {
    const { router, user } = abrirSalir({ rol: 'direccion', ruta: '/mando/red' })
    await screen.findByRole('heading', { name: 'Red', level: 1 })
    await act(() => router.navigate('/salir'))
    await titulo()
    expect(obtenerMotor().iniciado).toBe(true)
    await user.click(screen.getByRole('button', { name: 'Quedarme' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/mando/red'))
    expect(obtenerMotor().iniciado).toBe(false)
  })

  it('sin pantalla anterior, «Quedarme» lleva al inicio', async () => {
    const { router, user } = abrirSalir()
    await titulo()
    await user.click(screen.getByRole('button', { name: 'Quedarme' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/centros/hoy'))
  })
})
