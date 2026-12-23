import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import { listarCapturasDeRutina } from '../../../lib/offline/cola'
import type { CapturaLocal } from '../../../lib/offline/db'

/** Las capturas de lotes de este celular, por su id. */
export type CapturasDeLotes = ReadonlyMap<string, CapturaLocal>

/**
 * Lo capturado de cada lote en este celular, en vivo y en cualquier estado; nulo mientras se lee. La captura
 * de un lote lleva el mismo id que el lote. Qué cuenta y qué no lo decide `loteEnElCelular`.
 */
export function useCapturasDeLotes(): CapturasDeLotes | null {
  const [capturas, setCapturas] = useState<CapturasDeLotes | null>(null)
  useEffect(() => {
    const suscripcion = liveQuery(async () => new Map((await listarCapturasDeRutina('R-04')).map((c) => [c.id, c]))).subscribe({
      next: setCapturas,
      error: () => setCapturas(new Map()),
    })
    return () => suscripcion.unsubscribe()
  }, [])
  return capturas
}
