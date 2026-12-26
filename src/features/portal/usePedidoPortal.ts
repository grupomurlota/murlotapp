import { useCallback } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { codigoError } from '../../lib/dominio/solicitudes'
import { m, t } from '../../lib/idioma/idioma'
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
  [MENSAJES_CATALOGO.permiso]: m('No puede hacer este cambio.'),
  [MENSAJES_CATALOGO.sinSenal]: m('No hay señal. Intente otra vez cuando vuelva.'),
  [MENSAJES_CATALOGO.invalido]: m('Hay un dato que no es válido. Revíselo e intente otra vez.'),
}

/** Lo que contesta la base (22023) al pedir, cambiar o cancelar una solicitud. Aquí solo para traducirlo. */
const DE_LA_BASE: readonly string[] = [
  m('Una solicitud lleva de 1 a 30 productos.'),
  m('Un producto está repetido en la solicitud.'),
  m('Un producto ya no está disponible. Hay que actualizar la lista y elegir otra vez.'),
  m('Falta al menos un producto que venda Murlota.'),
  m('Esta solicitud ya está confirmada. Para cambiarla, comuníquese con nosotros.'),
  m('Esta cotización cambió. Vuelva a abrir la solicitud.'),
  m('Esta cotización ya venció. Comuníquese con nosotros para actualizarla.'),
  m('Esta solicitud ya no se puede confirmar.'),
  m('Esta cotización ya no se puede renovar. Revise cómo va su solicitud.'),
]

/** Por qué no se guardó, en «usted» y en el idioma de la pantalla. */
export function mensajePortal(error: unknown): string {
  // 22023: la función de la base explica qué falta, en español. Lo que no está en la lista se dice como llegó.
  if (codigoError(error) === '22023') {
    const { message } = error as { message: string }
    return DE_LA_BASE.includes(message) ? t(message) : message
  }
  return t(EN_USTED[mensajeErrorCatalogo(error)] ?? m('No pudimos guardar el cambio. Intente otra vez en un momento.'))
}
