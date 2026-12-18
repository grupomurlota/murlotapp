import { useCallback, useEffect, useState } from 'react'
import { mensajeErrorCatalogo } from './errores'

interface EstadoCarga<T> {
  datos: T | null
  /** true mientras llega la respuesta de la carga actual (los datos anteriores siguen disponibles). */
  cargando: boolean
  error: string | null
  recargar: () => void
  /** Reemplaza los datos en pantalla tras guardar, sin volver a pedirlos. */
  fijar: (cambio: (actual: T | null) => T | null) => void
}

interface Resultado<T> {
  /** Carga (función e intento) a la que corresponde este resultado. */
  de: (() => Promise<T>) | null
  intento: number
  datos: T | null
  error: string | null
}

/**
 * Carga datos con una función asíncrona y los vuelve a pedir cuando cambia la función
 * (debe venir de `useCallback`). Los errores se traducen a palabras simples.
 */
export function useCarga<T>(cargar: () => Promise<T>): EstadoCarga<T> {
  const [intento, setIntento] = useState(0)
  const [resultado, setResultado] = useState<Resultado<T>>({ de: null, intento: -1, datos: null, error: null })

  useEffect(() => {
    let activo = true
    cargar()
      .then((datos) => {
        if (activo) setResultado({ de: cargar, intento, datos, error: null })
      })
      .catch((e: unknown) => {
        if (activo) setResultado((r) => ({ de: cargar, intento, datos: r.datos, error: mensajeErrorCatalogo(e, true) }))
      })
    return () => {
      activo = false
    }
  }, [cargar, intento])

  const recargar = useCallback(() => setIntento((n) => n + 1), [])
  const fijar = useCallback((cambio: (actual: T | null) => T | null) => setResultado((r) => ({ ...r, datos: cambio(r.datos) })), [])

  const vigente = resultado.de === cargar && resultado.intento === intento
  return {
    datos: resultado.datos,
    cargando: !vigente,
    error: vigente ? resultado.error : null,
    recargar,
    fijar,
  }
}
