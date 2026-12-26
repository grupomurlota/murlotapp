import { act, renderHook, waitFor } from '@testing-library/react'
import type { SupabaseClient } from '@supabase/supabase-js'
import Dexie from 'dexie'
import { createElement, type ReactNode } from 'react'
import type { CambioIncidencia, Incidencia } from '../src/lib/dominio/incidencias'
import { BaseMurlotApp, db, type EnvioCola } from '../src/lib/offline/db'
import { guardarFoto } from '../src/lib/offline/fotos'
import { leerOperacion, sincronizarOperacion } from '../src/lib/offline/operacion'
import {
  descartarRegistro,
  encolarCambioIncidencia,
  encolarIncidencia,
  leerPendientesCentro,
  listarRegistrosSinEnviar,
  reenviarRegistro,
  sincronizarPendientesCentro,
  usePendientesCentro,
} from '../src/lib/offline/pendientesCentro'
import { configurarSincronizacion, detenerSincronizacion, type MotorSincronizacion } from '../src/lib/offline/sincronizar'
import { leerEstadoCola } from '../src/lib/offline/useEstadoCola'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import { UID_PRUEBA, crearClienteFalso, crearSesionFalsa } from './apoyo/clienteFalso'

/* Pendientes del centro sin señal (RF-CEN-16): guardar, descargar y resolver lo rechazado. Datos INVENTADOS. */
const CENTRO = 'c0000000-0000-4000-8000-0000000000aa'
const PENDIENTE = 'e0000000-0000-4000-8000-000000000001'
const OTRA = '00000000-0000-4000-8000-000000000002'
const HOY = '2026-12-18'

const incidencia = (cambios: Partial<Incidencia> = {}): Incidencia => ({
  id: PENDIENTE, centro_id: CENTRO, area_id: null, categoria: 'mantenimiento', texto: 'Bisagra floja (inventado)', cantidad: null, para_el: null,
  prioridad: 'normal', le_toca_a: 'centro', estado: 'abierta', foto_ruta: null, abierta_el: '2026-12-15', cerrada_el: null, creado_por: UID_PRUEBA, ...cambios,
})
const cambio = (id: string, cambios: Partial<CambioIncidencia> = {}): CambioIncidencia => ({
  id, incidencia_id: PENDIENTE, centro_id: CENTRO, estado: 'en_atencion', prioridad: null, le_toca_a: null, nota: null,
  hecho_en: '2026-12-18T14:00:00.000Z', creado_por: UID_PRUEBA, ...cambios,
})

let senal = false
let motor: MotorSincronizacion
let falso: ReturnType<typeof crearClienteFalso>
/** Error con el que el servidor rechaza los envíos. */
let rechazo: unknown = null

/** El cliente falso, con `error` solo al consultar esas tablas. */
function conErrorEn(tablas: string[], error: unknown): SupabaseClient {
  const roto = crearClienteFalso({ errorConsultas: error }).cliente
  return { ...falso.cliente, from: (t: string) => (tablas.includes(t) ? roto : falso.cliente).from(t) } as unknown as SupabaseClient
}

const conSenal = (si: boolean) => {
  senal = si
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => si })
  window.dispatchEvent(new Event(si ? 'online' : 'offline'))
}

function usar(cliente: SupabaseClient = falso.comoSupabase, uid = UID_PRUEBA) {
  const sesion = { cliente, sesion: crearSesionFalsa({ uid }), persona: null } as unknown as EstadoSesion
  return renderHook(() => usePendientesCentro(CENTRO, HOY), {
    wrapper: ({ children }: { children: ReactNode }) => createElement(SesionContexto, { value: sesion }, children),
  })
}

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  falso = crearClienteFalso()
  falso.control.tablas = { incidencias: [], incidencias_cambios: [] }
  rechazo = null
  conSenal(false)
  motor = configurarSincronizacion({
    enLinea: () => senal,
    usarLocks: false,
    transporte: {
      subirFoto: async () => 'ok',
      enviarCaptura: async (p) => ({ id: p.id, resultado: 'creada', conflictos: 0 }),
      async insertarRegistro(tabla, fila) {
        if (rechazo) throw rechazo
        const guardadas = falso.control.tablas[tabla] ?? []
        if (!guardadas.some((f) => (f as { id: string }).id === fila.id)) falso.control.tablas[tabla] = [...guardadas, fila]
      },
    },
  })
})
afterEach(async () => {
  await motor.esperarInactivo()
  detenerSincronizacion()
  Reflect.deleteProperty(navigator, 'onLine')
})

describe('Pendientes del centro sin señal', () => {
  it('lo guardado se ve de inmediato y, ya enviado y descargado, sigue siendo uno', async () => {
    const { result } = usar()
    await waitFor(() => expect(result.current.cargando).toBe(false))
    await act(async () => {
      await encolarIncidencia(incidencia(), null, UID_PRUEBA)
      await encolarCambioIncidencia(cambio('c1'), UID_PRUEBA)
    })
    await waitFor(() => expect(result.current.incidencias).toMatchObject([{ id: PENDIENTE, estado: 'en_atencion' }]))
    expect([...result.current.sinEnviar].sort()).toEqual(['c1', PENDIENTE])
    expect(await leerEstadoCola(db, UID_PRUEBA)).toMatchObject({ porEnviar: 2, conError: 0 })
    expect(await listarRegistrosSinEnviar(OTRA)).toEqual([])

    await act(async () => {
      conSenal(true)
      await motor.intentar()
    })
    await waitFor(async () => expect((await db.pendientesCentro.get(CENTRO))?.enviadas).toHaveLength(2), { timeout: 5_000 })
    await waitFor(() => expect(result.current.sinEnviar.size).toBe(0))
    expect(result.current.incidencias).toHaveLength(1)
    expect(result.current.incidencias[0]).toMatchObject({ estado: 'en_atencion' })
    expect(result.current.cambios).toHaveLength(1)
    expect(result.current.error).toBe(false)
  })

  it('un cambio viejo sin enviar no se pone encima de uno más nuevo ya descargado', async () => {
    falso.control.tablas = {
      incidencias: [incidencia({ estado: 'resuelta', cerrada_el: '2026-12-18' })],
      incidencias_cambios: [cambio('nuevo', { estado: 'resuelta', hecho_en: '2026-12-18T16:00:00+00:00' })],
    }
    await sincronizarPendientesCentro(CENTRO, falso.comoSupabase, HOY)
    await encolarCambioIncidencia(cambio('viejo'), UID_PRUEBA)
    const { incidencias, cambios } = await leerPendientesCentro(CENTRO, UID_PRUEBA)
    expect(incidencias).toMatchObject([{ estado: 'resuelta', cerrada_el: '2026-12-18' }])
    expect(cambios.map((c) => c.id)).toEqual(['viejo', 'nuevo'])
  })

  it('un cambio que el servidor rechazó no deja el pendiente como resuelto', async () => {
    falso.control.tablas = { incidencias: [incidencia()], incidencias_cambios: [] }
    await sincronizarPendientesCentro(CENTRO, falso.comoSupabase, HOY)
    await encolarCambioIncidencia(cambio('c1', { estado: 'resuelta' }), UID_PRUEBA)
    expect((await leerPendientesCentro(CENTRO, UID_PRUEBA)).incidencias).toMatchObject([{ estado: 'resuelta' }])
    rechazo = { code: '42501', status: 403 }
    conSenal(true)
    await motor.intentar()
    const { incidencias, cambios, sinEnviar } = await leerPendientesCentro(CENTRO, UID_PRUEBA)
    expect(incidencias).toMatchObject([{ estado: 'abierta', cerrada_el: null }])
    expect(cambios).toHaveLength(1)
    expect(sinEnviar.has(PENDIENTE)).toBe(true)
  })

  it('uno enviado que ya no viene en la descarga, porque se cerró hace mucho, deja de verse', async () => {
    conSenal(true)
    await encolarIncidencia(incidencia(), null, UID_PRUEBA)
    await motor.esperarInactivo()
    expect((await leerPendientesCentro(CENTRO, UID_PRUEBA)).incidencias).toHaveLength(1)
    falso.control.tablas = { incidencias: [], incidencias_cambios: [] }
    await sincronizarPendientesCentro(CENTRO, falso.comoSupabase, HOY)
    expect((await leerPendientesCentro(CENTRO, UID_PRUEBA)).incidencias).toEqual([])
  })

  it('con la tabla ausente no hay aviso de error y la operación del centro se descarga igual', async () => {
    const cliente = conErrorEn(['incidencias', 'incidencias_cambios'], { code: '42P01', message: 'relation does not exist' })
    conSenal(true)
    const { result } = usar(cliente)
    await sincronizarOperacion(CENTRO, cliente, HOY)
    expect((await leerOperacion(CENTRO)).sincronizadoEn).toBeTruthy()
    await waitFor(() => expect(result.current).toMatchObject({ incidencias: [], cargando: false, error: false }))
  })

  it('si la descarga falla, la copia anterior sigue y se puede reintentar', async () => {
    falso.control.tablas = { incidencias: [incidencia()], incidencias_cambios: [] }
    await sincronizarPendientesCentro(CENTRO, falso.comoSupabase, HOY)
    conSenal(true)
    const { result } = usar(conErrorEn(['incidencias'], { code: 'XX000', message: 'error 500' }))
    await waitFor(() => expect(result.current.error).toBe(true))
    expect(result.current.incidencias).toHaveLength(1)
  })

  it('no se guarda uno sin texto, un cambio vacío ni una cancelación sin nota', async () => {
    await expect(encolarIncidencia(incidencia({ texto: '  ' }), null, UID_PRUEBA)).rejects.toThrow()
    await expect(encolarCambioIncidencia(cambio('c1', { estado: null, nota: ' ' }), UID_PRUEBA)).rejects.toThrow()
    await expect(encolarCambioIncidencia(cambio('c1', { estado: 'cancelada' }), UID_PRUEBA)).rejects.toThrow()
    expect(await db.cola.count()).toBe(0)
  })
})

describe('Resolver lo rechazado', () => {
  const conFoto = async () => {
    const fotoId = await guardarFoto(new Blob(['x'], { type: 'image/jpeg' }), { centroId: CENTRO, tomadaEn: '2026-12-18T14:00:00.000Z', tomadaPor: UID_PRUEBA, campoId: 'foto' })
    await encolarIncidencia(incidencia(), fotoId, UID_PRUEBA)
    await motor.esperarInactivo()
  }

  it('descartar un alta con dos cambios deja la cola vacía y sin foto; uno en espera no se descarta', async () => {
    await conFoto()
    await encolarCambioIncidencia(cambio('c1'), UID_PRUEBA)
    await encolarCambioIncidencia(cambio('c2', { estado: null, nota: 'Ya se midió (inventado)' }), OTRA)
    await descartarRegistro(PENDIENTE)
    expect(await db.cola.count()).toBe(3)
    await db.cola.update(PENDIENTE, { estado: 'error' })
    await descartarRegistro(PENDIENTE)
    expect([await db.cola.count(), await db.fotos.count()]).toEqual([0, 0])
  })

  it('enviar sin foto borra la foto y manda la fila sin ruta', async () => {
    await conFoto()
    await db.cola.update(PENDIENTE, { estado: 'error', fotoRechazada: true })
    conSenal(true)
    await reenviarRegistro(PENDIENTE, { sinFoto: true })
    await motor.esperarInactivo()
    expect(await db.fotos.count()).toBe(0)
    expect(falso.control.tablas.incidencias).toMatchObject([{ id: PENDIENTE, foto_ruta: null }])
  })
})

it('al actualizar la base del celular no se pierde nada de lo que esperaba señal', async () => {
  const nombre = 'prueba-pendientes-v5'
  const anterior = new Dexie(nombre)
  anterior.version(5).stores({
    cola: 'id, estado, siguienteIntento, creadoEn',
    fotos: 'id, colaId, estado',
    capturas: 'id, estado, centroId, plantillaCodigo, fecha, capturadoEn, enviadaEn',
    informes: '[centroId+personaId+corte], [centroId+personaId]',
  })
  const caja: EnvioCola = { id: 'm1', tipo: 'caja_chica', payload: { autorId: UID_PRUEBA }, intentos: 1, estado: 'pendiente', ultimoError: null, siguienteIntento: null, creadoEn: '2026-12-18T14:00:00.000Z' }
  await anterior.table('cola').put(caja)
  await anterior.table('capturas').put({ id: 'x1', estado: 'pendiente' })
  anterior.close()
  const nueva = new BaseMurlotApp(nombre)
  expect(await nueva.cola.toArray()).toEqual([caja])
  expect(await nueva.capturas.count()).toBe(1)
  expect(await nueva.pendientesCentro.count()).toBe(0)
  await nueva.delete()
})
