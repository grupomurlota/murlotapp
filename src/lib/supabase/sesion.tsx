import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { CLAVE_SESION, supabase as clientePorDefecto } from './cliente'
import { destinoDeAcceso } from './destinoAcceso'
import { ErrorAccesoPausado, alPausarAcceso, conAccesoActivo, type EstadoAcceso } from './estadoAcceso'
import { ROLES_DE_CENTRO, esRol, tieneRolDeRed, type RolApp } from './roles'
import { SesionContexto, type EstadoSesion } from './sesionContexto'
import { esMembresiaVigente, fechaHoyMexico, type CentroResumen, type Membresia, type Persona } from './tipos'

/** Llaves de localStorage de la sesión (también las borra «Reiniciar datos de demostración»). */
export const CLAVE_CENTRO_ACTIVO = 'murlotapp.centroActivo'
export const PREFIJO_PERFIL = 'murlotapp.perfil.'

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
  // Persona con la sesión ahora y número de la última carga pedida: una respuesta de otra persona
  // o de una carga anterior no aplica nada ni escribe en el celular.
  const uidActual = useRef<string | null>(null)
  const ultimaCarga = useRef(0)
  const [centroElegido, setCentroElegido] = useState<string | null>(() => leerLocal(CLAVE_CENTRO_ACTIVO))

  // 1. Sesión guardada y cambios de sesión.
  useEffect(() => {
    if (!cliente) return
    let activo = true
    const usarSesion = (nueva: Session | null, sinConexion = false) => {
      setSesion(nueva)
      setSesionSinConexion(sinConexion && nueva !== null)
    }
    // Sin señal (o con un error de red), la sesión guardada sigue valiendo para abrir Centros.
    const sesionSiNoHaySenal = (error: unknown): Session | null =>
      esErrorReintentable(error) || sinSenal() ? leerSesionGuardada() : null

    cliente.auth
      .getSession()
      .then(({ data, error }) => {
        if (!activo) return
        if (data.session) usarSesion(data.session)
        else usarSesion(sesionSiNoHaySenal(error), true)
      })
      .catch((error: unknown) => {
        if (activo) usarSesion(sesionSiNoHaySenal(error), true)
      })
      .finally(() => {
        if (activo) setRevisandoSesion(false)
      })
    // No se llama a Supabase dentro de este aviso (lo recomienda supabase-js): solo se guarda la sesión.
    const { data } = cliente.auth.onAuthStateChange((evento, nueva) => {
      if (!activo) return
      // INITIAL_SESSION vacío lo decide getSession() (que sabe si fue por falta de señal).
      if (evento === 'INITIAL_SESSION' && nueva === null) return
      usarSesion(nueva)
      setRevisandoSesion(false)
    })
    return () => {
      activo = false
      data.subscription.unsubscribe()
    }
  }, [cliente])

  const uid = sesion?.user?.id ?? null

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
      const numero = ++ultimaCarga.current
      const sigueVigente = () => ultimaCarga.current === numero && uidActual.current === uid
      const enMemoria = () => (cargaAplicada.current?.uid === uid ? cargaAplicada.current : null)
      const dia = fechaHoyMexico()
      try {
        const { datos: perfil, acceso } = await conAccesoActivo(cliente, () => descargarPerfil(cliente, uid))
        if (!sigueVigente()) return
        escribirLocal(PREFIJO_PERFIL + uid, JSON.stringify(perfil))
        aplicar({ uid, perfil, acceso, origen: 'servidor', dia })
      } catch (error) {
        if (!sigueVigente()) return
        const actual = enMemoria()
        if (error instanceof ErrorAccesoPausado) {
          // En pausa la base puede responder vacío: se conserva el perfil que haya y no se guarda nada.
          if (actual && actual.origen !== 'falta') {
            aplicar({ ...actual, acceso: error.acceso })
            return
          }
          const guardado = leerPerfilGuardado(uid)
          const perfil = guardado ?? (await perfilSinRoles(cliente, uid))
          if (!sigueVigente()) return
          aplicar({ uid, perfil, acceso: error.acceso, origen: guardado ? 'copia' : 'servidor', dia })
          return
        }
        // Sin señal o error del servidor: lo que ya se sabía sigue igual, también una pausa conocida.
        if (actual) return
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
    void cargar(uid)
    return () => {
      uidActual.current = null
    }
  }, [uid, cargar, aplicar])

  const revisarAcceso = useCallback(async () => {
    if (uidActual.current) await cargar(uidActual.current)
  }, [cargar])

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
  const centroActivo = centrosDeTrabajo.find((c) => c.id === centroElegido) ?? centrosDeTrabajo[0] ?? null

  const destinoAcceso = destinoDeAcceso({
    estado: estadoAcceso?.estado ?? null,
    marcaEnToken: leerMustChangePassword(sesion),
    personaActiva: perfilActual.persona?.activa ?? null,
    usandoCopiaConRoles: cargaActual?.origen === 'copia' && roles.length > 0,
  })

  const elegirCentro = useCallback((centroId: string) => {
    escribirLocal(CLAVE_CENTRO_ACTIVO, centroId)
    setCentroElegido(centroId)
  }, [])

  const reintentarPerfil = useCallback(() => {
    // Solo se descarta lo que falló: un perfil o una pausa ya conocidos siguen mientras se revisa.
    if (cargaAplicada.current?.origen === 'falta') aplicar(null)
    void revisarAcceso()
  }, [aplicar, revisarAcceso])

  const refrescarSesion = useCallback(async () => {
    if (!cliente) return
    const { data, error } = await cliente.auth.refreshSession()
    if (error) throw error
    setSesion(data.session)
    setSesionSinConexion(false)
  }, [cliente])

  const salir = useCallback(async () => {
    // Desde aquí, una carga que siga en camino ya no aplica nada ni vuelve a guardar el perfil.
    uidActual.current = null
    if (uid) escribirLocal(PREFIJO_PERFIL + uid, null)
    if (cliente) {
      // Solo cierra este celular; si no hay señal, la sesión local se borra igual.
      await cliente.auth.signOut({ scope: 'local' }).catch(() => undefined)
    }
    // Por si supabase-js no alcanzó a borrarla (sin señal): que no se vuelva a usar sin conexión.
    escribirLocal(CLAVE_SESION, null)
    setSesion(null)
    setSesionSinConexion(false)
    aplicar(null)
  }, [cliente, uid, aplicar])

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
