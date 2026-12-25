import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import { SeccionProductos } from '../src/features/admin/SeccionProductos'
import { dobleToque } from '../src/lib/dobleToque'
import type { RolApp } from '../src/lib/supabase/roles'
import { crearClienteFalso, crearSesionFalsa, membresia } from './apoyo/clienteFalso'
import { montarApp } from './apoyo/montar'

/* Administración · Productos y nombres por ligar (RF-CEN-10). Datos INVENTADOS. */

type Fila = Record<string, unknown>
const insumo = (id: string, nombre: string, extra: Fila = {}): Fila => ({
  id, nombre, categoria: 'otro', unidad_base: 'kg', unidad_habitual: null, etapa_alimento: null, activo: true, ...extra,
})
const TABLAS = (): Record<string, Fila[]> => ({
  insumos: [
    insumo('i-cre', 'Alimento crecimiento', { categoria: 'alimento', etapa_alimento: 'crecimiento', unidad_habitual: 'bulto_40' }),
    insumo('i-paja', 'Paja'),
    insumo('i-viejo', 'Producto Retirado', { activo: false }),
  ],
  insumos_nombres: [{ id: 'n-1', nombre: 'Rastrojo Prueba', insumo_id: 'i-paja', activo: true }],
  v_nombres_por_ligar: [
    { producto_clave: 'cosa demo', producto: 'Cosa Demo', veces: 1, centros: 1, ultima_fecha: '2026-11-03' },
    { producto_clave: 'mezcla prueba', producto: 'Mezcla Prueba', veces: 4, centros: 2, ultima_fecha: '2026-12-10' },
  ],
  v_movimientos_inventario: [],
})

interface Escritura {
  tabla: string
  operacion: 'insert' | 'update' | 'upsert'
  datos: Fila
  opciones?: unknown
  id?: unknown
}

/** Base simulada: aplica lo que se escribe y, al ligar o desligar, mueve el nombre como lo haría la vista. */
function crearCliente(cambiarTablas: (t: Record<string, Fila[]>) => void = () => undefined) {
  const tablas = TABLAS()
  cambiarTablas(tablas)
  const control = { sinEfecto: false, error: null as object | null, falta: null as string | null }
  const escrituras: Escritura[] = []
  const aplicar = (e: Escritura): Fila[] => {
    if (control.sinEfecto) return []
    const filas = (tablas[e.tabla] ??= [])
    if (e.operacion === 'update') {
      const fila = filas.find((f) => f.id === e.id)
      if (!fila) return []
      Object.assign(fila, e.datos)
      if (e.tabla === 'insumos_nombres' && e.datos.activo === false) {
        tablas.v_nombres_por_ligar!.push({ producto_clave: String(fila.nombre).toLowerCase(), producto: fila.nombre, veces: 2, centros: 1, ultima_fecha: '2026-12-01' })
      }
      return [fila]
    }
    const nueva = { id: `nueva-${escrituras.length}`, ...e.datos }
    filas.push(nueva)
    if (e.tabla === 'insumos_nombres') tablas.v_nombres_por_ligar = tablas.v_nombres_por_ligar!.filter((n) => n.producto !== e.datos.nombre)
    return [nueva]
  }
  const from = (tabla: string) => {
    let escritura: Escritura | null = null
    const filtros: [string, unknown][] = []
    const escribir = (operacion: Escritura['operacion']) => (datos: Fila, opciones?: unknown) => {
      escritura = { tabla, operacion, datos, ...(opciones ? { opciones } : {}) }
      return consulta
    }
    const resolver = () => {
      if (control.falta === tabla) return { data: null, error: { code: 'PGRST205', message: `Could not find the table '${tabla}'` } }
      if (escritura) {
        if (control.error) return { data: null, error: control.error }
        if (escritura.operacion === 'update') escritura.id = filtros.find(([c]) => c === 'id')?.[1]
        escrituras.push(escritura)
        return { data: aplicar(escritura).map((f) => ({ ...f })), error: null }
      }
      return { data: (tablas[tabla] ?? []).filter((f) => filtros.every(([c, v]) => f[c] === v)).map((f) => ({ ...f })), error: null }
    }
    const consulta = {
      select: () => consulta,
      order: () => consulta,
      limit: () => consulta,
      eq: (columna: string, valor: unknown) => {
        filtros.push([columna, valor])
        return consulta
      },
      insert: escribir('insert'),
      update: escribir('update'),
      upsert: escribir('upsert'),
      then: (bien: (r: unknown) => unknown, mal?: (e: unknown) => unknown) => Promise.resolve().then(resolver).then(bien, mal),
    }
    return consulta
  }
  return { cliente: { from } as unknown as SupabaseClient, control, escrituras, tablas }
}

async function montar({ puedeEditar = true, tablas = undefined as ((t: Record<string, Fila[]>) => void) | undefined } = {}) {
  const falso = crearCliente(tablas)
  render(<SeccionProductos cliente={falso.cliente} puedeEditar={puedeEditar} />)
  await screen.findByRole('heading', { name: /^Nombres por ligar/ })
  return { ...falso, user: userEvent.setup() }
}

const catalogo = () => screen.getByRole('list', { name: 'Catálogo de productos' })
const amarillos = () => [...document.querySelectorAll('.bg-yema')].map((b) => b.textContent?.trim())

async function ligarMezclaA(user: ReturnType<typeof userEvent.setup>, producto: string) {
  await user.click(screen.getByRole('button', { name: 'Ligar Mezcla Prueba a…' }))
  await user.selectOptions(screen.getByLabelText('¿Qué producto es?'), producto)
  await user.click(screen.getByRole('button', { name: 'Continuar' }))
  return screen.getByRole('alertdialog')
}

const esperaOriginal = dobleToque.espera
beforeEach(() => {
  dobleToque.espera = 0
})
afterEach(() => {
  dobleToque.espera = esperaOriginal
})

describe('Nombres por ligar', () => {
  it('se liga después de confirmar lo que cambia, y el renglón desaparece', async () => {
    const { user, escrituras } = await montar()
    const lista = screen.getByRole('list', { name: 'Nombres por ligar' })
    expect(screen.getByRole('heading', { name: 'Nombres por ligar (2)' })).toBeVisible()
    // Primero el que más capturas cambia.
    expect(within(lista).getAllByRole('listitem')[0]).toHaveTextContent('Mezcla Prueba4 capturas en 2 centros, la última el 10 dic')

    const pregunta = await ligarMezclaA(user, 'Alimento crecimiento')
    expect(pregunta).toHaveTextContent(
      'Las 4 capturas con este nombre contarán como Alimento crecimiento. Si los dos nombres tienen conteo, vale el más reciente: vuelve a contarlo.',
    )
    expect(escrituras).toEqual([])
    expect(amarillos()).toEqual(['Sí, ligar'])
    await user.click(screen.getByRole('button', { name: 'Sí, ligar' }))

    expect(await screen.findByText('«Mezcla Prueba» ya cuenta como Alimento crecimiento.')).toBeVisible()
    expect(escrituras).toEqual([
      { tabla: 'insumos_nombres', operacion: 'upsert', datos: { nombre: 'Mezcla Prueba', insumo_id: 'i-cre', activo: true }, opciones: { onConflict: 'clave' } },
    ])
    expect(screen.getByRole('heading', { name: 'Nombres por ligar (1)' })).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Ligar Mezcla Prueba a…' })).toBeNull()
    expect(within(screen.getByRole('list', { name: 'Otros nombres de Alimento crecimiento' })).getByText('Mezcla Prueba')).toBeVisible()
  })

  it.each([
    ['no cambia ninguna fila', { sinEfecto: true, error: null }],
    ['rechaza el permiso', { sinEfecto: false, error: { code: '42501', message: 'new row violates row-level security policy' } }],
  ])('si la base %s, lo dice y el nombre sigue por ligar', async (_caso, falla) => {
    const { user, control } = await montar()
    Object.assign(control, falla)
    const pregunta = await ligarMezclaA(user, 'Paja')
    await user.click(screen.getByRole('button', { name: 'Sí, ligar' }))
    expect(await within(pregunta).findByText('No tienes permiso para este cambio')).toBeVisible()
    expect(screen.queryByText(/ya cuenta como/)).toBeNull()
    expect(screen.getByRole('heading', { name: 'Nombres por ligar (2)' })).toBeVisible()
  })

  it('si el nombre ya es de otro producto, dice de cuál y sigue por ligar', async () => {
    const { user, control } = await montar()
    const message = '«Mezcla Prueba» es el nombre del producto «Mézcla Prueba»: no se puede ligar a otro.'
    control.error = { code: '23505', message, details: 'nombre_de_insumo' }
    const pregunta = await ligarMezclaA(user, 'Paja')
    await user.click(screen.getByRole('button', { name: 'Sí, ligar' }))
    expect(await within(pregunta).findByText(message)).toBeVisible()
    expect(screen.getByRole('heading', { name: 'Nombres por ligar (2)' })).toBeVisible()
  })

  describe('otra persona lo ligó mientras tanto', () => {
    /** Con la pantalla ya abierta, la base liga Mezcla Prueba a Paja. */
    async function ligadoAPaja() {
      const falso = await montar()
      falso.tablas.insumos_nombres!.push({ id: 'n-otra', nombre: 'Mezcla Prueba', clave: 'mezcla prueba', insumo_id: 'i-paja', activo: true })
      await ligarMezclaA(falso.user, 'Alimento crecimiento')
      await falso.user.click(screen.getByRole('button', { name: 'Sí, ligar' }))
      const pregunta = await screen.findByRole('alertdialog', { name: '«Mezcla Prueba» ya está ligado a Paja. ¿Cambiarlo a Alimento crecimiento?' })
      expect(falso.escrituras).toEqual([])
      return { ...falso, pregunta }
    }

    it('avisa de qué producto es y solo lo cambia si se confirma', async () => {
      const { user, escrituras } = await ligadoAPaja()
      await user.click(screen.getByRole('button', { name: 'Sí, cambiarlo' }))
      expect(await screen.findByText('«Mezcla Prueba» ya cuenta como Alimento crecimiento.')).toBeVisible()
      expect(escrituras).toMatchObject([{ operacion: 'upsert', datos: { insumo_id: 'i-cre' } }])
    })

    it('si se deja así, no escribe nada y sale con su producto sin recargar', async () => {
      const { user, escrituras } = await ligadoAPaja()
      await user.click(screen.getByRole('button', { name: 'No, dejarlo así' }))
      expect(screen.getByRole('heading', { name: 'Nombres por ligar (1)' })).toBeVisible()
      expect(within(screen.getByRole('list', { name: 'Otros nombres de Paja' })).getByText('Mezcla Prueba')).toBeVisible()
      expect(escrituras).toEqual([])
    })
  })

  it('si se rechaza porque ya es el nombre de un producto nuevo, el renglón se quita sin recargar y se dice por qué', async () => {
    const { user, control, tablas } = await montar()
    const pregunta = await ligarMezclaA(user, 'Paja')
    const message = '«Mezcla Prueba» es el nombre del producto «Mezcla Prueba»: no se puede ligar a otro.'
    control.error = { code: '23505', message, details: 'nombre_de_insumo' }
    tablas.insumos!.push(insumo('i-nuevo', 'Mezcla Prueba'))
    tablas.v_nombres_por_ligar = tablas.v_nombres_por_ligar!.filter((n) => n.producto !== 'Mezcla Prueba')
    await user.click(screen.getByRole('button', { name: 'Sí, ligar' }))
    expect(await screen.findByText(message)).toBeVisible()
    expect(pregunta).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Nombres por ligar (1)' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Editar Mezcla Prueba' })).toBeEnabled()
  })

  it('un nombre se desliga sin borrarlo, y vuelve a quedar por ligar', async () => {
    const { user, escrituras } = await montar()
    await user.click(screen.getByRole('button', { name: 'Desligar Rastrojo Prueba de Paja' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('dejará de contar como Paja')
    await user.click(screen.getByRole('button', { name: 'Sí, desligar' }))
    expect(await screen.findByText('«Rastrojo Prueba» ya no cuenta como Paja.')).toBeVisible()
    expect(escrituras).toEqual([{ tabla: 'insumos_nombres', operacion: 'update', datos: { activo: false }, id: 'n-1' }])
    expect(await screen.findByRole('button', { name: 'Ligar Rastrojo Prueba a…' })).toBeVisible()
    expect(screen.queryByRole('list', { name: 'Otros nombres de Paja' })).toBeNull()
  })
})

describe('Catálogo de productos', () => {
  it('se agrega un producto; la etapa es solo del alimento y la unidad habitual va con la base', async () => {
    const { user, escrituras } = await montar()
    expect(amarillos()).toEqual(['Agregar producto'])
    await user.click(screen.getByRole('button', { name: 'Agregar producto' }))
    const guardar = screen.getByRole('button', { name: 'Guardar producto' })
    await user.click(guardar)
    expect(screen.getByText('Escribe el nombre del producto.')).toBeVisible()
    expect(escrituras).toEqual([])

    await user.type(screen.getByLabelText('Nombre'), '  Harina Demo ')
    await user.selectOptions(screen.getByLabelText('Categoría'), 'Alimento')
    await user.selectOptions(screen.getByLabelText('Etapa (opcional)'), 'Postura')
    await user.selectOptions(screen.getByLabelText('Unidad base'), 'Kilos')
    await user.selectOptions(screen.getByLabelText('Unidad habitual (opcional)'), 'Bultos de 50 kg')
    // Al cambiar de idea, lo que ya no aplica no se guarda.
    await user.selectOptions(screen.getByLabelText('Categoría'), 'Ingrediente')
    await user.selectOptions(screen.getByLabelText('Unidad base'), 'Litros')
    expect(screen.queryByLabelText('Etapa (opcional)')).toBeNull()
    await user.click(guardar)

    expect(await screen.findByText('Agregamos Harina Demo.')).toBeVisible()
    expect(escrituras).toEqual([
      {
        tabla: 'insumos',
        operacion: 'insert',
        datos: { nombre: 'Harina Demo', categoria: 'ingrediente', unidad_base: 'litros', unidad_habitual: null, etapa_alimento: null, activo: true },
      },
    ])
  })

  it('cambiar la unidad base de un producto con movimientos pide confirmación', async () => {
    const { user, escrituras } = await montar({ tablas: (t) => (t.v_movimientos_inventario = [{ id: 'm-1', insumo_id: 'i-paja' }]) })
    await user.click(screen.getByRole('button', { name: 'Editar Paja' }))
    await user.selectOptions(screen.getByLabelText('Unidad base'), 'Piezas')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByRole('alertdialog', { name: '¿Contar Paja en piezas?' })).toHaveTextContent('Ya tiene movimientos en kilos')
    expect(escrituras).toEqual([])

    // Cancelar regresa al formulario con lo elegido.
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.getByLabelText('Unidad base')).toHaveDisplayValue('Piezas')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await user.click(await screen.findByRole('button', { name: 'Sí, cambiar la unidad' }))
    expect(await screen.findByText('Guardamos los cambios de Paja.')).toBeVisible()
    expect(escrituras).toMatchObject([{ operacion: 'update', id: 'i-paja', datos: { unidad_base: 'piezas' } }])
  })

  it('sin movimientos, o si no cambia la unidad, se guarda de una vez', async () => {
    const { user, escrituras } = await montar()
    await user.click(screen.getByRole('button', { name: 'Editar Paja' }))
    await user.selectOptions(screen.getByLabelText('Unidad base'), 'Piezas')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('Guardamos los cambios de Paja.')).toBeVisible()
    expect(escrituras).toHaveLength(1)
  })

  it('si la base no aplicó el cambio, no dice que se guardó', async () => {
    const { user, control } = await montar()
    control.sinEfecto = true
    await user.click(screen.getByRole('button', { name: 'Editar Paja' }))
    await user.type(screen.getByLabelText('Nombre'), ' nueva')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('No tienes permiso para este cambio')).toBeVisible()
    expect(screen.queryByText(/^Guardamos/)).toBeNull()
    expect(screen.getByLabelText('Nombre')).toHaveValue('Paja nueva')
  })

  it.each([
    ['dice cuál es el otro producto', { message: 'Ya existe el producto «Pája». Usa otro nombre.', details: 'nombre_de_insumo' }, 'Ya existe el producto «Pája». Usa otro nombre.'],
    ['no muestra el texto en inglés de la base', { message: 'duplicate key value violates unique constraint', details: 'Key (lower) already exists.' }, 'Ya existe un registro con ese nombre. Usa otro nombre.'],
  ])('con un nombre repetido %s y el formulario sigue abierto', async (_caso, error, texto) => {
    const { user, control, escrituras } = await montar()
    control.error = { code: '23505', ...error }
    await user.click(screen.getByRole('button', { name: 'Editar Alimento crecimiento' }))
    await user.clear(screen.getByLabelText('Nombre'))
    await user.type(screen.getByLabelText('Nombre'), 'PAJA')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText(texto)).toBeVisible()
    expect(screen.getByLabelText('Nombre')).toHaveValue('PAJA')
    expect(escrituras).toEqual([])
  })

  it('un producto inactivo conserva sus nombres y todavía se le puede ligar lo que ya se capturó', async () => {
    const { user, escrituras } = await montar()
    await user.click(screen.getByRole('button', { name: 'Editar Paja' }))
    await user.click(screen.getByRole('checkbox', { name: 'Producto activo' }))
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('Guardamos los cambios de Paja.')).toBeVisible()
    // Solo cambia el producto: sus otros nombres no se tocan.
    expect(escrituras).toMatchObject([{ tabla: 'insumos', id: 'i-paja', datos: { activo: false } }])
    expect(within(screen.getByRole('list', { name: 'Otros nombres de Paja' })).getByText('Rastrojo Prueba')).toBeVisible()
    expect(within(catalogo()).getAllByText('Inactivo')).toHaveLength(2)

    await ligarMezclaA(user, 'Producto Retirado (inactivo)')
    await user.click(screen.getByRole('button', { name: 'Sí, ligar' }))
    await waitFor(() => expect(escrituras.at(-1)).toMatchObject({ operacion: 'upsert', datos: { insumo_id: 'i-viejo' } }))
  })
})

describe('Quién lo ve', () => {
  it('Dirección lee sin controles', async () => {
    await montar({ puedeEditar: false })
    expect(within(catalogo()).getByText('Alimento, etapa crecimiento, se suma en kilos, se captura en bultos de 40 kg')).toBeVisible()
    expect(screen.getByText('Rastrojo Prueba')).toBeVisible()
    expect(screen.getByText('Solo Compras y quien administra la app pueden cambiar los productos.')).toBeVisible()
    expect(screen.queryAllByRole('button')).toEqual([])
  })

  function abrirApp(rol: RolApp, ruta: string) {
    const { comoSupabase } = crearClienteFalso({ sesion: crearSesionFalsa(), tablas: { ...TABLAS(), membresias: [membresia(rol)], umbrales_alerta: [] } })
    return montarApp(comoSupabase, ruta)
  }

  it.each(['', '/usuarios', '/catalogos', '/umbrales', '?catalogo=lineas'])('Compras solo ve Productos, sin pestañas, aunque escriba la dirección (%s)', async (resto) => {
    const { router } = abrirApp('compras', `/mando/administracion${resto}`)
    expect(await screen.findByRole('heading', { name: 'Catálogo de productos' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Agregar producto' })).toBeVisible()
    expect(screen.queryByRole('navigation', { name: 'Secciones de administración' })).toBeNull()
    expect(router.state.location.pathname).toBe('/mando/administracion')
  })

  it('el MVZ no ve Productos', async () => {
    abrirApp('mvz', '/mando/administracion/productos')
    expect(await screen.findByRole('heading', { name: 'Límites que disparan alertas' })).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Catálogo de productos' })).toBeNull()
  })

  it('Dirección llega por su pestaña y no puede cambiar nada', async () => {
    abrirApp('direccion', '/mando/administracion/productos')
    expect(await screen.findByRole('link', { name: 'Productos' })).toHaveAttribute('aria-current', 'page')
    expect(await screen.findByRole('heading', { name: 'Catálogo de productos' })).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Agregar producto' })).toBeNull()
  })
})

it.each(['insumos_nombres', 'v_nombres_por_ligar'])('si a la base le falta %s, se dice claro y no hay nada que tocar', async (falta) => {
  const { cliente, control } = crearCliente()
  control.falta = falta
  render(<SeccionProductos cliente={cliente} puedeEditar />)
  expect(await screen.findByText('Los productos todavía no se pueden ver aquí')).toBeVisible()
  expect(screen.queryAllByRole('button')).toEqual([])
})
