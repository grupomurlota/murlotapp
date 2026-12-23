import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session } from '@supabase/supabase-js'
import { avisarPausa } from '../src/lib/supabase/estadoAcceso'
import { PREFIJO_PERFIL } from '../src/lib/supabase/sesion'
import { ERROR_SIN_SENAL, RESPUESTA_SIN_FUNCION, UID_PRUEBA, crearClienteFalso, crearSesionFalsa, membresia, respuestaEstado } from './apoyo/clienteFalso'
import { montarApp } from './apoyo/montar'

const CENTRO_A = '00000000-0000-4000-8000-0000000000a1'
const CENTRO_B = '00000000-0000-4000-8000-0000000000b2'
const centros = [
  { id: CENTRO_A, codigo: 'CDMX', nombre: 'Centro Prueba Uno' },
  { id: CENTRO_B, codigo: 'VER', nombre: 'Centro Prueba Dos' },
]

beforeEach(() => localStorage.clear())

describe('Guardas de ruta', () => {
  it('sin sesión lleva a /entrar', async () => {
    const { comoSupabase } = crearClienteFalso()
    const { router } = montarApp(comoSupabase, '/centros/hoy')
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/entrar')
  })

  it('con must_change_password lleva a /cambiar-contrasena', async () => {
    const { comoSupabase } = crearClienteFalso({
      sesion: crearSesionFalsa({ mustChangePassword: true }),
      estadoAcceso: 'contrasena_temporal',
      tablas: { membresias: [membresia('campo', CENTRO_A)], centros: [centros[0]] },
    })
    const { router } = montarApp(comoSupabase, '/centros/hoy')
    expect(await screen.findByRole('heading', { name: 'Cambia tu contraseña' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/cambiar-contrasena')
  })

  it('tras cambiar la contraseña llama a la RPC, refresca la sesión y entra', async () => {
    const { cliente, comoSupabase, control } = crearClienteFalso({
      sesion: crearSesionFalsa({ mustChangePassword: true }),
      estadoAcceso: 'contrasena_temporal',
      tablas: { membresias: [membresia('campo', CENTRO_A)], centros: [centros[0]] },
    })
    control.alMarcar = () => void (control.estadoAcceso = 'activa')
    const { router } = montarApp(comoSupabase, '/cambiar-contrasena')
    const usuario = userEvent.setup()

    await usuario.type(await screen.findByLabelText('Contraseña nueva'), 'corta')
    await usuario.click(screen.getByRole('button', { name: 'Guardar contraseña' }))
    expect(screen.getByText('Usa al menos 10 caracteres.')).toBeInTheDocument()
    expect(cliente.auth.updateUser).not.toHaveBeenCalled()

    await usuario.clear(screen.getByLabelText('Contraseña nueva'))
    await usuario.type(screen.getByLabelText('Contraseña nueva'), 'una-clave-nueva-larga')
    await usuario.type(screen.getByLabelText('Escríbela otra vez'), 'una-clave-nueva-larga')
    await usuario.click(screen.getByRole('button', { name: 'Guardar contraseña' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/centros/hoy'))
    expect(cliente.auth.updateUser).toHaveBeenCalledWith({ password: 'una-clave-nueva-larga' })
    expect(cliente.rpc).toHaveBeenCalledWith('marcar_contrasena_cambiada')
    expect(cliente.auth.refreshSession).toHaveBeenCalled()
  })

  it('personal de campo entra a Centros y no puede abrir Mando', async () => {
    const { comoSupabase } = crearClienteFalso({
      sesion: crearSesionFalsa(),
      tablas: { membresias: [membresia('campo', CENTRO_A)], centros: [centros[0]] },
    })
    const { router } = montarApp(comoSupabase, '/mando/red')
    expect(await screen.findByRole('heading', { name: 'Hoy', level: 1 })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/centros/hoy')
    expect(screen.getByRole('navigation', { name: 'Secciones de Centros' })).toBeInTheDocument()
  })

  it('un rol de red entra a Mando', async () => {
    const { comoSupabase } = crearClienteFalso({
      sesion: crearSesionFalsa(),
      tablas: { membresias: [membresia('direccion')], centros },
    })
    const { router } = montarApp(comoSupabase, '/')
    expect(await screen.findByRole('heading', { name: 'Red', level: 1 })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/mando/red')
  })

  it('una membresía vencida no da acceso', async () => {
    const { comoSupabase } = crearClienteFalso({
      sesion: crearSesionFalsa(),
      tablas: { membresias: [{ ...membresia('direccion'), hasta: '2020-12-31' }] },
    })
    const { router } = montarApp(comoSupabase, '/mando/red')
    expect(await screen.findByRole('heading', { name: 'Tu cuenta aún no está lista' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/sin-acceso')
  })

  it('con más de un centro muestra el selector y recuerda la elección', async () => {
    const { comoSupabase } = crearClienteFalso({
      sesion: crearSesionFalsa(),
      tablas: { membresias: [membresia('responsable_centro', CENTRO_A), membresia('campo', CENTRO_B)], centros },
    })
    montarApp(comoSupabase, '/centros/hoy')
    const usuario = userEvent.setup()
    const selector = await screen.findByLabelText('Centro')
    await usuario.selectOptions(selector, 'Centro Prueba Dos')
    expect(localStorage.getItem('murlotapp.centroActivo')).toBe(CENTRO_B)
  })

  it('Salir cierra la sesión y regresa a Entrar', async () => {
    const { cliente, comoSupabase } = crearClienteFalso({
      sesion: crearSesionFalsa(),
      tablas: { membresias: [membresia('campo', CENTRO_A)], centros: [centros[0]] },
    })
    const { router } = montarApp(comoSupabase, '/centros/mas')
    const usuario = userEvent.setup()
    await usuario.click(await screen.findByRole('link', { name: 'Salir' }))
    await usuario.click(await screen.findByRole('button', { name: 'Salir' }))
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeInTheDocument()
    expect(cliente.auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
    expect(router.state.location.pathname).toBe('/entrar')
  })
})

describe('Persona desactivada', () => {
  it('no entra a ningún espacio aunque tenga membresía', async () => {
    const { comoSupabase } = crearClienteFalso({
      sesion: crearSesionFalsa(),
      tablas: {
        personas: [{ id: 'x', nombre: 'Ana Prueba', activa: false }],
        membresias: [membresia('campo', CENTRO_A)],
        centros: [centros[0]],
      },
    })
    const { router } = montarApp(comoSupabase, '/centros/hoy')
    expect(await screen.findByRole('heading', { name: 'Tu cuenta está desactivada' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/sin-acceso')
  })
})

/* Datos INVENTADOS. */
const conRoles = {
  personas: [{ id: UID_PRUEBA, nombre: 'Ana Prueba', activa: true }],
  membresias: [membresia('campo', CENTRO_A)],
  centros: [{ ...centros[0], activo: true }],
}
const sinRoles = { ...conRoles, membresias: [], centros: [] }
const perfilBueno = { persona: conRoles.personas[0], membresias: conRoles.membresias, centros: conRoles.centros }

interface OpcionesMontar {
  sesion?: Session
  estadoAcceso?: string
  vencida?: boolean
  tablas?: Record<string, unknown[]>
  perfilGuardado?: unknown
  sinFuncion?: boolean
  ruta?: string
}

function montar({ sesion = crearSesionFalsa(), estadoAcceso, vencida, tablas = conRoles, perfilGuardado, sinFuncion, ruta = '/' }: OpcionesMontar = {}) {
  if (perfilGuardado) localStorage.setItem(PREFIJO_PERFIL + UID_PRUEBA, JSON.stringify(perfilGuardado))
  const falso = crearClienteFalso({ sesion, tablas, estadoAcceso })
  if (vencida) falso.control.respuestasRpc.mi_estado_de_acceso = respuestaEstado('contrasena_temporal', { contrasena_vencida: true })
  if (sinFuncion) falso.control.respuestasRpc.mi_estado_de_acceso = RESPUESTA_SIN_FUNCION
  const { router } = montarApp(falso.comoSupabase, ruta)
  let cuenta = 0
  router.subscribe(() => void (cuenta += 1))
  return { ...falso, router, ruta: () => router.state.location.pathname, navegaciones: () => cuenta, user: userEvent.setup() }
}

const reposo = () => act(async () => void (await new Promise((r) => setTimeout(r, 60))))
const volverALaApp = () => act(async () => void document.dispatchEvent(new Event('visibilitychange')))
const enHoy = async () => expect(await screen.findByRole('heading', { name: 'Hoy', level: 1 })).toBeVisible()
const revisarOtraVez = () => screen.findByRole('button', { name: 'Revisar otra vez' })

describe('Cuenta en pausa', () => {
  it.each([false, true])('desactivada con marca de temporal termina en /sin-acceso sin dar vueltas (sin la función en la base: %s)', async (sinFuncion) => {
    const { ruta, navegaciones } = montar({
      sesion: crearSesionFalsa({ mustChangePassword: true }),
      estadoAcceso: 'desactivada',
      sinFuncion,
      tablas: { ...conRoles, personas: [{ ...conRoles.personas[0], activa: false }] },
    })
    expect(await screen.findByText('Tu cuenta está desactivada')).toBeVisible()
    await reposo()
    expect(ruta()).toBe('/sin-acceso')
    expect(navegaciones()).toBeLessThan(4)
  })

  it('un estado que la app no conoce dice que el acceso está en pausa', async () => {
    const { ruta } = montar({ estadoAcceso: 'invitada' })
    expect(await screen.findByRole('heading', { name: 'Tu acceso está en pausa' })).toBeVisible()
    expect(ruta()).toBe('/sin-acceso')
  })

  it('al reactivarse sale sola de /sin-acceso', async () => {
    const { control, user } = montar({ estadoAcceso: 'desactivada' })
    const boton = await revisarOtraVez()
    control.estadoAcceso = 'activa'
    await user.click(boton)
    await enHoy()
  })

  it('también sale al volver a la app', async () => {
    const { control } = montar({ estadoAcceso: 'desactivada' })
    await revisarOtraVez()
    control.estadoAcceso = 'activa'
    await volverALaApp()
    await enHoy()
  })

  it('si la revisión falla por la red, la pausa que ya se conocía sigue y lo dice', async () => {
    const { control, user, ruta } = montar({ estadoAcceso: 'desactivada', perfilGuardado: perfilBueno })
    const boton = await revisarOtraVez()
    control.errorConsultas = ERROR_SIN_SENAL
    await user.click(boton)
    await reposo()
    expect(ruta()).toBe('/sin-acceso')
    expect(screen.getByRole('status')).toHaveTextContent(/Todavía no puedes entrar/)
  })

  it('una persona activa sin rol entra cuando se lo dan y toca «Revisar otra vez»', async () => {
    const { control, user } = montar({ estadoAcceso: 'activa', tablas: sinRoles })
    const boton = await revisarOtraVez()
    control.tablas = conRoles
    await user.click(boton)
    await enHoy()
  })

  it('con la temporal vencida pide otra y no muestra el formulario', async () => {
    montar({ vencida: true })
    expect(await screen.findByText(/Pide otra temporal a quien administra la app/)).toBeVisible()
    expect(screen.queryByLabelText('Contraseña nueva')).toBeNull()
    expect(screen.getByRole('link', { name: 'Salir' })).toBeVisible()
  })

  it('si la base dice que la temporal ya venció al guardar (MU002), muestra el mismo aviso', async () => {
    const { control, user } = montar({ estadoAcceso: 'contrasena_temporal' })
    control.respuestasRpc.marcar_contrasena_cambiada = { data: null, error: { code: 'MU002', message: 'venció' } }
    await user.type(await screen.findByLabelText('Contraseña nueva'), 'una-clave-nueva-larga')
    await user.type(screen.getByLabelText('Escríbela otra vez'), 'una-clave-nueva-larga')
    await user.click(screen.getByRole('button', { name: 'Guardar contraseña' }))
    expect(await screen.findByText(/Pide otra temporal a quien administra la app/)).toBeVisible()
    expect(screen.queryByLabelText('Contraseña nueva')).toBeNull()
  })

  it.each(['/sin-acceso', '/cambiar-contrasena'])('%s no se recuerda como destino al entrar', async (ruta) => {
    const { comoSupabase, entrarComo } = crearClienteFalso({ tablas: conRoles })
    const { router } = montarApp(comoSupabase, ruta)
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeVisible()
    expect(router.state.location.state).toBeNull()
    // Aunque llegue como destino, no se acepta.
    await act(() => router.navigate('/entrar', { state: { desde: ruta } }))
    await act(async () => entrarComo(crearSesionFalsa()))
    await enHoy()
  })
})

describe('Pausa con Centros abierto', () => {
  async function abrirCajaChica() {
    const app = montar({ ruta: '/centros/caja' })
    await app.user.type(await screen.findByLabelText(/Concepto/), 'Bolsas')
    return app
  }

  it('muestra un aviso y no quita lo escrito', async () => {
    const { control, ruta } = await abrirCajaChica()
    control.estadoAcceso = 'contrasena_temporal'
    control.tablas = {}
    await volverALaApp()
    expect(await screen.findByRole('button', { name: 'Cambiar contraseña' })).toBeVisible()
    expect(screen.getByLabelText(/Concepto/)).toHaveValue('Bolsas')
    expect(ruta()).toBe('/centros/caja')
  })

  it('también cuando la pausa la detecta otra parte de la app', async () => {
    const { control } = await abrirCajaChica()
    control.estadoAcceso = 'desactivada'
    await act(async () => avisarPausa())
    expect(await screen.findByRole('button', { name: 'Ver mi acceso' })).toBeVisible()
    expect(screen.getByLabelText(/Concepto/)).toHaveValue('Bolsas')
  })

  it('revisar con la cuenta activa no quita lo escrito, y al terminar la pausa el aviso se va', async () => {
    const { control } = await abrirCajaChica()
    await volverALaApp()
    await reposo()
    expect(screen.getByLabelText(/Concepto/)).toHaveValue('Bolsas')
    control.estadoAcceso = 'contrasena_temporal'
    await volverALaApp()
    await screen.findByRole('button', { name: 'Cambiar contraseña' })
    control.estadoAcceso = 'activa'
    await volverALaApp()
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Cambiar contraseña' })).toBeNull())
    expect(screen.getByLabelText(/Concepto/)).toHaveValue('Bolsas')
  })

  it('la siguiente navegación sí lleva a la pantalla de acceso, y volver atrás no la salta', async () => {
    const { control, router, ruta } = await abrirCajaChica()
    control.estadoAcceso = 'desactivada'
    await volverALaApp()
    await screen.findByRole('button', { name: 'Ver mi acceso' })
    await act(() => router.navigate('/centros/hoy'))
    await waitFor(() => expect(ruta()).toBe('/sin-acceso'))
    await act(() => router.navigate(-1))
    await reposo()
    expect(ruta()).toBe('/sin-acceso')
  })

  it('el botón lleva al cambio de contraseña y al terminar regresa a donde estaba', async () => {
    const { control, user, ruta } = await abrirCajaChica()
    control.estadoAcceso = 'contrasena_temporal'
    control.alMarcar = () => void (control.estadoAcceso = 'activa')
    await volverALaApp()
    await user.click(await screen.findByRole('button', { name: 'Cambiar contraseña' }))
    await user.type(await screen.findByLabelText('Contraseña nueva'), 'una-clave-nueva-larga')
    await user.type(screen.getByLabelText('Escríbela otra vez'), 'una-clave-nueva-larga')
    await user.click(screen.getByRole('button', { name: 'Guardar contraseña' }))
    await waitFor(() => expect(ruta()).toBe('/centros/caja'))
  })
})
