/**
 * Red del cliente de Supabase.
 *
 * Deja pasar todas las peticiones tal cual. Solo las que renuevan el token de la sesión se pueden
 * cortar: supabase-js hace una cosa a la vez con la sesión, así que mientras una renovación no
 * contesta, quien entre después en el mismo celular se queda esperándola.
 */

/** Cómo cortar cada renovación que sigue en camino. */
const enCurso = new Set<() => void>()

function esRenovacion(entrada: RequestInfo | URL): boolean {
  const direccion = typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url
  return direccion.includes('/auth/v1/token?grant_type=refresh_token')
}

/** Lo que contesta Supabase cuando la sesión ya no existe: supabase-js deja de insistir y no guarda nada. */
function sesionTerminada(): Response {
  return Response.json({ error_code: 'refresh_token_not_found' }, { status: 400 })
}

/**
 * Envuelve la red que usa supabase-js (por defecto, `fetch`). Va en `global.fetch` al crear el cliente.
 */
export function redDeSupabase(red: typeof fetch = (entrada, opciones) => fetch(entrada, opciones)): typeof fetch {
  return async (entrada, opciones) => {
    if (!esRenovacion(entrada)) return red(entrada, opciones)

    const control = new AbortController()
    // Si quien la pidió ya traía su propia señal para cancelar, sigue valiendo.
    const ajena = opciones?.signal
    if (ajena?.aborted) control.abort(ajena.reason)
    else ajena?.addEventListener('abort', () => control.abort(ajena.reason), { once: true })

    let cortar!: () => void
    const corte = new Promise<Response>((resolver) => {
      cortar = () => {
        // Primero la respuesta: así gana ella y no el error de la petición abortada.
        resolver(sesionTerminada())
        control.abort()
      }
    })
    enCurso.add(cortar)
    try {
      return await Promise.race([red(entrada, { ...opciones, signal: control.signal }), corte])
    } finally {
      enCurso.delete(cortar)
    }
  }
}

/**
 * Corta las renovaciones que estén en camino: contestan al momento que la sesión ya no existe y su
 * petición real se aborta. Solo se llama al salir, después de borrar la sesión guardada: con la sesión
 * todavía en el celular, esa respuesta la cerraría.
 */
export function cortarRenovaciones(): void {
  for (const cortar of [...enCurso]) cortar()
}
