import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { vi } from 'vitest'
import type { EstadoAcceso } from '../../src/lib/supabase/estadoAcceso'

/** Datos inventados para pruebas (nunca personas reales). */
export const UID_PRUEBA = '00000000-0000-4000-8000-000000000001'

export function crearSesionFalsa({ mustChangePassword = false, uid = UID_PRUEBA } = {}): Session {
  return {
    access_token: 'token-de-prueba',
    refresh_token: 'refresco-de-prueba',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    token_type: 'bearer',
    user: {
      id: uid,
      email: 'ana.prueba@ejemplo.test',
      aud: 'authenticated',
      created_at: '2026-01-01T00:00:00Z',
      app_metadata: mustChangePassword ? { must_change_password: true } : {},
      user_metadata: {},
    },
  } as Session
}

export type Respuesta = { data: unknown; error: unknown }

/** Lo que responde `mi_estado_de_acceso()` para ese estado. */
export function respuestaEstado(estado: string, cambios: Partial<EstadoAcceso> = {}): Respuesta {
  return { data: { estado, contrasena_vence_en: null, contrasena_vencida: false, segundo_paso: 'no_requerido', ...cambios }, error: null }
}

/** Lo que responde Supabase cuando la función todavía no está en la base. */
export const RESPUESTA_SIN_FUNCION: Respuesta = { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }

/**
 * Consulta encadenable mínima que responde con filas fijas (o con un error). Debe tener todos los
 * filtros que usa la app: si falta uno, la lista de consultas de `Promise.all` se corta a medias y
 * el error de las que ya salieron queda sin atender (vitest termina en error aunque todo pase).
 */
function consultaFalsa(
  filas: unknown[],
  error: unknown = null,
  espera: Promise<void> = Promise.resolve(),
  anotar: (filas: unknown) => void = () => {},
) {
  const respuesta = (data: unknown): Promise<Respuesta> => espera.then(() => (error ? { data: null, error } : { data, error: null }))
  const consulta = {
    select: () => consulta,
    eq: () => consulta,
    in: () => consulta,
    is: () => consulta,
    gte: () => consulta,
    lt: () => consulta,
    lte: () => consulta,
    order: () => consulta,
    limit: () => consulta,
    like: () => consulta,
    range: () => consulta,
    upsert: (nuevas: unknown) => {
      anotar(nuevas)
      return consulta
    },
    maybeSingle: () => respuesta(filas[0] ?? null),
    then: (alResolver: (r: Respuesta) => unknown, alFallar?: (e: unknown) => unknown) =>
      respuesta(filas).then(alResolver, alFallar),
  }
  return consulta
}

/** Error de red como el que da supabase-js sin señal (inventado para pruebas). */
export const ERROR_SIN_SENAL = { name: 'AuthRetryableFetchError', status: 0, message: 'Failed to fetch' }

interface Opciones {
  sesion?: Session | null
  tablas?: Record<string, unknown[]>
  /** Sesión que devuelve refreshSession (por defecto, la misma sin must_change_password). */
  sesionRefrescada?: Session
  /** Si se indica, getSession responde `session: null` con este error (por ejemplo, sin señal). */
  errorGetSession?: unknown
  /** Si se indica, las consultas a tablas y la del estado de la cuenta fallan con este error (se puede cambiar con `control`). */
  errorConsultas?: unknown
  /** Estado de la cuenta que responde `mi_estado_de_acceso()` (por omisión, «activa»). */
  estadoAcceso?: string
}

/** Lo que se puede cambiar a media prueba. */
interface Control {
  errorConsultas: unknown
  estadoAcceso: string
  tablas: Record<string, unknown[]>
  /** Lo que la app mandó guardar con `upsert`, en orden (no cambia `tablas`). */
  escritos: { tabla: string; filas: unknown }[]
  /** Respuesta fija por nombre de función; manda sobre lo demás. */
  respuestasRpc: Record<string, Respuesta>
  /** Lo que cambia en la base cuando `marcar_contrasena_cambiada` sale bien. */
  alMarcar: (() => void) | null
  /** La siguiente consulta a esa tabla contesta, con los datos de cuando se pidió, hasta que termine la promesa. */
  esperas: Record<string, Promise<void>>
  /** `signOut` espera esto antes de quitar la sesión del celular (si se rechaza, no la quita). */
  antesDeCerrar: Promise<void> | null
  /** `signOut` ya quitó la sesión y avisó, pero su petición al servidor sigue en camino hasta que esto termine. */
  despuesDeCerrar: Promise<void> | null
}

export function crearClienteFalso({ sesion = null, tablas = {}, sesionRefrescada, errorGetSession, errorConsultas, estadoAcceso = 'activa' }: Opciones = {}) {
  let sesionActual = sesion
  const control: Control = { errorConsultas: errorConsultas ?? null, estadoAcceso, tablas, escritos: [], respuestasRpc: {}, alMarcar: null, esperas: {}, antesDeCerrar: null, despuesDeCerrar: null }
  const oyentes = new Set<(evento: string, s: Session | null) => void>()
  const avisar = (evento: string) => oyentes.forEach((o) => o(evento, sesionActual))

  const auth = {
    getSession: vi.fn(async () =>
      errorGetSession ? { data: { session: null }, error: errorGetSession } : { data: { session: sesionActual }, error: null },
    ),
    onAuthStateChange: vi.fn((oyente: (evento: string, s: Session | null) => void) => {
      oyentes.add(oyente)
      return { data: { subscription: { unsubscribe: () => oyentes.delete(oyente) } } }
    }),
    signInWithPassword: vi.fn(async (_datos: { email: string; password: string }) => ({
      data: { user: null, session: null },
      error: { name: 'AuthApiError', code: 'invalid_credentials', status: 400, message: 'Invalid login credentials' } as unknown,
    })),
    updateUser: vi.fn(async (_datos: { password: string }) => ({ data: { user: sesionActual?.user ?? null }, error: null as unknown })),
    refreshSession: vi.fn(async () => {
      sesionActual = sesionRefrescada ?? crearSesionFalsa({ uid: sesionActual?.user.id })
      avisar('TOKEN_REFRESHED')
      return { data: { session: sesionActual, user: sesionActual.user }, error: null }
    }),
    signOut: vi.fn(async () => {
      await control.antesDeCerrar
      sesionActual = null
      avisar('SIGNED_OUT')
      await control.despuesDeCerrar
      return { error: null }
    }),
  }

  const from = vi.fn((tabla: string) => {
    const espera = control.esperas[tabla]
    delete control.esperas[tabla]
    return consultaFalsa(control.tablas[tabla] ?? [], control.errorConsultas, espera, (filas) => control.escritos.push({ tabla, filas }))
  })
  const rpc = vi.fn(async (nombre: string): Promise<Respuesta> => {
    const fija = control.respuestasRpc[nombre]
    if (fija) return fija
    if (nombre === 'mi_estado_de_acceso') {
      return control.errorConsultas ? { data: null, error: control.errorConsultas } : respuestaEstado(control.estadoAcceso)
    }
    if (nombre === 'marcar_contrasena_cambiada') control.alMarcar?.()
    // Las cuentas de prueba son del equipo, salvo que la prueba diga otra cosa.
    if (nombre === 'soy_cuenta_de_cliente') return { data: false, error: null }
    return { data: null, error: null }
  })
  const cliente = { auth, from, rpc, schema: vi.fn((_esquema: string) => ({ from })) }

  /** Otra persona entra en este celular. */
  const entrarComo = (nueva: Session) => {
    sesionActual = nueva
    avisar('SIGNED_IN')
  }

  /** Un aviso suelto de supabase-js con esa sesión. */
  const emitir = (evento: string, s: Session | null) => oyentes.forEach((o) => o(evento, s))

  return { cliente, comoSupabase: cliente as unknown as SupabaseClient, control, entrarComo, emitir }
}

/** Membresía vigente inventada. */
export function membresia(rol: string, centroId: string | null = null, uid = UID_PRUEBA) {
  return {
    id: `m-${rol}-${centroId ?? 'red'}`,
    persona_id: uid,
    rol,
    centro_id: centroId,
    organizacion_id: null,
    desde: '2026-01-01',
    hasta: null,
  }
}
