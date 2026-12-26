import { createContext, useCallback, useContext, useEffect, useEffectEvent, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { useLocation } from 'react-router'
import { esNuevo, masReciente, type AvisoApp, type Bandeja } from '../dominio/avisos'
import { descargarParaCelular } from '../supabase/estadoAcceso'
import { ROLES_AVISOS, tieneAlgunRol, type Espacio } from '../supabase/roles'
import { useSesion } from '../supabase/sesionContexto'
import { db, type AvisosGuardados } from './db'
import { siExiste } from './operacion'
import { useEnLinea } from './useEnLinea'

/**
 * La bandeja de avisos (RF-AVI-01). En Centros se guarda en el celular y se ve sin señal; en Mando no (es de oficina).
 * Verla la marca como vista aquí mismo y, con señal, en la base; sin señal, la marca se manda en la siguiente descarga.
 */

/** SUPUESTO: al cambiar de pantalla o volver a la app se pide otra vez si ya pasó este tiempo. */
const VIEJA_MS = 5 * 60_000
/** La base dice que esta persona no puede leerla. */
const SIN_PERMISO = '42501'

const codigoDe = (error: unknown) => (error as { code?: string } | null)?.code

async function marcarEnLaBase(cliente: SupabaseClient, centroId: string | null, hasta: string): Promise<void> {
  const { error } = await cliente.rpc('marcar_avisos_vistos', { p_centro: centroId, p_hasta: hasta })
  if (error) throw error
}

/**
 * Pide la bandeja; antes manda la marca que se haya quedado sin enviar. Nulo si la base todavía no tiene la función.
 */
async function pedirBandeja(cliente: SupabaseClient, centroId: string | null, previa: AvisosGuardados | null): Promise<Bandeja | null> {
  const visto = previa?.vistoLocal
  if (visto && masReciente(previa.bandeja.visto_hasta, visto) !== previa.bandeja.visto_hasta) {
    // Si no se pudo, la marca sigue aquí y se intenta la próxima vez.
    await marcarEnLaBase(cliente, centroId, visto).catch(() => undefined)
  }
  const { data, error } = await cliente.rpc('mis_avisos', { p_centro: centroId })
  if (error) throw error
  return (data as Bandeja | null)?.avisos ? (data as Bandeja) : null
}

const leerCopia = async (centroId: string, personaId: string) => (await db.avisos.get([centroId, personaId])) ?? null

/** Descarga la bandeja de un centro y la guarda. Si falla, la copia anterior sigue, salvo que ya no pueda leerla. */
export async function descargarAvisos(centroId: string, cliente: SupabaseClient, personaId: string): Promise<AvisosGuardados | null> {
  const descargadoEn = new Date().toISOString()
  const previa = await leerCopia(centroId, personaId)
  let sinPermiso: unknown = null
  const bandeja = await siExiste(
    descargarParaCelular(cliente, () =>
      pedirBandeja(cliente, centroId, previa).catch((error: unknown) => {
        // Sin permiso puede ser una pausa que empezó a media descarga: primero se vuelve a revisar la cuenta.
        if (codigoDe(error) !== SIN_PERMISO) throw error
        sinPermiso = error
        return null
      }),
    ),
    null,
  )
  if (sinPermiso) {
    await db.avisos.delete([centroId, personaId])
    throw sinPermiso
  }
  if (!bandeja) return null
  return db.transaction('rw', db.avisos, async () => {
    const actual = await leerCopia(centroId, personaId)
    // Dos descargas a la vez: se queda la más nueva, aunque la otra conteste al final.
    if (actual && Date.parse(actual.bandeja.calculado_en) > Date.parse(bandeja.calculado_en)) return actual
    const nueva: AvisosGuardados = { centroId, personaId, bandeja, descargadoEn, vistoLocal: actual?.vistoLocal ?? null }
    await db.avisos.put(nueva)
    return nueva
  })
}

export interface EstadoAvisos {
  /** De quién y de qué centro es la lista. */
  de: string
  /** Nula si no hay nada que enseñar: el rol no recibe avisos, la base todavía no los tiene o falta descargarla. */
  bandeja: Bandeja | null
  /** Hasta cuándo se vio, contando lo que este aparato no ha enviado. */
  visto: string | null
  nuevos: AvisoApp[]
  descargadoEn: string | null
  cargando: boolean
  actualizando: boolean
  /** La última descarga falló; si había copia, sigue a la vista. */
  error: boolean
  /** Falso si el rol no recibe avisos o la base todavía no los tiene. */
  disponible: boolean
  actualizar: () => void
  marcarVistos: () => void
}

const NADA: EstadoAvisos = {
  de: '', bandeja: null, visto: null, nuevos: [], descargadoEn: null, cargando: false, actualizando: false, error: false, disponible: false,
  actualizar: () => undefined, marcarVistos: () => undefined,
}

/** La bandeja del espacio abierto: la pone su marco y la leen la campana y la página. */
export const ContextoAvisos = createContext<EstadoAvisos>(NADA)
export const useAvisos = (): EstadoAvisos => useContext(ContextoAvisos)

/** Con centro, la de Centros; con `espacio` Mando, la de toda la red. Se usa una vez, en el marco del espacio. */
export function useBandejaAvisos(espacio: Espacio, centroId: string | null): EstadoAvisos {
  const { cliente, sesion, persona, roles } = useSesion()
  const personaId = sesion?.user?.id ?? persona?.id ?? ''
  const enLinea = useEnLinea()
  const { pathname } = useLocation()
  const enCentros = espacio === 'centros'
  const centro = enCentros ? centroId : null
  const activo = tieneAlgunRol(roles, ROLES_AVISOS[espacio]) && (!enCentros || centro !== null)
  const de = `${espacio}|${centro ?? ''}|${personaId}`
  const [vuelta, setVuelta] = useState(0)
  const clave = `${de}|${vuelta}`
  const [lectura, setLectura] = useState<{ de: string; copia: AvisosGuardados | null } | null>(null)
  const [terminada, setTerminada] = useState<{ clave: string; resultado: 'ok' | 'error' | 'no_existe' } | null>(null)
  // La última copia, para no perder la marca sin enviar. En Mando es el único lugar donde está.
  const enMemoria = useRef<{ de: string; copia: AvisosGuardados } | null>(null)

  useEffect(() => {
    if (!activo || !centro) return
    let vigente = true
    leerCopia(centro, personaId).then(
      // Si la descarga llegó antes, se queda.
      (copia) => vigente && setLectura((previa) => (previa?.de === de && previa.copia ? previa : { de, copia })),
      () => vigente && setLectura((previa) => (previa?.de === de ? previa : { de, copia: null })),
    )
    return () => {
      vigente = false
    }
  }, [activo, centro, personaId, de])

  useEffect(() => {
    if (!activo || !cliente || !enLinea) return
    let vigente = true
    const pedir = async (): Promise<AvisosGuardados | null> => {
      if (centro) return descargarAvisos(centro, cliente, personaId)
      const previa = enMemoria.current?.de === de ? enMemoria.current.copia : null
      const descargadoEn = new Date().toISOString()
      const bandeja = await siExiste(pedirBandeja(cliente, null, previa), null)
      if (!bandeja) return null
      return { centroId: '', personaId, bandeja, descargadoEn, vistoLocal: null }
    }
    pedir().then(
      (llegada) => {
        if (!vigente) return
        // Si se vio mientras llegaba, no vuelve a salir como nuevo.
        const marca = enMemoria.current?.de === de ? enMemoria.current.copia.vistoLocal : null
        const copia = llegada && { ...llegada, vistoLocal: masReciente(llegada.vistoLocal, marca) }
        if (copia) {
          enMemoria.current = { de, copia }
          setLectura({ de, copia })
        }
        setTerminada({ clave, resultado: copia ? 'ok' : 'no_existe' })
      },
      (error: unknown) => {
        if (!vigente) return
        if (codigoDe(error) === SIN_PERMISO) setLectura({ de, copia: null })
        setTerminada({ clave, resultado: 'error' })
      },
    )
    return () => {
      vigente = false
    }
  }, [activo, cliente, enLinea, centro, personaId, de, clave])

  const leida = lectura?.de === de
  const copia = activo && leida ? lectura.copia : null
  const resultado = terminada?.clave === clave ? terminada.resultado : null
  const actualizando = activo && Boolean(cliente && enLinea) && resultado === null
  const actualizar = useCallback(() => setVuelta((v) => v + 1), [])

  const siEsVieja = useEffectEvent(() => {
    if (document.visibilityState !== 'visible' || actualizando || !enLinea) return
    if (copia && Date.now() - Date.parse(copia.descargadoEn) >= VIEJA_MS) actualizar()
  })
  useEffect(() => {
    // Después de abrir la pantalla, no antes.
    const espera = setTimeout(siEsVieja)
    return () => clearTimeout(espera)
  }, [pathname])
  useEffect(() => {
    const alVolver = () => siEsVieja()
    document.addEventListener('visibilitychange', alVolver)
    return () => document.removeEventListener('visibilitychange', alVolver)
  }, [])

  const marcarVistos = useCallback(() => {
    // Si un tema no se pudo leer, no se da por visto lo que no se enseñó.
    if (!copia || copia.bandeja.faltaron.length > 0) return
    const hasta = copia.bandeja.calculado_en
    const vista = { ...copia, vistoLocal: masReciente(copia.vistoLocal, hasta) }
    enMemoria.current = { de, copia: vista }
    setLectura({ de, copia: vista })
    // Sin señal o si falla, se manda en la siguiente descarga.
    if (centro) void db.avisos.update([centro, personaId], { vistoLocal: vista.vistoLocal }).catch(() => undefined)
    if (cliente && enLinea) void marcarEnLaBase(cliente, centro, hasta).catch(() => undefined)
  }, [copia, de, centro, personaId, cliente, enLinea])

  const disponible = activo && resultado !== 'no_existe'
  const bandeja = disponible ? (copia?.bandeja ?? null) : null
  const visto = masReciente(bandeja?.visto_hasta, copia?.vistoLocal)
  return {
    de,
    bandeja,
    visto,
    nuevos: bandeja?.avisos.filter((a) => esNuevo(a, visto)) ?? [],
    descargadoEn: copia?.descargadoEn ?? null,
    cargando: activo && !bandeja && ((enCentros && !leida) || actualizando),
    actualizando,
    error: resultado === 'error',
    disponible,
    actualizar,
    marcarVistos,
  }
}
