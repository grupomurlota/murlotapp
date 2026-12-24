import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import type { SupabaseClient } from '@supabase/supabase-js'
import { useSesion } from '../supabase/sesionContexto'
import { sincronizarCatalogo, type CatalogoCentro } from './cache'
import { leerConCapas, useDescargaTrasEnvio, type Operacion } from './operacion'
import { useEnLinea } from './useEnLinea'

export interface EstadoCatalogo {
  /** Lo guardado en el celular, con las parvadas como quedan con lo que falta por enviar (nulo mientras se lee la primera vez). */
  catalogo: CatalogoCentro | null
  /** La operación guardada, de la misma lectura que el catálogo: una parvada nunca llega sin sus aves. La descarga `useOperacionCentro`. */
  operacion: Operacion | null
  /** true mientras se lee Dexie por primera vez. */
  cargando: boolean
  /** true mientras se descarga del servidor en segundo plano. */
  sincronizando: boolean
  /** La última descarga falló (se sigue mostrando lo guardado). */
  errorSincronizacion: boolean
  /** Nunca se ha descargado este centro en este celular. */
  sinDatos: boolean
  /** Vuelve a intentar la descarga. */
  reintentar: () => void
}

/**
 * Catálogo del centro: muestra al instante lo guardado en Dexie (sirve sin señal) y, si hay señal,
 * lo refresca en segundo plano. Dexie avisa del cambio (liveQuery) y la pantalla se actualiza sola.
 */
export function useCatalogoCentro(centroId: string | null, clienteForzado?: SupabaseClient | null): EstadoCatalogo {
  const { cliente: clienteSesion, sesion, persona } = useSesion()
  const personaId = sesion?.user?.id ?? persona?.id
  const cliente = clienteForzado === undefined ? clienteSesion : clienteForzado
  const enLinea = useEnLinea()
  const [lectura, setLectura] = useState<{ de: string; catalogo: CatalogoCentro; operacion: Operacion } | null>(null)
  // Resultado de la última descarga terminada, por intento (`centro|intento`). Mientras la descarga
  // del intento actual no termine, se considera «sincronizando» (se deriva en el render).
  const [terminada, setTerminada] = useState<{ clave: string; ok: boolean } | null>(null)
  const [intento, setIntento] = useState(0)
  const { alEmpezar, alTerminar, revisar } = useDescargaTrasEnvio(() => setIntento((n) => n + 1))

  // 1. Lectura en vivo de Dexie.
  useEffect(() => {
    if (!centroId) return
    const suscripcion = liveQuery(() => leerConCapas(centroId, personaId)).subscribe({
      next: ({ catalogo, operacion, sinDescargar }) => {
        setLectura({ de: centroId, catalogo, operacion })
        revisar(sinDescargar.catalogo)
      },
      error: () => undefined,
    })
    return () => suscripcion.unsubscribe()
  }, [centroId, personaId, revisar])

  // 2. Descarga en segundo plano si hay señal.
  const puedeDescargar = centroId !== null && Boolean(cliente) && enLinea
  const claveIntento = `${centroId ?? ''}|${intento}`
  useEffect(() => {
    if (!centroId || !cliente || !enLinea) return
    let activo = true
    alEmpezar()
    const terminar = (ok: boolean) => {
      if (!activo) return
      setTerminada({ clave: claveIntento, ok })
      alTerminar(ok)
    }
    sincronizarCatalogo(centroId, cliente).then(
      () => terminar(true),
      // Sin señal real o error del servidor: se queda lo guardado.
      () => terminar(false),
    )
    return () => {
      activo = false
    }
  }, [centroId, cliente, enLinea, claveIntento, alEmpezar, alTerminar])

  const actual = centroId && lectura?.de === centroId ? lectura : null
  const catalogo = actual?.catalogo ?? null
  return {
    catalogo,
    operacion: actual?.operacion ?? null,
    cargando: centroId !== null && catalogo === null,
    sincronizando: puedeDescargar && terminada?.clave !== claveIntento,
    // El último fallo de este centro sigue contando mientras se reintenta (se ve el aviso con «Reintentar»).
    errorSincronizacion: centroId !== null && terminada !== null && terminada.clave.startsWith(`${centroId}|`) && !terminada.ok,
    sinDatos: catalogo !== null && catalogo.sincronizadoEn === null,
    reintentar: () => setIntento((n) => n + 1),
  }
}
