import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LayoutMando } from '../src/features/mando/LayoutMando'
import { PaginaAbasto } from '../src/features/mando/PaginaAbasto'
import * as csv from '../src/lib/mando/csv'
import type { AbastoRed, CentroAbasto, ProductoAbasto, VacunaAbasto } from '../src/lib/mando/abasto'
import type { RolApp } from '../src/lib/supabase/roles'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import { crearClienteFalso, RESPUESTA_SIN_FUNCION } from './apoyo/clienteFalso'

/* Abasto en el Mando (RF-MAN-06). Centros, productos y cantidades INVENTADOS. */
const centro = (id: string, codigo: string, nombre: string, cambios: Partial<CentroAbasto> = {}): CentroAbasto => ({
  id, codigo, nombre, ultimo_conteo: '2026-12-21', etapas_sin_producto: [], parvadas_sin_bitacora: 0, parvadas_sin_alimento_reciente: 0, ...cambios,
})
const SIN_AJUSTE = { cantidad: null, nota: null, en_camino: null, en_camino_en: null }
const producto = (centro_id: string, insumo_id: string, nombre: string, cambios: Partial<ProductoAbasto> = {}): ProductoAbasto => ({
  centro_id, insumo_id, nombre, categoria: 'otro', unidad: 'kg', unidad_habitual: null, conteo_fecha: '2026-12-21', existencia: 700,
  uso: { por: 'bitacoras', diario: 42, aves: 420, desde: '2026-11-27', hasta: '2026-12-24', dias_con_dato: 26, dias: 28, dias_estimados: 0, diario_7: null },
  necesita: 1176, disponible: 536, propuesta: 640, motivo: null, contado_despues: false, ...SIN_AJUSTE, ...cambios,
})
const sinDato = { uso: null, necesita: null, disponible: null, propuesta: null } as const
const vacuna = (nombre: string, cambios: Partial<VacunaAbasto> = {}): VacunaAbasto => ({ centro_id: 'c1', vacuna: nombre.toLowerCase(), nombre, dosis: 1, aves: 462, desde: '2026-12-29', vencidas: 0, ...SIN_AJUSTE, ...cambios })

const POSTURA = producto('c1', 'postura', 'Postura', { categoria: 'alimento', unidad_habitual: 'bulto_40' })
const DATOS: AbastoRed = {
  hoy: '2026-12-25',
  por_ligar: 2,
  centros: [centro('c1', 'VER', 'Demo', { etapas_sin_producto: ['desarrollo'] }), centro('c2', 'CDMX', 'Prueba'), centro('c3', 'TET', 'Ensayo', { ultimo_conteo: null })],
  productos: [
    POSTURA,
    producto('c2', 'postura', 'Postura', { categoria: 'alimento', unidad_habitual: 'bulto_40', disponible: 1476, propuesta: 0 }),
    producto('c3', 'postura', 'Postura', { ...sinDato, categoria: 'alimento', unidad_habitual: 'bulto_40', conteo_fecha: null, existencia: null, motivo: 'sin_conteo' }),
    producto('c1', 'cal', 'Cal', { ...sinDato, motivo: 'un_conteo' }),
    producto('c1', 'cajas', 'Cajas', { categoria: 'empaque', unidad: 'piezas', propuesta: 0 }),
  ],
  vacunas: [vacuna('Vacuna A', { vencidas: 1 }), vacuna('Vacuna B', { aves: null, cantidad: 3 })],
  pedidos: [{ id: 'p1', centro_id: 'c1', texto: 'Malla (inventada)', cantidad: '3 piezas', para_el: null, prioridad: 'urgente', categoria: 'abasto', estado: 'abierta', dias_abierta: 4 }],
  clientes: [{ solicitud_id: 's1', folio: 'S-0001', estado: 'confirmada', fecha: null, centro_id: 'c2', producto: 'Alimento de ejemplo', cantidad: 5, unidad: 'costales' }],
}

function abrir({ roles = ['compras'] as RolApp[], datos = DATOS as AbastoRed | null, ruta = '/mando/abasto' } = {}) {
  const { cliente, control } = crearClienteFalso()
  control.respuestasRpc.abasto_de_la_red = datos ? { data: datos, error: null } : RESPUESTA_SIN_FUNCION
  control.respuestasRpc.guardar_abasto = { data: null, error: null }
  const rpc = vi.spyOn(cliente, 'rpc')
  const sesion = { cliente: cliente as unknown as SupabaseClient, roles, persona: null, membresias: [], centros: [], sesion: null } as unknown as EstadoSesion
  const router = createMemoryRouter(
    [{ element: <LayoutMando />, children: [{ path: '/mando/abasto', element: <PaginaAbasto />, handle: { titulo: 'Abasto', tituloPropio: true } }, { path: '/mando/*', element: <p>Otra pantalla</p> }] }],
    { initialEntries: [ruta] },
  )
  render(
    <SesionContexto value={sesion}>
      <RouterProvider router={router} />
    </SesionContexto>,
  )
  const guardados = () => rpc.mock.calls.filter(([funcion]) => funcion === 'guardar_abasto').map((llamada) => (llamada as unknown as [string, { p: unknown }])[1].p)
  return { control, guardados, router, user: userEvent.setup() }
}
const amarillos = () => [...document.querySelectorAll('main .bg-yema')]
const parte = (nombre: string) => screen.findByRole('region', { name: nombre })
const papel = () => document.querySelector<HTMLElement>('.print\\:flex')!
const abrirPostura = async (user: ReturnType<typeof userEvent.setup>) => user.click(await screen.findByRole('button', { name: 'Cambiar Postura, Demo' }))

afterEach(() => vi.restoreAllMocks())

describe('Abasto', () => {
  it('dice qué pedir, de dónde sale, a quién le sobra y qué centro no entra', async () => {
    abrir()
    expect(await screen.findByText('Hay que pedir 1 producto para las próximas cuatro semanas. A 2 les faltan datos.')).toBeInTheDocument()
    const pedir = await parte('Qué pedir')
    expect(pedir).toHaveTextContent('Pedir 640 kg (16 bultos de 40). Sin contar a Ensayo')
    expect(pedir).toHaveTextContent('Demo: pedir 640 kg (16 bultos de 40)')
    expect(pedir).toHaveTextContent('Usa 42 kg al día para 420 aves: 26 de 28 días con dato en sus bitácoras.')
    expect(pedir).toHaveTextContent('Hoy quedan unos 536 kg. Contado el 21 dic, hace 4 días.')
    expect(within(pedir).getAllByText(/le sobran/)).toHaveLength(1)
    expect(pedir).toHaveTextContent('A Prueba le sobran unos 300 kg, para repartir entre toda la red.')
    expect(pedir).toHaveTextContent('Prueba: no hace falta')
    expect(screen.getByText('Ensayo no ha contado su bodega en los últimos cuatro meses: no entra en la propuesta.')).toBeInTheDocument()
    expect(screen.getByText('Demo sirve alimento de desarrollo y no lo tiene en su bodega.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ver en Productos' })).toHaveAttribute('href', '/mando/administracion/productos')
    expect(pedir).toHaveTextContent('Supone que las próximas cuatro semanas serán como las últimas: si las aves están creciendo, hará falta más.')
    expect(amarillos()).toEqual([])
    expect(document.body).not.toHaveTextContent('$')
  })

  it('«Faltan datos» dice el motivo y no pone un número', async () => {
    const { user } = abrir()
    await user.click(await screen.findByRole('button', { name: /Faltan datos/ }))
    const renglon = (inicio: string) => screen.getAllByRole('listitem').find((li) => li.textContent.startsWith(inicio))!
    const cal = renglon('Cal, Demo')
    expect(cal).toHaveTextContent('Hacen falta dos conteos con una semana entre ellos.')
    expect(cal).not.toHaveTextContent(/\d/)
    expect(renglon('Postura, Ensayo')).toHaveTextContent('Ensayo no lo ha contado en los últimos cuatro meses.')
  })

  it('vacunas, pedidos, clientes y existencias', async () => {
    abrir()
    const vacunas = await parte('Vacunas de las próximas cuatro semanas')
    expect(vacunas).toHaveTextContent('Vacuna A, Demo: 462 aves, desde el 29 dic')
    expect(vacunas).toHaveTextContent('1 vencida')
    expect(vacunas).toHaveTextContent('Frascos: por definir con el MVZ.')
    expect(vacunas).toHaveTextContent('Falta saber cuántas aves hay.')
    expect(vacunas).toHaveTextContent('Pedir 3 frascos.')
    const pedidos = await parte('Lo que piden los centros')
    expect(pedidos).toHaveTextContent(/Malla \(inventada\).*3 piezas\. Demo\. Por pedir.*Hace 4 días.*Urgente/)
    expect(within(pedidos).getByRole('link', { name: 'Atender en Pendientes' })).toHaveAttribute('href', '/mando/pendientes?tipo=todos&toca=compras')
    expect(await parte('Lo que aceptaron los clientes')).toHaveTextContent(/Alimento de ejemplo: 5 costales.*S-0001\. Prueba\. Sin fecha/)
    const existencias = await parte('Existencias por centro')
    expect(existencias).toHaveTextContent(/CIIDENNA Demo.*Postura, 12 días: pocos días.*Contó el 21 dic, hace 4 días.*Alcanza para 12 días/)
    expect(existencias).toHaveTextContent(/CIIDENNA Ensayo.*No ha contado su bodega.*Días de alimento: sin dato.*Sin contar/)
  })

  it('lo que el rol no ve no se dibuja; lo vacío lo dice', async () => {
    abrir({ roles: ['administracion'], datos: { ...DATOS, productos: [], vacunas: null, pedidos: null, clientes: [] } })
    expect(await screen.findByText('Todavía no hay datos para proponer una compra.')).toBeInTheDocument()
    expect(await parte('Lo que aceptaron los clientes')).toHaveTextContent('Nada por ahora.')
    expect(screen.queryByRole('region', { name: /Vacunas/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Lo que piden los centros' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Descargar lista' })).not.toBeInTheDocument()
  })

  it('solo Compras cambia todo; el MVZ, los frascos; los demás, nada', async () => {
    const { user } = abrir({ roles: ['mvz'] })
    await parte('Qué pedir')
    expect(screen.getAllByRole('button', { name: /^Cambiar/ }).map((b) => b.textContent)).toEqual(['Cambiar Vacuna A, Demo', 'Cambiar Vacuna B, Demo'])
    await user.click(screen.getByRole('button', { name: 'Cambiar Vacuna A, Demo' }))
    expect(screen.getByLabelText('Frascos a pedir')).toBeInTheDocument()
    expect(screen.queryByLabelText(/Ya va en camino/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Ya pedí/ })).not.toBeInTheDocument()
  })

  it.each(['admin_app', 'direccion', 'administracion'] as const)('%s no ve «Cambiar»', async (rol) => {
    abrir({ roles: [rol] })
    await parte('Qué pedir')
    expect(screen.queryByRole('button', { name: /^Cambiar/ })).not.toBeInTheDocument()
  })

  it('manda solo lo que cambió, avisa con el foco y vuelve a leer', async () => {
    const { user, guardados, control } = abrir()
    await abrirPostura(user)
    expect(amarillos()).toEqual([screen.getByRole('button', { name: 'Guardar' })])
    expect(screen.getByText('La app propone 640 kg. Vacío usa la propuesta.')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Cantidad a pedir (kg)'), '600')
    control.respuestasRpc.abasto_de_la_red = { data: { ...DATOS, productos: [{ ...POSTURA, cantidad: 600 }] }, error: null }
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    const aviso = await screen.findByText('Postura, Demo: cambios guardados.')
    expect(guardados()).toEqual([{ centro_id: 'c1', insumo_id: 'postura', cantidad: 600 }])
    expect(document.activeElement).toContainElement(aviso)
    expect(await screen.findByText('Ajustada. La app propone 640 kg.')).toBeInTheDocument()
    expect(amarillos()).toEqual([])
  })

  it('si falla, lo escrito se queda y se dice por qué', async () => {
    const { user, control, guardados } = abrir()
    await abrirPostura(user)
    await user.type(screen.getByLabelText(/^Nota/), 'Cuesta $')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(screen.getByText('Quita los precios.')).toBeInTheDocument()
    expect(guardados()).toEqual([])
    await user.clear(screen.getByLabelText(/^Nota/))
    await user.type(screen.getByLabelText(/^Nota/), 'Llega el lunes')
    control.respuestasRpc.guardar_abasto = { data: null, error: { code: '22023', message: 'Ese producto o ese centro ya no está activo.' } }
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('Ese producto o ese centro ya no está activo.')).toBeInTheDocument()
    expect(screen.getByLabelText(/^Nota/)).toHaveValue('Llega el lunes')
  })

  it('«Ya pedí» suma a lo que iba en camino y «Ya llegó» lo quita', async () => {
    const { user, guardados } = abrir({ datos: { ...DATOS, productos: [{ ...POSTURA, propuesta: 440, en_camino: 200, en_camino_en: '2026-12-22T18:00:00Z' }] } })
    expect(await parte('Qué pedir')).toHaveTextContent('En camino: 200 kg, desde el 22 dic.')
    await abrirPostura(user)
    await user.click(screen.getByRole('button', { name: 'Ya pedí 440 kg' }))
    expect(await screen.findByText('Postura, Demo: 440 kg en camino.')).toBeInTheDocument()
    await abrirPostura(user)
    await user.click(screen.getByRole('button', { name: 'Ya llegó' }))
    await waitFor(() => expect(guardados()).toEqual([{ centro_id: 'c1', insumo_id: 'postura', en_camino: 640 }, { centro_id: 'c1', insumo_id: 'postura', en_camino: null }]))
  })

  it('si el centro contó después de marcarlo, lo dice y «Ya llegó» sale en el renglón', async () => {
    const enCamino = { ...POSTURA, propuesta: 440, en_camino: 200, en_camino_en: '2026-12-20T18:00:00Z', contado_despues: true }
    const { user, guardados } = abrir({ datos: { ...DATOS, productos: [enCamino] } })
    expect(await parte('Qué pedir')).toHaveTextContent('El centro lo contó el 21 dic, después de marcarlo: si ya llegó, puede estar en ese conteo.')
    await user.click(screen.getByRole('button', { name: 'Ya llegó Postura, Demo' }))
    const aviso = await screen.findByText(/^Postura, Demo: ya llegó/)
    expect(guardados()).toEqual([{ centro_id: 'c1', insumo_id: 'postura', en_camino: null }])
    expect(document.activeElement).toContainElement(aviso)
  })

  it('el formulario avisa que marcar algo en camino quita la cantidad cambiada', async () => {
    const { user } = abrir({ datos: { ...DATOS, productos: [{ ...POSTURA, cantidad: 600 }] } })
    await abrirPostura(user)
    const aviso = 'Al marcar algo en camino se quita la cantidad que cambiaste (600 kg).'
    expect(screen.getByText(aviso)).toBeInTheDocument()
    // Si también la cambia aquí, se guarda la que escribió.
    await user.type(screen.getByLabelText('Cantidad a pedir (kg)'), '0')
    expect(screen.queryByText(aviso)).not.toBeInTheDocument()
  })

  it('«Cancelar» regresa el foco; lo escrito sobrevive a abrir otro renglón', async () => {
    const { user } = abrir()
    await abrirPostura(user)
    await user.type(screen.getByLabelText('Cantidad a pedir (kg)'), '5')
    await user.click(screen.getByRole('button', { name: 'Cambiar Vacuna A, Demo' }))
    expect(screen.getAllByRole('button', { name: 'Guardar' })).toHaveLength(1)
    expect(screen.getByText('Cambios sin guardar')).toBeInTheDocument()
    await abrirPostura(user)
    expect(screen.getByLabelText('Cantidad a pedir (kg)')).toHaveValue('5')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.getByRole('button', { name: 'Cambiar Postura, Demo' })).toHaveFocus()
    expect(screen.queryByText('Cambios sin guardar')).not.toBeInTheDocument()
  })

  it('?centro= deja solo ese centro, también en el archivo', async () => {
    const descargar = vi.spyOn(csv, 'descargarCsv').mockImplementation(() => undefined)
    const { user, router } = abrir({ ruta: '/mando/abasto?centro=CDMX' })
    expect(await screen.findByText('No hace falta pedir nada para las próximas cuatro semanas.')).toBeInTheDocument()
    expect(screen.queryByText(/Malla/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Descargar lista' }))
    expect(descargar).toHaveBeenCalledExactlyOnceWith(expect.not.stringContaining('Demo'), 'Lista de compra, Prueba, 25 dic.csv')
    fireEvent.change(screen.getByRole('combobox', { name: 'Centro' }), { target: { value: 'todos' } })
    expect(router.state.location.search).toBe('')
    expect(await screen.findByText(/^Hay que pedir 1 producto/)).toBeInTheDocument()
  })

  it('el papel lleva todo aunque esté plegado, sin lo que piden centros y clientes', async () => {
    abrir()
    await parte('Qué pedir')
    const hoja = papel()
    expect(hoja).toHaveTextContent('Toda la red, 25 de diciembre de 2026. Para cuatro semanas.')
    expect(hoja).toHaveTextContent('Supone que las próximas cuatro semanas serán como las últimas')
    expect(hoja).toHaveTextContent(/Postura.*Demo.*640 kg \(16 bultos de 40\).*Prueba.*Nada.*Total.*Sin contar a Ensayo/)
    expect(hoja).toHaveTextContent('Cal, Demo: Hacen falta dos conteos con una semana entre ellos.')
    expect(hoja).toHaveTextContent(/Vacuna B.*Falta saber cuántas.*3 frascos/)
    expect(hoja).not.toHaveTextContent(/Malla|S-0001|\$/)
  })

  it('si la base todavía no lo tiene, lo dice', async () => {
    abrir({ datos: null })
    expect(await screen.findByText('Todavía no está listo')).toBeInTheDocument()
  })
})
