/**
 * Llaves que Supabase pone en el entorno de las Edge Functions. Las nuevas llegan como un
 * diccionario JSON ({"default": "sb_secret_..."}); las anteriores (ANON y SERVICE_ROLE) quedan de
 * respaldo mientras Supabase las retira. Nunca se escriben en el repositorio ni en los registros.
 */
type LeerVariable = (nombre: string) => string | undefined

function deDiccionario(texto: string | undefined): string | undefined {
  if (!texto) return undefined
  try {
    const llave = (JSON.parse(texto) as Record<string, unknown> | null)?.default
    return typeof llave === 'string' && llave !== '' ? llave : undefined
  } catch {
    return undefined
  }
}

export function llavePublica(leer: LeerVariable): string | undefined {
  return deDiccionario(leer('SUPABASE_PUBLISHABLE_KEYS')) ?? leer('SUPABASE_ANON_KEY')
}

export function llaveServicio(leer: LeerVariable): string | undefined {
  return deDiccionario(leer('SUPABASE_SECRET_KEYS')) ?? leer('SUPABASE_SERVICE_ROLE_KEY')
}
