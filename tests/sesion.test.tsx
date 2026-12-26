import { StrictMode } from 'react'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js'
import type { VisitaCentro } from '../src/lib/dominio/visitasCentro'
import { db, TIPO_VISITA, type EnvioCola } from '../src/lib/offline/db'
import { CLAVE_SESION } from '../src/lib/supabase/cliente'
import { cortarRenovaciones, redDeSupabase } from '../src/lib/supabase/red'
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
/** Cuántas pruebas van: así el supabase-js de una que ya terminó no toca la sesión guardada de la siguiente. */
let terminadas = 0
/**
 * «Salir» termina después de que se ve Entrar: primero borra lo de esa persona en el celular y al final quita la
 * sesión guardada. Aquí se espera a que acabe, para que no le quite la suya a la prueba que sigue.
 */
afterEach(async () => {
  cleanup()
  terminadas += 1
  await db.transaction('rw', db.tables, () => db.cola.count())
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
    expect(await screen.findByRole('link', { name: 'Hoy', current: 'page' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/centros/hoy')
    expect(screen.getByText('Centro Prueba Veranda')).toBeInTheDocument()
  })

  it('sin sesión guardada y sin señal sí pide entrar', async () => {
    simularSinSenal()
    const { comoSupabase } = crearClienteFalso({ errorGetSession: ERROR_SIN_SENAL })
    const { router } = montarApp(comoSupabase, '/centros/hoy')
    expect(await screen.findByRole('heading', { name: 'Entrar a MurlotApp' })).toBeInTheDocument()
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
    expect(await screen.findByRole('heading', { name: 'No pudimos cargar la cuenta' })).toBeInTheDocument()
    expect(screen.queryByText(/no tienes un centro ni un rol/i)).not.toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/centros/hoy')

    control.errorConsultas = null
    await userEvent.setup().click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('link', { name: 'Hoy', current: 'page' })).toBeInTheDocument()
  })
})

describe('Centros de trabajo', () => {
  it('con rol de red y rol de centro, Centros solo ofrece sus centros activos con rol de centro', async () => {
    const { comoSupabase } = crearClienteFalso({
      sesion: crearSesionFalsa(),
      tablas: { membresias: [membresia('direccion'), membresia('responsable_centro', VERANDA)], centros },
    })
    montarApp(comoSupabase, '/centros/hoy')
    expect(await screen.findByRole('link', { name: 'Hoy', current: 'page' })).toBeInTheDocument()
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
    expect(screen.queryByText('Tu contraseña cambió')).not.toBeInTheDocument()
  })

  it('al guardarla regresa a donde estaba y lo confirma; el aviso se puede cerrar', async () => {
    const { comoSupabase } = crearClienteFalso({
      sesion: crearSesionFalsa(),
      tablas: { membresias: [membresia('campo', VERANDA)], centros: [centros[2]] },
    })
    const { router } = montarApp(comoSupabase, '/centros/mas')
    const usuario = userEvent.setup()
    await usuario.click(await screen.findByRole('link', { name: 'Cambiar contraseña' }))
    await cambiarContrasena()
    expect(await screen.findByText('Tu contraseña cambió')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/centros/mas')
    await usuario.click(screen.getByRole('button', { name: 'Cerrar aviso' }))
    expect(screen.queryByText('Tu contraseña cambió')).not.toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/centros/mas')
  })

  it('si la sesión venció lo dice sin hablar de una temporal y ofrece «Salir»', async () => {
    const { cliente, comoSupabase } = crearClienteFalso({
      sesion: crearSesionFalsa(),
      tablas: { membresias: [membresia('campo', VERANDA)], centros },
    })
    cliente.auth.updateUser.mockResolvedValueOnce({ data: { user: null }, error: { name: 'AuthApiError', code: 'session_expired', status: 403, message: 'x' } })
    montarApp(comoSupabase, '/cambiar-contrasena')
    await cambiarContrasena()
    const alerta = await screen.findByRole('alert')
    expect(alerta).toHaveTextContent('Tu sesión venció. Sal y vuelve a entrar.')
    expect(alerta).not.toHaveTextContent('temporal')
    expect(within(alerta).getByRole('link', { name: 'Salir' })).toHaveAttribute('href', '/salir')
  })

  it('si la contraseña sí se guardó y falló lo demás, no dice que no se guardó', async () => {
    const { cliente, control, comoSupabase } = crearClienteFalso({
      sesion: crearSesionFalsa(),
      tablas: { membresias: [membresia('campo', VERANDA)], centros },
    })
    control.respuestasRpc.marcar_contrasena_cambiada = { data: null, error: { code: 'XX000', message: 'falla inventada' } }
    montarApp(comoSupabase, '/cambiar-contrasena')
    await cambiarContrasena()
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos terminar el cambio. Intenta de nuevo en un momento.')
    expect(screen.getByText(/Tu contraseña nueva ya quedó guardada/)).toBeVisible()
    expect(screen.queryByText(/No pudimos guardar tu contraseña/)).toBeNull()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Guardar contraseña' }))
    await screen.findByRole('alert')
    expect(cliente.auth.updateUser).toHaveBeenCalledOnce()
  })

  it('al faltar algo, el foco va al campo por corregir y el mensaje queda ligado a él', async () => {
    const { cliente, comoSupabase } = crearClienteFalso({
      sesion: crearSesionFalsa(),
      tablas: { membresias: [membresia('campo', VERANDA)], centros },
    })
    montarApp(comoSupabase, '/cambiar-contrasena')
    const usuario = userEvent.setup()
    const nueva = await screen.findByLabelText('Contraseña nueva')
    const otraVez = screen.getByLabelText('Escríbela otra vez')
    const guardar = screen.getByRole('button', { name: 'Guardar contraseña' })
    await usuario.type(nueva, 'corta')
    await usuario.click(guardar)
    expect(nueva).toHaveFocus()
    expect(nueva).toHaveAccessibleDescription(/Usa al menos 10 caracteres\./)
    await usuario.type(nueva, '-pero-ya-larga')
    await usuario.type(otraVez, 'otra-distinta')
    await usuario.click(guardar)
    expect(otraVez).toHaveFocus()
    expect(otraVez).toHaveAccessibleDescription(/Las dos contraseñas no coinciden\./)
    expect(cliente.auth.updateUser).not.toHaveBeenCalled()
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
    const espera = pendiente<Respuesta>()
    falso.cliente.rpc.mockReturnValueOnce(espera.promesa)
    return { responder: (respuesta = respuestaEstado(estado)) => espera.resolver(respuesta) }
  }
  /** La siguiente carga lee «activa», descarga lo que hay en ese momento y se detiene en su segunda lectura. */
  const detenerAlFinal = () => {
    falso.cliente.rpc.mockResolvedValueOnce(respuestaEstado('activa'))
    return detenerSiguienteEstado('activa')
  }
  return { ...falso, detenerSiguienteEstado, detenerAlFinal }
}

function montar(opciones: OpcionesMontar = {}) {
  const listo = preparar(opciones)
  return { ...listo, router: montarApp(listo.comoSupabase).router }
}

/** Promesa que se resuelve o se rechaza desde la prueba. */
function pendiente<T = void>() {
  let resolver!: (valor: T) => void
  let rechazar!: (error: unknown) => void
  const promesa = new Promise<T>((si, no) => {
    resolver = si
    rechazar = no
  })
  return {
    promesa,
    resolver: (valor: T) => act(async () => resolver(valor)),
    rechazar: (error: unknown) => act(async () => rechazar(error)),
  }
}

/** Monta solo la sesión y guarda cada valor que recibe la pantalla. `estricto`: con doble efecto de React. */
function observarSesion(cliente: SupabaseClient, estricto = false) {
  const valores: EstadoSesion[] = []
  function Sonda() {
    valores.push(useSesion())
    return null
  }
  const arbol = (
    <SesionProvider cliente={cliente}>
      <Sonda />
    </SesionProvider>
  )
  render(estricto ? <StrictMode>{arbol}</StrictMode> : arbol)
  const ultimo = () => valores.at(-1)!
  /** Empieza a salir sin esperar a que termine. */
  const empezarASalir = async () => {
    let saliendo!: Promise<void>
    await act(async () => void (saliendo = ultimo().salir()))
    return () => act(() => saliendo)
  }
  return { valores, ultimo, empezarASalir, revisar: () => act(() => ultimo().revisarAcceso()), salir: () => act(() => ultimo().salir()) }
}

async function montarSonda(opciones: OpcionesMontar = {}) {
  const listo = preparar(opciones)
  const sonda = { ...listo, ...observarSesion(listo.comoSupabase, true) }
  await waitFor(() => expect(sonda.ultimo().cargando).toBe(false))
  await reposo()
  return sonda
}

type Responder = (ruta: string, llave: string, metodo: string) => Response | Promise<Response> | undefined

/** supabase-js de verdad, con una red inventada: así se prueba lo que hace la biblioteca con la sesión guardada. */
function conSupabaseReal(guardada: Session) {
  localStorage.setItem(CLAVE_SESION, JSON.stringify(guardada))
  const red = { alEntrar: null as Session | null, cierre: null as Promise<Response> | null, responder: null as Responder | null }
  const pedidos: { ruta: string; llave: string | null }[] = []
  const alCrear = terminadas
  const esDeAhora = () => terminadas === alCrear
  // La app que se quitó puede seguir leyendo el celular y pidiendo cosas: su cliente ya no encuentra ni guarda sesión.
  const storage = {
    getItem: (k: string) => (esDeAhora() ? localStorage.getItem(k) : null),
    setItem: (k: string, v: string) => void (esDeAhora() && localStorage.setItem(k, v)),
    removeItem: (k: string) => void (esDeAhora() && localStorage.removeItem(k)),
  }
  const cliente = createClient('https://supabase.ejemplo.test', 'llave-inventada', {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: CLAVE_SESION, storage },
    global: {
      // Igual que `cliente.ts`: la red pasa por `redDeSupabase`.
      fetch: redDeSupabase(async (entrada, opciones) => {
        const ruta = String(entrada).replace('https://supabase.ejemplo.test', '')
        const llave = new Headers(opciones?.headers).get('Authorization')
        pedidos.push({ ruta, llave })
        if (ruta.includes('grant_type=password') && red.alEntrar) return Response.json(red.alEntrar)
        if (ruta.includes('/logout') && red.cierre) return red.cierre
        const respuesta = red.responder?.(ruta, llave ?? '', opciones?.method ?? 'GET')
        if (respuesta) return respuesta
        throw new TypeError('Failed to fetch')
      }),
    },
  })
  const entrar = async (uid: string, vuelta = '') => {
    red.alEntrar = { ...crearSesionFalsa({ uid }), access_token: `token-${uid}${vuelta}`, refresh_token: `refresco-${uid}${vuelta}` }
    await act(async () => void (await cliente.auth.signInWithPassword({ email: 'beto.prueba@ejemplo.test', password: 'inventada' })))
  }
  return { cliente, red, pedidos, entrar }
}

/** Abre la pantalla Salir y termina en Entrar. Si pide confirmar, el segundo toque va aquí. */
async function salirDeLaApp(router: ReturnType<typeof montar>['router']) {
  await act(() => router.navigate('/salir'))
  await userEvent.setup().click(await screen.findByRole('button', { name: 'Salir' }))
  expect(await screen.findByRole('heading', { name: 'Entrar a MurlotApp' })).toBeVisible()
}

async function enHoy() {
  expect(await screen.findByRole('link', { name: 'Hoy', current: 'page' })).toBeVisible()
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
    await salirDeLaApp(router)
    control.tablas = deB
    await act(async () => entrarComo(crearSesionFalsa({ uid: UID_B })))
    await lenta.responder()
    await reposo()
    await enHoy()
    expect(guardadoDe(UID_B)).toEqual(comoPerfil(deB))
    expect(guardadoDe(UID_PRUEBA)).toBeNull()
  })

  it.each([
    ['falla por la red', { data: null, error: ERROR_SIN_SENAL }],
    ['trae una pausa', respuestaEstado('desactivada')],
  ])('una revisión que %s tarde no toca a la persona siguiente', async (_caso, respuesta) => {
    const { control, router, entrarComo, detenerSiguienteEstado } = montar()
    await enHoy()
    await reposo()
    const lenta = detenerSiguienteEstado('activa')
    await volverALaApp()
    await salirDeLaApp(router)
    control.tablas = deB
    // B todavía está cargando cuando llega lo de A.
    const cargaDeB = detenerSiguienteEstado('activa')
    await act(async () => entrarComo(crearSesionFalsa({ uid: UID_B })))
    await lenta.responder(respuesta)
    await reposo()
    expect(screen.getByText('Cargando…')).toBeVisible()
    await cargaDeB.responder()
    await enHoy()
    expect(guardadoDe(UID_B)).toEqual(comoPerfil(deB))
  })

  it('la persona que se estaba leyendo en una pausa no aparece si ya entró otra', async () => {
    const { comoSupabase, control, entrarComo } = preparar({ estadoAcceso: 'desactivada' })
    const personas = pendiente()
    control.esperas.personas = personas.promesa
    const { valores, ultimo } = observarSesion(comoSupabase)
    await reposo()
    expect(ultimo().cargando).toBe(true)
    control.estadoAcceso = 'activa'
    control.tablas = deB
    await act(async () => entrarComo(crearSesionFalsa({ uid: UID_B })))
    await reposo()
    const antes = valores.length
    await personas.resolver()
    await reposo()
    expect(valores).toHaveLength(antes)
    expect(ultimo()).toMatchObject({ cargando: false, destinoAcceso: null, persona: { nombre: 'Beto Prueba' } })
  })

  it('una «activa» que empezó antes no quita una pausa más nueva', async () => {
    const { control, revisar, ultimo, detenerAlFinal } = await montarSonda()
    const lenta = detenerAlFinal()
    await volverALaApp()
    await reposo()
    control.estadoAcceso = 'desactivada'
    await revisar()
    expect(ultimo().destinoAcceso).toBe('/sin-acceso')
    await lenta.responder()
    await reposo()
    expect(ultimo().destinoAcceso).toBe('/sin-acceso')
  })

  it('una carga vieja no regresa los roles de antes, ni en memoria ni en el celular', async () => {
    const { control, revisar, ultimo, detenerAlFinal } = await montarSonda()
    const lenta = detenerAlFinal()
    await volverALaApp()
    await reposo()
    const nuevas = { ...conRoles, membresias: [membresia('responsable_centro', VERANDA)] }
    control.tablas = nuevas
    await revisar()
    await lenta.responder()
    await reposo()
    expect(ultimo().roles).toEqual(['responsable_centro'])
    expect(guardado()).toEqual(comoPerfil(nuevas))
  })

  it('si los roles llegan mientras una pausa más nueva lee a la persona, la pausa los conserva', async () => {
    const { comoSupabase, control, detenerAlFinal } = preparar()
    const primera = detenerAlFinal()
    const { ultimo } = observarSesion(comoSupabase)
    await reposo()
    const personas = pendiente()
    control.esperas.personas = personas.promesa
    control.estadoAcceso = 'contrasena_temporal'
    await volverALaApp()
    await reposo()
    await primera.responder()
    expect(ultimo().roles).toEqual(['campo'])
    await personas.resolver()
    await reposo()
    expect(ultimo()).toMatchObject({ destinoAcceso: '/cambiar-contrasena', roles: ['campo'] })
  })

  describe('una falla de red no descarta la respuesta que ya venía', () => {
    /** Primera carga lenta; la persona cambia de app y vuelve, y esa segunda revisión falla por la red. */
    async function primeraLentaSegundaFalla(opciones: OpcionesMontar = {}) {
      const { comoSupabase, control, detenerSiguienteEstado } = preparar(opciones)
      const lenta = detenerSiguienteEstado('activa')
      const { ultimo } = observarSesion(comoSupabase)
      await reposo()
      control.errorConsultas = ERROR_SIN_SENAL
      await volverALaApp()
      await reposo()
      control.errorConsultas = null
      return { ultimo, lenta }
    }

    it('activa: entra con sus roles', async () => {
      const { ultimo, lenta } = await primeraLentaSegundaFalla()
      expect(ultimo().errorPerfil).toBe(true)
      await lenta.responder()
      await reposo()
      expect(ultimo()).toMatchObject({ errorPerfil: false, cargando: false, roles: ['campo'] })
      expect(guardado()).toEqual(perfilBueno)
    })

    it('desactivada: la pausa se conoce', async () => {
      const { ultimo, lenta } = await primeraLentaSegundaFalla({ perfilGuardado: perfilBueno })
      expect(ultimo().destinoAcceso).toBeNull()
      await lenta.responder(respuestaEstado('desactivada'))
      await reposo()
      expect(ultimo().destinoAcceso).toBe('/sin-acceso')
    })

    it('al cambiar la contraseña e ir y volver de la app, entra', async () => {
      const { control, detenerSiguienteEstado } = montar({ estadoAcceso: 'contrasena_temporal' })
      let lenta!: ReturnType<typeof detenerSiguienteEstado>
      control.alMarcar = () => {
        control.estadoAcceso = 'activa'
        lenta = detenerSiguienteEstado('activa')
      }
      await cambiarContrasena()
      await reposo()
      control.errorConsultas = ERROR_SIN_SENAL
      await volverALaApp()
      await reposo()
      control.errorConsultas = null
      await lenta.responder()
      await enHoy()
    })
  })
})

describe('Salir y entrar', () => {
  /** Lo que hace supabase-js al entrar: guarda la sesión en el celular y avisa. */
  async function entra({ entrarComo }: ReturnType<typeof preparar>, uid: string) {
    const sesion = crearSesionFalsa({ uid })
    localStorage.setItem(CLAVE_SESION, JSON.stringify(sesion))
    await act(async () => entrarComo(sesion))
  }

  it.each(['antesDeCerrar', 'despuesDeCerrar'] as const)('una carga que termina con el cierre pendiente no escribe nada (%s)', async (momento) => {
    const sonda = await montarSonda()
    const lenta = sonda.detenerAlFinal()
    await volverALaApp()
    await reposo()
    const cierre = pendiente()
    sonda.control[momento] = cierre.promesa
    const terminar = await sonda.empezarASalir()
    await lenta.responder()
    await reposo()
    expect(guardado()).toBeNull()
    await cierre.resolver()
    await terminar()
    expect(guardado()).toBeNull()
    expect(sonda.ultimo()).toMatchObject({ sesion: null, persona: null, roles: [] })
  })

  it('lo pedido antes de salir no cuenta si la misma persona vuelve a entrar', async () => {
    const sonda = await montarSonda()
    const vieja = sonda.detenerAlFinal()
    await volverALaApp()
    await reposo()
    await sonda.salir()
    sonda.control.tablas = { ...conRoles, membresias: [membresia('responsable_centro', VERANDA)] }
    const nueva = sonda.detenerAlFinal()
    await entra(sonda, UID_PRUEBA)
    await reposo()
    await vieja.responder()
    await reposo()
    expect(sonda.ultimo()).toMatchObject({ cargando: true, roles: [] })
    expect(guardado()).toBeNull()
    await nueva.responder()
    await reposo()
    expect(sonda.ultimo()).toMatchObject({ cargando: false, roles: ['responsable_centro'] })
  })

  it('una carga que termina después de salir no escribe nada', async () => {
    const sonda = await montarSonda()
    const lenta = sonda.detenerAlFinal()
    await volverALaApp()
    await reposo()
    await sonda.salir()
    await lenta.responder()
    await reposo()
    expect(guardado()).toBeNull()
    expect(sonda.ultimo()).toMatchObject({ sesion: null, persona: null })
  })

  it.each([
    ['responde', 'otra persona', UID_B],
    ['falla', 'otra persona', UID_B],
    ['responde', 'la misma persona', UID_PRUEBA],
    ['falla', 'la misma persona', UID_PRUEBA],
  ])('si el cierre %s tarde y ya entró %s, su sesión sigue', async (como, _quien, uid) => {
    const sonda = await montarSonda()
    const cierre = pendiente()
    sonda.control.despuesDeCerrar = cierre.promesa
    const terminar = await sonda.empezarASalir()
    expect(sonda.ultimo().sesion).toBeNull()
    sonda.control.tablas = tablasDe(uid, 'Beto Prueba')
    await entra(sonda, uid)
    await reposo()
    await (como === 'falla' ? cierre.rechazar(new Error('sin red')) : cierre.resolver())
    await terminar()
    await reposo()
    expect(sonda.ultimo()).toMatchObject({ cargando: false, sesion: { user: { id: uid } }, persona: { nombre: 'Beto Prueba' } })
    expect(JSON.parse(localStorage.getItem(CLAVE_SESION)!).user.id).toBe(uid)
    expect(guardadoDe(uid).persona.nombre).toBe('Beto Prueba')
  })

  it('si el cierre falla sin quitar la sesión y nadie más entró, el celular queda limpio', async () => {
    const sonda = await montarSonda()
    localStorage.setItem(CLAVE_SESION, JSON.stringify(crearSesionFalsa()))
    const cierre = pendiente()
    sonda.control.antesDeCerrar = cierre.promesa
    const terminar = await sonda.empezarASalir()
    await cierre.rechazar(ERROR_SIN_SENAL)
    await terminar()
    expect(sonda.ultimo()).toMatchObject({ sesion: null, cargando: false })
    expect(localStorage.getItem(CLAVE_SESION)).toBeNull()
    expect(guardado()).toBeNull()
  })

  it('si cambia la persona sin pasar por una sesión vacía, no se ve nada de la anterior', async () => {
    const sonda = await montarSonda()
    const antes = sonda.valores.length
    sonda.control.tablas = deB
    const carga = sonda.detenerSiguienteEstado('activa')
    await entra(sonda, UID_B)
    await reposo()
    expect(sonda.ultimo().cargando).toBe(true)
    await carga.responder()
    await reposo()
    const deBeto = sonda.valores.slice(antes).filter((v) => v.sesion?.user.id === UID_B)
    expect(deBeto.length).toBeGreaterThan(1)
    for (const v of deBeto) {
      if (v.cargando) expect(v).toMatchObject({ persona: null, roles: [], centros: [], centroActivo: null })
      else expect(v.persona?.nombre).toBe('Beto Prueba')
    }
    expect(sonda.ultimo().cargando).toBe(false)
  })

  it('si la primera carga de la persona siguiente falla por la red, lo dice en lugar de quedarse en «Cargando»', async () => {
    const sonda = await montarSonda()
    sonda.control.errorConsultas = ERROR_SIN_SENAL
    await entra(sonda, UID_B)
    await reposo()
    expect(sonda.ultimo()).toMatchObject({ cargando: false, errorPerfil: true, persona: null, roles: [] })
  })

  it('la pausa de antes de salir no sigue si la misma persona entra otra vez sin red', async () => {
    const sonda = await montarSonda({ estadoAcceso: 'desactivada' })
    expect(sonda.ultimo().destinoAcceso).toBe('/sin-acceso')
    await sonda.salir()
    sonda.control.errorConsultas = ERROR_SIN_SENAL
    await entra(sonda, UID_PRUEBA)
    await reposo()
    expect(sonda.ultimo()).toMatchObject({ estadoAcceso: null, destinoAcceso: null, cargando: false, errorPerfil: true })
  })

  it('tampoco si entra mientras el cierre sigue pendiente', async () => {
    const sonda = await montarSonda({ estadoAcceso: 'desactivada' })
    const cierre = pendiente()
    sonda.control.despuesDeCerrar = cierre.promesa
    const terminar = await sonda.empezarASalir()
    sonda.control.errorConsultas = ERROR_SIN_SENAL
    await entra(sonda, UID_PRUEBA)
    await reposo()
    expect(sonda.ultimo()).toMatchObject({ estadoAcceso: null, destinoAcceso: null, cargando: false, errorPerfil: true })
    await cierre.resolver()
    await terminar()
  })

  it.each([
    ['nadie más entró', null],
    ['ya entró otra persona', UID_B],
  ])('un token renovado de quien ya salió no abre la app (%s)', async (_caso, uid) => {
    const sonda = await montarSonda()
    await sonda.salir()
    if (uid) {
      sonda.control.tablas = deB
      await entra(sonda, uid)
      await reposo()
    }
    const deAna = { ...crearSesionFalsa(), refresh_token: 'refresco-renovado' }
    const antes = localStorage.getItem(CLAVE_SESION)
    localStorage.setItem(CLAVE_SESION, JSON.stringify(deAna))
    await act(async () => sonda.emitir('TOKEN_REFRESHED', deAna))
    expect(sonda.ultimo().sesion?.user.id ?? null).toBe(uid)
    expect(JSON.parse(localStorage.getItem(CLAVE_SESION) ?? 'null')).toEqual(JSON.parse(antes ?? 'null'))
  })
})

describe('Los nombres de las visitas en el celular', () => {
  const PROPIOS = [membresia('responsable_centro', VERANDA), membresia('responsable_centro', CDMX)]
  const visita = (id: string, centro_id: string) => ({ id, centro_id, nombre: 'Visitante Inventado' }) as VisitaCentro
  const envio = (id: string, centro_id: string, estado: EnvioCola['estado']): EnvioCola => ({
    id, tipo: TIPO_VISITA, payload: { autorId: UID_PRUEBA, fila: { ...visita(id, centro_id) } }, estado, intentos: 0, ultimoError: null, siguienteIntento: null, creadoEn: '2026-12-22T12:00:00.000Z',
  })
  const enCelular = async () => ({
    copias: (await db.visitasCentro.toArray()).map((c) => [c.personaId, c.centroId]).sort(),
    cola: (await db.cola.toArray()).map((e) => e.id).sort(),
  })
  beforeEach(async () => {
    await Promise.all([db.visitasCentro.clear(), db.cola.clear()])
    for (const [personaId, centroId] of [[UID_PRUEBA, VERANDA], [UID_PRUEBA, CDMX], [UID_B, VERANDA]] as const)
      await db.visitasCentro.put({ centroId, personaId, descargadoEn: '2026-12-22T12:00:00.000Z', visitas: [visita('v', centroId)], diasOtraGranja: null })
    await db.cola.bulkPut([envio('ver-enviada', VERANDA, 'enviado'), envio('ver-pendiente', VERANDA, 'pendiente'), envio('cdmx-enviada', CDMX, 'enviado'), envio('cdmx-error', CDMX, 'error')])
  })
  afterEach(() => Promise.all([db.visitasCentro.clear(), db.cola.clear()]))

  it('se borran al salir; lo que falta por enviar y lo de otra persona se queda', async () => {
    const sonda = await montarSonda({ tablas: { ...conRoles, membresias: PROPIOS } })
    expect((await enCelular()).copias).toHaveLength(3)
    await sonda.salir()
    await waitFor(async () => expect(await enCelular()).toEqual({ copias: [[UID_B, VERANDA]], cola: ['cdmx-error', 'ver-pendiente'] }))
  })

  it('se borran las del centro del que ya no es responsable', async () => {
    const sonda = await montarSonda({ tablas: { ...conRoles, membresias: PROPIOS } })
    sonda.control.tablas = { ...conRoles, membresias: [PROPIOS[0]!, membresia('logistica', CDMX)] }
    await sonda.revisar()
    await waitFor(async () =>
      expect(await enCelular()).toEqual({ copias: [[UID_PRUEBA, VERANDA], [UID_B, VERANDA]].sort(), cola: ['cdmx-error', 'ver-enviada', 'ver-pendiente'] }),
    )
  })

  it('en pausa no se borran: ahí la base puede contestar sin roles', async () => {
    await montarSonda({ tablas: { ...conRoles, membresias: [] }, estadoAcceso: 'contrasena_temporal' })
    expect((await enCelular()).copias).toHaveLength(3)
  })
})

describe('Salir sin esperar a la red', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())
  const pasan = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))

  it.each([
    ['con señal', 5000, false],
    ['sin señal', 1000, true],
  ])('si signOut no contesta %s, sale en %i ms y no deja nada en el celular', async (_caso, limite, sinSenal) => {
    const { comoSupabase, control } = preparar()
    const { ultimo, empezarASalir } = observarSesion(comoSupabase)
    await pasan(10)
    expect(ultimo().persona?.nombre).toBe('Ana Prueba')
    localStorage.setItem(CLAVE_SESION, JSON.stringify(crearSesionFalsa()))
    control.antesDeCerrar = new Promise(() => undefined)
    if (sinSenal) simularSinSenal()
    const terminar = await empezarASalir()
    await pasan(limite)
    await terminar()
    expect(ultimo()).toMatchObject({ sesion: null, persona: null, cargando: false })
    expect(localStorage.getItem(CLAVE_SESION)).toBeNull()
    expect(guardado()).toBeNull()
  })

  it('si signOut termina cuando ya entró otra persona, esa persona sigue', async () => {
    const { comoSupabase, control, entrarComo } = preparar()
    const { ultimo, empezarASalir } = observarSesion(comoSupabase)
    await pasan(10)
    const cierre = pendiente()
    control.antesDeCerrar = cierre.promesa
    const terminar = await empezarASalir()
    await pasan(5000)
    await terminar()
    control.tablas = deB
    const sesionB = crearSesionFalsa({ uid: UID_B })
    localStorage.setItem(CLAVE_SESION, JSON.stringify(sesionB))
    await act(async () => entrarComo(sesionB))
    await pasan(10)
    await cierre.resolver()
    await pasan(10)
    expect(ultimo()).toMatchObject({ sesion: { user: { id: UID_B } }, persona: { nombre: 'Beto Prueba' } })
    expect(JSON.parse(localStorage.getItem(CLAVE_SESION)!).user.id).toBe(UID_B)
  })

  it('con el token vencido y sin red sale en menos de 5 s, y si después entra otra persona nadie la saca', async () => {
    localStorage.setItem(PREFIJO_PERFIL + UID_PRUEBA, JSON.stringify(perfilBueno))
    const vencida = { ...crearSesionFalsa(), expires_at: Math.floor(Date.now() / 1000) - 7200 }
    const { cliente, pedidos, entrar } = conSupabaseReal(vencida)
    const { ultimo, empezarASalir } = observarSesion(cliente)
    // supabase-js intenta renovar unos 25 s antes de rendirse y luego recuerda la falla un minuto.
    await pasan(125_000)
    expect(ultimo().persona?.nombre).toBe('Ana Prueba')
    await cliente.auth.stopAutoRefresh()
    await pasan(125_000)

    const terminar = await empezarASalir()
    await pasan(4900)
    expect(ultimo().sesion).toBeNull()
    expect(localStorage.getItem(CLAVE_SESION)).toBeNull()
    expect(guardado()).toBeNull()
    await entrar(UID_B)
    await pasan(60_000)
    await terminar()
    expect(ultimo().sesion?.user.id).toBe(UID_B)
    expect(JSON.parse(localStorage.getItem(CLAVE_SESION)!).user.id).toBe(UID_B)
    expect(pedidos.filter((p) => p.ruta.includes('/logout'))).toEqual([])
    await cliente.auth.dispose()
  })

  it('con el token vigente cierra también en el servidor, y su respuesta tardía no saca a quien ya entró', async () => {
    const { cliente, red, pedidos, entrar } = conSupabaseReal({ ...crearSesionFalsa(), access_token: 'token-de-ana' })
    const cierre = pendiente<Response>()
    red.cierre = cierre.promesa
    const { ultimo, empezarASalir } = observarSesion(cliente)
    await pasan(40_000)
    const terminar = await empezarASalir()
    await pasan(10)
    expect(ultimo().sesion).toBeNull()
    await entrar(UID_B)
    await pasan(6000)
    await cierre.resolver(new Response(null, { status: 204 }))
    await pasan(30_000)
    await terminar()
    expect(ultimo().sesion?.user.id).toBe(UID_B)
    expect(JSON.parse(localStorage.getItem(CLAVE_SESION)!).user.id).toBe(UID_B)
    expect(pedidos.filter((p) => p.ruta.includes('/logout')).map((p) => p.llave)).toEqual(['Bearer token-de-ana'])
    await cliente.auth.dispose()
  })
})

describe('Abrir sin señal con la sesión vencida', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())
  const pasan = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))
  /** Lo que una persona espera sin pensar que la app se trabó. */
  const UNOS_SEGUNDOS = 4_000
  const VENCIDA = { ...crearSesionFalsa(), expires_at: Math.floor(Date.now() / 1000) - 7200 }
  const RENOVADA = { ...crearSesionFalsa(), access_token: 'token-renovado', refresh_token: 'refresco-renovado' }
  const renueva = (ruta: string) => ruta.includes('grant_type=refresh_token')

  /** Una base inventada que contesta lo de `tablas` y el estado de la cuenta. */
  const base = (tablas: Record<string, unknown[]>, estado = 'activa'): Responder => (ruta) => {
    if (renueva(ruta)) return Response.json(RENOVADA)
    if (ruta.includes('/rpc/mi_estado_de_acceso')) return Response.json(respuestaEstado(estado).data)
    const tabla = /\/rest\/v1\/(\w+)/.exec(ruta)?.[1]
    return tabla ? Response.json(tablas[tabla] ?? []) : undefined
  }

  let real: ReturnType<typeof conSupabaseReal>
  afterEach(() => real.cliente.auth.dispose())
  function abrir({ sinSenal = true, perfil = perfilBueno as unknown, responder = null as Responder | null, sesion = VENCIDA as Session } = {}) {
    if (perfil) localStorage.setItem(PREFIJO_PERFIL + UID_PRUEBA, JSON.stringify(perfil))
    if (sinSenal) simularSinSenal()
    real = conSupabaseReal(sesion)
    real.red.responder = responder
    return observarSesion(real.cliente, true)
  }
  const enSuCentro = { cargando: false, sesionSinConexion: true, persona: { nombre: 'Ana Prueba' }, centroActivo: { id: VERANDA } }

  it('sin señal abre su centro casi al momento', async () => {
    const { ultimo } = abrir()
    await pasan(500)
    expect(ultimo()).toMatchObject(enSuCentro)
  })

  it.each<[string, Responder | null]>([
    ['la red falla', null],
    ['la red no contesta', () => new Promise(() => undefined)],
  ])('si el celular cree que hay señal pero %s, abre su centro en unos segundos', async (_caso, responder) => {
    const { ultimo } = abrir({ sinSenal: false, responder })
    await pasan(UNOS_SEGUNDOS)
    expect(ultimo()).toMatchObject(enSuCentro)
  })

  it('sigue dentro cuando supabase-js se rinde, y la sesión se renueva sola al volver la señal', async () => {
    const { ultimo, valores } = abrir()
    await pasan(60_000)
    expect(ultimo()).toMatchObject(enSuCentro)
    real.red.responder = base({ ...conRoles, personas: [{ id: UID_PRUEBA, nombre: 'Ana Renovada', activa: true }] })
    Reflect.deleteProperty(navigator, 'onLine')
    await pasan(120_000)
    expect(ultimo()).toMatchObject({ cargando: false, sesionSinConexion: false, sesion: { access_token: 'token-renovado' }, persona: { nombre: 'Ana Renovada' } })
    // La pantalla abierta no volvió a «Cargando…».
    expect(valores.slice(valores.findIndex((v) => !v.cargando)).every((v) => !v.cargando)).toBe(true)
  })

  it('con buena señal la renueva sin pasar por lo guardado', async () => {
    const { ultimo, valores } = abrir({ sinSenal: false, responder: base(conRoles) })
    await pasan(UNOS_SEGUNDOS)
    expect(ultimo()).toMatchObject({ cargando: false, sesion: { access_token: 'token-renovado' }, persona: { nombre: 'Ana Prueba' } })
    expect(valores.some((v) => v.sesionSinConexion)).toBe(false)
  })

  it('una sesión que el servidor ya no acepta se cierra al volver la señal y no se vuelve a abrir', async () => {
    const { ultimo } = abrir()
    await pasan(1_000)
    expect(ultimo().sesion).not.toBeNull()
    real.red.responder = (ruta) =>
      renueva(ruta) ? Response.json({ error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' }, { status: 400 }) : undefined
    Reflect.deleteProperty(navigator, 'onLine')
    await pasan(180_000)
    expect(ultimo()).toMatchObject({ cargando: false, sesion: null, persona: null })
    expect(localStorage.getItem(CLAVE_SESION)).toBeNull()
  })

  it.each([
    ['desactivada', '/sin-acceso'],
    ['contrasena_temporal', '/cambiar-contrasena'],
  ])('si la cuenta quedó «%s», se conoce en cuanto vuelve la señal y no se borra lo guardado', async (estado, destinoAcceso) => {
    const { ultimo } = abrir()
    await pasan(60_000)
    expect(ultimo()).toMatchObject({ ...enSuCentro, destinoAcceso: null })
    real.red.responder = base({}, estado)
    Reflect.deleteProperty(navigator, 'onLine')
    await pasan(120_000)
    expect(ultimo()).toMatchObject({ destinoAcceso, estadoAcceso: { estado } })
    expect(guardado()).toEqual(perfilBueno)
  })

  it('una cuenta que ya se sabía desactivada no entra', async () => {
    const { ultimo } = abrir({ perfil: { ...perfilBueno, persona: { ...conRoles.personas[0], activa: false } } })
    await pasan(500)
    expect(ultimo()).toMatchObject({ cargando: false, destinoAcceso: '/sin-acceso' })
  })

  it('con contraseña temporal y sin roles guardados, pide cambiarla', async () => {
    const sesion = { ...crearSesionFalsa({ mustChangePassword: true }), expires_at: VENCIDA.expires_at }
    const { ultimo } = abrir({ sesion, perfil: { ...perfilBueno, membresias: [] } })
    await pasan(500)
    expect(ultimo()).toMatchObject({ cargando: false, destinoAcceso: '/cambiar-contrasena' })
  })

  it('después de salir, la sesión no se vuelve a abrir aunque la renovación en camino termine bien', async () => {
    const renovacion = pendiente<Response>()
    const { ultimo, empezarASalir } = abrir({ sinSenal: false, responder: (ruta) => (renueva(ruta) ? renovacion.promesa : undefined) })
    await pasan(UNOS_SEGUNDOS)
    expect(ultimo()).toMatchObject(enSuCentro)
    const terminar = await empezarASalir()
    await pasan(5_000)
    await terminar()
    expect(ultimo().sesion).toBeNull()
    await renovacion.resolver(Response.json(RENOVADA))
    await pasan(60_000)
    expect(ultimo().sesion).toBeNull()
    expect(localStorage.getItem(CLAVE_SESION)).toBeNull()
  })

  it.each(['falla', 'sale bien'])('si sale y entra otra persona, nadie la saca cuando la renovación anterior %s', async (final) => {
    const renovacion = pendiente<Response>()
    const { ultimo, empezarASalir } = abrir({ sinSenal: false, responder: (ruta) => (renueva(ruta) ? renovacion.promesa : undefined) })
    await pasan(UNOS_SEGUNDOS)
    expect(ultimo()).toMatchObject(enSuCentro)
    const terminar = await empezarASalir()
    await pasan(5_000)
    await terminar()
    await real.entrar(UID_B)
    await renovacion.resolver(final === 'falla' ? Response.json({ msg: 'no' }, { status: 400 }) : Response.json(RENOVADA))
    await pasan(60_000)
    expect(ultimo().sesion?.user.id).toBe(UID_B)
    expect(JSON.parse(localStorage.getItem(CLAVE_SESION)!).user.id).toBe(UID_B)
  })

  it('quien entra después de otra persona ve su pantalla aunque la renovación anterior nunca conteste', async () => {
    const deBeto = base(deB)
    const { ultimo, empezarASalir } = abrir({ sinSenal: false, responder: (ruta, llave, metodo) => (renueva(ruta) ? new Promise(() => undefined) : deBeto(ruta, llave, metodo)) })
    await pasan(UNOS_SEGUNDOS)
    expect(ultimo()).toMatchObject(enSuCentro)
    const terminar = await empezarASalir()
    await pasan(5_000)
    await terminar()
    await real.entrar(UID_B)
    await pasan(1_000)
    expect(ultimo()).toMatchObject({ cargando: false, sesion: { user: { id: UID_B } }, persona: { nombre: 'Beto Prueba' } })
    expect(JSON.parse(localStorage.getItem(CLAVE_SESION)!).user.id).toBe(UID_B)
  })

  // supabase-js reintenta la renovación con pausas cada vez más largas: al salir puede no haber ninguna
  // petición en camino, y la siguiente sale después.
  it.each(['sigue fallando', 'deja de contestar'])('quien entra después ve su pantalla aunque la renovación anterior fallara y, ya fuera, %s', async (despues) => {
    const deBeto = base(deB)
    let fuera = false
    const renovar = () => (fuera && despues === 'deja de contestar' ? new Promise<Response>(() => undefined) : undefined)
    const { ultimo, empezarASalir } = abrir({ sinSenal: false, responder: (ruta, llave, metodo) => (renueva(ruta) ? renovar() : deBeto(ruta, llave, metodo)) })
    await pasan(UNOS_SEGUNDOS)
    expect(ultimo()).toMatchObject(enSuCentro)
    const terminar = await empezarASalir()
    fuera = true
    await pasan(5_000)
    await terminar()
    const renovaciones = () => real.pedidos.filter((p) => renueva(p.ruta)).length
    const antesDeEntrar = renovaciones()
    await real.entrar(UID_B)
    await pasan(1_000)
    expect(ultimo()).toMatchObject({ cargando: false, sesion: { user: { id: UID_B } }, persona: { nombre: 'Beto Prueba' } })
    await pasan(60_000)
    expect(ultimo()).toMatchObject({ cargando: false, sesion: { user: { id: UID_B } }, persona: { nombre: 'Beto Prueba' } })
    expect(JSON.parse(localStorage.getItem(CLAVE_SESION)!).user.id).toBe(UID_B)
    // La sesión que salió ya no vuelve a pedir nada.
    expect(renovaciones()).toBe(antesDeEntrar)
  })

  it('quien entra a media pausa de la renovación anterior ve su pantalla en cuanto la pausa termina, y nadie la saca', async () => {
    /** La pausa más larga de supabase-js entre dos intentos es de 12.8 s. */
    const PAUSA_MAS_LARGA = 13_000
    const deBeto = base(deB)
    let fuera = false
    const renovar = () => (fuera ? new Promise<Response>(() => undefined) : undefined)
    const { ultimo, empezarASalir } = abrir({ sinSenal: false, responder: (ruta, llave, metodo) => (renueva(ruta) ? renovar() : deBeto(ruta, llave, metodo)) })
    // Sale justo después de un intento fallido: el siguiente tarda en salir más que «Salir».
    await pasan(PAUSA_MAS_LARGA)
    expect(ultimo()).toMatchObject(enSuCentro)
    const terminar = await empezarASalir()
    fuera = true
    await pasan(5_000)
    await terminar()
    await real.entrar(UID_B)
    await pasan(PAUSA_MAS_LARGA)
    expect(ultimo()).toMatchObject({ cargando: false, sesion: { user: { id: UID_B } }, persona: { nombre: 'Beto Prueba' } })
    await pasan(60_000)
    expect(ultimo()).toMatchObject({ cargando: false, sesion: { user: { id: UID_B } }, persona: { nombre: 'Beto Prueba' } })
    expect(JSON.parse(localStorage.getItem(CLAVE_SESION)!).user.id).toBe(UID_B)
  })
})

describe('Red de Supabase', () => {
  const RENOVAR = 'https://supabase.ejemplo.test/auth/v1/token?grant_type=refresh_token'
  const renovar = (refreshToken: string, mas: RequestInit = {}): RequestInit => ({ method: 'POST', body: JSON.stringify({ refresh_token: refreshToken }), ...mas })
  const nuncaContesta = () => new Promise<Response>(() => undefined)

  it('al cortar, la renovación en camino contesta que la sesión ya no existe y su petición se aborta', async () => {
    const senales: AbortSignal[] = []
    const red = redDeSupabase((_entrada, opciones) => {
      senales.push(opciones!.signal!)
      return nuncaContesta()
    })
    const renovacion = red(RENOVAR, renovar('refresco-en-camino'))
    cortarRenovaciones('refresco-en-camino')
    const respuesta = await renovacion
    expect(respuesta.status).toBe(400)
    expect(await respuesta.json()).toEqual({ error_code: 'refresh_token_not_found' })
    expect(senales.map((s) => s.aborted)).toEqual([true])
  })

  it('después de cortar, otro intento de renovar esa sesión contesta lo mismo sin llegar a la red; el de otra sesión pasa', async () => {
    const recibidas: unknown[] = []
    const red = redDeSupabase(async (_entrada, opciones) => {
      recibidas.push(opciones?.body)
      return Response.json({ bien: true })
    })
    cortarRenovaciones('refresco-de-quien-salio')
    const respuesta = await red(RENOVAR, renovar('refresco-de-quien-salio'))
    expect(respuesta.status).toBe(400)
    expect(respuesta.headers.get('Content-Type')).toBe('application/json')
    expect(await respuesta.json()).toEqual({ error_code: 'refresh_token_not_found' })
    expect(recibidas).toEqual([])
    const deOtra = await red(RENOVAR, renovar('refresco-de-quien-entro'))
    expect(await deOtra.json()).toEqual({ bien: true })
    expect(recibidas).toEqual([renovar('refresco-de-quien-entro').body])
  })

  it('lo demás pasa sin cambios, y a una renovación que ya contestó no se le toca', async () => {
    const opciones = renovar('refresco-ya-renovado')
    const recibidas: unknown[] = []
    const red = redDeSupabase(async (_entrada, o) => {
      recibidas.push(o)
      return Response.json({ bien: true })
    })
    const entrada = red('https://supabase.ejemplo.test/auth/v1/token?grant_type=password', opciones)
    const renovada = await red(RENOVAR, opciones)
    cortarRenovaciones('refresco-de-otra-sesion')
    expect(recibidas[0]).toBe(opciones)
    expect((await entrada).status).toBe(200)
    expect(await renovada.json()).toEqual({ bien: true })
  })

  it('si quien pide la renovación la cancela con su propia señal, la petición se aborta', async () => {
    const senales: AbortSignal[] = []
    const red = redDeSupabase((_entrada, opciones) => {
      const senal = opciones!.signal!
      senales.push(senal)
      return new Promise<Response>((_resolver, rechazar) => senal.addEventListener('abort', () => rechazar(senal.reason as Error)))
    })
    const propia = new AbortController()
    const renovacion = red(RENOVAR, renovar('refresco-cancelado', { signal: propia.signal }))
    propia.abort(new Error('cancelada por quien la pidió'))
    await expect(renovacion).rejects.toThrow('cancelada por quien la pidió')
    expect(senales.map((s) => s.aborted)).toEqual([true])
  })
})

describe('Pasos del cambio de contraseña', () => {
  const guardarOtraVez = () => userEvent.setup().click(screen.getByRole('button', { name: 'Guardar contraseña' }))
  const errorDeAuth = (code: string) => ({ data: { user: null }, error: { name: 'AuthApiError', code, status: 422, message: code } })
  const sinRed = { data: { user: null }, error: ERROR_SIN_SENAL }

  it.each([
    ['antes de guardar', 1],
    ['después de guardar', 2],
  ])('si la sesión ya no está %s y la pantalla sigue abierta, lo dice', async (_caso, vez) => {
    const { cliente } = montar({ estadoAcceso: 'contrasena_temporal' })
    await screen.findByLabelText('Contraseña nueva')
    const leer = cliente.auth.getSession.getMockImplementation()!
    for (let i = 1; i < vez; i++) cliente.auth.getSession.mockImplementationOnce(leer)
    cliente.auth.getSession.mockResolvedValueOnce({ data: { session: null }, error: null })
    await cambiarContrasena()
    expect(await screen.findByRole('alert')).toHaveTextContent('Tu sesión ya no está abierta. Sal y vuelve a entrar.')
    expect(cliente.auth.updateUser).toHaveBeenCalledTimes(vez - 1)
    expect(cliente.rpc).not.toHaveBeenCalledWith('marcar_contrasena_cambiada')
  })

  it('si el intento anterior se quedó sin respuesta y ahora es la misma contraseña, ya estaba guardada', async () => {
    const { cliente, control } = montar({ estadoAcceso: 'contrasena_temporal' })
    control.alMarcar = () => void (control.estadoAcceso = 'activa')
    cliente.auth.updateUser.mockResolvedValueOnce(sinRed as never).mockResolvedValueOnce(errorDeAuth('same_password') as never)
    await cambiarContrasena()
    expect(await screen.findByText(/No hay señal/)).toBeVisible()
    await guardarOtraVez()
    await enHoy()
    expect(cliente.rpc).toHaveBeenCalledWith('marcar_contrasena_cambiada')
  })

  it('sin un intento anterior sin respuesta, la misma contraseña no se acepta', async () => {
    const { cliente } = montar({ estadoAcceso: 'contrasena_temporal' })
    cliente.auth.updateUser.mockResolvedValueOnce(errorDeAuth('same_password') as never)
    await cambiarContrasena()
    expect(await screen.findByText('La nueva contraseña debe ser distinta a la que ya tienes.')).toBeVisible()
    expect(cliente.rpc).not.toHaveBeenCalledWith('marcar_contrasena_cambiada')
  })

  it('si lo que se escribió era la temporal, la base no lo acepta y se vuelve a pedir', async () => {
    const { cliente, control } = montar({ estadoAcceso: 'contrasena_temporal' })
    control.respuestasRpc.marcar_contrasena_cambiada = { data: null, error: { code: 'MU001', message: 'sigue temporal' } }
    cliente.auth.updateUser.mockResolvedValueOnce(sinRed as never).mockResolvedValueOnce(errorDeAuth('same_password') as never)
    await cambiarContrasena()
    await screen.findByText(/No hay señal/)
    await guardarOtraVez()
    expect(await screen.findByText(/sigue siendo la temporal/)).toBeVisible()
    expect(screen.getByLabelText('Contraseña nueva')).toBeVisible()
  })

  it.each([
    ['activa', 'entra'],
    ['desactivada', 'queda en pausa'],
  ])('si no se pudo renovar la sesión, igual revisa el acceso (%s: %s)', async (estado) => {
    const { cliente, control, router } = montar({ estadoAcceso: 'contrasena_temporal', sesion: crearSesionFalsa({ mustChangePassword: true }) })
    control.alMarcar = () => void (control.estadoAcceso = estado)
    cliente.auth.refreshSession.mockResolvedValueOnce({ data: { session: null, user: null }, error: ERROR_SIN_SENAL } as never)
    await cambiarContrasena()
    if (estado === 'activa') await enHoy()
    else await waitFor(() => expect(router.state.location.pathname).toBe('/sin-acceso'))
  })

  it('dice que la contraseña es temporal y hasta cuándo sirve, con la hora de México', async () => {
    const { comoSupabase, control } = preparar()
    control.respuestasRpc.mi_estado_de_acceso = respuestaEstado('contrasena_temporal', { contrasena_vence_en: '2027-01-10T03:30:00+00:00' })
    montarApp(comoSupabase)
    expect(await screen.findByText('Tu contraseña es temporal. Elige una nueva que solo tú conozcas.')).toBeVisible()
    // 03:30 UTC del 10 de enero son las 21:30 del 9 en la Ciudad de México.
    expect(screen.getByText('Cámbiala antes del 9 de enero de 2027 a las 21:30.')).toBeVisible()
    expect(screen.queryByText(/primer acceso/)).toBeNull()
  })

  it('sin fecha de vencimiento no menciona ninguna', async () => {
    montar({ estadoAcceso: 'contrasena_temporal' })
    await screen.findByText(/Tu contraseña es temporal/)
    expect(screen.queryByText(/Cámbiala antes/)).toBeNull()
  })
})

describe('Cambio de contraseña con la señal lenta', () => {
  /** La app con supabase-js real. El servidor inventado reconoce a la persona por su token. */
  function conServidor(guardada: Partial<Session> = {}) {
    const real = conSupabaseReal({ ...crearSesionFalsa(), access_token: `token-${UID_PRUEBA}`, refresh_token: `refresco-${UID_PRUEBA}`, ...guardada })
    const servidor = {
      temporal: true,
      cambio: pendiente<Response>(),
      renovacion: null as Promise<Response> | null,
      renovaciones: 0,
    }
    const respuestaPut = () => Response.json(crearSesionFalsa().user)
    const renovada = () => {
      servidor.renovaciones += 1
      const n = servidor.renovaciones
      return Response.json({ ...crearSesionFalsa(), access_token: `token-${UID_PRUEBA}-${n}`, refresh_token: `refresco-${UID_PRUEBA}-${n}` })
    }
    real.red.responder = (ruta, llave, metodo) => {
      const tablas: Record<string, unknown[]> = llave.includes(UID_B) ? deB : conRoles
      if (ruta.includes('/auth/v1/user') && metodo === 'PUT') return servidor.cambio.promesa
      if (ruta.includes('grant_type=refresh_token')) return servidor.renovacion ?? renovada()
      if (ruta.includes('/logout')) return new Response(null, { status: 204 })
      if (ruta.includes('/rpc/marcar_contrasena_cambiada')) {
        servidor.temporal = false
        return new Response(null, { status: 204 })
      }
      if (ruta.includes('/rpc/mi_estado_de_acceso')) {
        const enPausa = servidor.temporal && !llave.includes(UID_B)
        return Response.json(respuestaEstado(enPausa ? 'contrasena_temporal' : 'activa').data)
      }
      if (ruta.includes('/rpc/soy_cuenta_de_cliente')) return Response.json(false)
      const tabla = /\/rest\/v1\/(\w+)/.exec(ruta)?.[1]
      return tabla ? Response.json(tablas[tabla] ?? []) : undefined
    }
    const { router } = montarApp(real.cliente)
    const guardadaAhora = () => JSON.parse(localStorage.getItem(CLAVE_SESION) ?? 'null') as Session | null
    const llavesDe = (parte: string) => real.pedidos.filter((x) => x.ruta.includes(parte)).map((x) => x.llave)
    /** Toca «Guardar contraseña» y espera a que la petición salga. */
    const guardar = async () => {
      await cambiarContrasena()
      await waitFor(() => expect(llavesDe('/auth/v1/user')).toHaveLength(1))
    }
    return { ...real, router, servidor, respuestaPut, renovada, guardadaAhora, llavesDe, guardar }
  }
  type App = ReturnType<typeof conServidor>

  async function sigueEnEntrar({ router, guardadaAhora, llavesDe, cliente }: App) {
    await reposo()
    expect(router.state.location.pathname).toBe('/entrar')
    expect(screen.getByRole('heading', { name: 'Entrar a MurlotApp' })).toBeVisible()
    expect(guardadaAhora()).toBeNull()
    expect((await cliente.auth.getSession()).data.session).toBeNull()
    expect(llavesDe('marcar_contrasena_cambiada')).toEqual([])
    await cliente.auth.dispose()
  }

  it('si la respuesta llega con el cierre todavía pendiente, la app no se vuelve a abrir', async () => {
    const app = conServidor()
    await app.guardar()
    const cierre = pendiente<Response>()
    app.red.cierre = cierre.promesa
    await salirDeLaApp(app.router)
    await app.servidor.cambio.resolver(app.respuestaPut())
    await reposo()
    expect(app.guardadaAhora()).toBeNull()
    await cierre.resolver(new Response(null, { status: 204 }))
    await sigueEnEntrar(app)
  })

  it('tampoco si llega cuando ya terminó de salir', async () => {
    const app = conServidor()
    await app.guardar()
    await salirDeLaApp(app.router)
    await reposo()
    await app.servidor.cambio.resolver(app.respuestaPut())
    await sigueEnEntrar(app)
  })

  it('con otra persona dentro, su sesión y su pantalla siguen y nada se pide con su cuenta', async () => {
    const app = conServidor()
    await app.guardar()
    await salirDeLaApp(app.router)
    await app.entrar(UID_B)
    await enHoy()
    await app.servidor.cambio.resolver(app.respuestaPut())
    await reposo()
    await enHoy()
    expect(app.guardadaAhora()).toMatchObject({ refresh_token: `refresco-${UID_B}`, user: { id: UID_B } })
    // Lo que supabase-js usa de aquí en adelante también es de ella.
    expect((await app.cliente.auth.getSession()).data.session?.access_token).toBe(`token-${UID_B}`)
    expect(app.llavesDe('marcar_contrasena_cambiada')).toEqual([])
    expect(app.llavesDe('grant_type=refresh_token')).toEqual([])
    await app.cliente.auth.dispose()
  })

  it('si la misma persona ya entró otra vez, se queda su sesión nueva', async () => {
    const app = conServidor()
    await app.guardar()
    await salirDeLaApp(app.router)
    // Que no se renueve sola: se compara la sesión con la que volvió a entrar.
    app.servidor.renovacion = new Promise(() => undefined)
    await app.entrar(UID_PRUEBA, '-otra')
    await reposo()
    await app.servidor.cambio.resolver(app.respuestaPut())
    await reposo()
    expect(app.guardadaAhora()?.refresh_token).toBe(`refresco-${UID_PRUEBA}-otra`)
    // La marca, si se pide, va con su sesión de ahora y no con la que cerró.
    expect(app.llavesDe('marcar_contrasena_cambiada').filter((l) => l !== `Bearer token-${UID_PRUEBA}-otra`)).toEqual([])
    await app.cliente.auth.dispose()
  })

  it('si sale mientras se marca el cambio, no se renueva la sesión de quien entra', async () => {
    const app = conServidor()
    const marca = pendiente<Response>()
    const responder = app.red.responder!
    app.red.responder = (ruta, llave, metodo) => (ruta.includes('marcar_contrasena_cambiada') ? marca.promesa : responder(ruta, llave, metodo))
    await app.guardar()
    await app.servidor.cambio.resolver(app.respuestaPut())
    await waitFor(() => expect(app.llavesDe('marcar_contrasena_cambiada')).toHaveLength(1))
    await salirDeLaApp(app.router)
    await app.entrar(UID_B)
    await enHoy()
    await marca.resolver(new Response(null, { status: 204 }))
    await reposo()
    expect(app.llavesDe('grant_type=refresh_token')).toEqual([])
    expect(app.guardadaAhora()?.refresh_token).toBe(`refresco-${UID_B}`)
    await app.cliente.auth.dispose()
  })

  it('si el token se renovó mientras se guardaba, el cambio termina con el token nuevo', async () => {
    const app = conServidor()
    await app.guardar()
    await act(async () => void (await app.cliente.auth.refreshSession()))
    expect(app.guardadaAhora()?.refresh_token).toBe(`refresco-${UID_PRUEBA}-1`)
    await app.servidor.cambio.resolver(app.respuestaPut())
    await enHoy()
    expect(app.llavesDe('marcar_contrasena_cambiada')).toEqual([`Bearer token-${UID_PRUEBA}-1`])
    expect(app.guardadaAhora()?.refresh_token).toBe(`refresco-${UID_PRUEBA}-2`)
    await app.cliente.auth.dispose()
  })

  it('si sale mientras el token se renueva para guardar, la contraseña de quien entra no se toca', async () => {
    const app = conServidor()
    await screen.findByLabelText('Escríbela otra vez')
    // Al token le queda un minuto: supabase-js lo renueva antes de guardar.
    localStorage.setItem(CLAVE_SESION, JSON.stringify({ ...app.guardadaAhora(), expires_at: Math.floor(Date.now() / 1000) + 60 }))
    const renovacion = pendiente<Response>()
    app.servidor.renovacion = renovacion.promesa
    await cambiarContrasena()
    await waitFor(() => expect(app.llavesDe('grant_type=refresh_token')).toHaveLength(1))
    await salirDeLaApp(app.router)
    await app.entrar(UID_B)
    await enHoy()
    await renovacion.resolver(app.renovada())
    await reposo()
    expect(app.llavesDe('/auth/v1/user')).toEqual([])
    expect(app.llavesDe('marcar_contrasena_cambiada')).toEqual([])
    expect(app.guardadaAhora()?.user.id).toBe(UID_B)
    await app.cliente.auth.dispose()
  })

  it.each([
    ['Salir', 'contrasena_temporal', '/salir'],
    ['Volver', 'activa', '/centros/hoy'],
  ])('«%s» no responde mientras se guarda, y vuelve a responder si tarda', async (nombre, estadoAcceso, destino) => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const { cliente, router } = montar({ estadoAcceso })
      await act(() => router.navigate('/cambiar-contrasena'))
      cliente.auth.updateUser.mockReturnValueOnce(new Promise(() => undefined))
      const enlace = await screen.findByRole('link', { name: nombre })
      expect(enlace).not.toHaveAttribute('aria-disabled')
      const usuario = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) })
      await usuario.type(screen.getByLabelText('Contraseña nueva'), 'una-clave-nueva-larga')
      await usuario.type(screen.getByLabelText('Escríbela otra vez'), 'una-clave-nueva-larga')
      await usuario.click(screen.getByRole('button', { name: 'Guardar contraseña' }))
      expect(enlace).toHaveAttribute('aria-disabled', 'true')
      await usuario.click(enlace)
      expect(router.state.location.pathname).toBe('/cambiar-contrasena')
      await act(async () => void (await vi.advanceTimersByTimeAsync(8000)))
      expect(screen.getByText(/^Está tardando/).closest('[role="status"]')).not.toBeNull()
      expect(enlace).not.toHaveAttribute('aria-disabled')
      await usuario.click(enlace)
      await waitFor(() => expect(router.state.location.pathname).toBe(destino))
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('revisarAcceso', () => {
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

  it('en pausa conserva los roles en memoria aunque se haya borrado la copia del celular', async () => {
    const { control, revisar, ultimo } = await montarSonda()
    localStorage.clear()
    control.estadoAcceso = 'contrasena_temporal'
    control.tablas = {}
    await revisar()
    expect(ultimo()).toMatchObject({ destinoAcceso: '/cambiar-contrasena', roles: ['campo'], persona: { nombre: 'Ana Prueba' } })
  })

  it('en pausa y sin copia se conoce a la persona, sin roles', async () => {
    const { ultimo } = await montarSonda({ estadoAcceso: 'contrasena_temporal' })
    expect(ultimo()).toMatchObject({ persona: { nombre: 'Ana Prueba' }, roles: [], centros: [], errorPerfil: false })
  })

  it('sin señal, una copia sin roles vigentes no abre el paso a quien tiene la marca de temporal', async () => {
    const vencida = { ...perfilBueno, membresias: [{ ...membresia('campo', VERANDA), hasta: '2020-12-31' }] }
    const { ultimo } = await montarSonda({ perfilGuardado: vencida, sesion: crearSesionFalsa({ mustChangePassword: true }), sinSenal: true })
    expect(ultimo()).toMatchObject({ destinoAcceso: '/cambiar-contrasena', roles: [] })
  })

  it('al volver a la app sin señal no pregunta nada', async () => {
    const { cliente } = await montarSonda()
    cliente.rpc.mockClear()
    cliente.from.mockClear()
    simularSinSenal()
    await volverALaApp()
    await reposo()
    expect(cliente.rpc).not.toHaveBeenCalled()
    expect(cliente.from).not.toHaveBeenCalled()
  })

  it('al cambiar la contraseña primero refresca la sesión y después revisa el acceso', async () => {
    const { cliente, control } = montar({ estadoAcceso: 'contrasena_temporal' })
    const pasos: string[] = []
    control.alMarcar = () => {
      control.estadoAcceso = 'activa'
      const refrescar = cliente.auth.refreshSession.getMockImplementation()!
      cliente.auth.refreshSession.mockImplementationOnce(async () => {
        const r = await refrescar()
        pasos.push('sesión refrescada')
        return r
      })
      cliente.rpc.mockImplementationOnce(async (nombre) => {
        pasos.push(nombre)
        return respuestaEstado('activa')
      })
    }
    await cambiarContrasena()
    await enHoy()
    expect(pasos).toEqual(['sesión refrescada', 'mi_estado_de_acceso'])
  })

  it.each(['/sin-acceso', '/salir', '/entrar', '/cambiar-contrasena'])('el cambio voluntario no ofrece volver a %s', async (desde) => {
    const { router } = montar()
    await enHoy()
    await act(() => router.navigate('/cambiar-contrasena', { state: { desde } }))
    expect(await screen.findByRole('link', { name: 'Volver' })).toHaveAttribute('href', '/centros/hoy')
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
