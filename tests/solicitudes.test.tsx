/**
 * Solicitudes y cotizaciones en pantalla (RF-POR-06 a RF-POR-08, RF-ADM-03), sobre la base de demostración: los
 * permisos y las funciones son los de verdad. Todo inventado; los montos son 1, 2 y 3.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { vi, type MockInstance } from 'vitest'
import { BandejaSolicitudes } from '../src/features/clientes/BandejaSolicitudes'
import type { Cliente } from '../src/features/clientes/datosClientes'
import { CatalogoProductos } from '../src/features/clientes/CatalogoProductos'
import { SolicitudesCentro } from '../src/features/clientes/SolicitudesCentro'
import { ContextoPortal, type OrganizacionPortal } from '../src/features/portal/contextoPortal'
import { DetalleSolicitud } from '../src/features/portal/DetalleSolicitud'
import { NuevaSolicitud } from '../src/features/portal/NuevaSolicitud'
import { PaginaSolicitudes } from '../src/features/portal/PaginaSolicitudes'
import { abrirBaseDemo, type BaseDemo } from '../src/lib/demo/baseLocal'
import { CONTRASENA_DEMO, crearClienteDemo } from '../src/lib/demo/clienteDemo'
import { dobleToque } from '../src/lib/dobleToque'
import { fechaConAnio, sumarDiasFecha } from '../src/lib/dominio/fechas'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import { fechaHoyMexico } from '../src/lib/supabase/tipos'
import { membresia } from './apoyo/clienteFalso'

const ORG = '00000000-0000-4000-8000-0000000000a1'
const EN_TRES_DIAS = sumarDiasFecha(fechaHoyMexico(), 3)
const PERDIDA = { data: null, error: { code: '', message: 'TypeError: Failed to fetch' } }

let base: BaseDemo
let centro = ''

// Aquí nadie toca dos veces sin querer: las confirmaciones responden de inmediato.
const { espera } = dobleToque
beforeAll(() => void (dobleToque.espera = 0))
afterAll(() => void (dobleToque.espera = espera))

const una = async (sql: string, valores: unknown[] = []) => (await base.db.query<Record<string, unknown>>(sql, valores)).rows[0]!

async function crearCuenta(id: string, nombre: string, rol: string, organizacion: string | null) {
  await base.db.query(
    `insert into auth.users (id, email, encrypted_password, raw_app_meta_data, raw_user_meta_data)
     values ($1::uuid, $2, md5($1::text || ':' || $3::text), '{"provider":"email"}', '{}')`,
    [id, `${nombre}@ejemplo.test`, CONTRASENA_DEMO],
  )
  await base.db.query('insert into public.personas (id, nombre, correo, activa) values ($1, $2, $3, true)', [id, nombre, `${nombre}@ejemplo.test`])
  await base.db.query('insert into public.membresias (persona_id, organizacion_id, rol) values ($1, $2, $3::text::public.rol_app)', [id, organizacion, rol])
  await base.db.query('insert into public.aceptaciones_aviso (persona_id, version) select $1, max(version) from public.avisos_privacidad', [id])
}

beforeAll(async () => {
  base = await abrirBaseDemo({ enMemoria: true })
  centro = String((await una("select id from public.centros where codigo = 'CDMX'")).id)
  await base.db.query('insert into public.avisos_privacidad (texto) values ($1)', ['Aviso inventado para pruebas. '.repeat(10)])
  await base.db.query("insert into public.organizaciones (id, nombre, tipo) values ($1, 'Cliente Inventado', 'productor')", [ORG])
  await base.db.query('update public.portal_config set abierto = true where id')
  await base.db.query('insert into public.clientes_portal (organizacion_id, abierto) values ($1, true)', [ORG])
  await base.db.query(
    `insert into public.granjas_cliente (id, organizacion_id, nombre, paquete, aves_entregadas, fecha_entrega, centro_id)
     values (gen_random_uuid(), $1, 'Corral Inventado', 'autoconsumo', 30, public.hoy_mx(), $2)`,
    [ORG, centro],
  )
  await crearCuenta('00000000-0000-4000-8000-0000000000c1', 'admin-cliente', 'cliente_admin', ORG)
  await crearCuenta('00000000-0000-4000-8000-0000000000c2', 'usuario-cliente', 'cliente_usuario', ORG)
  await crearCuenta('00000000-0000-4000-8000-0000000000c3', 'comercial', 'comercial', null)
}, 120_000)
afterEach(cleanup)
afterAll(() => base?.cerrar())

async function entrar(correo: string) {
  const cliente = crearClienteDemo({ obtenerBase: async () => base })
  const { error } = await cliente.auth.signInWithPassword({ email: `${correo}@ejemplo.test`, password: CONTRASENA_DEMO })
  if (error) throw new Error(error.message)
  return cliente as unknown as SupabaseClient
}

async function montarEquipo(correo: string, rol: string, pantalla: (cliente: SupabaseClient) => ReactNode, centroId: string | null = null) {
  const cliente = await entrar(correo)
  const schema = vi.spyOn(cliente, 'schema')
  const rpc = vi.spyOn(cliente, 'rpc')
  const sesion = { cliente, membresias: [membresia(rol, centroId)], centroActivo: centroId ? { id: centroId } : null } as unknown as EstadoSesion
  render(
    <SesionContexto value={sesion}>
      <MemoryRouter initialEntries={['/mando/clientes?parte=solicitudes']}>{pantalla(cliente)}</MemoryRouter>
    </SesionContexto>,
  )
  return { user: userEvent.setup(), schema, rpc }
}

async function montarPortal(correo: string, rol: OrganizacionPortal['rol'], ruta = '/portal/solicitudes') {
  const cliente = await entrar(correo)
  const rpc = vi.spyOn(cliente, 'rpc')
  const organizacion: OrganizacionPortal = { id: ORG, nombre: 'Cliente Inventado', tipo: 'productor', rol }
  render(
    <SesionContexto value={{ cliente } as unknown as EstadoSesion}>
      <ContextoPortal value={{ portal: { organizacion, organizaciones: [organizacion], elegir: () => {} }, aviso: null, revisar: async () => true }}>
        <MemoryRouter initialEntries={[ruta]}>
          <Routes>
            <Route path="/portal/solicitudes" element={<PaginaSolicitudes />} />
            <Route path="/portal/solicitudes/nueva" element={<NuevaSolicitud />} />
            <Route path="/portal/solicitudes/:id" element={<DetalleSolicitud />} />
          </Routes>
        </MemoryRouter>
      </ContextoPortal>
    </SesionContexto>,
  )
  return { user: userEvent.setup(), rpc }
}

/** La siguiente función sí corre en la base, pero su respuesta no llega. */
async function perderRespuesta(rpc: MockInstance, correo: string) {
  const otro = await entrar(correo)
  rpc.mockImplementationOnce((funcion: string, parametros: Record<string, unknown>) => otro.rpc(funcion, parametros).then(() => PERDIDA))
}

const amarillos = () => screen.getAllByRole('button').filter((b) => b.className.includes('bg-yema '))

// Van en orden: cada una sigue donde se quedó la anterior.
it('Comercial agrega productos al catálogo; Compras solo lo ve', async () => {
  const { user } = await montarEquipo('comercial', 'comercial', (c) => <CatalogoProductos cliente={c} />)
  for (const [nombre, otro] of [['Alimento Prueba', false], ['Báscula Prueba', true]] as const) {
    await user.click(await screen.findByRole('button', { name: 'Agregar producto' }))
    await user.type(screen.getByLabelText('Nombre'), nombre)
    await user.selectOptions(screen.getByLabelText('Categoría'), otro ? 'Equipo' : 'Insumos')
    await user.type(screen.getByLabelText('Se pide en'), 'piezas')
    if (otro) {
      await user.click(screen.getByRole('radio', { name: /Otro proveedor/ }))
      await user.type(screen.getByLabelText(/Proveedor recomendado/), 'Proveedor Inventado')
    }
    await user.click(screen.getByRole('checkbox', { name: 'Los clientes ya lo pueden pedir' }))
    await user.click(screen.getByRole('button', { name: 'Guardar producto' }))
    // Prendido y sin nadie que lo vea no se guarda, y lo escrito sigue ahí.
    expect(screen.getByText('Elige quién lo ve, o apágalo.')).toBeInTheDocument()
    expect(screen.getByLabelText('Nombre')).toHaveValue(nombre)
    await user.click(screen.getByRole('checkbox', { name: 'Productor' }))
    await user.click(screen.getByRole('button', { name: 'Guardar producto' }))
    expect(await screen.findByText(`Guardamos ${nombre}.`)).toBeInTheDocument()
  }
  expect(screen.getByText('Murlota no lo vende. Recomendamos: Proveedor Inventado.')).toBeInTheDocument()

  cleanup()
  await montarEquipo('noemi.fuentes', 'compras', (c) => <CatalogoProductos cliente={c} />)
  expect(await screen.findByText('Alimento Prueba')).toBeInTheDocument()
  expect(screen.queryByRole('button')).toBeNull()
})

it('el cliente pide; si se pierde la respuesta no se duplica ni se da por guardado lo que cambió después', async () => {
  const { user, rpc } = await montarPortal('admin-cliente', 'cliente_admin')
  expect(await screen.findByText('Aún no hay solicitudes')).toBeInTheDocument()
  await user.click(screen.getByRole('link', { name: 'Hacer una solicitud' }))
  await user.click(await screen.findByRole('checkbox', { name: 'Báscula Prueba' }))
  expect(screen.getByText('Murlota no lo vende y no va en la cotización. Le recomendamos: Proveedor Inventado.')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Enviar solicitud' }))
  expect(screen.getByText('Elija también al menos un producto que venda Murlota.')).toBeInTheDocument()

  await user.click(screen.getByRole('checkbox', { name: 'Alimento Prueba' }))
  await user.type(screen.getByLabelText('Cantidad de Alimento Prueba'), '2')
  await user.click(screen.getByRole('button', { name: 'Enviar solicitud' }))
  expect(screen.getByText('Escriba cuánto necesita, con un número mayor que cero.')).toBeInTheDocument()
  await user.type(screen.getByLabelText('Cantidad de Báscula Prueba'), '1')
  expect(screen.getByRole('radio', { name: 'Corral Inventado' })).toBeChecked()
  expect(amarillos()).toHaveLength(1)

  // La base la guarda, pero la respuesta no llega.
  await perderRespuesta(rpc, 'admin-cliente')
  await user.click(screen.getByRole('button', { name: 'Enviar solicitud' }))
  expect(await screen.findByText('No hay señal. Intente otra vez cuando vuelva.')).toBeInTheDocument()
  expect(screen.getByLabelText('Cantidad de Alimento Prueba')).toHaveValue('2')

  await user.type(screen.getByLabelText(/¿Algo más/), 'Tocar el timbre')
  await user.click(screen.getByRole('button', { name: 'Enviar solicitud' }))
  expect(await screen.findByText(/Su primer envío sí llegó, sin sus últimos cambios/)).toBeInTheDocument()
  expect(await screen.findByText('Recibida. Falta la cotización.')).toBeInTheDocument()
  expect(screen.queryByText('Tocar el timbre')).toBeNull()
  expect((await una('select count(*)::int as n from public.solicitudes where organizacion_id = $1', [ORG])).n).toBe(1)
})

const CLIENTES: Cliente[] = [
  { id: ORG, nombre: 'Cliente Inventado', tipo: 'productor', municipio: null, estado: null, contacto_principal: null, activa: true },
  { id: '00000000-0000-4000-8000-0000000000a2', nombre: 'Fundación Inventada', tipo: 'fundacion', municipio: null, estado: null, contacto_principal: null, activa: true },
  { id: '00000000-0000-4000-8000-0000000000a3', nombre: 'Cliente Inactivo', tipo: 'productor', municipio: null, estado: null, contacto_principal: null, activa: false },
]
const bandeja = (c: SupabaseClient, hayAviso = true) => <BandejaSolicitudes cliente={c} organizaciones={CLIENTES} hayAviso={hayAviso} />

const abrirEnBandeja = async (correo: string, rol: string) => {
  const montado = await montarEquipo(correo, rol, (c) => bandeja(c))
  await montado.user.click(await screen.findByRole('link', { name: /Cliente Inventado/ }))
  await screen.findByRole('heading', { name: 'Cliente Inventado' })
  return montado
}

it('Administración cotiza lo que Murlota vende, con el total sumado; Comercial no pide montos', async () => {
  const comercial = await abrirEnBandeja('comercial', 'comercial')
  expect(screen.getByText('Recibida. Falta que Administración mande la cotización.')).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Cotización' })).toBeNull()
  expect(comercial.schema).not.toHaveBeenCalled()

  cleanup()
  const { user, rpc } = await abrirEnBandeja('hector.villasenor', 'administracion')
  await user.click(await screen.findByRole('button', { name: 'Cotizar' }))
  expect(screen.getAllByLabelText('Concepto').map((c) => (c as HTMLInputElement).value)).toEqual(['Alimento Prueba'])
  await user.type(screen.getByLabelText('Importe'), '1')
  await user.click(screen.getByRole('button', { name: 'Mandar la cotización' }))
  expect(screen.getByText('Escribe la fecha completa. No puede ser antes de hoy.')).toBeInTheDocument()
  await user.type(screen.getByLabelText('El cliente la puede aceptar hasta el'), EN_TRES_DIAS)

  // Se guarda sin que llegue la respuesta; lo que se cambia después no se da por enviado.
  await perderRespuesta(rpc, 'hector.villasenor')
  await user.click(screen.getByRole('button', { name: 'Mandar la cotización' }))
  expect(await screen.findByText(/No hay conexión/)).toBeInTheDocument()
  await user.type(screen.getByLabelText('Importe'), '0')
  await user.click(screen.getByRole('button', { name: 'Mandar la cotización' }))
  expect(await screen.findByText(/Tu primer envío sí llegó, por \$1\.00/)).toBeInTheDocument()

  // Corregir es retirarla y mandar otra, que parte de la anterior.
  await user.click(await screen.findByRole('button', { name: 'Retirar para corregirla' }))
  await user.click(screen.getByRole('button', { name: 'Sí, retirar' }))
  await user.click(await screen.findByRole('button', { name: 'Cotizar' }))
  expect(screen.getByLabelText('Importe')).toHaveValue('1')
  await user.click(screen.getByRole('button', { name: 'Agregar otro concepto' }))
  await user.type(screen.getAllByLabelText('Concepto')[1]!, 'Envío')
  await user.type(screen.getAllByLabelText('Cantidad')[1]!, '1')
  await user.type(screen.getAllByLabelText('Importe')[1]!, '2')
  await user.type(screen.getByLabelText(/Nota interna/), 'Nota que no sale')
  await user.type(screen.getByLabelText('El cliente la puede aceptar hasta el'), EN_TRES_DIAS)
  await user.click(screen.getByRole('button', { name: 'Mandar la cotización' }))
  expect(await screen.findByText(/El cliente ya la puede ver/)).toBeInTheDocument()
  expect(await screen.findByRole('button', { name: 'Retirar para corregirla' })).toBeInTheDocument()
  expect(await una('select total::text, jsonb_array_length(conceptos) as n from finanzas.cotizaciones where retirada_en is null and solicitud_id in (select id from public.solicitudes where organizacion_id = $1)', [ORG])).toEqual({ total: '3.00', n: 2 })
})

it('el usuario del cliente no ve montos; su administrador la acepta', async () => {
  const usuario = await montarPortal('usuario-cliente', 'cliente_usuario')
  await usuario.user.click(await screen.findByRole('link', { name: /Alimento Prueba/ }))
  expect(await screen.findByText('Cotizada. Falta que la acepte el administrador de su organización.')).toBeInTheDocument()
  expect(document.body.textContent).not.toContain('$')
  expect(usuario.rpc).not.toHaveBeenCalledWith('portal_cotizacion', expect.anything())

  cleanup()
  const { user } = await montarPortal('admin-cliente', 'cliente_admin')
  await user.click(await screen.findByRole('link', { name: /Su cotización está lista/ }))
  expect(await screen.findByText('$3.00')).toBeInTheDocument()
  expect(screen.queryByText(/Nota que no sale/)).toBeNull()
  expect(amarillos()).toHaveLength(1)
  await user.click(screen.getByRole('button', { name: 'Aceptar la cotización' }))
  await user.click(screen.getByRole('button', { name: 'Sí, aceptar' }))
  expect(await screen.findByText('Aceptó la cotización. Aquí verá la fecha de entrega.')).toBeInTheDocument()
  expect(await screen.findByText('Confirmada. Falta la fecha de entrega.')).toBeInTheDocument()
  await waitFor(() => expect(screen.queryByRole('button')).toBeNull())
})

it('en el centro, el responsable la ve y logística la programa y la entrega, sin montos', async () => {
  const responsable = await montarEquipo('adriana.pineda', 'responsable_centro', () => <SolicitudesCentro />, centro)
  await responsable.user.click(await screen.findByRole('button', { name: /Corral Inventado/ }))
  expect(screen.getByText('Confirmada por el cliente. Falta programar la entrega.')).toBeInTheDocument()
  expect(screen.getAllByRole('button')).toHaveLength(1)

  cleanup()
  const { user, schema } = await montarEquipo('rocio.galvan', 'logistica', () => <SolicitudesCentro />, centro)
  await user.click(await screen.findByRole('button', { name: /Corral Inventado/ }))
  await user.click(screen.getByRole('button', { name: 'Programar la entrega' }))
  await user.type(screen.getByLabelText('Fecha de entrega'), EN_TRES_DIAS)
  await user.click(screen.getByRole('button', { name: 'Guardar la fecha' }))
  await user.click(await screen.findByRole('button', { name: 'Marcar como entregada' }))
  const pregunta = within(screen.getByRole('alertdialog'))
  await user.click(pregunta.getByRole('button', { name: 'Sí, ya se entregó' }))
  expect(await screen.findByRole('button', { name: 'Entregadas y canceladas (1)' })).toBeInTheDocument()
  expect((await una('select estado from public.solicitudes where organizacion_id = $1', [ORG])).estado).toBe('entregada')
  expect(schema).not.toHaveBeenCalled()
  expect(document.body.textContent).not.toContain('$')
})

describe('una solicitud a petición del cliente', () => {
  const boton = () => screen.queryByRole('button', { name: 'Registrar una solicitud' })

  it('solo la registran Comercial y Compras, con el aviso de privacidad publicado', async () => {
    for (const [correo, rol] of [['comercial', 'comercial'], ['noemi.fuentes', 'compras'], ['hector.villasenor', 'administracion']] as const) {
      await montarEquipo(correo, rol, (c) => bandeja(c))
      await screen.findByRole('button', { name: /^Entregadas y canceladas/ })
      expect(boton() !== null, rol).toBe(rol !== 'administracion')
      cleanup()
    }
    await montarEquipo('comercial', 'comercial', (c) => bandeja(c, false))
    expect(await screen.findByText('Para registrar solicitudes, falta que Dirección publique el aviso de privacidad.')).toBeVisible()
    expect(boton()).toBeNull()
  })

  it('Comercial la registra y el cliente la ve como suya; si se pierde la respuesta, abre la que sí llegó', async () => {
    const { user, rpc, schema } = await montarEquipo('comercial', 'comercial', (c) => bandeja(c))
    await user.click(await screen.findByRole('button', { name: 'Registrar una solicitud' }))
    // La lista se esconde y queda un solo botón amarillo.
    expect(amarillos().map((b) => b.textContent)).toEqual(['Registrar la solicitud'])
    const cliente = screen.getByLabelText('Cliente')
    expect(within(cliente).getAllByRole('option').map((o) => o.textContent)).toEqual(['Elige un cliente', 'Cliente Inventado', 'Fundación Inventada'])
    await user.click(screen.getByRole('button', { name: 'Registrar la solicitud' }))
    for (const falta of ['Elige el cliente.', 'Elige cómo llegó.']) expect(screen.getByText(falta)).toBeVisible()

    await user.selectOptions(cliente, 'Fundación Inventada')
    expect(await screen.findByText('No hay productos para este tipo de cliente')).toBeVisible()
    await user.selectOptions(cliente, 'Cliente Inventado')
    await user.click(await screen.findByRole('checkbox', { name: /Báscula Prueba/ }))
    expect(screen.getByText('Murlota no lo vende. Le recomendamos: Proveedor Inventado')).toBeVisible()
    await user.type(screen.getByLabelText('Cantidad de Báscula Prueba'), '1')
    await user.click(screen.getByRole('radio', { name: 'Llamada' }))
    await user.click(screen.getByRole('button', { name: 'Registrar la solicitud' }))
    expect(screen.getByText('Elige también al menos un producto que venda Murlota.')).toBeVisible()
    await user.click(screen.getByRole('checkbox', { name: 'Alimento Prueba' }))
    await user.type(screen.getByLabelText('Cantidad de Alimento Prueba'), '2')
    await user.selectOptions(await screen.findByLabelText(/^Granja/), 'Corral Inventado')

    await perderRespuesta(rpc, 'comercial')
    await user.click(screen.getByRole('button', { name: 'Registrar la solicitud' }))
    expect(await screen.findByText(/No hay conexión/)).toBeVisible()
    await user.type(screen.getByLabelText(/^Notas del cliente/), 'Llegar temprano')
    await user.click(screen.getByRole('button', { name: 'Registrar la solicitud' }))
    expect(await screen.findByRole('heading', { name: 'Cliente Inventado' })).toBeVisible()
    expect(screen.getByText('Tu primer envío sí llegó, sin tus últimos cambios.')).toBeVisible()
    expect(screen.getByText('Llegó el').nextSibling).toHaveTextContent(/, por teléfono$/)
    expect(schema).not.toHaveBeenCalled()
    expect(await una("select count(*)::int as n, min(g.nombre) as granja from public.solicitudes s join public.granjas_cliente g on g.id = s.granja_id where s.medio = 'llamada'")).toEqual({ n: 1, granja: 'Corral Inventado' })

    cleanup()
    const portal = await montarPortal('usuario-cliente', 'cliente_usuario')
    const fila = await screen.findByRole('link', { name: /Registrada por Murlota a su petición/ })
    await portal.user.click(fila)
    expect((await screen.findByText('La registramos a su petición')).nextSibling).toHaveTextContent(/^por teléfono, el \d/)
    expect(screen.queryByText('La envió el')).toBeNull()
    expect(document.body).not.toHaveTextContent('comercial')
  })

  it('al terminar la abre y dice qué falta', async () => {
    const { user } = await montarEquipo('noemi.fuentes', 'compras', (c) => bandeja(c))
    await user.click(await screen.findByRole('button', { name: 'Registrar una solicitud' }))
    await user.selectOptions(screen.getByLabelText('Cliente'), 'Cliente Inventado')
    await user.click(screen.getByRole('radio', { name: 'Correo' }))
    await user.click(await screen.findByRole('checkbox', { name: 'Alimento Prueba' }))
    await user.type(screen.getByLabelText('Cantidad de Alimento Prueba'), '5')
    await user.click(screen.getByRole('button', { name: 'Registrar la solicitud' }))
    expect(await screen.findByRole('heading', { name: 'Cliente Inventado' })).toBeVisible()
    expect(screen.getByText(/^Registramos la solicitud S-[0-9A-F]{8}\. Falta que Administración mande la cotización\.$/)).toBeVisible()
    expect(boton()).toBeNull()
  })
})

it('la cotización que venció se dice en las dos pantallas; el administrador del cliente pide otra y el equipo lo ve', async () => {
  const { id, folio } = await una("select id, folio from public.solicitudes where medio = 'llamada'")
  const cotizar = await entrar('hector.villasenor')
  const p = { id: crypto.randomUUID(), solicitud_id: id, conceptos: [{ descripcion: 'Alimento Prueba', cantidad: 2, unidad: 'piezas', importe: 1 }], total: 1, vigente_hasta: EN_TRES_DIAS, nota_interna: null }
  expect((await cotizar.rpc('enviar_cotizacion', { p })).error).toBeNull()
  await base.db.query('update finanzas.cotizaciones set vigente_hasta = public.hoy_mx() - 1 where id = $1', [p.id])
  const ayer = fechaConAnio(sumarDiasFecha(fechaHoyMexico(), -1))
  const fila = () => screen.findByRole('link', { name: new RegExp(String(folio)) })

  await montarEquipo('comercial', 'comercial', (c) => bandeja(c))
  expect(within(await screen.findByRole('region', { name: /^Esperan al cliente/ })).getByRole('link', { name: new RegExp(String(folio)) })).toHaveTextContent('La cotización venció')

  cleanup()
  await montarPortal('usuario-cliente', 'cliente_usuario', `/portal/solicitudes/${id}`)
  expect(await screen.findByText('La cotización ya no está vigente. El administrador de su organización puede pedir una nueva.')).toBeVisible()
  expect(screen.queryByRole('button', { name: /cotización/ })).toBeNull()

  cleanup()
  const { user } = await montarPortal('admin-cliente', 'cliente_admin')
  expect(await fila()).toHaveTextContent('La cotización ya no está vigente. Puede pedir una nueva.')
  await user.click(await fila())
  expect(await screen.findByText(`Esta cotización estuvo vigente hasta el ${ayer}.`)).toBeVisible()
  expect(amarillos().map((b) => b.textContent)).toEqual(['Pedir una cotización nueva'])
  await user.click(screen.getByRole('button', { name: 'Pedir una cotización nueva' }))
  expect(await screen.findByText('Anotamos que quiere una cotización nueva.')).toBeVisible()
  expect(await screen.findByText('Pidió una cotización nueva. Aquí la verá cuando esté lista.')).toBeVisible()
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Pedir una cotización nueva' })).toBeNull())

  cleanup()
  const equipo = await montarEquipo('comercial', 'comercial', (c) => bandeja(c))
  expect(await fila()).toHaveTextContent('El cliente pide una cotización nueva')
  await equipo.user.click(await fila())
  expect(await screen.findByText('Administración la retira y manda otra.')).toBeVisible()
  expect(screen.getByText('El cliente la acepta en su portal.')).toBeVisible()
  expect(document.body.textContent).not.toContain('$')

  // Es solo una marca: si no se puede leer, la lista sale sin ella.
  cleanup()
  await montarEquipo('comercial', 'comercial', (c) => {
    const rpc = c.rpc.bind(c)
    vi.spyOn(c, 'rpc').mockImplementation(((f: string, a: never) => (f === 'cotizaciones_por_renovar' ? Promise.resolve(PERDIDA) : rpc(f, a))) as never)
    return bandeja(c)
  })
  expect(await fila()).not.toHaveTextContent('El cliente pide')
})

it('la solicitud dice de qué granja es, y si no viene no sale', async () => {
  const solicitud = { id: 's1', folio: 'PRUEBA01', estado: 'recibida', fecha_deseada: null, fecha_programada: null, creada_en: '2026-12-01T15:00:00Z', productos: [], lugar_entrega: null, notas: null, se_puede_cancelar: false, lineas: [] }
  const organizacion: OrganizacionPortal = { id: ORG, nombre: 'Cliente Inventado', tipo: 'productor', rol: 'cliente_usuario' }
  for (const extra of [{ granja: 'Corral Inventado' }, { granja: null }, {}]) {
    cleanup()
    const cliente = { rpc: async () => ({ data: { ...solicitud, ...extra }, error: null }) }
    render(
      <SesionContexto value={{ cliente } as unknown as EstadoSesion}>
        <ContextoPortal value={{ portal: { organizacion, organizaciones: [organizacion], elegir: () => {} }, aviso: null, revisar: async () => true }}>
          <MemoryRouter initialEntries={['/portal/solicitudes/s1']}>
            <Routes>
              <Route path="/portal/solicitudes/:id" element={<DetalleSolicitud />} />
            </Routes>
          </MemoryRouter>
        </ContextoPortal>
      </SesionContexto>,
    )
    const datos = within(await screen.findByRole('region', { name: 'Entrega' })).getAllByRole('term')
    expect(datos.map((d) => d.textContent)).toEqual(extra.granja ? ['Granja', 'La envió el'] : ['La envió el'])
  }
})
