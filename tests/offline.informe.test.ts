import { act, renderHook, waitFor } from '@testing-library/react'
import Dexie from 'dexie'
import { createElement, type ReactNode } from 'react'
import { BaseMurlotApp, db, type CapturaLocal } from '../src/lib/offline/db'
import { corteParaDescargar, descargarInforme, leerInforme, useInforme, useInformeAdelantado } from '../src/lib/offline/informe'
import type { InformeSemanal } from '../src/lib/mando/informe'
import { ErrorAccesoPausado } from '../src/lib/supabase/estadoAcceso'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import { RESPUESTA_SIN_FUNCION, UID_PRUEBA, crearClienteFalso, crearSesionFalsa } from './apoyo/clienteFalso'

/* El informe semanal guardado en el celular. Datos INVENTADOS. */
const CENTRO = 'c0000000-0000-4000-8000-0000000000aa'
const CORTE = '2026-12-19'
const OTRA = '00000000-0000-4000-8000-000000000002'

/** Aquí solo importa qué copia es; lo demás del informe no se usa. */
const informe = (calculado_en: string) => ({ actual: { corte: CORTE, calculado_en }, firma: null, tareas: [], arranque: null, oculto: [] }) as unknown as InformeSemanal
const PRIMERO = informe('2026-12-19T15:00:00+00:00')
const SEGUNDO = informe('2026-12-19T16:00:00+00:00')

function preparar(primera: InformeSemanal | null = PRIMERO) {
  const falso = crearClienteFalso()
  const responder = (data: unknown, error: unknown = null) => (falso.control.respuestasRpc.informe_semanal = { data, error })
  responder(primera)
  return { ...falso, responder }
}

const conSenal = (si: boolean) => {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => si })
  window.dispatchEvent(new Event(si ? 'online' : 'offline'))
}

function usar<T>(gancho: () => T, cliente: EstadoSesion['cliente'], uid = UID_PRUEBA) {
  const sesion = { cliente, sesion: crearSesionFalsa({ uid }), persona: null } as unknown as EstadoSesion
  return renderHook(gancho, { wrapper: ({ children }: { children: ReactNode }) => createElement(SesionContexto, { value: sesion }, children) })
}

const pedidos = (cliente: ReturnType<typeof crearClienteFalso>['cliente']) => cliente.rpc.mock.calls.filter(([nombre]) => nombre === 'informe_semanal')

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
})
afterEach(() => {
  vi.useRealTimers()
  Reflect.deleteProperty(navigator, 'onLine')
})

describe('La copia del informe', () => {
  it('una falla no la borra', async () => {
    const { comoSupabase, responder } = preparar()
    await descargarInforme(CENTRO, CORTE, comoSupabase, UID_PRUEBA)
    responder(null, { code: 'XX000', message: 'error 500' })
    await expect(descargarInforme(CENTRO, CORTE, comoSupabase, UID_PRUEBA)).rejects.toMatchObject({ code: 'XX000' })
    expect((await leerInforme(CENTRO, CORTE, UID_PRUEBA))?.informe).toEqual(PRIMERO)
  })

  it('cada persona tiene la suya: nadie abre la de otra en el mismo celular', async () => {
    const { comoSupabase } = preparar()
    await descargarInforme(CENTRO, CORTE, comoSupabase, UID_PRUEBA)
    expect(await leerInforme(CENTRO, CORTE, OTRA)).toBeUndefined()
  })

  it('sin permiso se borra; con la cuenta en pausa, no', async () => {
    const { comoSupabase, control, responder } = preparar()
    await descargarInforme(CENTRO, CORTE, comoSupabase, UID_PRUEBA)
    await descargarInforme(CENTRO, CORTE, comoSupabase, OTRA)
    responder(null, { code: '42501', message: 'sin permiso' })
    control.estadoAcceso = 'desactivada'
    await expect(descargarInforme(CENTRO, CORTE, comoSupabase, UID_PRUEBA)).rejects.toBeInstanceOf(ErrorAccesoPausado)
    expect(await leerInforme(CENTRO, CORTE, UID_PRUEBA)).toBeDefined()
    control.estadoAcceso = 'activa'
    await expect(descargarInforme(CENTRO, CORTE, comoSupabase, UID_PRUEBA)).rejects.toMatchObject({ code: '42501' })
    expect(await leerInforme(CENTRO, CORTE, UID_PRUEBA)).toBeUndefined()
    expect(await leerInforme(CENTRO, CORTE, OTRA)).toBeDefined()
  })

  it('quedan solo los dos últimos cortes, y una respuesta vieja no pisa la nueva', async () => {
    const { comoSupabase, responder } = preparar(SEGUNDO)
    for (const corte of ['2026-12-05', '2026-12-12', CORTE]) await descargarInforme(CENTRO, corte, comoSupabase, UID_PRUEBA)
    expect((await db.informes.toArray()).map((i) => i.corte)).toEqual(['2026-12-12', CORTE])
    responder(PRIMERO)
    expect((await descargarInforme(CENTRO, CORTE, comoSupabase, UID_PRUEBA))?.informe).toEqual(SEGUNDO)
  })

  it('una captura en cola sobrevive a la actualización de la base del celular', async () => {
    const nombre = 'prueba-informe-v4'
    const anterior = new Dexie(nombre)
    anterior.version(4).stores({ capturas: 'id, estado, centroId, plantillaCodigo, fecha, capturadoEn, enviadaEn' })
    await anterior.table('capturas').put({ id: 'x1', estado: 'pendiente' } as Partial<CapturaLocal>)
    anterior.close()
    const nueva = new BaseMurlotApp(nombre)
    expect(await nueva.capturas.get('x1')).toMatchObject({ estado: 'pendiente' })
    expect(await nueva.informes.count()).toBe(0)
    await nueva.delete()
  })
})

describe('useInforme', () => {
  it('sin señal muestra la última copia y de cuándo es', async () => {
    const { cliente, comoSupabase } = preparar()
    const copia = await descargarInforme(CENTRO, CORTE, comoSupabase, UID_PRUEBA)
    conSenal(false)
    const { result } = usar(() => useInforme(CENTRO, CORTE), comoSupabase)
    await waitFor(() => expect(result.current.informe).toEqual(PRIMERO))
    expect(result.current).toMatchObject({ descargadoEn: copia!.descargadoEn, cargando: false, actualizando: false, error: false, disponible: true })
    expect(pedidos(cliente)).toHaveLength(1)
  })

  it('sin señal y sin copia deja de cargar; al volver la señal lo baja', async () => {
    const { comoSupabase } = preparar()
    conSenal(false)
    const { result } = usar(() => useInforme(CENTRO, CORTE), comoSupabase)
    await waitFor(() => expect(result.current.cargando).toBe(false))
    expect(result.current.informe).toBeNull()
    act(() => conSenal(true))
    await waitFor(() => expect(result.current.informe).toEqual(PRIMERO))
  })

  it('si falla sigue la copia y se puede reintentar', async () => {
    const { comoSupabase, responder } = preparar()
    await descargarInforme(CENTRO, CORTE, comoSupabase, UID_PRUEBA)
    responder(null, { message: 'Failed to fetch' })
    const { result } = usar(() => useInforme(CENTRO, CORTE), comoSupabase)
    await waitFor(() => expect(result.current.error).toBe(true))
    expect(result.current.informe).toEqual(PRIMERO)
    responder(SEGUNDO)
    act(() => result.current.reintentar())
    await waitFor(() => expect(result.current.informe).toEqual(SEGUNDO))
    expect(result.current.error).toBe(false)
  })

  it('si la base todavía no tiene la función no es un error', async () => {
    const { comoSupabase, control } = preparar()
    control.respuestasRpc.informe_semanal = RESPUESTA_SIN_FUNCION
    const { result } = usar(() => useInforme(CENTRO, CORTE), comoSupabase)
    await waitFor(() => expect(result.current.disponible).toBe(false))
    expect(result.current).toMatchObject({ informe: null, error: false, cargando: false })
  })

  it('un corte más viejo que los guardados también se ve', async () => {
    const { comoSupabase } = preparar()
    for (const corte of ['2026-12-12', CORTE]) await descargarInforme(CENTRO, corte, comoSupabase, UID_PRUEBA)
    const { result } = usar(() => useInforme(CENTRO, '2026-11-28'), comoSupabase)
    await waitFor(() => expect(result.current.informe).toEqual(PRIMERO))
    expect(await db.informes.count()).toBe(2)
  })
})

describe('La copia que se baja sola', () => {
  it('el viernes, la de mañana; de sábado a lunes, la que se firma; otro día, ninguna', () => {
    const corte = (dia: number) => corteParaDescargar(`2026-12-${dia}`)
    expect([18, 19, 20, 21].map(corte)).toEqual([CORTE, CORTE, CORTE, CORTE])
    expect([22, 23, 24].map(corte)).toEqual([null, null, null])
  })

  it('la baja una vez por hora, y no si a la persona no le toca', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-18T18:00:00Z')) // viernes
    const { cliente, comoSupabase } = preparar()
    usar(() => useInformeAdelantado(null), comoSupabase)
    usar(() => useInformeAdelantado(CENTRO), comoSupabase)
    await waitFor(async () => expect(await leerInforme(CENTRO, CORTE, UID_PRUEBA)).toBeDefined())
    usar(() => useInformeAdelantado(CENTRO), comoSupabase)
    await new Promise((r) => setTimeout(r, 50))
    expect(pedidos(cliente)).toEqual([['informe_semanal', { p_centro: CENTRO, p_corte: CORTE }]])
  })
})
