import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { borrarLocales } from '../borrarLocales'
import { borrarVisitas, borrarVisitasAlSalir } from '../offline/borrarVisitas'
import { CLAVE_SESION, supabase as clientePorDefecto } from './cliente'
import { destinoDeAcceso } from './destinoAcceso'
import { ErrorAccesoPausado, alPausarAcceso, conAccesoActivo, type EstadoAcceso } from './estadoAcceso'
import { cortarRenovaciones } from './red'
import { ROLES_DE_CENTRO, esRol, tieneRolDeRed, type RolApp } from './roles'
import { SesionContexto, type EstadoSesion } from './sesionContexto'
import { esMembresiaVigente, fechaHoyMexico, type CentroResumen, type Membresia, type Persona } from './tipos'

/** Llaves de localStorage de la sesión (también las borra «Reiniciar datos de demostración»). */
export const PREFIJO_CENTRO_ACTIVO = 'murlotapp.centroActivo.'
/** Llave de versiones anteriores, sin persona: pasa una sola vez a quien tenía la sesión al abrir la app. */
export const CLAVE_CENTRO_ANTERIOR = 'murlotapp.centroActivo'
export const PREFIJO_PERFIL = 'murlotapp.perfil.'
/** Lo último que contestó el portal a cada cliente (`usePortal.ts`). */
export const PREFIJO_PORTAL = 'murlotapp.portal.'
/** Nombre de la caché con los documentos que cada cliente guardó en su celular (`guardados.ts`). */
export const PREFIJO_BIBLIOTECA = 'murlota-biblioteca:'
/** Hasta dónde leyó cada cliente sus incidencias en ese celular (`vistos.ts`). */
export const PREFIJO_PORTAL_VISTOS = 'murlotapp.portalVistos.'
/** El reporte que cada cliente escribió y no ha enviado (`borradorReporte.ts`). Sigue el uid, un punto y la organización. */
export const PREFIJO_PORTAL_BORRADOR = 'murlotapp.portalBorrador.'

interface Perfil {
  persona: Persona | null
  membresias: Membresia[]
  centros: CentroResumen[]
}

const PERFIL_VACIO: Perfil = { persona: null, membresias: [], centros: [] }

/** Perfil y estado de la cuenta de un mismo `uid`, tal como se aplicaron. */
interface Carga {
  uid: string
  perfil: Perfil
  acceso: EstadoAcceso | null
  /** De dónde salió el perfil: `falta` = no se pudo cargar y no había copia en el celular. */
  origen: 'servidor' | 'copia' | 'falta'
  /** Día en que se cargó: la vigencia de los roles se vuelve a calcular al cambiar de día. */
  dia: string
}

function leerLocal(clave: string): string | null {
  try {
    return globalThis.localStorage?.getItem(clave) ?? null
  } catch {
    return null
  }
}

function escribirLocal(clave: string, valor: string | null): void {
  try {
    if (valor === null) globalThis.localStorage?.removeItem(clave)
    else globalThis.localStorage?.setItem(clave, valor)
  } catch {
    // Almacenamiento lleno o bloqueado: la app sigue funcionando sin recordar el dato.
  }
}

/**
 * SUPUESTO: el perfil (persona, membresías y centros) se guarda en localStorage para que
 * el espacio Centros abra sin señal. El bloque 2 puede moverlo a Dexie. No guarda contraseñas
 * ni montos, solo lo que la persona ya puede ver.
 */
function leerPerfilGuardado(uid: string): Perfil | null {
  const texto = leerLocal(PREFIJO_PERFIL + uid)
  if (!texto) return null
  try {
    return JSON.parse(texto) as Perfil
  } catch {
    return null
  }
}

function consultarPersona(cliente: SupabaseClient, uid: string) {
  return cliente.from('personas').select('*').eq('id', uid).maybeSingle()
}

async function descargarPerfil(cliente: SupabaseClient, uid: string): Promise<Perfil> {
  const [personaRes, membresiasRes, centrosRes] = await Promise.all([
    consultarPersona(cliente, uid),
    cliente.from('membresias').select('*').eq('persona_id', uid),
    // La base solo devuelve los centros que la persona puede ver (permisos por fila).
    cliente.from('centros').select('id, codigo, nombre, activo').is('archivado_en', null).order('nombre'),
  ])
  const error = personaRes.error ?? membresiasRes.error ?? centrosRes.error
  if (error) throw error
  return {
    persona: (personaRes.data as Persona | null) ?? null,
    membresias: ((membresiasRes.data ?? []) as Membresia[]).filter((m) => esRol(m.rol)),
    centros: (centrosRes.data ?? []) as CentroResumen[],
  }
}

/** En pausa y sin copia en el celular: solo la persona, sin roles (nulo si tampoco se pudo leer). */
async function perfilSinRoles(cliente: SupabaseClient, uid: string): Promise<Perfil> {
  try {
    const { data } = await consultarPersona(cliente, uid)
    return { ...PERFIL_VACIO, persona: (data as Persona | null) ?? null }
  } catch {
    return PERFIL_VACIO
  }
}

function leerMustChangePassword(sesion: Session | null): boolean {
  return sesion?.user?.app_metadata?.must_change_password === true
}

function sinSenal(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false
}

function esErrorReintentable(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'AuthRetryableFetchError'
}

/**
 * Sesión guardada en el celular por supabase-js, aunque su token de acceso ya haya vencido.
 * Sin señal, supabase-js no puede renovarla y `getSession()` responde `null` con un error
 * reintentable, pero la deja guardada. Con ella basta el uid para abrir Centros con el perfil
 * guardado; las consultas al servidor esperan a que vuelva la señal y supabase-js la renueve
 * (aviso TOKEN_REFRESHED). Si la sesión de verdad terminó (salir, contraseña cambiada en otro
 * lado), supabase-js la borra y aquí no hay nada que leer.
 */
function leerSesionGuardada(): Session | null {
  const texto = leerLocal(CLAVE_SESION)
  if (!texto) return null
  try {
    const sesion = JSON.parse(texto) as Partial<Session> | null
    if (sesion && typeof sesion.user?.id === 'string' && typeof sesion.refresh_token === 'string') {
      return sesion as Session
    }
  } catch {
    // Sesión dañada: se trata como si no hubiera.
  }
  return null
}

/**
 * supabase-js guarda la sesión antes de avisar. Si el aviso es de una sesión que ya no está en uso,
 * se vuelve a dejar guardada la que sí (o ninguna). Si lo guardado ya es otra cosa, no se toca.
 */
function quitarDeGuardada(ajena: Session, enUso: Session | null): void {
  if (leerSesionGuardada()?.refresh_token !== ajena.refresh_token) return
  escribirLocal(CLAVE_SESION, enUso && JSON.stringify(enUso))
}

/** Cuánto espera «Salir» a supabase-js antes de limpiar el celular por su cuenta. */
const LIMITE_SALIR_MS = 5_000
const LIMITE_SALIR_SIN_SENAL_MS = 1_000
/**
 * Con el token vencido, supabase-js insiste unos 25 s en renovarlo antes de contestar. Si el celular dice
 * que no hay señal no se le espera; si dice que sí, se le da este tiempo y después se abre con lo guardado.
 */
const LIMITE_RENOVAR_AL_ABRIR_MS = 3_000
/** supabase-js renueva el token si le quedan menos de 90 s; aquí se deja un margen mayor. */
const MARGEN_RENOVAR_S = 120

function necesitaRenovarse(sesion: Session | null): boolean {
  return typeof sesion?.expires_at === 'number' && sesion.expires_at - Date.now() / 1000 < MARGEN_RENOVAR_S
}

/** Espera a que la promesa termine, bien o mal, pero no más de `ms`. Nunca lanza. */
async function conLimite(promesa: PromiseLike<unknown>, ms: number): Promise<void> {
  let temporizador: ReturnType<typeof setTimeout> | undefined
  const limite = new Promise<void>((resolver) => {
    temporizador = setTimeout(resolver, ms)
  })
  try {
    await Promise.race([promesa, limite])
  } catch {
    // Quien llama limpia el celular igual.
  } finally {
    clearTimeout(temporizador)
  }
}

interface Props {
  children: ReactNode
  /** Para pruebas: un cliente falso. Por defecto, el cliente real de `cliente.ts`. */
  cliente?: SupabaseClient | null
}

export function SesionProvider({ children, cliente = clientePorDefecto }: Props) {
  const [sesion, setSesion] = useState<Session | null>(null)
  const [sesionSinConexion, setSesionSinConexion] = useState(false)
  const [revisandoSesion, setRevisandoSesion] = useState(cliente !== null)
  const [carga, setCarga] = useState<Carga | null>(null)
  // Lo mismo que `carga`, para leerlo al terminar una descarga sin esperar otro dibujo.
  const cargaAplicada = useRef<Carga | null>(null)
  // Persona con la sesión ahora, número de la última carga pedida y de la última que tuvo respuesta:
  // lo que llegue de otra persona, o de una carga anterior a la última respuesta, no aplica nada ni
  // escribe en el celular. Una falla de red no es una respuesta: no descarta la que venga en camino.
  const uidActual = useRef<string | null>(null)
  const ultimaPedida = useRef(0)
  const ultimaRespondida = useRef(0)
  // La sesión en uso, para compararla con lo que avisa supabase-js, y cuántas veces ha entrado alguien:
  // así `salir()` sabe si alguien entró mientras terminaba.
  const sesionEnUso = useRef<Session | null>(null)
  const entradas = useRef(0)
  // La sesión guardada con la que se abrió sin esperar a supabase-js, y cuándo termina él de revisarla.
  const abiertaSinEsperar = useRef<Session | null>(null)
  const revisionInicial = useRef<Promise<unknown>>(Promise.resolve())
  const [centroElegido, setCentroElegido] = useState<{ uid: string; centroId: string } | null>(null)
  // Quién tenía la sesión al abrir la app (nulo: nadie; sin definir: todavía se revisa) y el centro que
  // había elegido con una versión anterior.
  const [uidAlAbrir, setUidAlAbrir] = useState<string | null | undefined>(undefined)
  const [centroAnterior] = useState(() => leerLocal(CLAVE_CENTRO_ANTERIOR))

  const usarSesion = useCallback((nueva: Session | null, sinConexion = false) => {
    if (nueva && nueva.user.id !== sesionEnUso.current?.user.id) entradas.current += 1
    sesionEnUso.current = nueva
    setSesion(nueva)
    setSesionSinConexion(sinConexion && nueva !== null)
  }, [])

  // 1. Sesión guardada y cambios de sesión.
  useEffect(() => {
    if (!cliente) return
    let activo = true
    // Sin señal (o con un error de red), la sesión guardada sigue valiendo para abrir Centros.
    const sesionSiNoHaySenal = (error: unknown): Session | null =>
      esErrorReintentable(error) || sinSenal() ? leerSesionGuardada() : null

    // Lo que contesta supabase-js. Si ya se abrió con la guardada, solo decide sobre esa: quien salió
    // mientras tanto no vuelve a entrar, y a quien entró después no se le quita su sesión.
    const alRevisar = (vigente: Session | null, error: unknown) => {
      if (!activo) return
      const abierta = abiertaSinEsperar.current
      if (abierta && sesionEnUso.current !== abierta) return
      const guardada = vigente ? null : sesionSiNoHaySenal(error)
      if (abierta && guardada?.user.id === abierta.user.id) return
      usarSesion(vigente ?? guardada, vigente === null)
    }
    const sinEsperar = setTimeout(
      () => {
        const guardada = leerSesionGuardada()
        if (!guardada || sesionEnUso.current || !necesitaRenovarse(guardada)) return
        abiertaSinEsperar.current = guardada
        usarSesion(guardada, true)
        setRevisandoSesion(false)
      },
      sinSenal() ? 0 : LIMITE_RENOVAR_AL_ABRIR_MS,
    )

    revisionInicial.current = cliente.auth
      .getSession()
      .then(({ data, error }) => alRevisar(data.session, error))
      .catch((error: unknown) => alRevisar(null, error))
      .finally(() => {
        clearTimeout(sinEsperar)
        if (activo) setRevisandoSesion(false)
      })
    // No se llama a Supabase dentro de este aviso (lo recomienda supabase-js): solo se guarda la sesión.
    const { data } = cliente.auth.onAuthStateChange((evento, nueva) => {
      if (!activo) return
      // INITIAL_SESSION vacío lo decide getSession() (que sabe si fue por falta de señal).
      if (evento === 'INITIAL_SESSION' && nueva === null) return
      const enUso = sesionEnUso.current
      // Un cierre anterior que termina tarde: la sesión de quien está ahora sigue guardada.
      if (evento === 'SIGNED_OUT' && enUso && leerSesionGuardada()?.user.id === enUso.user.id) return
      // Una petición que empezó con otra sesión y contesta tarde. Al cambiar la contraseña, supabase-js
      // guarda y avisa la sesión con la que empezó, aunque ya se haya cerrado, sea de otra persona o su
      // token se haya renovado: manda la que está en uso. Un token renovado sí es nuevo, así que ahí se
      // compara la persona; sin nadie dentro solo vale antes de la primera entrada (al abrir la app).
      const ajena =
        evento === 'USER_UPDATED'
          ? nueva?.refresh_token !== enUso?.refresh_token
          : evento === 'TOKEN_REFRESHED' && (enUso ? nueva?.user.id !== enUso.user.id : entradas.current > 0)
      if (nueva && ajena) {
        quitarDeGuardada(nueva, enUso)
        return
      }
      usarSesion(nueva)
      setRevisandoSesion(false)
    })
    return () => {
      activo = false
      clearTimeout(sinEsperar)
      data.subscription.unsubscribe()
    }
  }, [cliente, usarSesion])

  const uid = sesion?.user?.id ?? null
  if (uidAlAbrir === undefined && !revisandoSesion) setUidAlAbrir(uid)

  const aplicar = useCallback((nueva: Carga | null) => {
    const actual = cargaAplicada.current
    // Si nada cambió se deja el mismo objeto: no se vuelve a dibujar la pantalla.
    if (nueva && actual && JSON.stringify(nueva) === JSON.stringify(actual)) return
    cargaAplicada.current = nueva
    setCarga(nueva)
  }, [])

  // 2. Estado de la cuenta, persona, membresías y centros de quien entró. Nunca lanza.
  const cargar = useCallback(
    async (uid: string) => {
      if (!cliente) return
      const numero = ++ultimaPedida.current
      const sigueVigente = () => numero > ultimaRespondida.current && uidActual.current === uid
      const enMemoria = () => (cargaAplicada.current?.uid === uid ? cargaAplicada.current : null)
      const responder = (nueva: Carga) => {
        ultimaRespondida.current = numero
        aplicar(nueva)
      }
      const dia = fechaHoyMexico()
      // Se abrió sin esperar a supabase-js: las consultas tampoco salen hasta que él termine. Mientras,
      // lo guardado en el celular; lo que conteste la base, también una pausa, lo reemplaza.
      if (abiertaSinEsperar.current && abiertaSinEsperar.current === sesionEnUso.current && !enMemoria()) {
        const guardado = leerPerfilGuardado(uid)
        if (guardado) aplicar({ uid, perfil: guardado, acceso: null, origen: 'copia', dia })
      }
      try {
        const { datos: perfil, acceso } = await conAccesoActivo(cliente, () => descargarPerfil(cliente, uid))
        if (!sigueVigente()) return
        escribirLocal(PREFIJO_PERFIL + uid, JSON.stringify(perfil))
        responder({ uid, perfil, acceso, origen: 'servidor', dia })
      } catch (error) {
        if (!sigueVigente()) return
        if (error instanceof ErrorAccesoPausado) {
          // En pausa la base puede responder vacío: se conserva el perfil que haya, en memoria o en el
          // celular, y no se guarda nada.
          const conocido = (): Carga | null => {
            const actual = enMemoria()
            if (actual && actual.origen !== 'falta') return actual
            const guardado = leerPerfilGuardado(uid)
            return guardado && { uid, perfil: guardado, acceso: null, origen: 'copia', dia }
          }
          let base = conocido()
          if (!base) {
            const perfil = await perfilSinRoles(cliente, uid)
            if (!sigueVigente()) return
            // Mientras tanto pudo contestar una carga anterior que sí traía los roles.
            base = conocido() ?? { uid, perfil, acceso: null, origen: 'servidor', dia }
          }
          responder({ ...base, acceso: error.acceso })
          return
        }
        // Sin señal o error del servidor: lo que ya se sabía sigue igual, también una pausa conocida.
        if (enMemoria()) return
        // Primera carga: se usa lo último que se guardó en el celular. Sin copia guardada no se sabe
        // qué roles tiene: no es «sin roles», es «no se pudo cargar».
        const guardado = leerPerfilGuardado(uid)
        aplicar({ uid, perfil: guardado ?? PERFIL_VACIO, acceso: null, origen: guardado ? 'copia' : 'falta', dia })
      }
    },
    [cliente, aplicar],
  )

  useEffect(() => {
    if (!uid) {
      aplicar(null)
      return
    }
    uidActual.current = uid
    // Lo pedido antes de que entrara (por otra persona, o por ella misma antes de salir) ya no cuenta.
    ultimaRespondida.current = ultimaPedida.current
    void cargar(uid)
    return () => {
      uidActual.current = null
    }
  }, [uid, cargar, aplicar])

  const revisarAcceso = useCallback(async () => {
    if (uidActual.current) await cargar(uidActual.current)
  }, [cargar])

  // Al renovarse una sesión que se abrió sin señal: la cuenta o los roles pudieron cambiar mientras tanto.
  const estabaSinConexion = useRef(false)
  useEffect(() => {
    if (estabaSinConexion.current && !sesionSinConexion) void revisarAcceso()
    estabaSinConexion.current = sesionSinConexion
  }, [sesionSinConexion, revisarAcceso])

  // 3. Se revisa al volver a la app con señal y cuando otra parte de la app encuentra una pausa.
  useEffect(() => {
    const alVolver = () => {
      if (document.visibilityState === 'visible' && !sinSenal()) void revisarAcceso()
    }
    document.addEventListener('visibilitychange', alVolver)
    const dejarDeEscuchar = alPausarAcceso(() => void revisarAcceso())
    return () => {
      document.removeEventListener('visibilitychange', alVolver)
      dejarDeEscuchar()
    }
  }, [revisarAcceso])

  const cargaActual = uid !== null && carga?.uid === uid ? carga : null
  const perfilActual = cargaActual?.perfil ?? PERFIL_VACIO
  const estadoAcceso = cargaActual?.acceso ?? null
  const cargando = revisandoSesion || (uid !== null && cargaActual === null)
  const errorPerfil = cargaActual?.origen === 'falta'

  const dia = cargaActual?.dia
  const membresias = useMemo(() => perfilActual.membresias.filter((m) => esMembresiaVigente(m, dia)), [perfilActual, dia])
  const roles = useMemo(() => [...new Set(membresias.map((m) => m.rol))] as RolApp[], [membresias])
  const centros = perfilActual.centros
  // Espacio Centros: solo los centros activos donde tiene un rol de centro vigente.
  // Los roles de red ven todos los centros (lista completa para Mando), pero aquí no capturan.
  const centrosDeTrabajo = useMemo(
    () =>
      centros.filter(
        (c) => c.activo !== false && membresias.some((m) => m.centro_id === c.id && ROLES_DE_CENTRO.includes(m.rol)),
      ),
    [centros, membresias],
  )
  // Lo que eligió esta persona, ahora o la última vez que usó este celular.
  const centroGuardado = useMemo(() => (uid ? leerLocal(PREFIJO_CENTRO_ACTIVO + uid) : null), [uid])
  const deAntes = uid !== null && uid === uidAlAbrir ? centroAnterior : null
  const idElegido = centroElegido && centroElegido.uid === uid ? centroElegido.centroId : (centroGuardado ?? deAntes)
  const centroActivo = centrosDeTrabajo.find((c) => c.id === idElegido) ?? centrosDeTrabajo[0] ?? null

  // Lo elegido con una versión anterior se copia a la llave de la persona y solo entonces se borra. Si aún no
  // se sabe cuáles son sus centros (el perfil no cargó, es la copia del celular o hay una pausa), se espera.
  const seSabenSusCentros =
    cargaActual?.origen === 'servidor' && (estadoAcceso === null || estadoAcceso.estado === 'activa')
  useEffect(() => {
    if (uidAlAbrir === undefined || leerLocal(CLAVE_CENTRO_ANTERIOR) === null) return
    if (uidAlAbrir !== null && (uid === null || uid === uidAlAbrir)) {
      if (uid === null) return
      const propia = PREFIJO_CENTRO_ACTIVO + uid
      const esSuyo = centrosDeTrabajo.some((c) => c.id === centroAnterior)
      if (esSuyo && leerLocal(propia) === null) escribirLocal(propia, centroAnterior)
      if (leerLocal(propia) === null && (esSuyo || !seSabenSusCentros)) return
    }
    escribirLocal(CLAVE_CENTRO_ANTERIOR, null)
  }, [uid, uidAlAbrir, centroAnterior, centrosDeTrabajo, seSabenSusCentros])

  // Quien deja de ser responsable de un centro ya no guarda en el celular quién lo visitó. En pausa no se sabe: se espera.
  const seSabenSusRoles = cargaActual !== null && !errorPerfil && (estadoAcceso === null || estadoAcceso.estado === 'activa')
  useEffect(() => {
    if (!uid || !seSabenSusRoles) return
    const suyos = membresias.flatMap((m) => (m.rol === 'responsable_centro' && m.centro_id ? [m.centro_id] : []))
    borrarVisitas(uid, suyos).catch(() => undefined)
  }, [uid, seSabenSusRoles, membresias])

  const destinoAcceso = destinoDeAcceso({
    estado: estadoAcceso?.estado ?? null,
    marcaEnToken: leerMustChangePassword(sesion),
    personaActiva: perfilActual.persona?.activa ?? null,
    usandoCopiaConRoles: cargaActual?.origen === 'copia' && roles.length > 0,
  })

  const elegirCentro = useCallback(
    (centroId: string) => {
      if (!uid) return
      escribirLocal(PREFIJO_CENTRO_ACTIVO + uid, centroId)
      setCentroElegido({ uid, centroId })
    },
    [uid],
  )

  const reintentarPerfil = useCallback(() => {
    // Solo se descarta lo que falló: un perfil o una pausa ya conocidos siguen mientras se revisa.
    if (cargaAplicada.current?.origen === 'falta') aplicar(null)
    void revisarAcceso()
  }, [aplicar, revisarAcceso])

  const refrescarSesion = useCallback(async () => {
    if (!cliente) return
    // La sesión nueva llega por el aviso TOKEN_REFRESHED, que revisa si todavía es de quien está dentro.
    const { error } = await cliente.auth.refreshSession()
    if (error) throw error
  }, [cliente])

  const salir = useCallback(async () => {
    // Desde aquí, una carga que siga en camino ya no aplica nada ni vuelve a guardar el perfil.
    uidActual.current = null
    if (uid) {
      escribirLocal(PREFIJO_PERFIL + uid, null)
      escribirLocal(PREFIJO_PORTAL + uid, null)
      escribirLocal(PREFIJO_PORTAL_VISTOS + uid, null)
      borrarLocales([`${PREFIJO_PORTAL_BORRADOR}${uid}.`])
    }
    const entradasAntes = entradas.current
    if (cliente) {
      // Con el token vencido, supabase-js primero intenta renovarlo: tarda hasta 30 s y al terminar cierra
      // la sesión que encuentre guardada, aunque ya sea de otra persona. Sin sesión guardada no renueva
      // nada: cierra al momento. (Ese token ya no sirve para avisar al servidor.)
      const guardada = leerSesionGuardada()
      if (guardada && necesitaRenovarse(guardada)) {
        escribirLocal(CLAVE_SESION, null)
        // Una renovación que ya iba en camino dejaría esperando a quien entre después, mientras no
        // conteste o siga reintentando: se corta aquí, ya sin sesión guardada que pueda cerrar.
        cortarRenovaciones(guardada.refresh_token)
      }
      // Solo cierra este celular. Si la red no contesta, no se espera: abajo se borra igual.
      // Si la app se abrió sin esperar la revisión inicial, `signOut` esperaría a que termine y cerraría la
      // sesión que haya entonces: solo se pide si para ese momento nadie más ha entrado.
      const cerrar = async () => {
        await revisionInicial.current
        if (entradas.current === entradasAntes) await cliente.auth.signOut({ scope: 'local' })
      }
      const borrarBiblioteca = async () => {
        if (uid) await globalThis.caches?.delete(PREFIJO_BIBLIOTECA + uid)
      }
      const visitas = uid ? borrarVisitasAlSalir(uid).catch(() => undefined) : null
      await conLimite(Promise.all([borrarBiblioteca(), visitas, cerrar()]), sinSenal() ? LIMITE_SALIR_SIN_SENAL_MS : LIMITE_SALIR_MS)
    }
    // Mientras terminaba ya entró alguien en este celular: lo guardado y la sesión son de esa persona.
    if (entradas.current !== entradasAntes) return
    // Por si supabase-js no alcanzó a borrarla (sin señal): que no se vuelva a usar sin conexión.
    escribirLocal(CLAVE_SESION, null)
    // Otra vez, por si algo se descargó mientras se cerraba.
    if (uid) borrarVisitasAlSalir(uid).catch(() => undefined)
    usarSesion(null)
    aplicar(null)
  }, [cliente, uid, aplicar, usarSesion])

  const valor = useMemo<EstadoSesion>(
    () => ({
      cliente,
      cargando,
      sesion,
      sesionSinConexion,
      persona: perfilActual.persona,
      errorPerfil,
      reintentarPerfil,
      membresias,
      roles,
      esRolDeRed: tieneRolDeRed(roles),
      mustChangePassword: destinoAcceso === '/cambiar-contrasena',
      estadoAcceso,
      destinoAcceso,
      revisarAcceso,
      centros,
      centrosDeTrabajo,
      centroActivo,
      elegirCentro,
      refrescarSesion,
      salir,
    }),
    [
      cliente,
      cargando,
      sesion,
      sesionSinConexion,
      perfilActual,
      errorPerfil,
      reintentarPerfil,
      membresias,
      roles,
      estadoAcceso,
      destinoAcceso,
      revisarAcceso,
      centros,
      centrosDeTrabajo,
      centroActivo,
      elegirCentro,
      refrescarSesion,
      salir,
    ],
  )

  return <SesionContexto value={valor}>{children}</SesionContexto>
}
