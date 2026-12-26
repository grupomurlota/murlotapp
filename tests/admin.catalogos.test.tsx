import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router'
import { vi } from 'vitest'
import { SeccionCatalogos } from '../src/features/admin/SeccionCatalogos'
import { crearClienteFalso, crearSesionFalsa, membresia } from './apoyo/clienteFalso'
import { montarApp } from './apoyo/montar'

/** Datos inventados para pruebas (nunca centros ni personas reales). */
const CENTRO = '00000000-0000-4000-8000-0000000000c1'
const MODULO_CRECEDORA = '00000000-0000-4000-8000-0000000000d1'
const AREA_1 = '00000000-0000-4000-8000-0000000000e1'

const SOCIA = '00000000-0000-4000-8000-0000000000a7'

const centro = {
  id: CENTRO,
  codigo: 'VER',
  nombre: 'Centro Prueba Uno',
  estado: 'Estado Prueba',
  municipio: 'Municipio Prueba',
  zona_horaria: 'America/Mexico_City',
  activo: true,
  fecha_arranque: null,
  socio_id: null,
  archivado_en: null,
}
const modulos = [{ id: MODULO_CRECEDORA, centro_id: CENTRO, tipo: 'crecedora', activo: true }]
const areas = [
  {
    id: AREA_1,
    centro_id: CENTRO,
    modulo_id: MODULO_CRECEDORA,
    nombre: 'Caseta Prueba 1',
    tipo_area: 'caseta',
    capacidad: 500,
    activa: true,
    archivado_en: null,
  },
]
const plan = [{ centro_id: CENTRO, dia_semana: 1, actividad: 'Limpieza' }]

type Operacion = 'select' | 'insert' | 'update' | 'delete'

interface Llamada {
  tabla: string
  operacion: Operacion
  datos: unknown
  filtros: [string, unknown][]
}

type Respuesta = { data: unknown; error: unknown }

/**
 * Cliente de Supabase simulado que guarda cada llamada (tabla, operación, datos y filtros)
 * y responde con `responder`. Por omisión: lecturas con los datos de arriba y escrituras que
 * devuelven la fila escrita.
 */
function crearClienteCatalogos(responder?: (llamada: Llamada) => Respuesta | undefined) {
  const llamadas: Llamada[] = []
  const tablas: Record<string, unknown[]> = {
    centros: [centro],
    modulos_centro: modulos,
    areas,
    plan_semanal: plan,
    lineas_geneticas: [],
    organizaciones: [{ id: SOCIA, nombre: 'Socia Prueba', tipo: 'socio_ciidenna', activa: true }],
  }

  function porOmision(llamada: Llamada): Respuesta {
    if (llamada.operacion === 'select') {
      const filas = (tablas[llamada.tabla] ?? []).filter((fila) =>
        llamada.filtros.every(([col, valor]) => (fila as Record<string, unknown>)[col] === valor),
      )
      return { data: filas, error: null }
    }
    if (llamada.operacion === 'insert') {
      return { data: [{ id: '00000000-0000-4000-8000-0000000000f9', ...(llamada.datos as object) }], error: null }
    }
    const base = (tablas[llamada.tabla] ?? []).find((fila) =>
      llamada.filtros.every(([col, valor]) => (fila as Record<string, unknown>)[col] === valor),
    )
    return { data: base ? [{ ...(base as object), ...(llamada.datos as object) }] : [], error: null }
  }

  const from = vi.fn((tabla: string) => {
    const llamada: Llamada = { tabla, operacion: 'select', datos: null, filtros: [] }
    let registrada = false
    const resolver = (): Respuesta => {
      if (!registrada) {
        llamadas.push(llamada)
        registrada = true
      }
      return responder?.(llamada) ?? porOmision(llamada)
    }
    const consulta = {
      select: () => consulta,
      insert: (datos: unknown) => {
        llamada.operacion = 'insert'
        llamada.datos = datos
        return consulta
      },
      update: (datos: unknown) => {
        llamada.operacion = 'update'
        llamada.datos = datos
        return consulta
      },
      delete: () => {
        llamada.operacion = 'delete'
        return consulta
      },
      eq: (col: string, valor: unknown) => {
        llamada.filtros.push([col, valor])
        return consulta
      },
      is: () => consulta,
      order: () => consulta,
      maybeSingle: () => {
        const r = resolver()
        return Promise.resolve({ data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data, error: r.error })
      },
      then: (alResolver: (r: Respuesta) => unknown, alFallar?: (e: unknown) => unknown) =>
        Promise.resolve(resolver()).then(alResolver, alFallar),
    }
    return consulta
  })

  return { cliente: { from } as unknown as SupabaseClient, llamadas, from }
}

function montar(cliente: SupabaseClient, ruta = `/mando/administracion?centro=${CENTRO}`, puedeSocio = false) {
  return render(
    <MemoryRouter initialEntries={[ruta]}>
      <SeccionCatalogos cliente={cliente} puedeSocio={puedeSocio} />
    </MemoryRouter>,
  )
}

const ERROR_RLS = { code: '42501', message: 'new row violates row-level security policy for table "areas"' }

describe('Administración · Catálogos (RF-ADM-01)', () => {
  it('Administración tiene una sola fila de pestañas y abre en Centros', async () => {
    const { comoSupabase } = crearClienteFalso({
      sesion: crearSesionFalsa(),
      tablas: { membresias: [membresia('admin_app')], centros: [centro] },
    })
    montarApp(comoSupabase, '/mando/administracion')
    expect(await screen.findByRole('link', { name: 'Usuarios' })).toHaveAttribute('href', '/mando/administracion/usuarios')
    expect(screen.getByRole('link', { name: 'Umbrales' })).toHaveAttribute('href', '/mando/administracion/umbrales')
    const pestanas = within(screen.getByRole('navigation', { name: 'Secciones de administración' })).getAllByRole('link')
    expect(pestanas.map((p) => p.textContent?.trim())).toEqual(['Centros', 'Líneas genéticas', 'Usuarios', 'Umbrales', 'Productos', 'Rutinas'])
    // En un solo renglón que se desliza, como en Clientes: con letra grande ocupaban media pantalla.
    expect(pestanas[0]!.closest('ul')).toHaveClass('overflow-x-auto')
    expect(pestanas[0]!.closest('ul')).not.toHaveClass('flex-wrap')
    expect(pestanas.map((p) => p.getAttribute('aria-current'))).toEqual(['page', null, null, null, null, null])
    expect(pestanas[1]).toHaveAttribute('href', '/mando/administracion?catalogo=lineas')
    const lista = await screen.findByRole('list', { name: 'Centros' })
    expect(within(lista).getByRole('heading', { name: 'Centro Prueba Uno' })).toBeInTheDocument()
    expect(within(lista).getByText('Activo')).toBeInTheDocument()
  })

  it('la pestaña de líneas genéticas queda marcada al abrirla por su dirección', async () => {
    const { comoSupabase } = crearClienteFalso({ sesion: crearSesionFalsa(), tablas: { membresias: [membresia('admin_app')], lineas_geneticas: [] } })
    montarApp(comoSupabase, '/mando/administracion?catalogo=lineas')
    expect(await screen.findByRole('link', { name: 'Líneas genéticas' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Centros' })).not.toHaveAttribute('aria-current')
    expect(await screen.findByRole('heading', { name: 'Líneas genéticas' })).toBeInTheDocument()
  })

  it('el MVZ entra directo a los umbrales, sin pestañas', async () => {
    const { comoSupabase } = crearClienteFalso({ sesion: crearSesionFalsa(), tablas: { membresias: [membresia('mvz')], umbrales_alerta: [] } })
    montarApp(comoSupabase, '/mando/administracion')
    expect(await screen.findByRole('heading', { name: 'Límites que disparan alertas' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Secciones de administración' })).toBeNull()
  })

  it('el detalle muestra los módulos, las áreas y los 7 días del plan semanal', async () => {
    const { cliente } = crearClienteCatalogos()
    montar(cliente)
    expect(await screen.findByRole('heading', { name: /Centro Prueba Uno/ })).toBeInTheDocument()
    expect(screen.getByText('Caseta Prueba 1')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Desactivar Crecedora' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Activar Ponedora' })).toBeInTheDocument()
    for (const dia of ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']) {
      expect(screen.getByLabelText(dia)).toBeInTheDocument()
    }
    expect(screen.getByLabelText('Lunes')).toHaveValue('Limpieza')
  })

  it('el alta de área valida y llama a insert con los datos correctos', async () => {
    const { cliente, llamadas } = crearClienteCatalogos()
    const usuario = userEvent.setup()
    montar(cliente)

    await usuario.click(await screen.findByRole('button', { name: 'Agregar área' }))
    const formulario = screen.getByRole('form', { name: 'Nueva área' })
    await usuario.click(within(formulario).getByRole('button', { name: 'Guardar área' }))
    expect(within(formulario).getByText(/Escribe el nombre del área/)).toBeInTheDocument()
    expect(within(formulario).getByText('Elige el tipo de área.')).toBeInTheDocument()
    expect(llamadas.some((l) => l.operacion === 'insert')).toBe(false)

    await usuario.type(within(formulario).getByLabelText(/Nombre del área/), '  Caseta Prueba 2 ')
    await usuario.selectOptions(within(formulario).getByLabelText(/Tipo de área/), 'caseta')
    await usuario.selectOptions(within(formulario).getByLabelText('Módulo (opcional)'), MODULO_CRECEDORA)
    await usuario.type(within(formulario).getByLabelText('Capacidad (opcional)'), '1200')
    await usuario.click(within(formulario).getByRole('button', { name: 'Guardar área' }))

    expect(await screen.findByText('Agregamos el área Caseta Prueba 2.')).toBeInTheDocument()
    const insert = llamadas.find((l) => l.operacion === 'insert')
    expect(insert?.tabla).toBe('areas')
    expect(insert?.datos).toEqual({
      centro_id: CENTRO,
      nombre: 'Caseta Prueba 2',
      tipo_area: 'caseta',
      modulo_id: MODULO_CRECEDORA,
      capacidad: 1200,
      activa: true,
    })
    expect(screen.getByText('Caseta Prueba 2')).toBeInTheDocument()
  })

  it('archivar pide confirmación y hace update de archivado_en (nunca delete)', async () => {
    const { cliente, llamadas } = crearClienteCatalogos()
    const usuario = userEvent.setup()
    montar(cliente)

    await usuario.click(await screen.findByRole('button', { name: 'Archivar Caseta Prueba 1' }))
    const confirmacion = screen.getByRole('alertdialog', { name: '¿Archivar Caseta Prueba 1?' })
    expect(llamadas.some((l) => l.operacion === 'update')).toBe(false)

    // Cancelar no cambia nada.
    await usuario.click(within(confirmacion).getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(llamadas.some((l) => l.operacion === 'update')).toBe(false)

    await usuario.click(screen.getByRole('button', { name: 'Archivar Caseta Prueba 1' }))
    await usuario.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Sí, archivar' }))

    expect(await screen.findByText('Archivamos el área Caseta Prueba 1.')).toBeInTheDocument()
    const update = llamadas.find((l) => l.operacion === 'update')
    expect(update?.tabla).toBe('areas')
    expect(update?.filtros).toEqual([['id', AREA_1]])
    const datosUpdate = (update?.datos ?? {}) as { archivado_en?: string }
    expect(Object.keys(datosUpdate)).toEqual(['archivado_en'])
    expect(Number.isNaN(Date.parse(datosUpdate.archivado_en ?? ''))).toBe(false)
    expect(llamadas.some((l) => l.operacion === 'delete' && l.tabla === 'areas')).toBe(false)
    // Pasa a la lista de archivadas.
    expect(screen.getByText('Áreas archivadas (1)')).toBeInTheDocument()
  })

  it('si la base rechaza el alta por permisos, muestra «No tienes permiso para este cambio»', async () => {
    const { cliente } = crearClienteCatalogos((l) => (l.operacion === 'insert' ? { data: null, error: ERROR_RLS } : undefined))
    const usuario = userEvent.setup()
    montar(cliente)

    await usuario.click(await screen.findByRole('button', { name: 'Agregar área' }))
    const formulario = screen.getByRole('form', { name: 'Nueva área' })
    await usuario.type(within(formulario).getByLabelText(/Nombre del área/), 'Bodega Prueba')
    await usuario.selectOptions(within(formulario).getByLabelText(/Tipo de área/), 'bodega')
    await usuario.click(within(formulario).getByRole('button', { name: 'Guardar área' }))

    expect(await within(formulario).findByText('No tienes permiso para este cambio')).toBeInTheDocument()
  })

  it('un update que la base no aplica (0 filas por RLS) también avisa que no hay permiso', async () => {
    const { cliente } = crearClienteCatalogos((l) => (l.operacion === 'update' ? { data: [], error: null } : undefined))
    const usuario = userEvent.setup()
    montar(cliente)

    await usuario.click(await screen.findByRole('button', { name: 'Desactivar Crecedora' }))
    expect(await screen.findByText('No tienes permiso para este cambio')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Desactivar Crecedora' })).toBeInTheDocument()
  })

  it('activar un módulo que no tenía fila hace insert con activo = true', async () => {
    const { cliente, llamadas } = crearClienteCatalogos()
    const usuario = userEvent.setup()
    montar(cliente)

    await usuario.click(await screen.findByRole('button', { name: 'Activar Ponedora' }))
    expect(await screen.findByRole('button', { name: 'Desactivar Ponedora' })).toBeInTheDocument()
    const insert = llamadas.find((l) => l.operacion === 'insert')
    expect(insert).toMatchObject({ tabla: 'modulos_centro', datos: { centro_id: CENTRO, tipo: 'ponedora', activo: true } })
  })

  it('la fecha de arranque se guarda, y vacía se manda como nula', async () => {
    const { cliente, llamadas } = crearClienteCatalogos()
    const usuario = userEvent.setup()
    montar(cliente)
    const guardar = await screen.findByRole('button', { name: 'Guardar datos del centro' })
    const campo = screen.getByLabelText('Fecha de arranque (opcional)')
    const cambios = () => llamadas.filter((l) => l.tabla === 'centros' && l.operacion === 'update')

    await usuario.type(campo, '2027-01-04')
    await usuario.click(guardar)
    await waitFor(() => expect(cambios()).toHaveLength(1))
    expect(cambios()[0]).toMatchObject({ datos: { fecha_arranque: '2027-01-04' } })

    await waitFor(() => expect(guardar).toBeEnabled())
    await usuario.clear(campo)
    await usuario.click(guardar)
    await waitFor(() => expect(cambios()).toHaveLength(2))
    expect(cambios()[1]).toMatchObject({ datos: { fecha_arranque: null } })
  })

  it.each(['0026-01-04', '2062-01-04'])('una fecha de arranque con el año mal escrito (%s) no se guarda', async (fecha) => {
    const { cliente, llamadas } = crearClienteCatalogos()
    const usuario = userEvent.setup()
    montar(cliente)
    const guardar = await screen.findByRole('button', { name: 'Guardar datos del centro' })
    await usuario.type(screen.getByLabelText('Fecha de arranque (opcional)'), fecha)
    await usuario.click(guardar)
    expect(await screen.findByText(/^Escribe la fecha completa, entre 2026 y/)).toBeInTheDocument()
    expect(llamadas.some((l) => l.tabla === 'centros' && l.operacion === 'update')).toBe(false)
  })

  it('una fecha de arranque a medio escribir no se guarda como vacía', async () => {
    const { cliente, llamadas } = crearClienteCatalogos()
    const usuario = userEvent.setup()
    montar(cliente)
    const guardar = await screen.findByRole('button', { name: 'Guardar datos del centro' })
    // jsdom no simula una fecha a medias: se marca como lo hace el navegador.
    Object.defineProperty(screen.getByLabelText('Fecha de arranque (opcional)'), 'validity', { value: { badInput: true } })
    await usuario.click(guardar)
    expect(await screen.findByText(/^Escribe la fecha completa, entre 2026 y/)).toBeInTheDocument()
    expect(llamadas.some((l) => l.tabla === 'centros' && l.operacion === 'update')).toBe(false)
  })

  it('el día de conteo de la bodega se guarda con los datos del centro', async () => {
    const { cliente, llamadas } = crearClienteCatalogos((l) =>
      l.tabla === 'centros' && l.operacion === 'select' ? { data: [{ ...centro, dia_conteo: 1 }], error: null } : undefined,
    )
    const usuario = userEvent.setup()
    montar(cliente)
    const dia = await screen.findByLabelText('Día de conteo de la bodega')
    expect(dia).toHaveDisplayValue('Lunes')
    // Domingo es 0: no se confunde con «sin día».
    await usuario.selectOptions(dia, 'Domingo')
    await usuario.click(screen.getByRole('button', { name: 'Guardar datos del centro' }))
    expect(await screen.findByText('Guardamos los datos del centro.')).toBeInTheDocument()
    expect(llamadas.find((l) => l.tabla === 'centros' && l.operacion === 'update')?.datos).toMatchObject({ dia_conteo: 0 })
  })

  it('Dirección cambia el socio del centro, y solo se manda si cambió', async () => {
    const { cliente, llamadas } = crearClienteCatalogos()
    const usuario = userEvent.setup()
    montar(cliente, undefined, true)
    const cambios = () => llamadas.filter((l) => l.tabla === 'centros' && l.operacion === 'update').map((l) => l.datos)
    await usuario.selectOptions(await screen.findByLabelText('Socio (opcional)'), 'Socia Prueba')
    await usuario.click(screen.getByRole('button', { name: 'Guardar datos del centro' }))
    expect(await screen.findByText('Guardamos los datos del centro.')).toBeInTheDocument()
    expect(cambios()[0]).toMatchObject({ socio_id: SOCIA })

    await usuario.click(screen.getByRole('button', { name: 'Guardar datos del centro' }))
    await waitFor(() => expect(cambios()).toHaveLength(2))
    expect(cambios()[1]).not.toHaveProperty('socio_id')
  })

  it('quien no es de Dirección ve cuál es el socio, sin poder cambiarlo ni mandarlo', async () => {
    const { cliente, llamadas } = crearClienteCatalogos((l) =>
      l.tabla === 'centros' && l.operacion === 'select' ? { data: [{ ...centro, socio_id: SOCIA }], error: null } : undefined,
    )
    const usuario = userEvent.setup()
    montar(cliente)
    expect(await screen.findByText(/Socia Prueba \(lo cambia Dirección\)/)).toBeInTheDocument()
    expect(screen.queryByLabelText(/^Socio/)).toBeNull()
    await usuario.click(screen.getByRole('button', { name: 'Guardar datos del centro' }))
    expect(await screen.findByText('Guardamos los datos del centro.')).toBeInTheDocument()
    expect(llamadas.find((l) => l.tabla === 'centros' && l.operacion === 'update')?.datos).not.toHaveProperty('socio_id')
  })

  it('si la base todavía no tiene el día de conteo, el centro se abre y se guarda sin él', async () => {
    let lecturas = 0
    const { cliente, llamadas } = crearClienteCatalogos((l) => {
      if (l.tabla !== 'centros' || l.operacion !== 'select') return undefined
      lecturas += 1
      return lecturas === 1 ? { data: null, error: { code: '42703', message: 'column centros.dia_conteo does not exist' } } : undefined
    })
    const usuario = userEvent.setup()
    montar(cliente)
    await usuario.type(await screen.findByLabelText('Municipio (opcional)'), ' A')
    expect(screen.queryByLabelText('Día de conteo de la bodega')).toBeNull()
    await usuario.click(screen.getByRole('button', { name: 'Guardar datos del centro' }))
    expect(await screen.findByText('Guardamos los datos del centro.')).toBeInTheDocument()
    expect(llamadas.find((l) => l.tabla === 'centros' && l.operacion === 'update')?.datos).not.toHaveProperty('dia_conteo')
  })

  it('el plan semanal guarda solo los días que cambiaron', async () => {
    const { cliente, llamadas } = crearClienteCatalogos()
    const usuario = userEvent.setup()
    montar(cliente)

    const lunes = await screen.findByLabelText('Lunes')
    await usuario.clear(lunes)
    await usuario.type(lunes, 'Vacunación')
    await usuario.type(screen.getByLabelText('Sábado'), 'Informes')
    await usuario.click(screen.getByRole('button', { name: 'Guardar plan semanal' }))

    expect(await screen.findByText('Guardamos el plan semanal.')).toBeInTheDocument()
    const escrituras = llamadas.filter((l) => l.tabla === 'plan_semanal' && l.operacion !== 'select')
    expect(escrituras).toHaveLength(2)
    expect(escrituras).toContainEqual({
      tabla: 'plan_semanal',
      operacion: 'update',
      datos: { actividad: 'Vacunación' },
      filtros: [
        ['centro_id', CENTRO],
        ['dia_semana', 1],
      ],
    })
    expect(escrituras).toContainEqual({
      tabla: 'plan_semanal',
      operacion: 'insert',
      datos: { centro_id: CENTRO, dia_semana: 6, actividad: 'Informes' },
      filtros: [],
    })
  })

  it('si un día falla a medio guardar, vuelve a leer el plan y el reintento no repite lo que ya quedó', async () => {
    // Plan «del servidor» con estado: el domingo se inserta bien y el primer delete del lunes falla.
    let planServidor = [...plan]
    let deletesFallidos = 0
    const { cliente, llamadas } = crearClienteCatalogos((llamada) => {
      if (llamada.tabla !== 'plan_semanal') return undefined
      const dia = llamada.filtros.find(([col]) => col === 'dia_semana')?.[1]
      if (llamada.operacion === 'select') return { data: planServidor, error: null }
      if (llamada.operacion === 'insert') {
        const fila = llamada.datos as (typeof plan)[number]
        if (planServidor.some((p) => p.dia_semana === fila.dia_semana)) {
          return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "plan_semanal_unico"' } }
        }
        planServidor = [...planServidor, fila]
        return { data: [fila], error: null }
      }
      if (llamada.operacion === 'delete') {
        if (deletesFallidos === 0) {
          deletesFallidos += 1
          return { data: null, error: { message: 'Failed to fetch' } }
        }
        const borradas = planServidor.filter((p) => p.dia_semana === dia)
        planServidor = planServidor.filter((p) => p.dia_semana !== dia)
        return { data: borradas, error: null }
      }
      return undefined
    })
    const usuario = userEvent.setup()
    montar(cliente)

    await usuario.type(await screen.findByLabelText('Domingo'), 'Recolección')
    await usuario.clear(screen.getByLabelText('Lunes'))
    await usuario.click(screen.getByRole('button', { name: 'Guardar plan semanal' }))
    expect(await screen.findByText('No hay conexión. Revisa tu internet e intenta de nuevo.')).toBeInTheDocument()
    expect(screen.getByLabelText('Domingo')).toHaveValue('Recolección')

    await usuario.click(screen.getByRole('button', { name: 'Guardar plan semanal' }))
    expect(await screen.findByText('Guardamos el plan semanal.')).toBeInTheDocument()
    const inserts = llamadas.filter((l) => l.tabla === 'plan_semanal' && l.operacion === 'insert')
    expect(inserts).toHaveLength(1)
    expect(planServidor).toEqual([{ centro_id: CENTRO, dia_semana: 0, actividad: 'Recolección' }])
  })

  it('alta de línea genética: valida el nombre y hace insert', async () => {
    const { cliente, llamadas } = crearClienteCatalogos()
    const usuario = userEvent.setup()
    montar(cliente, '/mando/administracion?catalogo=lineas')

    await usuario.click(await screen.findByRole('button', { name: 'Agregar línea genética' }))
    const formulario = screen.getByRole('form', { name: 'Nueva línea genética' })
    await usuario.click(within(formulario).getByRole('button', { name: 'Guardar línea' }))
    expect(within(formulario).getByText(/Escribe el nombre de la línea genética/)).toBeInTheDocument()

    await usuario.type(within(formulario).getByLabelText(/Nombre/), 'Línea Prueba')
    await usuario.type(within(formulario).getByLabelText('Color de huevo (opcional)'), 'Café')
    await usuario.click(within(formulario).getByRole('button', { name: 'Guardar línea' }))

    await waitFor(() => expect(llamadas.some((l) => l.operacion === 'insert')).toBe(true))
    expect(llamadas.find((l) => l.operacion === 'insert')).toMatchObject({
      tabla: 'lineas_geneticas',
      datos: { nombre: 'Línea Prueba', color_huevo: 'Café', origen: null, notas: null },
    })
    expect(await screen.findByText('Agregamos la línea Línea Prueba.')).toBeInTheDocument()
  })

  describe('lo que se escribe mientras se guarda', () => {
    /** Cliente cuya siguiente escritura en esa tabla no contesta hasta llamar `responder`. */
    function conEspera(tabla: string) {
      const falso = crearClienteCatalogos()
      let responder!: () => void
      const from = (t: string) => {
        const consulta = falso.from(t)
        const actualizar = consulta.update
        consulta.update = (datos: unknown) => {
          const r = actualizar(datos)
          const seguir = r.then
          if (t === tabla) {
            r.then = (bien, mal) => new Promise<void>((resolver) => (responder = resolver)).then(() => seguir(bien, mal))
          }
          return r
        }
        return consulta
      }
      return { ...falso, cliente: { from } as unknown as SupabaseClient, responder: () => act(async () => responder()) }
    }

    it('en los datos del centro se conserva y se dice que falta guardarlo', async () => {
      const { cliente, llamadas, responder } = conEspera('centros')
      const usuario = userEvent.setup()
      montar(cliente)
      const municipio = await screen.findByLabelText('Municipio (opcional)')
      await usuario.type(municipio, ' A')
      await usuario.click(screen.getByRole('button', { name: 'Guardar datos del centro' }))
      expect(screen.getByRole('button', { name: 'Guardando…' })).toHaveAttribute('aria-disabled', 'true')
      await usuario.type(municipio, 'BC')
      await responder()
      expect(municipio).toHaveValue('Municipio Prueba ABC')
      expect(screen.getByText('Guardamos los datos del centro. Falta guardar lo que cambiaste después.')).toBeVisible()

      await usuario.click(screen.getByRole('button', { name: 'Guardar datos del centro' }))
      await responder()
      expect(screen.getByText('Guardamos los datos del centro.')).toBeVisible()
      const cambios = llamadas.filter((l) => l.tabla === 'centros' && l.operacion === 'update')
      expect(cambios.map((c) => (c.datos as { municipio: string }).municipio)).toEqual(['Municipio Prueba A', 'Municipio Prueba ABC'])
    })

    it('en el plan semanal se conserva el día que se cambió después', async () => {
      const { cliente, responder } = conEspera('plan_semanal')
      const usuario = userEvent.setup()
      montar(cliente)
      const lunes = await screen.findByLabelText('Lunes')
      await usuario.type(lunes, ' general')
      await usuario.click(screen.getByRole('button', { name: 'Guardar plan semanal' }))
      await usuario.type(screen.getByLabelText('Martes'), 'Informes')
      await responder()
      expect(await screen.findByText('Guardamos el plan semanal. Falta guardar lo que cambiaste después.')).toBeVisible()
      expect(screen.getByLabelText('Martes')).toHaveValue('Informes')
    })
  })

  it('con un formulario de área abierto no se puede abrir otro, y al cancelar el foco vuelve al botón', async () => {
    const { cliente } = crearClienteCatalogos()
    const usuario = userEvent.setup()
    montar(cliente)
    await usuario.click(await screen.findByRole('button', { name: 'Editar Caseta Prueba 1' }))
    expect(screen.getByLabelText('Nombre del área')).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Agregar área' })).toBeDisabled()
    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.getByRole('button', { name: 'Editar Caseta Prueba 1' })).toHaveFocus()
  })
})
