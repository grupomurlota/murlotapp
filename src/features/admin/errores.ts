/** Mensajes en palabras simples para los errores al guardar catálogos. */

interface ErrorBase {
  code?: string
  status?: number
  name?: string
  message?: string
  details?: string | null
}

function comoError(error: unknown): ErrorBase {
  return typeof error === 'object' && error !== null ? (error as ErrorBase) : {}
}

export const MENSAJES_CATALOGO = {
  permiso: 'No tienes permiso para este cambio',
  sinSenal: 'No hay conexión. Revisa tu internet e intenta de nuevo.',
  repetido: 'Ya existe un registro con ese nombre. Usa otro nombre.',
  invalido: 'Hay un dato que no es válido. Revisa el formulario e intenta de nuevo.',
  cargar: 'No pudimos cargar la información. Intenta de nuevo en un momento.',
  otro: 'No pudimos guardar el cambio. Intenta de nuevo en un momento.',
} as const

/**
 * Error que lanza la capa de datos cuando la base no aplicó el cambio.
 * Con permisos por fila, un `update` que no está permitido no da error: simplemente no cambia
 * ninguna fila. Por eso se pide la fila de vuelta y, si no llega, se lanza este error.
 */
export class ErrorSinPermiso extends Error {
  constructor() {
    super(MENSAJES_CATALOGO.permiso)
    this.name = 'ErrorSinPermiso'
  }
}

/** No hubo respuesta: sin señal o la red se cortó. */
export function esErrorDeRed(error: unknown): boolean {
  const e = comoError(error)
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true
  if (e.status === 0) return true
  return /failed to fetch|networkerror|network request failed|load failed/i.test(e.message ?? '')
}

/** Convierte cualquier error de Supabase en un mensaje para la persona. */
export function mensajeErrorCatalogo(error: unknown, alCargar = false): string {
  if (error instanceof ErrorSinPermiso) return MENSAJES_CATALOGO.permiso
  const e = comoError(error)
  // 42501: permisos por fila o falta de privilegio. PGRST301/401/403: sesión sin permiso.
  if (e.code === '42501' || e.code === 'PGRST301' || e.status === 401 || e.status === 403) return MENSAJES_CATALOGO.permiso
  if (/row-level security|permission denied/i.test(e.message ?? '')) return MENSAJES_CATALOGO.permiso
  if (esErrorDeRed(e)) return MENSAJES_CATALOGO.sinSenal
  // La base dice de qué producto es ese nombre (0027). Un índice único también da 23505, pero en inglés.
  if (e.code === '23505') return e.details === 'nombre_de_insumo' && e.message ? e.message : MENSAJES_CATALOGO.repetido
  if (e.code === '23514' || e.code === '23502' || e.code === '22P02' || e.code === '23503') return MENSAJES_CATALOGO.invalido
  return alCargar ? MENSAJES_CATALOGO.cargar : MENSAJES_CATALOGO.otro
}
