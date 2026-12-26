/**
 * Cola de envío sin señal (RF-CEN-04, RF-CEN-06, RNF-01): pérdida de señal, reintentos con espera
 * exponencial, respuestas perdidas, recarga a mitad de envío, errores de permiso y fotos.
 * Usa fake-indexeddb (tests/setup.ts) y un transporte falso que imita un servidor idempotente.
 * Todos los datos son INVENTADOS.
 */
import { createElement } from 'react'
import { act, render, renderHook } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import type { SupabaseClient } from '@supabase/supabase-js'
import { LayoutCentros } from '../src/features/centros/LayoutCentros'
import type { BaseDemo } from '../src/lib/demo/baseLocal'
import { statusDeError, textoStatus } from '../src/lib/demo/errores'
import { BucketDemo } from '../src/lib/demo/storageDemo'
import { encolarMovimientoCaja, type MovimientoCajaNuevo } from '../src/lib/offline/cajaChica'
import type { CambioIncidencia, Incidencia } from '../src/lib/dominio/incidencias'
import {
  db,
  TIPO_CAJA_CHICA,
  TIPO_INCIDENCIA,
  TIPO_INCIDENCIA_CAMBIO,
  type CapturaLocal,
  type EnvioCola,
  type EstadoCola,
  type PlantillaGuardada,
} from '../src/lib/offline/db'
import { encolarCambioIncidencia, encolarIncidencia } from '../src/lib/offline/pendientesCentro'
import {
  encolarCaptura,
  dependientesDe,
  descartarBorrador,
  descartarConError,
  guardarBorrador,
  leerBorrador,
  leerCapturaLocal,
  listarPendientes,
  type CapturaNueva,
} from '../src/lib/offline/cola'
import {
  capturaAnterior,
  clasificarError,
  configurarSincronizacion,
  construirPayload,
  crearTransporteSupabase,
  detenerSincronizacion,
  esperaReintento,
  limpiarCapturasViejas,
  MotorSincronizacion,
  reanudarEnvios,
  rutaFoto,
  type MovimientoCajaEnvio,
  type OpcionesMotor,
  type PayloadCaptura,
  type Transporte,
} from '../src/lib/offline/sincronizar'
import { clasificarErrorDeRegistro, ErrorTransporte, MENSAJES_ENVIO, MENSAJES_REGISTRO } from '../src/lib/offline/errores'
import { comprimirFoto, fotoAceptable, guardarFoto, leerFoto, urlLocalFoto } from '../src/lib/offline/fotos'
import { leerEstadoCola, useEstadoCola } from '../src/lib/offline/useEstadoCola'
import { alPausarAcceso } from '../src/lib/supabase/estadoAcceso'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import type { Parvada } from '../src/lib/supabase/tipos'
import { crearClienteFalso } from './apoyo/clienteFalso'

const CENTRO = 'c0000000-0000-4000-8000-0000000000aa'
const PLANTILLA = 'p0000000-0000-4000-8000-000000000002'
const AREA = 'a0000000-0000-4000-8000-000000000001'
const PERSONA = 'd0000000-0000-4000-8000-0000000000ff'

/** Así responde la base cuando la parvada de la captura no existe. */
const SIN_PARVADA = {
  code: '23503',
  status: 409,
  message: 'insert or update on table "capturas" violates foreign key constraint "capturas_parvada_mismo_centro"',
}

/** Servidor falso: guarda por id (idempotente) y lleva la bitácora de llamadas en orden. */
function crearServidorFalso() {
  const capturas = new Map<string, PayloadCaptura>()
  const fotos = new Map<string, Blob>()
  const llamadas: string[] = []
  const control = {
    /** Errores que lanzará la RPC, uno por llamada. */
    fallosRpc: [] as unknown[],
    fallosFoto: [] as unknown[],
    /** Guarda y después «se pierde la respuesta» (la red se cae antes de que llegue). */
    perderRespuesta: 0,
    /** Parvadas dadas de alta. Con esta lista, la RPC rechaza lo de una parvada que no existe, como la base. */
    parvadas: null as Set<string> | null,
  }
  const transporte: Transporte = {
    async subirFoto(ruta, blob) {
      llamadas.push(`foto:${ruta}`)
      const fallo = control.fallosFoto.shift()
      if (fallo) throw fallo
      if (fotos.has(ruta)) return 'ya_existia'
      fotos.set(ruta, blob)
      return 'ok'
    },
    async enviarCaptura(payload) {
      llamadas.push(`rpc:${payload.id}`)
      const fallo = control.fallosRpc.shift()
      if (fallo) throw fallo
      if (control.parvadas && payload.parvada_id && !control.parvadas.has(payload.parvada_id)) throw SIN_PARVADA
      if (payload.datos.tipo === 'separar') control.parvadas?.add(payload.id)
      const resultado = capturas.has(payload.id) ? 'sin_cambios' : 'creada'
      capturas.set(payload.id, structuredClone(payload))
      if (control.perderRespuesta > 0) {
        control.perderRespuesta -= 1
        throw new TypeError('Failed to fetch')
      }
      return { id: payload.id, resultado, conflictos: 0 }
    },
  }
  const rpcs = () => llamadas.filter((l) => l.startsWith('rpc:')).length
  return { transporte, capturas, fotos, llamadas, control, rpcs }
}

function nuevaCaptura(cambios: Partial<CapturaNueva> = {}): CapturaNueva {
  return {
    id: crypto.randomUUID(),
    tareaId: null,
    centroId: CENTRO,
    plantillaId: PLANTILLA,
    plantillaVersion: 1,
    plantillaCodigo: 'R-02',
    fecha: '2026-12-18',
    areaId: AREA,
    parvadaId: null,
    datos: { hembras: 120, machos: 12, huevo_total: 95 },
    camposActualizadosEn: { hembras: '2026-12-18T14:00:00.000Z' },
    fotoIds: [],
    capturadoEn: '2026-12-18T14:00:00.000Z',
    ...cambios,
  }
}

function fotoFalsa(bytes = 2048): Blob {
  return new Blob([new Uint8Array(bytes).fill(7)], { type: 'image/jpeg' })
}

let senal = true
let servidor: ReturnType<typeof crearServidorFalso>
let motor: MotorSincronizacion

function nuevoMotor(opciones: OpcionesMotor = {}): MotorSincronizacion {
  motor = configurarSincronizacion({
    transporte: servidor.transporte,
    enLinea: () => senal,
    azar: () => 0.5, // factor 1.0: esperas exactas de 5 s, 10 s, 20 s…
    usarLocks: false,
    ...opciones,
  })
  return motor
}

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  senal = true
  servidor = crearServidorFalso()
  nuevoMotor()
})

afterEach(async () => {
  await motor.esperarInactivo()
  detenerSincronizacion()
  vi.useRealTimers()
})

const estado = async (id: string) => (await leerCapturaLocal(id))?.estado
/** `vi.waitFor` con más tiempo que su segundo por omisión: en una computadora ocupada no alcanza. */
const esperarA = (revisar: () => void | Promise<void>) => vi.waitFor(revisar, { timeout: 5_000 })

describe('Cola sin señal', () => {
  it('volver a abrir algo ya enviado conserva la hora en que llegó', async () => {
    const c = nuevaCaptura()
    await encolarCaptura(c)
    await esperarA(async () => expect(await estado(c.id)).toBe('enviada'))
    const enviadaEn = (await leerCapturaLocal(c.id))?.enviadaEn
    expect(enviadaEn).toBeTruthy()
    senal = false
    await guardarBorrador(c)
    expect(await leerCapturaLocal(c.id)).toMatchObject({ estado: 'borrador', enviadaEn })
    await encolarCaptura({ ...c, datos: { hembras: 119 } })
    expect(await leerCapturaLocal(c.id)).toMatchObject({ estado: 'pendiente', enviadaEn })
  })

  it('sin señal se guarda en el celular y el conteo sube; al volver la señal se envía y baja', async () => {
    senal = false
    motor.iniciar()
    const a = nuevaCaptura()
    const b = nuevaCaptura({ capturadoEn: '2026-12-18T14:05:00.000Z' })
    await encolarCaptura(a)
    await encolarCaptura(b)
    await motor.esperarInactivo()

    expect(await leerEstadoCola()).toMatchObject({ porEnviar: 2, conError: 0, enviando: false })
    expect((await listarPendientes()).map((c) => c.id)).toEqual([a.id, b.id])
    expect(servidor.rpcs()).toBe(0)

    // Vuelve la señal: el navegador avisa con el evento «online».
    senal = true
    window.dispatchEvent(new Event('online'))
    await esperarA(async () => expect((await leerEstadoCola()).porEnviar).toBe(0))
    await motor.esperarInactivo()

    expect(servidor.capturas.size).toBe(2)
    expect(await estado(a.id)).toBe('enviada')
    const enviada = await leerCapturaLocal(a.id)
    expect(enviada?.resultado).toEqual({ id: a.id, resultado: 'creada', conflictos: 0 })
    expect(enviada?.enviadaEn).toBeTruthy()
    expect(servidor.capturas.get(a.id)).toMatchObject({ id: a.id, centro_id: CENTRO, plantilla_codigo: 'R-02', area_id: AREA })
  })

  it('un borrador no se envía; al encolarlo sí, y descartarlo solo borra borradores', async () => {
    const c = nuevaCaptura()
    await guardarBorrador(c)
    await motor.intentar()
    expect(servidor.rpcs()).toBe(0)
    expect((await leerBorrador(c.id))?.estado).toBe('borrador')
    expect((await leerEstadoCola()).porEnviar).toBe(0)

    await encolarCaptura(c)
    await motor.esperarInactivo()
    expect(await estado(c.id)).toBe('enviada')
    expect(await leerBorrador(c.id)).toBeUndefined()
    // Una captura enviada no se descarta como borrador.
    await descartarBorrador(c.id)
    expect(await leerCapturaLocal(c.id)).toBeDefined()

    const otro = nuevaCaptura()
    const fotoId = await guardarFoto(fotoFalsa(), { centroId: CENTRO, tomadaEn: '2026-12-18T14:00:00.000Z', tomadaPor: PERSONA, campoId: 'foto' })
    await guardarBorrador({ ...otro, fotoIds: [fotoId] })
    await descartarBorrador(otro.id)
    expect(await leerCapturaLocal(otro.id)).toBeUndefined()
    expect(await leerFoto(fotoId)).toBeUndefined()
  })

  it('error 5xx: reintenta solo con espera creciente (5 s, 10 s, 20 s)', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
    vi.setSystemTime(new Date('2026-12-18T15:00:00.000Z'))
    servidor.control.fallosRpc.push({ status: 503, message: 'Service Unavailable' }, { status: 502 }, { status: 500, code: '' })
    motor.iniciar()
    const c = nuevaCaptura()
    await encolarCaptura(c)
    await motor.esperarInactivo()

    const esperas: number[] = []
    const anotarEspera = async () => {
      const guardada = await leerCapturaLocal(c.id)
      expect(guardada?.estado).toBe('pendiente')
      expect(guardada?.ultimoError).toMatch(/servidor/i)
      esperas.push(Date.parse(guardada!.siguienteIntento!) - Date.now())
    }

    expect(servidor.rpcs()).toBe(1)
    await anotarEspera()

    for (const [i, espera] of [5_000, 10_000].entries()) {
      await vi.advanceTimersByTimeAsync(espera - 1)
      await motor.esperarInactivo()
      expect(servidor.rpcs()).toBe(i + 1) // todavía no
      await vi.advanceTimersByTimeAsync(1)
      await motor.esperarInactivo()
      expect(servidor.rpcs()).toBe(i + 2)
      await anotarEspera()
    }
    expect(esperas).toEqual([5_000, 10_000, 20_000])

    await vi.advanceTimersByTimeAsync(20_000)
    await motor.esperarInactivo()
    expect(servidor.rpcs()).toBe(4)
    expect(await estado(c.id)).toBe('enviada')
    expect((await leerCapturaLocal(c.id))?.intentos).toBe(4)
  })

  it('la espera tiene tope de ~5 min y algo de azar', () => {
    expect(esperaReintento(1, () => 0.5)).toBe(5_000)
    expect(esperaReintento(4, () => 0.5)).toBe(40_000)
    expect(esperaReintento(30, () => 0.5)).toBe(300_000)
    expect(esperaReintento(30, () => 0)).toBe(240_000)
    expect(esperaReintento(30, () => 0.999999)).toBeLessThanOrEqual(360_000)
  })

  it('respuesta perdida después de que el servidor guardó: al reintentar no hay duplicado', async () => {
    servidor.control.perderRespuesta = 1
    const c = nuevaCaptura()
    await encolarCaptura(c)
    await motor.esperarInactivo()

    expect(servidor.capturas.size).toBe(1)
    expect(await estado(c.id)).toBe('pendiente')
    expect((await leerCapturaLocal(c.id))?.ultimoError).toMatch(/señal/)

    await motor.alVolverSenal()
    await motor.esperarInactivo()
    expect(servidor.rpcs()).toBe(2)
    expect(servidor.capturas.size).toBe(1)
    expect(await estado(c.id)).toBe('enviada')
    expect((await leerCapturaLocal(c.id))?.resultado?.resultado).toBe('sin_cambios')
  })

  it('recarga a mitad de envío: lo que quedó «enviando» vuelve a pendiente y se envía', async () => {
    const c = nuevaCaptura()
    // Así queda en el celular si la app se cerró mientras enviaba.
    await db.capturas.put({ ...c, estado: 'enviando', intentos: 0, ultimoIntento: '2026-12-18T14:01:00.000Z', revision: 1 })

    // Sin señal: no se envía, pero deja de verse como «enviando».
    senal = false
    const sinSenal = nuevoMotor()
    sinSenal.iniciar()
    await sinSenal.esperarInactivo()
    expect(await estado(c.id)).toBe('pendiente')
    expect((await leerEstadoCola()).enviando).toBe(false)

    // Con señal, un motor nuevo (otra apertura de la app) la manda.
    senal = true
    await db.capturas.update(c.id, { estado: 'enviando' })
    const recargado = nuevoMotor()
    recargado.iniciar()
    await recargado.esperarInactivo()
    expect(await estado(c.id)).toBe('enviada')
    expect(servidor.capturas.size).toBe(1)
  })

  it('doble encolado del mismo id no duplica ni reenvía', async () => {
    const c = nuevaCaptura()
    await Promise.all([encolarCaptura(c), encolarCaptura({ ...c })])
    await motor.esperarInactivo()
    expect(await db.capturas.count()).toBe(1)
    expect(servidor.capturas.size).toBe(1)
    expect(servidor.rpcs()).toBe(1)

    // Encolar otra vez lo mismo ya enviado no hace nada.
    await encolarCaptura({ ...c })
    await motor.esperarInactivo()
    expect(servidor.rpcs()).toBe(1)
    expect(await estado(c.id)).toBe('enviada')

    // Una edición (mismo id, datos nuevos) sí se reenvía y el servidor la recibe con el mismo id.
    await encolarCaptura({ ...c, datos: { ...c.datos, hembras: 119 }, camposActualizadosEn: { hembras: '2026-12-18T16:00:00.000Z' } })
    await motor.esperarInactivo()
    expect(servidor.rpcs()).toBe(2)
    expect(servidor.capturas.size).toBe(1)
    expect(servidor.capturas.get(c.id)?.datos.hembras).toBe(119)
  })

  it('si se edita mientras se envía, la versión nueva se manda en la siguiente vuelta', async () => {
    const c = nuevaCaptura()
    let soltar: () => void = () => undefined
    const lento: Transporte = {
      subirFoto: servidor.transporte.subirFoto,
      async enviarCaptura(payload) {
        if (servidor.rpcs() === 0) await new Promise<void>((r) => (soltar = r))
        return servidor.transporte.enviarCaptura(payload)
      },
    }
    nuevoMotor({ transporte: lento })
    await encolarCaptura(c)
    await esperarA(async () => expect(await estado(c.id)).toBe('enviando'))
    await encolarCaptura({ ...c, datos: { ...c.datos, machos: 11 } })
    soltar()
    await motor.esperarInactivo()
    expect(await estado(c.id)).toBe('enviada')
    expect(servidor.capturas.get(c.id)?.datos.machos).toBe(11)
    expect(servidor.capturas.size).toBe(1)
  })

  it('error 42501 queda en «error» sin reintento automático; Reintentar lo vuelve a intentar', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
    servidor.control.fallosRpc.push({ code: '42501', message: 'permission denied for function enviar_captura' })
    motor.iniciar()
    const c = nuevaCaptura()
    await encolarCaptura(c)
    await motor.esperarInactivo()

    const conError = await leerCapturaLocal(c.id)
    expect(conError?.estado).toBe('error')
    expect(conError?.ultimoError).toMatch(/No tienes permiso/)
    expect(conError?.siguienteIntento).toBeUndefined()
    expect(await leerEstadoCola()).toMatchObject({ porEnviar: 1, conError: 1 })

    // Pasan 10 minutos (intervalo de cada minuto incluido): no se reintenta solo.
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    await motor.esperarInactivo()
    expect(servidor.rpcs()).toBe(1)
    expect(await estado(c.id)).toBe('error')

    await motor.reintentarAhora()
    expect(servidor.rpcs()).toBe(2)
    expect(await estado(c.id)).toBe('enviada')
    expect(await leerEstadoCola()).toMatchObject({ porEnviar: 0, conError: 0 })
  })

  it('una captura que falla siempre no detiene a las demás', async () => {
    const mala = nuevaCaptura({ capturadoEn: '2026-12-18T13:00:00.000Z' })
    const buena = nuevaCaptura({ capturadoEn: '2026-12-18T14:00:00.000Z' })
    const transporte: Transporte = {
      subirFoto: servidor.transporte.subirFoto,
      enviarCaptura: async (p) => {
        if (p.id === mala.id) throw { status: 500 }
        return servidor.transporte.enviarCaptura(p)
      },
    }
    let reloj = Date.parse('2026-12-18T15:00:00.000Z')
    nuevoMotor({ transporte, ahora: () => reloj })
    await encolarCaptura(mala)
    await motor.esperarInactivo()
    await encolarCaptura(buena)
    await motor.esperarInactivo()
    // La mala falló y puso a esperar la cola; al pasar la espera, la buena (menos intentos) va primero.
    reloj += 6_000
    await motor.intentar()
    expect(await estado(buena.id)).toBe('enviada')
    expect(await estado(mala.id)).toBe('pendiente')
  })

  it('fotos: se suben antes que la captura, una ya existente cuenta como ok y luego se libera el blob', async () => {
    const meta = { centroId: CENTRO, tomadaEn: '2026-12-18T14:00:00.000Z', tomadaPor: PERSONA, campoId: 'foto_caseta' }
    const f1 = await guardarFoto(fotoFalsa(), meta)
    const f2 = await guardarFoto(fotoFalsa(), meta)
    const c = nuevaCaptura({ fotoIds: [f1, f2] })
    // La segunda ya estaba en Storage (un intento anterior la subió y se perdió la respuesta).
    servidor.fotos.set(rutaFoto(CENTRO, c.fecha, f2), fotoFalsa())

    await encolarCaptura(c)
    await motor.esperarInactivo()

    const r1 = `${CENTRO}/2026-12/${f1}.jpg`
    const r2 = `${CENTRO}/2026-12/${f2}.jpg`
    expect(servidor.llamadas).toEqual([`foto:${r1}`, `foto:${r2}`, `rpc:${c.id}`])
    expect(servidor.capturas.get(c.id)?.fotos).toEqual([r1, r2])
    expect(servidor.capturas.get(c.id)?.fotos_meta[0]).toEqual({ ruta: r1, campo_id: 'foto_caseta', tomada_en: meta.tomadaEn })
    expect(await estado(c.id)).toBe('enviada')
    const subida = await leerFoto(f1)
    expect(subida).toMatchObject({ estado: 'subida', ruta: r1, blob: null, colaId: c.id })
    expect(await urlLocalFoto(f1)).toBeNull()
  })

  it('si una foto no sube, la captura no se envía y la foto se reintenta en la misma ruta', async () => {
    const f1 = await guardarFoto(fotoFalsa(), { centroId: CENTRO, tomadaEn: '2026-12-18T14:00:00.000Z', tomadaPor: PERSONA, campoId: 'foto' })
    const c = nuevaCaptura({ fotoIds: [f1] })
    servidor.control.fallosFoto.push(new TypeError('Failed to fetch'))
    await encolarCaptura(c)
    await motor.esperarInactivo()
    expect(servidor.rpcs()).toBe(0)
    expect(await estado(c.id)).toBe('pendiente')
    expect((await leerFoto(f1))?.blob).not.toBeNull()

    await motor.alVolverSenal()
    await motor.esperarInactivo()
    const ruta = `${CENTRO}/2026-12/${f1}.jpg`
    expect(servidor.llamadas).toEqual([`foto:${ruta}`, `foto:${ruta}`, `rpc:${c.id}`])
    expect(await estado(c.id)).toBe('enviada')
  })

  it('si falta la foto en el celular, queda en «error» con un mensaje claro', async () => {
    const c = nuevaCaptura({ fotoIds: ['no-existe'] })
    await encolarCaptura(c)
    await motor.esperarInactivo()
    expect(await estado(c.id)).toBe('error')
    expect((await leerCapturaLocal(c.id))?.ultimoError).toMatch(/foto/)
    expect(servidor.rpcs()).toBe(0)
  })

  it('200 fotos pendientes no rompen la cola (RNF-01)', async () => {
    senal = false
    const meta = { centroId: CENTRO, tomadaEn: '2026-12-18T14:00:00.000Z', tomadaPor: PERSONA, campoId: 'foto' }
    for (let i = 0; i < 50; i += 1) {
      const fotoIds: string[] = []
      for (let j = 0; j < 4; j += 1) fotoIds.push(await guardarFoto(fotoFalsa(4096), meta))
      await encolarCaptura(nuevaCaptura({ fotoIds, capturadoEn: `2026-12-18T14:${String(i).padStart(2, '0')}:00.000Z` }))
    }
    await motor.esperarInactivo()
    expect(await db.fotos.count()).toBe(200)
    expect((await leerEstadoCola()).porEnviar).toBe(50)

    senal = true
    await motor.alVolverSenal()
    await motor.esperarInactivo()
    expect(servidor.fotos.size).toBe(200)
    expect(servidor.capturas.size).toBe(50)
    expect((await leerEstadoCola()).porEnviar).toBe(0)
    expect(await db.fotos.filter((f) => f.blob !== null).count()).toBe(0)
  })

  it('un solo envío a la vez: si otra pestaña tiene la marca vigente, espera a que caduque', async () => {
    let reloj = Date.parse('2026-12-18T15:00:00.000Z')
    nuevoMotor({ ahora: () => reloj })
    await db.candados.put({ nombre: 'murlotapp-envio-capturas', dueno: 'otra-pestana', caduca: reloj + 60_000 })
    const c = nuevaCaptura()
    await encolarCaptura(c)
    await motor.esperarInactivo()
    expect(servidor.rpcs()).toBe(0)
    expect(await estado(c.id)).toBe('pendiente')

    // La otra pestaña se cerró sin soltar la marca: al caducar, esta envía.
    reloj += 61_000
    await motor.intentar()
    expect(await estado(c.id)).toBe('enviada')
    expect(await db.candados.count()).toBe(0)
  })

  it('con navigator.locks, una sola pestaña envía', async () => {
    const tomados = new Set<string>()
    const locks = {
      async request(nombre: string, _op: unknown, fn: (l: unknown) => Promise<unknown>) {
        if (tomados.has(nombre)) return fn(null)
        tomados.add(nombre)
        try {
          return await fn({ name: nombre })
        } finally {
          tomados.delete(nombre)
        }
      },
    }
    Object.defineProperty(navigator, 'locks', { value: locks, configurable: true })
    try {
      nuevoMotor({ usarLocks: true })
      tomados.add('murlotapp-envio-capturas') // otra pestaña
      const c = nuevaCaptura()
      await encolarCaptura(c)
      await motor.esperarInactivo()
      expect(servidor.rpcs()).toBe(0)
      tomados.clear()
      await motor.intentar()
      expect(await estado(c.id)).toBe('enviada')
    } finally {
      Reflect.deleteProperty(navigator, 'locks')
    }
  })
})

describe('Lo de una parvada nueva espera al movimiento que la creó', () => {
  const ORIGEN = 'e0000000-0000-4000-8000-000000000001'
  const OTRA = 'e0000000-0000-4000-8000-000000000002'
  let minuto = 0

  beforeEach(() => {
    minuto = 0
    servidor.control.parvadas = new Set([ORIGEN, OTRA])
  })

  /** Cada captura es un minuto más nueva que la anterior. */
  const de = (codigo: string, parvadaId: string, datos: Record<string, unknown> = {}) =>
    nuevaCaptura({
      plantillaCodigo: codigo,
      parvadaId,
      datos: { parvada: parvadaId, ...datos },
      capturadoEn: new Date(Date.UTC(2026, 11, 18, 14, minuto++)).toISOString(),
    })
  const separar = (parvadaId: string) => de('R-07', parvadaId, { tipo: 'separar', hembras: 60, machos: 5 })
  const bitacora = (parvadaId: string) => de('R-01', parvadaId, { mortalidad_hembras: 1 })
  const encolarTodas = async (...capturas: CapturaNueva[]) => {
    senal = false
    for (const c of capturas) await encolarCaptura(c)
    await motor.esperarInactivo()
    senal = true
  }

  it('la separación falla una vez con 503: la bitácora no se le adelanta y al volver la señal salen en orden', async () => {
    const s = separar(ORIGEN)
    const b = bitacora(s.id)
    await encolarTodas(s, b)
    servidor.control.fallosRpc.push({ status: 503 })
    await motor.intentar()
    expect(servidor.llamadas).toEqual([`rpc:${s.id}`])

    await motor.alVolverSenal()
    expect(servidor.llamadas).toEqual([s.id, s.id, b.id].map((id) => `rpc:${id}`))
    expect(await estado(s.id)).toBe('enviada')
    expect(await estado(b.id)).toBe('enviada')
  })

  it.each(['error', 'borrador'] as const)('con la separación en %s, lo suyo sigue pendiente sin gastar intentos y lo de otra parvada sí sale', async (como) => {
    const s = separar(ORIGEN)
    const b = bitacora(s.id)
    const junta = de('R-07', OTRA, { tipo: 'juntar', parvada_destino: s.id })
    const vacuna = de('R-05', OTRA)
    await encolarTodas(s, b, junta, vacuna)
    if (como === 'borrador') await guardarBorrador(s)
    else servidor.control.fallosRpc.push({ code: '22023', message: 'Dato inventado.' })
    await motor.intentar()

    expect(await estado(s.id)).toBe(como)
    for (const c of [b, junta]) expect(await leerCapturaLocal(c.id)).toMatchObject({ estado: 'pendiente', intentos: 0 })
    expect(await estado(vacuna.id)).toBe('enviada')

    // Al corregirla sale todo, sin que nadie reintente lo demás.
    await encolarCaptura({ ...s, datos: { ...s.datos, hembras: 50 } })
    await motor.esperarInactivo()
    for (const c of [s, b, junta]) expect(await estado(c.id)).toBe('enviada')
  })

  it('con la separación en error y una bitácora esperando, el motor no se queda intentando', async () => {
    const s = separar(ORIGEN)
    const b = bitacora(s.id)
    await encolarTodas(s, b)
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
    servidor.control.fallosRpc.push({ code: '22023' })
    motor.iniciar()
    await motor.esperarInactivo()
    expect(await estado(s.id)).toBe('error')
    const envios = servidor.rpcs()

    const intentos = vi.spyOn(motor, 'intentar')
    await vi.advanceTimersByTimeAsync(10_000)
    await motor.esperarInactivo()
    expect(intentos).not.toHaveBeenCalled()
    expect(servidor.rpcs()).toBe(envios)
    expect(await estado(b.id)).toBe('pendiente')
  })

  it('si el servidor rechaza anular una separación ya enviada, la bitácora de la parvada nueva sale y no se borra al descartar la anulación', async () => {
    const s = separar(ORIGEN)
    await encolarCaptura(s)
    await motor.esperarInactivo()
    const b = bitacora(s.id)
    await encolarTodas({ ...s, datos: { ...s.datos, anulado: true } }, b)
    servidor.control.fallosRpc.push({ code: '22023' })
    await motor.intentar()
    expect(await estado(s.id)).toBe('error')
    expect(await estado(b.id)).toBe('enviada')

    const otra = bitacora(s.id)
    await encolarTodas(otra)
    expect(await dependientesDe(s.id)).toEqual([])
    await descartarConError(s.id)
    expect(await leerCapturaLocal(s.id)).toBeUndefined()
    expect(await estado(otra.id)).toBe('pendiente')
  })

  it('las anulaciones salen en el orden en que se hicieron, aunque la primera falle una vez por señal', async () => {
    const s = separar(ORIGEN)
    const m = de('R-07', s.id, { tipo: 'descarte', hembras: 5 })
    await encolarTodas(s, m)
    await motor.intentar()
    const anular = (c: CapturaNueva) => ({ ...de('R-07', c.parvadaId!), id: c.id, datos: { anulado: true, motivo_anulacion: 'Prueba' } })
    await encolarTodas(anular(m), anular(s))
    servidor.llamadas.length = 0
    servidor.control.fallosRpc.push({ status: 503 })
    await motor.intentar()
    await motor.alVolverSenal()
    expect(servidor.llamadas).toEqual([m.id, m.id, s.id].map((id) => `rpc:${id}`))

    // Si la primera se rechaza, la segunda ya no la espera.
    await encolarTodas({ ...anular(m), datos: { anulado: true, motivo_anulacion: 'Otro' } }, { ...anular(s), datos: { anulado: true, motivo_anulacion: 'Otro' } })
    servidor.control.fallosRpc.push({ code: '22023', message: 'Dato inventado.' })
    await motor.intentar()
    expect([await estado(m.id), await estado(s.id)]).toEqual(['error', 'enviada'])
  })

  it('una separación ya enviada que se corrige no detiene lo de la parvada nueva', async () => {
    const s = separar(ORIGEN)
    await encolarCaptura(s)
    await motor.esperarInactivo()
    const b = bitacora(s.id)
    await encolarTodas({ ...s, datos: { ...s.datos, hembras: 50 } }, b)
    servidor.control.fallosRpc.push({ code: '22023' })
    await motor.intentar()
    expect(await estado(b.id)).toBe('enviada')
  })

  it('separar, volver a separar de la nueva y juntar: salen en orden', async () => {
    const s1 = separar(ORIGEN)
    const s2 = separar(s1.id)
    const junta = de('R-07', s2.id, { tipo: 'juntar', parvada_destino: OTRA })
    // El reloj del celular se corrigió entre una y otra: la hora no dice cuál va primero.
    await encolarTodas(
      { ...s1, capturadoEn: '2026-12-18T16:00:00.000Z' },
      { ...s2, capturadoEn: '2026-12-18T15:00:00.000Z' },
      junta,
    )
    await motor.intentar()
    expect(servidor.llamadas).toEqual([s1.id, s2.id, junta.id].map((id) => `rpc:${id}`))
    for (const c of [s1, s2, junta]) expect(await estado(c.id)).toBe('enviada')
  })

  it.each(['error', 'borrador'] as const)('al descartar una separación en %s se borra también lo que depende de ella, en cadena y con sus fotos', async (como) => {
    const s1 = separar(ORIGEN)
    const s2 = separar(s1.id)
    const fotoId = await guardarFoto(fotoFalsa(), { centroId: CENTRO, tomadaEn: '2026-12-18T14:00:00.000Z', tomadaPor: PERSONA, campoId: 'foto' })
    const deLaSegunda = { ...bitacora(s2.id), fotoIds: [fotoId] }
    const ajena = bitacora(ORIGEN)
    await encolarTodas(s1, s2, deLaSegunda, ajena)
    await db.capturas.update(s1.id, { estado: como })

    expect((await dependientesDe(s1.id)).map((c) => c.id).sort()).toEqual([s2.id, deLaSegunda.id].sort())
    await (como === 'error' ? descartarConError : descartarBorrador)(s1.id)
    expect((await db.capturas.toArray()).map((c) => c.id)).toEqual([ajena.id])
    expect(await leerFoto(fotoId)).toBeUndefined()
  })

  describe('se perdió la respuesta de la separación y el catálogo ya trae la parvada nueva', () => {
    const B = 'd0000000-0000-4000-8000-0000000000bb'
    const laParvada = (id: string): Parvada => ({
      id, centro_id: CENTRO, area_id: AREA, linea_id: null, codigo: 'PRUEBA-NUEVA', lote_origen: null, fecha_nacimiento: '2026-08-01',
      hembras_iniciales: 60, machos_iniciales: 5, etapa: 'crecimiento', destino: 'propia', activa: true,
    })
    let sesionDe = PERSONA

    /** A separa y se pierde la respuesta; entra B, su celular descarga el catálogo y captura la bitácora. */
    async function separarYPerder() {
      sesionDe = PERSONA
      nuevoMotor({ transporte: { ...servidor.transporte, usuarioActual: async () => sesionDe } })
      const s = { ...separar(ORIGEN), autorId: PERSONA }
      await encolarTodas(s)
      servidor.control.perderRespuesta = 1
      await motor.intentar()
      expect(await leerCapturaLocal(s.id)).toMatchObject({ estado: 'pendiente' })
      expect(servidor.control.parvadas?.has(s.id)).toBe(true)
      sesionDe = B
      await db.parvadas.put(laParvada(s.id))
      const b = { ...bitacora(s.id), autorId: B }
      await encolarTodas(b)
      return { s, b }
    }

    it('la bitácora de otra persona sale sin esperar a que regrese quien separó', async () => {
      const { s, b } = await separarYPerder()
      await motor.alVolverSenal()
      expect(await estado(b.id)).toBe('enviada')
      expect(await estado(s.id)).toBe('pendiente')
    })

    it('descartar la separación no se lleva las capturas de una parvada que sí existe', async () => {
      const { s, b } = await separarYPerder()
      sesionDe = PERSONA
      servidor.control.fallosRpc.push({ code: '42501' })
      await motor.alVolverSenal()
      expect(await estado(s.id)).toBe('error')
      expect(await dependientesDe(s.id)).toEqual([])
      await descartarConError(s.id)
      expect(await leerCapturaLocal(s.id)).toBeUndefined()
      expect(await estado(b.id)).toBe('pendiente')
    })
  })

  it('el rechazo por una parvada que no existe lo dice; otras referencias siguen hablando de la rutina', () => {
    const tarea = { code: '23503', message: 'insert or update on table "tareas_rutina" violates foreign key constraint "tareas_rutina_parvada_mismo_centro"' }
    for (const error of [SIN_PARVADA, tarea]) {
      expect(clasificarError(error)).toEqual({ reintentar: false, mensaje: 'Esta parvada todavía no está en el servidor.' })
    }
    expect(clasificarError({ code: '23503', message: 'La tarea de esta captura no existe.' }).mensaje).toBe(MENSAJES_ENVIO.rutinaNoExiste)
  })
})

describe('Celular compartido: cada quien envía lo suyo', () => {
  const A = 'd0000000-0000-4000-8000-00000000000a'
  const B = 'd0000000-0000-4000-8000-00000000000b'
  let sesionDe: string | null = A

  function motorConSesion() {
    return nuevoMotor({ transporte: { ...servidor.transporte, usuarioActual: async () => sesionDe } })
  }

  it('lo de A no se envía con la sesión de B; se envía cuando A vuelve a entrar', async () => {
    senal = false
    sesionDe = A
    const m = motorConSesion()
    const deA = nuevaCaptura({ autorId: A })
    await encolarCaptura(deA)
    await m.esperarInactivo()

    // A sale y entra B en el mismo celular; vuelve la señal.
    sesionDe = B
    senal = true
    const deB = nuevaCaptura({ autorId: B, capturadoEn: '2026-12-18T15:00:00.000Z' })
    await encolarCaptura(deB)
    await m.alVolverSenal()
    await m.esperarInactivo()
    expect(servidor.llamadas).toEqual([`rpc:${deB.id}`])
    expect(await estado(deA.id)).toBe('pendiente')
    expect(await estado(deB.id)).toBe('enviada')
    expect(await leerEstadoCola(db, B)).toMatchObject({ porEnviar: 0, deOtraPersona: 1 })

    // Reintentar de B tampoco toca lo de A.
    await m.reintentarAhora()
    expect(servidor.rpcs()).toBe(1)

    // A vuelve a entrar: se envía lo suyo.
    sesionDe = A
    await m.intentar()
    await m.esperarInactivo()
    expect(await estado(deA.id)).toBe('enviada')
    expect(servidor.rpcs()).toBe(2)
  })

  it('sin sesión (después de salir) no se envía nada ni pasa a «error»', async () => {
    sesionDe = null
    const m = motorConSesion()
    const c = nuevaCaptura({ autorId: A })
    await encolarCaptura(c)
    await m.alVolverSenal()
    await m.esperarInactivo()
    expect(servidor.rpcs()).toBe(0)
    const local = await leerCapturaLocal(c.id)
    expect(local?.estado).toBe('pendiente')
    expect(local?.ultimoError).toBeUndefined()

    sesionDe = A
    await m.intentar()
    await m.esperarInactivo()
    expect(await estado(c.id)).toBe('enviada')
  })

  it('el transporte real pregunta a supabase-js de quién es la sesión', async () => {
    const conSesion = crearTransporteSupabase(
      () => ({ auth: { getSession: async () => ({ data: { session: { user: { id: A } } }, error: null }) } }) as unknown as SupabaseClient,
    )
    expect(await conSesion.usuarioActual?.()).toBe(A)
    const sinSesion = crearTransporteSupabase(
      () => ({ auth: { getSession: async () => ({ data: { session: null }, error: null }) } }) as unknown as SupabaseClient,
    )
    expect(await sinSesion.usuarioActual?.()).toBeNull()
    expect(await crearTransporteSupabase(() => null).usuarioActual?.()).toBeNull()
  })
})

describe('Celular compartido: la persona y su cuenta se revisan antes de cada foto y envío', () => {
  const PERSONA_A = 'd0000000-0000-4000-8000-00000000000a'
  const PERSONA_B = 'd0000000-0000-4000-8000-00000000000b'
  const meta = { centroId: CENTRO, tomadaEn: '2026-12-18T14:00:00.000Z', campoId: 'foto' }

  /** Quién tiene la sesión y qué dice la base de su cuenta. */
  let sesion: { uid: string | null; estado: string | null; errorEstado: unknown }
  /** Ganchos para cambiar de persona a la mitad, y lo que llegó en cada envío. */
  let ganchos: {
    alLlegar?: () => Promise<void>
    alSubirFoto?: () => void | Promise<void>
    alEnviar?: () => void | Promise<void>
    alLeerEstado?: () => void
    /** Cambia lo que contesta el celular al preguntar de quién es la sesión. */
    leerPersona?: () => Promise<string | null>
    /** Cambia la consulta del estado (por ejemplo, una que nunca contesta). */
    leerEstado?: () => Promise<never>
  }
  let recibido: { fotos: (string | null | undefined)[]; caja: MovimientoCajaEnvio[]; por: Map<string, string | null>; lecturas: number }

  beforeEach(() => {
    sesion = { uid: PERSONA_A, estado: 'activa', errorEstado: null }
    ganchos = {}
    recibido = { fotos: [], caja: [], por: new Map(), lecturas: 0 }
    conSesion()
  })

  const conSesion = (opciones: OpcionesMotor = {}) => nuevoMotor({ transporte: transporteConSesion(), ...opciones })

  function transporteConSesion(): Transporte {
    return {
      async subirFoto(ruta, blob, autorId) {
        recibido.fotos.push(autorId)
        await ganchos.alLlegar?.()
        const r = await servidor.transporte.subirFoto(ruta, blob)
        await ganchos.alSubirFoto?.()
        return r
      },
      async enviarCaptura(payload) {
        recibido.por.set(payload.id, sesion.uid)
        await ganchos.alLlegar?.()
        const r = await servidor.transporte.enviarCaptura(payload)
        await ganchos.alEnviar?.()
        return r
      },
      async registrarCaja(movimiento) {
        servidor.llamadas.push(`caja:${movimiento.id}`)
        await ganchos.alLlegar?.()
        await ganchos.alEnviar?.()
        recibido.caja.push(movimiento)
      },
      usuarioActual: async () => (ganchos.leerPersona ? ganchos.leerPersona() : sesion.uid),
      async estadoAcceso() {
        recibido.lecturas += 1
        if (ganchos.leerEstado) return ganchos.leerEstado()
        ganchos.alLeerEstado?.()
        if (sesion.errorEstado) throw sesion.errorEstado
        if (sesion.estado === null) return null
        return { estado: sesion.estado, contrasena_vence_en: null, contrasena_vencida: false, segundo_paso: 'no_requerido' }
      },
    }
  }

  const sinFoto = (id: string, autorId: string | null) => nuevaCaptura({ id, autorId })
  const conFoto = async (id: string, autorId: string) =>
    nuevaCaptura({ id, autorId, capturadoEn: '2026-12-18T13:00:00.000Z', fotoIds: [await guardarFoto(fotoFalsa(), { ...meta, tomadaPor: autorId })] })
  const caja = async (id: string, autorId: string | null): Promise<MovimientoCajaNuevo> => ({
    id, centroId: CENTRO, fecha: '2026-12-18', concepto: 'Escobas (inventado)', categoria: 'limpieza', tipo: 'gasto', monto: 1, autorId,
    fotoId: await guardarFoto(fotoFalsa(), { ...meta, tomadaPor: autorId ?? PERSONA_A }),
  })
  const nuncaContesta = () => new Promise<never>(() => undefined)
  /** Encola sin que salga todavía: la vuelta empieza cuando la prueba la pide. */
  async function encolar(...cosas: (CapturaNueva | MovimientoCajaNuevo)[]) {
    senal = false
    for (const c of cosas) await ('monto' in c ? encolarMovimientoCaja(c) : encolarCaptura(c))
    await motor.esperarInactivo()
    senal = true
  }

  it('si la persona cambia entre la foto y el envío, la captura queda pendiente y no sale a nombre de otra', async () => {
    ganchos.alSubirFoto = () => { sesion.uid = PERSONA_B }
    await encolar(await conFoto('de-a', PERSONA_A), sinFoto('de-b', PERSONA_B))
    await motor.intentar()
    expect(servidor.llamadas.filter((l) => l.startsWith('rpc:'))).toEqual(['rpc:de-b'])
    const deA = await leerCapturaLocal('de-a')
    expect(deA).toMatchObject({ estado: 'pendiente', intentos: 0 })
    expect(deA?.siguienteIntento).toBeUndefined()

    // A vuelve a entrar: sale con la foto que ya había subido.
    ganchos = {}
    sesion.uid = PERSONA_A
    await motor.intentar()
    expect(await estado('de-a')).toBe('enviada')
    expect(servidor.fotos.size).toBe(1)
  })

  it('si la persona cambia entre el comprobante y el movimiento de caja, el movimiento queda pendiente', async () => {
    ganchos.alSubirFoto = () => { sesion.uid = PERSONA_B }
    await encolar(await caja('caja-a', PERSONA_A))
    await motor.intentar()
    expect(recibido.caja).toEqual([])
    expect(await db.cola.get('caja-a')).toMatchObject({ estado: 'pendiente', intentos: 0, siguienteIntento: null })
  })

  it.each([PERSONA_B, null])('si la sesión cambia a %s mientras se consulta el estado, tampoco sale', async (uid) => {
    ganchos.alLeerEstado = () => { sesion.uid = uid }
    await encolar(sinFoto('de-a', PERSONA_A), await caja('caja-a', PERSONA_A))
    await motor.intentar()
    expect(servidor.llamadas).toEqual([])
    expect(await leerCapturaLocal('de-a')).toMatchObject({ estado: 'pendiente', intentos: 0 })
    expect(await db.cola.get('caja-a')).toMatchObject({ estado: 'pendiente', intentos: 0 })
  })

  it.each(['captura', 'caja'])('si sale de la sesión con el envío en camino (%s) y la base responde sin permiso, queda pendiente', async (tipo) => {
    ganchos.alEnviar = () => {
      sesion.uid = null
      throw new ErrorTransporte('permission denied', { code: '42501', status: 401 })
    }
    await encolar(tipo === 'captura' ? sinFoto('x', PERSONA_A) : await caja('x', PERSONA_A))
    await motor.intentar()
    expect(servidor.llamadas.at(-1)).toBe(tipo === 'captura' ? 'rpc:x' : 'caja:x')
    expect(await (tipo === 'captura' ? db.capturas : db.cola).get('x')).toMatchObject({ estado: 'pendiente', intentos: 0 })
  })

  it.each([
    ['captura', PERSONA_A], ['captura', null], ['caja', PERSONA_A], ['caja', null],
  ])('si entra otra persona con el envío en camino (%s, autor %s) y la base responde sin permiso, no queda en «error»', async (tipo, autor) => {
    ganchos.alEnviar = () => {
      ganchos = {}
      sesion.uid = PERSONA_B
      throw new ErrorTransporte('permission denied', { code: '42501', status: 403 })
    }
    await encolar(tipo === 'captura' ? sinFoto('x', autor) : await caja('x', autor))
    await motor.intentar()
    const fila = await (tipo === 'captura' ? db.capturas : db.cola).get('x')
    if (autor) expect(fila).toMatchObject({ estado: 'pendiente', intentos: 0 })
    // Sin autor sale en la vuelta siguiente, ya completa con B.
    else expect(fila).toMatchObject({ estado: tipo === 'captura' ? 'enviada' : 'enviado', intentos: 1 })
  })

  const falla = () => Promise.reject(new Error('No se pudo leer la sesión.'))
  it.each([
    ['falla al empezar la vuelta', 'inicio', falla], ['falla en la revisión', 'revision', falla],
    ['no contesta al empezar la vuelta', 'inicio', nuncaContesta], ['no contesta en la revisión', 'revision', nuncaContesta],
  ] as const)('si leer de quién es la sesión %s, no sale nada y todo queda pendiente', async (_nombre, momento, leer) => {
    conSesion({ tiempoLimiteRpcMs: 20 })
    let enRevision = false
    ganchos.alLeerEstado = () => { enRevision = true }
    ganchos.leerPersona = () => {
      // Tope de la prueba: si el motor no se detuviera solo, aquí deja de haber sesión.
      if (recibido.lecturas > 20) return Promise.resolve(null)
      if (momento === 'revision' && !enRevision) return Promise.resolve(PERSONA_A)
      enRevision = false
      return leer()
    }
    await encolar(sinFoto('de-a', PERSONA_A), await caja('caja-a', PERSONA_A))
    await motor.intentar()
    expect(servidor.llamadas).toEqual([])
    expect(await leerCapturaLocal('de-a')).toMatchObject({ estado: 'pendiente', intentos: 0 })
    expect(await db.cola.get('caja-a')).toMatchObject({ estado: 'pendiente', intentos: 0 })
    expect(recibido.lecturas).toBe(momento === 'inicio' ? 0 : 3)
  })

  it.each([
    ['captura', 'pausa', PERSONA_B], ['captura', 'consulta fallida', PERSONA_B], ['caja', 'pausa', PERSONA_B], ['caja', 'consulta fallida', PERSONA_B],
    ['captura', 'pausa', null], ['captura', 'consulta fallida', null], ['caja', 'pausa', null], ['caja', 'consulta fallida', null],
  ])('lo que pasó con otra sesión no se carga a la fila de su autor (%s, %s, ahora %s)', async (tipo, motivo, ahora) => {
    const aviso = vi.fn()
    const dejar = alPausarAcceso(aviso)
    ganchos.alLeerEstado = () => {
      if (recibido.lecturas === 1) {
        sesion.uid = ahora
        if (motivo === 'pausa') sesion.estado = 'desactivada'
        else sesion.errorEstado = new TypeError('Failed to fetch')
      } else Object.assign(sesion, { estado: 'activa', errorEstado: null })
    }
    const nueva = async (id: string, autor: string) => (tipo === 'captura' ? sinFoto(id, autor) : caja(id, autor))
    await encolar(await nueva('de-a', PERSONA_A), await nueva('de-b', PERSONA_B))
    await motor.intentar()
    dejar()
    const tabla = tipo === 'captura' ? db.capturas : db.cola
    const deA = await tabla.get('de-a')
    expect(deA).toMatchObject({ estado: 'pendiente', intentos: 0 })
    expect(deA?.ultimoError ?? null).toBeNull()
    expect(deA?.siguienteIntento ?? null).toBeNull()
    expect(aviso).not.toHaveBeenCalled()
    // Tampoco detiene la cola: si entró B, lo suyo sale en el mismo intento.
    expect((await tabla.get('de-b'))?.estado).toBe(!ahora ? 'pendiente' : tipo === 'captura' ? 'enviada' : 'enviado')
  })

  it('la pausa de quien entró se avisa cuando toca enviar lo suyo', async () => {
    const aviso = vi.fn()
    const dejar = alPausarAcceso(aviso)
    ganchos.alLeerEstado = () => Object.assign(sesion, { uid: PERSONA_B, estado: 'desactivada' })
    await encolar(sinFoto('de-a', PERSONA_A), sinFoto('de-b', PERSONA_B))
    await motor.intentar()
    dejar()
    expect(await leerCapturaLocal('de-a')).toMatchObject({ estado: 'pendiente', intentos: 0 })
    expect(await leerCapturaLocal('de-b')).toMatchObject({ estado: 'pendiente', intentos: 1, ultimoError: MENSAJES_ENVIO.accesoPausado })
    expect(aviso).toHaveBeenCalledTimes(1)
  })

  it('con solo caja chica y la sesión ilegible en la revisión, el intento también termina', async () => {
    let enRevision = false
    ganchos.alLeerEstado = () => { enRevision = true }
    ganchos.leerPersona = () => {
      // Tope de la prueba: si el motor no se detuviera solo, aquí deja de haber sesión.
      if (recibido.lecturas > 20) return Promise.resolve(null)
      if (!enRevision) return Promise.resolve(PERSONA_A)
      enRevision = false
      return falla()
    }
    await encolar(await caja('caja-a', PERSONA_A))
    await motor.intentar()
    await motor.intentar()
    expect(recibido.lecturas).toBe(3)
    expect(await db.cola.get('caja-a')).toMatchObject({ estado: 'pendiente', intentos: 0 })
  })

  describe('si la sesión cambia en vueltas seguidas', () => {
    let reloj: number
    const cambiarPersona = () => { sesion.uid = sesion.uid === PERSONA_A ? PERSONA_B : PERSONA_A }

    /** Tres vueltas que terminan por cambio de sesión: la cola queda esperando 5 s. */
    async function hastaEsperar() {
      reloj = Date.parse('2026-12-18T15:00:00.000Z')
      conSesion({ ahora: () => reloj })
      ganchos.alLeerEstado = () => { if (recibido.lecturas <= 20) cambiarPersona() }
      await encolar(sinFoto('vieja', null))
      await motor.intentar()
      expect(recibido.lecturas).toBe(3)
    }
    /** A sale y entra B con lo de A en camino: lo de B debe salir en el mismo intento. */
    async function cambioNormal() {
      sesion.uid = PERSONA_A
      await encolar(sinFoto('de-a', PERSONA_A), sinFoto('de-b', PERSONA_B))
      ganchos.alLeerEstado = () => { sesion.uid = PERSONA_B }
      await motor.intentar()
      expect(await leerCapturaLocal('de-a')).toMatchObject({ estado: 'pendiente', intentos: 0 })
      expect(await estado('de-b')).toBe('enviada')
    }

    it('espera 5 s, después 10 s, y sale cuando la sesión se queda quieta', async () => {
      await hastaEsperar()
      for (const [i, espera] of [5_000, 10_000].entries()) {
        reloj += espera - 1
        await motor.intentar()
        expect(recibido.lecturas).toBe(3 + i) // todavía no
        reloj += 1
        await motor.intentar()
        expect(recibido.lecturas).toBe(4 + i)
      }
      expect(await leerCapturaLocal('vieja')).toMatchObject({ estado: 'pendiente', intentos: 0 })

      ganchos = {}
      reloj += 20_000
      await motor.intentar()
      expect(await estado('vieja')).toBe('enviada')
    })

    it('una vuelta sin cambios, aunque no envíe nada, borra la cuenta', async () => {
      await hastaEsperar()
      await db.capturas.clear()
      ganchos = {}
      reloj += 5_000
      await motor.intentar()
      await cambioNormal()
    })

    it('reanudarEnvios borra la cuenta y la espera', async () => {
      await hastaEsperar()
      await db.capturas.clear()
      ganchos = {}
      senal = false // sin señal: quita esperas, pero no hay vuelta que envíe
      await reanudarEnvios()
      await cambioNormal()
    })

    it.each(['captura', 'caja'])('no espera mientras cada vuelta logre enviar algo (%s)', async (tipo) => {
      const ids = ['v1', 'v2', 'v3', 'v4', 'v5', 'v6']
      for (const id of ids) await encolar(tipo === 'captura' ? sinFoto(id, null) : await caja(id, null))
      // Las fotos no cuentan aquí: el cambio llega justo después de cada registro enviado.
      let enviados = 0
      ganchos.alEnviar = () => { enviados += 1 }
      ganchos.alLeerEstado = () => {
        if (enviados === 0) return
        enviados = 0
        cambiarPersona()
      }
      await motor.intentar()
      expect(await (tipo === 'captura' ? db.capturas : db.cola).where('estado').equals('pendiente').count()).toBe(0)
    })
  })

  it.each([
    ['captura', { code: 'PT401', status: 401 }], ['caja', { code: 'PT401', status: 401 }],
    ['foto', { status: 423 }], ['foto', { code: '55P03' }],
  ])('si la base pide esperar (%s, %o) y la sesión ya es de otra persona, no se carga a la fila', async (tipo, datos) => {
    const responder = () => {
      ganchos = {}
      sesion.uid = PERSONA_B
      throw new ErrorTransporte('x', datos)
    }
    if (tipo === 'foto') ganchos.alSubirFoto = responder
    else ganchos.alEnviar = responder
    const deA = tipo === 'captura' ? sinFoto('de-a', PERSONA_A) : tipo === 'foto' ? await conFoto('de-a', PERSONA_A) : await caja('de-a', PERSONA_A)
    await encolar(deA, await caja('de-b', PERSONA_B))
    await motor.intentar()
    const fila = await (tipo === 'caja' ? db.cola : db.capturas).get('de-a')
    expect(fila).toMatchObject({ estado: 'pendiente', intentos: 0 })
    expect(fila?.ultimoError ?? null).toBeNull()
    expect((await db.cola.get('de-b'))?.estado).toBe('enviado')
  })

  it('si la base pide esperar y la persona es la misma, cuenta el intento y espera', async () => {
    ganchos.alEnviar = () => { throw new ErrorTransporte('x', { code: 'PT401', status: 401 }) }
    await encolar(sinFoto('de-a', PERSONA_A))
    await motor.intentar()
    expect(await leerCapturaLocal('de-a')).toMatchObject({ estado: 'pendiente', intentos: 1, ultimoError: MENSAJES_ENVIO.sesion })
  })

  describe('si el reloj del celular estaba adelantado y se corrige', () => {
    const DIA = 24 * 60 * 60_000
    let reloj: number
    beforeEach(() => {
      reloj = Date.parse('2026-12-18T15:00:00.000Z')
      conSesion({ ahora: () => reloj })
    })
    const sinRed = () => { throw new TypeError('Failed to fetch') }

    it.each(['captura', 'caja'])('no se queda esperando hasta la hora de antes (%s)', async (tipo) => {
      reloj += 40 * DIA
      ganchos.alEnviar = sinRed
      await encolar(tipo === 'captura' ? sinFoto('x', PERSONA_A) : await caja('x', PERSONA_A))
      await motor.intentar()
      reloj -= 40 * DIA
      ganchos = {}
      await motor.intentar()
      expect((await (tipo === 'captura' ? db.capturas : db.cola).get('x'))?.estado).toBe(tipo === 'captura' ? 'enviada' : 'enviado')
    })

    it('un fallo después de corregirlo vuelve a poner la espera normal', async () => {
      reloj += DIA
      ganchos.alEnviar = sinRed
      await encolar(sinFoto('uno', PERSONA_A))
      await motor.intentar()
      reloj -= DIA
      await encolar(sinFoto('dos', PERSONA_A))
      await motor.intentar()
      expect(servidor.llamadas).toEqual(['rpc:uno', 'rpc:dos'])
      await motor.intentar()
      expect(servidor.rpcs()).toBe(2) // «uno» también espera
    })

    it('la marca de otra pestaña vale hasta 2 minutos; una más lejana ya no cuenta', async () => {
      const marca = (ms: number) => db.candados.put({ nombre: 'murlotapp-envio-capturas', dueno: 'otra-pestana', caduca: reloj + ms })
      await encolar(sinFoto('x', PERSONA_A))
      await marca(120_000) // recién tomada por una pestaña viva
      await motor.intentar()
      expect(await estado('x')).toBe('pendiente')
      await marca(120_001)
      await motor.intentar()
      expect(await estado('x')).toBe('enviada')
    })

    it('el motor se despierta a más tardar cada minuto, aunque la espera sea mayor', async () => {
      const esperas = vi.spyOn(globalThis, 'setTimeout')
      await encolar(sinFoto('x', PERSONA_A))
      await db.capturas.update('x', { siguienteIntento: new Date(reloj + 5 * 60_000).toISOString() })
      esperas.mockClear()
      motor.iniciar()
      await motor.esperarInactivo()
      await esperarA(() => expect(esperas.mock.calls.some(([, ms]) => ms === 60_000)).toBe(true))
      expect(esperas.mock.calls.every(([, ms]) => (ms ?? 0) <= 60_000)).toBe(true)
      expect(await estado('x')).toBe('pendiente')
      esperas.mockRestore()
    })
  })

  describe('sin navigator.locks', () => {
    const NOMBRE = 'murlotapp-envio-capturas'
    const otraPestana = async () => void (await db.candados.put({ nombre: NOMBRE, dueno: 'otra-pestana', caduca: Date.now() + 60_000 }))

    it.each(['captura', 'caja'])('si otra pestaña toma la marca a media vuelta (%s), termina sin enviar y sin contar el intento', async (tipo) => {
      ganchos.alSubirFoto = otraPestana
      await encolar(tipo === 'captura' ? await conFoto('x', PERSONA_A) : await caja('x', PERSONA_A))
      await motor.intentar()
      expect(servidor.llamadas).toHaveLength(1) // solo la foto
      const fila = await (tipo === 'captura' ? db.capturas : db.cola).get('x')
      expect(fila).toMatchObject({ estado: 'pendiente', intentos: 0 })
      expect(fila?.siguienteIntento ?? null).toBeNull()
      expect((await db.candados.get(NOMBRE))?.dueno).toBe('otra-pestana')
    })

    it('si la pierde entre una captura y otra, la siguiente ni se empieza', async () => {
      ganchos.alEnviar = otraPestana
      await encolar(sinFoto('uno', PERSONA_A), { ...sinFoto('dos', PERSONA_A), capturadoEn: '2026-12-18T15:00:00.000Z' }, await caja('caja-a', PERSONA_A))
      await motor.intentar()
      expect(servidor.llamadas).toEqual(['rpc:uno'])
      const dos = await leerCapturaLocal('dos')
      expect(dos).toMatchObject({ estado: 'pendiente', intentos: 0 })
      expect(dos?.ultimoIntento).toBeUndefined()
      expect(recibido.lecturas).toBe(1)
    })

    it('la marca se renueva antes de cada envío', async () => {
      let reloj = Date.parse('2026-12-18T15:00:00.000Z')
      const inicio = reloj
      const caducan: number[] = []
      conSesion({ ahora: () => reloj })
      ganchos.alLlegar = async () => {
        caducan.push(((await db.candados.get(NOMBRE))!.caduca - inicio) / 1000)
        reloj += 30_000
      }
      await encolar(await conFoto('de-a', PERSONA_A), await caja('caja-a', PERSONA_A))
      await motor.intentar()
      expect(caducan).toEqual([120, 150, 180, 210])
    })
  })

  it.each([
    ['sin señal', () => new TypeError('Failed to fetch')],
    ['un rechazo', () => new ErrorTransporte('x', { code: '22023', status: 400 })],
    ['un cambio de sesión', () => (sesion.uid = null, new ErrorTransporte('x', { code: '42501', status: 401 }))],
  ])('un movimiento que otra pestaña ya envió no cambia por un fallo tardío (%s)', async (_nombre, fallo) => {
    ganchos.alEnviar = async () => {
      await db.cola.update('caja-a', { estado: 'enviado', intentos: 1 })
      throw fallo()
    }
    await encolar(await caja('caja-a', PERSONA_A))
    await motor.intentar()
    expect(await db.cola.get('caja-a')).toMatchObject({ estado: 'enviado', intentos: 1, ultimoError: null })
  })

  it('si la consulta del estado nunca contesta, la vuelta termina y cuenta como sin señal', async () => {
    conSesion({ tiempoLimiteRpcMs: 20 })
    ganchos.leerEstado = nuncaContesta
    await encolar(sinFoto('de-a', PERSONA_A))
    await motor.intentar()
    expect(servidor.llamadas).toEqual([])
    expect(await leerCapturaLocal('de-a')).toMatchObject({ estado: 'pendiente', ultimoError: MENSAJES_ENVIO.sinSenal })
  })

  it('caja: si entra B a la mitad de lo de A, lo de B sale en el mismo intento', async () => {
    ganchos.alSubirFoto = () => { sesion.uid = PERSONA_B }
    await encolar(await caja('caja-a', PERSONA_A), await caja('caja-b', PERSONA_B))
    await motor.intentar()
    expect(recibido.caja.map((m) => m.id)).toEqual(['caja-b'])
    expect((await db.cola.get('caja-a'))?.estado).toBe('pendiente')
  })

  it('caja: un fallo que se reintenta detiene también las capturas, y reanudarEnvios quita la espera', async () => {
    ganchos.alEnviar = () => { throw new TypeError('Failed to fetch') }
    await encolar(await caja('caja-a', PERSONA_A))
    await motor.intentar()
    ganchos = {}
    await encolar(sinFoto('de-a', PERSONA_A))
    await motor.intentar()
    expect(servidor.rpcs()).toBe(0)
    expect((await db.cola.get('caja-a'))?.siguienteIntento).toBeTruthy()

    await reanudarEnvios()
    expect((await db.cola.get('caja-a'))?.estado).toBe('enviado')
    expect(await estado('de-a')).toBe('enviada')
  })

  it('una captura sin autor sale solo si la sesión es la misma con la que empezó la vuelta', async () => {
    ganchos.alLeerEstado = () => { sesion.uid = PERSONA_B }
    await encolar(sinFoto('vieja', null))
    await motor.intentar()
    // En la vuelta siguiente, ya completa con B.
    expect(servidor.llamadas).toEqual(['rpc:vieja'])
    expect(recibido.por.get('vieja')).toBe(PERSONA_B)
    expect(recibido.lecturas).toBe(2)
  })

  it('un rechazo real queda en error con una sola llamada, con autor o sin él', async () => {
    ganchos.alEnviar = () => { throw new ErrorTransporte('sin permiso', { code: '42501', status: 403 }) }
    await encolar(sinFoto('vieja', null), sinFoto('de-a', PERSONA_A), await caja('caja-a', PERSONA_A))
    await motor.intentar()
    expect([await estado('vieja'), await estado('de-a'), (await db.cola.get('caja-a'))?.estado]).toEqual(['error', 'error', 'error'])
    for (const llamada of ['rpc:vieja', 'rpc:de-a', 'caja:caja-a']) expect(servidor.llamadas.filter((l) => l === llamada)).toHaveLength(1)
  })

  it.each(['desactivada', 'contrasena_temporal', 'invitada'])('con la cuenta %s no se envía nada, todo queda pendiente y se avisa', async (valor) => {
    const aviso = vi.fn()
    const dejar = alPausarAcceso(aviso)
    sesion.estado = valor
    await encolar(await conFoto('de-a', PERSONA_A), await caja('caja-a', PERSONA_A))
    await motor.intentar()
    dejar()
    expect(servidor.llamadas).toEqual([])
    expect(await leerCapturaLocal('de-a')).toMatchObject({ estado: 'pendiente', ultimoError: MENSAJES_ENVIO.accesoPausado })
    expect((await db.cola.get('caja-a'))?.estado).toBe('pendiente')
    expect(aviso).toHaveBeenCalledTimes(1)
  })

  it('la caja chica sola también espera con la cuenta en pausa', async () => {
    sesion.estado = 'desactivada'
    await encolar(await caja('caja-a', PERSONA_A))
    await motor.intentar()
    expect(servidor.llamadas).toEqual([])
    expect(await db.cola.get('caja-a')).toMatchObject({ estado: 'pendiente', ultimoError: MENSAJES_ENVIO.accesoPausado })
  })

  it('al reactivarse, reanudarEnvios lo manda una sola vez sin esperar', async () => {
    sesion.estado = 'desactivada'
    await encolar(await conFoto('de-a', PERSONA_A), await caja('caja-a', PERSONA_A))
    await motor.intentar()
    sesion.estado = 'activa'
    await motor.intentar()
    expect(servidor.rpcs()).toBe(0) // todavía en espera
    await Promise.all([reanudarEnvios(), reanudarEnvios()])
    expect(await estado('de-a')).toBe('enviada')
    expect(servidor.rpcs()).toBe(1)
    expect(recibido.caja).toHaveLength(1)
  })

  it('reanudarEnvios a media vuelta no se pierde: al terminar, lo que quedó esperando se intenta ya', async () => {
    sesion.estado = 'desactivada'
    ganchos.alLeerEstado = () => {
      if (recibido.lecturas > 1) return
      // La base ya contestó «desactivada» a esta consulta; la cuenta se activa antes de que termine la vuelta.
      queueMicrotask(() => { sesion.estado = 'activa' })
      void reanudarEnvios()
    }
    await encolar(sinFoto('de-a', PERSONA_A))
    await motor.intentar()
    expect(await estado('de-a')).toBe('enviada')
    expect(servidor.rpcs()).toBe(1)
  })

  it('reanudarEnvios sin nada pendiente o sin señal no llama al servidor ni cambia lo guardado', async () => {
    await reanudarEnvios()
    await encolar(sinFoto('de-a', PERSONA_A))
    senal = false
    await reanudarEnvios()
    expect(recibido.lecturas).toBe(0)
    expect(servidor.llamadas).toEqual([])
    expect(await leerCapturaLocal('de-a')).toMatchObject({ estado: 'pendiente', intentos: 0 })
  })

  it.each([new TypeError('Failed to fetch'), { code: '42501', status: 403, message: 'permission denied' }])(
    'si falla la consulta del estado cuenta como sin señal (%o)',
    async (error) => {
      sesion.errorEstado = error
      await encolar(sinFoto('de-a', PERSONA_A))
      await motor.intentar()
      expect(servidor.llamadas).toEqual([])
      expect(await leerCapturaLocal('de-a')).toMatchObject({ estado: 'pendiente', ultimoError: MENSAJES_ENVIO.sinSenal })
    },
  )

  const VENCIDA = [
    { code: 'PGRST301', message: 'JWT expired' }, { code: 'PGRST303', message: 'JWT expired' }, new ErrorTransporte('x', { status: 401 }),
  ]
  it.each(VENCIDA)('si la consulta del estado dice que la sesión se venció (%o), se reintenta y lo dice', async (error) => {
    sesion.errorEstado = error
    await encolar(sinFoto('de-a', PERSONA_A))
    await motor.intentar()
    expect(servidor.llamadas).toEqual([])
    const deA = await leerCapturaLocal('de-a')
    expect(deA).toMatchObject({ estado: 'pendiente', intentos: 1, ultimoError: MENSAJES_ENVIO.sesion })
    expect(deA?.siguienteIntento).toBeTruthy()
  })

  it.each(VENCIDA)('si la sesión vencida (%o) ya es de otra persona, no se carga a la fila de su autor', async (error) => {
    ganchos.alLeerEstado = () => {
      sesion.uid = PERSONA_B
      sesion.errorEstado = recibido.lecturas === 1 ? error : null
    }
    await encolar(sinFoto('de-a', PERSONA_A), sinFoto('de-b', PERSONA_B))
    await motor.intentar()
    const deA = await leerCapturaLocal('de-a')
    expect(deA).toMatchObject({ estado: 'pendiente', intentos: 0 })
    expect(deA?.ultimoError).toBeUndefined()
    expect(await estado('de-b')).toBe('enviada')
  })

  it('si la base todavía no tiene la consulta del estado (nulo), se envía como siempre', async () => {
    sesion.estado = null
    await encolar(sinFoto('de-a', PERSONA_A))
    await motor.intentar()
    expect(await estado('de-a')).toBe('enviada')
  })

  it('pregunta antes de cada foto y envío, y manda el autor en los tres; lo omite si la captura es de una versión anterior', async () => {
    await encolar(await conFoto('de-a', PERSONA_A), await caja('caja-a', PERSONA_A))
    await motor.intentar()
    expect(recibido.lecturas).toBe(4)
    expect(recibido.fotos).toEqual([PERSONA_A, PERSONA_A])
    expect(servidor.capturas.get('de-a')!.autor_id).toBe(PERSONA_A)
    expect(recibido.caja[0]!.creado_por).toBe(PERSONA_A)

    await encolar(sinFoto('vieja', null), { ...(await caja('caja-vieja', PERSONA_A)), autorId: null })
    await motor.intentar()
    expect(servidor.capturas.get('vieja')).not.toHaveProperty('autor_id')
    expect(recibido.caja[1]).not.toHaveProperty('creado_por')
    expect(construirPayload({ ...sinFoto('x', null), estado: 'pendiente', intentos: 0 }, [])).not.toHaveProperty('autor_id')
  })

  it('PT401 y 423 se reintentan, y un «sin permiso» de una petición sin sesión también', () => {
    expect(clasificarError(new ErrorTransporte('x', { code: 'PT401', status: 401 })).reintentar).toBe(true)
    expect(clasificarError(new ErrorTransporte('x', { status: 423 })).reintentar).toBe(true)
    // PostgREST responde 42501 con 401 (no 403) cuando la petición llegó sin sesión.
    expect(clasificarError(new ErrorTransporte('x', { code: '42501', status: 401 }))).toEqual({ reintentar: true, mensaje: MENSAJES_ENVIO.sesion })
  })

  it('el transporte real manda el autor de la foto como metadatos y lee el estado de la cuenta', async () => {
    const opciones: unknown[] = []
    const rpc = vi.fn(async () => ({ data: { estado: 'activa' }, error: null as unknown }))
    const cliente = {
      storage: { from: () => ({ upload: async (_r: string, _b: Blob, o: unknown) => (opciones.push(o), { data: {}, error: null }) }) },
      rpc,
    } as unknown as SupabaseClient
    const t = crearTransporteSupabase(() => cliente)
    await t.subirFoto('a/b.jpg', fotoFalsa(), PERSONA_A)
    await t.subirFoto('a/c.jpg', fotoFalsa())
    expect(opciones[0]).toMatchObject({ upsert: false, metadata: { autor_id: PERSONA_A } })
    expect(opciones[1]).not.toHaveProperty('metadata')
    expect(await t.estadoAcceso?.()).toMatchObject({ estado: 'activa' })
    rpc.mockResolvedValue({ data: null as never, error: { code: 'PGRST202' } })
    expect(await t.estadoAcceso?.()).toBeNull()
  })

  describe('Centros', () => {
    /** Centros con esta persona y lo que la sesión sabe de su cuenta (nulo: no se ha podido preguntar). */
    function abrirCentros() {
      const router = createMemoryRouter([{ path: '/', element: createElement(LayoutCentros) }])
      const pantalla = (uid: string, valor: string | null) =>
        createElement(
          SesionContexto,
          {
            value: {
              cliente: crearClienteFalso({ errorConsultas: { message: 'Failed to fetch' } }).comoSupabase,
              sesion: { user: { id: uid } },
              estadoAcceso: valor && { estado: valor, contrasena_vence_en: null, contrasena_vencida: false, segundo_paso: 'no_requerido' },
              destinoAcceso: null, persona: null, membresias: [], roles: ['campo'], centros: [], centrosDeTrabajo: [], centroActivo: null,
            } as unknown as EstadoSesion,
          },
          createElement(RouterProvider, { router }),
        )
      const vista = render(pantalla(sesion.uid!, sesion.estado))
      return { actualizar: () => vista.rerender(pantalla(sesion.uid!, sesion.estado)), cerrar: vista.unmount }
    }

    it('reanuda los envíos cuando la cuenta vuelve a estar activa', async () => {
      sesion.estado = 'desactivada'
      await encolar(sinFoto('de-a', PERSONA_A))
      const centros = abrirCentros()
      await esperarA(async () => expect((await leerCapturaLocal('de-a'))?.ultimoError).toBe(MENSAJES_ENVIO.accesoPausado))
      await act(() => motor.esperarInactivo())
      expect(servidor.rpcs()).toBe(0)

      sesion.estado = 'activa'
      centros.actualizar()
      await esperarA(async () => expect(await estado('de-a')).toBe('enviada'))
      expect(servidor.rpcs()).toBe(1)
      centros.cerrar()
    })

    it('sin saber el estado de la cuenta, envía lo que esperaba al abrir y al cambiar de persona', async () => {
      const enEspera = { siguienteIntento: new Date(Date.now() + 5 * 60_000).toISOString() }
      sesion.estado = null
      await encolar(sinFoto('de-a', PERSONA_A), sinFoto('de-b', PERSONA_B))
      await db.capturas.toCollection().modify(enEspera)
      const centros = abrirCentros()
      await esperarA(async () => expect(await estado('de-a')).toBe('enviada'))
      await act(() => motor.esperarInactivo())
      expect(await estado('de-b')).toBe('pendiente')

      await db.capturas.update('de-b', enEspera)
      sesion.uid = PERSONA_B
      centros.actualizar()
      await esperarA(async () => expect(await estado('de-b')).toBe('enviada'))
      centros.cerrar()
    })
  })
})

describe('la demostración responde a los envíos igual que Supabase', () => {
  it('un código PTnnn se responde con ese estado HTTP', () => {
    expect(statusDeError({ code: 'PT401', message: 'x' }, true)).toBe(401)
    expect(statusDeError({ code: 'PT423', message: 'x' }, true)).toBe(423)
    expect(textoStatus(423)).toBe('Locked')
    expect(statusDeError({ code: 'PTX01', message: 'x' }, true)).toBe(400)
  })

  it('Storage guarda los metadatos de quien sube y convierte 55P03 en 423', async () => {
    const consultas: { sql: string; valores: unknown[] }[] = []
    const tx = {
      query: async (sql: string, valores: unknown[]) => (consultas.push({ sql, valores }), { rows: [] }),
      exec: async () => undefined,
    }
    const bucket = (transaccion: (c: unknown, fn: (t: typeof tx) => Promise<unknown>) => Promise<unknown>) =>
      new BucketDemo(async () => ({ transaccion }) as unknown as BaseDemo, () => ({}) as never, 'evidencias')

    const subida = await bucket((_c, fn) => fn(tx)).upload('a/b.jpg', fotoFalsa(), { metadata: { autor_id: PERSONA } })
    expect(subida.error).toBeNull()
    expect(consultas[0]!.sql).toContain('user_metadata')
    expect(consultas[0]!.valores).toContain(JSON.stringify({ autor_id: PERSONA }))

    const enPausa = await bucket(async () => { throw { code: '55P03', message: 'x' } }).upload('a/b.jpg', fotoFalsa())
    expect(enPausa.error).toMatchObject({ status: 400, statusCode: '423' })
  })
})

describe('clasificarError', () => {
  it.each([
    [new TypeError('Failed to fetch'), true],
    [{ name: 'AbortError' }, true],
    [{ status: 0, message: 'TypeError: Failed to fetch', code: '' }, true],
    [{ status: 503 }, true],
    [{ status: 429 }, true],
    [{ status: 401, code: 'PGRST301' }, true],
    [{ code: '42501' }, false],
    [{ status: 403 }, false],
    [{ code: '22023', message: 'La fecha no puede ser futura.' }, false],
    [{ code: '23505' }, false],
    [{ code: '23503' }, false],
    [{ status: 400 }, false],
    [new ErrorTransporte('x', { status: 404, code: 'PGRST202' }), false],
  ])('%o → reintentar %s', (error, reintentar) => {
    expect(clasificarError(error).reintentar).toBe(reintentar)
  })

  it('los mensajes son de «tú» y sin jerga; la validación de la RPC se muestra como detalle', () => {
    expect(clasificarError({ code: '22023', message: 'La fecha no puede ser futura.' }).mensaje).toBe(
      'El servidor no aceptó un dato de esta captura. Revísala y vuelve a enviarla. Detalle: La fecha no puede ser futura.',
    )
    expect(clasificarError({ code: '42501' }).mensaje).not.toMatch(/42501|RLS|policy/i)
  })
})

describe('transporte real (supabase-js o demostración)', () => {
  function clienteCon({ upload, rpc }: { upload: () => Promise<unknown>; rpc: () => Promise<unknown> }) {
    return { storage: { from: () => ({ upload }) }, rpc } as unknown as SupabaseClient
  }

  it('«already exists» de Storage cuenta como ya_existia y los errores de la RPC traen code y status', async () => {
    const t = crearTransporteSupabase(() =>
      clienteCon({
        upload: async () => ({ data: null, error: { name: 'StorageApiError', statusCode: '409', status: 409, message: 'The resource already exists' } }),
        rpc: async () => ({ data: null, error: { code: '42501', message: 'permission denied' }, status: 403 }),
      }),
    )
    expect(await t.subirFoto('a/2026-12/b.jpg', fotoFalsa())).toBe('ya_existia')
    const fallo = await t.enviarCaptura({ id: 'x' } as PayloadCaptura).catch((e: unknown) => e)
    expect(fallo).toBeInstanceOf(ErrorTransporte)
    expect(fallo).toMatchObject({ code: '42501', status: 403 })
    expect(clasificarError(fallo).reintentar).toBe(false)
  })

  it('sin red en Storage se reintenta; la respuesta de la RPC se normaliza', async () => {
    const t = crearTransporteSupabase(() =>
      clienteCon({
        upload: async () => ({ data: null, error: { name: 'StorageUnknownError', message: 'Failed to fetch' } }),
        rpc: async () => ({ data: [{ id: 'x', resultado: 'fusionada', conflictos: 2 }], error: null, status: 200 }),
      }),
    )
    const fallo = await t.subirFoto('a/b.jpg', fotoFalsa()).catch((e: unknown) => e)
    expect(clasificarError(fallo).reintentar).toBe(true)
    expect(await t.enviarCaptura({ id: 'x' } as PayloadCaptura)).toEqual({ id: 'x', resultado: 'fusionada', conflictos: 2 })
  })

  it('una foto que Storage rechaza por formato o tamaño dice que es la foto', async () => {
    for (const error of [
      { name: 'StorageApiError', statusCode: '413', message: 'Payload too large' },
      { name: 'StorageApiError', statusCode: '415', message: 'mime type image/heic is not supported' },
    ]) {
      const t = crearTransporteSupabase(() => clienteCon({ upload: async () => ({ data: null, error }), rpc: async () => ({}) }))
      const fallo = await t.subirFoto('a/2026-12/b.jpg', fotoFalsa()).catch((e: unknown) => e)
      expect(clasificarError(fallo)).toEqual({ reintentar: false, mensaje: expect.stringMatching(/no aceptó una foto/) })
    }
  })

  it('Storage responde HTTP 400 con el código real aparte: ese decide si se reintenta', async () => {
    const clasificar = async (statusCode: string, message: string) => {
      const error = { name: 'StorageApiError', status: 400, statusCode, message }
      const t = crearTransporteSupabase(() => clienteCon({ upload: async () => ({ data: null, error }), rpc: async () => ({}) }))
      return clasificarError(await t.subirFoto('a/2026-12/b.jpg', fotoFalsa()).catch((e: unknown) => e))
    }
    expect((await clasificar('503', 'Lock timeout')).reintentar).toBe(true)
    expect((await clasificar('423', 'Resource is locked')).reintentar).toBe(true)
    expect(await clasificar('403', '"exp" claim timestamp check failed')).toEqual({ reintentar: true, mensaje: MENSAJES_ENVIO.sesion })
    expect(await clasificar('403', 'new row violates row-level security policy')).toEqual({ reintentar: false, mensaje: MENSAJES_ENVIO.permiso })
  })

  it('sin cliente configurado cuenta como sin señal', async () => {
    const t = crearTransporteSupabase(() => null)
    const fallo = await t.enviarCaptura({ id: 'x' } as PayloadCaptura).catch((e: unknown) => e)
    expect(clasificarError(fallo).reintentar).toBe(true)
  })
})

describe('Pendientes del centro en la cola', () => {
  const PENDIENTE = 'e0000000-0000-4000-8000-000000000001'
  const OTRO = 'e0000000-0000-4000-8000-000000000002'
  const CAMBIO = 'f0000000-0000-4000-8000-000000000001'
  const SIN_TABLA = [{ code: 'PGRST205', status: 404 }, { code: '42P01', status: 404 }]

  let sesion: string | null
  /** Error con el que contesta cada id; se quita para que vuelva a aceptar. */
  let rechazos: Map<string, unknown>
  let filas: Map<string, Record<string, unknown>>
  /** Cuántas vueltas ha empezado el motor (cada una pregunta de quién es la sesión). */
  let preguntas: number

  beforeEach(() => {
    sesion = PERSONA
    rechazos = new Map()
    filas = new Map()
    preguntas = 0
    nuevoMotor({
      transporte: {
        ...servidor.transporte,
        async registrarCaja(m) {
          servidor.llamadas.push(`caja:${m.id}`)
          if (rechazos.has(m.id)) throw rechazos.get(m.id)
        },
        async insertarRegistro(tabla, fila) {
          const id = String(fila.id)
          servidor.llamadas.push(`${tabla}:${id}`)
          if (rechazos.has(id)) throw rechazos.get(id)
          if (!filas.has(id)) filas.set(id, structuredClone(fila))
        },
        async usuarioActual() {
          preguntas += 1
          return sesion
        },
      },
    })
  })

  const incidencia = (cambios: Partial<Incidencia> = {}): Incidencia => ({
    id: PENDIENTE, centro_id: CENTRO, area_id: null, categoria: 'mantenimiento', texto: 'Bisagra floja (inventado)', cantidad: null, para_el: null,
    prioridad: 'normal', le_toca_a: 'centro', estado: 'abierta', foto_ruta: null, abierta_el: '2026-11-30', cerrada_el: null, creado_por: null, ...cambios,
  })
  const cambio = (cambios: Partial<CambioIncidencia> = {}): CambioIncidencia => ({
    id: CAMBIO, incidencia_id: PENDIENTE, centro_id: CENTRO, estado: 'en_atencion', prioridad: null, le_toca_a: null, nota: null,
    hecho_en: '2026-12-18T14:00:00.000Z', creado_por: null, ...cambios,
  })
  // Tomada ahora: una de hace más de 7 días, ya enviada, se borra al terminar la vuelta.
  const foto = () => guardarFoto(fotoFalsa(), { centroId: CENTRO, tomadaEn: new Date().toISOString(), tomadaPor: PERSONA, campoId: 'foto' })
  const caja = async (id: string) =>
    encolarMovimientoCaja({ id, centroId: CENTRO, fecha: '2026-12-18', concepto: 'Escobas (inventado)', categoria: 'limpieza', tipo: 'gasto', monto: 1, autorId: PERSONA, fotoId: await foto() })
  const sinSenal = async (guardar: () => Promise<unknown>) => {
    senal = false
    await guardar()
    await motor.esperarInactivo()
    senal = true
  }
  const registros = () => servidor.llamadas.filter((l) => l.startsWith('incidencias'))
  const tiemposFalsos = () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
    vi.setSystemTime(new Date('2026-12-18T15:00:00.000Z'))
  }

  it('envía el pendiente con su foto: primero la foto, en el mes en que se anotó, y luego la fila', async () => {
    const fotoId = await foto()
    await sinSenal(() => encolarIncidencia(incidencia(), fotoId, PERSONA))
    await motor.intentar()
    const ruta = rutaFoto(CENTRO, '2026-11-30', fotoId)
    expect(servidor.llamadas).toEqual([`foto:${ruta}`, `incidencias:${PENDIENTE}`])
    expect(filas.get(PENDIENTE)).toMatchObject({ foto_ruta: ruta, creado_por: PERSONA, abierta_el: '2026-11-30' })
    expect(await db.cola.get(PENDIENTE)).toMatchObject({ tipo: TIPO_INCIDENCIA, estado: 'enviado', payload: { fila: { foto_ruta: ruta } } })
    expect((await leerFoto(fotoId))?.blob).toBeNull()
  })

  it('el cambio espera a su alta rechazada, sin gastar batería ni intentos', async () => {
    tiemposFalsos()
    rechazos.set(PENDIENTE, { code: '42501', status: 403 })
    await sinSenal(async () => {
      await encolarIncidencia(incidencia(), null, PERSONA)
      await encolarCambioIncidencia(cambio(), PERSONA)
      // Lo que guardó una versión más nueva de la app tampoco despierta al motor.
      await db.cola.put({ id: 'x', tipo: 'de_otra_version', payload: null, intentos: 0, estado: 'pendiente', ultimoError: null, siguienteIntento: null, creadoEn: '2026-12-18T14:00:00.000Z' })
    })
    motor.iniciar()
    await motor.esperarInactivo()
    expect(registros()).toEqual([`incidencias:${PENDIENTE}`])
    expect(await db.cola.get(PENDIENTE)).toMatchObject({ estado: 'error', ultimoError: MENSAJES_REGISTRO.permiso, fotoRechazada: false })
    expect(await db.cola.get(CAMBIO)).toMatchObject({ tipo: TIPO_INCIDENCIA_CAMBIO, estado: 'pendiente', intentos: 0 })

    const vueltas = preguntas
    await vi.advanceTimersByTimeAsync(59_000)
    await motor.esperarInactivo()
    expect(preguntas).toBe(vueltas)
    expect(registros()).toHaveLength(1)
    expect((await db.cola.get('x'))?.estado).toBe('pendiente')
  })

  it.each([0, 3])('alta y cambio salen en la misma vuelta, en ese orden (%i intentos del alta)', async (intentos) => {
    await sinSenal(async () => {
      await encolarCambioIncidencia(cambio(), PERSONA)
      await encolarIncidencia(incidencia(), null, PERSONA)
      await db.cola.update(PENDIENTE, { intentos })
    })
    await motor.intentar()
    expect(registros()).toEqual([`incidencias:${PENDIENTE}`, `incidencias_cambios:${CAMBIO}`])
    expect(filas.get(CAMBIO)).toMatchObject({ incidencia_id: PENDIENTE, estado: 'en_atencion', creado_por: PERSONA })
    expect(filas.get(CAMBIO)).not.toHaveProperty('foto_ruta')
  })

  it('sin señal espera; al volver se envía una vez', async () => {
    motor.iniciar()
    senal = false
    await encolarIncidencia(incidencia(), null, PERSONA)
    await encolarIncidencia(incidencia(), null, PERSONA)
    await motor.esperarInactivo()
    expect(registros()).toEqual([])
    senal = true
    window.dispatchEvent(new Event('online'))
    await esperarA(async () => expect((await db.cola.get(PENDIENTE))?.estado).toBe('enviado'))
    await reanudarEnvios()
    expect(registros()).toHaveLength(1)
  })

  it('con sesión de otra persona no se envía, y un cambio suyo espera al pendiente ajeno', async () => {
    const otra = 'd0000000-0000-4000-8000-0000000000bb'
    sesion = otra
    await sinSenal(async () => {
      await encolarIncidencia(incidencia(), null, PERSONA)
      await encolarCambioIncidencia(cambio(), otra)
    })
    await motor.intentar()
    expect(registros()).toEqual([])
    sesion = PERSONA
    await motor.intentar()
    sesion = otra
    await motor.intentar()
    expect(registros()).toEqual([`incidencias:${PENDIENTE}`, `incidencias_cambios:${CAMBIO}`])
  })

  it.each(SIN_TABLA)('la tabla todavía no existe (%o): se reintenta sola y no detiene la caja chica', async (error) => {
    tiemposFalsos()
    rechazos.set(PENDIENTE, error)
    await sinSenal(async () => {
      await encolarIncidencia(incidencia(), null, PERSONA)
      // Con la misma hora se ordenan por id: la caja va después del pendiente.
      await caja('z-caja')
    })
    motor.iniciar()
    await motor.esperarInactivo()
    expect(await db.cola.get(PENDIENTE)).toMatchObject({
      estado: 'pendiente', intentos: 1, ultimoError: 'El servidor todavía no recibe pendientes. Se vuelve a intentar sola.', siguienteIntento: '2026-12-18T15:00:05.000Z',
    })
    expect((await db.cola.get('z-caja'))?.estado).toBe('enviado')

    rechazos.clear()
    await vi.advanceTimersByTimeAsync(5_000)
    await esperarA(async () => expect((await db.cola.get(PENDIENTE))?.estado).toBe('enviado'))
    expect(registros()).toHaveLength(2)
  })

  it('un pendiente rechazado no detiene a los demás; Reintentar lo vuelve a mandar', async () => {
    rechazos.set(PENDIENTE, { code: '22023', status: 400, message: 'La fecha no es válida.' })
    await sinSenal(async () => {
      await encolarIncidencia(incidencia(), null, PERSONA)
      await encolarIncidencia(incidencia({ id: OTRO }), null, PERSONA)
      await caja('caja-1')
    })
    await motor.intentar()
    expect(await db.cola.get(PENDIENTE)).toMatchObject({ estado: 'error', ultimoError: 'El servidor no aceptó un dato. Detalle: La fecha no es válida.' })
    expect([(await db.cola.get(OTRO))?.estado, (await db.cola.get('caja-1'))?.estado]).toEqual(['enviado', 'enviado'])
    rechazos.clear()
    await motor.reintentarAhora()
    expect((await db.cola.get(PENDIENTE))?.estado).toBe('enviado')
  })

  it('un movimiento de caja que siempre falla no deja sin salir a los cambios', async () => {
    rechazos.set('caja-1', { status: 503 })
    await sinSenal(async () => {
      await caja('caja-1')
      await encolarCambioIncidencia(cambio(), PERSONA)
    })
    await motor.alVolverSenal()
    await motor.alVolverSenal()
    expect((await db.cola.get(CAMBIO))?.estado).toBe('enviado')
  })

  it('si lo rechazado fue la foto, lo dice', async () => {
    servidor.control.fallosFoto.push(new ErrorTransporte('x', { status: 415, code: 'FOTO_RECHAZADA' }))
    const fotoId = await foto()
    await sinSenal(() => encolarIncidencia(incidencia(), fotoId, PERSONA))
    await motor.intentar()
    expect(await db.cola.get(PENDIENTE)).toMatchObject({ estado: 'error', ultimoError: MENSAJES_REGISTRO.fotoRechazada, fotoRechazada: true })
    expect(registros()).toEqual([])
  })

  it('los avisos no hablan de capturas ni de rutinas, y se reintenta lo mismo que en una captura', () => {
    for (const mensaje of Object.values(MENSAJES_REGISTRO)) expect(mensaje).not.toMatch(/captur|rutina|parvada/i)
    for (const error of [new TypeError('x'), { code: '42501' }, { code: 'PT401' }, { code: '23503' }, { code: '23514' }, { status: 503 }, { status: 401 }, { status: 409 }, null]) {
      expect(clasificarErrorDeRegistro(error)).toMatchObject({ reintentar: clasificarError(error).reintentar })
    }
  })

  it('el transporte real inserta por id sin sobrescribir y sin pedir la fila de regreso', async () => {
    const upsert = vi.fn(async () => ({ error: null as unknown, status: 201 }))
    const from = vi.fn(() => ({ upsert }))
    const real = crearTransporteSupabase(() => ({ from }) as unknown as SupabaseClient)
    await real.insertarRegistro!('incidencias', { id: PENDIENTE })
    expect(from).toHaveBeenCalledWith('incidencias')
    expect(upsert).toHaveBeenCalledWith({ id: PENDIENTE }, { onConflict: 'id', ignoreDuplicates: true })
    upsert.mockResolvedValueOnce({ error: { code: 'PGRST205', message: 'no existe' }, status: 404 })
    await expect(real.insertarRegistro!('incidencias', { id: PENDIENTE })).rejects.toMatchObject({ code: 'PGRST205', status: 404 })
  })

  it('a los 7 días se borran los enviados; lo que falta por enviar y la caja chica se quedan', async () => {
    const ahora = Date.parse('2026-12-18T15:00:00.000Z')
    const hace = (dias: number) => new Date(ahora - dias * 24 * 60 * 60_000).toISOString()
    const envio = (id: string, tipo: string, estadoCola: EstadoCola, enviadoEn?: string): EnvioCola => ({
      id, tipo, estado: estadoCola, intentos: 1, ultimoError: null, siguienteIntento: null, creadoEn: hace(20), payload: { autorId: PERSONA, fila: {}, enviadoEn },
    })
    await db.cola.bulkPut([
      envio('viejo', TIPO_INCIDENCIA, 'enviado', hace(8)),
      envio('cambio-viejo', TIPO_INCIDENCIA_CAMBIO, 'enviado', hace(8)),
      envio('reciente', TIPO_INCIDENCIA, 'enviado', hace(6)),
      envio('sin-enviar', TIPO_INCIDENCIA, 'pendiente'),
      envio('con-error', TIPO_INCIDENCIA_CAMBIO, 'error'),
      envio('caja', TIPO_CAJA_CHICA, 'enviado', hace(8)),
    ])
    await limpiarCapturasViejas(db, ahora)
    expect((await db.cola.toCollection().primaryKeys()).sort()).toEqual(['caja', 'con-error', 'reciente', 'sin-enviar'])
  })
})

describe('limpieza y «ayer»', () => {
  const ahora = Date.parse('2026-12-18T15:00:00.000Z')
  const dias = (n: number) => new Date(ahora - n * 24 * 60 * 60_000).toISOString()
  const fila = (cambios: Partial<CapturaLocal>): CapturaLocal => ({
    ...nuevaCaptura(),
    estado: 'enviada',
    intentos: 1,
    capturadoEn: `${cambios.fecha ?? '2026-12-18'}T14:00:00.000Z`,
    ...cambios,
  })

  it('conserva las enviadas 7 días y luego las limpia; borradores, pendientes y errores no se tocan', async () => {
    const fotoVieja = await guardarFoto(fotoFalsa(), { centroId: CENTRO, tomadaEn: dias(9), tomadaPor: PERSONA, campoId: 'foto' })
    const huerfana = await guardarFoto(fotoFalsa(), { centroId: CENTRO, tomadaEn: dias(8), tomadaPor: PERSONA, campoId: 'foto' })
    const reciente = await guardarFoto(fotoFalsa(), { centroId: CENTRO, tomadaEn: dias(1), tomadaPor: PERSONA, campoId: 'foto' })
    await db.capturas.bulkPut([
      fila({ id: 'vieja', enviadaEn: dias(8), fotoIds: [fotoVieja] }),
      fila({ id: 'seis-dias', enviadaEn: dias(6) }),
      fila({ id: 'borrador-viejo', estado: 'borrador', capturadoEn: dias(30) }),
      fila({ id: 'error-viejo', estado: 'error', capturadoEn: dias(30) }),
    ])
    expect(await limpiarCapturasViejas(db, ahora)).toBe(1)
    expect((await db.capturas.toCollection().primaryKeys()).sort()).toEqual(['borrador-viejo', 'error-viejo', 'seis-dias'])
    expect(await leerFoto(fotoVieja)).toBeUndefined()
    expect(await leerFoto(huerfana)).toBeUndefined()
    expect(await leerFoto(reciente)).toBeDefined()
  })

  it('conserva el comprobante de caja chica mientras el movimiento no se ha enviado', async () => {
    const foto = () => guardarFoto(fotoFalsa(), { centroId: CENTRO, tomadaEn: dias(9), tomadaPor: PERSONA, campoId: 'comprobante' })
    const envio = (id: string, estado: EstadoCola, fotoId: string): EnvioCola => ({
      id, tipo: TIPO_CAJA_CHICA, estado, intentos: 0, ultimoError: null, siguienteIntento: null, creadoEn: dias(9),
      payload: { movimiento: { id, centro_id: CENTRO }, fotoId, autorId: PERSONA },
    })
    const [pendiente, enviando, conError, enviado] = [await foto(), await foto(), await foto(), await foto()]
    await db.cola.bulkPut([
      envio('c1', 'pendiente', pendiente), envio('c2', 'enviando', enviando),
      envio('c3', 'error', conError), envio('c4', 'enviado', enviado),
    ])
    await limpiarCapturasViejas(db, ahora)
    for (const id of [pendiente, enviando, conError]) expect(await leerFoto(id)).toBeDefined()
    expect(await leerFoto(enviado)).toBeUndefined()
  })

  it('capturaAnterior busca sin señal en el celular: misma rutina y área, fecha anterior, sin borradores', async () => {
    await db.capturas.bulkPut([
      fila({ id: 'ayer', fecha: '2026-12-17', datos: { hembras: 121 } }),
      fila({ id: 'antier', fecha: '2026-12-16', datos: { hembras: 122 } }),
      fila({ id: 'borrador', fecha: '2026-12-17', estado: 'borrador', capturadoEn: '2026-12-17T23:00:00.000Z', datos: { hembras: 1 } }),
      fila({ id: 'otra-area', fecha: '2026-12-17', areaId: 'otra', datos: { hembras: 2 } }),
      fila({ id: 'hoy', fecha: '2026-12-18', datos: { hembras: 3 } }),
      // Otra versión de la misma rutina (R-02) también cuenta.
      fila({ id: 'pendiente-v2', plantillaId: 'otra-version', estado: 'pendiente', fecha: '2026-12-17', capturadoEn: '2026-12-17T20:00:00.000Z', datos: { hembras: 120 } }),
    ])
    const consulta = { plantillaId: PLANTILLA, plantillaCodigo: 'R-02', areaId: AREA, parvadaId: null, fecha: '2026-12-18' }
    expect(await capturaAnterior(consulta, { cliente: null })).toEqual({ hembras: 120 })
    expect(await capturaAnterior({ ...consulta, fecha: '2026-12-17' }, { cliente: null })).toEqual({ hembras: 122 })
    expect(await capturaAnterior({ ...consulta, fecha: '2026-12-16' }, { cliente: null })).toBeNull()
  })

  it('al enviar se guarda como «última conocida» y, con señal, gana lo más reciente del servidor', async () => {
    const c = nuevaCaptura({ fecha: '2026-12-16', datos: { hembras: 130 } })
    await encolarCaptura(c)
    await motor.esperarInactivo()
    // Aunque se limpie del celular, queda la última conocida.
    await db.capturas.clear()
    const consulta = { plantillaId: PLANTILLA, areaId: AREA, parvadaId: null, fecha: '2026-12-18' }
    expect(await capturaAnterior(consulta, { cliente: null })).toEqual({ hembras: 130 })
    // En el servidor cuentan todas las versiones de la rutina que hay en el celular, y ninguna otra rutina.
    await db.plantillas.bulkPut([
      { id: PLANTILLA, codigo: 'R-02', version: 2, vigente: true },
      { id: 'version-anterior', codigo: 'R-02', version: 1, vigente: false },
      { id: 'otra-rutina', codigo: 'R-03', version: 1, vigente: true },
    ] as PlantillaGuardada[])

    const filtros: string[] = []
    const consultaFalsa = {
      select: (cols: string) => (filtros.push(`select ${cols}`), consultaFalsa),
      eq: (c: string, v: unknown) => (filtros.push(`eq ${c} ${String(v)}`), consultaFalsa),
      in: (c: string, v: unknown[]) => (filtros.push(`in ${c} ${[...v].sort().join(' ')}`), consultaFalsa),
      is: (c: string, v: unknown) => (filtros.push(`is ${c} ${String(v)}`), consultaFalsa),
      lt: (c: string, v: unknown) => (filtros.push(`lt ${c} ${String(v)}`), consultaFalsa),
      order: () => consultaFalsa,
      limit: async () => ({ data: [{ fecha: '2026-12-17', capturado_en: '2026-12-17T14:00:00Z', datos: { hembras: 128 } }], error: null }),
    }
    const cliente = { from: () => consultaFalsa } as unknown as SupabaseClient
    expect(await capturaAnterior(consulta, { cliente, enLinea: true })).toEqual({ hembras: 128 })
    expect(filtros).toEqual([
      'select fecha, datos, capturado_en',
      `in plantilla_id ${[PLANTILLA, 'version-anterior'].sort().join(' ')}`,
      'lt fecha 2026-12-18',
      `eq area_id ${AREA}`,
      'is parvada_id null',
    ])
    // Y queda guardada para la próxima vez sin señal.
    expect(await capturaAnterior(consulta, { cliente: null })).toEqual({ hembras: 128 })
  })
})

describe('fotos comprimidas', () => {
  it('solo se acepta lo que el bucket recibe: jpeg, png o webp de hasta 5 MB', () => {
    expect(fotoAceptable(new Blob([new Uint8Array(10)], { type: 'image/jpeg' }))).toBe(true)
    expect(fotoAceptable(new Blob([new Uint8Array(10)], { type: 'image/heic' }))).toBe(false)
    expect(fotoAceptable(new Blob([new Uint8Array(6 * 1024 * 1024)], { type: 'image/jpeg' }))).toBe(false)
    expect(fotoAceptable(new Blob([], { type: 'image/png' }))).toBe(false)
  })

  afterEach(() => vi.unstubAllGlobals())

  it('si el navegador no puede comprimir, guarda la foto original', async () => {
    const original = fotoFalsa(300_000)
    expect(await comprimirFoto(original)).toBe(original)
    vi.stubGlobal('createImageBitmap', async () => {
      throw new Error('formato no soportado')
    })
    expect(await comprimirFoto(original)).toBe(original)
  })

  it('con exigirRedibujo nunca sale la original: o se redibuja o falla', async () => {
    const ligera = fotoFalsa(1_000)
    await expect(comprimirFoto(ligera, { exigirRedibujo: true })).rejects.toThrow()
    vi.stubGlobal('createImageBitmap', async () => ({ width: 40, height: 30, close: () => undefined }))
    const redibujada = new Blob([new Uint8Array(2_000)], { type: 'image/jpeg' })
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        getContext = () => ({ fillStyle: '', fillRect: () => undefined, drawImage: () => undefined })
        convertToBlob = async () => redibujada
      },
    )
    expect(await comprimirFoto(ligera, { exigirRedibujo: true })).toBe(redibujada)
    expect(await comprimirFoto(ligera)).toBe(ligera)
  })

  it('reduce a 1600 px del lado mayor y baja la calidad hasta acercarse a ~200 KB', async () => {
    const dibujos: number[][] = []
    const calidades: number[] = []
    let cerrada = false
    vi.stubGlobal('createImageBitmap', async () => ({ width: 4000, height: 3000, close: () => (cerrada = true) }))
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        width: number
        height: number
        constructor(width: number, height: number) {
          this.width = width
          this.height = height
        }
        getContext() {
          return { fillStyle: '', fillRect: () => undefined, drawImage: (_i: unknown, ...r: number[]) => dibujos.push(r) }
        }
        async convertToBlob({ quality }: { quality: number }) {
          calidades.push(quality)
          // Más calidad, más peso: 0.8 → 400 KB, 0.65 → 325 KB, 0.5 → 250 KB.
          return new Blob([new Uint8Array(Math.round(quality * 500_000))], { type: 'image/jpeg' })
        }
      },
    )
    const resultado = await comprimirFoto(fotoFalsa(3_000_000))
    expect(dibujos[0]).toEqual([0, 0, 1600, 1200])
    expect(calidades).toEqual([0.8, 0.65, 0.5])
    expect(resultado.type).toBe('image/jpeg')
    expect(resultado.size).toBe(250_000)
    expect(cerrada).toBe(true)
  })
})

describe('useEstadoCola', () => {
  it('cuenta en vivo lo que falta por enviar y lo que tiene error', async () => {
    senal = false
    const { result } = renderHook(() => useEstadoCola())
    expect(result.current.porEnviar).toBe(0)
    await act(async () => {
      await encolarCaptura(nuevaCaptura())
      await motor.esperarInactivo()
    })
    await esperarA(() => expect(result.current.porEnviar).toBe(1))
    expect(result.current.conError).toBe(0)
    expect(result.current.enviando).toBe(false)
    expect(motor.iniciado).toBe(true)

    servidor.control.fallosRpc.push({ code: '42501' })
    senal = true
    await act(async () => {
      await motor.alVolverSenal()
    })
    await esperarA(() => expect(result.current.conError).toBe(1))
    expect(result.current.porEnviar).toBe(1)
    expect(result.current.ultimoIntento).toBeTruthy()
  })
})
