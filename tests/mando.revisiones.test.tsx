import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { AjusteVisitas } from '../src/features/admin/AjusteVisitas'
import { PaginaAlertas } from '../src/features/mando/PaginaAlertas'
import { VisitasDeCentro } from '../src/features/mando/VisitasDeCentro'
import type { DatoPorRevisar } from '../src/lib/dominio/datosPorRevisar'
import type { RolApp } from '../src/lib/supabase/roles'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import { crearClienteFalso } from './apoyo/clienteFalso'

/* Datos por revisar y visitas al centro en Mando (RF-CEN-07, RF-CEN-19). Datos INVENTADOS. */
const CENTROS = [
  { id: 'c1', codigo: 'CDMX', nombre: 'Prueba', activo: true },
  { id: 'c2', codigo: 'VER', nombre: 'Demo', activo: true },
]
const dato = (clave: string, centro_id: string, cambios: Partial<DatoPorRevisar> = {}): DatoPorRevisar => ({
  clave, regla: 'repite', tipo: 'repite', centro_id, lugar: 'REP-01', captura_id: `cap-${clave}`, desde: '2026-12-18', hasta: '2026-12-21', cuantas: 4,
  km_antes: null, km_despues: null, motivo: null, revisado_por: null, revisado_en: null, ...cambios,
})
const POR_REVISAR = [
  dato('a', 'c1'),
  dato('b', 'c2', { regla: 'km', tipo: 'salto', lugar: 'Camioneta 1', km_antes: 45300, km_despues: 57300 }),
  dato('c', 'c1', { lugar: 'REP-02', motivo: 'Se pesó en costales (inventado)', revisado_por: 'p1', revisado_en: '2026-12-22T18:00:00Z' }),
]

function montar(elemento: React.ReactNode, tablas: Record<string, unknown[]>, roles: RolApp[] = ['direccion']) {
  const { cliente, control } = crearClienteFalso({ tablas: { centros: CENTROS, v_alertas: [], ...tablas } })
  const resultado = { error: null as unknown }
  const upsert = vi.fn(async (_fila: Record<string, unknown>, _opciones: object) => resultado)
  const conGuardar = { ...cliente, from: (tabla: string) => Object.assign(cliente.from(tabla), { upsert }) } as unknown as SupabaseClient
  const sesion = { cliente: conGuardar, roles, persona: null, membresias: [], centros: [], sesion: null } as unknown as EstadoSesion
  const router = createMemoryRouter([{ path: '*', element: elemento }])
  render(
    <SesionContexto value={sesion}>
      <RouterProvider router={router} />
    </SesionContexto>,
  )
  return { control, upsert, resultado, user: userEvent.setup(), cliente: conGuardar }
}
const amarillos = () => [...document.querySelectorAll('.bg-yema')]

describe('Datos por revisar en Alertas', () => {
  const abrir = (roles?: RolApp[], filas = POR_REVISAR) =>
    montar(<PaginaAlertas />, { v_datos_por_revisar: filas, personas: [{ id: 'p1', nombre: 'Persona Inventada' }] }, roles)

  it('van aparte, con el centro enfrente, y se aclaran con señal sin botón amarillo', async () => {
    const { upsert, resultado, user } = abrir()
    const parte = await screen.findByRole('region', { name: 'Datos por revisar' })
    expect(within(parte).getByText('2 por revisar')).toBeInTheDocument()
    // No contradice: si hay algo por revisar, no dice «Nada por atender».
    expect(screen.getByText('Sin alertas abiertas')).toBeInTheDocument()
    expect(within(parte).getByRole('heading', { name: 'Prueba. REP-01: los mismos números 4 días' })).toBeInTheDocument()
    // Aprobarlo no es el único camino: dice quién lo corrige.
    expect(parte).toHaveTextContent('Si un número está mal, avisa al responsable del centro: lo corrige quien lo capturó')
    await user.click(within(parte).getByRole('button', { name: /Está bien así: Camioneta 1/ }))
    expect(amarillos()).toEqual([])
    await user.type(screen.getByLabelText('¿Por qué está bien?'), 'Cambiaron el tablero (inventado)')

    resultado.error = { message: 'Failed to fetch' }
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.')).toBeInTheDocument()
    resultado.error = null
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('Listo. Ya no vuelve a salir.')).toBeInTheDocument()
    expect(upsert).toHaveBeenLastCalledWith(expect.objectContaining({ centro_id: 'c2', regla: 'km', claves: ['b'], motivo: 'Cambiaron el tablero (inventado)' }), { onConflict: 'id', ignoreDuplicates: true })
    // La respuesta pudo perderse después de guardar: el reintento lleva el mismo id.
    const ids = upsert.mock.calls.map(([fila]) => fila.id)
    expect(ids).toEqual([ids[0], ids[0]])
    await waitFor(() => expect(within(parte).queryByText(/Camioneta 1/)).toBeNull())
    expect(within(parte).getByText('1 por revisar')).toBeInTheDocument()
  })

  it('si el primer intento sí se guardó y se cambió el motivo, dice cuál quedó', async () => {
    const tablas: Record<string, unknown[]> = { v_datos_por_revisar: POR_REVISAR, personas: [], datos_revisados: [] }
    const { resultado, user, control } = montar(<PaginaAlertas />, tablas)
    await user.click(await screen.findByRole('button', { name: /Está bien así: Camioneta 1/ }))
    const campo = screen.getByLabelText('¿Por qué está bien?')
    await user.type(campo, 'Cambiaron el tablero')
    resultado.error = { message: 'Failed to fetch' }
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText(/^No se pudo guardar/)).toBeInTheDocument()
    control.tablas.datos_revisados = [{ motivo: 'Cambiaron el tablero' }]
    resultado.error = null
    await user.type(campo, ' en agosto')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('Listo. Ya no vuelve a salir.')).toBeInTheDocument()
    expect(screen.getByText('Tu primer intento sí se había guardado. Quedó este motivo: «Cambiaron el tablero».')).toBeInTheDocument()
  })

  it('siguen el filtro de centro, y «Ver los aclarados» dice por qué, quién y cuándo', async () => {
    const { user } = abrir()
    const parte = await screen.findByRole('region', { name: 'Datos por revisar' })
    await user.click(within(parte).getByRole('button', { name: 'Ver los aclarados' }))
    const aclarados = within(parte).getByRole('list', { name: 'Aclarados' })
    expect(aclarados).toHaveTextContent('Se pesó en costales (inventado)')
    expect(aclarados).toHaveTextContent('Lo revisó Persona Inventada el 22 dic')
    await user.click(screen.getByRole('radio', { name: 'Demo' }))
    expect(within(parte).queryByText(/REP-01/)).toBeNull()
    expect(within(parte).getByText('1 por revisar')).toBeInTheDocument()
  })

  it('el MVZ no ve el kilometraje; Compras no ve nada', async () => {
    abrir(['mvz'])
    expect(await screen.findByText('1 por revisar')).toBeInTheDocument()
    expect(screen.queryByText(/Camioneta 1/)).toBeNull()
  })
  it('Compras no ve esta parte', async () => {
    abrir(['compras'])
    expect(await screen.findByText('Nada por atender')).toBeInTheDocument()
    expect(screen.queryByText('Datos por revisar')).toBeNull()
  })
})

describe('Visitas de un centro', () => {
  const VISITA = {
    id: 'v1', centro_id: 'c1', nombre: 'Visitante Inventado', viene_de: 'Empresa Inventada', otra_granja: 'si', ultima_granja: null, ultima_granja_el: '2026-12-18',
    desinfeccion: false, entro_en: '2026-12-20T16:40:00Z', salio_en: '2026-12-20T18:00:00Z',
  }
  it('dice el dato sin juzgarlo mientras los días no estén definidos', async () => {
    const { user } = montar(<VisitasDeCentro centroId="c1" hoy="2026-12-22" />, { v_visitas_centro: [VISITA] })
    const lista = await screen.findByRole('list', { name: 'Visitas' })
    expect(lista).toHaveTextContent('Visitante Inventado')
    expect(lista).toHaveTextContent('20 de diciembre, de 10:40 a 12:00')
    expect(lista).toHaveTextContent('No se desinfectó')
    expect(lista).toHaveTextContent('Estuvo en otra granja 2 días antes')
    expect(document.body).not.toHaveTextContent(/MVZ pide/)
    await user.click(screen.getByRole('button', { name: 'Ver más antiguas' }))
    expect(await screen.findByText('No hay más antiguas.')).toBeInTheDocument()
  })
})

describe('Días desde otra granja', () => {
  const abrir = (puedeEditar: boolean, filas: unknown[] = []) => {
    const falso = crearClienteFalso({ tablas: { ajustes_visitas: filas } })
    const m = montar(<AjusteVisitas cliente={falso.comoSupabase} puedeEditar={puedeEditar} />, {})
    return { ...m, control: falso.control }
  }
  it('nace vacío, acepta de 1 a 365 y se puede volver a dejar sin definir', async () => {
    const { control, user } = abrir(true)
    const campo = await screen.findByLabelText(/Días desde otra granja/)
    expect(campo).toHaveValue('')
    await user.type(campo, '400')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(screen.getByText('Escribe un número entero de 1 a 365, o déjalo vacío.')).toBeInTheDocument()
    await user.clear(campo)
    await user.type(campo, '5')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('Guardado: 5 días desde otra granja.')).toBeInTheDocument()
    await user.clear(campo)
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('Guardado: queda sin definir.')).toBeInTheDocument()
    expect(control.escritos.map((e) => e.filas)).toEqual([{ id: true, dias_otra_granja: 5 }, { id: true, dias_otra_granja: null }])
    expect(amarillos()).toEqual([])
  })
  it('Dirección lo ve sin cambiarlo', async () => {
    abrir(false)
    expect(await screen.findByText('Sin definir')).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).toBeNull()
  })
})
