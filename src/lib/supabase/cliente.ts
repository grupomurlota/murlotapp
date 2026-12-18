import { createClient, type SupabaseClient } from '@supabase/supabase-js'

/**
 * Cliente único de Supabase para la app.
 *
 * Solo usa la llave publicable (protegida por los permisos por fila).
 * La llave secreta nunca llega al navegador: vive solo en las Edge Functions.
 * Si faltan las variables, no se lanza un error: `configurado` queda en false
 * y la app muestra la pantalla "Falta configurar la conexión".
 */
const url = (import.meta.env.VITE_SUPABASE_URL ?? '').trim()
const llavePublicable = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '').trim()

/** Llave de localStorage donde supabase-js guarda la sesión (también la lee `sesion.tsx` sin señal). */
export const CLAVE_SESION = 'murlotapp.sesion'

export const configurado: boolean = url !== '' && llavePublicable !== ''

export const supabase: SupabaseClient | null = configurado
  ? createClient(url, llavePublicable, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        // Sin enlaces mágicos ni OAuth en el piloto: solo correo o usuario y contraseña.
        detectSessionInUrl: false,
        storageKey: CLAVE_SESION,
      },
    })
  : null
