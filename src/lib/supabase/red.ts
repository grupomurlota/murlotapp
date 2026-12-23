/**
 * Red del cliente de Supabase.
 *
 * Deja pasar todas las peticiones tal cual. Solo las que renuevan el token de la sesión se pueden
 * cortar: supabase-js hace una cosa a la vez con la sesión, así que mientras una renovación no
 * termina, quien entre después en el mismo celular se queda esperándola.
 *
 * Una renovación son varias peticiones: si la red falla, supabase-js espera y lo intenta otra vez
 * (cada vez con una pausa más larga, unos 30 s en total). Por eso no basta cortar la petición que
 * esté en camino: también se contesta igual a las que salgan después con el token de esa sesión.
 */

/** Cómo avisar a cada red creada que una sesión salió de este celular. */
const cortes = new Set<(refreshToken: string) => void>()

function esRenovacion(entrada: RequestInfo | URL): boolean {
  const direccion = typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url
  return direccion.includes('/auth/v1/token?grant_type=refresh_token')
}

/** El token de la sesión que una petición quiere renovar: supabase-js lo manda en el cuerpo, como JSON. */
function tokenARenovar(opciones: RequestInit | undefined): string | null {
  if (typeof opciones?.body !== 'string') return null
  try {
    const token = (JSON.parse(opciones.body) as { refresh_token?: unknown } | null)?.refresh_token
    return typeof token === 'string' ? token : null
  } catch {
    return null
  }
}

/** Lo que contesta Supabase cuando la sesión ya no existe: supabase-js deja de insistir y no guarda nada. */
function sesionTerminada(): Response {
  // Sin `Response.json`: los iPhone que se quedaron en iOS 16 no lo tienen.
  return new Response(JSON.stringify({ error_code: 'refresh_token_not_found' }), {
    status: 400,
    headers: { 'Content-Type': 'application/json' },
  })
}

/**
 * Envuelve la red que usa supabase-js (por defecto, `fetch`). Va en `global.fetch` al crear el cliente.
 */
export function redDeSupabase(red: typeof fetch = (entrada, opciones) => fetch(entrada, opciones)): typeof fetch {
  /** Cómo cortar cada renovación que sigue en camino. */
  const enCurso = new Set<() => void>()
  /** Tokens de las sesiones que ya salieron de este celular: no se vuelven a renovar. */
  const terminadas = new Set<string>()
  cortes.add((refreshToken) => {
    terminadas.add(refreshToken)
    for (const cortar of [...enCurso]) cortar()
  })

  return async (entrada, opciones) => {
    if (!esRenovacion(entrada)) return red(entrada, opciones)

    const token = tokenARenovar(opciones)
    if (token !== null && terminadas.has(token)) return sesionTerminada()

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
 * Corta la renovación de la sesión que sale de este celular; `refreshToken` es el suyo. Las peticiones
 * que estén en camino contestan al momento que la sesión ya no existe y se abortan; las que salgan
 * después con ese token reciben la misma respuesta sin llegar a la red.
 *
 * Solo se llama al salir, después de borrar la sesión guardada: con la sesión todavía en el celular,
 * esa respuesta la cerraría.
 */
export function cortarRenovaciones(refreshToken: string): void {
  for (const cortar of cortes) cortar(refreshToken)
}
