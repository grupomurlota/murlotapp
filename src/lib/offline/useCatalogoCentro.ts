import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import type { SupabaseClient } from '@supabase/supabase-js'
import { useSesion } from '../supabase/sesionContexto'
import { leerCatalogo, sincronizarCatalogo, type CatalogoCentro } from './cache'
import { useEnLinea } from './useEnLinea'

export interface EstadoCatalogo {
  /** Lo guardado en el celular (nulo mientras se lee la primera vez). */
  catalogo: CatalogoCentro | null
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
  const { cliente: clienteSesion } = useSesion()
  const cliente = clienteForzado === undefined ? clienteSesion : clienteForzado
  const enLinea = useEnLinea()
  const [lectura, setLectura] = useState<{ de: string; catalogo: CatalogoCentro } | null>(null)
  // Resultado de la última descarga terminada, por intento (`centro|intento`). Mientras la descarga
  // del intento actual no termine, se considera «sincronizando» (se deriva en el render).
  const [terminada, setTerminada] = useState<{ clave: string; ok: boolean } | null>(null)
  const [intento, setIntento] = useState(0)

  // 1. Lectura en vivo de Dexie.
  useEffect(() => {
    if (!centroId) return
    const suscripcion = liveQuery(() => leerCatalogo(centroId)).subscribe({
      next: (catalogo) => setLectura({ de: centroId, catalogo }),
      error: () => undefined,
    })
    return () => suscripcion.unsubscribe()
  }, [centroId])

  // 2. Descarga en segundo plano si hay señal.
  const puedeDescargar = centroId !== null && Boolean(cliente) && enLinea
  const claveIntento = `${centroId ?? ''}|${intento}`
  useEffect(() => {
    if (!centroId || !cliente || !enLinea) return
    let activo = true
    sincronizarCatalogo(centroId, cliente)
      .then(() => {
        if (activo) setTerminada({ clave: claveIntento, ok: true })
      })
      .catch(() => {
        // Sin señal real o error del servidor: se queda lo guardado.
        if (activo) setTerminada({ clave: claveIntento, ok: false })
      })
    return () => {
      activo = false
    }
  }, [centroId, cliente, enLinea, claveIntento])

  const catalogo = centroId && lectura?.de === centroId ? lectura.catalogo : null
  return {
    catalogo,
    cargando: centroId !== null && catalogo === null,
    sincronizando: puedeDescargar && terminada?.clave !== claveIntento,
    // El último fallo de este centro sigue contando mientras se reintenta (se ve el aviso con «Reintentar»).
    errorSincronizacion: centroId !== null && terminada !== null && terminada.clave.startsWith(`${centroId}|`) && !terminada.ok,
    sinDatos: catalogo !== null && catalogo.sincronizadoEn === null,
    reintentar: () => setIntento((n) => n + 1),
  }
}
