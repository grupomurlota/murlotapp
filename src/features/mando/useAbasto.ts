import type { SupabaseClient } from '@supabase/supabase-js'
import type { AbastoRed } from '../../lib/mando/abasto'
import { siExiste } from '../../lib/offline/operacion'
import { useLectura, type DatosEnPantalla } from './useDatosMando'

export interface DatosAbasto {
  /** Nulo si la base todavía no lo tiene. */
  abasto: AbastoRed | null
  /** Cuándo se leyeron los datos (marca ISO). */
  leido: string
}

export async function cargarAbasto(cliente: SupabaseClient): Promise<DatosAbasto> {
  const pedir = async () => {
    const { data, error } = await cliente.rpc('abasto_de_la_red')
    if (error) throw error
    if (!data) throw new Error('La base no mandó el abasto.')
    return data as AbastoRed
  }
  return { abasto: await siExiste<AbastoRed | null>(pedir(), null), leido: new Date().toISOString() }
}

export const useAbasto = (): DatosEnPantalla<DatosAbasto> => useLectura(cargarAbasto)

/** Solo lleva lo que cambió; nulo borra. */
export type CambioAbasto = { centro_id: string } & ({ insumo_id: string } | { vacuna: string }) & { cantidad?: number | null; nota?: string | null; en_camino?: number | null }

/** Lo que se le dice a la persona si no se guardó; nulo si se guardó. */
export async function guardarAbasto(cliente: SupabaseClient, cambio: CambioAbasto): Promise<string | null> {
  const { error } = await cliente.rpc('guardar_abasto', { p: cambio })
  if (!error) return null
  if (error.code === '42501') return 'Tu usuario no puede cambiar el abasto.'
  if (error.code === '22023') return error.message
  if (error.code === '23514') return 'Revisa las cantidades y quita los precios de la nota.'
  return 'Revisa tu conexión e inténtalo de nuevo. Lo que escribiste sigue aquí.'
}
