/**
 * `auth` del cliente de demostración, con la forma del de supabase-js (gotrue-js) para lo que usa
 * la app: getSession, getUser, onAuthStateChange, signInWithPassword, signOut, updateUser y
 * refreshSession.
 *
 * Las cuentas son las de auth.users de la base local (personas de demostración). La sesión se
 * guarda en localStorage ('murlotapp-demo-sesion'); app_metadata se lee de
 * auth.users.raw_app_meta_data, igual que el JWT de Supabase.
 */
import type { Session, User } from '@supabase/supabase-js'
import { CLAVE_SESION_DEMO, CONTRASENA_DEMO_BASE, alReiniciarDemo, type BaseDemo, type ContextoSql } from './baseLocal'

/** Contraseña de todas las personas de demostración (datos inventados, solo en este dispositivo). */
export const CONTRASENA_DEMO = CONTRASENA_DEMO_BASE

export type EventoAuthDemo = 'INITIAL_SESSION' | 'SIGNED_IN' | 'SIGNED_OUT' | 'TOKEN_REFRESHED' | 'USER_UPDATED'
type Oyente = (evento: EventoAuthDemo, sesion: Session | null) => void | Promise<void>

/** Error con la forma de AuthApiError / AuthSessionMissingError de supabase-js. */
export interface ErrorAuthDemo {
  name: string
  message: string
  status: number
  code: string
}

const DURACION_SESION_S = 60 * 60 * 24 * 365

const ERROR_CREDENCIALES: ErrorAuthDemo = {
  name: 'AuthApiError',
  message: 'Invalid login credentials',
  status: 400,
  code: 'invalid_credentials',
}

const ERROR_SIN_SESION: ErrorAuthDemo = {
  name: 'AuthSessionMissingError',
  message: 'Auth session missing!',
  status: 400,
  code: 'session_not_found',
}

interface FilaUsuario {
  id: string
  email: string | null
  raw_app_meta_data: Record<string, unknown> | null
  raw_user_meta_data: Record<string, unknown> | null
  created_at: string
  updated_at: string
}

const COLUMNAS_USUARIO = `id, email, coalesce(raw_app_meta_data, '{}'::jsonb) as raw_app_meta_data,
  coalesce(raw_user_meta_data, '{}'::jsonb) as raw_user_meta_data, created_at::text as created_at, updated_at::text as updated_at`

const SUPERUSUARIO: ContextoSql = { rol: 'superusuario', claims: {} }

function aUsuario(fila: FilaUsuario): User {
  return {
    id: fila.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: fila.email ?? undefined,
    email_confirmed_at: fila.created_at,
    phone: '',
    app_metadata: fila.raw_app_meta_data ?? {},
    user_metadata: fila.raw_user_meta_data ?? {},
    identities: [],
    created_at: fila.created_at,
    updated_at: fila.updated_at,
    is_anonymous: false,
  }
}

function aleatorio(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
}

function crearSesion(usuario: User): Session {
  const ahora = Math.floor(Date.now() / 1000)
  return {
    // Tokens inventados: el modo demostración no firma JWT, los claims se fijan en cada transacción.
    access_token: `demo.${aleatorio()}`,
    refresh_token: `demo-refresco.${aleatorio()}`,
    expires_in: DURACION_SESION_S,
    expires_at: ahora + DURACION_SESION_S,
    token_type: 'bearer',
    user: usuario,
  }
}

function leerSesion(): Session | null {
  try {
    const texto = globalThis.localStorage?.getItem(CLAVE_SESION_DEMO)
    if (!texto) return null
    const sesion = JSON.parse(texto) as Partial<Session> | null
    return sesion && typeof sesion.user?.id === 'string' ? (sesion as Session) : null
  } catch {
    return null
  }
}

function guardarSesion(sesion: Session | null): void {
  try {
    if (sesion) globalThis.localStorage?.setItem(CLAVE_SESION_DEMO, JSON.stringify(sesion))
    else globalThis.localStorage?.removeItem(CLAVE_SESION_DEMO)
  } catch {
    // Almacenamiento bloqueado: la sesión dura lo que la pestaña.
  }
}

export class AuthDemo {
  readonly #obtenerBase: () => Promise<BaseDemo>
  readonly #oyentes = new Set<Oyente>()
  /** Copia en memoria por si localStorage no está disponible. */
  #sesion: Session | null = leerSesion()

  constructor(obtenerBase: () => Promise<BaseDemo>) {
    this.#obtenerBase = obtenerBase
    alReiniciarDemo(() => {
      this.#sesion = null
      this.#avisar('SIGNED_OUT', null)
    })
  }

  #sesionActual(): Session | null {
    const guardada = leerSesion()
    if (guardada) this.#sesion = guardada
    else if (this.#sesion && globalThis.localStorage) this.#sesion = null
    return this.#sesion
  }

  #fijarSesion(sesion: Session | null): void {
    this.#sesion = sesion
    guardarSesion(sesion)
  }

  #avisar(evento: EventoAuthDemo, sesion: Session | null): void {
    for (const oyente of this.#oyentes) {
      try {
        void Promise.resolve(oyente(evento, sesion)).catch(() => undefined)
      } catch {
        // Un oyente con error no detiene a los demás.
      }
    }
  }

  async #leerUsuario(id: string): Promise<User | null> {
    const base = await this.#obtenerBase()
    const fila = await base.transaccion(SUPERUSUARIO, async (tx) => {
      const res = await tx.query<FilaUsuario>(`select ${COLUMNAS_USUARIO} from auth.users where id = $1::uuid`, [id])
      return res.rows[0] ?? null
    })
    return fila ? aUsuario(fila) : null
  }

  /** Rol y claims con que corren las consultas: los del JWT de Supabase. */
  contextoSql(): ContextoSql {
    const sesion = this.#sesionActual()
    if (!sesion) return { rol: 'anon', claims: { role: 'anon' } }
    return {
      rol: 'authenticated',
      claims: {
        sub: sesion.user.id,
        role: 'authenticated',
        aud: 'authenticated',
        email: sesion.user.email,
        app_metadata: sesion.user.app_metadata ?? {},
        user_metadata: sesion.user.user_metadata ?? {},
        exp: sesion.expires_at,
      },
    }
  }

  usuarioActual(): User | null {
    return this.#sesionActual()?.user ?? null
  }

  async getSession(): Promise<{ data: { session: Session | null }; error: null }> {
    return { data: { session: this.#sesionActual() }, error: null }
  }

  async getUser(): Promise<{ data: { user: User | null }; error: ErrorAuthDemo | null }> {
    const sesion = this.#sesionActual()
    if (!sesion) return { data: { user: null }, error: ERROR_SIN_SESION }
    const usuario = await this.#leerUsuario(sesion.user.id)
    if (!usuario) return { data: { user: null }, error: { ...ERROR_SIN_SESION, message: 'User not found', code: 'user_not_found' } }
    return { data: { user: usuario }, error: null }
  }

  onAuthStateChange(oyente: Oyente): { data: { subscription: { id: string; callback: Oyente; unsubscribe: () => void } } } {
    this.#oyentes.add(oyente)
    // Como supabase-js: el primer aviso es INITIAL_SESSION, fuera de la llamada.
    setTimeout(() => {
      if (!this.#oyentes.has(oyente)) return
      try {
        void Promise.resolve(oyente('INITIAL_SESSION', this.#sesionActual())).catch(() => undefined)
      } catch {
        // Sin efecto en los demás oyentes.
      }
    }, 0)
    return {
      data: {
        subscription: {
          id: aleatorio(),
          callback: oyente,
          unsubscribe: () => {
            this.#oyentes.delete(oyente)
          },
        },
      },
    }
  }

  async signInWithPassword(credenciales: {
    email?: string
    phone?: string
    password: string
  }): Promise<{ data: { user: User | null; session: Session | null }; error: ErrorAuthDemo | null }> {
    const email = (credenciales.email ?? '').trim().toLowerCase()
    const contrasena = credenciales.password ?? ''
    if (!email || !contrasena) return { data: { user: null, session: null }, error: ERROR_CREDENCIALES }
    const base = await this.#obtenerBase()
    const fila = await base.transaccion(SUPERUSUARIO, async (tx) => {
      // SUPUESTO: la contraseña de demostración siempre funciona (los botones por persona la usan),
      // aunque la persona haya puesto otra; la nueva también funciona.
      const res = await tx.query<FilaUsuario>(
        `select ${COLUMNAS_USUARIO} from auth.users
          where lower(email) = $1
            and ($2::text = $3::text or encrypted_password = md5(id::text || ':' || $2::text))`,
        [email, contrasena, CONTRASENA_DEMO],
      )
      return res.rows[0] ?? null
    })
    if (!fila) return { data: { user: null, session: null }, error: ERROR_CREDENCIALES }
    const sesion = crearSesion(aUsuario(fila))
    this.#fijarSesion(sesion)
    this.#avisar('SIGNED_IN', sesion)
    return { data: { user: sesion.user, session: sesion }, error: null }
  }

  async signOut(_opciones?: { scope?: 'global' | 'local' | 'others' }): Promise<{ error: null }> {
    this.#fijarSesion(null)
    this.#avisar('SIGNED_OUT', null)
    return { error: null }
  }

  async updateUser(cambios: {
    password?: string
    data?: Record<string, unknown>
    email?: string
  }): Promise<{ data: { user: User | null }; error: ErrorAuthDemo | null }> {
    const sesion = this.#sesionActual()
    if (!sesion) return { data: { user: null }, error: ERROR_SIN_SESION }
    const base = await this.#obtenerBase()
    const resultado = await base.transaccion(SUPERUSUARIO, async (tx) => {
      if (cambios.password !== undefined) {
        const igual = await tx.query<{ igual: boolean }>(
          `select encrypted_password = md5(id::text || ':' || $2::text) as igual from auth.users where id = $1::uuid`,
          [sesion.user.id, cambios.password],
        )
        if (igual.rows[0]?.igual) return 'misma' as const
        // Cambia la huella de encrypted_password: así marcar_contrasena_cambiada (0003) ve que ya no es la temporal.
        await tx.query(
          `update auth.users set encrypted_password = md5(id::text || ':' || $2::text), updated_at = now() where id = $1::uuid`,
          [sesion.user.id, cambios.password],
        )
      }
      if (cambios.data) {
        await tx.query(
          `update auth.users set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || $2::text::jsonb,
                  updated_at = now()
            where id = $1::uuid`,
          [sesion.user.id, JSON.stringify(cambios.data)],
        )
      }
      const res = await tx.query<FilaUsuario>(`select ${COLUMNAS_USUARIO} from auth.users where id = $1::uuid`, [sesion.user.id])
      return res.rows[0] ?? null
    })
    if (resultado === 'misma') {
      return {
        data: { user: null },
        error: {
          name: 'AuthApiError',
          message: 'New password should be different from the old password.',
          status: 422,
          code: 'same_password',
        },
      }
    }
    if (!resultado) return { data: { user: null }, error: { ...ERROR_SIN_SESION, message: 'User not found', code: 'user_not_found' } }
    const usuario = aUsuario(resultado)
    // Como en Supabase, la sesión conserva el app_metadata del token hasta refreshSession().
    const nueva: Session = { ...sesion, user: { ...usuario, app_metadata: sesion.user.app_metadata } }
    this.#fijarSesion(nueva)
    this.#avisar('USER_UPDATED', nueva)
    return { data: { user: nueva.user }, error: null }
  }

  async refreshSession(): Promise<{ data: { session: Session | null; user: User | null }; error: ErrorAuthDemo | null }> {
    const sesion = this.#sesionActual()
    if (!sesion) return { data: { session: null, user: null }, error: ERROR_SIN_SESION }
    const usuario = await this.#leerUsuario(sesion.user.id)
    if (!usuario) {
      this.#fijarSesion(null)
      this.#avisar('SIGNED_OUT', null)
      return { data: { session: null, user: null }, error: { ...ERROR_SIN_SESION, message: 'User not found', code: 'user_not_found' } }
    }
    const nueva = crearSesion(usuario)
    this.#fijarSesion(nueva)
    this.#avisar('TOKEN_REFRESHED', nueva)
    return { data: { session: nueva, user: usuario }, error: null }
  }
}
