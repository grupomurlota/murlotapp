import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { LayoutMando } from '../src/features/mando/LayoutMando'
import { PaginaPendientesRed } from '../src/features/mando/PaginaPendientesRed'
import { sumarDiasFecha } from '../src/lib/dominio/fechas'
import type { CambioIncidencia, Incidencia } from '../src/lib/dominio/incidencias'
import type { RolApp } from '../src/lib/supabase/roles'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import { fechaHoyMexico } from '../src/lib/supabase/tipos'
import { crearClienteFalso } from './apoyo/clienteFalso'

/* Pendientes de todos los centros en el Mando. Datos INVENTADOS. */
const hace = (dias: number) => sumarDiasFecha(fechaHoyMexico(), -dias)
const CENTROS = [
  { id: 'c1', codigo: 'CDMX', nombre: 'Prueba', activo: true },
  { id: 'c2', codigo: 'VER', nombre: 'Demo', activo: true },
]
const pendiente = (id: string, centro_id: string, texto: string, cambios: Partial<Incidencia> = {}): Incidencia => ({
  id, centro_id, area_id: null, categoria: 'otra', texto, cantidad: null, para_el: null, prioridad: 'normal', le_toca_a: 'centro', estado: 'abierta', foto_ruta: null, abierta_el: hace(2), cerrada_el: null, creado_por: null, ...cambios,
})
const MALLA = pendiente('p1', 'c2', 'Malla para corral (inventado)', { categoria: 'abasto', le_toca_a: 'compras', abierta_el: hace(7), cantidad: '3 piezas' })
const BISAGRA = pendiente('p2', 'c2', 'Bisagra floja (inventado)', { categoria: 'mantenimiento', abierta_el: hace(1), prioridad: 'urgente' })
const FOCO = pendiente('p3', 'c1', 'Foco fundido (inventado)', { categoria: 'equipo' })
const CERRADO = pendiente('p4', 'c1', 'Cubeta rota (inventado)', { estado: 'resuelta', cerrada_el: hace(1) })
const TODOS = [MALLA, BISAGRA, FOCO, CERRADO]

function abrir(ruta: string, { roles = ['direccion'] as RolApp[], pendientes = TODOS, cambios = [] as CambioIncidencia[] } = {}) {
  const { cliente, control } = crearClienteFalso({ tablas: { centros: CENTROS, v_incidencias: pendientes, incidencias_cambios: cambios } })
  const respuesta = { error: null as { code: string } | null }
  const insert = vi.fn(async (_tabla: string, _fila: Record<string, unknown>) => ({ ...respuesta }))
  const prohibido = vi.fn()
  const from = (tabla: string) =>
    Object.assign(cliente.from(tabla), { insert: (fila: Record<string, unknown>) => insert(tabla, fila), update: prohibido, upsert: prohibido, delete: prohibido })
  const sesion = { cliente: { ...cliente, from } as unknown as SupabaseClient, roles, persona: null, membresias: [], centros: [], sesion: null } as unknown as EstadoSesion
  const router = createMemoryRouter(
    [
      {
        element: <LayoutMando />,
        children: [
          { path: '/mando/pendientes', element: <PaginaPendientesRed />, handle: { titulo: 'Pendientes' } },
          { path: '/mando/*', element: <p>Otra pantalla</p>, handle: { titulo: 'Otra' } },
        ],
      },
    ],
    { initialEntries: [ruta] },
  )
  render(
    <SesionContexto value={sesion}>
      <RouterProvider router={router} />
    </SesionContexto>,
  )
  return { control, insert, prohibido, respuesta, user: userEvent.setup() }
}
const amarillos = () => [...document.querySelectorAll('main .bg-yema')]
const fila = (texto: RegExp) => screen.findByRole('button', { name: texto })

describe('Pendientes de la red', () => {
  it('Dirección ve los dos centros, lo urgente primero, con días y a quién le toca', async () => {
    abrir('/mando/pendientes')
    const demo = await screen.findByRole('region', { name: 'CIIDENNA Demo' })
    const filas = within(demo).getAllByRole('button').map((b) => b.textContent)
    expect(filas).toHaveLength(2)
    expect(filas[0]).toMatch(/Bisagra floja.*Urgente.*1día/)
    expect(filas[1]).toMatch(/Malla para corral.*Falta material: Por pedir.*Le toca a: Compras.*7días/)
    expect(within(screen.getByRole('region', { name: 'CIIDENNA Prueba' })).getAllByRole('button')).toHaveLength(1)
    expect(screen.getByText(/^3 abiertos, 1 urgente\./)).toBeInTheDocument()
    expect(screen.queryByText(/Cubeta rota/)).not.toBeInTheDocument()
    expect(amarillos()).toEqual([screen.getByRole('button', { name: 'Agregar pendiente' })])
  })

  it('Compras entra viendo lo suyo y lo puede quitar', async () => {
    const { user } = abrir('/mando/pendientes', { roles: ['compras'] })
    expect(await fila(/Malla para corral/)).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Le toca a' })).toHaveValue('compras')
    expect(screen.queryByText(/Bisagra floja/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Quitar filtros' }))
    expect(await fila(/Bisagra floja/)).toBeInTheDocument()
  })

  it('«Marcar en camino» agrega un cambio y nunca modifica el pendiente', async () => {
    const { user, insert, prohibido } = abrir('/mando/pendientes?centro=VER&tipo=abasto')
    await user.click(await fila(/Malla para corral/))
    expect(screen.queryByText(/Bisagra floja/)).not.toBeInTheDocument()
    expect(amarillos()).toEqual([screen.getByRole('button', { name: 'Marcar en camino' })])
    await user.type(screen.getByLabelText(/^Nota/), 'Sale el lunes')
    await user.click(screen.getByRole('button', { name: 'Marcar en camino' }))
    expect(await screen.findByText('Malla para corral (inventado): en camino.')).toBeInTheDocument()
    expect(insert).toHaveBeenCalledExactlyOnceWith('incidencias_cambios', {
      id: expect.stringMatching(/^[0-9a-f-]{36}$/), incidencia_id: 'p1', centro_id: 'c2', estado: 'en_atencion', prioridad: null, le_toca_a: null, nota: 'Sale el lunes', hecho_en: expect.any(String),
    })
    expect(prohibido).not.toHaveBeenCalled()
  })

  it('si falla al guardar conserva la nota y reintenta con el mismo identificador', async () => {
    const { user, insert, respuesta } = abrir('/mando/pendientes')
    await user.click(await fila(/Malla para corral/))
    await user.type(screen.getByLabelText(/^Nota/), 'Ya se pidió')
    respuesta.error = { code: '' }
    await user.click(screen.getByRole('button', { name: 'Marcar en camino' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo guardar')
    expect(screen.getByLabelText(/^Nota/)).toHaveValue('Ya se pidió')
    // El primer intento sí había llegado: la base contesta que ya lo tiene.
    respuesta.error = { code: '23505' }
    await user.click(screen.getByRole('button', { name: 'Marcar en camino' }))
    expect(await screen.findByText('Malla para corral (inventado): en camino.')).toBeInTheDocument()
    expect(insert.mock.calls[1]).toEqual(insert.mock.calls[0])
  })

  it('si cambia lo escrito tras perder la respuesta no quedan dos: dice que lo anterior sí se guardó', async () => {
    const { user, insert, respuesta } = abrir('/mando/pendientes')
    await user.click(await fila(/Malla para corral/))
    await user.type(screen.getByLabelText(/^Nota/), 'Ya se pidio')
    respuesta.error = { code: '' }
    await user.click(screen.getByRole('button', { name: 'Marcar en camino' }))
    await screen.findByText('No se pudo guardar')
    await user.type(screen.getByLabelText(/^Nota/), ' ayer')
    respuesta.error = { code: '23505' }
    await user.click(screen.getByRole('button', { name: 'Marcar en camino' }))
    expect(await screen.findByText('Lo que mandaste antes sí se guardó')).toBeInTheDocument()
    expect(insert.mock.calls[1]![1].id).toBe(insert.mock.calls[0]![1].id)
    expect(screen.queryByText('Malla para corral (inventado): en camino.')).not.toBeInTheDocument()
    expect(screen.getByLabelText(/^Nota/)).toHaveValue('Ya se pidio ayer')
    // Si de todos modos hace falta, sale como un cambio aparte.
    respuesta.error = null
    await user.click(screen.getByRole('button', { name: 'Marcar en camino' }))
    expect(await screen.findByText('Malla para corral (inventado): en camino.')).toBeInTheDocument()
    expect(insert.mock.calls[2]![1].id).not.toBe(insert.mock.calls[0]![1].id)
  })

  it('un pendiente nuevo corregido tras perder la respuesta tampoco queda dos veces', async () => {
    const { user, insert, respuesta } = abrir('/mando/pendientes?centro=VER')
    await user.click(await screen.findByRole('button', { name: 'Agregar pendiente' }))
    const texto = screen.getByLabelText(/^¿Qué falta/)
    await user.type(texto, 'Cubeta inventada')
    respuesta.error = { code: '' }
    await user.click(screen.getByRole('button', { name: 'Guardar pendiente' }))
    await screen.findByText('No se pudo guardar')
    await user.type(texto, ' azul')
    respuesta.error = null
    await user.click(screen.getByRole('button', { name: 'Guardar pendiente' }))
    expect(await screen.findByText(/^Se agregó a /)).toBeInTheDocument()
    expect(insert.mock.calls[1]![1]).toMatchObject({ id: insert.mock.calls[0]![1].id, texto: 'Cubeta inventada azul' })
  })

  it('con el reloj de la computadora atrasado, el cambio queda después del último', async () => {
    const adelante = new Date(Date.now() + 600_000).toISOString()
    const cambio: CambioIncidencia = { id: 'h1', incidencia_id: 'p1', centro_id: 'c2', estado: null, prioridad: null, le_toca_a: null, nota: 'Se midió otra vez', hecho_en: adelante, creado_por: null }
    const { user, insert } = abrir('/mando/pendientes', { cambios: [cambio] })
    await user.click(await fila(/Malla para corral/))
    await screen.findByText(/Se midió otra vez/)
    await user.click(screen.getByRole('button', { name: 'Marcar en camino' }))
    await screen.findByText('Malla para corral (inventado): en camino.')
    expect(Date.parse(String(insert.mock.calls[0]![1].hecho_en))).toBeGreaterThan(Date.parse(adelante))
  })

  it('cancelar pide el motivo', async () => {
    const { user, insert } = abrir('/mando/pendientes')
    await user.click(await fila(/Foco fundido/))
    await user.click(screen.getByRole('button', { name: 'Cancelar pendiente' }))
    expect(screen.getByText('Escribe por qué se cancela.')).toBeInTheDocument()
    expect(screen.getByLabelText(/^Nota/)).toHaveFocus()
    expect(insert).not.toHaveBeenCalled()
  })

  it('cambia a quién le toca sin tocar el estado', async () => {
    const { user, insert } = abrir('/mando/pendientes')
    await user.click(await fila(/Foco fundido/))
    const formulario = within(screen.getByRole('region', { name: 'CIIDENNA Prueba' }))
    await user.selectOptions(formulario.getByRole('combobox', { name: 'Le toca a' }), 'Logística')
    await user.click(formulario.getByRole('button', { name: 'Guardar sin cambiar el estado' }))
    await screen.findByText('Foco fundido (inventado): cambios guardados.')
    expect(insert.mock.calls[0]![1]).toMatchObject({ estado: null, prioridad: null, le_toca_a: 'logistica', nota: null })
  })

  it('admin_app ve todo, con la historia, pero sin botones para cambiar', async () => {
    const cambio: CambioIncidencia = { id: 'h1', incidencia_id: 'p1', centro_id: 'c2', estado: null, prioridad: null, le_toca_a: null, nota: 'Se midió otra vez', hecho_en: `${hace(1)}T18:00:00Z`, creado_por: null }
    const { user } = abrir('/mando/pendientes', { roles: ['admin_app'], cambios: [cambio] })
    await user.click(await fila(/^Ver Malla para corral/))
    expect(await screen.findByText(/Se midió otra vez/)).toBeInTheDocument()
    expect(screen.getByText('3 piezas')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Marcar|Agregar|Guardar|Cancelar/ })).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/^Nota/)).not.toBeInTheDocument()
  })

  it('agrega un pendiente: propone a quién le toca y conserva lo escrito si falla', async () => {
    const { user, insert, respuesta } = abrir('/mando/pendientes?centro=VER')
    await user.click(await screen.findByRole('button', { name: 'Agregar pendiente' }))
    const formulario = within(screen.getByRole('region', { name: 'Agregar pendiente' }))
    expect(formulario.getByLabelText('Centro')).toHaveValue('c2')
    await user.click(formulario.getByRole('button', { name: 'Guardar pendiente' }))
    expect(formulario.getByText('Escribe qué falta o qué pasó.')).toBeInTheDocument()
    await user.type(formulario.getByLabelText('¿Qué falta o qué pasó?'), 'Bebederos (inventado)')
    await user.selectOptions(formulario.getByLabelText('Tipo'), 'Falta material')
    expect(formulario.getByLabelText('Le toca a')).toHaveValue('compras')
    await user.click(formulario.getByLabelText('Es urgente'))
    expect(formulario.getByText('Si es urgente, llama también.')).toBeInTheDocument()
    expect(amarillos()).toHaveLength(1)
    respuesta.error = { code: '' }
    await user.click(formulario.getByRole('button', { name: 'Guardar pendiente' }))
    expect(await formulario.findByRole('alert')).toHaveTextContent('No se pudo guardar')
    expect(formulario.getByLabelText('¿Qué falta o qué pasó?')).toHaveValue('Bebederos (inventado)')
    respuesta.error = null
    await user.click(formulario.getByRole('button', { name: 'Guardar pendiente' }))
    expect(await screen.findByText('Se agregó a CIIDENNA Demo. Le toca a: Compras.')).toBeInTheDocument()
    expect(insert).toHaveBeenLastCalledWith('incidencias', {
      id: expect.any(String), centro_id: 'c2', area_id: null, categoria: 'abasto', texto: 'Bebederos (inventado)', cantidad: null, para_el: null, prioridad: 'urgente', le_toca_a: 'compras', abierta_el: hace(0),
    })
  })

  it('un cerrado se puede volver a abrir', async () => {
    const { user, insert } = abrir('/mando/pendientes')
    await user.click(await screen.findByRole('button', { name: 'Cerrados' }))
    await user.click(await fila(/^Ver Cubeta rota/))
    await user.click(screen.getByRole('button', { name: 'Volver a abrir' }))
    await waitFor(() => expect(insert.mock.calls[0]?.[1]).toMatchObject({ incidencia_id: 'p4', estado: 'abierta' }))
  })

  it('sin conexión lo dice', async () => {
    const enLinea = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    abrir('/mando/pendientes')
    expect(await screen.findByText('Sin conexión')).toBeInTheDocument()
    enLinea.mockRestore()
  })

  it('si la base todavía no los tiene, dice que no está listo', async () => {
    const { cliente } = crearClienteFalso({ tablas: { centros: CENTROS } })
    const from = (tabla: string) => (tabla === 'v_incidencias' ? crearClienteFalso({ errorConsultas: { code: 'PGRST205' } }).cliente.from(tabla) : cliente.from(tabla))
    const sesion = { cliente: { ...cliente, from }, roles: ['direccion'], persona: null, membresias: [], centros: [], sesion: null } as unknown as EstadoSesion
    const router = createMemoryRouter([{ path: '/', element: <PaginaPendientesRed /> }])
    render(
      <SesionContexto value={sesion}>
        <RouterProvider router={router} />
      </SesionContexto>,
    )
    expect(await screen.findByText('Todavía no está listo')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Agregar pendiente' })).not.toBeInTheDocument()
  })
})
