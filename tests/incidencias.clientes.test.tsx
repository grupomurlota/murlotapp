/**
 * Casos de clientes (RF-POR-04, RF-POR-05 y RF-MAN-05) de punta a punta, sobre la base de demostración: el portal, la
 * bandeja del Mando y Centros con los permisos de verdad. Todo inventado.
 */
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter } from 'react-router'
import { App } from '../src/App'
import { abrirBaseDemo, type BaseDemo } from '../src/lib/demo/baseLocal'
import { CONTRASENA_DEMO, crearClienteDemo } from '../src/lib/demo/clienteDemo'
import { rutas, type RouterApp } from '../src/router'
import { guardarReporte, leerReporte } from '../src/features/portal/borradorReporte'

const id = (n: number) => `d0000000-0000-4000-8000-0000000000${n}`
const RED = null
const PERSONAS = [
  { id: id(11), email: 'direccion@ejemplo.test', nombre: 'Dirección Prueba', roles: [{ rol: 'direccion' as const, centroCodigo: RED }] },
  { id: id(12), email: 'comercial@ejemplo.test', nombre: 'Comercial Prueba', roles: [{ rol: 'comercial' as const, centroCodigo: RED }] },
  { id: id(13), email: 'responsable@ejemplo.test', nombre: 'Responsable Prueba', roles: [{ rol: 'responsable_centro' as const, centroCodigo: 'VER' as const }] },
  { id: id(18), email: 'mvz@ejemplo.test', nombre: 'MVZ Prueba', roles: [{ rol: 'mvz' as const, centroCodigo: RED }] },
  { id: id(14), email: 'logistica@ejemplo.test', nombre: 'Logística Prueba', roles: [{ rol: 'logistica' as const, centroCodigo: 'VER' as const }] },
]
let base: BaseDemo
let org = ''
type Demo = ReturnType<typeof crearClienteDemo>

const sql = async <T,>(texto: string, params: unknown[] = []) => (await base.db.query<T>(texto, params)).rows
const mensajes = (texto: string) => sql<{ id: string; incidencia_id: string; fotos: string[] }>('select id, incidencia_id, fotos from public.mensajes_incidencia where texto = $1', [texto])

beforeAll(async () => {
  base = await abrirBaseDemo({ enMemoria: true, personas: PERSONAS, generarDatos: async () => undefined })
  // La demostración trae uno inventado; aquí empieza sin él, como nace la base.
  await sql('update public.portal_config set telefono_atencion = null, horario_atencion = null where id')
  const { version } = (await sql<{ version: number }>('insert into public.avisos_privacidad (texto) values ($1) returning version', ['Aviso inventado para pruebas. '.repeat(10)]))[0]!
  org = (await sql<{ id: string }>(`insert into public.organizaciones (nombre, tipo) values ('Productor Inventado', 'productor') returning id`))[0]!.id
  await sql('insert into public.granjas_cliente (organizacion_id, nombre, paquete, centro_id) select $1, n, $2, (select id from public.centros where codigo = $3) from unnest($4::text[]) n', [
    org, 'autoconsumo', 'VER', ['Los Mezquites', 'El Tejocote'],
  ])
  await sql(`insert into auth.users (id, email, encrypted_password, raw_app_meta_data) values ($1::uuid, 'rosa@ejemplo.test', md5($1::text || ':' || $2::text), '{}')`, [id(15), CONTRASENA_DEMO])
  await sql(`insert into public.personas (id, nombre, correo, activa) values ($1, 'Rosa Prueba', 'rosa@ejemplo.test', true)`, [id(15)])
  await sql(`insert into public.membresias (persona_id, organizacion_id, rol, desde) values ($1, $2, 'cliente_admin', public.hoy_mx())`, [id(15), org])
  const direccion = await entrar('direccion')
  for (const { error } of [await direccion.rpc('cambiar_portal', { p_abrir: true }), await direccion.rpc('abrir_cliente', { p_org: org, p_abierto: true, p_bloques: null })])
    if (error) throw new Error(error.message)
  const rosa = await entrar('rosa')
  const { error } = await rosa.rpc('portal_aceptar_aviso', { p_version: version })
  if (error) throw new Error(error.message)
})
afterAll(async () => {
  cleanup()
  await base?.cerrar()
})
beforeEach(() => {
  // En la prueba no hay a dónde apuntar la miniatura.
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:prueba')
  // El celular redibuja cualquier foto.
  vi.stubGlobal('createImageBitmap', async () => ({ width: 40, height: 30, close: () => undefined }))
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      getContext = () => ({ fillStyle: '', fillRect: () => undefined, drawImage: () => undefined })
      convertToBlob = async () => new Blob([new Uint8Array(20)], { type: 'image/jpeg' })
    },
  )
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** Otra organización con el portal abierto, una sola granja, «La Única», y una persona que ya aceptó el aviso. */
async function otroCliente(n: number, quien: string, tipo: 'productor' | 'gobierno'): Promise<string> {
  const [otra] = await sql<{ id: string }>(`insert into public.organizaciones (nombre, tipo) values ($1, $2) returning id`, [`Cliente de ${quien} (inventado)`, tipo])
  await sql(`insert into public.granjas_cliente (organizacion_id, nombre, paquete, centro_id) select $1, 'La Única', 'autoconsumo', id from public.centros where codigo = 'VER'`, [otra!.id])
  await sql(`insert into auth.users (id, email, encrypted_password, raw_app_meta_data) values ($1::uuid, $3, md5($1::text || ':' || $2::text), '{}')`, [id(n), CONTRASENA_DEMO, `${quien}@ejemplo.test`])
  await sql(`insert into public.personas (id, nombre, correo, activa) values ($1, $2, $3, true)`, [id(n), `${quien} Prueba`, `${quien}@ejemplo.test`])
  await sql(`insert into public.membresias (persona_id, organizacion_id, rol, desde) values ($1, $2, 'cliente_admin', public.hoy_mx())`, [id(n), otra!.id])
  await (await entrar('direccion')).rpc('abrir_cliente', { p_org: otra!.id, p_abierto: true, p_bloques: null })
  const [aviso] = await sql<{ version: number }>('select max(version) as version from public.avisos_privacidad')
  await (await entrar(quien)).rpc('portal_aceptar_aviso', { p_version: aviso!.version })
  return otra!.id
}

async function entrar(quien: string): Promise<Demo> {
  const cliente = crearClienteDemo({ obtenerBase: async () => base })
  const { error } = await cliente.auth.signInWithPassword({ email: `${quien}@ejemplo.test`, password: CONTRASENA_DEMO })
  if (error) throw new Error(error.message)
  return cliente
}

/** La app completa. `fallas`: qué contesta una función en lugar de la base, una vez cada una. */
async function abrir(quien: string, ruta: string, fallas: Record<string, { error: unknown; guarda?: boolean }[]> = {}) {
  cleanup()
  const cliente = await entrar(quien)
  const rpc = cliente.rpc.bind(cliente)
  /** Con qué identificador se mandó cada mensaje. */
  const enviados: string[] = []
  cliente.rpc = (async (nombre: string, args?: never) => {
    if (nombre.endsWith('responder_incidencia')) enviados.push((args as unknown as { p: { id: string } }).p.id)
    const falla = fallas[nombre]?.shift()
    if (!falla) return rpc(nombre, args)
    if (falla.guarda) await rpc(nombre, args)
    return { data: null, error: falla.error }
  }) as unknown as Demo['rpc']
  const router = createMemoryRouter(rutas, { initialEntries: [ruta] }) as unknown as RouterApp
  render(<App cliente={cliente as never} router={router} />)
  return { user: userEvent.setup({ applyAccept: false }), router, cliente, enviados, donde: () => router.state.location.pathname + router.state.location.search }
}

const foto = () => new File([new Uint8Array(10)], 'foto.jpg', { type: 'image/jpeg' })
const boton = (name: string | RegExp) => screen.findByRole('button', { name })
const SIN_SENAL = { message: 'TypeError: Failed to fetch' }

describe('El cliente reporta un problema', () => {
  it('en tres pasos; con un error no pierde nada, y al enviar otra vez no se repite', async () => {
    const { user, donde } = await abrir('rosa', '/portal/incidencias/nueva?categoria=sanitaria', { portal_abrir_incidencia: [{ error: SIN_SENAL, guarda: true }] })
    expect(await screen.findByRole('radio', { name: /Salud de las aves/ })).toBeChecked()
    await screen.findByRole('radio', { name: 'No es de una granja' })
    await user.click(await boton('Siguiente'))
    expect(screen.getByText('Escriba qué pasa.')).toBeVisible()
    expect(screen.getByText('Elija la granja.')).toBeVisible()
    await user.click(screen.getByRole('radio', { name: 'Los Mezquites' }))
    await user.type(screen.getByLabelText(/Cuéntenos qué pasa/), 'Dos aves tristes')
    await user.click(await boton('Siguiente'))

    await user.upload(await screen.findByLabelText('Agregar fotos'), foto())
    expect(await screen.findByRole('img', { name: 'Foto 1' })).toBeInTheDocument()
    await user.click(await boton('Siguiente'))
    await user.click(await screen.findByRole('radio', { name: 'Es urgente' }))
    // Sin teléfono de atención, no manda llamar a ninguno.
    expect(screen.getByText('Envíelo y llame también a su contacto en Grupo Murlota.')).toBeVisible()
    await user.click(await boton('Enviar'))
    expect(await screen.findByText('No hay señal. Lo que escribió queda guardado en este celular: envíelo cuando vuelva. Las fotos no.')).toBeVisible()
    expect(donde()).toContain('paso=3')

    await user.click(await boton('Enviar'))
    expect(await screen.findByText('Recibimos su reporte')).toBeVisible()
    const guardados = await mensajes('Dos aves tristes')
    expect(guardados).toHaveLength(1)
    expect(guardados[0]!.fotos).toEqual([expect.stringMatching(new RegExp(`^${org}/${guardados[0]!.incidencia_id}/[0-9a-f-]+\\.jpg$`))])
    expect(donde()).toBe(`/portal/incidencias/${guardados[0]!.incidencia_id}`)
    expect(await sql('select urgencia, categoria from public.incidencias_cliente where organizacion_id = $1', [org])).toEqual([{ urgencia: 'urgente', categoria: 'sanitaria' }])
  })

  it('si el folio ya se usó, se intenta con otro identificador', async () => {
    const { user } = await abrir('rosa', '/portal/incidencias/nueva', { portal_abrir_incidencia: [{ error: { code: '23505', message: 'repetido' } }] })
    await user.click(await screen.findByRole('radio', { name: /Entrega/ }))
    await user.click(await screen.findByRole('radio', { name: 'El Tejocote' }))
    await user.type(screen.getByLabelText(/Cuéntenos qué pasa/), 'Falta un bulto')
    await user.click(await boton('Siguiente'))
    await user.click(await boton('Siguiente'))
    await user.click(await boton('Enviar'))
    expect(await screen.findByText('Recibimos su reporte')).toBeVisible()
    expect(await mensajes('Falta un bulto')).toHaveLength(1)
  })

  it('una foto que no se puede redibujar no se agrega', async () => {
    vi.stubGlobal('createImageBitmap', async () => {
      throw new Error('formato no soportado')
    })
    // jsdom no abre imágenes: la segunda vía, con <img>, tampoco puede.
    vi.stubGlobal('Image', undefined)
    const [caso] = await mensajes('Falta un bulto')
    const { user } = await abrir('rosa', `/portal/incidencias/${caso!.incidencia_id}`)
    await user.upload(await screen.findByLabelText('Agregar fotos'), foto())
    expect(await screen.findByText(/Esa foto no se pudo usar/)).toBeVisible()
    expect(screen.queryByRole('img', { name: 'Foto 1' })).toBeNull()
  })
})

describe('El equipo contesta', () => {
  it('en el Mando: respuesta sin repetir, pasa a «En atención», nota interna y resuelto', async () => {
    const { user } = await abrir('comercial', '/mando/clientes?parte=incidencias', { responder_incidencia: [{ error: SIN_SENAL, guarda: true }] })
    const lista = await screen.findByRole('list', { name: 'Casos' })
    const filas = within(lista).getAllByRole('link', { name: /Productor Inventado/ })
    expect(filas).toHaveLength(2)
    // Los dos esperan respuesta: va primero el urgente.
    expect(filas[0]).toHaveTextContent(/Salud de las aves.*Urgente.*Por contestar/)
    await user.click(filas[0]!)

    await user.type(await screen.findByLabelText(/^Respuesta/), 'Vamos mañana')
    await user.click(await boton('Enviar respuesta'))
    expect(await screen.findByText(/No hay señal/)).toBeVisible()
    expect(screen.getByLabelText(/^Respuesta/)).toHaveValue('Vamos mañana')
    await user.click(await boton('Enviar respuesta'))
    expect(await screen.findByText('Respuesta enviada.')).toBeVisible()
    expect(await mensajes('Vamos mañana')).toHaveLength(1)
    await waitFor(() => expect(screen.getByLabelText(/^Estado/)).toHaveValue('en_atencion'))

    await user.type(screen.getByLabelText(/^Nota nueva/), 'Llevar báscula')
    await user.click(await boton('Guardar nota'))
    expect(await screen.findByText('Llevar báscula')).toBeVisible()
    await user.selectOptions(screen.getByLabelText(/^Estado/), 'resuelta')
    await user.selectOptions(screen.getByLabelText(/^Lo atiende/), 'Comercial Prueba (tú)')
    await user.click(await boton('Guardar cambios'))
    expect(await screen.findByText('Cambios guardados.')).toBeVisible()
    expect(await sql(`select estado, asignada_a from public.incidencias_cliente where categoria = 'sanitaria' and organizacion_id = $1`, [org])).toEqual([{ estado: 'resuelta', asignada_a: id(12) }])
  })

  it('en Centros: Logística contesta entregas y lo escrito se queda en el celular; el responsable solo ve', async () => {
    const [caso] = await mensajes('Falta un bulto')
    const primera = await abrir('logistica', '/centros/clientes')
    const fila = await screen.findByRole('link', { name: /El Tejocote/ })
    expect(screen.queryByRole('link', { name: /Los Mezquites/ })).toBeNull()
    // Las solicitudes de esas granjas van en la misma página.
    expect(screen.getByRole('region', { name: 'Solicitudes' })).toBeVisible()
    await primera.user.click(fila)
    await primera.user.type(await screen.findByLabelText(/^Respuesta/), 'Sale el jueves')

    const segunda = await abrir('logistica', '/centros/clientes')
    expect(await screen.findByText('Respuesta sin enviar')).toBeVisible()
    await segunda.user.click(screen.getByRole('link', { name: /El Tejocote/ }))
    expect(await screen.findByLabelText(/^Respuesta/)).toHaveValue('Sale el jueves')
    await segunda.user.click(await boton('Enviar respuesta'))
    expect(await screen.findByText('Respuesta enviada.')).toBeVisible()
    expect(await mensajes('Sale el jueves')).toHaveLength(1)

    await abrir('responsable', `/centros/clientes/${caso!.incidencia_id}`)
    expect(await screen.findByText(/Tú solo lo puedes ver/)).toBeVisible()
    expect(screen.getByText('Sale el jueves')).toBeVisible()
    expect(screen.queryByRole('button', { name: /Enviar|Guardar/ })).toBeNull()
  })

  it('Dirección pone los tiempos objetivo y no contesta', async () => {
    const { user } = await abrir('direccion', '/mando/clientes?parte=incidencias')
    await user.click(await screen.findByText('Tiempo objetivo'))
    await user.type(screen.getByLabelText(/Entrega/), '24')
    await user.click(await boton('Guardar tiempos'))
    expect(await screen.findByText('Guardamos los tiempos.')).toBeVisible()
    expect(await sql(`select horas from public.objetivos_respuesta where categoria = 'entrega'`)).toEqual([{ horas: 24 }])
    await user.click(screen.getByRole('link', { name: /Entrega/ }))
    expect(await screen.findByText(/Tú solo lo puedes ver/)).toBeVisible()
  })
})

it('el cliente ve que le respondieron, y al quedar resuelto lo califica y lo cierra', async () => {
  const { user } = await abrir('rosa', '/portal')
  const barra = within(await screen.findByRole('navigation', { name: 'Secciones del portal' }))
  expect(await screen.findByText('2 casos con respuesta nueva')).toBeVisible()
  await user.click(barra.getByRole('link', { name: 'Incidencias. Le respondieron' }))
  const fila = await screen.findByRole('link', { name: /Salud de las aves/ })
  expect(fila).toHaveTextContent(/Le respondieron.*Resuelto/)
  await user.click(fila)
  expect(await screen.findByText('Vamos mañana')).toBeVisible()
  expect(screen.queryByText('Llevar báscula')).toBeNull()
  await user.click(screen.getByRole('radio', { name: '5' }))
  await user.click(await boton('Sí, cerrar el caso'))
  expect(await screen.findByText('Gracias. Este caso quedó cerrado.')).toBeVisible()
  expect(screen.queryByLabelText(/Su mensaje/)).toBeNull()
  // Al regresar a la lista ya sale cerrado, sin recargar la app.
  await user.click(screen.getByRole('link', { name: 'Volver a Incidencias' }))
  await user.click(await screen.findByText('Cerrados'))
  expect(screen.getByRole('link', { name: /Salud de las aves/ })).toHaveTextContent('Cerrado')
  expect(await sql(`select estado, calificacion from public.incidencias_cliente where categoria = 'sanitaria' and organizacion_id = $1`, [org])).toEqual([{ estado: 'cerrada', calificacion: 5 }])

  // Ya lo leyó: el otro caso sigue marcado, este no.
  await abrir('rosa', '/portal/incidencias')
  expect(await screen.findByRole('link', { name: /Entrega/ })).toHaveTextContent('Le respondieron')
  await user.click(screen.getByText('Cerrados'))
  expect(screen.getByRole('link', { name: /Salud de las aves/ })).not.toHaveTextContent('Le respondieron')
})

it('un gobierno reporta un problema sin que se le pregunte ni se le nombre una granja', async () => {
  const suya = await otroCliente(17, 'gregorio', 'gobierno')
  const { user } = await abrir('gregorio', '/portal/incidencias/nueva?categoria=entrega')
  await user.type(await screen.findByLabelText(/Cuéntenos qué pasa/), 'Faltó una entrega')
  await user.click(await boton('Siguiente'))
  await user.click(await boton('Siguiente'))
  await user.click(await boton('Enviar'))
  expect(await screen.findByText('Recibimos su reporte')).toBeVisible()
  expect(document.body).not.toHaveTextContent('La Única')
  expect(await sql('select granja_id from public.incidencias_cliente where organizacion_id = $1', [suya])).toEqual([{ granja_id: null }])
})

describe('Reportar con señal que va y viene', () => {
  const sinGranjas = () => ({ portal_mi_granja: [{ error: SIN_SENAL }] })

  it('si cambió algo después de un envío sin respuesta, abre el caso que sí llegó en lugar de crear otro', async () => {
    const { user, donde } = await abrir('rosa', '/portal/incidencias/nueva?categoria=calidad', { ...sinGranjas(), portal_abrir_incidencia: [{ error: SIN_SENAL, guarda: true }] })
    await screen.findByText(/No pudimos traer sus granjas/)
    await user.type(screen.getByLabelText(/Cuéntenos qué pasa/), 'Bolsas rotas')
    await user.click(await boton('Siguiente'))
    await user.click(await boton('Siguiente'))
    // Al enviar ya se pueden traer: tiene varias y falta elegir.
    await user.click(await boton('Enviar'))
    expect(await screen.findByText('Elija la granja.')).toBeVisible()
    await user.click(screen.getByRole('radio', { name: 'Los Mezquites' }))
    await user.click(await boton('Siguiente'))
    await user.click(await boton('Siguiente'))
    await user.click(await boton('Enviar'))
    expect(await screen.findByText(/No hay señal/)).toBeVisible()

    await user.click(screen.getByRole('radio', { name: 'Es urgente' }))
    await user.click(await boton('Enviar'))
    expect(await screen.findByText('Su primer envío sí llegó, sin sus últimos cambios')).toBeVisible()
    const guardados = await mensajes('Bolsas rotas')
    expect(guardados).toHaveLength(1)
    expect(donde()).toBe(`/portal/incidencias/${guardados[0]!.incidencia_id}`)
  })

  it('si el primer envío no llegó, se envía con los cambios', async () => {
    const { user } = await abrir('rosa', '/portal/incidencias/nueva?categoria=calidad', { portal_abrir_incidencia: [{ error: SIN_SENAL }] })
    await user.click(await screen.findByRole('radio', { name: 'Los Mezquites' }))
    await user.type(screen.getByLabelText(/Cuéntenos qué pasa/), 'Sacos mojados')
    await user.click(await boton('Siguiente'))
    await user.click(await boton('Siguiente'))
    await user.click(await boton('Enviar'))
    expect(await screen.findByText(/No hay señal/)).toBeVisible()
    await user.click(screen.getByRole('radio', { name: 'Es urgente' }))
    await user.click(await boton('Enviar'))
    expect(await screen.findByText('Recibimos su reporte')).toBeVisible()
    const guardados = await mensajes('Sacos mojados')
    expect(guardados).toHaveLength(1)
    expect(await sql('select urgencia from public.incidencias_cliente where id = $1', [guardados[0]!.incidencia_id])).toEqual([{ urgencia: 'urgente' }])
  })

  it('con una sola granja, el caso la lleva aunque la lista haya fallado al abrir', async () => {
    await otroCliente(16, 'julia', 'productor')
    const { user } = await abrir('julia', '/portal/incidencias/nueva?categoria=entrega', sinGranjas())
    await screen.findByText(/No pudimos traer sus granjas/)
    await user.type(screen.getByLabelText(/Cuéntenos qué pasa/), 'No llegó el pedido')
    await user.click(await boton('Siguiente'))
    await user.click(await boton('Siguiente'))
    await user.click(await boton('Enviar'))
    expect(await screen.findByText('Recibimos su reporte')).toBeVisible()
    await abrir('logistica', '/centros/clientes')
    expect(await screen.findByRole('link', { name: /La Única/ })).toBeVisible()
  })
})

describe('Contestar con señal que va y viene', () => {
  const abrirCaso = async (fallas: Parameters<typeof abrir>[2]) => {
    const [caso] = await mensajes('Falta un bulto')
    const montado = await abrir('rosa', `/portal/incidencias/${caso!.incidencia_id}`, fallas)
    return { ...montado, campo: await screen.findByLabelText(/^Su mensaje/) }
  }

  it('si cambió lo escrito y el anterior sí llegó, no lo envía: enseña la conversación y lo dice', async () => {
    const { user, campo, enviados } = await abrirCaso({ portal_responder_incidencia: [{ error: SIN_SENAL, guarda: true }] })
    await user.type(campo, 'Llegó mojado')
    await user.click(await boton('Enviar mensaje'))
    expect(await screen.findByText(/No hay señal/)).toBeVisible()
    await user.type(campo, ' y abierto')
    await user.click(await boton('Enviar mensaje'))
    expect(await screen.findByText('Su mensaje anterior sí llegó. Revise la conversación y envíe este solo si hace falta.')).toBeVisible()
    expect(await screen.findByText('Llegó mojado')).toBeVisible()
    expect(campo).toHaveValue('Llegó mojado y abierto')
    expect(await mensajes('Llegó mojado y abierto')).toHaveLength(0)
    expect(enviados).toHaveLength(1)

    await user.click(await boton('Enviar mensaje'))
    expect(await screen.findByText(/^Enviamos su mensaje/)).toBeVisible()
    expect(await mensajes('Llegó mojado')).toHaveLength(1)
    expect(await mensajes('Llegó mojado y abierto')).toHaveLength(1)
    expect(enviados[1]).not.toBe(enviados[0])
  })

  it('si no llegó, lo nuevo ocupa su lugar con el mismo identificador; repetirlo sin cambios, también', async () => {
    const { user, campo, enviados } = await abrirCaso({ portal_responder_incidencia: [{ error: SIN_SENAL }, { error: SIN_SENAL }] })
    await user.type(campo, 'Faltan dos')
    for (const veces of [1, 2]) {
      await user.click(await boton('Enviar mensaje'))
      await waitFor(() => expect(enviados).toHaveLength(veces))
      expect(await screen.findByText(/No hay señal/)).toBeVisible()
    }
    await user.type(campo, ' bultos')
    await user.click(await boton('Enviar mensaje'))
    expect(await screen.findByText(/^Enviamos su mensaje/)).toBeVisible()
    expect(await mensajes('Faltan dos')).toHaveLength(0)
    expect(await mensajes('Faltan dos bultos')).toHaveLength(1)
    expect(new Set(enviados).size).toBe(1)
  })

  it('si no se pudo preguntar, no envía y lo escrito se queda', async () => {
    const fallas = { portal_responder_incidencia: [{ error: SIN_SENAL, guarda: true }], portal_incidencia: [] as { error: unknown }[] }
    const { user, campo, enviados } = await abrirCaso(fallas)
    await user.type(campo, 'Ya vinieron')
    await user.click(await boton('Enviar mensaje'))
    expect(await screen.findByText(/No hay señal/)).toBeVisible()
    await user.type(campo, ' ayer')
    fallas.portal_incidencia.push({ error: SIN_SENAL })
    await user.click(await boton('Enviar mensaje'))
    await waitFor(() => expect(fallas.portal_incidencia).toHaveLength(0))
    expect(await screen.findByText(/No hay señal/)).toBeVisible()
    expect(campo).toHaveValue('Ya vinieron ayer')
    expect(enviados).toHaveLength(1)
    // Al volver la señal pregunta por el mismo.
    await user.click(await boton('Enviar mensaje'))
    expect(await screen.findByText(/^Su mensaje anterior sí llegó/)).toBeVisible()
  })

  it('si el anterior llega justo después de preguntar, no dice que se envió lo nuevo', async () => {
    const [caso] = await mensajes('Falta un bulto')
    const { user, campo, enviados, cliente } = await abrirCaso({ portal_responder_incidencia: [{ error: SIN_SENAL }] })
    await user.type(campo, 'Son tres')
    await user.click(await boton('Enviar mensaje'))
    expect(await screen.findByText(/No hay señal/)).toBeVisible()
    await user.type(campo, ' cajas')
    // El primer envío venía atrasado: entra después de preguntar y antes del segundo.
    const rpc = cliente.rpc
    cliente.rpc = (async (nombre: string, args?: never) => {
      if (nombre === 'portal_responder_incidencia') {
        cliente.rpc = rpc
        await rpc(nombre as never, { p: { id: enviados[0], incidencia_id: caso!.incidencia_id, texto: 'Son tres', fotos: [] } } as never)
      }
      return rpc(nombre as never, args)
    }) as unknown as Demo['rpc']
    await user.click(await boton('Enviar mensaje'))
    expect(await screen.findByText(/^Su mensaje anterior sí llegó/)).toBeVisible()
    expect(screen.queryByText(/^Enviamos su mensaje/)).toBeNull()
    expect(campo).toHaveValue('Son tres cajas')
    expect(await mensajes('Son tres')).toHaveLength(1)
    expect(await mensajes('Son tres cajas')).toHaveLength(0)
  })

  it('una nota interna corregida después de perder la respuesta no queda dos veces', async () => {
    const [caso] = await mensajes('Falta un bulto')
    const { user, cliente } = await abrir('comercial', `/mando/clientes?parte=incidencias&caso=${caso!.incidencia_id}`)
    const campo = await screen.findByLabelText(/^Nota nueva/)
    const from = cliente.from.bind(cliente)
    cliente.from = ((tabla: string) => {
      const consulta = from(tabla as never) as unknown as { insert: (fila: unknown) => PromiseLike<unknown> }
      if (tabla !== 'notas_incidencia') return consulta
      const insert = consulta.insert.bind(consulta)
      return Object.assign(consulta, {
        insert: async (fila: unknown) => {
          cliente.from = from as never
          await insert(fila)
          return { data: null, error: SIN_SENAL }
        },
      })
    }) as never
    await user.type(campo, 'Llamar el lunes')
    await user.click(await boton('Guardar nota'))
    expect(await screen.findByText(/No hay señal/)).toBeVisible()
    await user.type(campo, ' temprano')
    await user.click(await boton('Guardar nota'))
    expect(await screen.findByText('Tu nota anterior sí se guardó. Revísala arriba y guarda esta solo si hace falta.')).toBeVisible()
    expect(await screen.findByText('Llamar el lunes')).toBeVisible()
    expect(await sql('select texto from public.notas_incidencia where incidencia_id = $1', [caso!.incidencia_id])).toEqual([{ texto: 'Llamar el lunes' }])
  })

  it('al equipo también se lo dice, y el caso queda «En atención»', async () => {
    const [caso] = await mensajes('Bolsas rotas')
    const estado = () => sql('select estado from public.incidencias_cliente where id = $1', [caso!.incidencia_id])
    expect(await estado()).toEqual([{ estado: 'abierta' }])
    const { user } = await abrir('comercial', `/mando/clientes?parte=incidencias&caso=${caso!.incidencia_id}`, { responder_incidencia: [{ error: SIN_SENAL, guarda: true }] })
    const campo = await screen.findByLabelText(/^Respuesta/)
    await user.type(campo, 'Se las cambiamos')
    await user.click(await boton('Enviar respuesta'))
    expect(await screen.findByText(/No hay señal/)).toBeVisible()
    await user.type(campo, ' el lunes')
    await user.click(await boton('Enviar respuesta'))
    expect(await screen.findByText('Tu respuesta anterior sí llegó. Revisa la conversación y envía esta solo si hace falta.')).toBeVisible()
    expect(await mensajes('Se las cambiamos el lunes')).toHaveLength(0)
    expect(await estado()).toEqual([{ estado: 'en_atencion' }])
  })
})

it('una dirección de caso mal copiada dice que no se encontró', async () => {
  await abrir('rosa', '/portal/incidencias/no-existe')
  expect(await screen.findByText('No encontramos este caso')).toBeVisible()
})

describe('Un caso a petición del cliente', () => {
  const BANDEJA = '/mando/clientes?parte=incidencias'
  const llenar = async (user: ReturnType<typeof userEvent.setup>, texto: string) => {
    await user.selectOptions(await screen.findByLabelText('Cliente'), 'Productor Inventado')
    await user.selectOptions(await screen.findByLabelText(/^Granja/), 'El Tejocote')
    await user.click(screen.getByRole('radio', { name: 'Llamada' }))
    await user.selectOptions(screen.getByLabelText('¿De qué se trata?'), 'Salud de las aves')
    await user.type(screen.getByLabelText('¿Qué contó el cliente?'), texto)
  }

  it('Dirección no lo registra; el MVZ, solo de lo que atiende', async () => {
    await abrir('direccion', BANDEJA)
    await screen.findByRole('list', { name: 'Casos' })
    expect(screen.queryByRole('button', { name: 'Registrar un caso' })).toBeNull()

    const { user } = await abrir('mvz', BANDEJA)
    await user.click(await boton('Registrar un caso'))
    expect(within(screen.getByLabelText('¿De qué se trata?')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Elige una opción', 'Salud de las aves', 'Producción de huevo'])
    expect(screen.getByText('Solo puedes registrar lo que tú atiendes. Lo demás lo registra Comercial.')).toBeVisible()
    await user.click(await boton('Cancelar'))
    expect(await boton('Registrar un caso')).toHaveFocus()
  })

  it('se registra, se abre, y el cliente lo lee como suyo sin el nombre de quien lo anotó', async () => {
    const { user, donde } = await abrir('comercial', BANDEJA)
    await user.click(await boton('Registrar un caso'))
    expect(screen.queryByRole('list', { name: 'Casos' })).toBeNull()
    await user.click(await boton('Registrar el caso'))
    for (const falta of ['Elige el cliente.', 'Elige cómo llegó.', 'Elige de qué se trata.', 'Escribe qué contó el cliente.']) expect(screen.getByText(falta)).toBeVisible()
    await llenar(user, 'Contó que no comen')
    expect(screen.getAllByRole('button').filter((b) => b.className.includes('bg-yema '))).toHaveLength(1)
    await user.click(await boton('Registrar el caso'))
    expect(await screen.findByText(/^Registramos el caso I-[0-9A-F]{8}\. Falta contestarlo\.$/)).toBeVisible()
    expect(await screen.findByText('por teléfono, lo registró Comercial Prueba')).toBeVisible()
    expect(await screen.findByText('Cliente, por teléfono')).toBeVisible()
    const [caso] = await mensajes('Contó que no comen')
    expect(donde()).toBe(`${BANDEJA}&caso=${caso!.incidencia_id}`)

    const portal = await abrir('rosa', '/portal/incidencias')
    await portal.user.click(await screen.findByRole('link', { name: /Registrado por Murlota a su petición/ }))
    expect(await screen.findByText(/^Lo registramos a su petición, por teléfono, hoy a las/)).toBeVisible()
    expect(screen.getByText('Lo que nos contó')).toBeVisible()
    await portal.user.type(screen.getByLabelText(/^Su mensaje/), 'Ya comen')
    await portal.user.click(await boton('Enviar mensaje'))
    // Lo que escribe el cliente se firma como siempre.
    expect(await screen.findByText('Ya comen')).toBeVisible()
    expect(screen.getAllByText('Lo que nos contó')).toHaveLength(1)
    expect(document.body).not.toHaveTextContent('Comercial')
  })

  it('si se perdió la respuesta y cambió algo, abre el que sí llegó en lugar de crear otro', async () => {
    const { user } = await abrir('comercial', BANDEJA, { registrar_incidencia: [{ error: SIN_SENAL, guarda: true }] })
    await user.click(await boton('Registrar un caso'))
    await llenar(user, 'Dos aves cojean')
    await user.click(await boton('Registrar el caso'))
    expect(await screen.findByText(/No hay conexión/)).toBeVisible()
    expect(screen.getByLabelText('¿Qué contó el cliente?')).toHaveValue('Dos aves cojean')
    await user.click(screen.getByRole('radio', { name: 'Sí' }))
    await user.click(await boton('Registrar el caso'))
    expect(await screen.findByText('Tu primer envío sí llegó, sin tus últimos cambios.')).toBeVisible()
    expect(await screen.findByText('Dos aves cojean')).toBeVisible()
    expect(await mensajes('Dos aves cojean')).toHaveLength(1)
  })
})

describe('El reporte se queda en el celular', () => {
  const NUEVA = '/portal/incidencias/nueva'
  const RETOMADO = /^Aquí está lo que escribió el \d+ de \p{L}+ de \d{4}\. Las fotos no se guardan: agréguelas otra vez\.$/u
  const campo = () => screen.findByLabelText(/Cuéntenos qué pasa/)
  beforeEach(() => localStorage.clear())

  async function escribir(texto: string, fallas: Parameters<typeof abrir>[2] = {}) {
    const montado = await abrir('rosa', `${NUEVA}?categoria=equipo`, fallas)
    await montado.user.click(await screen.findByRole('radio', { name: 'El Tejocote' }))
    await montado.user.type(await campo(), texto)
    return montado
  }
  async function enviar(user: Awaited<ReturnType<typeof abrir>>['user']) {
    await user.click(await boton('Siguiente'))
    await user.click(await boton('Siguiente'))
    await user.click(await boton('Enviar'))
  }

  it('al volver a abrir la app sigue ahí, se dice en Inicio y en Incidencias, y se puede empezar de nuevo', async () => {
    await escribir('Se rompió el bebedero')
    await abrir('rosa', '/portal')
    expect(await screen.findByText('Tiene un reporte sin enviar')).toBeVisible()
    const { user, donde } = await abrir('rosa', '/portal/incidencias')
    await user.click(await screen.findByRole('link', { name: 'Seguir con el reporte' }))
    expect(donde()).toBe(NUEVA)
    expect(await campo()).toHaveValue('Se rompió el bebedero')
    expect(screen.getByRole('radio', { name: /Equipo/ })).toBeChecked()
    expect(await screen.findByRole('radio', { name: 'El Tejocote' })).toBeChecked()
    expect(screen.getByText(RETOMADO)).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Empezar de nuevo' }))
    expect(document.querySelectorAll('.bg-yema')).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(await campo()).toHaveValue('Se rompió el bebedero')
    await user.click(screen.getByRole('button', { name: 'Empezar de nuevo' }))
    await user.click(screen.getByRole('button', { name: 'Sí, borrar lo escrito' }))
    expect(await campo()).toHaveValue('')
    expect(screen.queryByText(RETOMADO)).toBeNull()
    expect(leerReporte(id(15), org)).toBeNull()
  })

  it('no lo ve otra persona', async () => {
    await escribir('Solo de Rosa')
    await abrir('gregorio', '/portal/incidencias')
    expect(await screen.findByRole('link', { name: 'Reportar un problema' })).toBeVisible()
    expect(screen.queryByText('Tiene un reporte sin enviar')).toBeNull()
  })

  it.each([false, true])('si se perdió la respuesta y se cerró la app, enviarlo otra vez no abre otro caso (con fotos: %s)', async (conFoto) => {
    const texto = conFoto ? 'Motor quemado con foto' : 'Motor quemado'
    const primera = await escribir(texto, { portal_abrir_incidencia: [{ error: SIN_SENAL, guarda: true }] })
    if (conFoto) {
      await primera.user.click(await boton('Siguiente'))
      await primera.user.upload(await screen.findByLabelText('Agregar fotos'), foto())
      await screen.findByRole('img', { name: 'Foto 1' })
      await primera.user.click(await boton('Siguiente'))
      await primera.user.click(await boton('Enviar'))
    } else await enviar(primera.user)
    expect(await screen.findByText(/queda guardado en este celular/)).toBeVisible()

    const { user, donde } = await abrir('rosa', NUEVA)
    expect(await campo()).toHaveValue(texto)
    await screen.findByRole('radio', { name: 'El Tejocote' })
    await enviar(user)
    expect(await screen.findByText('Recibimos su reporte')).toBeVisible()
    const guardados = await mensajes(texto)
    expect(guardados).toHaveLength(1)
    expect(guardados[0]!.fotos).toHaveLength(conFoto ? 1 : 0)
    expect(donde()).toBe(`/portal/incidencias/${guardados[0]!.incidencia_id}`)
    expect(leerReporte(id(15), org)).toBeNull()
  })

  it('si después de volver cambió algo, abre el que sí llegó y lo dice', async () => {
    const primera = await escribir('Foco fundido', { portal_abrir_incidencia: [{ error: SIN_SENAL, guarda: true }] })
    await enviar(primera.user)
    await screen.findByText(/queda guardado en este celular/)
    const { user } = await abrir('rosa', NUEVA)
    await user.type(await campo(), ' y cable suelto')
    await screen.findByRole('radio', { name: 'El Tejocote' })
    await enviar(user)
    expect(await screen.findByText('Su primer envío sí llegó, sin sus últimos cambios')).toBeVisible()
    expect(await mensajes('Foco fundido')).toHaveLength(1)
    expect(await mensajes('Foco fundido y cable suelto')).toHaveLength(0)
  })

  it('si la sesión vence sola se queda; al tocar «Salir» se borra', async () => {
    const primera = await escribir('Puerta floja')
    await act(async () => void (await primera.cliente.auth.signOut()))
    await waitFor(() => expect(primera.donde()).toMatch(/^\/entrar/))
    expect(leerReporte(id(15), org)?.texto).toBe('Puerta floja')

    const { user } = await abrir('rosa', '/salir')
    await user.click(await boton('Salir'))
    await waitFor(() => expect(leerReporte(id(15), org)).toBeNull())
    // Un envío que contesta después de salir no lo vuelve a dejar.
    expect(guardarReporte(id(15), org, { categoria: null, granja: null, texto: 'Tarde', urgencia: 'normal', fecha: '', intento: null, sinRespuesta: false })).toBe(false)
    expect(leerReporte(id(15), org)).toBeNull()
  })

  it('si el celular no lo pudo guardar, no dice que quedó guardado', async () => {
    const { user } = await escribir('Techo roto', { portal_abrir_incidencia: [{ error: SIN_SENAL }] })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('lleno')
    })
    await enviar(user)
    expect(await screen.findByText(/Lo que escribió sigue aquí mientras no salga de esta pantalla/)).toBeVisible()
  })
})

it('con teléfono de atención, un caso urgente dice a dónde llamar, también después de enviarlo', async () => {
  localStorage.clear()
  await sql(`update public.portal_config set telefono_atencion = '5500000000', horario_atencion = 'De 9 a 5' where id`)
  try {
    const { user } = await abrir('rosa', '/portal/incidencias/nueva?categoria=seguridad')
    await user.click(await screen.findByRole('radio', { name: 'No es de una granja' }))
    await user.type(screen.getByLabelText(/Cuéntenos qué pasa/), 'Cerca caída')
    await user.click(await boton('Siguiente'))
    await user.click(await boton('Siguiente'))
    expect(screen.queryByRole('link', { name: /Llamar al/ })).toBeNull()
    await user.click(await screen.findByRole('radio', { name: 'Es urgente' }))
    expect(screen.getByText('Envíelo y llame también por teléfono.')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Llamar al 55 0000 0000' })).toHaveAttribute('href', 'tel:+525500000000')
    expect(screen.getByText('Horario: De 9 a 5')).toBeVisible()
    await user.click(await boton('Enviar'))
    expect(await screen.findByText('Recibimos su reporte')).toBeVisible()
    expect(screen.getByText('Como es urgente, llame también por teléfono.')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Llamar al 55 0000 0000' })).toBeVisible()
    // Ya resuelto, no.
    const [caso] = await mensajes('Cerca caída')
    await sql(`update public.incidencias_cliente set estado = 'resuelta' where id = $1`, [caso!.incidencia_id])
    await abrir('rosa', `/portal/incidencias/${caso!.incidencia_id}`)
    expect(await screen.findByRole('heading', { name: '¿Quedó resuelto?' })).toBeVisible()
    expect(screen.queryByText(/Como es urgente/)).toBeNull()
  } finally {
    await sql('update public.portal_config set telefono_atencion = null, horario_atencion = null where id')
  }
})
