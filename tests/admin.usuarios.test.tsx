import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FunctionsFetchError, FunctionsHttpError, FunctionsRelayError, type SupabaseClient } from '@supabase/supabase-js'
import { vi } from 'vitest'
import { SeccionUsuarios } from '../src/features/admin/SeccionUsuarios'
import { ETIQUETAS_ROL } from '../src/lib/supabase/roles'
import { UID_PRUEBA, crearClienteFalso, crearSesionFalsa, membresia } from './apoyo/clienteFalso'
import { montarApp } from './apoyo/montar'

/** Datos inventados para pruebas (nunca centros ni personas reales). */
const ANA = '00000000-0000-4000-8000-0000000000a1'
const LUCIA = '00000000-0000-4000-8000-0000000000a2'
const CLIENTE = '00000000-0000-4000-8000-0000000000a3'
const SIN_ROL = '00000000-0000-4000-8000-0000000000a4'
const VERANDA = '00000000-0000-4000-8000-0000000000c1'
const INACTIVO = '00000000-0000-4000-8000-0000000000c2'
const ORGANIZACION = '00000000-0000-4000-8000-0000000000b1'

const campoVer = { rol: 'campo', centro_id: VERANDA }
const logisticaInactivo = { rol: 'logistica', centro_id: INACTIVO }
const mvzRed = { rol: 'mvz', centro_id: null }

const CAMBIARON = 'Los roles de esta persona cambiaron. Actualiza la lista y vuelve a intentarlo.'
/** Cuando la respuesta se pierde: qué se le dice a quien administra, según lo que pidió. */
const PERDIDA = {
  restablecer: 'No supimos si la contraseña cambió. La anterior puede ya no servir: vuelve a tocar «Nueva contraseña temporal» cuando tengas señal.',
  crear: 'Quizá la cuenta sí se creó: búscala en la lista antes de repetir.',
  membresias: 'No supimos si los roles se guardaron. Revísalos en la lista cuando tengas señal antes de repetir.',
  desactivar: 'No supimos si la cuenta se desactivó. Revísala en la lista cuando tengas señal antes de repetir.',
  reactivar: 'No supimos si la cuenta se reactivó. Revísala en la lista cuando tengas señal antes de repetir.',
}
const SOLO_DIRECCION = 'Solo Dirección que administra cuentas puede cambiar esta cuenta.'

const fila_ = (persona_id: string, rol: string, centro_id: string | null, extra: Record<string, unknown> = {}) => ({
  persona_id,
  rol,
  centro_id,
  organizacion_id: null,
  hasta: null,
  ...extra,
})

const persona = (id: string, nombre: string, usuario: string) => ({ id, nombre, correo: `${usuario}@ejemplo.test`, activa: true })

function crearCliente(extra: ReturnType<typeof fila_>[] = []) {
  const tablas: Record<string, unknown[]> = {
    personas: [persona(ANA, 'Ana Prueba', 'ana'), persona(LUCIA, 'Lucía Prueba', 'lucia'), persona(UID_PRUEBA, 'Yo Prueba', 'yo')],
    membresias: [
      fila_(ANA, 'campo', VERANDA),
      fila_(ANA, 'logistica', INACTIVO),
      fila_(ANA, 'cliente_usuario', null, { organizacion_id: ORGANIZACION }),
      fila_(ANA, 'compras', null, { hasta: '2026-01-31' }),
      // Un rol reservado que empieza después también cuenta.
      fila_(LUCIA, 'administracion', null, { desde: '2099-01-01' }),
      fila_(UID_PRUEBA, 'admin_app', null),
      ...extra,
    ],
    centros: [
      { id: VERANDA, nombre: 'Veranda', activo: true },
      { id: INACTIVO, nombre: 'Centro Viejo', activo: false },
    ],
  }
  const control = { fallaCargas: false, retener: false }
  /** Cargas retenidas: cada una contesta lo que había cuando se pidió, al llamar su función. */
  const retenidas: (() => void)[] = []
  const columnasPedidas: Record<string, string[]> = {}
  const from = vi.fn((tabla: string) => {
    let columnas: string[] = []
    // Como la base: solo devuelve las columnas pedidas.
    const filas = () => (tablas[tabla] ?? []).map((f) => Object.fromEntries(Object.entries(f as object).filter(([k]) => columnas.includes(k))))
    const consulta = {
      select: (texto: string) => {
        columnas = texto.split(',').map((c) => c.trim())
        columnasPedidas[tabla] = columnas
        return consulta
      },
      order: () => consulta,
      then: (alResolver: (r: unknown) => unknown) => {
        const respuesta = control.fallaCargas ? { data: null, error: { message: 'Failed to fetch' } } : { data: filas(), error: null }
        const lista = control.retener ? new Promise<void>((seguir) => retenidas.push(seguir)) : Promise.resolve()
        return lista.then(() => respuesta).then(alResolver)
      },
    }
    return consulta
  })
  const invoke = vi.fn(async (_nombre: string, _opciones: { body: Record<string, unknown> }) => ({
    data: {} as unknown,
    error: null as unknown,
  }))
  const cliente = { from, functions: { invoke } } as unknown as SupabaseClient
  return {
    cliente,
    invoke,
    tablas,
    control,
    columnasPedidas,
    /** Deja pasar la carga retenida número `n` (0 = la primera); cada carga son tres consultas. */
    soltarCarga: (n: number) => act(async () => retenidas.slice(n * 3, n * 3 + 3).forEach((seguir) => seguir())),
    /** La siguiente llamada falla con ese estado cuando se llame la función que regresa. */
    fallarDespues(status: number, mensaje: string, antes = () => {}) {
      let responder!: () => void
      invoke.mockImplementationOnce(
        () =>
          new Promise((resolver) => {
            responder = () => {
              antes()
              resolver({ data: null, error: { context: new Response(JSON.stringify({ error: mensaje }), { status }) } })
            }
          }),
      )
      return () => act(async () => responder())
    },
    /** La siguiente llamada no responde hasta llamar a la función que regresa. */
    dejarPendiente() {
      let responder!: () => void
      invoke.mockImplementationOnce(
        () => new Promise((resolver) => (responder = () => resolver({ data: { usuario: 'x', contrasena_temporal: 'Temporal2026ab' }, error: null }))),
      )
      return () => act(async () => responder())
    },
    fallarCon(error: unknown) {
      invoke.mockResolvedValue({ data: null, error })
    },
    responderCon(status: number, mensaje: string) {
      invoke.mockResolvedValue({ data: null, error: { context: new Response(JSON.stringify({ error: mensaje }), { status }) } })
    },
    ultimoCuerpo: () => invoke.mock.lastCall?.[1].body,
    cargasDeMembresias: () => from.mock.calls.filter(([t]) => t === 'membresias').length,
  }
}

async function montar({ puedeReservados = false, extra = [] as ReturnType<typeof fila_>[] } = {}) {
  const falso = crearCliente(extra)
  render(<SeccionUsuarios cliente={falso.cliente} puedeEditar puedeReservados={puedeReservados} miId={UID_PRUEBA} />)
  await screen.findByText('Ana Prueba')
  const user = userEvent.setup()
  await administrar(user, 'Ana Prueba')
  if (puedeReservados) await administrar(user, 'Lucía Prueba')
  return { ...falso, user }
}

const fila = (nombre: string) => screen.getByText(nombre).closest('li')!
const enAna = () => within(fila('Ana Prueba'))
type Usuario = ReturnType<typeof userEvent.setup>

/** Abre o cierra las acciones de una persona. */
const administrar = (user: Usuario, nombre: string) =>
  user.click(within(fila(nombre)).getByRole('button', { name: `Administrar a ${nombre}` }))

/** Los botones que se repiten dicen de quién son. */
const botonRoles = (nombre = 'Ana Prueba') => within(fila(nombre)).getByRole('button', { name: `Cambiar roles de ${nombre}` })
const botonClave = (nombre = 'Ana Prueba') => within(fila(nombre)).getByRole('button', { name: `Nueva contraseña temporal para ${nombre}` })
const botonDesactivar = (nombre = 'Ana Prueba') => within(fila(nombre)).getByRole('button', { name: `Desactivar a ${nombre}` })
const botonReactivar = (nombre = 'Ana Prueba') => within(fila(nombre)).getByRole('button', { name: `Reactivar a ${nombre}` })

async function desactivar(user: Usuario, nombre = 'Ana Prueba') {
  await user.click(botonDesactivar(nombre))
  await user.click(screen.getByRole('button', { name: 'Sí, desactivar' }))
}
async function darOtraClave(user: Usuario, nombre = 'Ana Prueba') {
  await user.click(botonClave(nombre))
  await user.click(screen.getByRole('button', { name: 'Sí, dar otra contraseña' }))
}
const abrirAlta = (user: Usuario) => user.click(screen.getByRole('button', { name: 'Nueva cuenta' }))
/** Ocupado sin deshabilitar: conserva el foco, y un segundo toque no hace nada. */
const estaOcupado = (boton: HTMLElement) => {
  expect(boton).toHaveAttribute('aria-disabled', 'true')
  expect(boton).toHaveAttribute('aria-busy', 'true')
}

async function abrirCambiarRoles(opciones?: Parameters<typeof montar>[0]) {
  const m = await montar(opciones)
  await m.user.click(botonRoles())
  return m
}

async function agregarRol(user: ReturnType<typeof userEvent.setup>, etiqueta: string) {
  await user.click(enAna().getByRole('button', { name: 'Agregar rol' }))
  await user.selectOptions(enAna().getAllByLabelText('Rol').at(-1)!, etiqueta)
}

const guardar = (user: ReturnType<typeof userEvent.setup>) => user.click(enAna().getByRole('button', { name: 'Guardar roles' }))

describe('Administración · Usuarios (RF-ACC-05)', () => {
  it('«Cambiar roles» carga todos y guarda la lista completa con lo que mostró', async () => {
    const { user, ultimoCuerpo } = await abrirCambiarRoles()
    expect(enAna().getAllByLabelText('Rol')).toHaveLength(2)
    expect(enAna().getAllByLabelText('Centro')[1]).toHaveDisplayValue('Centro Viejo (inactivo)')
    await agregarRol(user, ETIQUETAS_ROL.mvz)
    await guardar(user)
    expect(ultimoCuerpo()).toEqual({
      accion: 'membresias',
      persona_id: ANA,
      mostradas: [campoVer, logisticaInactivo],
      membresias: [campoVer, logisticaInactivo, mvzRed],
    })
    expect(enAna().queryByLabelText('Rol')).toBeNull()
    expect(botonRoles()).toHaveFocus()
  })

  it('el texto de la persona muestra todos sus roles sin terminar, también el de cliente', async () => {
    await montar()
    const roles = within(enAna().getByRole('list', { name: 'Roles de Ana Prueba' })).getAllByRole('listitem')
    expect(roles.map((r) => r.textContent)).toEqual(['Personal de campo, Veranda', 'Acopio y logística, Centro Viejo (inactivo)', 'Cliente'])
  })

  it('con letra muy grande el renglón va en una columna: el botón no deja al nombre en una letra', async () => {
    await montar()
    const renglon = fila('Ana Prueba')
    expect(renglon).toHaveClass('@container')
    expect(screen.getByText('Ana Prueba').parentElement).toHaveClass('@max-3xs:grid-cols-1')
    expect(enAna().getByRole('button', { name: 'Administrar a Ana Prueba' }).parentElement).toHaveClass('@max-3xs:col-start-1')
  })

  it('quien solo es cliente no sale en la lista; quien además es del equipo, sí', async () => {
    const falso = crearCliente([
      fila_(LUCIA, 'cliente_admin', null, { organizacion_id: ORGANIZACION }),
      fila_(CLIENTE, 'cliente_admin', null, { organizacion_id: ORGANIZACION }),
      fila_(CLIENTE, 'campo', VERANDA, { hasta: '2026-01-31' }),
    ])
    falso.tablas.personas!.push(persona(CLIENTE, 'Cliente Prueba', 'cliente'), persona(SIN_ROL, 'Sin Rol Prueba', 'sinrol'))
    render(<SeccionUsuarios cliente={falso.cliente} puedeEditar puedeReservados={false} miId={UID_PRUEBA} />)
    await screen.findByText('Lucía Prueba')
    expect(screen.queryByText('Cliente Prueba')).toBeNull()
    expect(screen.getByText('Sin Rol Prueba')).toBeInTheDocument()
    expect(screen.getByText('4 cuentas')).toBeInTheDocument()
    expect(screen.getByText(/Las cuentas de clientes están en Clientes/)).toBeInTheDocument()
  })

  it('quitar un rol conserva los demás', async () => {
    const { user, ultimoCuerpo } = await abrirCambiarRoles()
    await user.click(enAna().getByRole('button', { name: 'Quitar Personal de campo en Veranda' }))
    await guardar(user)
    expect(ultimoCuerpo()).toMatchObject({ mostradas: [campoVer, logisticaInactivo], membresias: [logisticaInactivo] })
  })

  it('un rol con dos periodos se muestra y se envía una vez', async () => {
    const { user, ultimoCuerpo } = await abrirCambiarRoles({ extra: [fila_(ANA, 'campo', VERANDA, { desde: '2099-01-01' })] })
    expect(enAna().getAllByLabelText('Rol')).toHaveLength(2)
    await guardar(user)
    expect(ultimoCuerpo()).toMatchObject({ membresias: [campoVer, logisticaInactivo] })
  })

  it.each([
    ['Elige al menos un rol.', async (user: ReturnType<typeof userEvent.setup>) => {
      await user.click(enAna().getAllByRole('button', { name: /^Quitar/ })[0]!)
      await user.click(enAna().getByRole('button', { name: /^Quitar/ }))
      expect(enAna().getByRole('button', { name: 'Agregar rol' })).toHaveFocus()
    }],
    ['Ese rol necesita un centro.', (user: ReturnType<typeof userEvent.setup>) => agregarRol(user, ETIQUETAS_ROL.formacion)],
    ['Hay un rol repetido.', async (user: ReturnType<typeof userEvent.setup>) => {
      await agregarRol(user, ETIQUETAS_ROL.campo)
      await user.selectOptions(enAna().getAllByLabelText('Centro').at(-1)!, 'Veranda')
    }],
  ])('avisa «%s» y no envía', async (mensaje, preparar) => {
    const { user, invoke } = await abrirCambiarRoles()
    await preparar(user)
    await guardar(user)
    expect(enAna().getByRole('alert')).toHaveTextContent(mensaje)
    expect(invoke).not.toHaveBeenCalled()
  })

  it('si los roles cambiaron (409), avisa, recarga la lista y cierra el editor', async () => {
    const { user, responderCon, cargasDeMembresias } = await abrirCambiarRoles()
    responderCon(409, CAMBIARON)
    await guardar(user)
    const aviso = await screen.findByRole('alert')
    expect(aviso).toHaveTextContent(CAMBIARON)
    expect(aviso.parentElement).toHaveFocus()
    expect(cargasDeMembresias()).toBe(2)
    expect(enAna().queryByLabelText('Rol')).toBeNull()
  })

  it('con otro error el editor se queda abierto', async () => {
    const { user, responderCon, cargasDeMembresias } = await abrirCambiarRoles()
    responderCon(403, 'No puedes hacer ese cambio en esta cuenta.')
    await guardar(user)
    expect(await screen.findByRole('alert')).toHaveTextContent('No puedes hacer ese cambio en esta cuenta.')
    expect(enAna().getAllByLabelText('Rol')).toHaveLength(2)
    expect(cargasDeMembresias()).toBe(1)
  })

  it('si la persona aún tiene contraseña temporal (422), avisa y conserva lo escrito', async () => {
    const PRIMERO = 'Primero debe cambiar su contraseña temporal.'
    const { user, responderCon, cargasDeMembresias } = await abrirCambiarRoles({ puedeReservados: true })
    await agregarRol(user, ETIQUETAS_ROL.direccion)
    responderCon(422, PRIMERO)
    await guardar(user)
    expect(await screen.findByRole('alert')).toHaveTextContent(PRIMERO)
    expect(enAna().getAllByLabelText('Rol')).toHaveLength(3)
    expect(enAna().getAllByLabelText('Rol')[2]).toHaveDisplayValue(ETIQUETAS_ROL.direccion)
    expect(cargasDeMembresias()).toBe(1)
  })

  describe('aviso antes de dar un rol reservado', () => {
    const AVISO = 'Esta persona ya tenía cuenta. Antes de darle este rol, dale tú una contraseña temporal nueva y espera a que la cambie.'

    it.each([ETIQUETAS_ROL.direccion, ETIQUETAS_ROL.administracion, ETIQUETAS_ROL.admin_app])(
      'aparece al elegir %s, se anuncia sin mover el foco y no impide guardar',
      async (etiqueta) => {
        const { user, ultimoCuerpo } = await abrirCambiarRoles({ puedeReservados: true })
        const region = enAna().getByRole('status')
        expect(region).toBeEmptyDOMElement()
        await agregarRol(user, etiqueta)
        expect(region).toHaveTextContent(AVISO)
        expect(region.querySelector('svg')).not.toBeNull()
        expect(enAna().getAllByLabelText('Rol')[2]).toHaveFocus()
        await guardar(user)
        expect(ultimoCuerpo()).toMatchObject({ accion: 'membresias' })
      },
    )

    it('aparece al cambiar un renglón a Dirección y se quita al volverlo a Personal de campo', async () => {
      const { user } = await abrirCambiarRoles({ puedeReservados: true })
      const rol = enAna().getAllByLabelText('Rol')[0]!
      await user.selectOptions(rol, ETIQUETAS_ROL.direccion)
      expect(screen.getByText(AVISO)).toBeVisible()
      await user.selectOptions(rol, ETIQUETAS_ROL.campo)
      expect(screen.queryByText(AVISO)).toBeNull()
    })

    it('se quita con el renglón reservado', async () => {
      const { user } = await abrirCambiarRoles({ puedeReservados: true })
      await agregarRol(user, ETIQUETAS_ROL.direccion)
      expect(screen.getByText(AVISO)).toBeVisible()
      await user.click(enAna().getByRole('button', { name: `Quitar ${ETIQUETAS_ROL.direccion} en Toda la red` }))
      expect(screen.queryByText(AVISO)).toBeNull()
    })

    it('no aparece si la persona ya tiene un rol reservado', async () => {
      const { user } = await abrirCambiarRoles({ puedeReservados: true, extra: [fila_(ANA, 'administracion', null)] })
      await agregarRol(user, ETIQUETAS_ROL.direccion)
      expect(screen.queryByText(AVISO)).toBeNull()
    })

    it('no aparece al crear una persona', async () => {
      const { user } = await montar({ puedeReservados: true })
      await abrirAlta(user)
      const nueva = within(screen.getByRole('heading', { name: 'Nueva cuenta' }).closest('section')!)
      await user.selectOptions(nueva.getByLabelText('Rol'), ETIQUETAS_ROL.direccion)
      expect(screen.queryByText(AVISO)).toBeNull()
    })
  })

  it('sin Dirección, una cuenta reservada se ve pero no se puede cambiar', async () => {
    await montar()
    expect(within(fila('Lucía Prueba')).queryByRole('button')).toBeNull()
    expect(within(fila('Lucía Prueba')).getByText(SOLO_DIRECCION)).toBeVisible()
  })

  it('con Dirección, la cuenta reservada se puede cambiar', async () => {
    await montar({ puedeReservados: true })
    expect(botonRoles('Lucía Prueba')).toBeVisible()
    expect(screen.queryByText(SOLO_DIRECCION)).toBeNull()
  })

  it('tu propia cuenta no muestra acciones', async () => {
    await montar({ puedeReservados: true })
    expect(within(fila('Yo Prueba')).queryByRole('button')).toBeNull()
  })

  it('sin Dirección no se ofrecen los roles reservados', async () => {
    await abrirCambiarRoles()
    const opciones = within(enAna().getAllByLabelText('Rol')[0]!).getAllByRole('option').map((o) => o.textContent)
    expect(opciones).not.toContain(ETIQUETAS_ROL.direccion)
    expect(opciones).not.toContain(ETIQUETAS_ROL.administracion)
    expect(opciones).not.toContain(ETIQUETAS_ROL.admin_app)
    expect(opciones).toContain(ETIQUETAS_ROL.campo)
  })

  it('admin_app no ofrece centro', async () => {
    const { user, ultimoCuerpo } = await abrirCambiarRoles({ puedeReservados: true })
    await user.click(enAna().getByRole('button', { name: 'Quitar Acopio y logística en Centro Viejo (inactivo)' }))
    await user.selectOptions(enAna().getByLabelText('Rol'), ETIQUETAS_ROL.admin_app)
    expect(enAna().getByLabelText('Centro')).toHaveTextContent('Toda la red')
    expect(within(enAna().getByLabelText('Centro')).getAllByRole('option')).toHaveLength(1)
    await guardar(user)
    expect(ultimoCuerpo()).toMatchObject({ membresias: [{ rol: 'admin_app', centro_id: null }] })
  })

  it('el alta usa el mismo editor y puede dar varios roles', async () => {
    const { user, ultimoCuerpo } = await montar()
    await abrirAlta(user)
    const alta = within(screen.getByRole('heading', { name: 'Nueva cuenta' }).closest('section')!)
    await user.type(alta.getByLabelText('Correo o usuario'), 'nueva@ejemplo.test')
    await user.type(alta.getByLabelText('Nombre completo'), 'Nueva Prueba')
    await user.selectOptions(alta.getByLabelText('Centro'), 'Veranda')
    await user.click(alta.getByRole('button', { name: 'Agregar rol' }))
    await user.selectOptions(alta.getAllByLabelText('Rol')[1]!, ETIQUETAS_ROL.mvz)
    await user.click(alta.getByRole('button', { name: 'Crear cuenta' }))
    expect(ultimoCuerpo()).toEqual({ accion: 'crear', usuario: 'nueva@ejemplo.test', nombre: 'Nueva Prueba', membresias: [campoVer, mvzRed] })
  })

  it.each([
    ['con Dirección de un solo centro', [membresia('direccion', VERANDA), membresia('admin_app')], false],
    ['con Dirección y admin_app de red sin fin', [membresia('direccion'), membresia('admin_app')], true],
    ['con Dirección por un tiempo', [{ ...membresia('direccion'), hasta: '2099-01-01' }, membresia('admin_app')], false],
  ])('Administración, %s', async (_caso, mias, puede) => {
    const { comoSupabase } = crearClienteFalso({
      sesion: crearSesionFalsa(),
      tablas: {
        membresias: [...mias, fila_(LUCIA, 'administracion', null)],
        personas: [persona(UID_PRUEBA, 'Yo Prueba', 'yo'), persona(LUCIA, 'Lucía Prueba', 'lucia')],
      },
    })
    montarApp(comoSupabase, '/mando/administracion/usuarios')
    await screen.findByText('Lucía Prueba')
    expect(within(fila('Lucía Prueba')).queryByRole('button', { name: 'Administrar a Lucía Prueba' }) !== null).toBe(puede)
  })

  describe('lo que se envía como mostrado', () => {
    afterEach(() => vi.useRealTimers())

    it('incluye el rol que termina hoy y el que termina después, con la fecha de México', async () => {
      // 23:30 del 10 de marzo en Ciudad de México; en UTC ya es 11.
      vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-03-11T05:30:00Z') })
      const { user, ultimoCuerpo } = await abrirCambiarRoles({
        extra: [
          fila_(ANA, 'formacion', VERANDA, { hasta: '2026-03-10' }),
          fila_(ANA, 'responsable_centro', VERANDA, { hasta: '2026-04-01' }),
          fila_(ANA, 'comercial', null, { hasta: '2026-03-09' }),
        ],
      })
      await guardar(user)
      expect(ultimoCuerpo()).toMatchObject({
        mostradas: [campoVer, logisticaInactivo, { rol: 'formacion', centro_id: VERANDA }, { rol: 'responsable_centro', centro_id: VERANDA }],
      })
    })

    it('es lo que había al abrir el editor, aunque la lista se recargue', async () => {
      const { user, tablas, ultimoCuerpo, cargasDeMembresias } = await abrirCambiarRoles({ puedeReservados: true })
      tablas.membresias!.push(fila_(ANA, 'formacion', VERANDA))
      await desactivar(user, 'Lucía Prueba')
      expect(cargasDeMembresias()).toBe(2)
      await guardar(user)
      expect(ultimoCuerpo()).toMatchObject({ accion: 'membresias', mostradas: [campoVer, logisticaInactivo] })
    })

    it('no incluye roles internos ligados a una organización', async () => {
      const { user, ultimoCuerpo, columnasPedidas } = await abrirCambiarRoles({
        extra: [fila_(ANA, 'comercial', null, { organizacion_id: ORGANIZACION })],
      })
      expect(columnasPedidas.membresias).toEqual(['persona_id', 'rol', 'centro_id', 'organizacion_id', 'hasta'])
      expect(enAna().getAllByLabelText('Rol')).toHaveLength(2)
      await guardar(user)
      expect(ultimoCuerpo()).toMatchObject({ mostradas: [campoVer, logisticaInactivo] })
    })
  })

  it('al abrir el editor el foco pasa a su primer control', async () => {
    await abrirCambiarRoles()
    expect(enAna().getAllByLabelText('Rol')[0]).toHaveFocus()
  })

  it('mientras guarda no se puede editar ni cancelar', async () => {
    const { user, dejarPendiente, invoke } = await abrirCambiarRoles()
    const responder = dejarPendiente()
    await guardar(user)
    estaOcupado(enAna().getByRole('button', { name: 'Guardando…' }))
    await user.click(enAna().getByRole('button', { name: 'Guardando…' }))
    expect(invoke).toHaveBeenCalledTimes(1)
    for (const nombre of ['Cancelar', 'Agregar rol', 'Quitar Personal de campo en Veranda']) {
      expect(enAna().getByRole('button', { name: nombre })).toBeDisabled()
    }
    for (const control of [...enAna().getAllByLabelText('Rol'), ...enAna().getAllByLabelText('Centro')]) expect(control).toBeDisabled()
    await responder()
    expect(botonRoles()).toHaveFocus()
  })

  it('al cancelar el foco vuelve a «Cambiar roles»', async () => {
    const { user } = await abrirCambiarRoles()
    await user.click(enAna().getByRole('button', { name: 'Cancelar' }))
    expect(botonRoles()).toHaveFocus()
  })

  it.each([
    ['403', new FunctionsHttpError(new Response(JSON.stringify({ error: 'No puedes hacer ese cambio.' }), { status: 403 })), 'No puedes hacer ese cambio.'],
    ['sin señal', new FunctionsFetchError({}), PERDIDA.membresias],
    ['del intermediario', new FunctionsRelayError({}), PERDIDA.membresias],
    ['sin mensaje en la respuesta', new FunctionsHttpError(new Response('Bad Gateway', { status: 502 })), PERDIDA.membresias],
  ])('error %s: mensaje en español y foco en él', async (_caso, error, mensaje) => {
    const { user, fallarCon } = await abrirCambiarRoles()
    fallarCon(error)
    await guardar(user)
    const aviso = await screen.findByRole('alert')
    expect(aviso).toHaveTextContent(`Error: ${mensaje}`, { normalizeWhitespace: true })
    expect(aviso).not.toHaveTextContent(/Edge Function|Relay/)
    expect(aviso.parentElement).toHaveFocus()
    expect(enAna().getAllByLabelText('Rol')).toHaveLength(2)
  })

  const alta = () => within(screen.getByRole('heading', { name: 'Nueva cuenta' }).closest('section')!)

  async function llenarAlta(user: ReturnType<typeof userEvent.setup>) {
    await abrirAlta(user)
    await user.type(alta().getByLabelText('Correo o usuario'), 'nueva@ejemplo.test')
    await user.type(alta().getByLabelText('Nombre completo'), 'Nueva Prueba')
    await user.selectOptions(alta().getByLabelText('Centro'), 'Veranda')
    await user.click(alta().getByRole('button', { name: 'Agregar rol' }))
    await user.selectOptions(alta().getAllByLabelText('Rol')[1]!, ETIQUETAS_ROL.mvz)
  }

  it('el alta no se puede editar mientras se envía y al terminar vuelve al renglón inicial', async () => {
    const { user, dejarPendiente } = await montar()
    await llenarAlta(user)
    const responder = dejarPendiente()
    await user.click(alta().getByRole('button', { name: 'Crear cuenta' }))
    estaOcupado(alta().getByRole('button', { name: 'Creando…' }))
    expect(alta().getByRole('button', { name: 'Cancelar' })).toBeDisabled()
    expect(alta().getByLabelText('Correo o usuario')).toBeDisabled()
    expect(alta().getByLabelText('Nombre completo')).toBeDisabled()
    expect(alta().getByRole('button', { name: 'Agregar rol' })).toBeDisabled()
    expect(alta().getAllByLabelText('Rol')[0]).toBeDisabled()
    // El navegador suelta el foco de un botón deshabilitado; jsdom no, así que se imita.
    act(() => (document.activeElement as HTMLElement).blur())
    await responder()
    // El foco va a la contraseña recién creada.
    expect(screen.getByText('Temporal2026ab').closest('[role="status"]')).toHaveFocus()
    // El formulario se cierra; al abrirlo otra vez no trae lo de la cuenta anterior.
    expect(screen.queryByRole('heading', { name: 'Nueva cuenta' })).toBeNull()
    await abrirAlta(user)
    expect(alta().getAllByLabelText('Rol')).toHaveLength(1)
    expect(alta().getByLabelText('Rol')).toHaveDisplayValue(ETIQUETAS_ROL.campo)
    expect(alta().getByLabelText('Centro')).toHaveDisplayValue('Elige un centro')
    expect(alta().getByLabelText('Correo o usuario')).toHaveValue('')
  })

  describe('cuando el alta o la contraseña fallan y la cuenta pudo cambiar', () => {
    const SIN_ENTREGA = 'La cuenta se creó, pero no se pudo entregar su contraseña.'

    it.each([403, 500])('el alta con %i recarga la lista y conserva lo escrito', async (status) => {
      const { user, responderCon, cargasDeMembresias } = await montar()
      await llenarAlta(user)
      responderCon(status, SIN_ENTREGA)
      await user.click(alta().getByRole('button', { name: 'Crear cuenta' }))
      expect(await screen.findByRole('alert')).toHaveTextContent(SIN_ENTREGA)
      expect(cargasDeMembresias()).toBe(2)
      expect(alta().getByLabelText('Correo o usuario')).toHaveValue('nueva@ejemplo.test')
      expect(alta().getByLabelText('Nombre completo')).toHaveValue('Nueva Prueba')
      expect(alta().getAllByLabelText('Rol')).toHaveLength(2)
    })

    it.each([403, 500])('«Nueva contraseña temporal» con %i recarga la lista y deja el aviso', async (status) => {
      const { user, responderCon, cargasDeMembresias } = await montar()
      responderCon(status, 'La contraseña cambió.')
      await darOtraClave(user)
      const aviso = await enAna().findByRole('alert')
      expect(aviso).toHaveTextContent('La contraseña cambió.')
      expect(aviso.parentElement).toHaveFocus()
      expect(cargasDeMembresias()).toBe(2)
    })

  })

  describe('cuando la persona sale de la lista al recargar', () => {
    const CAMBIO = 'La contraseña de esta cuenta cambió, pero ya no puedes administrarla.'
    /** Como la base cuando quien administra deja de ver a la persona. */
    const ocultarAna = (tablas: Record<string, unknown[]>) =>
      void (tablas.personas = tablas.personas!.filter((p) => (p as { id: string }).id !== ANA))

    it.each([403, 500, 409])('con %i el aviso pasa arriba, con su nombre y con el foco', async (status) => {
      const { user, tablas, invoke } = await abrirCambiarRoles()
      invoke.mockImplementationOnce(async () => {
        ocultarAna(tablas)
        return { data: null, error: { context: new Response(JSON.stringify({ error: CAMBIO }), { status }) } }
      })
      // El 409 llega al guardar roles; 403 y 500, al pedir otra contraseña.
      if (status === 409) await guardar(user)
      else {
        await user.click(enAna().getByRole('button', { name: 'Cancelar' }))
        await darOtraClave(user)
      }
      const aviso = await screen.findByRole('alert')
      expect(screen.queryByText('Ana Prueba')).toBeNull()
      expect(aviso).toHaveTextContent('Ana Prueba')
      expect(aviso).toHaveTextContent(CAMBIO)
      expect(aviso.parentElement).toHaveFocus()
    })

    it('si la persona sigue, el aviso queda en su renglón y no se repite', async () => {
      const { user, responderCon } = await montar()
      responderCon(403, CAMBIO)
      await darOtraClave(user)
      await screen.findByRole('alert')
      expect(screen.getAllByRole('alert')).toHaveLength(1)
      expect(enAna().getByRole('alert')).toHaveTextContent(CAMBIO)
      expect(screen.getAllByText(CAMBIO)).toHaveLength(1)
    })

    it('el aviso de arriba se quita al hacer otra cosa', async () => {
      const { user, tablas, invoke } = await montar({ puedeReservados: true })
      invoke.mockImplementationOnce(async () => {
        ocultarAna(tablas)
        return { data: null, error: { context: new Response(JSON.stringify({ error: CAMBIO }), { status: 403 }) } }
      })
      await darOtraClave(user)
      await screen.findByRole('alert')
      await desactivar(user, 'Lucía Prueba')
      expect(screen.queryByRole('alert')).toBeNull()
    })

    it('la contraseña entregada se muestra aunque la persona ya no esté', async () => {
      const { user, tablas, invoke } = await montar()
      invoke.mockImplementationOnce(async () => {
        ocultarAna(tablas)
        return { data: { persona_id: ANA, contrasena_temporal: 'Temporal2026ab' }, error: null }
      })
      await darOtraClave(user)
      expect(await screen.findByText('Temporal2026ab')).toBeVisible()
      expect(screen.queryByText('Ana Prueba')).toBeNull()
    })
  })

  describe('la contraseña que estaba a la vista', () => {

    it.each([403, 500])('se quita si pedir otra para la misma persona falla con %i', async (status) => {
      const { user, invoke, responderCon } = await montar()
      invoke.mockResolvedValueOnce({ data: { persona_id: ANA, contrasena_temporal: 'Temporal2026ab' }, error: null })
      await darOtraClave(user)
      expect(await screen.findByText('Temporal2026ab')).toBeVisible()
      responderCon(status, 'La contraseña cambió.')
      await darOtraClave(user)
      await screen.findByRole('alert')
      expect(screen.queryByText('Temporal2026ab')).toBeNull()
    })

    it('también la del alta de esa persona', async () => {
      const { user, invoke, responderCon } = await montar()
      invoke.mockResolvedValueOnce({ data: { persona_id: ANA, usuario: 'ana@ejemplo.test', contrasena_temporal: 'Temporal2026ab' }, error: null })
      await llenarAlta(user)
      await user.click(alta().getByRole('button', { name: 'Crear cuenta' }))
      expect(await screen.findByText('Temporal2026ab')).toBeVisible()
      responderCon(500, 'La contraseña cambió.')
      await darOtraClave(user)
      await screen.findByRole('alert')
      expect(screen.queryByText('Temporal2026ab')).toBeNull()
    })

    it('la de otra persona se queda', async () => {
      const { user, invoke, responderCon } = await montar({ puedeReservados: true })
      invoke.mockResolvedValueOnce({ data: { persona_id: ANA, contrasena_temporal: 'Temporal2026ab' }, error: null })
      await darOtraClave(user)
      expect(await screen.findByText('Temporal2026ab')).toBeVisible()
      responderCon(500, 'La contraseña cambió.')
      await darOtraClave(user, 'Lucía Prueba')
      await screen.findByRole('alert')
      expect(screen.getByText('Temporal2026ab')).toBeVisible()
    })
  })

  describe('el aviso no le quita el foco a quien ya está en otra cosa', () => {
    const CAMBIO = 'La contraseña de esta cuenta cambió.'
    const nombre = () => alta().getByLabelText('Nombre completo')

    it.each([
      ['en el renglón', false],
      ['arriba', true],
    ])('%s: se anuncia y el foco se queda donde se está escribiendo', async (_caso, sale) => {
      const { user, tablas, fallarDespues } = await montar()
      const responder = fallarDespues(403, CAMBIO, () => {
        if (sale) tablas.personas = tablas.personas!.filter((p) => (p as { id: string }).id !== ANA)
      })
      await darOtraClave(user)
      await abrirAlta(user)
      await user.type(nombre(), 'Nue')
      await responder()
      expect(screen.getByRole('alert')).toHaveTextContent(CAMBIO)
      expect(nombre()).toHaveFocus()
      await user.keyboard('va')
      expect(nombre()).toHaveValue('Nueva')
    })

    it('el foco va al aviso si el control se deshabilitó y lo soltó', async () => {
      const { user, fallarDespues } = await montar()
      const responder = fallarDespues(403, CAMBIO)
      await darOtraClave(user)
      act(() => (document.activeElement as HTMLElement).blur())
      await responder()
      expect(enAna().getByRole('alert').parentElement).toHaveFocus()
    })
  })

  describe('cargas que se cruzan', () => {
    const NO_CARGO = 'No se pudo cargar la lista. Revisa tu conexión.'
    const renombrar = (tablas: Record<string, unknown[]>, id: string, nombre: string) =>
      void (tablas.personas = tablas.personas!.map((p) => ((p as { id: string }).id === id ? { ...(p as object), nombre } : p)))

    /** Dos cambios seguidos: quedan dos cargas retenidas, cada una con lo que había al pedirla. */
    async function dosCargas(entre: (m: Awaited<ReturnType<typeof montar>>) => void) {
      const m = await montar({ puedeReservados: true })
      m.control.retener = true
      await desactivar(m.user, 'Ana Prueba')
      entre(m)
      await desactivar(m.user, 'Lucía Prueba')
      return m
    }

    it('una respuesta vieja no reemplaza a una más nueva', async () => {
      const m = await dosCargas((m) => renombrar(m.tablas, ANA, 'Ana Nueva'))
      await m.soltarCarga(1)
      await m.soltarCarga(0)
      expect(screen.getByText('Ana Nueva')).toBeVisible()
      expect(screen.queryByText('Ana Prueba')).toBeNull()
    })

    it('una falla vieja no avisa sobre una lista más nueva', async () => {
      const m = await montar({ puedeReservados: true })
      m.control.retener = true
      m.control.fallaCargas = true
      await desactivar(m.user, 'Ana Prueba')
      m.control.fallaCargas = false
      await desactivar(m.user, 'Lucía Prueba')
      await m.soltarCarga(1)
      await m.soltarCarga(0)
      expect(screen.queryByText(NO_CARGO)).toBeNull()
    })

    it('si la persona ya no está se decide con la respuesta de su propia carga, aunque llegue tarde', async () => {
      const m = await montar({ puedeReservados: true })
      m.control.retener = true
      const responder = m.fallarDespues(403, 'La contraseña cambió.', () => {
        m.tablas.personas = m.tablas.personas!.filter((p) => (p as { id: string }).id !== ANA)
      })
      await darOtraClave(m.user)
      await responder()
      await desactivar(m.user, 'Lucía Prueba')
      await m.soltarCarga(1)
      await m.soltarCarga(0)
      expect(screen.getByRole('alert')).toHaveTextContent('Cuenta de Ana Prueba:')
    })
  })

  describe('«Volver a cargar»', () => {
    const boton = () => screen.getByRole('button', { name: /Volver a cargar|Cargando/ })
    const lista = () => screen.getByRole('list', { name: 'Personas' })
    const soltarFoco = () => act(() => (document.activeElement as HTMLElement).blur())

    /** Una lista que no se pudo cargar y una segunda carga retenida por el botón. */
    async function recargando({ falla = false } = {}) {
      const falso = crearCliente()
      falso.control.fallaCargas = true
      render(<SeccionUsuarios cliente={falso.cliente} puedeEditar puedeReservados={false} miId={UID_PRUEBA} />)
      await screen.findByRole('alert')
      const user = userEvent.setup()
      falso.control.fallaCargas = falla
      falso.control.retener = true
      await user.click(boton())
      return { ...falso, user }
    }

    it('mientras carga lo dice y otro toque no pide otra carga', async () => {
      const { user, cargasDeMembresias } = await recargando()
      estaOcupado(boton())
      expect(boton()).toHaveTextContent('Cargando…')
      const antes = cargasDeMembresias()
      await user.click(boton())
      expect(cargasDeMembresias()).toBe(antes)
    })

    it.each([
      ['lo conserva', false],
      ['ya lo había soltado', true],
    ])('al desaparecer pasa el foco a la lista si %s', async (_caso, suelta) => {
      const { soltarCarga } = await recargando()
      if (suelta) soltarFoco()
      await soltarCarga(0)
      expect(lista()).toHaveFocus()
    })

    it('si vuelve a fallar queda activo y recupera el foco', async () => {
      const { soltarCarga } = await recargando({ falla: true })
      soltarFoco()
      await soltarCarga(0)
      expect(boton()).toBeEnabled()
      expect(boton()).toHaveTextContent('Volver a cargar')
      expect(boton()).toHaveFocus()
    })

    it('no quita el foco a quien ya está en otra cosa', async () => {
      const { user, control, soltarCarga } = await abrirCambiarRoles().then(async (m) => {
        m.control.fallaCargas = true
        m.responderCon(409, CAMBIARON)
        await guardar(m.user)
        m.control.fallaCargas = false
        m.control.retener = true
        await m.user.click(boton())
        return m
      })
      await abrirAlta(user)
      await user.click(alta().getByLabelText('Nombre completo'))
      control.retener = false
      await soltarCarga(0)
      expect(screen.queryByRole('button', { name: /Volver a cargar|Cargando/ })).toBeNull()
      expect(alta().getByLabelText('Nombre completo')).toHaveFocus()
    })
  })

  it('el aviso de arriba sigue tras «Volver a cargar» y se quita con «Cerrar»', async () => {
    const { user, tablas, control, invoke } = await montar({ puedeReservados: true })
    // Primero un cambio de Lucía que se queda pendiente; su carga fallará y dejará «Volver a cargar».
    let terminar!: () => void
    invoke.mockImplementationOnce(() => new Promise((resolver) => (terminar = () => resolver({ data: {}, error: null }))))
    await desactivar(user, 'Lucía Prueba')
    invoke.mockImplementationOnce(async () => {
      tablas.personas = tablas.personas!.filter((p) => (p as { id: string }).id !== ANA)
      return { data: null, error: { context: new Response(JSON.stringify({ error: 'La contraseña cambió.' }), { status: 403 }) } }
    })
    await darOtraClave(user)
    await screen.findByRole('alert')
    control.fallaCargas = true
    await act(async () => terminar())
    control.fallaCargas = false
    await user.click(screen.getByRole('button', { name: 'Volver a cargar' }))
    expect(screen.getByText('Cuenta de Ana Prueba:')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByText('Cuenta de Ana Prueba:')).toBeNull()
    expect(screen.getByRole('list', { name: 'Personas' })).toHaveFocus()
  })

  describe('cuando se pierde la respuesta', () => {
    const PERDIDAS = [
      ['sin señal', () => new FunctionsFetchError({})],
      ['un 502 sin mensaje', () => new FunctionsHttpError(new Response('Bad Gateway', { status: 502 }))],
    ] as const

    it.each(PERDIDAS)('con %s, la contraseña: dice que quizá cambió y vuelve a cargar', async (_caso, error) => {
      const { user, fallarCon, cargasDeMembresias } = await montar()
      fallarCon(error())
      await darOtraClave(user)
      expect(await enAna().findByRole('alert')).toHaveTextContent(PERDIDA.restablecer)
      expect(cargasDeMembresias()).toBe(2)
    })

    it.each(PERDIDAS)('con %s, el alta: dice que quizá se creó, vuelve a cargar y conserva lo escrito', async (_caso, error) => {
      const { user, fallarCon, cargasDeMembresias } = await montar()
      await llenarAlta(user)
      fallarCon(error())
      await user.click(alta().getByRole('button', { name: 'Crear cuenta' }))
      expect(await screen.findByRole('alert')).toHaveTextContent(PERDIDA.crear)
      expect(cargasDeMembresias()).toBe(2)
      expect(alta().getByLabelText('Nombre completo')).toHaveValue('Nueva Prueba')
    })

    it.each(['desactivar', 'reactivar'] as const)('%s: dice que no se sabe y vuelve a cargar', async (accion) => {
      const { user, tablas, fallarCon, cargasDeMembresias } = await montar()
      if (accion === 'reactivar') {
        tablas.personas = tablas.personas!.map((p) => ({ ...(p as object), activa: false }))
        await desactivar(user)
      }
      const antes = cargasDeMembresias()
      fallarCon(new FunctionsFetchError({}))
      if (accion === 'desactivar') await desactivar(user)
      else await user.click(botonReactivar())
      expect(await enAna().findByRole('alert')).toHaveTextContent(PERDIDA[accion])
      expect(cargasDeMembresias()).toBe(antes + 1)
    })
  })

  describe('desactivar o reactivar que se queda a medias', () => {
    it.each([
      ['desactivar', false, 'Reactivar a Ana Prueba', 'Reintentar el bloqueo de Ana Prueba'],
      ['reactivar', true, 'Desactivar a Ana Prueba', 'Reintentar el desbloqueo de Ana Prueba'],
    ])('%s: vuelve a cargar y deja repetir el paso que falta', async (accion, queda, contrario, reintento) => {
      const m = await montar()
      const ponerActiva = (activa: boolean) =>
        void (m.tablas.personas = m.tablas.personas!.map((p) => ((p as { id: string }).id === ANA ? { ...(p as object), activa } : p)))
      if (!queda) ponerActiva(true)
      else {
        ponerActiva(false)
        await desactivar(m.user)
      }
      m.invoke.mockImplementationOnce(async () => {
        ponerActiva(queda)
        return { data: null, error: { context: new Response(JSON.stringify({ error: 'Falta un paso.' }), { status: 500 }) } }
      })
      if (accion === 'desactivar') await desactivar(m.user)
      else await m.user.click(botonReactivar())
      expect(await enAna().findByRole('alert')).toHaveTextContent('Falta un paso.')
      expect(enAna().getByRole('button', { name: contrario })).toBeVisible()
      await m.user.click(enAna().getByRole('button', { name: reintento }))
      expect(m.ultimoCuerpo()).toEqual({ accion, persona_id: ANA })
      expect(enAna().queryByRole('button', { name: reintento })).toBeNull()
      expect(enAna().queryByRole('alert')).toBeNull()
      expect(botonRoles()).toHaveFocus()
    })

    it('si no cambió nada, el botón de siempre basta', async () => {
      const { user, responderCon } = await montar()
      responderCon(500, 'No se pudo completar.')
      await desactivar(user)
      await enAna().findByRole('alert')
      expect(enAna().queryByRole('button', { name: /^Reintentar/ })).toBeNull()
    })
  })

  describe('las contraseñas temporales a la vista', () => {
    const caja = (clave: string) => screen.getByText(clave).closest<HTMLElement>('[role="status"]')!
    const entregar = (clave: string) => within(caja(clave)).getByRole('button', { name: 'Ya la entregué' })
    const contesta = (persona_id: string, clave: string) => ({ data: { persona_id, contrasena_temporal: clave }, error: null })

    it('aparece en cuanto responde la función, sin esperar la lista ni bloquear el renglón', async () => {
      const { user, control, invoke, soltarCarga } = await montar()
      invoke.mockResolvedValueOnce(contesta(ANA, 'Temporal2026ab'))
      control.retener = true
      await darOtraClave(user)
      expect(screen.getByText('Temporal2026ab')).toBeVisible()
      expect(botonClave()).toBeEnabled()
      expect(botonClave()).not.toHaveAttribute('aria-disabled')
      await soltarCarga(0)
      expect(screen.getByText('Temporal2026ab')).toBeVisible()
    })

    it('la del alta tampoco espera la lista', async () => {
      const { user, control, invoke } = await montar()
      invoke.mockResolvedValueOnce({ data: { persona_id: 'nueva', usuario: 'nueva@ejemplo.test', contrasena_temporal: 'Temporal2026ab' }, error: null })
      await llenarAlta(user)
      control.retener = true
      await user.click(alta().getByRole('button', { name: 'Crear cuenta' }))
      expect(screen.getByText('Temporal2026ab')).toBeVisible()
      expect(screen.getByRole('button', { name: 'Nueva cuenta' })).toBeEnabled()
    })

    it('cada persona tiene la suya y se quita por separado', async () => {
      const { user, invoke } = await montar({ puedeReservados: true })
      invoke.mockResolvedValueOnce(contesta(ANA, 'ClaveDeAna1'))
      await darOtraClave(user)
      invoke.mockResolvedValueOnce(contesta(LUCIA, 'ClaveDeLucia2'))
      await darOtraClave(user, 'Lucía Prueba')
      expect(caja('ClaveDeAna1')).toHaveTextContent('ana@ejemplo.test')
      expect(entregar('ClaveDeAna1')).toHaveAccessibleDescription('Contraseña temporal de ana@ejemplo.test')
      await user.click(entregar('ClaveDeAna1'))
      expect(screen.queryByText('ClaveDeAna1')).toBeNull()
      expect(screen.getByText('ClaveDeLucia2')).toBeVisible()
    })

    it('otra para la misma persona reemplaza la suya', async () => {
      const { user, invoke } = await montar()
      invoke.mockResolvedValueOnce(contesta(ANA, 'ClaveDeAna1'))
      await darOtraClave(user)
      invoke.mockResolvedValueOnce(contesta(ANA, 'ClaveDeAna2'))
      await darOtraClave(user)
      expect(screen.queryByText('ClaveDeAna1')).toBeNull()
      expect(screen.getAllByRole('button', { name: 'Ya la entregué' })).toHaveLength(1)
    })

    it('al aparecer recibe el foco', async () => {
      const { user, invoke } = await montar()
      invoke.mockResolvedValueOnce(contesta(ANA, 'ClaveDeAna1'))
      await darOtraClave(user)
      expect(caja('ClaveDeAna1')).toHaveFocus()
    })

    it('la del alta recibe el foco', async () => {
      const { user, invoke } = await montar()
      invoke.mockResolvedValueOnce({ data: { persona_id: 'nueva', usuario: 'nueva@ejemplo.test', contrasena_temporal: 'Temporal2026ab' }, error: null })
      await llenarAlta(user)
      await user.click(alta().getByRole('button', { name: 'Crear cuenta' }))
      expect(caja('Temporal2026ab')).toHaveFocus()
    })

    it('no le quita el foco a quien ya está escribiendo', async () => {
      const { user, dejarPendiente } = await montar()
      const responder = dejarPendiente()
      await darOtraClave(user)
      await abrirAlta(user)
      await user.type(alta().getByLabelText('Nombre completo'), 'Nue')
      await responder()
      expect(screen.getByText('Temporal2026ab')).toBeVisible()
      expect(alta().getByLabelText('Nombre completo')).toHaveFocus()
    })

    it('dice que vence en 7 días', async () => {
      const { user, invoke } = await montar()
      invoke.mockResolvedValueOnce(contesta(ANA, 'ClaveDeAna1'))
      await darOtraClave(user)
      expect(caja('ClaveDeAna1')).toHaveTextContent('Vence en 7 días')
    })
  })

  it('si el alta falla, el foco vuelve a «Crear cuenta»', async () => {
    const { user, fallarDespues } = await montar()
    await llenarAlta(user)
    const responder = fallarDespues(400, 'No se pudo crear la cuenta.')
    await user.click(alta().getByRole('button', { name: 'Crear cuenta' }))
    act(() => (document.activeElement as HTMLElement).blur())
    await responder()
    expect(alta().getByRole('button', { name: 'Crear cuenta' })).toHaveFocus()
  })

  describe('cuando no se puede cargar la lista', () => {
    const NO_CARGO = 'No se pudo cargar la lista. Revisa tu conexión.'
    const volverACargar = () => screen.getByRole('button', { name: 'Volver a cargar' })

    it('la primera vez ofrece volver a cargar', async () => {
      const falso = crearCliente()
      falso.control.fallaCargas = true
      render(<SeccionUsuarios cliente={falso.cliente} puedeEditar puedeReservados={false} miId={UID_PRUEBA} />)
      expect(await screen.findByRole('alert')).toHaveTextContent(NO_CARGO)
      falso.control.fallaCargas = false
      await userEvent.setup().click(volverACargar())
      expect(await screen.findByText('Ana Prueba')).toBeVisible()
      expect(screen.queryByRole('alert')).toBeNull()
    })

    it('después de un 409 conserva la lista y el aviso', async () => {
      const { user, control, responderCon } = await abrirCambiarRoles()
      responderCon(409, CAMBIARON)
      control.fallaCargas = true
      await guardar(user)
      expect(enAna().getByRole('alert')).toHaveTextContent(CAMBIARON)
      expect(screen.getByText(NO_CARGO)).toBeVisible()
      control.fallaCargas = false
      await user.click(volverACargar())
      expect(screen.queryByText(NO_CARGO)).toBeNull()
      expect(enAna().getByRole('alert')).toHaveTextContent(CAMBIARON)
    })

    it.each([
      ['crear una cuenta', async (user: ReturnType<typeof userEvent.setup>) => {
        await llenarAlta(user)
        await user.click(alta().getByRole('button', { name: 'Crear cuenta' }))
      }],
      ['dar otra contraseña', (user: ReturnType<typeof userEvent.setup>) => darOtraClave(user)],
    ])('después de %s la contraseña temporal sigue a la vista', async (_caso, hacer) => {
      const { user, control, invoke } = await montar()
      invoke.mockResolvedValue({ data: { usuario: 'nueva@ejemplo.test', contrasena_temporal: 'Temporal2026ab' }, error: null })
      control.fallaCargas = true
      await hacer(user)
      expect(await screen.findByText('Temporal2026ab')).toBeVisible()
      expect(screen.getByText(NO_CARGO)).toBeVisible()
      expect(screen.getByText('Ana Prueba')).toBeVisible()
    })
  })

  describe('la lista va primero', () => {
    /** Sin abrir nada: así se ve al entrar. */
    async function entrar(extra: ReturnType<typeof persona>[] = []) {
      const falso = crearCliente()
      falso.tablas.personas!.push(...extra)
      render(<SeccionUsuarios cliente={falso.cliente} puedeEditar puedeReservados={false} miId={UID_PRUEBA} />)
      await screen.findByText('Ana Prueba')
      return { ...falso, user: userEvent.setup() }
    }

    it('cada persona tiene un solo botón y el formulario de alta está cerrado', async () => {
      const { user } = await entrar()
      expect(screen.queryByRole('heading', { name: 'Nueva cuenta' })).toBeNull()
      expect(enAna().getAllByRole('button')).toHaveLength(1)
      const boton = enAna().getByRole('button', { name: 'Administrar a Ana Prueba' })
      expect(boton).toHaveAttribute('aria-expanded', 'false')
      await user.click(boton)
      expect(boton).toHaveAttribute('aria-expanded', 'true')
      expect(botonRoles()).toBeVisible()
      await user.click(boton)
      expect(enAna().getAllByRole('button')).toHaveLength(1)
    })

    it('«Nueva cuenta» abre el formulario con el foco en el primer campo; al cancelar, el foco vuelve', async () => {
      const { user, invoke } = await entrar()
      await abrirAlta(user)
      expect(alta().getByLabelText('Nombre completo')).toHaveFocus()
      await user.click(alta().getByRole('button', { name: 'Crear cuenta' }))
      expect(alta().getByLabelText('Nombre completo')).toHaveFocus()
      expect(alta().getByLabelText('Nombre completo')).toHaveAccessibleDescription(/Escribe el nombre completo/)
      expect(alta().getByLabelText('Correo o usuario')).toHaveAccessibleDescription(/Escribe el correo o el usuario/)
      expect(alta().getByText('Ese rol necesita un centro.')).toBeVisible()
      expect(invoke).not.toHaveBeenCalled()
      await user.click(alta().getByRole('button', { name: 'Cancelar' }))
      expect(screen.getByRole('button', { name: 'Nueva cuenta' })).toHaveFocus()
    })

    it('se busca sin importar acentos ni mayúsculas, y quien se está editando no se esconde', async () => {
      const { user } = await entrar(['Uno', 'Dos', 'Tres', 'Cuatro'].map((n) => persona(`p-${n}`, `Persona ${n}`, n.toLowerCase())))
      await administrar(user, 'Ana Prueba')
      await user.click(botonRoles())
      await agregarRol(user, ETIQUETAS_ROL.mvz)
      await user.type(screen.getByRole('searchbox', { name: 'Buscar' }), 'LUCIA')
      expect(screen.getByText('Lucía Prueba')).toBeVisible()
      expect(screen.queryByText('Persona Uno')).toBeNull()
      expect(screen.getByText('Se ven 2 de 7')).toBeVisible()
      expect(enAna().getAllByLabelText('Rol')).toHaveLength(3)
    })

    it('se filtra por centro y, si nadie coincide, se puede volver a ver a todas', async () => {
      const { user } = await entrar(['Uno', 'Dos', 'Tres', 'Cuatro'].map((n) => persona(`p-${n}`, `Persona ${n}`, n.toLowerCase())))
      await user.selectOptions(screen.getByLabelText('Dónde trabaja'), 'Veranda')
      expect(screen.getByText('Ana Prueba')).toBeVisible()
      expect(screen.queryByText('Lucía Prueba')).toBeNull()
      await user.type(screen.getByRole('searchbox', { name: 'Buscar' }), 'nadie')
      await user.click(screen.getByRole('button', { name: 'Ver a todas' }))
      expect(screen.getByText('Lucía Prueba')).toBeVisible()
      expect(screen.getByRole('searchbox', { name: 'Buscar' })).toHaveFocus()
    })
  })

  describe('desactivar y dar otra contraseña preguntan antes', () => {
    it.each([
      ['Desactivar', () => botonDesactivar(), '¿Desactivar a Ana Prueba?', /No podrá entrar hasta que reactives su cuenta/, 'Sí, desactivar', 'desactivar'],
      ['Nueva contraseña temporal', () => botonClave(), '¿Dar otra contraseña a Ana Prueba?', /La que usa hoy dejará de servir/, 'Sí, dar otra contraseña', 'restablecer'],
    ] as const)('%s: dice de quién y qué pasa, y solo entonces lo hace', async (_nombre, boton, pregunta, consecuencia, si, accion) => {
      const { user, invoke, ultimoCuerpo } = await montar()
      await user.click(boton())
      const caja = () => screen.getByRole('alertdialog', { name: pregunta })
      expect(caja()).toHaveFocus()
      expect(caja()).toHaveAccessibleDescription(consecuencia)

      await user.click(within(caja()).getByRole('button', { name: 'Cancelar' }))
      expect(boton()).toHaveFocus()
      await user.click(boton())
      await user.keyboard('{Escape}')
      expect(screen.queryByRole('alertdialog')).toBeNull()
      expect(boton()).toHaveFocus()
      expect(invoke).not.toHaveBeenCalled()

      await user.click(boton())
      await user.click(within(caja()).getByRole('button', { name: si }))
      expect(invoke).toHaveBeenCalledTimes(1)
      expect(ultimoCuerpo()).toEqual({ accion, persona_id: ANA })
    })

    it('al desactivar, el avance se ve en el botón y el resultado se anuncia', async () => {
      const { user, dejarPendiente } = await montar()
      const responder = dejarPendiente()
      await desactivar(user)
      const boton = enAna().getByRole('button', { name: 'Desactivando…' })
      estaOcupado(boton)
      expect(boton).toHaveFocus()
      await responder()
      expect(enAna().getByRole('status')).toHaveTextContent('Cuenta desactivada. Ya no puede entrar.')
    })
  })
})
