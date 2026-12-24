import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import { SeccionUmbrales } from '../src/features/admin/SeccionUmbrales'
import type { Umbral } from '../src/features/mando/useDatosMando'

/** Límites inventados para pruebas. */
const umbral = (id: string, indicador: Umbral['indicador'], severidad: Umbral['severidad'], valor: number, extra: Partial<Umbral> = {}): Umbral => ({
  id,
  indicador,
  etapa: null,
  centro_id: null,
  severidad,
  valor,
  por_definir: true,
  activo: true,
  notas: null,
  ...extra,
})

function crearCliente(otros: Umbral[] = []) {
  let filas = [
    umbral('m-a', 'mortalidad_diaria', 'aviso', 0.3),
    umbral('m-c', 'mortalidad_diaria', 'critica', 1),
    umbral('p-a', 'postura_minima', 'aviso', 60, { etapa: 'reproductora' }),
    umbral('p-c', 'postura_minima', 'critica', 45, { etapa: 'reproductora', por_definir: false }),
    ...otros,
  ]
  const control = { fallaEn: null as string | null, error: { message: 'Failed to fetch' } as object, fallaLectura: false, sinEfecto: false, espera: null as Promise<void> | null }
  const cambios: [string, object][] = []
  const from = (tabla: string) => {
    const lectura = () => (control.fallaLectura ? { data: null, error: { message: 'Failed to fetch' } } : { data: tabla === 'centros' ? [] : filas, error: null })
    const consulta = {
      select: () => consulta,
      order: () => consulta,
      then: (bien: (r: unknown) => unknown) => Promise.resolve(lectura()).then(bien),
      update: (datos: object) => ({
        eq: async (_columna: string, id: string) => {
          await control.espera
          if (control.fallaEn === id) return { error: control.error }
          cambios.push([id, datos])
          if (!control.sinEfecto) filas = filas.map((f) => (f.id === id ? { ...f, ...datos } : f))
          return { error: null }
        },
      }),
    }
    return consulta
  }
  return { cliente: { from } as unknown as SupabaseClient, control, cambios }
}

async function montar({ puedeEditar = true, otros = [] as Umbral[] } = {}) {
  const falso = crearCliente(otros)
  render(<SeccionUmbrales cliente={falso.cliente} puedeEditar={puedeEditar} />)
  await screen.findByRole('heading', { name: 'Límites que disparan alertas' })
  return { ...falso, user: userEvent.setup() }
}

type Usuario = ReturnType<typeof userEvent.setup>
const campo = (nombre: string) => screen.getByRole('textbox', { name: nombre })
const AVISO = 'Aviso. Valor en porcentaje, aviso de mortalidad del día'
const CRITICA = 'Crítica. Valor en porcentaje, crítica de mortalidad del día'
const POSTURA_AVISO = 'Aviso. Valor en porcentaje, aviso de postura baja, solo reproductoras'
const guardar = () => screen.getByRole('button', { name: /^Guardar / })
const sinBarra = () => expect(screen.queryByRole('button', { name: /^Guardar/ })).toBeNull()
async function escribir(user: Usuario, nombre: string, texto: string) {
  await user.clear(campo(nombre))
  await user.type(campo(nombre), texto)
}

describe('Administración · Umbrales (RF-ADM-04)', () => {
  it('cada control dice de qué límite es y no hay nada que guardar al abrir', async () => {
    await montar()
    for (const tipo of ['textbox', 'checkbox'] as const) {
      const nombres = screen.getAllByRole(tipo).map((c) => (c as HTMLInputElement).labels![0]!.textContent)
      expect(nombres).toHaveLength(4)
      expect(new Set(nombres).size).toBe(4)
    }
    expect(screen.getByText('1 de 4 confirmados por el MVZ')).toBeVisible()
    sinBarra()
  })

  it('un límite de un indicador que esta versión no conoce no se muestra ni se cuenta', async () => {
    const nuevo = umbral('n-a', 'algo_nuevo' as Umbral['indicador'], 'aviso', 5, { por_definir: false })
    const { user } = await montar({ otros: [nuevo] })
    expect(screen.getByText('1 de 4 confirmados por el MVZ')).toBeVisible()
    expect(within(screen.getByRole('list', { name: 'Límites por indicador' })).getAllByRole('listitem')).toHaveLength(2)
    // Tampoco después de guardar, cuando se vuelve a leer.
    await escribir(user, AVISO, '0.5')
    await user.click(guardar())
    expect(await screen.findByText('Guardamos el cambio.')).toBeVisible()
    expect(screen.getByText('1 de 4 confirmados por el MVZ')).toBeVisible()
  })

  it('una sola barra guarda todos los cambios, y solo los cambios', async () => {
    const { user, cambios } = await montar()
    await escribir(user, AVISO, '0.5')
    await user.click(screen.getByRole('checkbox', { name: 'Confirmado por el MVZ: crítica de mortalidad del día' }))
    expect(guardar()).toHaveTextContent('Guardar 2 cambios')
    await user.click(guardar())
    expect(await screen.findByText('Guardamos los 2 cambios.')).toBeVisible()
    expect(cambios).toEqual([
      ['m-a', { valor: 0.5, por_definir: true }],
      ['m-c', { valor: 1, por_definir: false }],
    ])
    expect(screen.getByText('2 de 4 confirmados por el MVZ')).toBeVisible()
    sinBarra()
    expect(screen.getByRole('heading', { name: 'Límites que disparan alertas' })).toHaveFocus()
  })

  it('un límite con coma decimal se guarda y deja de contar como cambio', async () => {
    const { user, cambios } = await montar()
    await escribir(user, AVISO, '0,5')
    await user.click(guardar())
    expect(await screen.findByText('Guardamos el cambio.')).toBeVisible()
    expect(cambios).toEqual([['m-a', { valor: 0.5, por_definir: true }]])
    expect(campo(AVISO)).toHaveValue('0.5')
    sinBarra()
  })

  it('escribir lo mismo de otra forma no es un cambio', async () => {
    const { user } = await montar()
    await escribir(user, AVISO, '0,30')
    sinBarra()
  })

  it.each([
    [AVISO, '2', 'La crítica debe ser mayor que el aviso.'],
    [CRITICA, '0.3', 'La crítica debe ser mayor que el aviso.'],
    [POSTURA_AVISO, '40', 'La crítica debe ser menor que el aviso.'],
    [AVISO, '101', 'Aviso: escribe un porcentaje entre 0 y 100.'],
    [AVISO, '-1', 'Aviso: escribe un porcentaje entre 0 y 100.'],
    [AVISO, 'x', 'Aviso: escribe un porcentaje entre 0 y 100.'],
    [AVISO, ' ', 'Aviso: escribe un porcentaje entre 0 y 100.'],
  ])('%s = «%s» no se guarda y se explica en el campo', async (nombre, texto, mensaje) => {
    const { user, cambios } = await montar()
    await escribir(user, nombre, texto)
    await user.click(guardar())
    expect(campo(nombre)).toHaveFocus()
    expect(campo(nombre)).toBeInvalid()
    expect(campo(nombre)).toHaveAccessibleDescription(`Error: ${mensaje}`)
    expect(cambios).toEqual([])
  })

  it('corregir el otro límite quita el aviso del orden', async () => {
    const { user } = await montar()
    await escribir(user, AVISO, '2')
    await user.click(guardar())
    await escribir(user, CRITICA, '3')
    expect(campo(AVISO)).toBeValid()
    await user.click(guardar())
    expect(await screen.findByText('Guardamos los 2 cambios.')).toBeVisible()
  })

  it('si falla a la mitad, dice cuántos quedaron y conserva los que faltan', async () => {
    const { user, control, cambios } = await montar()
    await escribir(user, AVISO, '0.5')
    await escribir(user, CRITICA, '2')
    control.fallaEn = 'm-c'
    await user.click(guardar())
    const aviso = await screen.findByText(/Se guardó 1 cambio y faltan los demás\. No se pudo guardar\. Revisa tu conexión/)
    expect(aviso.closest('[role="alert"]')).not.toBeNull()
    expect(campo(CRITICA)).toHaveValue('2')
    expect(guardar()).toHaveTextContent('Guardar 1 cambio')
    control.fallaEn = null
    await user.click(guardar())
    await screen.findByText('Guardamos el cambio.')
    expect(cambios.map(([id]) => id)).toEqual(['m-a', 'm-c'])
  })

  it('sin permiso lo dice y no pierde lo escrito', async () => {
    const { user, control } = await montar()
    await escribir(user, AVISO, '0.5')
    control.fallaEn = 'm-a'
    control.error = { code: '42501' }
    await user.click(guardar())
    expect(await screen.findByText(/No tienes permiso para cambiar umbrales/)).toBeVisible()
    expect(campo(AVISO)).toHaveValue('0.5')
  })

  it('si la base no aplicó el cambio, no dice que se guardó', async () => {
    const { user, control } = await montar()
    await escribir(user, AVISO, '0.5')
    control.sinEfecto = true
    await user.click(guardar())
    expect(await screen.findByText(/El cambio no quedó guardado/)).toBeVisible()
    expect(screen.queryByText('Guardamos el cambio.')).toBeNull()
    expect(campo(AVISO)).toHaveValue('0.3')
  })

  it('tampoco si lo que no aplicó fue solo «Confirmado»', async () => {
    const { user, control } = await montar()
    await user.click(screen.getByRole('checkbox', { name: 'Confirmado por el MVZ: aviso de mortalidad del día' }))
    control.sinEfecto = true
    await user.click(guardar())
    expect(await screen.findByText(/El cambio no quedó guardado/)).toBeVisible()
    expect(screen.queryByText('Guardamos el cambio.')).toBeNull()
  })

  it('lo que se escribe mientras guarda sigue como cambio sin guardar', async () => {
    const { user, control } = await montar()
    let seguir!: () => void
    control.espera = new Promise((resolver) => (seguir = resolver))
    await escribir(user, AVISO, '0.5')
    await user.click(guardar())
    expect(screen.getByRole('button', { name: 'Guardando…' })).toHaveAttribute('aria-disabled', 'true')
    await user.type(campo(AVISO), '5')
    await act(async () => seguir())
    await waitFor(() => expect(guardar()).toHaveTextContent('Guardar 1 cambio'))
    expect(campo(AVISO)).toHaveValue('0.55')
  })

  it('«Descartar» regresa a lo que hay en la base', async () => {
    const { user, cambios } = await montar()
    await escribir(user, AVISO, '9')
    await user.click(screen.getByRole('button', { name: 'Descartar' }))
    expect(campo(AVISO)).toHaveValue('0.3')
    expect(cambios).toEqual([])
    sinBarra()
  })

  it('quien no puede cambiarlos solo los lee', async () => {
    await montar({ puedeEditar: false })
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.getByText('0.3 %')).toBeVisible()
    expect(screen.getAllByText('Provisional')).toHaveLength(3)
    expect(screen.getByText(/Solo el MVZ y quien administra la app/)).toBeVisible()
  })

  it('si no carga, ofrece volver a cargar', async () => {
    const { cliente, control } = crearCliente()
    control.fallaLectura = true
    render(<SeccionUmbrales cliente={cliente} puedeEditar />)
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudieron cargar los umbrales')
    control.fallaLectura = false
    await userEvent.setup().click(screen.getByRole('button', { name: 'Volver a cargar' }))
    expect(await screen.findByRole('heading', { name: 'Límites que disparan alertas' })).toBeVisible()
  })
})
