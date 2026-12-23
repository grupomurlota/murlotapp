import { StrictMode } from 'react'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session } from '@supabase/supabase-js'
import { PREFIJO_PERFIL, SesionProvider } from '../src/lib/supabase/sesion'
import { useSesion, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import { esMembresiaVigente, fechaHoyMexico } from '../src/lib/supabase/tipos'
import { ERROR_SIN_SENAL, RESPUESTA_SIN_FUNCION, UID_PRUEBA, crearClienteFalso, crearSesionFalsa, membresia, respuestaEstado, type Respuesta } from './apoyo/clienteFalso'
import { montarApp } from './apoyo/montar'

// Centros inventados para pruebas.
const VERANDA = '00000000-0000-4000-8000-0000000000a1'
const CDMX = '00000000-0000-4000-8000-0000000000b2'
const INACTIVO = '00000000-0000-4000-8000-0000000000c3'
const centros = [
  { id: CDMX, codigo: 'CDMX', nombre: 'Centro Prueba CDMX', activo: true },
  { id: INACTIVO, codigo: 'COL', nombre: 'Centro Prueba Inactivo', activo: false },
  { id: VERANDA, codigo: 'VER', nombre: 'Centro Prueba Veranda', activo: true },
]

const onLineOriginal = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine')

function simularSinSenal() {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
}

beforeEach(() => localStorage.clear())
afterEach(() => {
  // Quita la propiedad propia: vuelve la del prototipo (en línea).
  Reflect.deleteProperty(navigator, 'onLine')
  if (onLineOriginal) Object.defineProperty(Navigator.prototype, 'onLine', onLineOriginal)
})

describe('Fecha de hoy', () => {
  it('usa la fecha de México aunque en UTC ya sea el día siguiente', () => {
    // 19 de diciembre 01:00 UTC = 18 de diciembre 19:00 en la Ciudad de México.
    expect(fechaHoyMexico(new Date('2026-12-19T01:00:00Z'))).toBe('2026-12-18')
    expect(fechaHoyMexico(new Date('2026-12-18T12:00:00Z'))).toBe('2026-12-18')
  })

  it('una membresía que empieza hoy en México es vigente', () => {
    const hoy = fechaHoyMexico()
    expect(esMembresiaVigente({ desde: hoy, hasta: null })).toBe(true)
    expect(esMembresiaVigente({ desde: '2026-12-19', hasta: null }, '2026-12-18')).toBe(false)
    expect(esMembresiaVigente({ desde: '2026-01-01', hasta: '2026-12-18' }, '2026-12-18')).toBe(true)
  })
})

describe('Sesión sin señal', () => {
  it('con el token vencido y sin señal abre Centros con la sesión y el perfil guardados', async () => {
    const sesion = { ...crearSesionFalsa(), expires_at: Math.floor(Date.now() / 1000) - 7200 }
    localStorage.setItem('murlotapp.sesion', JSON.stringify(sesion))
    localStorage.setItem(
      `murlotapp.perfil.${UID_PRUEBA}`,
      JSON.stringify({
        persona: { id: UID_PRUEBA, nombre: 'Ana Prueba', activa: true },
        membresias: [membresia('campo', VERANDA)],
        centros: [centros[2]],
      }),
    )
    simularSinSenal()
    const { comoSupabase } = crearClienteFalso({ errorGetSession: ERROR_SIN_SENAL, errorConsultas: ERROR_SIN_SENAL })
    const { router } = montarApp(comoSupabase, '/centros/hoy')
    expect(await screen.findByRole('heading', { name: 'Hoy', level: 1 })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/centros/hoy')
    expect(screen.getByText('Centro Prueba Veranda')).toBeInTheDocument()
  })

  it('sin sesión guardada y sin señal sí pide entrar', async () => {
    simularSinSenal()
    const { comoSupabase } = crearClienteFalso({ errorGetSession: ERROR_SIN_SENAL })
    const { router } = montarApp(comoSupabase, '/centros/hoy')
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/entrar')
  })
})

describe('Error al cargar el perfil', () => {
  it('no confunde un error de red con «sin rol» y deja reintentar', async () => {
    const { comoSupabase, control } = crearClienteFalso({
      sesion: crearSesionFalsa(),
      tablas: { membresias: [membresia('campo', VERANDA)], centros: [centros[2]] },
      errorConsultas: { message: 'Failed to fetch' },
    })
    const { router } = montarApp(comoSupabase, '/centros/hoy')
    expect(await screen.findByRole('heading', { name: 'No pudimos cargar tu cuenta' })).toBeInTheDocument()
    expect(screen.queryByText(/no tienes un centro ni un rol/i)).not.toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/centros/hoy')

    control.errorConsultas = null
    await userEvent.setup().click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('heading', { name: 'Hoy', level: 1 })).toBeInTheDocument()
  })
})

describe('Centros de trabajo', () => {
  it('con rol de red y rol de centro, Centros solo ofrece sus centros activos con rol de centro', async () => {
    const { comoSupabase } = crearClienteFalso({
      sesion: crearSesionFalsa(),
      tablas: { membresias: [membresia('direccion'), membresia('responsable_centro', VERANDA)], centros },
    })
    montarApp(comoSupabase, '/centros/hoy')
    expect(await screen.findByRole('heading', { name: 'Hoy', level: 1 })).toBeInTheDocument()
    // Un solo centro de trabajo: no hay selector, se muestra el nombre.
    expect(screen.queryByLabelText('Centro')).not.toBeInTheDocument()
    expect(screen.getByText('Centro Prueba Veranda')).toBeInTheDocument()
    expect(screen.queryByText('Centro Prueba CDMX')).not.toBeInTheDocument()
  })

  it('el selector no ofrece centros inactivos', async () => {
    const { comoSupabase } = crearClienteFalso({
      sesion: crearSesionFalsa(),
      tablas: {
        membresias: [membresia('campo', VERANDA), membresia('campo', CDMX), membresia('campo', INACTIVO)],
        centros,
      },
    })
    montarApp(comoSupabase, '/centros/hoy')
    const selector = await screen.findByLabelText('Centro')
    const opciones = within(selector).getAllByRole('option').map((o) => o.textContent)
    expect(opciones).toEqual(['Centro Prueba CDMX', 'Centro Prueba Veranda'])
  })
})

describe('Cambio voluntario de contraseña', () => {
  it('ofrece «Volver» a donde estaba, no solo «Salir»', async () => {
    const { comoSupabase } = crearClienteFalso({
      sesion: crearSesionFalsa(),
      tablas: { membresias: [membresia('campo', VERANDA)], centros: [centros[2]] },
    })
    const { router } = montarApp(comoSupabase, '/centros/mas')
    const usuario = userEvent.setup()
    await usuario.click(await screen.findByRole('link', { name: 'Cambiar contraseña' }))
    expect(await screen.findByRole('heading', { name: 'Cambiar contraseña' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Salir' })).not.toBeInTheDocument()
    await usuario.click(screen.getByRole('link', { name: 'Volver' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/centros/mas'))
  })

  it('si la base dice que sigue la temporal, vuelve a pedir la contraseña', async () => {
    const { comoSupabase, control } = crearClienteFalso({
      sesion: crearSesionFalsa({ mustChangePassword: true }),
      tablas: { membresias: [membresia('campo', VERANDA)], centros: [centros[2]] },
    })
    control.respuestasRpc.marcar_contrasena_cambiada = { data: null, error: { code: 'MU001', message: 'sigue temporal' } }
    montarApp(comoSupabase, '/cambiar-contrasena')
    const usuario = userEvent.setup()
    await usuario.type(await screen.findByLabelText('Contraseña nueva'), 'una-clave-nueva-larga')
    await usuario.type(screen.getByLabelText('Escríbela otra vez'), 'una-clave-nueva-larga')
    await usuario.click(screen.getByRole('button', { name: 'Guardar contraseña' }))
    expect(await screen.findByText(/sigue siendo la temporal/)).toBeInTheDocument()
    expect(screen.getByLabelText('Contraseña nueva')).toBeInTheDocument()
  })
})

/* Datos INVENTADOS. A es UID_PRUEBA. */
const UID_B = '00000000-0000-4000-8000-000000000002'
const tablasDe = (uid: string, nombre: string) => ({
  personas: [{ id: uid, nombre, activa: true }],
  membresias: [membresia('campo', VERANDA, uid)],
  centros: [centros[2]],
})
const conRoles = tablasDe(UID_PRUEBA, 'Ana Prueba')
const deB = tablasDe(UID_B, 'Beto Prueba')
const comoPerfil = (t: typeof conRoles) => ({ persona: t.personas[0], membresias: t.membresias, centros: t.centros })
const perfilBueno = comoPerfil(conRoles)

const guardadoDe = (uid: string) => JSON.parse(localStorage.getItem(PREFIJO_PERFIL + uid) ?? 'null')
const guardado = () => guardadoDe(UID_PRUEBA)

const reposo = () => act(async () => void (await new Promise((r) => setTimeout(r, 60))))
const volverALaApp = () => act(async () => void document.dispatchEvent(new Event('visibilitychange')))

interface OpcionesMontar {
  perfilGuardado?: unknown
  sesion?: Session
  estadoAcceso?: string
  tablas?: Record<string, unknown[]>
  sinSenal?: boolean
}

function preparar({ perfilGuardado, sesion = crearSesionFalsa(), estadoAcceso, tablas = conRoles, sinSenal = false }: OpcionesMontar = {}) {
  if (perfilGuardado) localStorage.setItem(PREFIJO_PERFIL + UID_PRUEBA, JSON.stringify(perfilGuardado))
  if (sinSenal) simularSinSenal()
  const falso = crearClienteFalso({ sesion, tablas, estadoAcceso, errorConsultas: sinSenal ? ERROR_SIN_SENAL : undefined })
  /** La siguiente consulta del estado se queda esperando hasta `responder()`. */
  const detenerSiguienteEstado = (estado: string) => {
    let responder!: () => void
    const espera = new Promise<Respuesta>((resolver) => {
      responder = () => resolver(respuestaEstado(estado))
    })
    falso.cliente.rpc.mockReturnValueOnce(espera)
    return { responder: () => act(async () => responder()) }
  }
  return { ...falso, detenerSiguienteEstado }
}

function montar(opciones: OpcionesMontar = {}) {
  const listo = preparar(opciones)
  return { ...listo, router: montarApp(listo.comoSupabase).router }
}

async function enHoy() {
  expect(await screen.findByRole('heading', { name: 'Hoy', level: 1 })).toBeVisible()
  expect(screen.queryByText('Cargando…')).toBeNull()
  expect(screen.queryByRole('button', { name: /^(Cambiar contraseña|Ver mi acceso)$/ })).toBeNull()
}

async function cambiarContrasena() {
  const usuario = userEvent.setup()
  await usuario.type(await screen.findByLabelText('Contraseña nueva'), 'una-clave-nueva-larga')
  await usuario.type(screen.getByLabelText('Escríbela otra vez'), 'una-clave-nueva-larga')
  await usuario.click(screen.getByRole('button', { name: 'Guardar contraseña' }))
}

describe('Cuenta en pausa', () => {
  it('no reemplaza el perfil guardado', async () => {
    montar({ perfilGuardado: perfilBueno, estadoAcceso: 'contrasena_temporal', tablas: {} })
    expect(await screen.findByRole('heading', { name: 'Cambia tu contraseña' })).toBeVisible()
    expect(guardado()).toEqual(perfilBueno)
  })

  it('si empieza a media descarga tampoco lo reemplaza', async () => {
    const { cliente, comoSupabase } = preparar({ perfilGuardado: perfilBueno, estadoAcceso: 'desactivada', tablas: {} })
    cliente.rpc.mockResolvedValueOnce(respuestaEstado('activa'))
    montarApp(comoSupabase)
    expect(await screen.findByRole('heading', { name: 'Tu cuenta está desactivada' })).toBeVisible()
    expect(guardado()).toEqual(perfilBueno)
  })

  it('sin copia en el celular no guarda un perfil vacío', async () => {
    montar({ estadoAcceso: 'desactivada', tablas: {} })
    expect(await screen.findByRole('heading', { name: 'Tu cuenta está desactivada' })).toBeVisible()
    expect(guardado()).toBeNull()
  })

  it.each([false, true])('sin señal abre Centros con lo guardado (marca de temporal en el token: %s)', async (mustChangePassword) => {
    montar({ perfilGuardado: perfilBueno, sesion: crearSesionFalsa({ mustChangePassword }), sinSenal: true })
    await enHoy()
    expect(guardado()).toEqual(perfilBueno)
  })

  it('la contraseña temporal puesta sin señal se conoce al volver la señal, sin quitar la pantalla ni lo guardado', async () => {
    const { control, router } = montar({ perfilGuardado: perfilBueno, sesion: crearSesionFalsa({ mustChangePassword: true }), sinSenal: true })
    await enHoy()
    control.errorConsultas = null
    control.estadoAcceso = 'contrasena_temporal'
    control.tablas = {}
    Reflect.deleteProperty(navigator, 'onLine')
    await act(async () => void window.dispatchEvent(new Event('online')))
    expect(await screen.findByRole('button', { name: 'Cambiar contraseña' })).toBeVisible()
    expect(router.state.location.pathname).toBe('/centros/hoy')
    expect(guardado()).toEqual(perfilBueno)
  })

  it('con señal pero sin poder preguntar el estado, abre Centros con lo guardado', async () => {
    const { comoSupabase, control } = preparar({ perfilGuardado: perfilBueno, tablas: {} })
    control.respuestasRpc.mi_estado_de_acceso = { data: null, error: { message: 'TypeError: Failed to fetch', code: '' } }
    montarApp(comoSupabase)
    await enHoy()
    expect(guardado()).toEqual(perfilBueno)
  })

  it('después de cambiar la contraseña vuelve a cargar los roles y entra', async () => {
    const { control } = montar({ estadoAcceso: 'contrasena_temporal', tablas: {} })
    control.alMarcar = () => {
      control.estadoAcceso = 'activa'
      control.tablas = conRoles
    }
    await cambiarContrasena()
    await enHoy()
    expect(guardado()).toEqual(perfilBueno)
  })

  it('si se pierde la señal al terminar el cambio, lo dice y deja terminar después', async () => {
    const { control } = montar({ estadoAcceso: 'contrasena_temporal' })
    control.alMarcar = () => {
      control.estadoAcceso = 'activa'
      control.errorConsultas = ERROR_SIN_SENAL
    }
    await cambiarContrasena()
    expect(await screen.findByText(/No pudimos revisar tu acceso/)).toBeVisible()
    control.alMarcar = null
    control.errorConsultas = null
    await userEvent.setup().click(screen.getByRole('button', { name: 'Guardar contraseña' }))
    await enHoy()
  })
})

describe('Orden de las revisiones', () => {
  it('una revisión vieja y lenta no pisa a la nueva', async () => {
    const { control, detenerSiguienteEstado } = montar({ estadoAcceso: 'contrasena_temporal' })
    control.alMarcar = () => void (control.estadoAcceso = 'activa')
    await screen.findByLabelText('Contraseña nueva')
    const lenta = detenerSiguienteEstado('contrasena_temporal')
    await volverALaApp()
    await cambiarContrasena()
    await enHoy()
    await lenta.responder()
    await reposo()
    await enHoy()
  })

  it('la revisión de una persona que ya salió no deja a la siguiente en «Cargando»', async () => {
    const { control, router, entrarComo, detenerSiguienteEstado } = montar()
    await enHoy()
    await reposo()
    const lenta = detenerSiguienteEstado('activa')
    await volverALaApp()
    await act(() => router.navigate('/salir'))
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Salir' }))
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeVisible()
    control.tablas = deB
    await act(async () => entrarComo(crearSesionFalsa({ uid: UID_B })))
    await lenta.responder()
    await reposo()
    await enHoy()
    expect(guardadoDe(UID_B)).toEqual(comoPerfil(deB))
    expect(guardadoDe(UID_PRUEBA)).toBeNull()
  })

  it('una revisión que falla tarde no toca a la persona siguiente', async () => {
    const { cliente, control, router, entrarComo } = montar()
    await enHoy()
    await reposo()
    let fallar!: (r: Respuesta) => void
    cliente.rpc.mockReturnValueOnce(new Promise<Respuesta>((r) => (fallar = r)))
    await volverALaApp()
    await act(() => router.navigate('/salir'))
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Salir' }))
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeVisible()
    control.tablas = deB
    await act(async () => entrarComo(crearSesionFalsa({ uid: UID_B })))
    await enHoy()
    await act(async () => fallar(respuestaEstado('desactivada')))
    await reposo()
    await enHoy()
    expect(guardadoDe(UID_B)).toEqual(comoPerfil(deB))
  })
})

describe('revisarAcceso', () => {
  /** Monta solo la sesión (con doble efecto de React) y guarda cada valor que recibe la pantalla. */
  async function montarSonda(opciones: OpcionesMontar = {}) {
    const listo = preparar(opciones)
    const valores: EstadoSesion[] = []
    function Sonda() {
      valores.push(useSesion())
      return null
    }
    render(
      <StrictMode>
        <SesionProvider cliente={listo.comoSupabase}>
          <Sonda />
        </SesionProvider>
      </StrictMode>,
    )
    await waitFor(() => expect(valores.at(-1)?.cargando).toBe(false))
    await reposo()
    const revisar = () => act(() => valores.at(-1)!.revisarAcceso())
    return { ...listo, valores, revisar, ultimo: () => valores.at(-1)! }
  }

  it.each(['activa', 'contrasena_temporal', 'desactivada'])('si nada cambió no vuelve a dibujar (%s)', async (estadoAcceso) => {
    const { valores, revisar } = await montarSonda({ estadoAcceso })
    const antes = valores.length
    await revisar()
    await reposo()
    expect(valores).toHaveLength(antes)
  })

  it('no pasa por «Cargando» y aplica lo nuevo', async () => {
    const { control, valores, revisar, ultimo } = await montarSonda()
    const antes = valores.length
    control.tablas = { ...conRoles, membresias: [membresia('responsable_centro', VERANDA)] }
    await revisar()
    expect(ultimo().roles).toEqual(['responsable_centro'])
    expect(valores.slice(antes).some((v) => v.cargando)).toBe(false)
  })

  it('sin señal no cambia nada: ni el perfil ni la pausa conocida', async () => {
    const { control, valores, revisar, ultimo } = await montarSonda({ estadoAcceso: 'desactivada', perfilGuardado: perfilBueno })
    expect(ultimo()).toMatchObject({ destinoAcceso: '/sin-acceso', roles: ['campo'] })
    const antes = valores.length
    control.errorConsultas = ERROR_SIN_SENAL
    await revisar()
    await reposo()
    expect(valores).toHaveLength(antes)
  })

  it('en pausa conserva los roles que ya estaban en memoria y, al terminar, la quita', async () => {
    const { control, revisar, ultimo } = await montarSonda()
    control.estadoAcceso = 'contrasena_temporal'
    control.tablas = {}
    await revisar()
    expect(ultimo()).toMatchObject({ mustChangePassword: true, destinoAcceso: '/cambiar-contrasena', roles: ['campo'] })
    control.estadoAcceso = 'activa'
    control.tablas = conRoles
    await revisar()
    expect(ultimo()).toMatchObject({ mustChangePassword: false, destinoAcceso: null, roles: ['campo'] })
  })

  it('si la contraseña temporal vence, la pausa se actualiza', async () => {
    const { control, revisar, ultimo } = await montarSonda({ estadoAcceso: 'contrasena_temporal' })
    control.respuestasRpc.mi_estado_de_acceso = respuestaEstado('contrasena_temporal', { contrasena_vencida: true })
    await revisar()
    expect(ultimo().estadoAcceso?.contrasena_vencida).toBe(true)
  })

  it('sin la función en la base todo sigue como antes: manda la marca del token', async () => {
    const { comoSupabase, control } = preparar({ sesion: crearSesionFalsa({ mustChangePassword: true }) })
    control.respuestasRpc.mi_estado_de_acceso = RESPUESTA_SIN_FUNCION
    montarApp(comoSupabase)
    expect(await screen.findByRole('heading', { name: 'Cambia tu contraseña' })).toBeVisible()
    await cambiarContrasena()
    await enHoy()
  })
})
