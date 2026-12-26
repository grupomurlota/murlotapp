import type { SupabaseClient } from '@supabase/supabase-js'
import { BUCKET_PORTAL } from '../dominio/casos'
import { leerEstadoAcceso, type EstadoAcceso } from '../supabase/estadoAcceso'
import type { ResultadoEnvioCaptura } from './db'
import { CODIGO_FOTO_RECHAZADA, ErrorTransporte } from './errores'

/**
 * Lo que recibe la RPC `public.enviar_captura(p jsonb)` (migración 0006).
 * Nombres en snake_case, como en la base. `id` es el UUID creado en el celular: reenviar nunca duplica.
 */
export interface PayloadCaptura {
  id: string
  tarea_id: string | null
  centro_id: string
  plantilla_id: string
  plantilla_version: number
  plantilla_codigo: string
  fecha: string
  area_id: string | null
  parvada_id: string | null
  datos: Record<string, unknown>
  campos_actualizados_en: Record<string, string>
  /** Rutas en el bucket `evidencias`, ya subidas. */
  fotos: string[]
  /**
   * Fecha y hora de cada foto y su campo (RF-CEN-06), en el mismo orden que `fotos`. La base las
   * guarda en `capturas.fotos_meta`; quién la tomó lo fija el servidor con la sesión (`auth.uid()`).
   */
  fotos_meta: { ruta: string; campo_id: string | null; tomada_en: string }[]
  /** Hora del celular (ISO). */
  capturado_en: string
  /**
   * Identificador de este celular (ver `idDispositivo`). La RPC lo usa para saber si un cambio llegó
   * de otro celular y dejar constancia del conflicto (RF-CEN-05).
   */
  dispositivo: string | null
  /** `auth.uid()` de quien capturó. No va si la captura es de una versión anterior, que no lo guardaba. */
  autor_id?: string
}

/**
 * Capa de transporte inyectable (docs/TECNICO-PILOTO.md §5): las pruebas la cambian por una falsa
 * para simular pérdida de señal, errores 5xx y respuestas perdidas.
 * Los envíos lanzan un error si fallan (ver `clasificarError`).
 */
export interface Transporte {
  /**
   * Sube una foto sin sobrescribir. Si ya existía (reintento), responde 'ya_existia'. `autorId` es quien
   * hizo la captura; se guarda en los metadatos de la foto. Por omisión va al bucket `evidencias`; en el del portal,
   * que leen los clientes, va sin metadatos.
   */
  subirFoto(ruta: string, blob: Blob, autorId?: string | null, bucket?: string): Promise<'ok' | 'ya_existia'>
  /** Llama a la RPC idempotente. */
  enviarCaptura(payload: PayloadCaptura): Promise<ResultadoEnvioCaptura>
  /**
   * `auth.uid()` de la sesión con la que se va a enviar, o nulo si no hay sesión. El motor solo manda
   * las capturas de esa persona. Si el transporte no lo implementa (pruebas), no se filtra.
   */
  usuarioActual?(): Promise<string | null>
  /**
   * Estado de la cuenta con la que se va a enviar, según la base. Nulo si la base todavía no tiene esa
   * consulta: cuenta como activa. Lanza si no se pudo preguntar.
   */
  estadoAcceso?(): Promise<EstadoAcceso | null>
  /**
   * Registra un movimiento de caja chica en `finanzas.movimientos_caja` (RF-CEN-14), idempotente por
   * id: reenviar el mismo movimiento no lo duplica.
   */
  registrarCaja?(movimiento: MovimientoCajaEnvio): Promise<void>
  /** Inserta un pendiente del centro o un cambio, idempotente por id: reenviar la misma fila no la duplica. */
  insertarRegistro?(tabla: TablaRegistro, fila: Record<string, unknown>): Promise<void>
  /** Llama a `registrar_entrega`. Repetir el propio envío no duplica: la entrega se reconoce por su pedido y su fecha. */
  registrarEntrega?(p: object): Promise<void>
}

export type TablaRegistro = 'incidencias' | 'incidencias_cambios'

/** Movimiento de caja chica tal como se inserta en finanzas. */
export interface MovimientoCajaEnvio {
  id: string
  centro_id: string
  fecha: string
  concepto: string
  categoria: string
  tipo: 'ingreso' | 'gasto'
  monto: number
  comprobante_ruta: string
  /** `auth.uid()` de quien lo capturó. No va si se guardó sin autor. */
  creado_por?: string
}

export const BUCKET_EVIDENCIAS = 'evidencias'

interface ErrorStorage {
  message?: unknown
  status?: unknown
  statusCode?: unknown
  name?: unknown
}

/** Esa ruta ya tenía archivo: la subida anterior sí llegó. */
export function yaExiste(error: ErrorStorage): boolean {
  const mensaje = typeof error.message === 'string' ? error.message : ''
  return (
    String(error.statusCode ?? '') === '409' ||
    error.status === 409 ||
    /already exists|duplicate/i.test(mensaje)
  )
}

/**
 * Storage responde casi todo como HTTP 400 y pone el código verdadero en `statusCode` (403, 423,
 * 503…): ese manda. Un token vencido llega como 403, igual que un permiso negado; por el mensaje se
 * distingue y se trata como sesión vencida (401), que se reintenta sola.
 */
function statusDe(error: ErrorStorage): number | null {
  const real = Number(error.statusCode)
  const status = Number.isInteger(real) && real >= 400 && real <= 599 ? real : typeof error.status === 'number' ? error.status : null
  const mensaje = typeof error.message === 'string' ? error.message : ''
  if ((status === 403 || status === 400) && /\bjw[ts]\b|claim timestamp|"(exp|nbf|iat)" claim/i.test(mensaje)) return 401
  return status
}

const RESULTADOS = new Set(['creada', 'sin_cambios', 'fusionada'])

/** Normaliza lo que devuelve la RPC (objeto, fila en un arreglo o solo el id). */
export function normalizarResultado(data: unknown, idEnviado: string): ResultadoEnvioCaptura {
  const fila = Array.isArray(data) ? data[0] : data
  if (typeof fila === 'string') return { id: fila, resultado: 'creada', conflictos: 0 }
  if (fila && typeof fila === 'object') {
    const f = fila as Record<string, unknown>
    const resultado = typeof f.resultado === 'string' && RESULTADOS.has(f.resultado) ? f.resultado : 'creada'
    const conflictos = Number(f.conflictos ?? 0)
    return {
      id: typeof f.id === 'string' ? f.id : idEnviado,
      resultado: resultado as ResultadoEnvioCaptura['resultado'],
      conflictos: Number.isFinite(conflictos) ? conflictos : 0,
    }
  }
  // SUPUESTO: si la RPC no devuelve nada pero tampoco error, la captura quedó guardada.
  return { id: idEnviado, resultado: 'creada', conflictos: 0 }
}

/**
 * Transporte real sobre el cliente de la app (supabase-js o el de demostración: misma forma).
 * Recibe una función para tomar el cliente en el momento del envío (puede ser nulo sin configuración).
 */
export function crearTransporteSupabase(obtenerCliente: () => SupabaseClient | null): Transporte {
  const cliente = (): SupabaseClient => {
    const c = obtenerCliente()
    if (!c) throw new ErrorTransporte('No hay conexión con el servidor.', { status: 0 })
    return c
  }
  return {
    async subirFoto(ruta, blob, autorId, bucket = BUCKET_EVIDENCIAS) {
      const { error } = await cliente()
        .storage.from(bucket)
        .upload(ruta, blob, {
          upsert: false,
          contentType: blob.type || 'image/jpeg',
          ...(autorId && bucket !== BUCKET_PORTAL ? { metadata: { autor_id: autorId } } : {}),
        })
      if (!error) return 'ok'
      const e = error as ErrorStorage
      if (yaExiste(e)) return 'ya_existia'
      const status = statusDe(e)
      const mensaje = typeof e.message === 'string' ? e.message : ''
      // Formato o tamaño que el bucket no acepta: se le dice a la persona que es la foto.
      const fotoRechazada = status === 413 || status === 415 || /mime type|payload too large|maximum allowed size|exceeded the maximum/i.test(mensaje)
      // storage-js responde StorageUnknownError (sin status) cuando no hay red.
      throw new ErrorTransporte(mensaje || 'No se pudo subir la foto.', {
        status: status ?? 0,
        code: fotoRechazada ? CODIGO_FOTO_RECHAZADA : status === 403 ? '42501' : '',
      })
    },
    async registrarCaja(movimiento) {
      const { error, status } = await cliente()
        .schema('finanzas')
        .from('movimientos_caja')
        .upsert(movimiento, { onConflict: 'id', ignoreDuplicates: true })
      if (error) {
        const e = error as { message?: string; code?: string }
        throw new ErrorTransporte(e.message || 'No se pudo registrar el movimiento.', { status: status ?? 0, code: e.code ?? '' })
      }
    },
    async insertarRegistro(tabla, fila) {
      const { error, status } = await cliente().from(tabla).upsert(fila, { onConflict: 'id', ignoreDuplicates: true })
      if (error) {
        const e = error as { message?: string; code?: string }
        throw new ErrorTransporte(e.message || 'No se pudo guardar.', { status: status ?? 0, code: e.code ?? '' })
      }
    },
    async registrarEntrega(p) {
      const { error, status } = await cliente().rpc('registrar_entrega', { p })
      if (error) throw new ErrorTransporte(error.message || 'No se pudo guardar la entrega.', { status: status ?? 0, code: error.code ?? '' })
    },
    async usuarioActual() {
      const c = obtenerCliente()
      if (!c) return null
      const { data } = await c.auth.getSession()
      return data.session?.user?.id ?? null
    },
    async estadoAcceso() {
      return leerEstadoAcceso(cliente())
    },
    async enviarCaptura(payload) {
      const { data, error, status } = await cliente().rpc('enviar_captura', { p: payload })
      if (error) {
        throw new ErrorTransporte(error.message || 'No se pudo enviar la captura.', {
          code: error.code ?? '',
          status: typeof status === 'number' ? status : null,
        })
      }
      return normalizarResultado(data, payload.id)
    },
  }
}
