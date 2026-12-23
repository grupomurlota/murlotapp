import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { crearClienteDiferido } from '../demo/clienteDiferido'
import { redDeSupabase } from './red'

/**
 * Cliente único de Supabase para la app.
 *
 * Solo usa la llave publicable (protegida por los permisos por fila).
 * La llave secreta nunca llega al navegador: vive solo en las Edge Functions.
 *
 * Modo demostración (docs/TECNICO-PILOTO.md §10): si faltan las variables o si
 * `VITE_MODO_DEMO=1`, el cliente es el de demostración (PGlite con datos inventados en este
 * dispositivo). Se carga con import() dinámico la primera vez que se usa: con las variables
 * reales configuradas, ni ese código ni PGlite se descargan.
 */
const url = (import.meta.env.VITE_SUPABASE_URL ?? '').trim()
const llavePublicable = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '').trim()
const hayConfiguracion = url !== '' && llavePublicable !== ''

/** Llave de localStorage donde supabase-js guarda la sesión (también la lee `sesion.tsx` sin señal). */
export const CLAVE_SESION = 'murlotapp.sesion'

/** true si la app corre con la base local de demostración en lugar de Supabase. */
export const modoDemo: boolean = (import.meta.env.VITE_MODO_DEMO ?? '').trim() === '1' || !hayConfiguracion

/**
 * Hay un cliente con qué trabajar. En modo demostración también (la base local), así que no sale
 * la pantalla "Falta configurar la conexión"; esa pantalla queda para `App` sin cliente.
 */
export const configurado: boolean = hayConfiguracion || modoDemo

export const supabase: SupabaseClient | null = modoDemo
  ? crearClienteDiferido<SupabaseClient>(() => import('../demo/clienteDemo').then((m) => m.obtenerClienteDemo()))
  : createClient(url, llavePublicable, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        // Sin enlaces mágicos ni OAuth en el piloto: solo correo o usuario y contraseña.
        detectSessionInUrl: false,
        storageKey: CLAVE_SESION,
      },
      // Para que «Salir» pueda cortar una renovación de la sesión que no contesta (`red.ts`).
      global: { fetch: redDeSupabase() },
    })
