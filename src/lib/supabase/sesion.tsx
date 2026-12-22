import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { CLAVE_SESION, supabase as clientePorDefecto } from './cliente'
import { ROLES_DE_CENTRO, esRol, tieneRolDeRed, type RolApp } from './roles'
import { SesionContexto, type EstadoSesion } from './sesionContexto'
import { esMembresiaVigente, type CentroResumen, type Membresia, type Persona } from './tipos'

/** Llaves de localStorage de la sesión (también las borra «Reiniciar datos de demostración»). */
export const CLAVE_CENTRO_ACTIVO = 'murlotapp.centroActivo'
export const PREFIJO_PERFIL = 'murlotapp.perfil.'

interface Perfil {
  persona: Persona | null
  membresias: Membresia[]
  centros: CentroResumen[]
}

const PERFIL_VACIO: Perfil = { persona: null, membresias: [], centros: [] }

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

async function cargarPerfil(cliente: SupabaseClient, uid: string): Promise<Perfil> {
  const [personaRes, membresiasRes, centrosRes] = await Promise.all([
    cliente.from('personas').select('*').eq('id', uid).maybeSingle(),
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
  const [perfil, setPerfil] = useState<Perfil>(PERFIL_VACIO)
  const [perfilDe, setPerfilDe] = useState<string | null>(null)
  // uid cuyo perfil no se pudo cargar y no había copia en el celular.
  const [perfilFalloDe, setPerfilFalloDe] = useState<string | null>(null)
  const [intentoPerfil, setIntentoPerfil] = useState(0)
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

  // 2. Persona, membresías y centros de quien entró.
  useEffect(() => {
    if (!cliente || !uid) return
    let activo = true
    cargarPerfil(cliente, uid)
      .then((nuevo) => {
        if (!activo) return
        escribirLocal(PREFIJO_PERFIL + uid, JSON.stringify(nuevo))
        setPerfil(nuevo)
        setPerfilFalloDe(null)
      })
      .catch(() => {
        if (!activo) return
        // Sin señal o error del servidor: se usa lo último que se guardó en el celular.
        const guardado = leerPerfilGuardado(uid)
        setPerfil(guardado ?? PERFIL_VACIO)
        // Sin copia guardada no se sabe qué roles tiene: no es «sin roles», es «no se pudo cargar».
        setPerfilFalloDe(guardado ? null : uid)
      })
      .finally(() => {
        if (activo) setPerfilDe(uid)
      })
    return () => {
      activo = false
    }
  }, [cliente, uid, intentoPerfil])

  const perfilActual = uid !== null && perfilDe === uid ? perfil : PERFIL_VACIO
  const cargando = revisandoSesion || (uid !== null && perfilDe !== uid)
  const errorPerfil = uid !== null && perfilDe === uid && perfilFalloDe === uid

  const membresias = useMemo(() => perfilActual.membresias.filter((m) => esMembresiaVigente(m)), [perfilActual])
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

  const elegirCentro = useCallback((centroId: string) => {
    escribirLocal(CLAVE_CENTRO_ACTIVO, centroId)
    setCentroElegido(centroId)
  }, [])

  const reintentarPerfil = useCallback(() => {
    setPerfilDe(null)
    setIntentoPerfil((n) => n + 1)
  }, [])

  const refrescarSesion = useCallback(async () => {
    if (!cliente) return
    const { data, error } = await cliente.auth.refreshSession()
    if (error) throw error
    setSesion(data.session)
    setSesionSinConexion(false)
  }, [cliente])

  const salir = useCallback(async () => {
    if (uid) escribirLocal(PREFIJO_PERFIL + uid, null)
    if (cliente) {
      // Solo cierra este celular; si no hay señal, la sesión local se borra igual.
      await cliente.auth.signOut({ scope: 'local' }).catch(() => undefined)
    }
    // Por si supabase-js no alcanzó a borrarla (sin señal): que no se vuelva a usar sin conexión.
    escribirLocal(CLAVE_SESION, null)
    setSesion(null)
    setSesionSinConexion(false)
    setPerfilDe(null)
    setPerfilFalloDe(null)
    setPerfil(PERFIL_VACIO)
  }, [cliente, uid])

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
      mustChangePassword: leerMustChangePassword(sesion),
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
