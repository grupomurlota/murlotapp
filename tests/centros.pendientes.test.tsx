import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import { dobleToque } from '../src/lib/dobleToque'
import type { CambioIncidencia, Incidencia } from '../src/lib/dominio/incidencias'
import { db, TIPO_INCIDENCIA, TIPO_INCIDENCIA_CAMBIO, type PayloadRegistro } from '../src/lib/offline/db'
import { encolarEntrega } from '../src/lib/offline/entregasCentro'
import { detenerSincronizacion } from '../src/lib/offline/sincronizar'
import type { RolApp } from '../src/lib/supabase/roles'
import type { PlantillaRutinaFila } from '../src/lib/supabase/tipos'
import { crearClienteFalso, crearSesionFalsa, membresia, UID_PRUEBA } from './apoyo/clienteFalso'
import { montarApp } from './apoyo/montar'

/* Pendientes del centro sin señal (RF-CEN-16, RF-CEN-17): lista, formulario, detalle, Más, Hoy y Capturar. Datos INVENTADOS. */
/** Con esto puesto, la foto se queda «procesando» hasta soltarla. */
const camara = vi.hoisted(() => ({ lenta: false, soltar: () => {} }))
vi.mock('../src/lib/offline/fotos', async (original) => {
  const real = await original<typeof import('../src/lib/offline/fotos')>()
  return {
    ...real,
    comprimirFoto: (archivo: File) =>
      camara.lenta ? new Promise<Blob>((listo) => { camara.soltar = () => listo(new Blob(['x'], { type: 'image/jpeg' })) }) : real.comprimirFoto(archivo),
  }
})

const VER = { id: 'c0000000-0000-4000-8000-000000000001', codigo: 'VER', nombre: 'Prueba', activo: true }
const CDMX = { id: 'c0000000-0000-4000-8000-000000000002', codigo: 'CDMX', nombre: 'Prueba Dos', activo: true }
const HOY = '2026-12-22'
const LISTA = '/centros/pendientes-centro'
const NUEVO = `${LISTA}/nuevo`

const pendiente = (id: string, cambios: Partial<Incidencia> = {}): Incidencia => ({
  id, centro_id: VER.id, area_id: null, categoria: 'mantenimiento', texto: 'Bisagra floja (inventado)', cantidad: null, para_el: null,
  prioridad: 'normal', le_toca_a: 'centro', estado: 'abierta', foto_ruta: null, abierta_el: '2026-12-15', cerrada_el: null, creado_por: null, ...cambios,
})
const pedidoViejo = {
  id: 't-R-24', codigo: 'R-24', version: 1, vigente: true, nombre: 'Pedido interno de insumos a CDMX', modulo: '', centros: ['VER'],
  frecuencia: { tipo: 'por_evento' }, frecuencia_texto: null, por: 'centro', quien_captura: null, roles_captura: ['responsable_centro'], campos: [],
  validaciones: [], foto: 'no', sop: null, indicador: null, fase: 1,
} as PlantillaRutinaFila

async function guardar(incidencias: Incidencia[] = [], cambios: CambioIncidencia[] = [], centro = VER) {
  await db.centros.put(centro)
  await db.areas.put({ id: 'a1', centro_id: centro.id, modulo_id: null, nombre: 'Corral Prueba', tipo_area: 'corral', capacidad: 100, activa: true })
  await db.sincronizaciones.put({ centroId: centro.id, sincronizadoEn: `${HOY}T12:00:00.000Z`, fechaTareas: HOY })
  await db.pendientesCentro.put({ centroId: centro.id, sincronizadoEn: `${HOY}T12:00:00.000Z`, enviadas: [], incidencias, cambios })
}

function abrir(ruta: string, rol: RolApp = 'responsable_centro', centro = VER) {
  const tablas = { membresias: [membresia(rol, centro.id)], centros: [centro] }
  return montarApp(crearClienteFalso({ sesion: crearSesionFalsa(), tablas }).comoSupabase, ruta)
}

const amarillos = () => [...document.querySelectorAll('main a.bg-yema, main button.bg-yema')].map((e) => e.textContent)
const enCola = async (tipo: string) => (await db.cola.toArray()).filter((e) => e.tipo === tipo).map((e) => (e.payload as PayloadRegistro).fila)
const campoTexto = () => screen.findByLabelText('¿Qué falta o qué pasó?')

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(`${HOY}T18:00:00Z`))
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
  await Promise.all(db.tables.map((t) => t.clear()))
})
afterEach(() => {
  detenerSincronizacion()
  dobleToque.espera = 0
  vi.useRealTimers()
  Reflect.deleteProperty(navigator, 'onLine')
})

describe('Agregar un pendiente', () => {
  it('no guarda sin la foto que se está procesando', async () => {
    camara.lenta = true
    await guardar()
    abrir(NUEVO, 'campo')
    const user = userEvent.setup()
    await user.type(await campoTexto(), 'Foco fundido (inventado)')
    await user.upload(document.querySelector<HTMLInputElement>('input[type=file]')!, new File(['x'], 'f.jpg', { type: 'image/jpeg' }))
    const boton = document.querySelector<HTMLButtonElement>('button[type=submit]')!
    await waitFor(() => expect(boton).toHaveTextContent('Guardando foto…'))
    await user.click(boton)
    expect(await enCola(TIPO_INCIDENCIA)).toHaveLength(0)
    camara.soltar()
    await waitFor(() => expect(boton).toHaveTextContent('Guardar pendiente'))
    await user.click(boton)
    await screen.findByText('Pendiente guardado')
    const [envio] = (await db.cola.toArray()).filter((e) => e.tipo === TIPO_INCIDENCIA)
    expect((envio!.payload as PayloadRegistro).fotoId).toEqual(expect.any(String))
    camara.lenta = false
  })

  it('sin señal basta con decir qué falta: regresa a la lista, dice «Por enviar» y deja agregar otro', async () => {
    await guardar()
    const { router } = abrir(LISTA, 'campo')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('link', { name: 'Agregar pendiente' }))
    expect(await campoTexto()).toHaveFocus()
    expect(amarillos()).toEqual(['Guardar pendiente'])
    await user.type(await campoTexto(), 'Foco fundido (inventado)')
    await user.click(screen.getByRole('button', { name: 'Guardar pendiente' }))

    const renglon = await screen.findByRole('link', { name: /^Foco fundido \(inventado\)/ })
    expect(renglon).toHaveTextContent('Por enviar')
    expect(renglon).toHaveTextContent('Otra cosa: Abierto')
    expect(renglon).toHaveTextContent('Le toca a: El centro')
    expect(screen.getByText('Pendiente guardado')).toBeVisible()
    expect(amarillos()).toEqual(['Agregar pendiente'])
    expect(await enCola(TIPO_INCIDENCIA)).toMatchObject([
      { centro_id: VER.id, texto: 'Foco fundido (inventado)', categoria: 'otra', prioridad: 'normal', le_toca_a: 'centro', estado: 'abierta', abierta_el: HOY, creado_por: UID_PRUEBA },
    ])
    // La flecha sigue llevando a Más, no a esta misma lista.
    expect(screen.getByRole('link', { name: 'Volver a Más' })).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'Agregar otro' }))
    expect(await campoTexto()).toHaveValue('')
    expect(router.state.location.pathname).toBe(NUEVO)
  })

  it('vacío no se guarda y lleva al campo', async () => {
    await guardar()
    abrir(NUEVO, 'campo')
    await campoTexto()
    const boton = screen.getByRole('button', { name: 'Guardar pendiente' })
    boton.focus()
    await userEvent.setup().click(boton)
    expect(screen.getByText('Escribe qué falta o qué pasó.')).toBeVisible()
    expect(await campoTexto()).toHaveFocus()
    expect(await db.cola.count()).toBe(0)
  })

  it('propone a quién le toca según el tipo, y avisa lo que toca a cada uno', async () => {
    await guardar()
    abrir(NUEVO)
    const user = userEvent.setup()
    await campoTexto()
    expect(screen.queryByText('Si es urgente, llama también.')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Más datos' }))
    const toca = screen.getByLabelText('Le toca a')
    await user.click(screen.getByRole('radio', { name: 'Falta material' }))
    expect(toca).toHaveValue('compras')
    await user.click(screen.getByRole('radio', { name: 'Hay que enviar' }))
    expect(toca).toHaveValue('logistica')
    expect(screen.getByText('Las aves se registran en Movimientos.')).toBeVisible()
    await user.click(screen.getByRole('radio', { name: 'Salud de las aves' }))
    expect(toca).toHaveValue('mvz')
    expect(screen.getByText('Si es urgente, llama también.')).toBeVisible()
    await user.click(screen.getByRole('radio', { name: 'Reparación' }))
    expect(screen.queryByText('Si es urgente, llama también.')).not.toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'Sí' }))
    expect(screen.getByText('Si es urgente, llama también.')).toBeVisible()

    // Lo que la persona elige ya no cambia con el tipo.
    await user.selectOptions(toca, 'direccion')
    await user.click(screen.getByRole('radio', { name: 'Falta material' }))
    expect(toca).toHaveValue('direccion')
    await user.type(screen.getByLabelText(/^Cantidad/), '3 piezas')
    await user.selectOptions(screen.getByLabelText(/^Área/), 'Corral Prueba')
    await user.type(await campoTexto(), 'Malla (inventado)')
    await user.click(screen.getByRole('button', { name: 'Guardar pendiente' }))
    await screen.findByText('Pendiente guardado')
    expect(await enCola(TIPO_INCIDENCIA)).toMatchObject([{ categoria: 'abasto', prioridad: 'urgente', le_toca_a: 'direccion', cantidad: '3 piezas', area_id: 'a1' }])
  })

  it('«?tipo=abasto» llega con «Falta material» elegido', async () => {
    await guardar()
    abrir(`${NUEVO}?tipo=abasto`, 'campo')
    expect(await screen.findByRole('heading', { level: 1, name: 'Pedir insumos' })).toBeVisible()
    expect(screen.getByRole('radio', { name: 'Falta material' })).toBeChecked()
  })
})

describe('Lista de pendientes', () => {
  it('lo urgente primero, con sus días; filtra y deja los cerrados plegados', async () => {
    await guardar([
      pendiente('p1'),
      pendiente('p2', { texto: 'Vacuna por traer (inventado)', categoria: 'abasto', le_toca_a: 'compras', prioridad: 'urgente', abierta_el: HOY }),
      pendiente('p3', { texto: 'Llave cambiada (inventado)', estado: 'resuelta', cerrada_el: '2026-12-20' }),
    ])
    abrir(LISTA)
    const user = userEvent.setup()
    const lista = within(await screen.findByRole('list', { name: 'Pendientes abiertos' }))
    const renglones = lista.getAllByRole('link')
    expect(renglones[0]).toHaveTextContent(/Vacuna por traer.*Falta material: Por pedir.*Le toca a: Compras.*Urgente.*Hoy/)
    expect(renglones[1]).toHaveTextContent(/Bisagra floja.*7 días/)
    expect(renglones[1]).not.toHaveTextContent('Por enviar')
    expect(screen.queryByText(/Llave cambiada/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cerrados' }))
    expect(screen.getByRole('link', { name: /Llave cambiada/ })).toHaveTextContent('5 días')

    await user.click(screen.getByRole('radio', { name: /Hay que traer/ }))
    expect(screen.queryByText(/Bisagra floja/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: /Hay que enviar/ }))
    expect(screen.getByText('No hay nada que enviar.')).toBeVisible()
    expect(amarillos()).toEqual(['Agregar pendiente'])
  })

  it('si nunca se han descargado, no dice que no hay nada', async () => {
    await guardar()
    await db.pendientesCentro.clear()
    abrir(LISTA)
    expect(await screen.findByText('Con señal verás los demás pendientes de tu centro.')).toBeVisible()
    expect(screen.queryByText('Nada pendiente')).not.toBeInTheDocument()
  })
})

describe('Detalle de un pendiente', () => {
  const abasto = pendiente('p1', { texto: 'Costales de cama (inventado)', categoria: 'abasto', le_toca_a: 'compras' })

  it('el responsable lo lleva hasta recibido, un paso a la vez', async () => {
    await guardar([abasto])
    abrir(`${LISTA}/p1`)
    const user = userEvent.setup()
    const enCamino = await screen.findByRole('button', { name: 'Marcar en camino' })
    expect(amarillos()).toEqual(['Marcar en camino'])
    // El segundo toque de un doble toque no lo da por recibido.
    dobleToque.espera = 60_000
    await user.click(enCamino)
    await user.click(await screen.findByRole('button', { name: 'Marcar recibido' }))
    expect(await enCola(TIPO_INCIDENCIA_CAMBIO)).toHaveLength(1)
    dobleToque.espera = 0
    await user.click(screen.getByRole('button', { name: 'Marcar recibido' }))
    expect(await screen.findByRole('button', { name: 'Volver a abrir' })).toBeVisible()
    expect(amarillos()).toEqual([])
    expect(screen.queryByRole('button', { name: 'Cancelar pendiente' })).not.toBeInTheDocument()
    expect(await enCola(TIPO_INCIDENCIA_CAMBIO)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ incidencia_id: 'p1', centro_id: VER.id, estado: 'en_atencion', creado_por: UID_PRUEBA }),
        expect.objectContaining({ incidencia_id: 'p1', estado: 'resuelta' }),
      ]),
    )
    expect(within(screen.getByRole('region', { name: 'Lo que se ha hecho' })).getAllByRole('listitem')[0]).toHaveTextContent(/22 dic: Recibido\. \(Tú\).*Por enviar/)
  })

  it('cancelar pide el motivo; cambiar a quién le toca no ofrece a quien ya lo tiene', async () => {
    await guardar([abasto])
    abrir(`${LISTA}/p1`)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Cambiar a quién le toca' }))
    expect(screen.queryByRole('radio', { name: 'Compras' })).not.toBeInTheDocument()
    expect(amarillos()).toEqual(['Guardar'])
    await user.click(screen.getByRole('radio', { name: 'Logística' }))
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('Guardado: le toca a Logística.')).toHaveFocus()

    await user.click(screen.getByRole('button', { name: 'Cancelar pendiente' }))
    await user.click(screen.getByRole('button', { name: 'Sí, cancelar pendiente' }))
    expect(screen.getByText('Escribe por qué se cancela.')).toBeVisible()
    const motivo = screen.getByLabelText('¿Por qué se cancela?')
    expect(motivo).toHaveFocus()
    await user.type(motivo, 'Ya no hace falta (inventado)')
    await user.click(screen.getByRole('button', { name: 'Sí, cancelar pendiente' }))
    expect(await screen.findByRole('button', { name: 'Volver a abrir' })).toBeVisible()
    await waitFor(async () => expect(await enCola(TIPO_INCIDENCIA_CAMBIO)).toHaveLength(2))
    expect(await enCola(TIPO_INCIDENCIA_CAMBIO)).toEqual(
      expect.arrayContaining([expect.objectContaining({ le_toca_a: 'logistica' }), expect.objectContaining({ estado: 'cancelada', nota: 'Ya no hace falta (inventado)' })]),
    )
  })

  it('campo solo agrega notas', async () => {
    await guardar([abasto])
    abrir(`${LISTA}/p1`, 'campo')
    const user = userEvent.setup()
    const nota = await screen.findByRole('button', { name: 'Agregar nota' })
    expect(within(screen.getByRole('main')).getAllByRole('button')).toEqual([nota])
    await user.click(nota)
    await user.type(screen.getByLabelText('Nota'), 'Ya se midió (inventado)')
    expect(amarillos()).toEqual(['Guardar nota'])
    await user.click(screen.getByRole('button', { name: 'Guardar nota' }))
    expect(await screen.findByText(/Ya se midió \(inventado\)\./)).toBeVisible()
    expect(await enCola(TIPO_INCIDENCIA_CAMBIO)).toMatchObject([{ estado: null, le_toca_a: null, prioridad: null, nota: 'Ya se midió (inventado)' }])
  })
})

describe('Más, Hoy y Capturar', () => {
  const dos = [
    pendiente('p1'),
    pendiente('p2', { texto: 'Fuga (inventado)', prioridad: 'urgente' }),
    pendiente('p3', { texto: 'Rampa (inventado)', para_el: '2026-12-20' }),
    pendiente('p4', { texto: 'Puerta (inventado)', prioridad: 'urgente', estado: 'resuelta', cerrada_el: HOY }),
  ]

  it('Más dice cuántos hay abiertos y urgentes', async () => {
    await guardar(dos)
    abrir('/centros/mas')
    const renglon = await screen.findByRole('link', { name: /^Pendientes del centro/ })
    await waitFor(() => expect(renglon).toHaveTextContent('3 abiertos, 1 urgente'))
    expect(renglon).toHaveAttribute('href', LISTA)
    expect(screen.getByRole('link', { name: /^Por enviar/ })).toHaveAttribute('href', '/centros/pendientes')
  })

  it('Formación no los ve en Más ni entra por la dirección', async () => {
    await guardar(dos)
    const { router } = abrir(LISTA, 'formacion')
    expect(await screen.findByRole('heading', { level: 1, name: 'Más' })).toBeVisible()
    expect(router.state.location.pathname).toBe('/centros/mas')
    expect(screen.queryByRole('link', { name: /^Pendientes del centro/ })).not.toBeInTheDocument()
  })

  it('Hoy avisa solo lo urgente o con la fecha vencida', async () => {
    await guardar(dos)
    const { unmount } = abrir('/centros/hoy')
    const aviso = await screen.findByRole('link', { name: /^1 pendiente urgente/ })
    expect(aviso).toHaveAttribute('href', LISTA)
    expect(aviso).toHaveTextContent('1 más con la fecha vencida')
    unmount()
    await guardar([dos[0]!])
    abrir('/centros/hoy')
    await screen.findByText('Hoy no tienes rutinas programadas')
    // Ya con lo guardado a la vista.
    await new Promise((r) => setTimeout(r, 50))
    expect(screen.queryByRole('region', { name: 'Avisos' })).not.toBeInTheDocument()
  })

  it.each([
    ['campo', 'VER', VER],
    ['responsable_centro', 'VER', VER],
    ['campo', 'CDMX', CDMX],
  ] as const)('Capturar: %s ve un solo «Pedir insumos» en %s', async (rol, _codigo, centro) => {
    await guardar([], [], centro)
    await db.plantillas.put(pedidoViejo)
    abrir('/centros/capturar', rol, centro)
    expect(await screen.findByRole('link', { name: /^Pedir insumos/ })).toHaveAttribute('href', `${NUEVO}?tipo=abasto`)
    expect(screen.queryByText('Pedido interno de insumos a CDMX')).not.toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /insumos/i })).toHaveLength(1)
  })
})

it('Por enviar enseña las entregas a clientes, primero las que tienen error, y deja descartarlas', async () => {
  await guardar()
  const registrar = (nombre: string, centro_id: string, fecha_efectiva = HOY) =>
    encolarEntrega(
      {
        entrega_id: null, pedido_id: nombre, carpeta: `org/${nombre}`, folio: 'P-INVENTADO', nombre, lugar_entrega: null, indicaciones: null, centro_id,
        fecha: HOY, fecha_efectiva: HOY, estado: 'programada', entregada_en: null, lineas: [], pedidas: [], nota_cliente: null, nota_interna: null, fotos: [], origenes: [],
      },
      { estado: 'entregada', fecha_efectiva, lineas: [{ nombre: 'Huevo rojo', cantidad: 5, unidad: 'cajas' }], nota_cliente: null, nota_interna: null, fotos: [], origenes: [] },
      [],
      UID_PRUEBA,
    )
  await registrar('Cocina Inventada', VER.id)
  await registrar('Comedor Inventado', VER.id)
  const rechazada = (await db.cola.toArray()).find((e) => (e.payload as { entrega: { nombre: string } }).entrega.nombre === 'Comedor Inventado')!
  await db.cola.update(rechazada.id, { estado: 'error', ultimoError: 'Alguien más ya registró esta entrega.' })

  abrir('/centros/pendientes', 'logistica')
  const seccion = within(await screen.findByRole('region', { name: 'Entregas a clientes' }))
  expect(seccion.getByText('1 con error, 1 por enviar')).toBeVisible()
  expect(seccion.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Entrega de Comedor Inventado', 'Entrega de Cocina Inventada'])
  expect(seccion.getByText('Alguien más ya registró esta entrega.')).toBeVisible()
  expect(seccion.getByRole('link', { name: /^Corregir/ })).toHaveAttribute('href', '/centros/clientes/entregas')
  expect(amarillos()).toEqual(['Reintentar'])

  const user = userEvent.setup()
  await user.click(seccion.getByRole('button', { name: /^Descartar/ }))
  expect(screen.getByText('Se borra de tu celular con sus fotos y no se envía. No se puede deshacer.')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Sí, descartar' }))
  await waitFor(() => expect(seccion.getAllByRole('heading', { level: 3 })).toHaveLength(1))
  expect(await db.cola.count()).toBe(1)
})
