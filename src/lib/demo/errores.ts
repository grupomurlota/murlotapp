/**
 * Errores del cliente de demostración con la misma forma que los de supabase-js (PostgREST):
 * `{ message, code, details, hint }`, con el mismo `code` de PostgreSQL (SQLSTATE).
 */

export interface ErrorPostgrestDemo {
  message: string
  code: string
  details: string | null
  hint: string | null
}

/** Error propio del cliente de demostración (validación antes de llegar a la base). */
export class ErrorDemo extends Error {
  readonly code: string
  readonly details: string | null
  readonly hint: string | null
  readonly status: number

  constructor(mensaje: string, code: string, status = 400, details: string | null = null, hint: string | null = null) {
    super(mensaje)
    this.name = 'ErrorDemo'
    this.code = code
    this.status = status
    this.details = details
    this.hint = hint
  }
}

interface ErrorDeBase {
  message?: unknown
  code?: unknown
  detail?: unknown
  details?: unknown
  hint?: unknown
}

function textoONulo(valor: unknown): string | null {
  return typeof valor === 'string' && valor !== '' ? valor : null
}

/** Convierte cualquier error (de PGlite o propio) en el objeto de error de supabase-js. */
export function aErrorPostgrest(error: unknown): ErrorPostgrestDemo {
  if (typeof error === 'object' && error !== null) {
    const e = error as ErrorDeBase
    return {
      message: typeof e.message === 'string' ? e.message : String(error),
      code: typeof e.code === 'string' ? e.code : '',
      details: textoONulo(e.details) ?? textoONulo(e.detail),
      hint: textoONulo(e.hint),
    }
  }
  return { message: String(error), code: '', details: null, hint: null }
}

/** Código HTTP que daría PostgREST para ese error (docs de PostgREST, «Errors»). */
export function statusDeError(error: unknown, conSesion: boolean): number {
  if (error instanceof ErrorDemo) return error.status
  const code = aErrorPostgrest(error).code
  // PostgREST responde un código PTnnn con ese estado HTTP.
  const propio = /^PT([1-5]\d{2})$/.exec(code)
  if (propio) return Number(propio[1])
  if (code === '42501') return conSesion ? 403 : 401
  if (code === '23505' || code === '23503') return 409
  if (code === '42P01' || code === '42883') return 404
  if (code.startsWith('08')) return 503
  if (code === '53400') return 500
  return 400
}

const TEXTOS_STATUS: Record<number, string> = {
  200: 'OK',
  201: 'Created',
  204: 'No Content',
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  406: 'Not Acceptable',
  409: 'Conflict',
  423: 'Locked',
  500: 'Internal Server Error',
  503: 'Service Unavailable',
}

export function textoStatus(status: number): string {
  return TEXTOS_STATUS[status] ?? ''
}
