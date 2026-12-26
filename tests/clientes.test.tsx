import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router'
import { onTestFinished, vi } from 'vitest'
import { PaginaClientes } from '../src/features/clientes/PaginaClientes'
import { nombresParecidos, queLeFalta, type EstadoCuentaCliente, type Preparacion } from '../src/features/clientes/datosClientes'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import { membresia } from './apoyo/clienteFalso'

/** Datos inventados para pruebas (nunca clientes reales). */
const ORG = '00000000-0000-4000-8000-0000000000a1'
const GRANJA = '00000000-0000-4000-8000-0000000000b1'
const TEXTO = 'Aviso de privacidad inventado para las pruebas. '.repeat(6).trim()

const organizacion = { id: ORG, nombre: 'Granja Prueba Uno', tipo: 'productor', municipio: 'Municipio Prueba', estado: null, contacto_principal: null, activa: true }
const granja = {
  id: GRANJA,
  organizacion_id: ORG,
  nombre: 'Corral de Prueba',
  paquete: 'autoconsumo',
  aves_entregadas: 30,
  fecha_entrega: '2026-03-02',
  fecha_nacimiento_aves: null,
  centro_id: null,
  municipio: null,
  estado: null,
  estado_granja: 'activa',
}
const aviso = { version: 1, texto: TEXTO, publicado_en: '2026-03-01T18:00:00Z' }

type Fila = Record<string, unknown>
interface Escritura {
  tabla: string
  operacion: 'insert' | 'update'
  datos: Fila
  id: unknown
}

/** Cliente de Supabase simulado: guarda en memoria y anota lo que la app escribe y las funciones que llama. */
function crearBase(cambios: Record<string, Fila[]> = {}) {
  const tablas: Record<string, Fila[]> = {
    organizaciones: [organizacion],
    avisos_privacidad: [aviso],
    portal_config: [{ abierto: false }],
    clientes_portal: [],
    granjas_cliente: [granja],
    seguimientos_granja: [],
    planes_vacunacion: [
      { nombre: 'Vacuna Inventada', semana_edad: 0, activo: true },
      { nombre: 'Refuerzo Inventado', semana_edad: 6, activo: true },
      { nombre: 'Vacuna Retirada', semana_edad: 8, activo: false },
    ],
    ...cambios,
  }
  const escrituras: Escritura[] = []
  const llamadas: [string, unknown][] = []
  /** Lo que contesta la siguiente escritura en lugar de guardar bien. */
  const falla: { siguiente: { error: unknown; seGuardo: boolean } | null } = { siguiente: null }

  const from = (tabla: string) => {
    const filtros: [string, unknown][] = []
    let escritura: Escritura | null = null
    const resolver = () => {
      const filas = (tablas[tabla] ??= [])
      if (!escritura) return { data: filas.filter((f) => filtros.every(([c, v]) => f[c] === v)), error: null }
      escritura.id = escritura.datos.id ?? filtros.find(([c]) => c === 'id')?.[1]
      escrituras.push(escritura)
      const existe = filas.find((f) => f.id === escritura?.id)
      const f = falla.siguiente
      falla.siguiente = null
      if (escritura.operacion === 'insert' && existe) return { data: null, error: { code: '23505', message: 'duplicate key' } }
      if (!f || f.seGuardo) {
        if (existe) Object.assign(existe, escritura.datos)
        else filas.push({ ...escritura.datos })
      }
      return f ? { data: null, error: f.error } : { data: filas.filter((x) => x.id === escritura?.id), error: null }
    }
    const escribir = (operacion: Escritura['operacion']) => (datos: Fila) => {
      escritura = { tabla, operacion, datos, id: null }
      return consulta
    }
    const consulta: Record<string, unknown> = {
      insert: escribir('insert'),
      update: escribir('update'),
      eq: (columna: string, valor: unknown) => {
        filtros.push([columna, valor])
        return consulta
      },
      then: (bien: (r: unknown) => unknown, mal?: (e: unknown) => unknown) => Promise.resolve(resolver()).then(bien, mal),
    }
    for (const paso of ['select', 'neq', 'is', 'in', 'order', 'limit', 'range']) consulta[paso] = () => consulta
    return consulta
  }
  /** Lo que contesta `preparacion_del_portal`; nulo: la base todavía no la tiene. */
  const preparacion: { filas: Preparacion[] | null; error?: unknown } = { filas: null }
  const rpc = async (nombre: string, parametros: Record<string, unknown>) => {
    if (nombre === 'preparacion_del_portal' && preparacion.error) return { data: null, error: preparacion.error }
    if (nombre === 'preparacion_del_portal') return preparacion.filas ? { data: preparacion.filas, error: null } : { data: null, error: { code: 'PGRST202', message: 'no existe' } }
    llamadas.push([nombre, parametros])
    if (nombre === 'publicar_aviso_privacidad') tablas.avisos_privacidad = [{ ...aviso, texto: parametros.p_texto }]
    if (nombre === 'fijar_contacto_portal') tablas.portal_config = [{ ...tablas.portal_config[0], telefono_atencion: parametros.p_telefono || null, horario_atencion: parametros.p_horario || null }]
    if (nombre === 'cambiar_portal') tablas.portal_config = [{ abierto: parametros.p_abrir }]
    if (nombre === 'aprobar_vacunas_portal') tablas.portal_config = [{ ...tablas.portal_config[0], vacunas_aprobadas: parametros.p }]
    return { data: null, error: null }
  }
  return { cliente: { from, rpc } as unknown as SupabaseClient, tablas, escrituras, llamadas, falla, preparacion }
}

function montar(rol: string, base: ReturnType<typeof crearBase>, ruta = '/mando/clientes') {
  const sesion = { cliente: base.cliente, roles: [rol], membresias: [membresia(rol)], centros: [] } as unknown as EstadoSesion
  render(
    <SesionContexto value={sesion}>
      <MemoryRouter initialEntries={[ruta]}>
        <PaginaClientes />
      </MemoryRouter>
    </SesionContexto>,
  )
  return userEvent.setup()
}

const FICHA = `/mando/clientes?cliente=${ORG}`
const APERTURA = '/mando/clientes?parte=apertura'

describe('Mando · Clientes', () => {
  it('Comercial da de alta un cliente y no ve la apertura', async () => {
    const base = crearBase()
    const usuario = montar('comercial', base, APERTURA)
    await usuario.click(await screen.findByRole('button', { name: 'Dar de alta un cliente' }))
    expect(screen.queryByRole('link', { name: 'Apertura del portal' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Aviso de privacidad' })).toBeNull()

    await usuario.type(screen.getByLabelText('Nombre del cliente'), 'Cooperativa Ejemplo')
    await usuario.selectOptions(screen.getByLabelText('Tipo de cliente'), 'Productor')
    await usuario.click(screen.getByRole('button', { name: 'Guardar cliente' }))

    expect(await screen.findByText('Dimos de alta al cliente.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Cooperativa Ejemplo' })).toBeInTheDocument()
    expect(base.escrituras).toHaveLength(1)
    expect(base.escrituras[0]).toMatchObject({ tabla: 'organizaciones', operacion: 'insert', datos: { nombre: 'Cooperativa Ejemplo', tipo: 'productor', activa: true } })
  })

  it('sin aviso publicado no hay alta, y dice quién lo publica', async () => {
    montar('comercial', crearBase({ avisos_privacidad: [] }), FICHA)
    expect(await screen.findByText('Falta publicar el aviso de privacidad')).toBeInTheDocument()
    expect(screen.getByText(/Lo publica Dirección/)).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Corral de Prueba' })).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('un error conserva lo escrito, y volver a guardar no lo repite', async () => {
    const base = crearBase()
    const usuario = montar('admin_app', base, FICHA)
    await usuario.click(await screen.findByRole('button', { name: 'Agregar granja' }))
    await usuario.type(screen.getByLabelText('Nombre de la granja'), 'Corral Dos')
    await usuario.selectOptions(screen.getByLabelText('Paquete'), 'Empresarial')
    await usuario.type(screen.getByLabelText('Aves entregadas'), '1,200')
    await usuario.type(screen.getByLabelText('Fecha de entrega'), '2026-04-10')
    // La base sí guardó, pero la respuesta se perdió.
    base.falla.siguiente = { error: { status: 0, message: 'Failed to fetch' }, seGuardo: true }
    await usuario.click(screen.getByRole('button', { name: 'Guardar granja' }))

    expect(await screen.findByText(/No hay conexión/)).toBeInTheDocument()
    expect(screen.getByLabelText('Nombre de la granja')).toHaveValue('Corral Dos')
    await usuario.click(screen.getByRole('button', { name: 'Guardar granja' }))

    expect(await screen.findByRole('heading', { name: 'Corral Dos' })).toBeInTheDocument()
    expect(base.tablas.granjas_cliente).toHaveLength(2)
    expect(base.tablas.granjas_cliente[1]).toMatchObject({ organizacion_id: ORG, paquete: 'empresarial', aves_entregadas: 1200 })
    expect(base.escrituras.at(-1)?.datos).not.toHaveProperty('organizacion_id')
  })

  it('a un gobierno o una fundación se le da de alta su primera granja, sin nombres de personas; a una empresa, no', async () => {
    for (const tipo of ['gobierno', 'fundacion']) {
      const usuario = montar('comercial', crearBase({ organizaciones: [{ ...organizacion, tipo }], granjas_cliente: [] }), FICHA)
      await usuario.click(await screen.findByRole('button', { name: 'Agregar granja' }))
      expect(screen.getByText('Solo lo ve el equipo. No pongas nombres de personas ni claves del padrón.')).toBeInTheDocument()
      cleanup()
    }
    montar('comercial', crearBase({ organizaciones: [{ ...organizacion, tipo: 'empresa' }], granjas_cliente: [] }), FICHA)
    expect(await screen.findByRole('button', { name: 'Editar datos' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Agregar granja' })).toBeNull()
  })

  it('en la visita a una granja dice quién lee las recomendaciones: un productor, sí; un gobierno o una fundación, no', async () => {
    for (const [tipo, lee] of [['productor', true], ['gobierno', false], ['fundacion', false]] as const) {
      const usuario = montar('mvz', crearBase({ organizaciones: [{ ...organizacion, tipo }] }), FICHA)
      await usuario.click(await screen.findByRole('button', { name: 'Registrar visita o capacitación de Corral de Prueba' }))
      expect(screen.getByLabelText(/^Tema/)).toHaveAccessibleDescription(lee ? 'El cliente lo lee.' : 'Solo lo ve el equipo.')
      const recomendaciones = screen.getByLabelText(lee ? /^Recomendaciones para el cliente/ : /^Recomendaciones para la granja/)
      expect(recomendaciones).toHaveAccessibleDescription(lee ? /^El cliente las lee/ : /^Este cliente no las ve en su portal/)
      cleanup()
    }
  })

  it('avisa si ya hay un cliente con un nombre parecido antes de crearlo', async () => {
    const base = crearBase()
    const usuario = montar('comercial', base)
    await usuario.click(await screen.findByRole('button', { name: 'Dar de alta un cliente' }))
    await usuario.type(screen.getByLabelText('Nombre del cliente'), 'Prueba uno, S.A.')
    await usuario.selectOptions(screen.getByLabelText('Tipo de cliente'), 'Productor')
    await usuario.click(screen.getByRole('button', { name: 'Guardar cliente' }))
    expect(await screen.findByText('Ya hay clientes con un nombre parecido')).toBeInTheDocument()
    expect(base.escrituras).toHaveLength(0)
    await usuario.click(screen.getByRole('button', { name: 'Es otro cliente, guardar' }))
    await waitFor(() => expect(base.escrituras).toHaveLength(1))

    const lista = [{ nombre: 'Avícola Los Piños, S.A. de C.V.' }, { nombre: 'María Ejemplo Pérez' }]
    expect(nombresParecidos('Granja los pinos', lista)).toEqual([lista[0]])
    expect(nombresParecidos('María Prueba López', lista)).toEqual([])
  })

  it('el MVZ registra una capacitación, sin modalidad ni aves, y no cambia la granja', async () => {
    const base = crearBase()
    const usuario = montar('mvz', base, FICHA)
    await usuario.click(await screen.findByRole('button', { name: 'Registrar visita o capacitación de Corral de Prueba' }))
    expect(screen.queryByRole('button', { name: /Editar/ })).toBeNull()
    await usuario.type(screen.getByLabelText(/^Aves vivas/), '28')
    await usuario.click(screen.getByRole('radio', { name: 'Capacitación' }))
    await usuario.click(screen.getByRole('button', { name: 'Guardar capacitación' }))
    expect(screen.getByText('Escribe de qué fue la capacitación.')).toBeInTheDocument()
    await usuario.type(screen.getByLabelText('Tema'), 'Limpieza de bebederos')
    await usuario.click(screen.getByRole('button', { name: 'Guardar capacitación' }))
    const lista = await screen.findByRole('list', { name: 'Visitas y capacitaciones de Corral de Prueba' })
    expect(within(lista).getByText('Capacitación: Limpieza de bebederos')).toBeInTheDocument()
    expect(base.escrituras[0].datos).toMatchObject({ granja_id: GRANJA, tipo: 'capacitacion', modalidad: null, aves_vivas: null })
  })

  it('Dirección no puede abrir sin aviso; lo revisa, lo publica y entonces abre', async () => {
    const base = crearBase({ avisos_privacidad: [] })
    const usuario = montar('direccion', base, APERTURA)
    expect(await screen.findByRole('button', { name: 'Revisar el texto' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Abrir/ })).toBeNull()

    await usuario.click(screen.getByLabelText('Texto del aviso'))
    await usuario.paste(TEXTO)
    await usuario.click(screen.getByRole('button', { name: 'Revisar el texto' }))
    expect(screen.getByRole('group', { name: 'Así lo leerá el cliente' })).toHaveTextContent(TEXTO)
    expect(base.llamadas).toEqual([])
    await usuario.click(screen.getByRole('button', { name: 'Publicar este aviso' }))

    await usuario.click(await screen.findByRole('button', { name: 'Abrir el portal' }))
    await usuario.click(screen.getByRole('button', { name: 'Sí, abrir' }))
    expect(await screen.findByRole('button', { name: 'Cerrar el portal' })).toBeInTheDocument()
    expect(base.llamadas).toEqual([
      ['publicar_aviso_privacidad', { p_texto: TEXTO }],
      ['cambiar_portal', { p_abrir: true }],
    ])
  })

  it('cerrar a un cliente pide confirmación y no cambia sus bloques', async () => {
    const base = crearBase({ clientes_portal: [{ organizacion_id: ORG, abierto: true, bloques_centro: ['aves'] }] })
    const usuario = montar('direccion', base, APERTURA)
    await usuario.click(await screen.findByRole('button', { name: 'Cerrar a Granja Prueba Uno' }))
    expect(base.llamadas).toEqual([])
    await usuario.click(screen.getByRole('button', { name: 'Sí, cerrar' }))
    await waitFor(() => expect(base.llamadas).toEqual([['abrir_cliente', { p_org: ORG, p_abierto: false, p_bloques: null }]]))
  })

  it('Dirección elige qué ve un socio de su centro; si falla, lo marcado se queda, y su portal sigue como estaba', async () => {
    const base = crearBase({
      organizaciones: [{ ...organizacion, nombre: 'Socia Prueba', tipo: 'socio_ciidenna' }],
      clientes_portal: [{ organizacion_id: ORG, abierto: false, bloques_centro: ['aves'] }],
    })
    const usuario = montar('direccion', base, APERTURA)
    expect(await screen.findByText('De su centro ve aves')).toBeInTheDocument()
    await usuario.click(screen.getByRole('button', { name: 'Qué ve Socia Prueba de su centro' }))
    const formulario = screen.getByRole('form', { name: 'Qué ve Socia Prueba de su centro' })
    expect(within(formulario).getByRole('checkbox', { name: /^Aves/ })).toBeChecked()
    await usuario.click(within(formulario).getByRole('checkbox', { name: 'Bitácoras hechas' }))
    await usuario.click(within(formulario).getByRole('checkbox', { name: 'Postura' }))

    const { rpc } = base.cliente
    base.cliente.rpc = (async () => ({ data: null, error: { status: 0, message: 'Failed to fetch' } })) as unknown as typeof rpc
    await usuario.click(within(formulario).getByRole('button', { name: 'Guardar lo que ve' }))
    expect(await within(formulario).findByText(/No hay conexión/)).toBeInTheDocument()
    expect(within(formulario).getByRole('checkbox', { name: 'Postura' })).toBeChecked()

    base.cliente.rpc = rpc
    // Mientras tanto alguien más lo abrió: guardar los datos no lo vuelve a cerrar.
    base.tablas.clientes_portal[0].abierto = true
    await usuario.click(within(formulario).getByRole('button', { name: 'Guardar lo que ve' }))
    expect(await screen.findByText('Guardamos lo que Socia Prueba ve de su centro.')).toBeInTheDocument()
    expect(base.llamadas).toEqual([['abrir_cliente', { p_org: ORG, p_abierto: true, p_bloques: ['aves', 'postura', 'bitacoras'] }]])
  })

  const COMUNES = ['Clientes', 'Biblioteca']
  it.each([
    ['direccion', [...COMUNES, 'Incidencias', 'Solicitudes', 'Pedidos', 'Programas', 'Catálogo', 'Apertura del portal']],
    ['admin_app', [...COMUNES, 'Incidencias', 'Solicitudes', 'Pedidos', 'Programas', 'Catálogo']],
    ['comercial', [...COMUNES, 'Incidencias', 'Solicitudes', 'Pedidos', 'Programas', 'Catálogo']],
    ['administracion', [...COMUNES, 'Incidencias', 'Solicitudes', 'Pedidos', 'Programas', 'Catálogo']],
    ['compras', [...COMUNES, 'Solicitudes', 'Pedidos', 'Programas', 'Catálogo']],
    ['mvz', [...COMUNES, 'Incidencias', 'Programas', 'Apertura del portal']],
  ])('%s ve solo sus partes', async (rol, partes) => {
    montar(rol, crearBase())
    const pestanas = within(await screen.findByRole('navigation', { name: 'Partes de Clientes' }))
    expect(pestanas.getAllByRole('link').map((l) => l.textContent)).toEqual(partes)
  })

  it('Dirección pone, cambia y quita el teléfono de atención, con un solo botón amarillo', async () => {
    const base = crearBase({ portal_config: [{ abierto: false, telefono_atencion: null, horario_atencion: null }] })
    const usuario = montar('direccion', base, APERTURA)
    expect(await screen.findByText('Todavía no hay ninguno. Los clientes no verán a dónde llamar.')).toBeInTheDocument()
    await usuario.click(screen.getByRole('button', { name: 'Poner teléfono' }))
    expect(document.querySelectorAll('.bg-yema')).toHaveLength(1)
    await usuario.type(screen.getByLabelText('Teléfono'), '55 0000')
    await usuario.click(screen.getByRole('button', { name: 'Guardar teléfono' }))
    expect(screen.getByText('Escribe el teléfono con 10 números.')).toBeInTheDocument()
    expect(base.llamadas).toEqual([])
    await usuario.clear(screen.getByLabelText('Teléfono'))
    await usuario.type(screen.getByLabelText('Teléfono'), '+52 (55) 0000-0000')
    await usuario.type(screen.getByLabelText(/^Horario/), 'De 9 a 5')
    await usuario.click(screen.getByRole('button', { name: 'Guardar teléfono' }))
    expect(await screen.findByText('Teléfono guardado.')).toBeInTheDocument()
    expect(await screen.findByText('55 0000 0000')).toBeInTheDocument()

    await usuario.click(screen.getByRole('button', { name: /^Cambiar/ }))
    await usuario.clear(screen.getByRole('textbox', { name: /^Teléfono/ }))
    await usuario.click(screen.getByRole('button', { name: 'Guardar teléfono' }))
    expect(await screen.findByText('Quitamos el teléfono.')).toBeInTheDocument()
    expect(base.llamadas).toEqual([
      ['fijar_contacto_portal', { p_telefono: '5500000000', p_horario: 'De 9 a 5' }],
      ['fijar_contacto_portal', { p_telefono: '', p_horario: 'De 9 a 5' }],
    ])
  })

  describe('qué le falta a un cliente', () => {
    const cuentas = (...estados: EstadoCuentaCliente[]) => estados.map((estado, i) => ({ persona_id: `p${i}`, estado, vence_en: null }))
    const lista: Preparacion = { organizacion_id: ORG, inicio: true, documentos: 1, productos: 1, cuentas: cuentas('lista') }

    it('en palabras, según su tipo y sus cuentas', () => {
      const nada: Preparacion = { ...lista, inicio: false, documentos: 0, productos: 0, cuentas: [] }
      const resto = ['documentos en su biblioteca', 'productos para pedir']
      expect(queLeFalta('productor', nada)).toEqual(['una cuenta para entrar', 'registrar su granja', ...resto])
      expect(queLeFalta('empresa', nada)[1]).toBe('un pedido activo')
      expect([queLeFalta('gobierno', nada)[1], queLeFalta('fundacion', nada)[1]]).toEqual(['su programa', 'su programa'])
      expect(queLeFalta('socio_ciidenna', nada)[1]).toBe('su centro y qué ve de él')
      expect(queLeFalta('productor', lista)).toEqual([])
      expect(queLeFalta('productor', { ...lista, cuentas: cuentas('desactivada', 'equipo') })).toEqual(['una cuenta para entrar'])
      expect(queLeFalta('productor', { ...lista, cuentas: cuentas('vencida') })).toEqual(['otra contraseña temporal para 1 persona'])
      expect(queLeFalta('productor', { ...lista, cuentas: cuentas('vencida', 'vencida', 'temporal') })).toEqual(['otra contraseña temporal para 2 personas'])
    })

    it('se dice antes de abrir y no lo impide; la general dice cuántos van a poder entrar', async () => {
      const base = crearBase({ clientes_portal: [] })
      base.preparacion.filas = [{ ...lista, documentos: 0 }]
      const usuario = montar('direccion', base, APERTURA)
      expect(await screen.findByText('Le falta: documentos en su biblioteca.')).toBeInTheDocument()
      await usuario.click(screen.getByRole('button', { name: 'Abrir el portal' }))
      expect(screen.getByRole('alertdialog')).toHaveTextContent('Todavía no va a poder entrar ningún cliente.')
      await usuario.click(screen.getByRole('button', { name: 'Cancelar' }))
      await usuario.click(screen.getByRole('button', { name: 'Abrir a Granja Prueba Uno' }))
      expect(screen.getByRole('alertdialog')).toHaveTextContent('Le falta: documentos en su biblioteca.')
      await usuario.click(screen.getByRole('button', { name: 'Sí, abrir' }))
      await waitFor(() => expect(base.llamadas).toEqual([['abrir_cliente', { p_org: ORG, p_abierto: true, p_bloques: null }]]))
    })

    it.each([
      [false, 'Listo para abrir'],
      [true, 'No le falta nada'],
    ])('completo y abierto (%s): «%s»', async (abierto, texto) => {
      const base = crearBase({ clientes_portal: [{ organizacion_id: ORG, abierto, bloques_centro: [] }] })
      base.preparacion.filas = [lista]
      const usuario = montar('direccion', base, APERTURA)
      expect(await screen.findByText(texto)).toBeInTheDocument()
      if (!abierto) return
      await usuario.click(screen.getByRole('button', { name: 'Abrir el portal' }))
      expect(screen.getByRole('alertdialog')).toHaveTextContent('Va a poder entrar 1 cliente.')
    })

    it('sin una cuenta no dice que ya podrán entrar', async () => {
      const base = crearBase({ clientes_portal: [] })
      base.preparacion.filas = [{ ...lista, cuentas: [] }]
      const usuario = montar('direccion', base, APERTURA)
      await screen.findByText('Le falta: una cuenta para entrar.')
      await usuario.click(screen.getByRole('button', { name: 'Abrir a Granja Prueba Uno' }))
      const pregunta = screen.getByRole('alertdialog')
      expect(pregunta).toHaveTextContent('Todavía no va a poder entrar nadie de este cliente.Le falta: una cuenta para entrar.')
      expect(pregunta).not.toHaveTextContent('podrán entrar')
    })

    it('si no se pudo leer lo dice, también al abrir, y deja reintentar', async () => {
      const base = crearBase({ clientes_portal: [] })
      base.preparacion.filas = [lista]
      base.preparacion.error = { code: '', message: 'Failed to fetch' }
      const usuario = montar('direccion', base, APERTURA)
      expect(await screen.findByText('No se pudo leer qué le falta a cada cliente')).toBeInTheDocument()
      await usuario.click(screen.getByRole('button', { name: 'Abrir a Granja Prueba Uno' }))
      expect(screen.getByRole('alertdialog')).toHaveTextContent('No se pudo leer qué le falta.')
      await usuario.click(screen.getByRole('button', { name: 'Cancelar' }))
      base.preparacion.error = undefined
      await usuario.click(screen.getByRole('button', { name: 'Reintentar' }))
      expect(await screen.findByText('Listo para abrir')).toBeInTheDocument()
      expect(screen.queryByText('No se pudo leer qué le falta a cada cliente')).toBeNull()
    })

    it('si la base todavía no lo dice, todo queda como antes', async () => {
      const usuario = montar('direccion', crearBase(), APERTURA)
      await usuario.click(await screen.findByRole('button', { name: 'Abrir el portal' }))
      expect(screen.getByRole('alertdialog')).toHaveTextContent('Entrarán las personas de los clientes que estén abiertos.')
      expect(screen.queryByText(/Le falta|Listo para abrir|No le falta/)).toBeNull()
      expect(screen.queryByRole('heading', { name: 'Teléfono de atención' })).toBeNull()
    })
  })

  it('el MVZ aprueba las próximas vacunas con confirmación, y no ve nada más de la apertura', async () => {
    const base = crearBase()
    const usuario = montar('mvz', base, APERTURA)
    await usuario.click(await screen.findByRole('button', { name: 'Mostrarlas a los clientes' }))
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Próximas vacunas'])
    expect(base.llamadas).toEqual([])
    await usuario.click(screen.getByRole('button', { name: 'Sí, mostrarlas' }))
    expect(await screen.findByText('Los clientes ya ven las próximas vacunas.')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Dejar de mostrarlas' })).toBeInTheDocument()
    expect(base.llamadas).toEqual([['aprobar_vacunas_portal', { p: true }]])
    cleanup()
    montar('direccion', base, APERTURA)
    expect(await screen.findByRole('heading', { name: 'Portal' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Próximas vacunas' })).toBeNull()
  })

  it('el MVZ lee el plan que ven los clientes antes de aprobarlo; si no se pudo leer, no lo aprueba', async () => {
    const base = crearBase()
    montar('mvz', base, APERTURA)
    const plan = await screen.findByRole('list', { name: 'Plan de vacunación que ven los clientes' })
    expect(within(plan).getAllByRole('listitem').map((l) => l.textContent)).toEqual(['Vacuna InventadaLa primera semana', 'Refuerzo InventadoA las 6 semanas de edad'])
    cleanup()

    montar('mvz', crearBase({ planes_vacunacion: [] }), APERTURA)
    expect(await screen.findByText(/los clientes no verían ninguna/)).toBeInTheDocument()
    cleanup()

    const { from } = base.cliente
    const sinPlan = () => {
      const consulta: Record<string, unknown> = { then: (bien: (r: unknown) => unknown) => Promise.resolve({ data: null, error: { status: 0, message: 'Failed to fetch' } }).then(bien) }
      for (const paso of ['select', 'eq', 'is', 'order']) consulta[paso] = () => consulta
      return consulta
    }
    base.cliente.from = ((tabla: string) => (tabla === 'planes_vacunacion' ? sinPlan() : from(tabla))) as unknown as typeof from
    montar('mvz', base, APERTURA)
    expect(await screen.findByRole('button', { name: 'Volver a cargar' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Mostrarlas a los clientes' })).toBeNull()
    cleanup()

    // Lo que ya se ve sí se puede dejar de mostrar.
    base.tablas.portal_config = [{ abierto: false, vacunas_aprobadas: true }]
    montar('mvz', base, APERTURA)
    expect(await screen.findByRole('button', { name: 'Dejar de mostrarlas' })).toBeInTheDocument()
  })

  it('las pestañas van en un renglón que se desliza, con la abierta a la vista', async () => {
    const medida = (nombre: 'offsetLeft' | 'offsetWidth' | 'clientWidth', valor: (e: HTMLElement) => number) =>
      vi.spyOn(HTMLElement.prototype, nombre as never, 'get').mockImplementation(function (this: HTMLElement) {
        return valor(this) as never
      } as never)
    const espias = [
      medida('offsetLeft', (e) => [...(e.closest('ul')?.children ?? [])].indexOf(e.closest('li')!) * 100),
      medida('offsetWidth', () => 100),
    ]
    const ancho = vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(300)
    onTestFinished(() => [...espias, ancho].forEach((e) => e.mockRestore()))

    const usuario = montar('comercial', crearBase(), '/mando/clientes?parte=programas')
    const pestanas = within(await screen.findByRole('navigation', { name: 'Partes de Clientes' }))
    const renglon = pestanas.getByRole('list')
    expect(renglon).toHaveClass('overflow-x-auto')
    expect(renglon).not.toHaveClass('flex-wrap')
    // Programas es la sexta: 500 − (300 − 100) / 2.
    expect(renglon.scrollLeft).toBe(400)
    await usuario.click(pestanas.getByRole('link', { name: 'Incidencias' }))
    await waitFor(() => expect(renglon.scrollLeft).toBe(100))
  })

  it('en la lista, un cliente abierto dice cerrado mientras el portal esté cerrado', async () => {
    const clientes_portal = [{ organizacion_id: ORG, abierto: true, bloques_centro: [] }]
    montar('direccion', crearBase({ clientes_portal }))
    expect(await screen.findByText('Portal cerrado')).toBeInTheDocument()
    cleanup()
    montar('direccion', crearBase({ clientes_portal, portal_config: [{ abierto: true }] }))
    expect(await screen.findByText('Portal abierto')).toBeInTheDocument()
  })
})
