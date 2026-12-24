import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import { listarCapturasDelDia } from '../../lib/offline/cola'
import type { CapturaLocal } from '../../lib/offline/db'
import { diasAtras } from './diasAnteriores'

/**
 * Capturas de este celular de los días que todavía se pueden capturar antes de `hoy`, en vivo. Nulo mientras se
 * leen o si no se pudo: sin saberlo, no se dice que algo falta.
 */
export function useCapturasDeDias(centroId: string | null, hoy: string): CapturaLocal[] | null {
  const [lista, setLista] = useState<{ de: string; valor: CapturaLocal[] } | null>(null)
  const clave = `${centroId ?? ''}|${hoy}`
  useEffect(() => {
    if (!centroId) return
    const suscripcion = liveQuery(async () => (await Promise.all(diasAtras(hoy).map((f) => listarCapturasDelDia(centroId, f)))).flat()).subscribe({
      next: (valor) => setLista({ de: clave, valor }),
      error: () => undefined,
    })
    return () => suscripcion.unsubscribe()
  }, [centroId, hoy, clave])
  return lista?.de === clave ? lista.valor : null
}
