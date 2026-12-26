import { useCallback } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { codigoError } from '../../lib/dominio/solicitudes'
import { useEnLinea } from '../../lib/offline/useEnLinea'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { MENSAJES_CATALOGO, mensajeErrorCatalogo } from '../admin/errores'
import { useCarga } from '../admin/useCarga'
import { useRevisarPortal } from './contextoPortal'

/** Llama una función `portal_*`. */
export async function pedirPortal<T>(cliente: SupabaseClient, funcion: string, parametros: object): Promise<T> {
  const { data, error } = await cliente.rpc(funcion, parametros)
  if (error) throw error
  return data as T
}

/**
 * Trae los datos de una pantalla del portal, y otra vez al volver la señal. Si la base dice que no hay acceso,
 * vuelve a preguntar si el portal sigue abierto. `pedir` debe venir de `useCallback`.
 */
export function usePedidoPortal<T>(pedir: (cliente: SupabaseClient) => Promise<T>) {
  const { cliente } = useSesion()
  const revisar = useRevisarPortal()
  const enLinea = useEnLinea()
  const cargar = useCallback(async () => {
    if (!enLinea) throw new Error('Sin señal.')
    try {
      return await pedir(cliente!)
    } catch (e) {
      if (codigoError(e) === '42501') void revisar()
      throw e
    }
  }, [cliente, pedir, revisar, enLinea])
  return { ...useCarga(cargar), enLinea }
}

const EN_USTED: Record<string, string> = {
  [MENSAJES_CATALOGO.permiso]: 'No puede hacer este cambio.',
  [MENSAJES_CATALOGO.sinSenal]: 'No hay señal. Intente otra vez cuando vuelva.',
  [MENSAJES_CATALOGO.invalido]: 'Hay un dato que no es válido. Revíselo e intente otra vez.',
}

/** Por qué no se guardó, en «usted». */
export function mensajePortal(error: unknown): string {
  // 22023: la función de la base explica qué falta, en español.
  if (codigoError(error) === '22023') return (error as { message: string }).message
  return EN_USTED[mensajeErrorCatalogo(error)] ?? 'No pudimos guardar el cambio. Intente otra vez en un momento.'
}
