import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import { vi } from 'vitest'
import { SeccionUsuarios } from '../src/features/admin/SeccionUsuarios'
import { ETIQUETAS_ROL } from '../src/lib/supabase/roles'
import { UID_PRUEBA, crearClienteFalso, crearSesionFalsa, membresia } from './apoyo/clienteFalso'
import { montarApp } from './apoyo/montar'

/** Datos inventados para pruebas (nunca centros ni personas reales). */
const ANA = '00000000-0000-4000-8000-0000000000a1'
const LUCIA = '00000000-0000-4000-8000-0000000000a2'
const VERANDA = '00000000-0000-4000-8000-0000000000c1'
const INACTIVO = '00000000-0000-4000-8000-0000000000c2'
const ORGANIZACION = '00000000-0000-4000-8000-0000000000b1'

const campoVer = { rol: 'campo', centro_id: VERANDA }
const logisticaInactivo = { rol: 'logistica', centro_id: INACTIVO }
const mvzRed = { rol: 'mvz', centro_id: null }

const CAMBIARON = 'Los roles de esta persona cambiaron. Actualiza la lista y vuelve a intentarlo.'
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
  const from = vi.fn((tabla: string) => {
    const consulta = {
      select: () => consulta,
      order: () => consulta,
      then: (alResolver: (r: unknown) => unknown) => Promise.resolve({ data: tablas[tabla] ?? [], error: null }).then(alResolver),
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
  return { ...falso, user: userEvent.setup() }
}

const fila = (nombre: string) => screen.getByText(nombre).closest('li')!
const enAna = () => within(fila('Ana Prueba'))

async function abrirCambiarRoles(opciones?: Parameters<typeof montar>[0]) {
  const m = await montar(opciones)
  await m.user.click(enAna().getByRole('button', { name: 'Cambiar roles' }))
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
    expect(enAna().getByRole('button', { name: 'Cambiar roles' })).toHaveFocus()
  })

  it('el texto de la persona muestra todos sus roles sin terminar, también el de cliente', async () => {
    await montar()
    const texto = enAna().getByText(/Personal de campo/)
    expect(texto).toHaveTextContent('Personal de campo · Veranda / Acopio y logística · Centro Viejo (inactivo) / Cliente')
    expect(texto).not.toHaveTextContent('Compras')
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

  it('sin Dirección, una cuenta reservada se ve pero no se puede cambiar', async () => {
    await montar()
    expect(within(fila('Lucía Prueba')).queryByRole('button')).toBeNull()
    expect(within(fila('Lucía Prueba')).getByText(SOLO_DIRECCION)).toBeVisible()
  })

  it('con Dirección, la cuenta reservada se puede cambiar', async () => {
    await montar({ puedeReservados: true })
    expect(within(fila('Lucía Prueba')).getByRole('button', { name: 'Cambiar roles' })).toBeVisible()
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
    expect(within(fila('Lucía Prueba')).queryByRole('button', { name: 'Cambiar roles' }) !== null).toBe(puede)
  })
})
