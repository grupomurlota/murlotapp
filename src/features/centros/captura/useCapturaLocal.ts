import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import { leerCapturaLocal } from '../../../lib/offline/cola'
import type { CapturaLocal } from '../../../lib/offline/db'

/** Captura guardada en el celular, en vivo (cambia sola cuando la cola la envía). */
export function useCapturaLocal(id: string | null): CapturaLocal | null {
  const [captura, setCaptura] = useState<{ de: string; valor: CapturaLocal | null } | null>(null)
  useEffect(() => {
    if (!id) return
    const suscripcion = liveQuery(() => leerCapturaLocal(id)).subscribe({
      next: (valor) => setCaptura({ de: id, valor: valor ?? null }),
      error: () => undefined,
    })
    return () => suscripcion.unsubscribe()
  }, [id])
  return id && captura?.de === id ? captura.valor : null
}

