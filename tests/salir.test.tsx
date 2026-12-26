import { act, render, renderHook, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { vi } from 'vitest'
import { Salir } from '../src/features/acceso/Salir'
import { claveBorrador, guardarBorrador, leerBorrador } from '../src/features/casos/borradores'
import { db, TIPO_CAJA_CHICA, TIPO_ENTREGA, type CapturaLocal, type EstadoCaptura } from '../src/lib/offline/db'
import { configurarSincronizacion, detenerSincronizacion, obtenerMotor, type Transporte } from '../src/lib/offline/sincronizar'
import { useEstadoCola } from '../src/lib/offline/useEstadoCola'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import { UID_PRUEBA, crearClienteFalso, crearSesionFalsa, membresia } from './apoyo/clienteFalso'
import { montarApp } from './apoyo/montar'

/* «Salir» (/salir): qué queda en el celular y confirmación antes de cerrar la sesión. Datos INVENTADOS. */

const CENTRO = '00000000-0000-4000-8000-0000000000a1'
const OTRA = '00000000-0000-4000-8000-000000000002'
const SIN_SENAL = 'No tienes señal. Si sales, no podrás volver a entrar hasta tenerla.'
const SE_QUEDAN = 'Lo que falta por enviar se queda en este celular y se envía cuando vuelvas a entrar aquí.'
const NADA = 'No tienes nada por enviar.'
const ERRORES = 'Lo que tiene error se queda guardado, pero no se envía solo: revísalo en «Por enviar»'
const CON_BOTON = `${ERRORES} o toca «Enviar ahora».`
const NO_SALIO = 'No se pudo enviar todo. Sigue guardado en tu celular.'
const NO_LEIDO = 'No pudimos revisar lo guardado en tu celular. Salir no lo borra.'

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

async function guardarLocal({ pendientes = 0, conError = 0, borradores = 0, deOtraPersona = 0, borradoresAjenos = 0 }) {
  const varias = (n: number, estado: EstadoCaptura, autor = UID_PRUEBA) => Array.from({ length: n }, () => captura(estado, autor))
  await db.capturas.bulkPut([
    ...varias(pendientes, 'pendiente'),
    ...varias(conError, 'error'),
    ...varias(borradores, 'borrador'),
    ...varias(deOtraPersona, 'pendiente', OTRA),
    ...varias(borradoresAjenos, 'borrador', OTRA),
  ])
}

function abrirSalir({ enLinea = true, rol = 'campo', ruta = '/salir', estadoAcceso = 'activa' } = {}) {
  fijarEnLinea(enLinea)
  const falso = crearClienteFalso({
    sesion: crearSesionFalsa(),
    estadoAcceso,
    tablas: {
      membresias: [membresia(rol, rol === 'campo' ? CENTRO : null)],
      centros: [{ id: CENTRO, codigo: 'VER', nombre: 'Centro Prueba', activo: true }],
    },
  })
  const app = montarApp(falso.comoSupabase, ruta)
  return { ...falso, ...app, signOut: falso.cliente.auth.signOut, user: userEvent.setup() }
}

const titulo = () => screen.findByRole('heading', { name: '¿Quieres salir?', level: 1 })
/** Lo que se anuncia: el texto de cada región viva que tiene algo. */
const anuncios = () => screen.queryAllByRole('status').map((r) => r.textContent).filter(Boolean)
const boton = (name: string) => screen.getByRole('button', { name })

/** Envío que se queda esperando hasta que la prueba lo suelta (y entonces falla por falta de red). */
function detenerEnvio() {
  let soltar!: () => void
  transporte.enviarCaptura.mockImplementationOnce(
    () => new Promise((_, rechazar) => (soltar = () => rechazar(new TypeError('Failed to fetch')))),
  )
  return () => act(async () => soltar())
}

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
  it('muestra lo pendiente, lo que tiene error y lo que está a medias, y no sale hasta confirmar', async () => {
    await guardarLocal({ pendientes: 2, conError: 1, borradores: 1, deOtraPersona: 3, borradoresAjenos: 2 })
    await db.entregas.put({ centroId: CENTRO, personaId: UID_PRUEBA, descargadoEn: '2026-12-18T16:05:00.000Z', enviadas: [], entregas: [] })
    const { signOut, user } = abrirSalir()
    expect(await screen.findByText('2 por enviar')).toBeVisible()
    expect(screen.getByText('1 con error')).toBeVisible()
    expect(screen.getByText('1 a medias')).toBeVisible()
    expect(screen.getByText(SE_QUEDAN)).toBeVisible()
    expect(screen.queryByText(/3/)).toBeNull()
    expect(signOut).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Salir' }))
    expect(await screen.findByRole('heading', { name: 'Entrar a MurlotApp' })).toBeVisible()
    expect(signOut).toHaveBeenCalledOnce()
    expect(await db.capturas.count()).toBe(9)
    expect(obtenerMotor().iniciado).toBe(false)
    // Las entregas a clientes no se quedan en el celular.
    expect(await db.entregas.count()).toBe(0)
  })

  it('cuenta la caja chica y las entregas propias, y las rutinas a medias', async () => {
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
    await db.cola.bulkPut([envio('caja-propia', UID_PRUEBA), envio('caja-ajena', OTRA), { ...envio('entrega-propia', UID_PRUEBA), tipo: TIPO_ENTREGA }])
    abrirSalir()
    expect(await screen.findByText('2 por enviar')).toBeVisible()
    expect(screen.getByText('2 a medias')).toBeVisible()
  })

  it('un conteo de la bodega sin enviar cuenta como uno a medias', async () => {
    const filas = ['Maíz', 'Cajas'].map((producto) => ({ capturaId: crypto.randomUUID(), producto, cantidad: '5', unidad: 'kg', contadoEn: '2026-12-18T16:05:00.000Z' }))
    await db.conteos.put({ centroId: CENTRO, autorId: UID_PRUEBA, fecha: '2026-12-18', creadoEn: '2026-12-18T16:05:00.000Z', filas })
    abrirSalir()
    expect(await screen.findByText('1 a medias')).toBeVisible()
  })

  it('avisa de las respuestas a clientes sin enviar de la persona, y salir no las borra', async () => {
    const propia = claveBorrador(UID_PRUEBA, 'caso-1')
    guardarBorrador(propia, { texto: 'Sale el jueves', intento: null })
    guardarBorrador(claveBorrador(OTRA, 'caso-2'), { texto: 'De otra persona', intento: null })
    const { user } = abrirSalir()
    expect(await screen.findByRole('link', { name: /1 respuesta a un cliente sin enviar/ })).toHaveAttribute('href', '/centros/pendientes')
    expect(screen.getByText(/La respuesta se queda en este celular y no se envía sola/)).toBeVisible()
    expect(screen.queryByText(NADA)).toBeNull()
    expect(boton('Quedarme')).toHaveClass('bg-yema')
    await user.click(boton('Salir'))
    expect(await screen.findByRole('heading', { name: 'Entrar a MurlotApp' })).toBeVisible()
    expect(leerBorrador(propia)?.texto).toBe('Sale el jueves')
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

  it('al tocar «Salir» se desactivan «Salir» y «Quedarme»', async () => {
    await guardarLocal({ pendientes: 1 })
    const { signOut, user } = abrirSalir()
    signOut.mockReturnValue(new Promise<never>(() => undefined))
    await screen.findByText('1 por enviar')
    await user.click(boton('Salir'))
    expect(boton('Saliendo…')).toHaveAttribute('aria-disabled', 'true')
    expect(boton('Saliendo…')).toHaveFocus()
    await user.click(boton('Saliendo…'))
    await user.click(boton('Enviar ahora'))
    expect(boton('Quedarme')).toBeDisabled()
    expect(boton('Enviar ahora')).toHaveAttribute('aria-disabled', 'true')
    expect(signOut).toHaveBeenCalledOnce()
  })

  it('si no se pudo salir, «Salir» y «Quedarme» vuelven', async () => {
    fijarEnLinea(true)
    const salir = vi.fn(async () => Promise.reject(new Error('no se pudo')))
    const valor = { sesion: crearSesionFalsa(), roles: ['campo'], salir } as unknown as EstadoSesion
    const router = createMemoryRouter([{ path: '/salir', element: <Salir /> }], { initialEntries: ['/salir'] })
    render(
      <SesionContexto value={valor}>
        <RouterProvider router={router} />
      </SesionContexto>,
    )
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Salir' }))
    expect(salir).toHaveBeenCalledOnce()
    expect(await screen.findByRole('button', { name: 'Salir' })).toBeEnabled()
    expect(boton('Quedarme')).toBeEnabled()
  })

  it('solo con errores no dice que se enviarán y explica qué hacer', async () => {
    await guardarLocal({ conError: 2 })
    abrirSalir()
    expect(await screen.findByText(CON_BOTON)).toBeVisible()
    expect(screen.queryByText(SE_QUEDAN)).toBeNull()
    expect(boton('Enviar ahora')).toBeVisible()
  })

  it('solo con pendientes no habla de errores', async () => {
    await guardarLocal({ pendientes: 2 })
    abrirSalir()
    expect(await screen.findByText(SE_QUEDAN)).toBeVisible()
    expect(screen.queryByText(/tiene error/)).toBeNull()
  })

  it('con pendientes y errores dice las dos cosas; sin señal no menciona «Enviar ahora»', async () => {
    await guardarLocal({ pendientes: 1, conError: 1 })
    abrirSalir()
    expect(await screen.findByText(CON_BOTON)).toBeVisible()
    expect(screen.getByText(SE_QUEDAN)).toBeVisible()
    fijarEnLinea(false)
    await act(async () => void window.dispatchEvent(new Event('offline')))
    expect(screen.getByText(`${ERRORES}.`)).toBeVisible()
    expect(screen.queryByText(CON_BOTON)).toBeNull()
  })

  it('si no se puede leer lo guardado, lo dice y no afirma que no hay nada', async () => {
    vi.spyOn(db.capturas, 'each').mockRejectedValue(new Error('base cerrada'))
    abrirSalir()
    expect(await screen.findByText(NO_LEIDO)).toBeVisible()
    expect(anuncios()).toEqual([`Atención: ${NO_LEIDO}`])
    expect(screen.queryByText(NADA)).toBeNull()
    expect(screen.queryByText('Revisando lo guardado en tu celular…')).toBeNull()
    expect(boton('Salir')).toBeEnabled()
  })

  it('mientras envía no se vuelve a pedir; si algo no salió lo dice y lo borra al reintentar', async () => {
    await guardarLocal({ pendientes: 1 })
    const { user } = abrirSalir()
    await screen.findByText('1 por enviar')
    usuarioEnvio = UID_PRUEBA
    const soltar = detenerEnvio()
    await user.click(boton('Enviar ahora'))
    await waitFor(() => expect(transporte.enviarCaptura).toHaveBeenCalledTimes(1))
    const enviando = boton('Enviando…')
    expect(enviando).toHaveAttribute('aria-disabled', 'true')
    expect(enviando).toHaveFocus()
    const reintentos = vi.spyOn(obtenerMotor(), 'reintentarAhora')
    await user.click(enviando)
    expect(reintentos).not.toHaveBeenCalled()
    await soltar()
    expect(await screen.findByText(NO_SALIO)).toBeVisible()
    expect(anuncios()).toEqual([`Atención: ${NO_SALIO}`])
    expect(boton('Enviar ahora')).toHaveFocus()

    const soltarOtra = detenerEnvio()
    await user.click(boton('Enviar ahora'))
    expect(screen.queryByText(NO_SALIO)).toBeNull()
    await waitFor(() => expect(transporte.enviarCaptura).toHaveBeenCalledTimes(2))
    await soltarOtra()
    expect(await screen.findByText(NO_SALIO)).toBeVisible()
  })

  it('anuncia el primer conteo y el final del envío, no cada cambio; el foco pasa a «Quedarme»', async () => {
    await guardarLocal({ pendientes: 2 })
    const { user } = abrirSalir()
    await screen.findByText('2 por enviar')
    expect(anuncios()).toEqual(['Guardado en tu celular: 2 por enviar.'])
    await act(async () => guardarLocal({ borradores: 1 }))
    expect(await screen.findByText('1 a medias')).toBeVisible()
    expect(anuncios()).toEqual(['Guardado en tu celular: 2 por enviar.'])
    usuarioEnvio = UID_PRUEBA
    await user.click(boton('Enviar ahora'))
    await waitFor(() => expect(anuncios()).toEqual(['Guardado en tu celular: 1 a medias.']))
    expect(screen.queryByRole('button', { name: 'Enviar ahora' })).toBeNull()
    expect(boton('Quedarme')).toHaveFocus()
  })

  it.each([
    ['contrasena_temporal', 'Lo que falta por enviar se queda en este celular. Se envía cuando cambies tu contraseña.'],
    ['desactivada', 'Lo que falta por enviar se queda en este celular. Se envía cuando tu cuenta esté activa otra vez.'],
  ])('con la cuenta en «%s» no ofrece «Enviar ahora» y dice cuándo se envían', async (estadoAcceso, texto) => {
    await guardarLocal({ pendientes: 1, conError: 1 })
    abrirSalir({ estadoAcceso })
    expect(await screen.findByText(texto)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Enviar ahora' })).toBeNull()
    expect(screen.queryByText(SE_QUEDAN)).toBeNull()
    // No puede abrir Centros: no se le manda a «Por enviar».
    expect(screen.getByText('Lo que tiene error se queda guardado, pero no se envía solo: pide ayuda a tu responsable.')).toBeVisible()
  })

  it('quien no trabaja en un centro no recibe la indicación de abrir «Por enviar»', async () => {
    await guardarLocal({ conError: 1 })
    abrirSalir({ rol: 'direccion' })
    expect(
      await screen.findByText('Lo que tiene error se queda guardado, pero no se envía solo: pide ayuda a tu responsable o toca «Enviar ahora».'),
    ).toBeVisible()
  })

  it('mientras se vuelve a enviar por su cuenta no dice que no se pudo enviar', async () => {
    await guardarLocal({ pendientes: 1 })
    const { user } = abrirSalir()
    await screen.findByText('1 por enviar')
    usuarioEnvio = UID_PRUEBA
    const soltar = detenerEnvio()
    await user.click(boton('Enviar ahora'))
    await waitFor(() => expect(transporte.enviarCaptura).toHaveBeenCalledTimes(1))
    await soltar()
    expect(await screen.findByText(NO_SALIO)).toBeVisible()
    const [fila] = await db.capturas.toArray()
    await act(async () => void (await db.capturas.update(fila!.id, { estado: 'enviando' })))
    expect(await screen.findByRole('button', { name: 'Enviando…' })).toBeVisible()
    expect(screen.queryByText(NO_SALIO)).toBeNull()
    await act(async () => void (await db.capturas.update(fila!.id, { estado: 'pendiente' })))
    expect(await screen.findByText(NO_SALIO)).toBeVisible()
  })

  it('anuncia que se fue la señal con la pantalla abierta', async () => {
    abrirSalir()
    await screen.findByText(NADA)
    expect(anuncios()).not.toContain(`Atención: ${SIN_SENAL}`)
    fijarEnLinea(false)
    await act(async () => void window.dispatchEvent(new Event('offline')))
    expect(anuncios()).toContain(`Atención: ${SIN_SENAL}`)
  })

  it('al cambiar de persona no muestra el conteo de la anterior', async () => {
    await guardarLocal({ borradores: 2 })
    const { result, rerender } = renderHook(({ persona }) => useEstadoCola(persona), { initialProps: { persona: UID_PRUEBA } })
    await waitFor(() => expect(result.current).toMatchObject({ contado: true, borradores: 2 }))
    rerender({ persona: OTRA })
    expect(result.current).toMatchObject({ contado: false, borradores: 0 })
    await waitFor(() => expect(result.current).toMatchObject({ contado: true, borradores: 0 }))
  })

  it('si no se puede cerrar la sesión en el servidor, igual sale de este celular', async () => {
    const { signOut, user } = abrirSalir()
    signOut.mockRejectedValue(new Error('Failed to fetch'))
    await titulo()
    await user.click(screen.getByRole('button', { name: 'Salir' }))
    expect(await screen.findByRole('heading', { name: 'Entrar a MurlotApp' })).toBeVisible()
  })

  it.each(['desactivada', 'contrasena_temporal', 'activa'])('se puede salir con la cuenta en «%s» y sin roles', async (estadoAcceso) => {
    const { comoSupabase } = crearClienteFalso({ sesion: crearSesionFalsa(), estadoAcceso })
    const { router } = montarApp(comoSupabase, '/salir')
    await titulo()
    expect(router.state.location.pathname).toBe('/salir')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Salir' }))
    expect(await screen.findByRole('heading', { name: 'Entrar a MurlotApp' })).toBeVisible()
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
    await screen.findByRole('link', { name: 'Red', current: 'page' })
    await act(() => router.navigate('/salir'))
    await titulo()
    expect(obtenerMotor().iniciado).toBe(true)
    await user.click(screen.getByRole('button', { name: 'Quedarme' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/mando/red'))
    expect(obtenerMotor().iniciado).toBe(false)
  })

  it('el amarillo es uno solo: enviar si se puede, quedarse si algo queda pendiente y salir si no hay nada', async () => {
    const amarillos = () => screen.getAllByRole('button').filter((b) => b.classList.contains('bg-yema')).map((b) => b.textContent)
    await guardarLocal({ pendientes: 1 })
    abrirSalir()
    await screen.findByText('1 por enviar')
    expect(amarillos()).toEqual(['Enviar ahora'])
    fijarEnLinea(false)
    await act(async () => void window.dispatchEvent(new Event('offline')))
    expect(amarillos()).toEqual(['Quedarme'])
    fijarEnLinea(true)
    await act(async () => {
      window.dispatchEvent(new Event('online'))
      await db.capturas.clear()
    })
    await screen.findByText(NADA)
    await waitFor(() => expect(amarillos()).toEqual(['Salir']))
  })

  it('lo que tiene error se puede abrir para revisarlo, y volver', async () => {
    await guardarLocal({ conError: 1 })
    const { router, user } = abrirSalir()
    await user.click(await screen.findByRole('link', { name: /1 con error/ }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/centros/pendientes'))
    await act(() => router.navigate(-1))
    expect(await titulo()).toBeVisible()
  })

  it('sin pantalla anterior, «Quedarme» lleva al inicio', async () => {
    const { router, user } = abrirSalir()
    await titulo()
    await user.click(screen.getByRole('button', { name: 'Quedarme' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/centros/hoy'))
  })
})
