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

const CENTROS = [
  { id: 'c-1', nombre: 'Centro Ejemplo', archivado_en: null },
  { id: 'c-2', nombre: 'Centro Archivado', archivado_en: '2026-01-01T00:00:00Z' },
]

function crearCliente(otros: Umbral[] = [], propias?: Umbral[]) {
  let filas = propias ?? [
    umbral('m-a', 'mortalidad_diaria', 'aviso', 0.3),
    umbral('m-c', 'mortalidad_diaria', 'critica', 1),
    umbral('p-a', 'postura_minima', 'aviso', 60, { etapa: 'reproductora' }),
    umbral('p-c', 'postura_minima', 'critica', 45, { etapa: 'reproductora', por_definir: false }),
    ...otros,
  ]
  const control = { fallaEn: null as string | null, error: { message: 'Failed to fetch' } as object, fallaLectura: false, sinEfecto: false, espera: null as Promise<void> | null }
  const cambios: [string, object][] = []
  const creadas: Omit<Umbral, 'id'>[] = []
  const aplicar = (ids: string[], datos: object) => {
    if (!control.sinEfecto) filas = filas.map((f) => (ids.includes(f.id) ? { ...f, ...datos } : f))
  }
  const from = (tabla: string) => {
    const lectura = () => (control.fallaLectura ? { data: null, error: { message: 'Failed to fetch' } } : { data: tabla === 'centros' ? CENTROS : filas, error: null })
    const consulta = {
      select: () => consulta,
      order: () => consulta,
      then: (bien: (r: unknown) => unknown) => Promise.resolve(lectura()).then(bien),
      insert: async (nuevas: Omit<Umbral, 'id'>[]) => {
        if (control.fallaEn === 'crear') return { error: control.error }
        creadas.push(...nuevas)
        if (!control.sinEfecto) filas = [...filas, ...nuevas.map((n, i) => ({ ...n, id: `n-${i}` }))]
        return { error: null }
      },
      update: (datos: object) => ({
        eq: async (_columna: string, id: string) => {
          await control.espera
          if (control.fallaEn === id) return { error: control.error }
          cambios.push([id, datos])
          aplicar([id], datos)
          return { error: null }
        },
        in: (_columna: string, ids: string[]) => ({
          select: async () => {
            if (control.fallaEn === 'quitar') return { data: null, error: control.error }
            aplicar(ids, datos)
            return { data: control.sinEfecto ? [] : ids.map((id) => ({ id })), error: null }
          },
        }),
      }),
    }
    return consulta
  }
  return { cliente: { from } as unknown as SupabaseClient, control, cambios, creadas }
}

async function montar({ puedeEditar = true, otros = [] as Umbral[], propias = undefined as Umbral[] | undefined } = {}) {
  const falso = crearCliente(otros, propias)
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
const sinBarra = () => expect(screen.queryByRole('button', { name: /^Guardar / })).toBeNull()
async function escribir(user: Usuario, nombre: string, texto: string) {
  await user.clear(campo(nombre))
  await user.type(campo(nombre), texto)
}

describe('Administración · Umbrales (RF-ADM-04)', () => {
  it('cada control dice de qué límite es y no hay nada que guardar al abrir', async () => {
    await montar()
    for (const tipo of ['textbox', 'checkbox'] as const) {
      const nombres = within(screen.getByRole('list', { name: 'Límites por indicador' })).getAllByRole(tipo).map((c) => (c as HTMLInputElement).labels![0]!.textContent)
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
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Límites que disparan alertas' })).toHaveFocus())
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

/** Como quedan los renglones cuando la base ya sabe apagar y pedir un mínimo de aves. */
const alDia = (id: string, indicador: Umbral['indicador'], severidad: Umbral['severidad'], valor: number, extra: Partial<Umbral> = {}) =>
  umbral(id, indicador, severidad, valor, { apagado: false, minimo_aves: 0, ...extra })
const RED = [
  alDia('m-a', 'mortalidad_diaria', 'aviso', 0.3),
  alDia('m-c', 'mortalidad_diaria', 'critica', 1),
  alDia('p-a', 'postura_minima', 'aviso', 60, { etapa: 'reproductora' }),
  alDia('p-c', 'postura_minima', 'critica', 45, { etapa: 'reproductora' }),
  alDia('d-a', 'caida_postura', 'aviso', 10),
  alDia('d-c', 'caida_postura', 'critica', 100, { apagado: true }),
]
const EJEMPLO = { etapa: 'reproductora', centro_id: 'c-1' }
const DE_EJEMPLO = [alDia('e-a', 'postura_minima', 'aviso', 60, EJEMPLO), alDia('e-c', 'postura_minima', 'critica', 45, EJEMPLO)]
const casilla = (nombre: string) => screen.getByRole('checkbox', { name: nombre })
const renglon = (nombre: string, alcance?: string) =>
  screen.getAllByRole('heading', { level: 3, name: nombre }).map((h) => h.closest('li')!).find((li) => !alcance || within(li).queryByText(alcance))!
const MINIMO_AVISO = 'Desde cuántas aves muertas en 3 días: aviso de mortalidad del día'

describe('Límites que se apagan y límites de un centro', () => {
  it('apagar la postura baja en un centro guarda solo eso y se lee «Sin alerta»', async () => {
    const { user, cambios } = await montar({ propias: [...RED, ...DE_EJEMPLO] })
    const deCentro = renglon('Postura baja', 'Solo reproductoras en Centro Ejemplo')
    await user.click(casilla('Avisar por el límite: aviso de postura baja, solo reproductoras en centro ejemplo'))
    await user.click(casilla('Avisar por el límite: crítica de postura baja, solo reproductoras en centro ejemplo'))
    expect(within(deCentro).getAllByText('Sin alerta')).toHaveLength(2)
    expect(within(deCentro).queryByRole('textbox')).toBeNull()
    await user.click(guardar())
    expect(await screen.findByText('Guardamos los 2 cambios.')).toBeVisible()
    expect(cambios).toEqual([['e-a', { apagado: true }], ['e-c', { apagado: true }]])
    // El de la red sigue avisando.
    expect(within(renglon('Postura baja', 'Solo reproductoras')).getAllByRole('textbox')).toHaveLength(2)
  })

  it('con uno apagado no se compara el orden; al encenderlo, sí, y la caída alerta al subir', async () => {
    const { user, cambios } = await montar({ propias: RED })
    const aviso = 'Aviso. Valor en puntos, aviso de caída de postura'
    const critica = 'Crítica. Valor en puntos, crítica de caída de postura'
    await escribir(user, aviso, '120')
    await user.click(guardar())
    expect(await screen.findByText('Guardamos el cambio.')).toBeVisible()
    await user.click(casilla('Avisar por el límite: crítica de caída de postura'))
    await user.click(guardar())
    expect(campo(critica)).toHaveAccessibleDescription('Error: La crítica debe ser mayor que el aviso.')
    await escribir(user, critica, '130')
    await user.click(guardar())
    await screen.findByText('Guardamos el cambio.')
    expect(cambios).toEqual([
      ['d-a', { valor: 120, por_definir: true }],
      ['d-c', { apagado: false, valor: 130, por_definir: true }],
    ])
  })

  it('un valor mal escrito y después apagado no estorba', async () => {
    const { user, cambios } = await montar({ propias: RED })
    await escribir(user, AVISO, 'x')
    await user.click(casilla('Avisar por el límite: aviso de mortalidad del día'))
    await user.click(guardar())
    expect(await screen.findByText('Guardamos el cambio.')).toBeVisible()
    expect(cambios).toEqual([['m-a', { apagado: true }]])
  })

  it('el límite propio nace con dos renglones: misma etapa, el centro elegido y sin confirmar', async () => {
    const { user, creadas } = await montar({ propias: RED.map((u) => ({ ...u, por_definir: false })) })
    await user.click(screen.getByRole('button', { name: 'Poner un límite propio para un centro: postura baja, solo reproductoras' }))
    await user.click(screen.getByRole('button', { name: 'Crear límite propio' }))
    const lista = screen.getByRole('combobox', { name: 'Centro' })
    expect(lista).toHaveFocus()
    expect(lista).toHaveAccessibleDescription(/Elige un centro\./)
    // Un centro archivado no se ofrece.
    expect(within(lista).getAllByRole('option').map((o) => o.textContent)).toEqual(['Elige un centro', 'Centro Ejemplo'])
    await user.selectOptions(lista, 'Centro Ejemplo')
    await user.click(screen.getByRole('button', { name: 'Crear límite propio' }))
    expect(await screen.findByText(/Creamos el límite propio/)).toBeVisible()
    const comun = { indicador: 'postura_minima', etapa: 'reproductora', centro_id: 'c-1', por_definir: true, activo: true, apagado: false, minimo_aves: 0, notas: null }
    expect(creadas).toEqual([
      { ...comun, severidad: 'aviso', valor: 60 },
      { ...comun, severidad: 'critica', valor: 45 },
    ])
    const nuevo = renglon('Postura baja', 'Solo reproductoras en Centro Ejemplo')
    expect(within(nuevo).getByRole('heading')).toHaveFocus()
    // Ya no se ofrece ese centro para lo mismo, pero sí para lo demás.
    expect(screen.queryByRole('button', { name: /Poner un límite propio.*postura baja/ })).toBeNull()
    expect(screen.getByRole('button', { name: /límite propio.*mortalidad del día/ })).toBeVisible()
    sinBarra()
  })

  it('el límite propio se quita, manda el de la red y se puede volver a poner en sus mismos renglones', async () => {
    const { user, cambios, creadas } = await montar({ propias: [...RED, ...DE_EJEMPLO] })
    const deEjemplo = 'Aviso. Valor en porcentaje, aviso de postura baja, solo reproductoras en centro ejemplo'
    // Lo escrito y sin guardar en ese límite no regresa después.
    await escribir(user, deEjemplo, '30')
    // El de la red no se quita.
    await user.click(screen.getByRole('button', { name: /^Quitar límite propio/ }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Centro Ejemplo volverá a usar el límite de la red.')
    await user.click(screen.getByRole('button', { name: 'Sí, quitar' }))
    expect(await screen.findByText('Quitamos el límite propio. Ese centro ya usa el de la red.')).toBeVisible()
    expect(renglon('Postura baja', 'Solo reproductoras en Centro Ejemplo')).toBeUndefined()
    await waitFor(() => expect(within(renglon('Postura baja', 'Solo reproductoras')).getByRole('heading')).toHaveFocus())
    sinBarra()

    await user.click(screen.getByRole('button', { name: /^Poner un límite propio.*postura baja/ }))
    await user.selectOptions(screen.getByRole('combobox', { name: 'Centro' }), 'c-1')
    await user.click(screen.getByRole('button', { name: 'Crear límite propio' }))
    expect(await screen.findByText(/Creamos el límite propio/)).toBeVisible()
    expect(campo(deEjemplo)).toHaveValue('60')
    // Nunca se borran en la base: crearlos otra vez daría repetido.
    expect(creadas).toEqual([])
    expect(cambios).toMatchObject([['e-a', { activo: true, valor: 60, por_definir: true }], ['e-c', { activo: true, valor: 45, por_definir: true }]])
    sinBarra()
  })

  it.each([
    ['no hay señal', (c: ReturnType<typeof crearCliente>['control']) => (c.fallaEn = 'quitar'), 'No se pudo quitar.'],
    ['la base no deja', (c: ReturnType<typeof crearCliente>['control']) => (c.sinEfecto = true), 'No tienes permiso para cambiar umbrales.'],
  ])('si al quitarlo %s, lo dice y sigue ahí', async (_caso, romper, mensaje) => {
    const { user, control } = await montar({ propias: [...RED, ...DE_EJEMPLO] })
    romper(control)
    await user.click(screen.getByRole('button', { name: /^Quitar límite propio/ }))
    await user.click(screen.getByRole('button', { name: 'Sí, quitar' }))
    expect(await within(screen.getByRole('alertdialog')).findByText(new RegExp(mensaje))).toBeVisible()
    expect(renglon('Postura baja', 'Solo reproductoras en Centro Ejemplo')).toBeVisible()
  })

  it.each([
    ['la base no lo guardó', (c: ReturnType<typeof crearCliente>['control']) => (c.sinEfecto = true), 'El límite no quedó guardado.'],
    ['no hay permiso', (c: ReturnType<typeof crearCliente>['control']) => Object.assign(c, { fallaEn: 'crear', error: { code: '42501' } }), 'No tienes permiso para cambiar umbrales.'],
    ['no hay señal', (c: ReturnType<typeof crearCliente>['control']) => (c.fallaEn = 'crear'), 'No se pudo guardar. Revisa tu conexión'],
  ])('si al crear %s, lo dice y no pierde el centro elegido', async (_caso, romper, mensaje) => {
    const { user, control } = await montar({ propias: RED })
    romper(control)
    await user.click(screen.getByRole('button', { name: /límite propio.*mortalidad del día/ }))
    await user.selectOptions(screen.getByRole('combobox', { name: 'Centro' }), 'c-1')
    await user.click(screen.getByRole('button', { name: 'Crear límite propio' }))
    expect(await screen.findByText(new RegExp(mensaje))).toBeVisible()
    expect(screen.queryByText(/Creamos el límite propio/)).toBeNull()
    expect(screen.getByRole('combobox', { name: 'Centro' })).toHaveValue('c-1')
  })

  it('si la base no aplicó el apagado, lo dice y sigue encendido', async () => {
    const { user, control } = await montar({ propias: RED })
    await user.click(casilla('Avisar por el límite: aviso de mortalidad del día'))
    control.sinEfecto = true
    await user.click(guardar())
    expect(await screen.findByText(/El cambio no quedó guardado/)).toBeVisible()
    expect(casilla('Avisar por el límite: aviso de mortalidad del día')).toBeChecked()
  })

  it('el mínimo de aves muertas se guarda solo, y solo lo pide la mortalidad', async () => {
    const { user, cambios } = await montar({ propias: RED })
    expect(screen.getAllByRole('textbox', { name: /^Desde cuántas aves/ })).toHaveLength(2)
    await escribir(user, MINIMO_AVISO, '3')
    await user.click(guardar())
    expect(await screen.findByText('Guardamos el cambio.')).toBeVisible()
    expect(cambios).toEqual([['m-a', { minimo_aves: 3 }]])
  })

  it.each(['2.5', '−1', '-1', ''])('un mínimo de «%s» se rechaza en su campo', async (texto) => {
    const { user, cambios } = await montar({ propias: RED })
    await user.clear(campo(MINIMO_AVISO))
    if (texto) await user.type(campo(MINIMO_AVISO), texto)
    await user.click(guardar())
    expect(campo(MINIMO_AVISO)).toHaveFocus()
    expect(campo(MINIMO_AVISO)).toHaveAccessibleDescription('Error: Aviso: escribe las aves con un número entero, de 0 en adelante.')
    expect(campo(AVISO)).toBeValid()
    expect(cambios).toEqual([])
  })

  it('Dirección ve lo apagado y el mínimo de aves, y no edita nada', async () => {
    await montar({ puedeEditar: false, propias: RED.map((u) => (u.id === 'm-a' ? { ...u, minimo_aves: 3 } : u)) })
    expect(within(renglon('Caída de postura')).getByText('Sin alerta')).toBeVisible()
    expect(screen.getByText('Desde 3 aves muertas en 3 días')).toBeVisible()
    expect(screen.getByText('0 de 5 confirmados por el MVZ')).toBeVisible()
    for (const rol of ['textbox', 'checkbox', 'combobox', 'button'] as const) expect(screen.queryByRole(rol)).toBeNull()
  })
})
