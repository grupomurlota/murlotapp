import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import { capturaAnterior, listarCapturasDelDia } from '../../lib/offline/cola'
import type { CapturaLocal } from '../../lib/offline/db'

export interface CapturaDelDia {
  captura: CapturaLocal
  /** Datos de la captura anterior (para el aviso «igual que ayer»), solo con lo del celular. */
  ayer: Record<string, unknown> | null
}

/**
 * Capturas de este celular de un centro y una fecha, en vivo (cambian solas al guardar, encolar o
 * enviar). Nulo mientras se leen.
 */
export function useCapturasDelDia(centroId: string | null, fecha: string): CapturaDelDia[] | null {
  const [lista, setLista] = useState<{ de: string; valor: CapturaDelDia[] } | null>(null)
  const clave = `${centroId ?? ''}|${fecha}`
  useEffect(() => {
    if (!centroId) return
    const suscripcion = liveQuery(async () => {
      const capturas = await listarCapturasDelDia(centroId, fecha)
      return Promise.all(
        capturas.map(async (captura) => ({
          captura,
          ayer:
            captura.estado === 'borrador'
              ? null
              : await capturaAnterior(
                  {
                    plantillaId: captura.plantillaId,
                    plantillaCodigo: captura.plantillaCodigo,
                    areaId: captura.areaId,
                    parvadaId: captura.parvadaId,
                    fecha: captura.fecha,
                  },
                  // Solo lo del celular: Hoy no espera al servidor.
                  { cliente: null },
                ).catch(() => null),
        })),
      )
    }).subscribe({
      next: (valor) => setLista({ de: clave, valor }),
      error: () => setLista({ de: clave, valor: [] }),
    })
    return () => suscripcion.unsubscribe()
  }, [centroId, fecha, clave])
  return lista?.de === clave ? lista.valor : null
}
