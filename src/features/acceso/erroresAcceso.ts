/** Mensajes en palabras simples para los errores de acceso de Supabase. */

interface ErrorConCodigo {
  code?: string
  status?: number
  name?: string
  message?: string
}

function comoError(error: unknown): ErrorConCodigo {
  return typeof error === 'object' && error !== null ? (error as ErrorConCodigo) : {}
}

/** true si el error parece de red (sin señal o el servidor no respondió). */
export function esErrorDeRed(error: unknown): boolean {
  const e = comoError(error)
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true
  if (e.name === 'AuthRetryableFetchError' || e.status === 0) return true
  return /failed to fetch|networkerror|network request failed|load failed/i.test(e.message ?? '')
}

/** En Entrar no se sabe si es alguien del equipo o un cliente: van sin «tú» ni «usted». */
export const MENSAJES_ACCESO = {
  credenciales: 'El correo o usuario y la contraseña no coinciden. Hay que revisarlos e intentar de nuevo.',
  sinSenal: 'No hay señal. Se necesita internet para entrar.',
  desactivada: 'La cuenta está desactivada. La puede reactivar quien administra la app.',
  demasiados: 'Hubo demasiados intentos. Hay que esperar unos minutos para volver a intentar.',
  otro: 'No pudimos entrar. Se puede intentar de nuevo en un momento.',
} as const

export function mensajeErrorEntrar(error: unknown): string {
  const e = comoError(error)
  if (esErrorDeRed(error)) return MENSAJES_ACCESO.sinSenal
  switch (e.code) {
    case 'invalid_credentials':
    case 'user_not_found':
    case 'email_address_invalid':
    case 'validation_failed':
      return MENSAJES_ACCESO.credenciales
    case 'user_banned':
      return MENSAJES_ACCESO.desactivada
    case 'over_request_rate_limit':
      return MENSAJES_ACCESO.demasiados
  }
  // Versiones de Supabase sin `code`: se reconoce por el mensaje en inglés.
  if (/invalid login credentials/i.test(e.message ?? '')) return MENSAJES_ACCESO.credenciales
  if (/banned/i.test(e.message ?? '')) return MENSAJES_ACCESO.desactivada
  if (e.status === 429) return MENSAJES_ACCESO.demasiados
  return MENSAJES_ACCESO.otro
}

export const MENSAJES_CONTRASENA = {
  corta: 'Usa al menos 10 caracteres.',
  noCoinciden: 'Las dos contraseñas no coinciden.',
  igual: 'La nueva contraseña debe ser distinta a la que ya tienes.',
  debil: 'Esa contraseña es fácil de adivinar. Prueba con una más larga o con varias palabras.',
  sinSenal: 'No hay señal. Conéctate a internet para cambiar tu contraseña.',
  vencida: 'Tu sesión venció. Sal y vuelve a entrar.',
  sesionCerrada: 'Tu sesión ya no está abierta. Sal y vuelve a entrar.',
  sigueTemporal: 'Tu contraseña sigue siendo la temporal. Escribe una nueva y guárdala otra vez.',
  temporalVencida: 'Tu contraseña temporal ya venció. Pide otra temporal a quien administra la app.',
  sinRevisar: 'No pudimos revisar tu acceso. Revisa tu señal y toca «Guardar contraseña» otra vez.',
  tarda: 'Está tardando. Puedes esperar o volver. Si vuelves, quizá tu contraseña nueva no quede guardada.',
  tardaTemporal:
    'Está tardando. Puedes esperar o salir. Si sales, entra con tu contraseña nueva; si no funciona, usa la temporal.',
  // La contraseña ya quedó guardada; falta avisarle a la app.
  sinTerminar: 'No pudimos terminar el cambio. Intenta de nuevo en un momento.',
  tardaGuardada: 'Está tardando. Puedes esperar o volver. Tu contraseña nueva ya quedó guardada.',
  otro: 'No pudimos guardar tu contraseña. Intenta de nuevo en un momento.',
} as const

export type ClaveContrasena = keyof typeof MENSAJES_CONTRASENA

/** Los mismos, sin «tú» ni «usted»: para clientes y para cuando no se sabe de quién es la cuenta. */
export const MENSAJES_CONTRASENA_NEUTROS: Record<ClaveContrasena, string> = {
  corta: 'Mínimo 10 caracteres.',
  noCoinciden: 'Las dos contraseñas no coinciden.',
  igual: 'La contraseña nueva debe ser distinta a la actual.',
  debil: 'Esa contraseña es fácil de adivinar. Funciona mejor una más larga o con varias palabras.',
  sinSenal: 'No hay señal. Se necesita internet para cambiar la contraseña.',
  vencida: 'La sesión venció. Hay que salir y volver a entrar.',
  sesionCerrada: 'La sesión ya no está abierta. Hay que salir y volver a entrar.',
  sigueTemporal: 'La contraseña sigue siendo la temporal. Hay que escribir una nueva y guardarla otra vez.',
  temporalVencida: 'La contraseña temporal ya venció. Hay que pedir otra a Grupo Murlota.',
  sinRevisar: 'No pudimos revisar la cuenta. Puede ser la señal: falta tocar «Guardar contraseña» otra vez.',
  tarda: 'Está tardando. Al volver antes de que termine, quizá la contraseña nueva no quede guardada.',
  tardaTemporal: 'Está tardando. Al salir antes de que termine, la que sirve puede ser la contraseña nueva o la temporal.',
  sinTerminar: 'No pudimos terminar el cambio. Se puede intentar de nuevo en un momento.',
  tardaGuardada: 'Está tardando, pero la contraseña nueva ya quedó guardada.',
  otro: 'No pudimos guardar la contraseña. Se puede intentar de nuevo en un momento.',
}

/** Qué mensaje toca: el texto depende de cómo se le habla a la persona. */
export function claveErrorContrasena(error: unknown): ClaveContrasena {
  const e = comoError(error)
  if (esErrorDeRed(error)) return 'sinSenal'
  switch (e.code) {
    case 'same_password':
      return 'igual'
    // La base revisa que la contraseña ya no sea la temporal (0003_cuentas.sql).
    case 'MU001':
      return 'sigueTemporal'
    // La contraseña temporal ya venció: hace falta otra.
    case 'MU002':
      return 'temporalVencida'
    case 'weak_password':
      return 'debil'
    case 'session_expired':
    case 'session_not_found':
    case 'refresh_token_not_found':
    case 'reauthentication_needed':
    case 'bad_jwt':
      return 'vencida'
  }
  return 'otro'
}
