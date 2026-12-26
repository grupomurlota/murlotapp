import { useMemo, useSyncExternalStore } from 'react'
import { PREFIJO_PORTAL_VISTOS } from '../../lib/supabase/sesion'
import type { CasoPortal } from './incidenciasPortal'

/** Hasta qué mensaje se leyó cada caso en este celular: su id y la hora de ese mensaje, según la base. */
type Vistos = Record<string, string>

const avisos = new Set<() => void>()

function suscribir(aviso: () => void): () => void {
  avisos.add(aviso)
  return () => avisos.delete(aviso)
}

function leer(uid: string): string | null {
  try {
    return localStorage.getItem(PREFIJO_PORTAL_VISTOS + uid)
  } catch {
    return null
  }
}

function comoVistos(texto: string | null): Vistos {
  try {
    return (JSON.parse(texto ?? '{}') ?? {}) as Vistos
  } catch {
    return {}
  }
}

export function useVistos(uid: string): Vistos {
  const texto = useSyncExternalStore(suscribir, () => leer(uid))
  return useMemo(() => comoVistos(texto), [texto])
}

export function marcarVisto(uid: string, { id, ultimo_en }: Pick<CasoPortal, 'id' | 'ultimo_en'>): void {
  const vistos = comoVistos(leer(uid))
  if (vistos[id] === ultimo_en) return
  try {
    localStorage.setItem(PREFIJO_PORTAL_VISTOS + uid, JSON.stringify({ ...vistos, [id]: ultimo_en }))
  } catch {
    // Almacenamiento lleno o bloqueado: el caso sigue marcado con respuesta nueva.
  }
  for (const aviso of avisos) aviso()
}

/** El caso sigue abierto y el último mensaje es del equipo, posterior al que ya leyó. */
export function sinLeer(caso: CasoPortal, vistos: Vistos): boolean {
  return caso.ultimo_del_equipo && caso.estado !== 'cerrada' && !(Date.parse(vistos[caso.id] ?? '') >= Date.parse(caso.ultimo_en))
}
