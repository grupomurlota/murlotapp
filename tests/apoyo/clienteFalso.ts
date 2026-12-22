import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { vi } from 'vitest'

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

type Respuesta = { data: unknown; error: unknown }

/**
 * Consulta encadenable mínima que responde con filas fijas (o con un error). Debe tener todos los
 * filtros que usa la app: si falta uno, la lista de consultas de `Promise.all` se corta a medias y
 * el error de las que ya salieron queda sin atender (vitest termina en error aunque todo pase).
 */
function consultaFalsa(filas: unknown[], error: unknown = null) {
  const consulta = {
    select: () => consulta,
    eq: () => consulta,
    is: () => consulta,
    gte: () => consulta,
    order: () => consulta,
    limit: () => consulta,
    like: () => consulta,
    range: () => consulta,
    maybeSingle: () => Promise.resolve<Respuesta>(error ? { data: null, error } : { data: filas[0] ?? null, error: null }),
    then: (alResolver: (r: Respuesta) => unknown, alFallar?: (e: unknown) => unknown) =>
      Promise.resolve<Respuesta>(error ? { data: null, error } : { data: filas, error: null }).then(alResolver, alFallar),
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
  /** Si se indica, todas las consultas a tablas fallan con este error (se puede cambiar con `control`). */
  errorConsultas?: unknown
}

export function crearClienteFalso({ sesion = null, tablas = {}, sesionRefrescada, errorGetSession, errorConsultas }: Opciones = {}) {
  let sesionActual = sesion
  const control = { errorConsultas: errorConsultas ?? null }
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
      sesionActual = null
      avisar('SIGNED_OUT')
      return { error: null }
    }),
  }

  const cliente = {
    auth,
    from: vi.fn((tabla: string) => consultaFalsa(tablas[tabla] ?? [], control.errorConsultas)),
    rpc: vi.fn(async (_nombre: string) => ({ data: null, error: null as unknown })),
  }

  return { cliente, comoSupabase: cliente as unknown as SupabaseClient, control }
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
