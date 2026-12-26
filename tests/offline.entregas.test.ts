import { act, renderHook, waitFor } from '@testing-library/react'
import type { SupabaseClient } from '@supabase/supabase-js'
import Dexie from 'dexie'
import { createElement, type ReactNode } from 'react'
import type { CambioEntrega, Entrega } from '../src/lib/dominio/pedidos'
import { BaseMurlotApp, db, TIPO_ENTREGA, type EnvioCola, type PayloadEntrega } from '../src/lib/offline/db'
import {
  combinarEntregas,
  descartarEntrega,
  encolarEntrega,
  fotosDeEntrega,
  listarEntregasSinEnviar,
  reenviarEntrega,
  sincronizarEntregas,
  useEntregasCentro,
} from '../src/lib/offline/entregasCentro'
import { borrarAlSalir } from '../src/lib/offline/borrarVisitas'
import { clasificarErrorDeEntrega, MENSAJES_ENTREGA } from '../src/lib/offline/errores'
import { configurarSincronizacion, crearTransporteSupabase, detenerSincronizacion, limpiarCapturasViejas, type MotorSincronizacion } from '../src/lib/offline/sincronizar'
import { leerEstadoCola } from '../src/lib/offline/useEstadoCola'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import { UID_PRUEBA, crearClienteFalso, crearSesionFalsa, respuestaEstado } from './apoyo/clienteFalso'

/* Entregas de pedidos sin señal (RF-POR-10): guardar, enviar, descargar y resolver lo rechazado. Datos INVENTADOS. */
const CENTRO = 'c0000000-0000-4000-8000-0000000000aa'
const CARPETA = 'org-inventada/pedido-inventado'
const OTRA = '00000000-0000-4000-8000-000000000002'
const RECHAZO = { code: '22023', status: 400, message: 'Alguien más ya registró esta entrega. Revisa lo que anotó antes de cambiarla.' }

const LINEAS = [{ nombre: 'Huevo rojo', cantidad: 30, unidad: 'cajas' }]
const entrega = (cambios: Partial<Entrega> = {}): Entrega => ({
  entrega_id: null, pedido_id: 'pedido-inventado', carpeta: CARPETA, folio: 'P-INVENTADO', nombre: 'Cocina Inventada', lugar_entrega: null,
  indicaciones: null, centro_id: CENTRO, fecha: '2026-12-21', fecha_efectiva: '2026-12-21', estado: 'programada', entregada_en: null, lineas: LINEAS,
  pedidas: LINEAS, nota_cliente: null, nota_interna: null, fotos: [], origenes: [], ...cambios,
})
const cambio = (cambios: Partial<CambioEntrega> = {}): CambioEntrega => ({
  estado: 'entregada', fecha_efectiva: '2026-12-21', lineas: [{ ...LINEAS[0]!, cantidad: 28 }], nota_cliente: null, nota_interna: null, fotos: [], origenes: [], ...cambios,
})
const foto = (id: string) => ({ id, blob: new Blob([id], { type: 'image/jpeg' }) })

let senal = false
let motor: MotorSincronizacion
let usuario: string | null = UID_PRUEBA
let estadoCuenta = 'activa'
/** Lo que pasó en el servidor, en orden. */
let llamadas: string[] = []
let recibidas: PayloadEntrega['p'][] = []
let fallosRpc: unknown[] = []
let fallosFoto: (unknown | null)[] = []
/** Guarda y después se pierde la respuesta. */
let perderRespuesta = false

const conSenal = (si: boolean) => {
  senal = si
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => si })
  window.dispatchEvent(new Event(si ? 'online' : 'offline'))
}
const enviar = async () => {
  await motor.esperarInactivo()
  conSenal(true)
  await motor.alVolverSenal()
  await motor.esperarInactivo()
}
const fila = async () => (await db.cola.toArray())[0]!
const payload = (e: EnvioCola) => e.payload as PayloadEntrega

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  ;[usuario, estadoCuenta, llamadas, recibidas, fallosRpc, fallosFoto, perderRespuesta] = [UID_PRUEBA, 'activa', [], [], [], [], false]
  conSenal(false)
  motor = configurarSincronizacion({
    enLinea: () => senal,
    usarLocks: false,
    transporte: {
      usuarioActual: async () => usuario,
      estadoAcceso: async () => respuestaEstado(estadoCuenta).data as never,
      enviarCaptura: async (p) => ({ id: p.id, resultado: 'creada', conflictos: 0 }),
      async subirFoto(ruta, _blob, _autor, bucket) {
        llamadas.push(`${bucket}:${ruta}`)
        const fallo = fallosFoto.shift()
        if (fallo) throw fallo
        return 'ok'
      },
      async registrarEntrega(p) {
        llamadas.push('rpc')
        const fallo = fallosRpc.shift()
        if (fallo) throw fallo
        recibidas.push(structuredClone(p) as PayloadEntrega['p'])
        if (perderRespuesta) {
          perderRespuesta = false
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

describe('Registrar sin señal', () => {
  it('se guarda y sale sola al volver la señal, una vez y con las fotos antes, en el bucket del portal', async () => {
    motor.iniciar()
    await encolarEntrega(entrega(), cambio(), [foto('f1'), foto('f2')], UID_PRUEBA)
    await motor.esperarInactivo()
    expect(llamadas).toEqual([])
    expect(await leerEstadoCola(db, UID_PRUEBA)).toMatchObject({ porEnviar: 1, conError: 0 })

    conSenal(true)
    await vi.waitFor(async () => expect((await fila()).estado).toBe('enviado'), { timeout: 5_000 })
    await motor.intentar()
    expect(llamadas).toEqual([`portal:${CARPETA}/f1.jpg`, `portal:${CARPETA}/f2.jpg`, 'rpc'])
    const envio = await fila()
    expect(recibidas).toEqual([{ ...cambio(), id: envio.id, pedido_id: 'pedido-inventado', fecha: '2026-12-21', antes: 'programada', visto_en: null, fotos: [`${CARPETA}/f1.jpg`, `${CARPETA}/f2.jpg`] }])
    // Ya enviada, se libera el espacio de las fotos.
    expect((await db.fotos.toArray()).map((f) => f.blob)).toEqual([null, null])
  })

  it('una que ya existe en la base conserva su identificador', async () => {
    const actualizado_en = '2026-12-20T18:00:00.123456+00:00'
    await encolarEntrega(entrega({ entrega_id: 'e1', estado: 'cancelada', actualizado_en }), cambio({ estado: 'programada' }), [], UID_PRUEBA)
    expect(payload(await fila()).p).toMatchObject({ id: 'e1', antes: 'cancelada', visto_en: actualizado_en })
    expect((await fila()).id).not.toBe('e1')
  })

  it('si se pierde la respuesta, repite exactamente lo mismo', async () => {
    await encolarEntrega(entrega(), cambio(), [foto('f1')], UID_PRUEBA)
    perderRespuesta = true
    await enviar()
    expect((await fila()).estado).toBe('pendiente')
    await enviar()
    expect((await fila()).estado).toBe('enviado')
    expect(recibidas).toHaveLength(2)
    expect(recibidas[1]).toEqual(recibidas[0])
    expect(llamadas.filter((l) => l.startsWith('portal:'))).toHaveLength(1)
  })

  it('si se corta entre dos fotos, la primera no se repite', async () => {
    await encolarEntrega(entrega(), cambio(), [foto('f1'), foto('f2')], UID_PRUEBA)
    fallosFoto = [null, new TypeError('Failed to fetch')]
    await enviar()
    expect(recibidas).toEqual([])
    await enviar()
    expect(llamadas).toEqual([`portal:${CARPETA}/f1.jpg`, `portal:${CARPETA}/f2.jpg`, `portal:${CARPETA}/f2.jpg`, 'rpc'])
  })

  it('registrar otra vez la misma reemplaza lo que esperaba, sin dejar fotos sueltas', async () => {
    await encolarEntrega(entrega(), cambio(), [foto('f1'), foto('f2')], UID_PRUEBA)
    await encolarEntrega(entrega({ fecha: '2026-12-24' }), cambio(), [foto('de-otra')], UID_PRUEBA)
    // La primera foto alcanzó a subir: al reemplazar no se repite.
    await db.fotos.update('f2', { estado: 'subida', ruta: `${CARPETA}/f2.jpg` })
    await encolarEntrega(entrega(), cambio({ nota_interna: 'Corregida' }), [foto('f2'), foto('f3')], UID_PRUEBA)
    expect(await db.cola.count()).toBe(2)
    expect((await db.fotos.toCollection().primaryKeys()).sort()).toEqual(['de-otra', 'f2', 'f3'])
    const envio = (await listarEntregasSinEnviar(UID_PRUEBA)).find((e) => payload(e).p.fecha === '2026-12-21')!
    expect((await fotosDeEntrega(envio)).map((f) => f.id)).toEqual(['f2', 'f3'])
    await enviar()
    expect(llamadas).not.toContain(`portal:${CARPETA}/f2.jpg`)
    expect(recibidas.find((p) => p.fecha === '2026-12-21')).toMatchObject({ nota_interna: 'Corregida', fotos: [`${CARPETA}/f2.jpg`, `${CARPETA}/f3.jpg`] })
  })

  it('mientras va en camino no se reemplaza, y se dice', async () => {
    await encolarEntrega(entrega(), cambio(), [], UID_PRUEBA)
    await motor.esperarInactivo()
    await db.cola.update((await fila()).id, { estado: 'enviando' })
    await expect(encolarEntrega(entrega(), cambio(), [foto('f1')], UID_PRUEBA)).rejects.toMatchObject({
      code: '22023',
      message: 'Se está enviando. Espera un momento y vuelve a intentar.',
    })
    expect([await db.cola.count(), await db.fotos.count()]).toEqual([1, 0])
  })

  it('otra persona en el mismo celular no la ve ni la envía; sale cuando vuelve la primera', async () => {
    await encolarEntrega(entrega(), cambio(), [], UID_PRUEBA)
    usuario = OTRA
    await enviar()
    expect(llamadas).toEqual([])
    expect(await listarEntregasSinEnviar(OTRA)).toEqual([])
    expect(await leerEstadoCola(db, OTRA)).toMatchObject({ porEnviar: 0, deOtraPersona: 1 })
    // Lo de la segunda no reemplaza lo de la primera.
    await encolarEntrega(entrega(), cambio(), [], OTRA)
    expect(await db.cola.count()).toBe(2)
    await enviar()
    usuario = UID_PRUEBA
    await enviar()
    expect(recibidas).toHaveLength(2)
  })

  it('una cuenta en pausa y una sesión vencida no la pierden', async () => {
    await encolarEntrega(entrega(), cambio(), [], UID_PRUEBA)
    estadoCuenta = 'contrasena_temporal'
    await enviar()
    expect(await fila()).toMatchObject({ estado: 'pendiente', ultimoError: MENSAJES_ENTREGA.accesoPausado })
    estadoCuenta = 'activa'
    fallosRpc = [{ code: 'PGRST301', status: 401, message: 'JWT expired' }]
    await enviar()
    expect(await fila()).toMatchObject({ estado: 'pendiente', ultimoError: MENSAJES_ENTREGA.sesion })
    await enviar()
    expect((await fila()).estado).toBe('enviado')
  })
})

describe('Lo que el servidor no aceptó', () => {
  it('se queda con el motivo de la base; se reenvía, se corrige o se descarta con sus fotos', async () => {
    fallosRpc = [RECHAZO, RECHAZO]
    await encolarEntrega(entrega(), cambio(), [foto('f1')], UID_PRUEBA)
    await descartarEntrega((await fila()).id)
    expect(await db.cola.count()).toBe(1)
    await enviar()
    expect(await fila()).toMatchObject({ estado: 'error', ultimoError: RECHAZO.message, fotoRechazada: false })

    await reenviarEntrega((await fila()).id)
    await motor.esperarInactivo()
    expect((await fila()).estado).toBe('error')

    // Ya vio lo que anotó la otra persona: su corrección lo dice y sí pasa.
    const actual = entrega({ entrega_id: 'e1', estado: 'entregada', entregada_en: '2026-12-21T18:00:00Z' })
    conSenal(false)
    await encolarEntrega(actual, cambio(), await fotosDeEntrega(await fila()), UID_PRUEBA)
    expect(await db.cola.count()).toBe(1)
    fallosRpc = [{ code: '42501', status: 403, message: 'no' }]
    await enviar()
    expect(await fila()).toMatchObject({ estado: 'error', ultimoError: MENSAJES_ENTREGA.permiso, fotoRechazada: false })
    expect(payload(await fila()).p).toMatchObject({ id: 'e1', antes: 'entregada' })

    await descartarEntrega((await fila()).id)
    expect([await db.cola.count(), await db.fotos.count()]).toEqual([0, 0])
  })

  it('sin las fotos, si fueron ellas', async () => {
    fallosFoto = [{ code: 'FOTO_RECHAZADA', status: 415 }]
    await encolarEntrega(entrega(), cambio({ fotos: ['guardada.jpg'] }), [foto('f1')], UID_PRUEBA)
    await enviar()
    expect(await fila()).toMatchObject({ estado: 'error', ultimoError: MENSAJES_ENTREGA.fotoRechazada, fotoRechazada: true })
    await reenviarEntrega((await fila()).id, { sinFotos: true })
    await motor.esperarInactivo()
    expect(recibidas).toMatchObject([{ fotos: ['guardada.jpg'] }])
    expect(await db.fotos.count()).toBe(0)
  })

  it.each([
    ['no puede registrar la entrega', { code: '42501', status: 403, message: 'No puedes registrar entregas de este pedido.' }, null, false],
    ['no puede ni subir a ese pedido', null, { code: '42501', status: 403, message: 'new row violates row-level security policy' }, false],
    ['la base no encuentra la foto', { code: '42501', status: 403, message: 'Una foto no se subió o no es de este pedido.' }, null, true],
  ])('sabe si fueron las fotos: %s', async (_, rpc, subida, fueron) => {
    if (rpc) fallosRpc = [rpc]
    if (subida) fallosFoto = [subida]
    await encolarEntrega(entrega(), cambio(), [foto('f1')], UID_PRUEBA)
    await enviar()
    expect(await fila()).toMatchObject({ estado: 'error', ultimoError: MENSAJES_ENTREGA.permiso, fotoRechazada: fueron })
  })

  it('si la base todavía no tiene la función, se reintenta sin detener a las demás', () => {
    expect(clasificarErrorDeEntrega({ code: 'PGRST202', status: 404 })).toMatchObject({ reintentar: true, soloEsta: true })
    expect(clasificarErrorDeEntrega({ code: '', status: 503 })).toMatchObject({ reintentar: true })
    expect(clasificarErrorDeEntrega(new TypeError('Failed to fetch'))).toMatchObject({ reintentar: true, mensaje: MENSAJES_ENTREGA.sinSenal })
  })
})

it('el transporte sube la foto al bucket del portal, sin metadatos, y llama a la función', async () => {
  const { cliente, comoSupabase } = crearClienteFalso()
  const upload = vi.fn(async () => ({ data: {}, error: null }))
  const de = vi.fn(() => ({ upload }))
  Object.assign(cliente, { storage: { from: de } })
  const transporte = crearTransporteSupabase(() => comoSupabase)
  const { blob } = foto('f1')
  await transporte.subirFoto('a/b/f1.jpg', blob, UID_PRUEBA, 'portal')
  expect(de).toHaveBeenCalledWith('portal')
  expect(upload).toHaveBeenCalledWith('a/b/f1.jpg', blob, { upsert: false, contentType: 'image/jpeg' })
  await transporte.registrarEntrega!({ id: 'x' })
  expect(cliente.rpc).toHaveBeenCalledWith('registrar_entrega', { p: { id: 'x' } })
})

describe('La lista', () => {
  const resuelta = entrega({ entrega_id: 'e9', fecha: '2026-12-17', fecha_efectiva: '2026-12-17', estado: 'entregada' })
  const sincronizar = (cargar: () => Promise<Entrega[]>, persona = UID_PRUEBA) => sincronizarEntregas(CENTRO, persona, crearClienteFalso().comoSupabase, cargar)

  it('guarda solo las que faltan, por persona; sin permiso borra la copia y con otro error la deja', async () => {
    expect((await sincronizar(async () => [resuelta, entrega()])).entregas).toHaveLength(2)
    await sincronizar(async () => [entrega()], OTRA)
    const copia = async () => (await db.entregas.get([CENTRO, UID_PRUEBA]))?.entregas
    expect(await copia()).toEqual([entrega()])
    await expect(sincronizar(() => Promise.reject({ code: 'XX000' }))).rejects.toMatchObject({ code: 'XX000' })
    expect(await copia()).toHaveLength(1)
    await expect(sincronizar(() => Promise.reject({ code: '42501' }))).rejects.toMatchObject({ code: '42501' })
    expect(await copia()).toBeUndefined()
    expect(await db.entregas.count()).toBe(1)
  })

  it('combina lo descargado con lo registrado', () => {
    const base = entrega()
    const envio = (estado: EnvioCola['estado'], cambios: Partial<EnvioCola> = {}): EnvioCola => ({
      id: 'x', tipo: TIPO_ENTREGA, intentos: 0, estado, ultimoError: null, siguienteIntento: null, creadoEn: '2026-12-21T15:00:00.000Z',
      payload: { autorId: UID_PRUEBA, p: { ...cambio(), id: 'x', pedido_id: base.pedido_id, fecha: base.fecha, antes: 'programada', visto_en: null }, fotoIds: [], entrega: base } satisfies PayloadEntrega,
      ...cambios,
    })
    const espera = envio('pendiente')
    expect(combinarEntregas([base], [espera])).toMatchObject([{ estado: 'entregada', lineas: [{ cantidad: 28 }], entregada_en: espera.creadoEn, envio: { id: 'x' } }])
    // Enviada y todavía sin descargar: se ve como quedó, y ya no espera nada.
    const [enviada] = combinarEntregas([base], [envio('enviado')])
    expect(enviada).toMatchObject({ estado: 'entregada' })
    expect(enviada).not.toHaveProperty('envio')
    // Rechazada: como está en la base, con su error.
    const deOtra = entrega({ estado: 'entregada', lineas: LINEAS })
    expect(combinarEntregas([deOtra], [envio('error')])).toMatchObject([{ lineas: LINEAS, envio: { estado: 'error' } }])
    // Ya no viene en la lista.
    expect(combinarEntregas([], [envio('error')])).toMatchObject([{ nombre: 'Cocina Inventada', estado: 'programada', envio: { estado: 'error' } }])
  })

  it('sin señal se ve lo guardado; al enviar vuelve a descargar y no se repite', async () => {
    let enElServidor = [resuelta, entrega()]
    const cargar = vi.fn(async (_c: SupabaseClient, _centro: string) => enElServidor)
    const usar = () => {
      const sesion = { cliente: crearClienteFalso().comoSupabase, sesion: crearSesionFalsa(), persona: null } as unknown as EstadoSesion
      return renderHook(() => useEntregasCentro(CENTRO, cargar), {
        wrapper: ({ children }: { children: ReactNode }) => createElement(SesionContexto, { value: sesion }, children),
      })
    }
    conSenal(true)
    const primera = usar()
    await waitFor(() => expect(primera.result.current.entregas.map((e) => e.estado)).toEqual(['entregada', 'programada']))
    primera.unmount()

    conSenal(false)
    const { result } = usar()
    await waitFor(() => expect(result.current).toMatchObject({ cargando: false, descargadoEn: expect.any(String) }))
    expect(result.current.entregas.map((e) => e.estado)).toEqual(['programada'])
    await act(() => encolarEntrega(entrega(), cambio(), [], UID_PRUEBA))
    await waitFor(() => expect(result.current.entregas).toMatchObject([{ estado: 'entregada', envio: { estado: 'pendiente' } }]))

    enElServidor = [resuelta, entrega({ entrega_id: 'e1', estado: 'entregada', lineas: cambio().lineas })]
    await act(enviar)
    await waitFor(async () => expect((await db.entregas.get([CENTRO, UID_PRUEBA]))?.enviadas).toHaveLength(1), { timeout: 5_000 })
    await waitFor(() => expect(result.current.entregas.map((e) => [e.entrega_id, e.envio])).toEqual([['e9', undefined], ['e1', undefined]]))
  })

  it('si la base la rechaza, vuelve a descargar: se corrige desde lo que anotó la otra persona', async () => {
    let enElServidor = [entrega()]
    const cargar = vi.fn(async (_c: SupabaseClient, _centro: string) => enElServidor)
    const sesion = { cliente: crearClienteFalso().comoSupabase, sesion: crearSesionFalsa(), persona: null } as unknown as EstadoSesion
    conSenal(true)
    const { result } = renderHook(() => useEntregasCentro(CENTRO, cargar), {
      wrapper: ({ children }: { children: ReactNode }) => createElement(SesionContexto, { value: sesion }, children),
    })
    await waitFor(() => expect(result.current.entregas).toHaveLength(1))
    enElServidor = [entrega({ entrega_id: 'e1', estado: 'cancelada', nota_interna: 'De Comercial', actualizado_en: '2026-12-21T18:00:00Z' })]
    fallosRpc = [RECHAZO]
    await act(async () => {
      await encolarEntrega(entrega(), cambio(), [], UID_PRUEBA)
      await enviar()
    })
    await waitFor(() => expect(result.current.entregas).toMatchObject([{ estado: 'cancelada', nota_interna: 'De Comercial', envio: { estado: 'error' } }]), { timeout: 5_000 })
    expect(cargar).toHaveBeenCalledTimes(2)
  })
})

it('la limpieza borra las enviadas hace más de 7 días y nunca las fotos de una sin enviar', async () => {
  await encolarEntrega(entrega(), cambio(), [foto('f1')], UID_PRUEBA)
  await enviar()
  conSenal(false)
  await encolarEntrega(entrega({ fecha: '2026-12-24' }), cambio(), [foto('f2')], UID_PRUEBA)
  await limpiarCapturasViejas(db, Date.now() + 8 * 86_400_000)
  expect((await db.cola.toArray()).map((e) => [e.estado, payload(e).fotoIds])).toEqual([['pendiente', ['f2']]])
  expect(await db.fotos.toCollection().primaryKeys()).toEqual(['f2'])
})

it('al actualizar la base del celular no se pierde nada de lo que esperaba señal', async () => {
  const nombre = 'prueba-entregas-v7'
  const anterior = new Dexie(nombre)
  anterior.version(7).stores({
    cola: 'id, estado, siguienteIntento, creadoEn',
    fotos: 'id, colaId, estado',
    capturas: 'id, estado, centroId, plantillaCodigo, fecha, capturadoEn, enviadaEn',
    avisos: '[centroId+personaId]',
  })
  await anterior.table('cola').put({ id: 'm1', estado: 'pendiente' })
  await anterior.table('fotos').put({ id: 'f1', colaId: 'm1', estado: 'pendiente' })
  await anterior.table('capturas').put({ id: 'x1', estado: 'pendiente' })
  anterior.close()
  const nueva = new BaseMurlotApp(nombre)
  expect([await nueva.cola.count(), await nueva.fotos.count(), await nueva.capturas.count(), await nueva.entregas.count()]).toEqual([1, 1, 1, 0])
  await nueva.delete()
})

describe('Al salir', () => {
  it('se borra lo descargado y lo ya enviado con sus fotos; lo que falta por enviar y lo de otra persona se quedan', async () => {
    const copia = (personaId: string) => ({ centroId: CENTRO, personaId, descargadoEn: '2026-12-20T12:00:00.000Z', enviadas: [], entregas: [entrega()] })
    await db.entregas.bulkPut([copia(UID_PRUEBA), copia(OTRA)])
    await encolarEntrega(entrega({ pedido_id: 'enviado' }), cambio(), [foto('f1')], UID_PRUEBA)
    motor.iniciar()
    await enviar()
    expect((await fila()).estado).toBe('enviado')
    conSenal(false)
    await encolarEntrega(entrega({ pedido_id: 'por-enviar' }), cambio(), [foto('f2')], UID_PRUEBA)
    await encolarEntrega(entrega({ pedido_id: 'rechazado' }), cambio(), [foto('f3')], UID_PRUEBA)
    await db.cola.filter((e) => payload(e).p.pedido_id === 'rechazado').modify({ estado: 'error' })

    await borrarAlSalir(UID_PRUEBA)
    expect((await db.entregas.toArray()).map((c) => c.personaId)).toEqual([OTRA])
    expect((await db.cola.toArray()).map((e) => payload(e).p.pedido_id).sort()).toEqual(['por-enviar', 'rechazado'])
    expect((await db.fotos.toArray()).map((f) => f.id).sort()).toEqual(['f2', 'f3'])

    // Al volver a entrar, lo pendiente sale una sola vez.
    await enviar()
    expect(recibidas.map((p) => p.pedido_id)).toEqual(['enviado', 'por-enviar'])
  })

  it('una descarga que termina después de salir no se guarda', async () => {
    const falso = crearClienteFalso({ sesion: crearSesionFalsa() })
    let seguir = () => {}
    const cargar = () => new Promise<Entrega[]>((listo) => (seguir = () => listo([entrega()])))
    const descarga = sincronizarEntregas(CENTRO, UID_PRUEBA, falso.comoSupabase as SupabaseClient, cargar)
    await waitFor(() => expect(seguir.toString()).toMatch(/listo/))
    await borrarAlSalir(UID_PRUEBA)
    seguir()
    expect((await descarga).entregas).toHaveLength(1)
    expect(await db.entregas.count()).toBe(0)
  })
})
