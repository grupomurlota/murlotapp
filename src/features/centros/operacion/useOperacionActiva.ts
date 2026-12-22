import { useState } from 'react'
import { useOperacionCentro, type Operacion } from '../../../lib/offline/operacion'
import { fechaHoyMexico } from '../../../lib/supabase/tipos'
import { useCatalogoActivo, type CatalogoActivo } from '../useCatalogoActivo'

export interface OperacionActiva extends CatalogoActivo {
  operacion: Operacion | null
  hoy: string
  /** La operación nunca se ha descargado en este celular. */
  sinOperacion: boolean
}

/** Centro activo, su catálogo y su operación diaria guardada en el celular (sirve sin señal). */
export function useOperacionActiva(): OperacionActiva {
  const activo = useCatalogoActivo()
  const [hoy] = useState(fechaHoyMexico)
  const { operacion } = useOperacionCentro(activo.centro?.id ?? null, hoy)
  return { ...activo, operacion, hoy, sinOperacion: operacion !== null && operacion.sincronizadoEn === null }
}
