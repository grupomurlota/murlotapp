import { BUCKET_PORTAL } from '../dominio/casos'
import { supabase } from '../supabase/cliente'
import { avisarPausa, ErrorAccesoPausado, type EstadoAcceso } from '../supabase/estadoAcceso'
import {
  db as baseLocal,
  esDe,
  esDeCola,
  esRegistro,
  TIPO_CAJA_CHICA,
  TIPO_ENTREGA,
  TIPO_INCIDENCIA,
  TIPO_INCIDENCIA_CAMBIO,
  type BaseMurlotApp,
  type CapturaLocal,
  type EnvioCola,
  type FotoLocal,
  type PayloadCajaLocal,
  type PayloadEntrega,
  type PayloadRegistro,
} from './db'
import { guardarAnterior } from './anterior'
import { cambiosEnEspera, esperaOtraAnulacion, esperaParvada, parvadasSinCrear, pendienteDelCambio } from './dependencias'
import {
  clasificarError,
  clasificarErrorDeEntrega,
  clasificarErrorDeRegistro,
  dependeDeLaSesion,
  ESPERA_MAXIMA_MS,
  esperaReintento,
  ErrorEstadoSinConsultar,
  ErrorFotoFaltante,
  ErrorOtraPestana,
  ErrorSesionCambio,
  ErrorTiempoAgotado,
  ErrorTransporte,
  esSesionVencida,
} from './errores'
import { crearTransporteSupabase, type MovimientoCajaEnvio, type PayloadCaptura, type Transporte } from './transporte'

export { crearTransporteSupabase, BUCKET_EVIDENCIAS, type MovimientoCajaEnvio, type PayloadCaptura, type Transporte } from './transporte'
export { capturaAnterior, type ConsultaAnterior } from './anterior'
export { clasificarError, esperaReintento, ErrorTransporte, MENSAJES_ENVIO } from './errores'

/**
 * Motor de envío sin señal (RF-CEN-04, docs/TECNICO-PILOTO.md §5).
 *
 * - Toda captura vive primero en Dexie (`cola.ts`); este motor la envía cuando hay señal.
 * - Por captura: primero sube sus fotos (idempotente: «ya existía» cuenta como subida), después la
 *   RPC `enviar_captura` con las rutas. El servidor es idempotente: reenviar nunca duplica.
 * - Sin red / tiempo agotado / 5xx / 429 → reintento con espera exponencial (tope ~5 min, con azar).
 *   Permiso o validación → estado «error», sin reintento automático (Reintentar sí).
 * - Un solo envío a la vez, también entre pestañas: navigator.locks si existe; si no, una marca en
 *   Dexie con caducidad.
 * - Al empezar cada vuelta (con el candado tomado), lo que quedó «enviando» es huérfano (la app se
 *   cerró a la mitad) y vuelve a «pendiente».
 * - Intentos: al iniciar (`iniciarSincronizacion`), al volver la señal, al volver a la app, cada
 *   minuto, al encolar y con `reintentarAhora`.
 * - Tras el éxito: «enviada», se guarda el resultado y se libera el blob de las fotos (queda la ruta).
 *   Las capturas enviadas se conservan 7 días (para «ayer» e historial local) y luego se limpian.
 * - Celular compartido: cada captura guarda su autor (`autorId`). En cada vuelta se pregunta al
 *   transporte de quién es la sesión y solo se envían las de esa persona; las de otra esperan a que
 *   vuelva a entrar. Sin sesión (después de salir) no se envía nada y nada pasa a «error».
 * - Justo antes de cada foto, captura y movimiento se revisa otra vez que la cuenta esté activa y que
 *   la sesión siga siendo de quien capturó (`#exigirQuePuedaEnviar`). Si no, lo guardado sigue
 *   «pendiente». Una captura sin autor (de una versión anterior) sale solo con la sesión con la que
 *   empezó la vuelta.
 * - Lo de una parvada nueva espera a que llegue la separación que la creó (`dependencias.ts`). No gasta
 *   intentos ni detiene a las demás. Las anulaciones salen en el orden en que se hicieron.
 * - La tabla `cola` lleva la caja chica, los pendientes del centro y las entregas de pedidos. Un cambio espera a que llegue su pendiente.
 *   Un tipo que esta versión no conoce no se envía ni despierta al motor.
 */

const NOMBRE_CANDADO = 'murlotapp-envio-capturas'
const CADUCIDAD_CANDADO_MS = 2 * 60_000
const INTERVALO_MS = 60_000
const ESPERA_OTRA_PESTANA_MS = 5_000
const TIEMPO_LIMITE_RPC_MS = 30_000
const TIEMPO_LIMITE_FOTO_MS = 60_000
/** RNF-01: al menos 7 días de capturas en el celular. */
export const DIAS_CONSERVAR_ENVIADAS = 7
const DIA_MS = 24 * 60 * 60_000
const CADA_CUANTO_LIMPIAR_MS = 60 * 60_000
/** Vueltas que se piden de inmediato por cambio de sesión; si sigue cambiando, se espera entre una y otra. */
const CAMBIOS_DE_SESION_SIN_ESPERA = 2

export interface OpcionesMotor {
  /** Por omisión, el transporte real sobre el cliente de la app. */
  transporte?: Transporte
  base?: BaseMurlotApp
  /** Milisegundos desde 1970. */
  ahora?: () => number
  /** Número en [0, 1) para el azar de la espera. */
  azar?: () => number
  /** ¿Hay señal? Por omisión, `navigator.onLine`. */
  enLinea?: () => boolean
  /** Usa navigator.locks si existe (por omisión). Con false, la marca en Dexie. */
  usarLocks?: boolean
  tiempoLimiteRpcMs?: number
  tiempoLimiteFotoMs?: number
  /** Identificador de este celular (por omisión, `idDispositivo()`). */
  dispositivo?: () => string | null
}

type ResultadoUno = 'enviada' | 'reintentar' | 'error' | 'omitida' | 'sesion_cambio' | 'otra_pestana'

/** La espera más larga que pone `esperaReintento`: el tope más 20 % de azar. */
const ESPERA_POSIBLE_MS = 1.2 * ESPERA_MAXIMA_MS

/**
 * ¿Hay que esperar todavía hasta `hasta`? Una hora más lejana que cualquier espera posible la puso un
 * reloj adelantado que ya se corrigió: no cuenta.
 */
function enEspera(hasta: number, ahora: number): boolean {
  return hasta > ahora && hasta - ahora <= ESPERA_POSIBLE_MS
}

/** Lo mismo para la marca ISO de una fila. Sin marca, no espera. */
function filaEnEspera(siguienteIntento: string | null | undefined, ahora: number): boolean {
  return !!siguienteIntento && enEspera(Date.parse(siguienteIntento), ahora)
}

/** Lo que esta versión sabe enviar de la tabla `cola`. */
const seEnvia = (e: EnvioCola): boolean => e.tipo === TIPO_CAJA_CHICA || e.tipo === TIPO_ENTREGA || esRegistro(e)

/**
 * Primero lo de menos intentos y luego lo más antiguo. Un cambio nunca va antes que su pendiente: cuenta al menos los
 * intentos de él.
 */
function enOrdenDeEnvio(pendientes: readonly EnvioCola[]): EnvioCola[] {
  const deLaFila = new Map(pendientes.map((e) => [e.id, e.intentos]))
  const esCambio = (e: EnvioCola) => e.tipo === TIPO_INCIDENCIA_CAMBIO
  const intentos = (e: EnvioCola) => (esCambio(e) ? Math.max(e.intentos, deLaFila.get(pendienteDelCambio(e)) ?? 0) : e.intentos)
  return [...pendientes].sort(
    (a, b) => intentos(a) - intentos(b) || Number(esCambio(a)) - Number(esCambio(b)) || a.creadoEn.localeCompare(b.creadoEn),
  )
}

function enLineaNavegador(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine !== false
}

function hayLocks(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.locks?.request === 'function'
}

async function conTiempoLimite<T>(promesa: Promise<T>, ms: number): Promise<T> {
  let temporizador: ReturnType<typeof setTimeout> | undefined
  const limite = new Promise<never>((_, rechazar) => {
    temporizador = setTimeout(() => rechazar(new ErrorTiempoAgotado()), ms)
  })
  try {
    return await Promise.race([promesa, limite])
  } finally {
    clearTimeout(temporizador)
  }
}

/**
 * Ruta de la foto en el bucket `evidencias`: `${centroId}/${AAAA-MM}/${fotoId}.jpg`.
 * SUPUESTO: el mes es el de la fecha de la captura (fecha de México), no el de la hora UTC de la foto.
 */
export function rutaFoto(centroId: string, fecha: string, fotoId: string): string {
  return `${centroId}/${fecha.slice(0, 7)}/${fotoId}.jpg`
}

const CLAVE_DISPOSITIVO = 'murlotapp.dispositivo'
let dispositivoEnMemoria: string | null = null

/**
 * Identificador de este celular para la RPC (campo `dispositivo` de `capturas`).
 * SUPUESTO: es un UUID aleatorio guardado en el celular (localStorage) la primera vez; todavía no se
 * liga a la tabla `dispositivos`. Si no hay localStorage, dura lo que dure la pestaña.
 */
export function idDispositivo(): string {
  try {
    const almacen = globalThis.localStorage
    const guardado = almacen?.getItem(CLAVE_DISPOSITIVO)
    if (guardado) return guardado
    const nuevo = dispositivoEnMemoria ?? globalThis.crypto.randomUUID()
    almacen?.setItem(CLAVE_DISPOSITIVO, nuevo)
    dispositivoEnMemoria = nuevo
    return nuevo
  } catch {
    dispositivoEnMemoria ??= globalThis.crypto.randomUUID()
    return dispositivoEnMemoria
  }
}

export function construirPayload(c: CapturaLocal, fotos: FotoLocal[], dispositivo: string | null = null): PayloadCaptura {
  return {
    id: c.id,
    tarea_id: c.tareaId,
    centro_id: c.centroId,
    plantilla_id: c.plantillaId,
    plantilla_version: c.plantillaVersion,
    plantilla_codigo: c.plantillaCodigo,
    fecha: c.fecha,
    area_id: c.areaId,
    parvada_id: c.parvadaId,
    datos: c.datos,
    campos_actualizados_en: c.camposActualizadosEn,
    fotos: fotos.map((f) => f.ruta ?? ''),
    fotos_meta: fotos.map((f) => ({
      ruta: f.ruta ?? '',
      campo_id: f.campoId ?? null,
      tomada_en: f.tomadaEn,
    })),
    capturado_en: c.capturadoEn,
    dispositivo,
    ...(c.autorId ? { autor_id: c.autorId } : {}),
  }
}

export class MotorSincronizacion {
  readonly #base: BaseMurlotApp
  readonly #transporte: Transporte
  readonly #ahora: () => number
  readonly #azar: () => number
  readonly #enLinea: () => boolean
  readonly #usarLocks: boolean
  readonly #limiteRpc: number
  readonly #limiteFoto: number
  readonly #dispositivo: () => string | null
  readonly #idMotor = globalThis.crypto.randomUUID()

  #enCurso: Promise<void> | null = null
  #otraVuelta = false
  /** Pidieron reanudar: la siguiente vuelta empieza olvidando las esperas. */
  #sinEsperas = false
  /** Vueltas seguidas que terminaron por un cambio de sesión sin enviar nada. */
  #cambiosDeSesion = 0
  #iniciado = false
  #temporizador: ReturnType<typeof setTimeout> | null = null
  #intervalo: ReturnType<typeof setInterval> | null = null
  #pausaHasta = 0
  #otraPestana = false
  #ultimaLimpieza = 0
  #quitarEscuchas: (() => void) | null = null
  /** Persona de la sesión en la última vuelta (`undefined`: el transporte no lo dice; nulo: sin sesión). */
  #usuario: string | null | undefined = undefined

  constructor(opciones: OpcionesMotor = {}) {
    this.#base = opciones.base ?? baseLocal
    this.#transporte = opciones.transporte ?? crearTransporteSupabase(() => supabase)
    this.#ahora = opciones.ahora ?? (() => Date.now())
    this.#azar = opciones.azar ?? Math.random
    this.#enLinea = opciones.enLinea ?? enLineaNavegador
    this.#usarLocks = opciones.usarLocks ?? hayLocks()
    this.#limiteRpc = opciones.tiempoLimiteRpcMs ?? TIEMPO_LIMITE_RPC_MS
    this.#limiteFoto = opciones.tiempoLimiteFotoMs ?? TIEMPO_LIMITE_FOTO_MS
    this.#dispositivo = opciones.dispositivo ?? idDispositivo
  }

  get iniciado(): boolean {
    return this.#iniciado
  }

  /** Monta escuchas (online, visibilitychange), el intervalo y hace el primer intento. Idempotente. */
  iniciar(): void {
    if (this.#iniciado) return
    this.#iniciado = true
    if (typeof window !== 'undefined') {
      const alVolverSenal = () => void this.alVolverSenal()
      const alVolverALaApp = () => {
        if (typeof document === 'undefined' || document.visibilityState === 'visible') void this.intentar()
      }
      window.addEventListener('online', alVolverSenal)
      document.addEventListener('visibilitychange', alVolverALaApp)
      this.#quitarEscuchas = () => {
        window.removeEventListener('online', alVolverSenal)
        document.removeEventListener('visibilitychange', alVolverALaApp)
      }
    }
    this.#intervalo = setInterval(() => void this.intentar(), INTERVALO_MS)
    void this.intentar()
  }

  /** Quita escuchas y temporizadores (no cancela un envío en curso). */
  detener(): void {
    this.#iniciado = false
    this.#quitarEscuchas?.()
    this.#quitarEscuchas = null
    if (this.#intervalo) clearInterval(this.#intervalo)
    this.#intervalo = null
    if (this.#temporizador) clearTimeout(this.#temporizador)
    this.#temporizador = null
  }

  /** true mientras esta pestaña está en una vuelta de envío. */
  get ocupado(): boolean {
    return this.#enCurso !== null
  }

  /** Espera a que termine la vuelta en curso (si hay). Para pruebas y para el botón Reintentar. */
  async esperarInactivo(): Promise<void> {
    while (this.#enCurso) await this.#enCurso
  }

  /**
   * Hace una vuelta de envío (si ya hay una en curso, pide otra al terminar). Nunca lanza: los
   * errores quedan en cada captura.
   */
  intentar(): Promise<void> {
    if (this.#enCurso) {
      this.#otraVuelta = true
      return this.#enCurso
    }
    const vuelta = (async () => {
      try {
        do {
          this.#otraVuelta = false
          if (this.#sinEsperas) await this.#quitarEsperas()
          await this.#vueltaConCandado()
        } while (this.#otraVuelta)
      } catch {
        // Dexie falló (cuota, base cerrada): se intenta en la siguiente ocasión.
      } finally {
        this.#enCurso = null
        await this.#programar().catch(() => undefined)
      }
    })()
    this.#enCurso = vuelta
    return vuelta
  }

  /**
   * La señal volvió o la cuenta se activó: se olvidan las esperas y se intenta de inmediato. Si hay una
   * vuelta en curso, se olvidan al terminar, también las que esa vuelta haya puesto.
   */
  alVolverSenal(): Promise<void> {
    this.#sinEsperas = true
    return this.intentar()
  }

  async #quitarEsperas(): Promise<void> {
    this.#sinEsperas = false
    this.#cambiosDeSesion = 0
    this.#pausaHasta = 0
    await this.#base.capturas
      .where('estado')
      .equals('pendiente')
      .modify((c) => {
        delete c.siguienteIntento
      })
      .catch(() => undefined)
    await this.#base.cola
      .where('estado')
      .equals('pendiente')
      .modify((e) => {
        e.siguienteIntento = null
      })
      .catch(() => undefined)
  }

  /** Botón «Reintentar»: las capturas con error y las que esperan (de quien tiene la sesión) vuelven a intentarse ya. */
  async reintentarAhora(): Promise<void> {
    this.#pausaHasta = 0
    const usuario = await this.#usuarioActual()
    if (usuario === null) return
    await this.#base.capturas
      .where('estado')
      .anyOf('pendiente', 'error')
      .filter((c) => esDe(c, usuario))
      .modify((c) => {
        c.estado = 'pendiente'
        delete c.siguienteIntento
      })
    await this.#base.cola
      .where('estado')
      .anyOf('pendiente', 'error')
      .filter((e) => esDeCola(e, usuario))
      .modify((e) => {
        e.estado = 'pendiente'
        e.siguienteIntento = null
      })
    await this.intentar()
    await this.esperarInactivo()
  }

  // --- Candado ---------------------------------------------------------------------------------

  async #vueltaConCandado(): Promise<void> {
    this.#otraPestana = false
    if (this.#usarLocks) {
      const tomado = await navigator.locks.request(NOMBRE_CANDADO, { ifAvailable: true }, async (candado) => {
        if (!candado) return false
        await this.#vuelta()
        return true
      })
      if (!tomado) this.#otraPestana = true
      return
    }
    if (!(await this.#tomarMarca())) {
      this.#otraPestana = true
      return
    }
    try {
      await this.#vuelta()
    } finally {
      await this.#soltarMarca().catch(() => undefined)
    }
  }

  /** Toma o renueva la marca en Dexie. false si otra pestaña la tiene vigente. */
  async #tomarMarca(): Promise<boolean> {
    const base = this.#base
    return base.transaction('rw', base.candados, async () => {
      const marca = await base.candados.get(NOMBRE_CANDADO)
      const ahora = this.#ahora()
      // Las pestañas comparten el reloj: una marca viva nunca caduca más allá de CADUCIDAD_CANDADO_MS. Si
      // caduca después, la puso un reloj adelantado que ya se corrigió.
      const vigente = marca && marca.caduca > ahora && marca.caduca <= ahora + CADUCIDAD_CANDADO_MS
      if (vigente && marca.dueno !== this.#idMotor) return false
      await base.candados.put({ nombre: NOMBRE_CANDADO, dueno: this.#idMotor, caduca: ahora + CADUCIDAD_CANDADO_MS })
      return true
    })
  }

  async #soltarMarca(): Promise<void> {
    const base = this.#base
    await base.transaction('rw', base.candados, async () => {
      const marca = await base.candados.get(NOMBRE_CANDADO)
      if (marca?.dueno === this.#idMotor) await base.candados.delete(NOMBRE_CANDADO)
    })
  }

  // --- Vuelta de envío -------------------------------------------------------------------------

  /** De quién es la sesión con la que se enviaría (ver `Transporte.usuarioActual`). */
  async #usuarioActual(): Promise<string | null | undefined> {
    const leer = this.#transporte.usuarioActual
    if (!leer) return undefined
    try {
      return await conTiempoLimite(leer.call(this.#transporte), this.#limiteRpc)
    } catch {
      // No se pudo saber (sin red al renovar la sesión): mejor no enviar en esta vuelta.
      return null
    }
  }

  /** ¿La sesión sigue siendo de quien capturó? Sin autor, de la persona con la que empezó la vuelta. */
  async #siguePersona(autorId: string | null | undefined): Promise<boolean> {
    const actual = await this.#usuarioActual()
    if (actual === undefined) return true
    return actual !== null && actual === (autorId || this.#usuario)
  }

  /**
   * Se llama justo antes de cada foto, captura y movimiento. El orden importa: primero el estado de la
   * cuenta, que va a la red, y al final la persona, que se lee en el celular. Entre comprobar a la
   * persona y enviar no debe quedar nada lento.
   */
  async #exigirQuePuedaEnviar(autorId: string | null | undefined): Promise<void> {
    // Revisar alarga cada envío: se renueva la marca para que otra pestaña no la dé por caducada.
    if (!(await this.#conservaCandado())) throw new ErrorOtraPestana()
    const leerEstado = this.#transporte.estadoAcceso
    if (leerEstado) {
      let acceso: EstadoAcceso | null
      try {
        acceso = await conTiempoLimite(leerEstado.call(this.#transporte), this.#limiteRpc)
      } catch (error) {
        // Una sesión vencida no es falta de señal: se reintenta igual, pero la persona lo sabe.
        if (esSesionVencida(error)) throw error
        throw new ErrorEstadoSinConsultar()
      }
      if (acceso && acceso.estado !== 'activa') throw new ErrorAccesoPausado(acceso)
    }
    if (!(await this.#siguePersona(autorId))) throw new ErrorSesionCambio()
  }

  /**
   * Revisa un envío que falló. Un error que depende de la sesión del momento (pausa, sin permiso, sesión
   * vencida…) no se carga a la fila si la sesión ya no es de quien capturó: es un cambio de sesión.
   * Si la pausa sí es de esa persona, avisa al resto de la app.
   */
  async #revisarFallo(error: unknown, autorId: string | null | undefined): Promise<unknown> {
    if (dependeDeLaSesion(error) && !(await this.#siguePersona(autorId))) return new ErrorSesionCambio()
    if (error instanceof ErrorAccesoPausado) avisarPausa()
    return error
  }

  /** La cola espera al menos hasta esa hora. */
  #pausar(hasta: number): void {
    this.#pausaHasta = enEspera(this.#pausaHasta, this.#ahora()) ? Math.max(this.#pausaHasta, hasta) : hasta
  }

  /**
   * La vuelta terminó por un cambio de sesión: se pide otra, que ya lee a la persona nueva y manda lo
   * suyo. Si vuelve a pasar en vueltas seguidas que no enviaron nada (por ejemplo, la sesión no se puede
   * leer), la cola espera cada vez más, sin contarle intentos a ninguna fila.
   */
  #trasCambioDeSesion(): void {
    this.#cambiosDeSesion += 1
    const deMas = this.#cambiosDeSesion - CAMBIOS_DE_SESION_SIN_ESPERA
    if (deMas <= 0) this.#otraVuelta = true
    else this.#pausar(this.#ahora() + esperaReintento(deMas, this.#azar))
  }

  /** Renueva la marca de Dexie. false si otra pestaña ya la tomó. Con navigator.locks el candado no caduca. */
  async #conservaCandado(): Promise<boolean> {
    return this.#usarLocks || (await this.#tomarMarca())
  }

  async #vuelta(): Promise<void> {
    await this.#recuperarHuerfanas()
    if (!this.#enLinea()) return
    if (enEspera(this.#pausaHasta, this.#ahora())) return
    const usuario = await this.#usuarioActual()
    this.#usuario = usuario
    // Sin sesión (salió, o en la pantalla Entrar): nada se envía y nada se marca con error.
    if (usuario === null) return

    const intentadas = new Set<string>()
    for (;;) {
      if (!this.#enLinea()) break
      const captura = await this.#siguienteCandidata(intentadas, usuario)
      if (!captura) break
      intentadas.add(captura.id)
      const resultado = await this.#enviarUna(captura)
      if (resultado === 'enviada') this.#cambiosDeSesion = 0
      if (resultado === 'sesion_cambio') {
        this.#trasCambioDeSesion()
        return
      }
      if (resultado === 'reintentar') break
      if (resultado === 'otra_pestana' || !(await this.#conservaCandado())) {
        this.#otraPestana = true
        return
      }
    }
    // Los envíos de la cola genérica (caja chica, pendientes del centro y entregas), con las mismas reglas.
    if (!enEspera(this.#pausaHasta, this.#ahora())) {
      const resultado = await this.#enviarCola(usuario)
      if (resultado === 'sesion_cambio') {
        this.#trasCambioDeSesion()
        return
      }
      if (resultado === 'otra_pestana') {
        this.#otraPestana = true
        return
      }
    }
    this.#cambiosDeSesion = 0
    await this.#limpiarViejas()
  }

  /**
   * Envíos de la tabla genérica `cola`: cada tipo sabe cómo se manda; lo demás es igual para todos. Mismos
   * reintentos y mismo «solo con la sesión de quien lo capturó» que las capturas. Regresa por qué se detuvo
   * antes de tiempo, si la vuelta debe terminar.
   */
  async #enviarCola(usuario: string | undefined): Promise<'sesion_cambio' | 'otra_pestana' | undefined> {
    const base = this.#base
    const ahora = this.#ahora()
    const pendientes = (await base.cola.where('estado').equals('pendiente').toArray())
      .filter(seEnvia)
      .filter((e) => esDeCola(e, usuario) && !filaEnEspera(e.siguienteIntento, ahora))
    for (const envio of enOrdenDeEnvio(pendientes)) {
      if (!this.#enLinea()) return
      const tomado = await base.transaction('rw', base.cola, async () => {
        const actual = await base.cola.get(envio.id)
        if (!actual || actual.estado !== 'pendiente') return null
        // Se revisa hasta este momento: su pendiente pudo salir en esta misma vuelta.
        if ((await cambiosEnEspera([actual], base)).has(actual.id)) return null
        await base.cola.update(actual.id, { estado: 'enviando' })
        return actual
      })
      if (!tomado) continue
      const { autorId } = tomado.payload as { autorId: string | null }
      const [enviar, clasificar] = esRegistro(tomado)
        ? [this.#enviarRegistro, clasificarErrorDeRegistro]
        : tomado.tipo === TIPO_ENTREGA
          ? [this.#enviarEntrega, clasificarErrorDeEntrega]
          : [this.#enviarCaja, clasificarError]
      try {
        await enviar.call(this, tomado)
        this.#cambiosDeSesion = 0
      } catch (fallo) {
        const error = await this.#revisarFallo(fallo, autorId)
        // Solo se cambia si sigue «enviando»: un movimiento que otra pestaña ya envió no vuelve a la cola
        // (su monto ya se borró del celular).
        const anotar = (cambios: Partial<EnvioCola>) =>
          base.transaction('rw', base.cola, async () => {
            if ((await base.cola.get(tomado.id))?.estado === 'enviando') await base.cola.update(tomado.id, cambios)
          })
        if (error instanceof ErrorSesionCambio || error instanceof ErrorOtraPestana) {
          await anotar({ estado: 'pendiente', siguienteIntento: null })
          return error instanceof ErrorSesionCambio ? 'sesion_cambio' : 'otra_pestana'
        }
        const { reintentar, mensaje, soloEsta } = clasificar(error)
        const intentos = tomado.intentos + 1
        const pausa = reintentar ? this.#ahora() + esperaReintento(intentos, this.#azar) : 0
        await anotar({
          estado: reintentar ? 'pendiente' : 'error',
          intentos,
          ultimoError: mensaje,
          siguienteIntento: reintentar ? new Date(pausa).toISOString() : null,
          ...(tomado.tipo !== TIPO_CAJA_CHICA && !reintentar ? { fotoRechazada: await this.#fueLaFoto(tomado, error) } : {}),
        })
        if (reintentar && !soloEsta) {
          this.#pausar(pausa)
          return
        }
      }
    }
  }

  /** Sube la foto de un envío de la cola, si todavía no sube. Regresa su ruta, que se decide una sola vez. */
  async #subirFotoDeCola(envio: EnvioCola, fotoId: string, autorId: string | null, rutaNueva: string, bucket?: string): Promise<string> {
    const base = this.#base
    const foto = await base.fotos.get(fotoId)
    if (!foto) throw new ErrorFotoFaltante(fotoId)
    const ruta = foto.ruta ?? rutaNueva
    if (foto.estado !== 'subida') {
      if (!foto.blob) throw new ErrorFotoFaltante(foto.id)
      if (!foto.ruta || foto.colaId !== envio.id) await base.fotos.update(foto.id, { ruta, colaId: envio.id })
      await this.#exigirQuePuedaEnviar(autorId)
      await conTiempoLimite(this.#transporte.subirFoto(ruta, foto.blob, autorId, bucket), this.#limiteFoto)
      await base.fotos.update(foto.id, { estado: 'subida' })
    }
    return ruta
  }

  /** El servidor confirmó: la fila queda «enviado» con lo que se conserva, y se libera el espacio de las fotos. */
  async #marcarEnviado(envio: EnvioCola, payload: object, fotoIds: readonly string[]): Promise<void> {
    const base = this.#base
    await base.transaction('rw', [base.cola, base.fotos], async () => {
      await base.cola.update(envio.id, {
        estado: 'enviado',
        ultimoError: null,
        siguienteIntento: null,
        intentos: envio.intentos + 1,
        payload: { ...payload, enviadoEn: new Date(this.#ahora()).toISOString() },
      })
      for (const id of fotoIds) await base.fotos.update(id, { blob: null, estado: 'subida' })
    })
  }

  /** Caja chica: la foto del comprobante primero y después el movimiento, idempotente por id. */
  async #enviarCaja(envio: EnvioCola): Promise<void> {
    const payload = envio.payload as PayloadCajaLocal
    if (!this.#transporte.registrarCaja) throw new ErrorTransporte('Este servidor no recibe caja chica.', { status: 0, code: 'PGRST202' })
    // SUPUESTO: los comprobantes van en «centro/finanzas/…» (0006): solo los leen dirección,
    // administración y quien los subió.
    const ruta = await this.#subirFotoDeCola(envio, payload.fotoId, payload.autorId, `${payload.movimiento.centro_id}/finanzas/${payload.fotoId}.jpg`)
    const movimiento: MovimientoCajaEnvio = {
      ...payload.movimiento,
      comprobante_ruta: ruta,
      ...(payload.autorId ? { creado_por: payload.autorId } : {}),
    }
    await this.#exigirQuePuedaEnviar(payload.autorId)
    await conTiempoLimite(this.#transporte.registrarCaja(movimiento), this.#limiteRpc)
    // Enviado: el monto ya no se guarda en el celular (vive solo en finanzas).
    const { monto: _monto, ...sinMonto } = payload.movimiento
    void _monto
    await this.#marcarEnviado(envio, { ...payload, movimiento: sinMonto }, [payload.fotoId])
  }

  /** Un pendiente del centro, con su foto primero, o un cambio. */
  async #enviarRegistro(envio: EnvioCola): Promise<void> {
    const payload = envio.payload as PayloadRegistro
    const { autorId, fotoId } = payload
    if (!this.#transporte.insertarRegistro) throw new ErrorTransporte('Este servidor no recibe pendientes.', { status: 0, code: 'PGRST205' })
    // Sin autor, `creado_por` no va: lo pone la base con la sesión.
    const { creado_por: _autor, ...fila } = payload.fila
    void _autor
    if (autorId) fila.creado_por = autorId
    if (fotoId) fila.foto_ruta = await this.#subirFotoDeCola(envio, fotoId, autorId, rutaFoto(String(fila.centro_id), String(fila.abierta_el), fotoId))
    await this.#exigirQuePuedaEnviar(autorId)
    await conTiempoLimite(
      this.#transporte.insertarRegistro(envio.tipo === TIPO_INCIDENCIA ? 'incidencias' : 'incidencias_cambios', fila),
      this.#limiteRpc,
    )
    await this.#marcarEnviado(envio, { ...payload, fila }, fotoId ? [fotoId] : [])
  }

  /** Una entrega de un pedido: primero sus fotos nuevas, al bucket del portal, y después la entrega. */
  async #enviarEntrega(envio: EnvioCola): Promise<void> {
    const payload = envio.payload as PayloadEntrega
    const { autorId, fotoIds, entrega } = payload
    if (!this.#transporte.registrarEntrega) throw new ErrorTransporte('Este servidor no recibe entregas.', { status: 0, code: 'PGRST202' })
    const fotos = [...payload.p.fotos]
    for (const id of fotoIds) fotos.push(await this.#subirFotoDeCola(envio, id, autorId, `${entrega.carpeta}/${id}.jpg`, BUCKET_PORTAL))
    const p = { ...payload.p, fotos }
    await this.#exigirQuePuedaEnviar(autorId)
    await conTiempoLimite(this.#transporte.registrarEntrega(p), this.#limiteRpc)
    await this.#marcarEnviado(envio, { ...payload, p, fotoIds: [] }, fotoIds)
  }

  /** ¿Lo que no se aceptó fue una foto? El servidor habla de ella, o no subió y no fue por falta de permiso. */
  async #fueLaFoto(envio: EnvioCola, error: unknown): Promise<boolean> {
    const { fotoId, fotoIds } = envio.payload as { fotoId?: string | null; fotoIds?: string[] }
    const ids = fotoIds ?? (fotoId ? [fotoId] : [])
    if (ids.length === 0) return false
    const { code, message } = error as { code?: string; message?: string }
    if (/\bfotos?\b/i.test(message ?? '')) return true
    return code !== '42501' && (await this.#base.fotos.bulkGet(ids)).some((f) => f?.estado !== 'subida')
  }

  /** Lo que quedó «enviando» con el candado libre es de una pestaña que se cerró a la mitad. */
  async #recuperarHuerfanas(): Promise<void> {
    await this.#base.capturas
      .where('estado')
      .equals('enviando')
      .modify((c) => {
        c.estado = 'pendiente'
      })
    await this.#base.cola
      .where('estado')
      .equals('enviando')
      .modify((e) => {
        e.estado = 'pendiente'
      })
  }

  /**
   * La siguiente pendiente cuya espera ya pasó: primero las de menos intentos (una captura que
   * falla siempre no detiene a las demás) y luego la más antigua. Las que esperan a que se cree su parvada
   * o a una anulación anterior no cuentan todavía.
   */
  async #siguienteCandidata(intentadas: Set<string>, usuario: string | undefined): Promise<CapturaLocal | undefined> {
    const ahora = this.#ahora()
    const pendientes = (await this.#base.capturas.where('estado').equals('pendiente').toArray()).filter((c) => esDe(c, usuario))
    const sinCrear = await parvadasSinCrear(this.#base)
    return pendientes
      .filter(
        (c) =>
          !intentadas.has(c.id) && !filaEnEspera(c.siguienteIntento, ahora) && !esperaParvada(c, sinCrear) && !esperaOtraAnulacion(c, pendientes),
      )
      .sort((a, b) => a.intentos - b.intentos || a.capturadoEn.localeCompare(b.capturadoEn))[0]
  }

  async #enviarUna(candidata: CapturaLocal): Promise<ResultadoUno> {
    const base = this.#base
    const inicioIso = new Date(this.#ahora()).toISOString()

    // 1. Marcar «enviando» (si nadie la cambió mientras tanto).
    const captura = await base.transaction('rw', base.capturas, async () => {
      const actual = await base.capturas.get(candidata.id)
      if (!actual || actual.estado !== 'pendiente') return null
      await base.capturas.update(actual.id, { estado: 'enviando', ultimoIntento: inicioIso })
      return actual
    })
    if (!captura) return 'omitida'
    const revision = captura.revision ?? 0

    try {
      // 2. Fotos primero (idempotente).
      const fotos: FotoLocal[] = []
      for (const fotoId of captura.fotoIds) {
        const foto = await base.fotos.get(fotoId)
        if (!foto) throw new ErrorFotoFaltante(fotoId)
        if (foto.estado === 'subida' && foto.ruta) {
          fotos.push(foto)
          continue
        }
        if (!foto.blob) throw new ErrorFotoFaltante(fotoId)
        // La ruta se decide una vez y se guarda: los reintentos suben al mismo lugar.
        const ruta = foto.ruta ?? rutaFoto(captura.centroId, captura.fecha, foto.id)
        if (!foto.ruta || foto.colaId !== captura.id) await base.fotos.update(foto.id, { ruta, colaId: captura.id })
        await this.#exigirQuePuedaEnviar(captura.autorId)
        await conTiempoLimite(this.#transporte.subirFoto(ruta, foto.blob, captura.autorId), this.#limiteFoto)
        await base.fotos.update(foto.id, { estado: 'subida' })
        fotos.push({ ...foto, ruta, estado: 'subida' })
      }

      // 3. La captura, con las rutas.
      const payload = construirPayload(captura, fotos, this.#dispositivo())
      await this.#exigirQuePuedaEnviar(captura.autorId)
      const respuesta = await conTiempoLimite(this.#transporte.enviarCaptura(payload), this.#limiteRpc)

      // 4. Éxito.
      const enviadaEn = new Date(this.#ahora()).toISOString()
      await base.transaction('rw', [base.capturas, base.fotos, base.anteriores], async () => {
        const actual = await base.capturas.get(captura.id)
        if (!actual) return
        if ((actual.revision ?? 0) !== revision) {
          // Se editó o se volvió a encolar mientras se enviaba: lo nuevo se manda en la siguiente vuelta.
          await base.capturas.update(actual.id, {
            resultado: respuesta,
            ultimoError: undefined,
            estado: actual.estado === 'enviando' ? 'pendiente' : actual.estado,
          })
          return
        }
        await base.capturas.update(actual.id, {
          estado: 'enviada',
          resultado: respuesta,
          enviadaEn,
          intentos: actual.intentos + 1,
          ultimoError: undefined,
          siguienteIntento: undefined,
        })
        // Se libera el espacio de las fotos: la ruta queda para verlas desde el servidor.
        for (const foto of fotos) await base.fotos.update(foto.id, { blob: null, estado: 'subida' })
        await guardarAnterior(base, actual)
      })
      return 'enviada'
    } catch (fallo) {
      const error = await this.#revisarFallo(fallo, captura.autorId)
      if (error instanceof ErrorSesionCambio || error instanceof ErrorOtraPestana) {
        await base.transaction('rw', base.capturas, async () => {
          const actual = await base.capturas.get(captura.id)
          if (actual?.estado === 'enviando') await base.capturas.update(actual.id, { estado: 'pendiente', siguienteIntento: undefined })
        })
        return error instanceof ErrorSesionCambio ? 'sesion_cambio' : 'otra_pestana'
      }
      const { reintentar, mensaje } = clasificarError(error)
      const ahora = this.#ahora()
      let pausa = 0
      await base.transaction('rw', base.capturas, async () => {
        const actual = await base.capturas.get(captura.id)
        if (!actual) return
        const intentos = actual.intentos + 1
        const cambios: Partial<CapturaLocal> = { intentos, ultimoError: mensaje }
        if (actual.estado === 'enviando') {
          if (reintentar) {
            pausa = ahora + esperaReintento(intentos, this.#azar)
            cambios.estado = 'pendiente'
            cambios.siguienteIntento = new Date(pausa).toISOString()
          } else {
            cambios.estado = 'error'
            cambios.siguienteIntento = undefined
          }
        }
        await base.capturas.update(actual.id, cambios)
      })
      if (reintentar) {
        // Sin señal o servidor caído: las demás también esperan (no tiene caso intentarlas ya).
        this.#pausar(pausa)
        return 'reintentar'
      }
      return 'error'
    }
  }

  // --- Programación y limpieza -----------------------------------------------------------------

  async #programar(): Promise<void> {
    if (this.#temporizador) clearTimeout(this.#temporizador)
    this.#temporizador = null
    if (!this.#iniciado) return
    if (this.#otraPestana) {
      this.#temporizador = setTimeout(() => void this.intentar(), ESPERA_OTRA_PESTANA_MS)
      return
    }
    if (!this.#enLinea()) return // El evento «online» dispara el siguiente intento.
    // Sin sesión no se programa nada: al entrar alguien, la pantalla pide un intento.
    if (this.#usuario === null) return
    const usuario = this.#usuario
    // Lo que espera a su parvada no está listo: contarlo haría intentar sin parar mientras la separación no salga.
    const sinCrear = await parvadasSinCrear(this.#base)
    const capturas = (await this.#base.capturas.where('estado').equals('pendiente').toArray()).filter((c) => esDe(c, usuario))
    // Tampoco está listo un cambio cuya alta no ha salido, ni lo que esta versión no sabe enviar.
    const cola = (await this.#base.cola.where('estado').equals('pendiente').toArray()).filter((e) => seEnvia(e) && esDeCola(e, usuario))
    const esperan = await cambiosEnEspera(cola, this.#base)
    const pendientes = [
      ...capturas.filter((c) => !esperaParvada(c, sinCrear) && !esperaOtraAnulacion(c, capturas)),
      ...cola.filter((e) => !esperan.has(e.id)).map((e) => ({ siguienteIntento: e.siguienteIntento ?? undefined })),
    ]
    if (pendientes.length === 0) return
    const ahora = this.#ahora()
    const proxima = Math.min(...pendientes.map((c) => (filaEnEspera(c.siguienteIntento, ahora) ? Date.parse(c.siguienteIntento!) : ahora)))
    const cuando = enEspera(this.#pausaHasta, ahora) ? Math.max(proxima, this.#pausaHasta) : proxima
    // Si algo quedó listo sin espera (por ejemplo, se encoló durante la vuelta), se intenta en un momento.
    // Nunca se duerme más que el intervalo: si el reloj se corrige, lo nota en la siguiente revisión.
    const espera = Math.min(Math.max(cuando - ahora, 250), INTERVALO_MS)
    this.#temporizador = setTimeout(() => void this.intentar(), espera)
  }

  /** Borra capturas enviadas hace más de 7 días y fotos huérfanas viejas. */
  async #limpiarViejas(): Promise<void> {
    const ahora = this.#ahora()
    if (ahora - this.#ultimaLimpieza < CADA_CUANTO_LIMPIAR_MS) return
    this.#ultimaLimpieza = ahora
    await limpiarCapturasViejas(this.#base, ahora)
  }
}

/**
 * Limpieza: capturas «enviada» con más de 7 días (y sus fotos, ya sin blob) y fotos que nadie usa
 * con más de 7 días (se tomaron y se descartó el formulario). Borradores, pendientes y errores nunca
 * se borran solos, ni las fotos de envíos de la `cola` que todavía no se han enviado. De la `cola` se borran los
 * pendientes del centro y las entregas enviados hace más de 7 días, que ya vienen en la descarga; la caja chica se queda.
 */
export async function limpiarCapturasViejas(base: BaseMurlotApp = baseLocal, ahora: number = Date.now()): Promise<number> {
  const corte = new Date(ahora - DIAS_CONSERVAR_ENVIADAS * DIA_MS).toISOString()
  return base.transaction('rw', [base.capturas, base.fotos, base.cola], async () => {
    const viejas = await base.capturas.where('enviadaEn').below(corte).filter((c) => c.estado === 'enviada').toArray()
    const fotosViejas = viejas.flatMap((c) => c.fotoIds)
    await base.capturas.bulkDelete(viejas.map((c) => c.id))
    await base.fotos.bulkDelete(fotosViejas)
    await base.cola
      .where('estado')
      .equals('enviado')
      .filter((e) => (esRegistro(e) || e.tipo === TIPO_ENTREGA) && ((e.payload as PayloadRegistro).enviadoEn ?? e.creadoEn) < corte)
      .delete()

    const usadas = new Set<string>()
    await base.capturas.each((c) => c.fotoIds.forEach((id) => usadas.add(id)))
    // Envíos sin terminar de la cola genérica: su foto va en el payload o ligada por `colaId`.
    const sinEnviar = new Set<string>()
    await base.cola
      .filter((e) => e.estado !== 'enviado')
      .each((e) => {
        sinEnviar.add(e.id)
        const { fotoId, fotoIds = [] } = (e.payload ?? {}) as { fotoId?: string; fotoIds?: string[] }
        for (const id of fotoId ? [fotoId] : fotoIds) usadas.add(id)
      })
    const huerfanas = await base.fotos
      .filter((f) => !usadas.has(f.id) && !(f.colaId && sinEnviar.has(f.colaId)) && f.tomadaEn < corte)
      .primaryKeys()
    await base.fotos.bulkDelete(huerfanas)
    return viejas.length
  })
}

// --- Motor de la app (uno por pestaña) -------------------------------------------------------

let motor: MotorSincronizacion | null = null

function motorDeLaApp(): MotorSincronizacion {
  motor ??= new MotorSincronizacion()
  return motor
}

/**
 * Cambia el motor de la app (pruebas: transporte falso, reloj, señal). Detiene el anterior.
 * Si el anterior estaba iniciado, el nuevo también se inicia.
 */
export function configurarSincronizacion(opciones: OpcionesMotor = {}): MotorSincronizacion {
  const estabaIniciado = motor?.iniciado ?? false
  motor?.detener()
  motor = new MotorSincronizacion(opciones)
  if (estabaIniciado) motor.iniciar()
  return motor
}

/** El motor actual de la app. */
export function obtenerMotor(): MotorSincronizacion {
  return motorDeLaApp()
}

/**
 * Arranca el envío automático: recupera lo que quedó a medias, intenta enviar y monta las escuchas
 * de señal y el intervalo. Idempotente; se llama al abrir la app (y desde `useEstadoCola`).
 * Devuelve una función para detenerlo.
 */
export function iniciarSincronizacion(): () => void {
  const m = motorDeLaApp()
  m.iniciar()
  // Pide al navegador que no borre la base local cuando falte espacio (RNF-01: 7 días y 200 fotos).
  if (typeof navigator !== 'undefined' && typeof navigator.storage?.persist === 'function') {
    navigator.storage.persist().catch(() => undefined)
  }
  return () => m.detener()
}

export function detenerSincronizacion(): void {
  motor?.detener()
}

/** Pide un intento de envío (si hay señal). No espera a que termine. */
export function intentarEnviar(): Promise<void> {
  return motorDeLaApp().intentar()
}

/**
 * La cuenta se activó o la persona entró: quita las esperas e intenta ya. No toca lo que está en
 * «error». Se puede llamar sin nada pendiente, sin señal, varias veces o a media vuelta.
 */
export function reanudarEnvios(): Promise<void> {
  return motorDeLaApp().alVolverSenal()
}

/** Botón «Reintentar»: incluye las capturas con error. Espera a que termine la vuelta. */
export function reintentarAhora(): Promise<void> {
  return motorDeLaApp().reintentarAhora()
}
