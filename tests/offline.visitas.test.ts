import { act, renderHook, waitFor } from '@testing-library/react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createElement, type ReactNode } from 'react'
import type { DatoPorRevisar } from '../src/lib/dominio/datosPorRevisar'
import type { VisitaCentro } from '../src/lib/dominio/visitasCentro'
import { db, type PayloadRegistro } from '../src/lib/offline/db'
import { encolarDatoRevisado, useDatosPorRevisar } from '../src/lib/offline/datosRevisados'
import { borrarVisitasAlSalir } from '../src/lib/offline/borrarVisitas'
import { descartarRegistro, listarRegistrosSinEnviar } from '../src/lib/offline/pendientesCentro'
import { leerOperacion, sincronizarOperacion } from '../src/lib/offline/operacion'
import { configurarSincronizacion, detenerSincronizacion, type MotorSincronizacion } from '../src/lib/offline/sincronizar'
import { encolarSalida, encolarVisita, sincronizarVisitas, useVisitasCentro } from '../src/lib/offline/visitasCentro'
import type { RolApp } from '../src/lib/supabase/roles'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import { crearClienteFalso, crearSesionFalsa, UID_PRUEBA } from './apoyo/clienteFalso'

/* Visitas al centro y «Está bien así» sin señal (RF-CEN-19, RF-CEN-07). Datos INVENTADOS. */
const CENTRO = 'c0000000-0000-4000-8000-0000000000aa'
const OTRA = '00000000-0000-4000-8000-000000000002'
const HOY = '2026-12-18'
const VISITA: Omit<VisitaCentro, 'salio_en'> = {
  id: 'e0000000-0000-4000-8000-000000000001', centro_id: CENTRO, nombre: ' Visitante Inventado ', viene_de: 'Empresa Inventada', otra_granja: 'no',
  ultima_granja: 'Lo que quedó escrito', ultima_granja_el: '2026-12-10', desinfeccion: true, entro_en: `${HOY}T16:40:00.000Z`,
}
const dato = (clave: string, cambios: Partial<DatoPorRevisar> = {}): DatoPorRevisar => ({
  clave, regla: 'km', tipo: 'cero', centro_id: CENTRO, lugar: 'Camioneta 1', captura_id: 'x', desde: HOY, hasta: HOY, cuantas: 1, km_antes: 1, km_despues: 1,
  motivo: null, revisado_por: null, revisado_en: null, ...cambios,
})

let senal = false
let motor: MotorSincronizacion
let falso: ReturnType<typeof crearClienteFalso>
/** Lo que llegó al servidor, en orden. */
let llegadas: [string, unknown][] = []
/** Cuántas respuestas se pierden después de guardar. */
let perdidas = 0
let rechazo: unknown = null

const conSenal = (si: boolean) => {
  senal = si
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => si })
  window.dispatchEvent(new Event(si ? 'online' : 'offline'))
}
const envuelto = (uid: string, roles: RolApp[]) => ({
  wrapper: ({ children }: { children: ReactNode }) =>
    createElement(SesionContexto, { value: { cliente: falso.comoSupabase, sesion: crearSesionFalsa({ uid }), persona: null, roles } as unknown as EstadoSesion }, children),
})
const usarVisitas = (uid = UID_PRUEBA) => renderHook(() => useVisitasCentro(CENTRO, HOY), envuelto(uid, ['responsable_centro']))

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  falso = crearClienteFalso()
  falso.control.tablas = { v_visitas_centro: [], ajustes_visitas: [] }
  llegadas = []
  perdidas = 0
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
        if (!llegadas.some(([, id]) => id === fila.id)) {
          llegadas.push([tabla, fila.id])
          const visitas = falso.control.tablas.v_visitas_centro as VisitaCentro[]
          if (tabla === 'visitas_centro') visitas.push({ ...(fila as unknown as VisitaCentro), salio_en: null })
          if (tabla === 'visitas_centro_salidas') visitas.find((v) => v.id === fila.visita_id)!.salio_en = String(fila.salio_en)
        }
        if (perdidas > 0) {
          perdidas -= 1
          throw new TypeError('Failed to fetch')
        }
      },
    },
  })
})
afterEach(async () => {
  await motor.esperarInactivo()
  detenerSincronizacion()
  Reflect.deleteProperty(navigator, 'onLine')
})

describe('visitas sin señal', () => {
  it('la entrada y la salida se ven al momento y llegan una vez, en orden, aunque se pierda la respuesta', async () => {
    const { result } = usarVisitas()
    await waitFor(() => expect(result.current.cargando).toBe(false))
    await act(async () => {
      await encolarVisita(VISITA, UID_PRUEBA)
    })
    await waitFor(() => expect(result.current.visitas).toMatchObject([{ nombre: 'Visitante Inventado', salio_en: null, ultima_granja: null, ultima_granja_el: null }]))
    await act(async () => {
      await encolarSalida(VISITA, UID_PRUEBA)
    })
    await waitFor(() => expect(result.current.visitas[0]!.salio_en).toEqual(expect.any(String)))

    perdidas = 1
    await act(async () => {
      conSenal(true)
      await motor.reintentarAhora()
      await motor.reintentarAhora()
    })
    expect(llegadas.map(([t]) => t)).toEqual(['visitas_centro', 'visitas_centro_salidas'])
    // Ya descargadas, los nombres dejan de estar también en la cola.
    await waitFor(async () => expect(await db.cola.count()).toBe(0), { timeout: 5_000 })
    expect((await db.visitasCentro.get([CENTRO, UID_PRUEBA]))?.visitas).toMatchObject([{ id: VISITA.id, salio_en: expect.any(String) }])
    expect(result.current.visitas).toHaveLength(1)
    expect(result.current.visitas[0]!.salio_en).toEqual(expect.any(String))
  })

  it('otra persona en el mismo celular no ve los nombres', async () => {
    falso.control.tablas.v_visitas_centro = [{ ...VISITA, salio_en: null }]
    await sincronizarVisitas(CENTRO, UID_PRUEBA, falso.comoSupabase, HOY)
    await encolarVisita({ ...VISITA, id: 'e0000000-0000-4000-8000-000000000002' }, UID_PRUEBA)
    expect((await db.visitasCentro.get([CENTRO, UID_PRUEBA]))?.visitas).toHaveLength(1)
    const { result } = usarVisitas(OTRA)
    await waitFor(() => expect(result.current.cargando).toBe(false))
    expect(result.current.visitas).toEqual([])
    expect(await listarRegistrosSinEnviar(OTRA)).toEqual([])
  })

  it('lo que la base ya no regresa se borra del celular; lo que falta por enviar, no', async () => {
    await encolarVisita(VISITA, UID_PRUEBA)
    conSenal(true)
    await motor.reintentarAhora()
    await sincronizarVisitas(CENTRO, UID_PRUEBA, falso.comoSupabase, HOY)
    expect((await db.visitasCentro.get([CENTRO, UID_PRUEBA]))?.visitas).toHaveLength(1)
    conSenal(false)
    await encolarSalida(VISITA, UID_PRUEBA)
    await encolarVisita({ ...VISITA, id: 'e0000000-0000-4000-8000-000000000002' }, UID_PRUEBA)
    falso.control.tablas.v_visitas_centro = []
    await sincronizarVisitas(CENTRO, UID_PRUEBA, falso.comoSupabase, HOY)
    expect((await db.visitasCentro.get([CENTRO, UID_PRUEBA]))?.visitas).toEqual([])
    expect((await db.cola.toArray()).map((e) => [e.tipo, e.estado]).sort()).toEqual([['visita', 'pendiente'], ['visita_salida', 'pendiente']])
  })

  it('una descarga que termina después de salir no se guarda', async () => {
    falso.control.tablas.v_visitas_centro = [{ ...VISITA, salio_en: null }]
    let seguir = () => {}
    falso.control.esperas.v_visitas_centro = new Promise<void>((listo) => (seguir = listo))
    const descarga = sincronizarVisitas(CENTRO, UID_PRUEBA, falso.comoSupabase, HOY)
    await borrarVisitasAlSalir(UID_PRUEBA)
    seguir()
    await descarga
    expect(await db.visitasCentro.count()).toBe(0)
  })

  it('si la entrada se rechaza, la salida espera; al descartarla se va también la salida', async () => {
    await encolarVisita(VISITA, UID_PRUEBA)
    await encolarSalida(VISITA, UID_PRUEBA)
    rechazo = Object.assign(new Error('no'), { code: '42501', status: 403 })
    conSenal(true)
    await motor.reintentarAhora()
    expect((await db.cola.toArray()).map((e) => [e.tipo, e.estado]).sort()).toEqual([['visita', 'error'], ['visita_salida', 'pendiente']])
    await descartarRegistro(VISITA.id)
    expect(await db.cola.count()).toBe(0)
  })

  it('sin definir los días queda nulo; definidos, se guardan para verlos sin señal', async () => {
    await sincronizarVisitas(CENTRO, UID_PRUEBA, falso.comoSupabase, HOY)
    expect((await db.visitasCentro.get([CENTRO, UID_PRUEBA]))?.diasOtraGranja).toBeNull()
    falso.control.tablas.ajustes_visitas = [{ dias_otra_granja: 5 }]
    await sincronizarVisitas(CENTRO, UID_PRUEBA, falso.comoSupabase, HOY)
    expect((await db.visitasCentro.get([CENTRO, UID_PRUEBA]))?.diasOtraGranja).toBe(5)
  })

  it('si la base todavía no tiene la tabla, no falla ni borra lo guardado', async () => {
    const roto = crearClienteFalso({ errorConsultas: { code: 'PGRST205', message: 'no existe' } })
    await sincronizarVisitas(CENTRO, UID_PRUEBA, roto.comoSupabase as SupabaseClient, HOY)
    expect(await db.visitasCentro.count()).toBe(0)
  })
})

describe('«Está bien así» sin señal', () => {
  const usarDatos = (datos: DatoPorRevisar[], roles: RolApp[] = ['responsable_centro'], uid = UID_PRUEBA) => renderHook(() => useDatosPorRevisar(datos), envuelto(uid, roles))

  it('quita el renglón al instante; si el servidor lo rechaza, vuelve', async () => {
    const datos = [dato('a'), dato('b')]
    const { result } = usarDatos(datos)
    await waitFor(() => expect(result.current).toHaveLength(2))
    await act(async () => {
      await encolarDatoRevisado(result.current!.find((g) => g[0].clave === 'a')!, ' Fue así ', UID_PRUEBA)
    })
    await waitFor(() => expect(result.current!.map((g) => g[0].clave)).toEqual(['b']))
    const [envio] = await listarRegistrosSinEnviar(UID_PRUEBA)
    expect((envio!.payload as PayloadRegistro).fila).toMatchObject({ centro_id: CENTRO, regla: 'km', claves: ['a'], motivo: 'Fue así', creado_por: UID_PRUEBA })

    rechazo = Object.assign(new Error('no'), { code: '42501', status: 403 })
    await act(async () => {
      conSenal(true)
      await motor.reintentarAhora()
    })
    await waitFor(() => expect(result.current).toHaveLength(2))
  })

  it('lo guardado en un celular compartido se filtra por rol', async () => {
    const datos = [dato('a'), dato('b', { regla: 'repite', tipo: 'repite' })]
    const { result } = usarDatos(datos, ['logistica'])
    await waitFor(() => expect(result.current!.map((g) => g[0].clave)).toEqual(['a']))
    const campo = usarDatos(datos, ['campo'], OTRA)
    await waitFor(() => expect(campo.result.current).toEqual([]))
  })

  it('se descargan con la operación', async () => {
    falso.control.tablas.v_datos_por_revisar = [dato('a', { km_antes: '45300.5' as unknown as number })]
    await sincronizarOperacion(CENTRO, falso.comoSupabase, HOY)
    expect((await leerOperacion(CENTRO)).porRevisar).toMatchObject([{ clave: 'a', km_antes: 45300.5 }])
  })
})
