import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { esNuevo, masReciente, type AvisoApp, type Bandeja } from '../src/lib/dominio/avisos'
import { db } from '../src/lib/offline/db'
import { crearClienteFalso, crearSesionFalsa, membresia, RESPUESTA_SIN_FUNCION, UID_PRUEBA } from './apoyo/clienteFalso'
import { montarApp } from './apoyo/montar'

/* Bandeja de avisos en Centros y en Mando (RF-AVI-01). Datos INVENTADOS. */
const CENTRO = { id: 'c1', codigo: 'VER', nombre: 'Prueba', activo: true }
const hace = (horas: number) => new Date(Date.now() - horas * 3_600_000).toISOString()
const aviso = (id: string, horas: number, mas: Partial<AvisoApp> = {}): AvisoApp => ({
  id, tipo: 'pendiente_urgente', critico: false, titulo: 'Pendiente urgente', detalle: `Asunto ${id} (inventado)`, centro_id: 'c1', centro: 'Prueba', fecha: hace(horas), ruta: '/centros/inventario', ...mas,
})
const bandeja = (mas: Partial<Bandeja> = {}): Bandeja => ({
  calculado_en: hace(0), visto_hasta: hace(24), faltaron: [],
  avisos: [aviso('a1', 1, { tipo: 'alerta_critica', critico: true, titulo: 'Alerta crítica: mortalidad alta' }), aviso('a2', 2), aviso('a3', 72, { titulo: 'Te toca un pendiente' })],
  ...mas,
})

function abrir(ruta: string, respuesta: unknown = bandeja(), rol = ruta.startsWith('/mando') ? 'direccion' : 'responsable_centro') {
  const { comoSupabase, cliente, control } = crearClienteFalso({
    sesion: crearSesionFalsa(),
    tablas: { personas: [{ id: UID_PRUEBA, nombre: 'Ana Prueba', activo: true }], membresias: [membresia(rol, ruta.startsWith('/mando') ? null : 'c1')], centros: [CENTRO] },
  })
  control.respuestasRpc.mis_avisos = respuesta === null ? RESPUESTA_SIN_FUNCION : { data: respuesta, error: null }
  const { router } = montarApp(comoSupabase, ruta)
  const llamadas = (nombre: string) => (cliente.rpc.mock.calls as unknown as [string, unknown][]).filter(([n]) => n === nombre).map(([, p]) => p)
  return { control, router, llamadas, user: userEvent.setup() }
}
const sinSenal = (valor: boolean) => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(!valor)
  act(() => void window.dispatchEvent(new Event(valor ? 'offline' : 'online')))
}
const renglones = (seccion: string) => within(screen.getByRole('region', { name: seccion })).getAllByRole('link').map((a) => a.textContent)

beforeEach(() => db.avisos.clear())
afterEach(() => vi.restoreAllMocks())

it('es nuevo lo posterior a la última marca; sin marca, todo', () => {
  expect(esNuevo({ fecha: '2026-12-26T10:00:00.5+00:00' }, '2026-12-26T10:00:00.4+00:00')).toBe(true)
  expect(esNuevo({ fecha: '2026-12-26T10:00:00+00:00' }, '2026-12-26T04:00:00-06:00')).toBe(false)
  expect(esNuevo({ fecha: '2026-12-26T10:00:00Z' }, null)).toBe(true)
  expect(masReciente(null, '2026-12-26T10:00:00Z')).toBe('2026-12-26T10:00:00Z')
  expect(masReciente('2026-12-26T10:00:00Z', '2026-12-26T09:00:00Z')).toBe('2026-12-26T10:00:00Z')
})

describe('en Centros', () => {
  it('la campana dice cuántos; la página los separa, los marca y cada uno lleva a su pantalla', async () => {
    const lista = bandeja()
    const { llamadas, user, router } = abrir('/centros/hoy', lista)
    const campana = await screen.findByRole('link', { name: 'Avisos: 2 nuevos' })
    expect(campana).toHaveTextContent('2')
    await user.click(campana)
    expect(await screen.findByRole('heading', { level: 1, name: 'Avisos' })).toBeInTheDocument()
    expect(renglones('Nuevos')).toEqual([expect.stringContaining('Alerta crítica: mortalidad alta'), expect.stringContaining('Asunto a2')])
    expect(renglones('Anteriores')).toEqual([expect.stringContaining('Hace 3 días')])
    await waitFor(() => expect(llamadas('marcar_avisos_vistos')).toContainEqual({ p_centro: 'c1', p_hasta: lista.calculado_en }))
    // Siguen en «Nuevos» mientras la página está abierta; ninguno es botón amarillo.
    expect(renglones('Nuevos')).toHaveLength(2)
    expect(document.querySelectorAll('main .bg-yema')).toHaveLength(0)
    await user.click(screen.getByRole('link', { name: /Asunto a2/ }))
    expect(router.state.location.pathname).toBe('/centros/inventario')
    expect(await screen.findByRole('link', { name: 'Avisos. Ninguno nuevo' })).toBeInTheDocument()
  })

  it('sin señal enseña la última lista y de cuándo es; lo visto se manda al volver', async () => {
    await db.avisos.put({ centroId: 'c1', personaId: UID_PRUEBA, bandeja: bandeja({ calculado_en: hace(0.5) }), descargadoEn: hace(0.5), vistoLocal: null })
    // La de otra persona en el mismo celular no se ve.
    await db.avisos.put({ centroId: 'c1', personaId: 'otra', bandeja: bandeja({ avisos: [aviso('ajeno', 1)] }), descargadoEn: hace(0), vistoLocal: null })
    sinSenal(true)
    const { llamadas } = abrir('/centros/avisos')
    expect(await screen.findByText(/^Esta lista es de (hoy|ayer) a las/)).toBeInTheDocument()
    expect(renglones('Nuevos')).toHaveLength(2)
    expect(screen.queryByText(/ajeno/)).not.toBeInTheDocument()
    await waitFor(async () => expect((await db.avisos.get(['c1', UID_PRUEBA]))?.vistoLocal).toBeTruthy())
    expect(llamadas('marcar_avisos_vistos')).toEqual([])
    const marca = (await db.avisos.get(['c1', UID_PRUEBA]))!.vistoLocal
    sinSenal(false)
    await waitFor(() => expect(llamadas('marcar_avisos_vistos')).toContainEqual({ p_centro: 'c1', p_hasta: marca }))
    await waitFor(() => expect(screen.queryByText(/^Esta lista es de/)).not.toBeInTheDocument())
  })

  it('si la base todavía no tiene la función, no hay campana ni error, y la página regresa a Hoy', async () => {
    const { llamadas, router } = abrir('/centros/avisos', null)
    await waitFor(() => expect(router.state.location.pathname).toBe('/centros/hoy'))
    expect(llamadas('mis_avisos').length).toBeGreaterThan(0)
    expect(screen.queryByRole('link', { name: /^Avisos/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('si un tema no se pudo leer, lo dice y no marca nada como visto', async () => {
    const { llamadas } = abrir('/centros/avisos', bandeja({ faltaron: ['alertas'] }))
    expect(await screen.findByText('Puede faltar algún aviso')).toBeInTheDocument()
    expect(llamadas('marcar_avisos_vistos')).toEqual([])
  })

  it('si ya no puede leerlos, borra la copia del celular', async () => {
    const { control, router } = abrir('/centros/hoy')
    await screen.findByRole('link', { name: 'Avisos: 2 nuevos' })
    expect(await db.avisos.count()).toBe(1)
    control.respuestasRpc.mis_avisos = { data: null, error: { code: '42501', message: 'sin permiso' } }
    await act(() => router.navigate('/centros/avisos'))
    await waitFor(async () => expect(await db.avisos.count()).toBe(0))
    expect(await screen.findByText('No pudimos leer tus avisos')).toBeInTheDocument()
  })
})

describe('en Mando', () => {
  it('la campana va en la barra y en el menú, y cada renglón dice su centro', async () => {
    const { llamadas, user } = abrir('/mando/red', bandeja({ visto_hasta: null }))
    const enBarra = await screen.findByRole('link', { name: 'Avisos: 3 nuevos' })
    expect(screen.getAllByRole('link', { name: 'Avisos 3 nuevos' }).length).toBeGreaterThan(0)
    await user.click(enBarra)
    expect(await screen.findByRole('region', { name: 'Nuevos' })).toHaveTextContent(/CIIDENNA Prueba, (hoy|ayer)/)
    expect(renglones('Nuevos')).toHaveLength(3)
    expect(screen.queryByRole('region', { name: 'Anteriores' })).not.toBeInTheDocument()
    await waitFor(() => expect(llamadas('marcar_avisos_vistos')).toContainEqual(expect.objectContaining({ p_centro: null })))
    expect(await screen.findByRole('link', { name: 'Avisos. Ninguno nuevo' })).toBeInTheDocument()
    // Mando no guarda nada en el aparato.
    expect(await db.avisos.count()).toBe(0)
  })

  it('sin avisos lo dice', async () => {
    abrir('/mando/avisos', bandeja({ avisos: [] }))
    expect(await screen.findByText('No hay avisos')).toBeInTheDocument()
  })

  it('a quien solo administra la app no se le pone la campana', async () => {
    const { llamadas, router } = abrir('/mando/avisos', bandeja(), 'admin_app')
    await waitFor(() => expect(router.state.location.pathname).toBe('/mando/red'))
    expect(llamadas('mis_avisos')).toEqual([])
  })
})
