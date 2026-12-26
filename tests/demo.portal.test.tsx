/**
 * Portal de clientes en la demostración, de principio a fin y con la app completa: las migraciones, los
 * permisos por fila y las funciones `portal_*` son los de verdad, sobre PGlite. Todo inventado.
 */
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import { abrirBaseDemo, type BaseDemo } from '../src/lib/demo/baseLocal'
import { CONTRASENA_DEMO, crearClienteDemo } from '../src/lib/demo/clienteDemo'
import { montarApp } from './apoyo/montar'

const AVISO_NUEVO = 'Aviso inventado para el recorrido de prueba. '.repeat(6).trim()
const CORREO = 'jacinta.prueba@ejemplo.test'

let base: BaseDemo

beforeAll(async () => {
  base = await abrirBaseDemo({ enMemoria: true })
})
afterAll(async () => {
  cleanup()
  await base?.cerrar()
})

/** Abre la app con la sesión de esa persona, como en otro celular. */
async function entrar(correo: string, ruta = '/', contrasena = CONTRASENA_DEMO) {
  cleanup()
  localStorage.clear()
  const cliente = crearClienteDemo({ obtenerBase: async () => base })
  const { error } = await cliente.auth.signInWithPassword({ email: correo.includes('@') ? correo : `${correo}@ejemplo.test`, password: contrasena })
  if (error) throw new Error(error.message)
  const { router } = montarApp(cliente as unknown as SupabaseClient, ruta)
  return { user: userEvent.setup(), cliente, ruta: () => router.state.location.pathname }
}

it('la productora de la demostración acepta el aviso y ve su granja; con el interruptor apagado no pasa', async () => {
  const { user, ruta } = await entrar('teresa.olvera')
  expect(await screen.findByText(/TEXTO DE EJEMPLO PARA LA DEMOSTRACIÓN/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Acepto' }))
  expect(await screen.findByRole('heading', { name: 'Los Mezquites' })).toBeInTheDocument()
  expect(ruta()).toBe('/portal')
  expect(screen.getByText('22 semanas')).toBeInTheDocument()
  expect(screen.getByText('Visita en su granja')).toBeInTheDocument()
  expect(screen.getByText(/Abrir las cortinas por la mañana/)).toBeInTheDocument()
  expect(screen.queryByText('Próximas vacunas')).toBeNull()

  const direccion = await entrar('lucia.ortega', '/mando/clientes?parte=apertura')
  await direccion.user.click(await screen.findByRole('button', { name: 'Cerrar el portal' }))
  await direccion.user.click(screen.getByRole('button', { name: 'Sí, cerrar' }))
  expect(await screen.findByText('Cerramos el portal.')).toBeInTheDocument()

  const cerrada = await entrar('teresa.olvera')
  expect(await screen.findByRole('heading', { name: 'El portal todavía no está abierto para usted' })).toBeInTheDocument()
  expect((await cerrada.cliente.rpc('portal_mi_granja', { p_org: 'de000000-0000-4000-8000-000000000701' })).error?.code).toBe('42501')
})

it('del alta de un cliente a su primera entrada', async () => {
  // Quien administra la app da de alta al cliente, su granja, una visita y su cuenta, desde el menú.
  const admin = await entrar('ernesto.salinas')
  const { user } = admin
  await user.click((await screen.findAllByRole('link', { name: 'Clientes' }))[0]!)
  await user.click(await screen.findByRole('button', { name: 'Dar de alta un cliente' }))
  await user.type(screen.getByLabelText('Nombre del cliente'), 'Corral Inventado del Recorrido')
  await user.selectOptions(screen.getByLabelText('Tipo de cliente'), 'Productor')
  await user.click(screen.getByRole('button', { name: 'Guardar cliente' }))
  expect(await screen.findByText('Dimos de alta al cliente.')).toBeInTheDocument()

  await user.click(await screen.findByRole('button', { name: 'Agregar granja' }))
  // Con un formulario abierto, las cuentas esperan: un solo botón amarillo.
  expect(screen.queryByRole('button', { name: 'Nueva cuenta de cliente' })).toBeNull()
  await user.type(screen.getByLabelText('Nombre de la granja'), 'La Prueba')
  await user.selectOptions(screen.getByLabelText('Paquete'), 'Microempresarial')
  await user.type(screen.getByLabelText('Aves entregadas'), '1,200')
  await user.type(screen.getByLabelText('Fecha de entrega'), '2026-03-02')
  await user.selectOptions(screen.getByLabelText(/^Centro que la atiende/), 'CIIDENNA Veranda')
  await user.click(screen.getByRole('button', { name: 'Guardar granja' }))
  expect(await screen.findByText('Guardamos la granja La Prueba.')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Registrar visita o capacitación de La Prueba' }))
  await user.type(screen.getByLabelText(/^Tema/), 'Primera visita')
  await user.type(screen.getByLabelText(/^Aves vivas/), '1187')
  await user.type(screen.getByLabelText(/^Recomendaciones para el cliente/), 'Revisar los nidos cada mañana.')
  await user.click(screen.getByRole('button', { name: 'Guardar visita' }))
  expect(await screen.findByText('Guardamos la visita.')).toBeInTheDocument()

  await user.click(await screen.findByRole('button', { name: 'Nueva cuenta de cliente' }))
  await user.type(screen.getByLabelText('Nombre completo'), 'Jacinta Prueba')
  await user.type(screen.getByLabelText(/^Correo/), CORREO)
  await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))
  const temporal = (await screen.findByText(`Contraseña temporal de ${CORREO}`)).nextElementSibling?.textContent ?? ''
  expect(temporal.length).toBeGreaterThanOrEqual(10)

  // Dirección publica otra versión del aviso, abre el portal y abre a ese cliente.
  const direccion = await entrar('lucia.ortega', '/mando/clientes?parte=apertura')
  await direccion.user.click(await screen.findByRole('button', { name: 'Publicar otra versión' }))
  await direccion.user.click(screen.getByLabelText(/^Texto del aviso/))
  await direccion.user.paste(AVISO_NUEVO)
  await direccion.user.click(screen.getByRole('button', { name: 'Revisar el texto' }))
  await direccion.user.click(screen.getByRole('button', { name: 'Publicar este aviso' }))
  expect(await screen.findByText('Publicamos el aviso de privacidad.')).toBeInTheDocument()
  await direccion.user.click(await screen.findByRole('button', { name: 'Abrir el portal' }))
  await direccion.user.click(screen.getByRole('button', { name: 'Sí, abrir' }))
  expect(await screen.findByText('Abrimos el portal.')).toBeInTheDocument()
  await direccion.user.click(await screen.findByRole('button', { name: 'Abrir a Corral Inventado del Recorrido' }))
  await direccion.user.click(screen.getByRole('button', { name: 'Sí, abrir' }))
  expect(await screen.findByText('Abrimos el portal a Corral Inventado del Recorrido.')).toBeInTheDocument()

  // Primera entrada: contraseña nueva (en «usted»), aviso y Mi granja.
  const clienta = await entrar(CORREO, '/', temporal)
  expect(await screen.findByRole('heading', { name: 'Cambie su contraseña' })).toBeInTheDocument()
  const nueva = `prueba-${crypto.randomUUID()}`
  await clienta.user.type(screen.getByLabelText(/^Contraseña nueva/), nueva)
  await clienta.user.type(screen.getByLabelText(/^Escríbala otra vez/), nueva)
  await clienta.user.click(screen.getByRole('button', { name: 'Guardar contraseña' }))
  expect(await screen.findByText(AVISO_NUEVO)).toBeInTheDocument()
  await clienta.user.click(screen.getByRole('button', { name: 'Acepto' }))
  expect(await screen.findByRole('heading', { name: 'La Prueba' })).toBeInTheDocument()
  expect(screen.getByText('1,200')).toBeInTheDocument()
  expect(screen.getByText('Primera visita')).toBeInTheDocument()
  expect(screen.getByText(/Revisar los nidos cada mañana/)).toBeInTheDocument()
  // Lo del equipo no llega, y lo de otro cliente tampoco.
  expect(document.body).not.toHaveTextContent('1187')
  const ajena = await clienta.cliente.rpc('portal_mi_granja', { p_org: 'de000000-0000-4000-8000-000000000701' })
  expect(ajena.error?.code).toBe('42501')
  expect((await clienta.cliente.from('granjas_cliente').select('id')).data).toEqual([])

  // Cuenta enseña el aviso que aceptó.
  await clienta.user.click(within(screen.getByRole('navigation')).getByRole('link', { name: 'Cuenta' }))
  await clienta.user.click(await screen.findByRole('button', { name: /Aviso de privacidad/ }))
  expect(screen.getByText(AVISO_NUEVO)).toBeInTheDocument()
  await waitFor(() => expect(clienta.ruta()).toBe('/portal/cuenta'))
}, 60_000)
