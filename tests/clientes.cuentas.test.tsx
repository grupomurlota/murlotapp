/**
 * Cuentas de un cliente en su ficha (RF-POR-02), sobre la base de demostración: los permisos y el gemelo
 * de `admin-usuarios` son los de verdad. Todo inventado.
 */
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CuentasCliente } from '../src/features/clientes/CuentasCliente'
import { abrirBaseDemo, type BaseDemo } from '../src/lib/demo/baseLocal'
import { CONTRASENA_DEMO, crearClienteDemo } from '../src/lib/demo/clienteDemo'
import type { RolApp } from '../src/lib/supabase/roles'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import { CORREO_DE_CLIENTE } from '../supabase/functions/_shared/usuarios'

let base: BaseDemo
let granja = ''
let socio = ''

const nuevaOrganizacion = async (nombre: string, tipo: string) =>
  (await base.db.query<{ id: string }>('insert into public.organizaciones (nombre, tipo) values ($1, $2) returning id', [nombre, tipo])).rows[0]!.id

beforeAll(async () => {
  base = await abrirBaseDemo({ enMemoria: true })
  await base.db.query('insert into public.avisos_privacidad (texto) values ($1)', ['Aviso inventado para pruebas. '.repeat(10)])
  granja = await nuevaOrganizacion('Granja Inventada', 'productor')
  socio = await nuevaOrganizacion('Socio Inventado', 'socio_ciidenna')
})
afterAll(async () => {
  cleanup()
  await base?.cerrar()
})

async function abrirFicha(organizacionId: string, tipo: 'productor' | 'socio_ciidenna', correo = 'ernesto.salinas', roles: RolApp[] = ['admin_app']) {
  cleanup()
  const cliente = crearClienteDemo({ obtenerBase: async () => base })
  const { error } = await cliente.auth.signInWithPassword({ email: `${correo}@ejemplo.test`, password: CONTRASENA_DEMO })
  if (error) throw new Error(error.message)
  render(
    <SesionContexto value={{ cliente, roles } as unknown as EstadoSesion}>
      <CuentasCliente organizacionId={organizacionId} tipo={tipo} />
    </SesionContexto>,
  )
  await waitFor(() => expect(screen.queryByText('Cargando cuentas…')).toBeNull())
  return userEvent.setup()
}

async function llenar(user: ReturnType<typeof userEvent.setup>, nombre: string, correo: string) {
  await user.click(screen.getByRole('button', { name: 'Nueva cuenta de cliente' }))
  await user.type(screen.getByLabelText('Nombre completo'), nombre)
  await user.type(screen.getByLabelText('Correo'), correo)
  await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))
}

const cuentasDe = async (organizacionId: string) =>
  (
    await base.db.query<{ nombre: string; vigente: boolean }>(
      `select p.nombre, (m.hasta is null or m.hasta >= public.hoy_mx()) as vigente
         from public.membresias m join public.personas p on p.id = m.persona_id where m.organizacion_id = $1`,
      [organizacionId],
    )
  ).rows

it('crea la cuenta y muestra la contraseña temporal; un correo del equipo no se envía', async () => {
  const user = await abrirFicha(granja, 'productor')
  expect(screen.getByText('Todavía nadie de este cliente tiene cuenta.')).toBeInTheDocument()
  await llenar(user, 'Rosa Prueba', 'rosa@equipo.grupomurlota.com')
  expect(screen.getByText(new RegExp(CORREO_DE_CLIENTE))).toBeInTheDocument()
  expect(await cuentasDe(granja)).toEqual([])

  await user.clear(screen.getByLabelText('Correo'))
  await user.type(screen.getByLabelText('Correo'), 'rosa@ejemplo.test')
  await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))
  expect(await screen.findByText('Contraseña temporal de rosa@ejemplo.test')).toBeInTheDocument()
  expect(await screen.findByText('rosa@ejemplo.test · Administrador')).toBeInTheDocument()
  expect(await cuentasDe(granja)).toEqual([{ nombre: 'Rosa Prueba', vigente: true }])
})

it('a quien ya tiene cuenta la agrega a otro cliente; a alguien del equipo, no', async () => {
  const user = await abrirFicha(socio, 'socio_ciidenna')
  await llenar(user, 'Rosa P', 'rosa@ejemplo.test')
  await screen.findByRole('alertdialog', { name: /Rosa Prueba ya tiene cuenta con ese correo/ })
  await user.click(screen.getByRole('button', { name: 'Sí, agregar' }))
  expect(await screen.findByText(/Rosa Prueba ya tiene cuenta en este cliente/)).toBeInTheDocument()
  expect(await cuentasDe(socio)).toEqual([{ nombre: 'Rosa Prueba', vigente: true }])

  await llenar(user, 'Rosa P', 'rosa@ejemplo.test')
  expect(await screen.findByText('Rosa Prueba ya tiene cuenta en este cliente.')).toBeInTheDocument()
  await user.clear(screen.getByLabelText('Correo'))
  await user.type(screen.getByLabelText('Correo'), 'graciela.montiel@ejemplo.test')
  await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))
  expect(await screen.findByText(/es de alguien del equipo/)).toBeInTheDocument()
  expect(await cuentasDe(socio)).toHaveLength(1)
})

it('quitar pone fecha de fin, aunque haya empezado hoy, y no toca a los demás clientes', async () => {
  const user = await abrirFicha(socio, 'socio_ciidenna')
  await user.click(screen.getByRole('button', { name: 'Administrar a Rosa Prueba' }))
  await user.click(screen.getByRole('button', { name: /^Quitar de este cliente/ }))
  await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Sí, quitar' }))
  expect(await screen.findByText('Rosa Prueba ya no tiene cuenta en este cliente.')).toBeInTheDocument()
  expect(await cuentasDe(socio)).toEqual([{ nombre: 'Rosa Prueba', vigente: false }])
  expect(await cuentasDe(granja)).toEqual([{ nombre: 'Rosa Prueba', vigente: true }])
})

it('Dirección ve las cuentas y no las cambia', async () => {
  await abrirFicha(granja, 'productor', 'lucia.ortega', ['direccion'])
  expect(screen.getByText('Rosa Prueba')).toBeInTheDocument()
  expect(screen.queryByRole('button')).toBeNull()
})
