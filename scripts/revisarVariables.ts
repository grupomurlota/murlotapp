/**
 * Revisa las variables antes de publicar en producción (lo llama vite.config.ts).
 *
 * Sin las variables de Supabase la app entra en modo demostración: en producción eso haría que el
 * personal capturara datos reales que nunca salen de su celular. Por eso ahí el build falla.
 * En vistas previas y en la computadora no se exige: sin variables se ve la demostración.
 */
type Entorno = Record<string, string | undefined>

/** La llave secreta quedaría a la vista de cualquiera en el navegador. */
function esLlaveSecreta(llave: string): boolean {
  if (llave.startsWith('sb_secret_')) return true
  const cuerpo = llave.split('.')[1]
  if (!cuerpo) return false
  try {
    return (JSON.parse(atob(cuerpo.replace(/-/g, '+').replace(/_/g, '/'))) as { role?: string }).role === 'service_role'
  } catch {
    return false
  }
}

/** Mensaje del problema, o null si se puede publicar. Nunca incluye el valor de la llave. */
export function problemaDeVariables(entorno: Entorno): string | null {
  const url = (entorno.VITE_SUPABASE_URL ?? '').trim()
  const llave = (entorno.VITE_SUPABASE_PUBLISHABLE_KEY ?? '').trim()
  if (esLlaveSecreta(llave)) {
    return 'VITE_SUPABASE_PUBLISHABLE_KEY trae la llave SECRETA de Supabase. Usa la publicable (sb_publishable_…) y cambia la secreta en Supabase.'
  }
  if (entorno.VERCEL_ENV !== 'production') return null
  if ((entorno.VITE_MODO_DEMO ?? '').trim() === '1') return 'VITE_MODO_DEMO=1 no se permite en producción: los datos no llegarían al servidor.'
  if (!url || !llave) return 'Faltan VITE_SUPABASE_URL o VITE_SUPABASE_PUBLISHABLE_KEY en producción (Vercel → Settings → Environment Variables).'
  if (!/^https:\/\/[^\s/]+$/.test(url.replace(/\/$/, ''))) return 'VITE_SUPABASE_URL debe ser como https://abcd.supabase.co, sin nada después.'
  return null
}
