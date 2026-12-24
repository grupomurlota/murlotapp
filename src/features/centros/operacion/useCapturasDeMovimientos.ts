import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import { db } from '../../../lib/offline/db'
import { dependeDe } from '../../../lib/offline/dependencias'
import { esAnulacion } from './anulacion'

export interface CapturasDeMovimientos {
  /** Movimientos cuya anulación rechazó el servidor. */
  anulacionConError: ReadonlySet<string>
  /** Parvadas con alguna captura en este celular, aunque sea a medias o de otra persona. */
  conCapturas: ReadonlySet<string>
}

/** Lo que hay en este celular y decide si un movimiento se puede anular, en vivo. Nulo mientras se lee. */
export function useCapturasDeMovimientos(centroId: string | null): CapturasDeMovimientos | null {
  const [lectura, setLectura] = useState<CapturasDeMovimientos | null>(null)
  useEffect(() => {
    if (!centroId) return
    const suscripcion = liveQuery(async () => {
      const capturas = await db.capturas.where('centroId').equals(centroId).toArray()
      return {
        anulacionConError: new Set(capturas.filter((c) => esAnulacion(c) && c.estado === 'error').map((c) => c.id)),
        conCapturas: new Set(capturas.filter((c) => !esAnulacion(c) || c.estado === 'error').flatMap(dependeDe)),
      }
    }).subscribe({ next: setLectura, error: () => undefined })
    return () => suscripcion.unsubscribe()
  }, [centroId])
  return lectura
}
