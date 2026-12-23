import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * Estado de la cuenta de quien tiene la sesión, según la base (`mi_estado_de_acceso()`, 0011).
 *
 * Cualquier estado distinto de «activa» es una pausa: los permisos por fila pueden responder vacío,
 * así que nada de lo descargado en ese momento reemplaza lo guardado en el celular. No poder
 * preguntar (sin señal, error del servidor) no es una pausa ni una cuenta activa: es un error.
 */
export interface EstadoAcceso {
  /** `activa`, `desactivada`, `contrasena_temporal`, `sin_persona` u otro que la base agregue después. */
  estado: string
  contrasena_vence_en: string | null
  contrasena_vencida: boolean
  segundo_paso: string
}

export class ErrorAccesoPausado extends Error {
  readonly acceso: EstadoAcceso

  constructor(acceso: EstadoAcceso) {
    super('El acceso de esta cuenta está en pausa.')
    this.name = 'ErrorAccesoPausado'
    this.acceso = acceso
  }
}

/** Nulo si la función todavía no existe en la base (PGRST202). Lanza cualquier otro error. */
export async function leerEstadoAcceso(cliente: SupabaseClient): Promise<EstadoAcceso | null> {
  const { data, error } = await cliente.rpc('mi_estado_de_acceso')
  if (error) {
    if (error.code === 'PGRST202') return null
    throw error
  }
  const r = data as Partial<EstadoAcceso> | null
  if (typeof r?.estado !== 'string') throw new Error('La base no dijo el estado de la cuenta.')
  return {
    estado: r.estado,
    contrasena_vence_en: r.contrasena_vence_en ?? null,
    contrasena_vencida: r.contrasena_vencida === true,
    segundo_paso: r.segundo_paso ?? 'no_requerido',
  }
}

async function exigirActiva(cliente: SupabaseClient): Promise<EstadoAcceso | null> {
  const acceso = await leerEstadoAcceso(cliente)
  if (acceso && acceso.estado !== 'activa') throw new ErrorAccesoPausado(acceso)
  return acceso
}

/**
 * Lee el estado, descarga y vuelve a leerlo: la pausa puede empezar o terminar a media descarga.
 * Lanza ErrorAccesoPausado si alguna lectura no es «activa». Nulo cuenta como activa y se devuelve
 * como nulo.
 */
export async function conAccesoActivo<T>(
  cliente: SupabaseClient,
  descargar: () => Promise<T>,
): Promise<{ datos: T; acceso: EstadoAcceso | null }> {
  await exigirActiva(cliente)
  const datos = await descargar()
  return { datos, acceso: await exigirActiva(cliente) }
}

const oyentes = new Set<() => void>()

/** Quien descubre la pausa fuera de la sesión (cachés, envíos) avisa para que la sesión la revise. */
export function avisarPausa(): void {
  for (const oyente of [...oyentes]) oyente()
}

/** Escucha los avisos de pausa. Regresa cómo dejar de escuchar. */
export function alPausarAcceso(oyente: () => void): () => void {
  oyentes.add(oyente)
  return () => {
    oyentes.delete(oyente)
  }
}

/** `conAccesoActivo` para las cachés del celular: si hay pausa, además avisa. La sesión no la usa (se llamaría en círculo). */
export async function descargarParaCelular<T>(cliente: SupabaseClient, descargar: () => Promise<T>): Promise<T> {
  try {
    return (await conAccesoActivo(cliente, descargar)).datos
  } catch (error) {
    if (error instanceof ErrorAccesoPausado) avisarPausa()
    throw error
  }
}
