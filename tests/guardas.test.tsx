import { act, renderHook, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session } from '@supabase/supabase-js'
import { useSesionDePantalla } from '../src/features/acceso/useSesionDePantalla'
import { db, type PayloadCajaLocal } from '../src/lib/offline/db'
import { avisarPausa } from '../src/lib/supabase/estadoAcceso'
import { PREFIJO_PERFIL } from '../src/lib/supabase/sesion'
import type { EstadoSesion } from '../src/lib/supabase/sesionContexto'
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
    expect(await screen.findByRole('heading', { name: 'Entrar a MurlotApp' })).toBeInTheDocument()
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
    expect(await screen.findByRole('link', { name: 'Hoy', current: 'page' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/centros/hoy')
    expect(screen.getByRole('navigation', { name: 'Secciones de Centros' })).toBeInTheDocument()
  })

  it('un rol de red entra a Mando', async () => {
    const { comoSupabase } = crearClienteFalso({
      sesion: crearSesionFalsa(),
      tablas: { membresias: [membresia('direccion')], centros },
    })
    const { router } = montarApp(comoSupabase, '/')
    expect(await screen.findByRole('link', { name: 'Red', current: 'page' })).toBeInTheDocument()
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
    expect(localStorage.getItem(`murlotapp.centroActivo.${UID_PRUEBA}`)).toBe(CENTRO_B)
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
    expect(await screen.findByRole('heading', { name: 'Entrar a MurlotApp' })).toBeInTheDocument()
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
  sesion?: Session | null
  estadoAcceso?: string
  vencida?: boolean
  tablas?: Record<string, unknown[]>
  perfilGuardado?: unknown
  sinFuncion?: boolean
  sinRed?: boolean
  ruta?: string
}

function montar({ sesion = crearSesionFalsa(), estadoAcceso, vencida, tablas = conRoles, perfilGuardado, sinFuncion, sinRed, ruta = '/' }: OpcionesMontar = {}) {
  if (perfilGuardado) localStorage.setItem(PREFIJO_PERFIL + UID_PRUEBA, JSON.stringify(perfilGuardado))
  const falso = crearClienteFalso({ sesion, tablas, estadoAcceso, errorConsultas: sinRed ? ERROR_SIN_SENAL : undefined })
  if (vencida) falso.control.respuestasRpc.mi_estado_de_acceso = respuestaEstado('contrasena_temporal', { contrasena_vencida: true })
  if (sinFuncion) falso.control.respuestasRpc.mi_estado_de_acceso = RESPUESTA_SIN_FUNCION
  const { router, unmount } = montarApp(falso.comoSupabase, ruta)
  let cuenta = 0
  router.subscribe(() => void (cuenta += 1))
  return { ...falso, router, unmount, ruta: () => router.state.location.pathname, navegaciones: () => cuenta, user: userEvent.setup() }
}

const reposo = () => act(async () => void (await new Promise((r) => setTimeout(r, 60))))
const volverALaApp = () => act(async () => void document.dispatchEvent(new Event('visibilitychange')))
const enHoy = async () => expect(await screen.findByRole('link', { name: 'Hoy', current: 'page' })).toBeVisible()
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

  it.each(['desactivada', 'contrasena_temporal'])('en pausa se puede salir (%s)', async (estadoAcceso) => {
    const { cliente, user, ruta } = montar({ estadoAcceso })
    await user.click(await screen.findByRole('link', { name: 'Salir' }))
    await user.click(await screen.findByRole('button', { name: 'Salir' }))
    expect(await screen.findByRole('heading', { name: 'Entrar a MurlotApp' })).toBeVisible()
    expect(ruta()).toBe('/entrar')
    expect(cliente.auth.signOut).toHaveBeenCalled()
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

  it.each([
    ['contrasena_temporal', true, 'Cambie su contraseña'],
    ['contrasena_temporal', null, 'Cambio de contraseña'],
    ['desactivada', true, 'Su cuenta está desactivada'],
    ['desactivada', null, 'Cuenta desactivada'],
  ])('sin roles, el trato lo dice la base (%s, cliente: %s)', async (estadoAcceso, cliente, titulo) => {
    localStorage.clear()
    const falso = crearClienteFalso({ sesion: crearSesionFalsa(), estadoAcceso, tablas: { ...sinRoles, personas: [] } })
    falso.control.respuestasRpc.soy_cuenta_de_cliente = cliente === null ? { data: null, error: ERROR_SIN_SENAL } : { data: cliente, error: null }
    montarApp(falso.comoSupabase, '/')
    expect(await screen.findByRole('heading', { name: titulo })).toBeVisible()
    expect(document.body.textContent).not.toMatch(/\b(tu|tus|tú|toca|elige|puedes)\b/i)
  })

  it.each(['/sin-acceso', '/cambiar-contrasena'])('%s no se recuerda como destino al entrar', async (ruta) => {
    const { comoSupabase, entrarComo } = crearClienteFalso({ tablas: conRoles })
    const { router } = montarApp(comoSupabase, ruta)
    expect(await screen.findByRole('heading', { name: 'Entrar a MurlotApp' })).toBeVisible()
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

  it('dice que lo escrito se guarda o se anota antes de salir de la pantalla', async () => {
    const { control } = await abrirCajaChica()
    expect(screen.queryByText(/guarda o anota/)).toBeNull()
    control.estadoAcceso = 'contrasena_temporal'
    await volverALaApp()
    const detalle = await screen.findByText(
      'Antes de salir de esta pantalla, guarda o anota lo que estás escribiendo. Las capturas guardadas siguen en tu celular.',
    )
    // Todo se anuncia. En la franja fija de arriba solo quedan la línea corta y el botón.
    expect(detalle.closest('[role="status"]')).not.toBeNull()
    expect(detalle.closest('.sticky')).toBeNull()
    const corta = screen.getByText('Contraseña temporal')
    expect(corta.closest('[role="status"]')).not.toBeNull()
    expect(corta.closest('.sticky')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Cambiar contraseña' }).closest('.sticky')).not.toBeNull()
  })

  it('el aviso llena contenedores que ya estaban (así se anuncia) y su botón mide 56 px', async () => {
    const { control } = await abrirCajaChica()
    const antes = screen.getAllByRole('status')
    control.estadoAcceso = 'contrasena_temporal'
    await volverALaApp()
    const boton = await screen.findByRole('button', { name: 'Cambiar contraseña' })
    expect(antes).toContain(screen.getByText('Contraseña temporal').closest('[role="status"]'))
    expect(antes).toContain(screen.getByText(/guarda o anota/).closest('[role="status"]'))
    expect(boton).toHaveClass('min-h-14')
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

describe('Centro en uso', () => {
  const UID_B = '00000000-0000-4000-8000-000000000002'
  const uno = { ...centros[0], activo: true }
  const dos = { ...centros[1], activo: true }
  /** «Centro Prueba Uno» va primero en la lista; la persona empieza solo con «Centro Prueba Dos». */
  const con = (lista: unknown[], ...membresias: unknown[]) => ({ ...conRoles, centros: lista, membresias })
  const soloDos = (rol: string) => con([dos], membresia(rol, CENTRO_B))
  const losDos = (rol: string) => con([uno, dos], membresia(rol, CENTRO_A), membresia(rol, CENTRO_B))

  beforeEach(async () => void (await Promise.all(db.tables.map((t) => t.clear()))))
  afterEach(() => void Reflect.deleteProperty(navigator, 'onLine'))

  function centroEnPantalla() {
    const selector = screen.queryByLabelText<HTMLSelectElement>('Centro')
    return selector ? selector.selectedOptions[0]?.textContent : screen.getByText(/^Centro Prueba/).textContent
  }

  /** Termina el movimiento de Caja chica (el concepto ya está escrito) y devuelve el centro con el que quedó. */
  async function guardarMovimiento(user: ReturnType<typeof userEvent.setup>) {
    // Sin señal, para que el movimiento se quede en el celular y se pueda ver.
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
    await act(async () => void window.dispatchEvent(new Event('offline')))
    await user.click(screen.getByRole('radio', { name: 'Limpieza' }))
    await user.type(screen.getByLabelText('Monto'), '85.50')
    await user.upload(screen.getByLabelText(/Tomar foto/), new File(['imagen'], 'ticket.jpg', { type: 'image/jpeg' }))
    await screen.findByText('Foto guardada en tu celular')
    await user.click(screen.getByRole('button', { name: /Guardar movimiento/ }))
    await waitFor(async () => expect(await db.cola.count()).toBe(1))
    const [envio] = await db.cola.toArray()
    return (envio!.payload as PayloadCajaLocal).movimiento.centro_id
  }

  async function abrirFormularioDeParvada() {
    const app = montar({ ruta: '/centros/parvadas/nueva', tablas: soloDos('responsable_centro') })
    await app.user.type(await screen.findByLabelText('Código'), 'CRE-2027-03')
    const refrescar = async (tablas: Record<string, unknown[]>) => {
      app.control.tablas = tablas
      await volverALaApp()
      await reposo()
    }
    const sigueElFormulario = () => {
      expect(screen.getByLabelText('Código')).toHaveValue('CRE-2027-03')
      expect(centroEnPantalla()).toBe('Centro Prueba Dos')
    }
    return { ...app, refrescar, sigueElFormulario }
  }

  it('otro centro que va antes en la lista no cambia el de Caja chica abierta: el movimiento se guarda en el original', async () => {
    const { control, router, user } = montar({ ruta: '/centros/caja', tablas: soloDos('campo') })
    await user.type(await screen.findByLabelText('Concepto'), 'Escobas (inventado)')
    control.tablas = losDos('campo')
    await volverALaApp()
    expect(await screen.findByLabelText('Centro')).toBeVisible()

    expect(await guardarMovimiento(user)).toBe(CENTRO_B)
    expect(centroEnPantalla()).toBe('Centro Prueba Dos')

    await act(() => router.navigate('/centros/mas'))
    expect(centroEnPantalla()).toBe('Centro Prueba Dos')
  })

  it('tampoco borra lo escrito en el formulario de parvada, y la persona puede elegir el otro', async () => {
    const { user, refrescar, sigueElFormulario } = await abrirFormularioDeParvada()
    await refrescar(losDos('responsable_centro'))
    sigueElFormulario()
    await user.selectOptions(screen.getByLabelText('Centro'), 'Centro Prueba Uno')
    expect(centroEnPantalla()).toBe('Centro Prueba Uno')
  })

  it.each([
    ['le quitan el rol en ese centro', con([uno, dos], membresia('responsable_centro', CENTRO_A))],
    ['el centro queda inactivo', { ...losDos('responsable_centro'), centros: [uno, { ...dos, activo: false }] }],
  ])('si %s, sigue hasta la siguiente navegación y entonces pasa a otro', async (_caso, tablas) => {
    const { router, refrescar, sigueElFormulario } = await abrirFormularioDeParvada()
    await refrescar(tablas)
    sigueElFormulario()
    await act(() => router.navigate('/centros/mas'))
    await waitFor(() => expect(centroEnPantalla()).toBe('Centro Prueba Uno'))
    expect(screen.queryByLabelText('Centro')).toBeNull()
  })

  it('si ya no le queda ningún centro, también espera a la siguiente navegación', async () => {
    const { router, ruta, refrescar, sigueElFormulario } = await abrirFormularioDeParvada()
    await refrescar(sinRoles)
    sigueElFormulario()
    await act(() => router.navigate('/centros/hoy'))
    await waitFor(() => expect(ruta()).toBe('/sin-acceso'))
  })

  it('con el centro ya retirado, elegir otro en el selector lo cambia', async () => {
    const { user, refrescar, sigueElFormulario } = await abrirFormularioDeParvada()
    await refrescar(con([uno], membresia('responsable_centro', CENTRO_A)))
    sigueElFormulario()
    await user.selectOptions(screen.getByLabelText('Centro'), 'Centro Prueba Uno')
    await waitFor(() => expect(screen.queryByLabelText('Centro')).toBeNull())
    expect(centroEnPantalla()).toBe('Centro Prueba Uno')
  })

  it('si el centro se va y regresa, sigue siendo el que se usa', async () => {
    const { router, refrescar, sigueElFormulario } = await abrirFormularioDeParvada()
    await refrescar(con([uno], membresia('responsable_centro', CENTRO_A)))
    await refrescar(losDos('responsable_centro'))
    sigueElFormulario()
    await act(() => router.navigate('/centros/mas'))
    expect(centroEnPantalla()).toBe('Centro Prueba Dos')
  })

  it('otra persona en el mismo celular no hereda el centro', async () => {
    const { control, entrarComo } = montar({ tablas: soloDos('campo') })
    await enHoy()
    expect(centroEnPantalla()).toBe('Centro Prueba Dos')
    control.tablas = con([uno, dos], membresia('campo', CENTRO_A, UID_B), membresia('campo', CENTRO_B, UID_B))
    await act(async () => entrarComo(crearSesionFalsa({ uid: UID_B })))
    await screen.findByLabelText('Centro')
    expect(centroEnPantalla()).toBe('Centro Prueba Uno')
  })
  it('el centro en uso es de cada persona aunque el cambio llegue de un dibujo a otro', () => {
    const de = (uid: string, lista: (typeof uno)[]) =>
      ({ sesion: crearSesionFalsa({ uid }), centrosDeTrabajo: lista, centroActivo: lista[0], membresias: [], roles: [] }) as unknown as EstadoSesion
    const { result, rerender } = renderHook(({ sesion }) => useSesionDePantalla(sesion, '/centros/hoy'), {
      initialProps: { sesion: de(UID_PRUEBA, [dos]) },
    })
    expect(result.current.centroActivo).toBe(dos)
    rerender({ sesion: de(UID_B, [uno, dos]) })
    expect(result.current.centroActivo).toBe(uno)
    // Tampoco conserva uno que ya no está en su lista.
    rerender({ sesion: de(UID_PRUEBA, [dos]) })
    rerender({ sesion: de(UID_B, [uno]) })
    expect(result.current.centroActivo).toBe(uno)
  })

  it('al llegar a Caja chica desde Hoy, un centro retirado conserva lo escrito y el movimiento queda en él', async () => {
    const { control, router, user } = montar({ ruta: '/centros/hoy', tablas: soloDos('campo') })
    await enHoy()
    await act(() => router.navigate('/centros/caja'))
    await user.type(await screen.findByLabelText('Concepto'), 'Escobas (inventado)')
    control.tablas = con([uno], membresia('campo', CENTRO_A))
    await volverALaApp()
    await reposo()
    expect(screen.getByLabelText('Concepto')).toHaveValue('Escobas (inventado)')
    expect(centroEnPantalla()).toBe('Centro Prueba Dos')
    expect(await guardarMovimiento(user)).toBe(CENTRO_B)
  })

  it('elegir otra vez el centro retirado no cambia nada', async () => {
    const { user, refrescar, sigueElFormulario } = await abrirFormularioDeParvada()
    await refrescar(con([uno], membresia('responsable_centro', CENTRO_A)))
    await user.selectOptions(screen.getByLabelText('Centro'), 'Centro Prueba Dos')
    await reposo()
    sigueElFormulario()
    expect(localStorage.getItem(`murlotapp.centroActivo.${UID_PRUEBA}`)).toBeNull()
  })

  describe('centro retirado', () => {
    const de = (lista: (typeof uno)[], ...membresias: ReturnType<typeof membresia>[]) =>
      ({ sesion: SESION, centrosDeTrabajo: lista, centroActivo: lista[0] ?? null, membresias, roles: membresias.map((m) => m.rol) }) as unknown as EstadoSesion
    const SESION = crearSesionFalsa()
    const usar = (sesion: EstadoSesion, ruta: string | null) =>
      renderHook((p: { sesion: EstadoSesion; ruta: string | null }) => useSesionDePantalla(p.sesion, p.ruta), { initialProps: { sesion, ruta } })

    it('solo conserva los roles de ese centro', () => {
      const { result, rerender } = usar(
        de([dos], membresia('campo', CENTRO_B), membresia('responsable_centro', CENTRO_A), membresia('direccion')),
        '/centros/caja',
      )
      rerender({ sesion: de([], membresia('administracion')), ruta: '/centros/caja' })
      expect(result.current.centroActivo).toBe(dos)
      expect(result.current.roles).toEqual(['administracion', 'campo'])
      expect(result.current.membresias.map((m) => m.rol)).toEqual(['administracion', 'campo'])
    })

    it('se suelta al pasar a Mando, y ahí no se conserva', () => {
      const { result, rerender } = usar(de([dos], membresia('campo', CENTRO_B)), '/centros/caja')
      const sinDos = de([uno], membresia('campo', CENTRO_A))
      rerender({ sesion: sinDos, ruta: '/centros/caja' })
      expect(result.current.centroActivo).toBe(dos)
      rerender({ sesion: sinDos, ruta: null })
      expect(result.current.centroActivo).toBe(uno)

      const enMando = usar(de([dos], membresia('campo', CENTRO_B)), null)
      enMando.rerender({ sesion: sinDos, ruta: null })
      expect(enMando.result.current.centroActivo).toBe(uno)
    })
  })

  describe('elegido por cada persona', () => {
    const deBeto = {
      personas: [{ id: UID_B, nombre: 'Beto Prueba', activa: true }],
      centros: [uno, dos],
      membresias: [membresia('campo', CENTRO_A, UID_B), membresia('campo', CENTRO_B, UID_B)],
    }

    it('lo que elige una persona no cambia el centro de la siguiente ni el de su movimiento', async () => {
      const { control, router, user, entrarComo } = montar({ sesion: crearSesionFalsa({ uid: UID_B }), tablas: deBeto })
      const cambiarA = async (uid: string, tablas: Record<string, unknown[]>) => {
        await act(() => router.navigate('/salir'))
        await user.click(await screen.findByRole('button', { name: 'Salir' }))
        await screen.findByRole('heading', { name: 'Entrar a MurlotApp' })
        control.tablas = tablas
        await act(async () => entrarComo(crearSesionFalsa({ uid })))
        await enHoy()
      }
      await enHoy()
      expect(centroEnPantalla()).toBe('Centro Prueba Uno')

      await cambiarA(UID_PRUEBA, losDos('campo'))
      await user.selectOptions(screen.getByLabelText('Centro'), 'Centro Prueba Dos')
      expect(centroEnPantalla()).toBe('Centro Prueba Dos')

      await cambiarA(UID_B, deBeto)
      expect(centroEnPantalla()).toBe('Centro Prueba Uno')

      // A cada quien se le recuerda el suyo.
      await cambiarA(UID_PRUEBA, losDos('campo'))
      expect(centroEnPantalla()).toBe('Centro Prueba Dos')

      await cambiarA(UID_B, deBeto)
      await act(() => router.navigate('/centros/caja'))
      await user.type(await screen.findByLabelText('Concepto'), 'Escobas (inventado)')
      expect(await guardarMovimiento(user)).toBe(CENTRO_A)
    })

    it('al abrir la app usa el que esa persona eligió', async () => {
      localStorage.setItem(`murlotapp.centroActivo.${UID_PRUEBA}`, CENTRO_B)
      montar({ tablas: losDos('campo') })
      await enHoy()
      expect(centroEnPantalla()).toBe('Centro Prueba Dos')
    })

    describe('lo que se eligió antes de actualizar la app (llave sin persona)', () => {
      const ANTERIOR = 'murlotapp.centroActivo'
      const propia = (uid = UID_PRUEBA) => localStorage.getItem(`${ANTERIOR}.${uid}`)
      const anterior = () => localStorage.getItem(ANTERIOR)
      beforeEach(() => localStorage.setItem(ANTERIOR, CENTRO_B))

      it('pasa a la persona que tenía la sesión, y su movimiento queda en ese centro también al volver a abrir', async () => {
        const primera = montar({ tablas: losDos('campo') })
        await enHoy()
        expect(centroEnPantalla()).toBe('Centro Prueba Dos')
        expect(propia()).toBe(CENTRO_B)
        expect(anterior()).toBeNull()
        primera.unmount()

        const { user } = montar({ ruta: '/centros/caja', tablas: losDos('campo') })
        await user.type(await screen.findByLabelText('Concepto'), 'Escobas (inventado)')
        expect(await guardarMovimiento(user)).toBe(CENTRO_B)
      })

      it('si nadie tenía la sesión, se borra y quien entra no la hereda', async () => {
        const { entrarComo } = montar({ sesion: null, tablas: losDos('campo') })
        await screen.findByRole('heading', { name: 'Entrar a MurlotApp' })
        expect(anterior()).toBeNull()
        await act(async () => entrarComo(crearSesionFalsa()))
        await enHoy()
        expect(centroEnPantalla()).toBe('Centro Prueba Uno')
        expect(propia()).toBeNull()
      })

      it('no cambia la elección propia', async () => {
        localStorage.setItem(`${ANTERIOR}.${UID_PRUEBA}`, CENTRO_A)
        montar({ tablas: losDos('campo') })
        await enHoy()
        expect(centroEnPantalla()).toBe('Centro Prueba Uno')
        expect(propia()).toBe(CENTRO_A)
        expect(anterior()).toBeNull()
      })

      it('si ese centro ya no es suyo, se borra', async () => {
        montar({ tablas: con([uno], membresia('campo', CENTRO_A)) })
        await enHoy()
        expect(centroEnPantalla()).toBe('Centro Prueba Uno')
        expect(propia()).toBeNull()
        expect(anterior()).toBeNull()
      })

      it('si el perfil no carga, espera a que cargue', async () => {
        const { control, user } = montar({ tablas: losDos('campo'), sinRed: true })
        const reintentar = await screen.findByRole('button', { name: 'Reintentar' })
        expect(anterior()).toBe(CENTRO_B)
        control.errorConsultas = null
        await user.click(reintentar)
        await enHoy()
        expect(centroEnPantalla()).toBe('Centro Prueba Dos')
        expect(propia()).toBe(CENTRO_B)
        expect(anterior()).toBeNull()
      })

      it('con la copia del celular sirve igual, y si la copia no trae ese centro no se pierde', async () => {
        const copia = (t: ReturnType<typeof losDos>) => ({ persona: conRoles.personas[0], membresias: t.membresias, centros: t.centros })
        const primera = montar({ perfilGuardado: copia(con([uno], membresia('campo', CENTRO_A))), sinRed: true })
        await enHoy()
        expect(propia()).toBeNull()
        expect(anterior()).toBe(CENTRO_B)
        primera.unmount()

        montar({ perfilGuardado: copia(losDos('campo')), sinRed: true })
        await enHoy()
        expect(centroEnPantalla()).toBe('Centro Prueba Dos')
        expect(propia()).toBe(CENTRO_B)
        expect(anterior()).toBeNull()
      })

      it('con la cuenta en pausa no se pierde', async () => {
        const { control } = montar({ estadoAcceso: 'desactivada', tablas: sinRoles })
        await revisarOtraVez()
        expect(anterior()).toBe(CENTRO_B)
        control.estadoAcceso = 'activa'
        control.tablas = losDos('campo')
        await volverALaApp()
        await enHoy()
        expect(centroEnPantalla()).toBe('Centro Prueba Dos')
      })

      it('si antes de resolverse entra otra persona, no la hereda', async () => {
        const { control, router, user, entrarComo } = montar({ tablas: losDos('campo'), sinRed: true })
        await screen.findByRole('button', { name: 'Reintentar' })
        await act(() => router.navigate('/salir'))
        await user.click(await screen.findByRole('button', { name: 'Salir' }))
        await screen.findByRole('heading', { name: 'Entrar a MurlotApp' })
        control.errorConsultas = null
        control.tablas = deBeto
        await act(async () => entrarComo(crearSesionFalsa({ uid: UID_B })))
        await enHoy()
        expect(centroEnPantalla()).toBe('Centro Prueba Uno')
        expect(propia(UID_B)).toBeNull()
        expect(anterior()).toBeNull()
      })
    })
  })
})
