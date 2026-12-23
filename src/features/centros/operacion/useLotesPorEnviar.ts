import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import { listarPendientes } from '../../../lib/offline/cola'

/** Lo capturado de cada lote, por su id. */
export type LotesPorEnviar = ReadonlyMap<string, Record<string, unknown>>

/**
 * Lo que ya se capturó en este celular y espera enviarse, en vivo; nulo mientras se lee. La captura de un
 * lote lleva el mismo id que el lote, así que basta buscarlo aquí. No trae borradores ni lo que tiene
 * error: eso todavía necesita que alguien haga algo.
 */
export function useLotesPorEnviar(): LotesPorEnviar | null {
  const [porEnviar, setPorEnviar] = useState<LotesPorEnviar | null>(null)
  useEffect(() => {
    const suscripcion = liveQuery(async () => {
      const capturas = await listarPendientes()
      return new Map(capturas.filter((c) => c.plantillaCodigo === 'R-04' && (c.estado === 'pendiente' || c.estado === 'enviando')).map((c) => [c.id, c.datos]))
    }).subscribe({
      next: setPorEnviar,
      error: () => setPorEnviar(new Map()),
    })
    return () => suscripcion.unsubscribe()
  }, [])
  return porEnviar
}
