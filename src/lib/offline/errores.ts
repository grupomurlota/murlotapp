import { ErrorAccesoPausado } from '../supabase/estadoAcceso'

/**
 * Errores del envío sin señal: qué se reintenta solo y qué espera a la persona.
 *
 * - Sin red, tiempo agotado, 5xx, 429, 408, sesión vencida (401), cuenta en pausa (PT401; 423 en
 *   Storage) → reintento automático con espera exponencial (ver `esperaReintento`).
 * - Permiso (42501, 403), validación (22xxx, 400), choque con lo guardado (23xxx) y otros 4xx →
 *   estado «error», mensaje en palabras simples y sin reintento automático (el botón Reintentar sí).
 */

/** Error que lanza el transporte real (supabase-js o el cliente de demostración). */
export class ErrorTransporte extends Error {
  readonly code: string
  readonly status: number | null

  constructor(mensaje: string, opciones: { code?: string; status?: number | null } = {}) {
    super(mensaje)
    this.name = 'ErrorTransporte'
    this.code = opciones.code ?? ''
    this.status = opciones.status ?? null
  }
}

/** Código que pone el transporte cuando Storage rechaza la foto por formato o tamaño (413, 415). */
export const CODIGO_FOTO_RECHAZADA = 'FOTO_RECHAZADA'

/** El transporte tardó demasiado: cuenta como sin señal. */
export class ErrorTiempoAgotado extends Error {
  constructor() {
    super('El servidor tardó demasiado en responder.')
    this.name = 'ErrorTiempoAgotado'
  }
}

/** Falta en el celular una foto que la captura necesita (se borró el blob o la fila). */
export class ErrorFotoFaltante extends Error {
  constructor(fotoId: string) {
    super(`Falta la foto ${fotoId} en el celular.`)
    this.name = 'ErrorFotoFaltante'
  }
}

/**
 * La sesión ya no es de quien capturó (salió o entró otra persona en el mismo celular). La fila vuelve
 * a «pendiente» tal como estaba y espera a que su autor vuelva a entrar.
 */
export class ErrorSesionCambio extends Error {
  constructor() {
    super('La sesión ya no es de quien capturó.')
    this.name = 'ErrorSesionCambio'
  }
}

/** No se pudo preguntar el estado de la cuenta. No dice nada de la cuenta ni de sus permisos: cuenta como sin señal. */
export class ErrorEstadoSinConsultar extends ErrorTransporte {
  constructor() {
    super('No se pudo consultar el estado de la cuenta.', { status: 0 })
    this.name = 'ErrorEstadoSinConsultar'
  }
}

/** Otra pestaña tomó el candado de envío: esta deja la fila «pendiente» y ya no envía. */
export class ErrorOtraPestana extends Error {
  constructor() {
    super('Otra pestaña está enviando.')
    this.name = 'ErrorOtraPestana'
  }
}

export interface Clasificacion {
  /** true: se reintenta sola con espera exponencial. false: queda en «error» hasta que la persona reintente. */
  reintentar: boolean
  /** Para la persona, de «tú», sin jerga. */
  mensaje: string
  /** true: espera solo esta fila; lo demás de la cola sigue saliendo. */
  soloEsta?: boolean
}

export const MENSAJES_ENVIO = {
  sinSenal: 'No hay señal o el servidor no respondió. Se vuelve a intentar sola.',
  servidor: 'El servidor tuvo un problema. Se vuelve a intentar sola.',
  ocupado: 'El servidor está ocupado. Se vuelve a intentar sola en unos minutos.',
  sesion: 'Tu sesión se venció. Se vuelve a intentar sola; si sigue igual, vuelve a entrar a la app.',
  accesoPausado: 'Tu acceso está en pausa. Lo que capturaste sigue guardado y se envía cuando se active.',
  permiso: 'No tienes permiso para enviar esta captura. Pide a tu responsable que revise tus permisos.',
  validacion: 'El servidor no aceptó un dato de esta captura. Revísala y vuelve a enviarla.',
  rutinaNoExiste: 'Esta rutina (o su versión) ya no existe en el servidor. Pide ayuda a tu responsable.',
  parvadaNoExiste: 'Esta parvada todavía no está en el servidor.',
  choque: 'Esta captura choca con otra ya guardada en el servidor. Pide ayuda a tu responsable.',
  fotoFaltante: 'Falta una foto de esta captura en el celular. Abre la captura y vuelve a tomarla.',
  fotoRechazada: 'El servidor no aceptó una foto de esta captura (formato o tamaño). Abre la captura y vuelve a tomarla.',
  rechazada: 'El servidor rechazó esta captura. Pide ayuda a tu responsable.',
  sinRpc: 'El servidor todavía no recibe capturas. Avisa a quien administra la app.',
} as const

type Mensajes = Record<keyof typeof MENSAJES_ENVIO, string>

/** Los mismos avisos para un registro: un pendiente del centro, un cambio, una visita o un dato revisado. */
export const MENSAJES_REGISTRO = {
  ...MENSAJES_ENVIO,
  accesoPausado: 'Tu acceso está en pausa. Lo que anotaste sigue guardado y se envía cuando se active.',
  permiso: 'No tienes permiso para enviar esto. Pide a tu responsable que revise tus permisos.',
  validacion: 'El servidor no aceptó un dato.',
  rutinaNoExiste: 'Falta algo de esto en el servidor. Pide ayuda a tu responsable.',
  parvadaNoExiste: 'Falta algo de esto en el servidor. Pide ayuda a tu responsable.',
  choque: 'Esto choca con algo ya guardado en el servidor. Pide ayuda a tu responsable.',
  fotoFaltante: 'La foto ya no está en este celular.',
  fotoRechazada: 'El servidor no aceptó la foto (formato o tamaño).',
  rechazada: 'El servidor no aceptó esto. Pide ayuda a tu responsable.',
  sinRpc: 'El servidor todavía no recibe esto. Se vuelve a intentar solo.',
} as const satisfies Mensajes

/** Los mismos avisos para una entrega de un pedido. */
export const MENSAJES_ENTREGA = {
  ...MENSAJES_REGISTRO,
  permiso: 'No puedes registrar esta entrega, o una de sus fotos no llegó. Pide ayuda a Comercial.',
  rutinaNoExiste: 'El pedido ya no existe en el servidor. Pide ayuda a Comercial.',
  parvadaNoExiste: 'El pedido ya no existe en el servidor. Pide ayuda a Comercial.',
  choque: 'Esto choca con algo ya guardado en el servidor. Pide ayuda a Comercial.',
  fotoFaltante: 'Una de las fotos ya no está en este celular.',
  fotoRechazada: 'El servidor no aceptó una de las fotos (formato o tamaño).',
  rechazada: 'El servidor no aceptó esta entrega. Pide ayuda a Comercial.',
  sinRpc: 'El servidor todavía no recibe entregas. Se vuelve a intentar sola.',
} as const satisfies Mensajes

interface ErrorConDatos {
  name?: unknown
  code?: unknown
  status?: unknown
  statusCode?: unknown
  message?: unknown
}

function numero(valor: unknown): number | null {
  if (typeof valor === 'number' && Number.isFinite(valor)) return valor
  if (typeof valor === 'string' && /^\d{3}$/.test(valor)) return Number(valor)
  return null
}

/** Las llaves foráneas que fallan cuando la parvada de la captura o de su tarea no existe en ese centro. */
const PARVADA_NO_EXISTE = /\b(tareas_rutina|capturas)_parvada_mismo_centro\b/

const CODIGOS_DE_SESION = new Set(['42501', '55P03', 'PT401', 'PGRST301', 'PGRST303'])

function codigoYStatus(e: ErrorConDatos): { code: string; status: number | null } {
  return { code: typeof e.code === 'string' ? e.code : '', status: numero(e.status) ?? numero(e.statusCode) }
}

/**
 * ¿El error habla de la sesión o de la cuenta con la que se envió? Es así con una pausa, un estado que no
 * se pudo consultar, un «sin permiso» (42501, 403), una sesión vencida (401) y un «espera» de la base
 * (PT401; 55P03 o 423 en Storage). Antes de cargarlo a la fila, el motor revisa que la sesión siga siendo
 * de quien capturó.
 */
export function dependeDeLaSesion(error: unknown): boolean {
  if (error instanceof ErrorAccesoPausado || error instanceof ErrorEstadoSinConsultar) return true
  if (typeof error !== 'object' || error === null) return false
  const { code, status } = codigoYStatus(error)
  return CODIGOS_DE_SESION.has(code) || status === 401 || status === 403 || status === 423
}

/** ¿El servidor respondió que la sesión se venció? (También pasa si la hora del celular está atrasada.) */
export function esSesionVencida(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false
  const { code, status } = codigoYStatus(error)
  return status === 401 || code === 'PGRST301' || code === 'PGRST303'
}

/** Decide si un error del envío se reintenta solo y qué se le dice a la persona. */
export function clasificarError(error: unknown): Clasificacion {
  return clasificar(error, MENSAJES_ENVIO)
}

/** Lo que contesta el servidor cuando la app se publicó antes que la tabla. */
const SIN_TABLA = new Set(['PGRST205', '42P01'])

/**
 * `clasificarError` para un pendiente del centro o un cambio: decide lo mismo, con sus propios avisos. Si la tabla
 * todavía no existe, se reintenta sin detener a lo demás.
 */
export function clasificarErrorDeRegistro(error: unknown): Clasificacion {
  const code = (error as ErrorConDatos | null | undefined)?.code
  if (typeof code === 'string' && SIN_TABLA.has(code)) return { reintentar: true, mensaje: MENSAJES_REGISTRO.sinRpc, soloEsta: true }
  return clasificar(error, MENSAJES_REGISTRO)
}

/** `clasificarError` para una entrega. Lo que explica la función de la base se enseña tal cual: ya dice qué hacer. */
export function clasificarErrorDeEntrega(error: unknown): Clasificacion {
  const { code, message } = (error ?? {}) as ErrorConDatos
  if (code === '22023' && typeof message === 'string' && message.trim()) return { reintentar: false, mensaje: message.trim() }
  if (code === 'PGRST202') return { reintentar: true, mensaje: MENSAJES_ENTREGA.sinRpc, soloEsta: true }
  return clasificar(error, MENSAJES_ENTREGA)
}

function clasificar(error: unknown, mensajes: Mensajes): Clasificacion {
  if (error instanceof ErrorFotoFaltante) return { reintentar: false, mensaje: mensajes.fotoFaltante }
  if (error instanceof ErrorAccesoPausado) return { reintentar: true, mensaje: mensajes.accesoPausado }
  if (error instanceof ErrorTiempoAgotado || error instanceof TypeError) {
    // fetch lanza TypeError («Failed to fetch», «Load failed») cuando no hay red.
    return { reintentar: true, mensaje: mensajes.sinSenal }
  }
  if (typeof error !== 'object' || error === null) return { reintentar: true, mensaje: mensajes.sinSenal }

  const e = error as ErrorConDatos
  if (e.name === 'AbortError' || e.name === 'TimeoutError') return { reintentar: true, mensaje: mensajes.sinSenal }
  const { code, status } = codigoYStatus(e)
  const detalle = typeof e.message === 'string' ? e.message.trim() : ''

  if (code === CODIGO_FOTO_RECHAZADA) return { reintentar: false, mensaje: mensajes.fotoRechazada }

  // Sesión vencida: supabase-js la renueva sola al volver la señal. Va antes que el permiso: PostgREST
  // responde 42501 con 401 (no 403) cuando la petición llegó sin sesión.
  if (code === 'PT401' || esSesionVencida(e)) {
    return { reintentar: true, mensaje: mensajes.sesion }
  }
  // Permiso.
  if (code === '42501' || status === 403) return { reintentar: false, mensaje: mensajes.permiso }
  // Validación de la RPC (22023 = invalid_parameter_value). SUPUESTO: la RPC enviar_captura escribe
  // sus mensajes de validación en español; se muestran tal cual como detalle.
  if (code === '22023') {
    return { reintentar: false, mensaje: detalle ? `${mensajes.validacion} Detalle: ${detalle}` : mensajes.validacion }
  }
  if (code.startsWith('22')) return { reintentar: false, mensaje: mensajes.validacion }
  if (code === '23503' && PARVADA_NO_EXISTE.test(detalle)) return { reintentar: false, mensaje: mensajes.parvadaNoExiste }
  if (code === '23503') return { reintentar: false, mensaje: mensajes.rutinaNoExiste }
  if (code.startsWith('23')) return { reintentar: false, mensaje: mensajes.choque }
  if (code === 'PGRST202') return { reintentar: false, mensaje: mensajes.sinRpc }
  if (code.startsWith('08') || code === '57014' || code === '53300' || code === '40001' || code === '40P01') {
    return { reintentar: true, mensaje: mensajes.servidor }
  }

  if (status !== null) {
    if (status === 0 || status === 408) return { reintentar: true, mensaje: mensajes.sinSenal }
    if (status === 429 || status === 423) return { reintentar: true, mensaje: mensajes.ocupado }
    if (status >= 500) return { reintentar: true, mensaje: mensajes.servidor }
    if (status === 400 || status === 422) return { reintentar: false, mensaje: mensajes.validacion }
    if (status === 409) return { reintentar: false, mensaje: mensajes.choque }
    if (status >= 400) return { reintentar: false, mensaje: mensajes.rechazada }
  }
  // SUPUESTO: un error que no se reconoce se reintenta solo (nada se pierde y no se molesta a la persona).
  return { reintentar: true, mensaje: mensajes.sinSenal }
}

export const ESPERA_BASE_MS = 5_000
export const ESPERA_MAXIMA_MS = 5 * 60_000

/**
 * Espera antes del siguiente reintento: 5 s, 10 s, 20 s, … con tope de 5 min, y ±20 % de azar para
 * que todos los celulares no reintenten al mismo tiempo. `intentos` cuenta el que acaba de fallar.
 */
export function esperaReintento(intentos: number, azar: () => number = Math.random): number {
  const exponente = Math.max(0, Math.min(intentos - 1, 20))
  const base = Math.min(ESPERA_MAXIMA_MS, ESPERA_BASE_MS * 2 ** exponente)
  const factor = 0.8 + 0.4 * Math.min(1, Math.max(0, azar()))
  return Math.round(base * factor)
}
