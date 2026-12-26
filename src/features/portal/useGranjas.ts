import { useCallback } from 'react'
import { codigoError } from '../../lib/dominio/solicitudes'
import { useEnLinea } from '../../lib/offline/useEnLinea'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { useCarga } from '../admin/useCarga'
import { usePortal, useRevisarPortal } from './contextoPortal'
import { guardarGranjas, leerGranjas, type GranjasGuardadas } from './guardados'
import type { GranjaPortal } from './tiposPortal'
import { pedirPortal } from './usePedidoPortal'

/** `vistasEn`: nulo si las acaba de contestar la base; si salen del celular, cuándo se guardaron. */
type Granjas = Omit<GranjasGuardadas, 'vistasEn'> & { vistasEn: string | null }

/** Las granjas de la organización, y otra vez al volver la señal. Sin señal, o si falla, las últimas que se vieron. */
export function useGranjas() {
  const { cliente, sesion } = useSesion()
  const { organizacion } = usePortal()
  const revisar = useRevisarPortal()
  const enLinea = useEnLinea()
  const uid = sesion?.user.id ?? ''
  const cargar = useCallback(async (): Promise<Granjas> => {
    try {
      if (!enLinea) throw new Error('Sin señal.')
      const granjas = (await pedirPortal<GranjaPortal[] | null>(cliente!, 'portal_mi_granja', { p_org: organizacion.id })) ?? []
      void guardarGranjas(uid, organizacion.id, granjas)
      return { granjas, vistasEn: null }
    } catch (e) {
      // Sin acceso, lo guardado tampoco se enseña.
      if (codigoError(e) === '42501') void revisar()
      const guardadas = codigoError(e) === '42501' ? null : await leerGranjas(uid, organizacion.id)
      if (!guardadas) throw e
      return guardadas
    }
  }, [cliente, uid, organizacion.id, revisar, enLinea])
  return { ...useCarga(cargar), cargar, enLinea }
}
