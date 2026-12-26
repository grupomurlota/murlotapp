import { useCallback, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { esNuevo, masReciente, type Bandeja } from '../../lib/dominio/avisos'
import type { EstadoAvisos } from '../../lib/offline/avisos'
import { siExiste } from '../../lib/offline/operacion'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { useAlVolver } from '../casos/useAlVolver'
import { usePortal } from './contextoPortal'
import { pedirPortal, usePedidoPortal } from './usePedidoPortal'

/**
 * Los avisos de la organización que se está viendo (`portal_avisos`, RF-AVI-01), con la misma forma que los del
 * equipo: la `Campana` y `PaginaAvisos` son las mismas. Piden señal: no se guardan en el celular.
 * Lo llama una sola vez `LayoutPortal`.
 */
export function useBandejaPortal(): EstadoAvisos {
  const { cliente } = useSesion()
  const de = usePortal().organizacion.id
  const pedir = useCallback(
    async (c: SupabaseClient) => {
      const descargadoEn = new Date().toISOString()
      const respuesta = await siExiste(pedirPortal<Bandeja | null>(c, 'portal_avisos', { p_org: de }), null)
      return { de, descargadoEn, bandeja: respuesta?.avisos ? respuesta : null }
    },
    [de],
  )
  const { datos, cargando, error, recargar } = usePedidoPortal(pedir)
  useAlVolver(recargar)
  /** Hasta cuándo se vio en este aparato, por si la base todavía no lo sabe. */
  const [marca, setMarca] = useState<{ de: string; hasta: string } | null>(null)

  // Al cambiar de organización, lo de la anterior no se enseña.
  const leido = datos?.de === de ? datos : null
  const bandeja = leido?.bandeja ?? null
  const visto = masReciente(bandeja?.visto_hasta, marca?.de === de ? marca.hasta : null)
  const marcarVistos = useCallback(() => {
    if (!cliente || !bandeja) return
    setMarca({ de, hasta: bandeja.calculado_en })
    // Si falla, la próxima vez que se abra la app vuelven a salir como nuevos.
    void pedirPortal(cliente, 'portal_marcar_avisos_vistos', { p_org: de, p_hasta: bandeja.calculado_en }).catch(() => undefined)
  }, [cliente, bandeja, de])

  return {
    de,
    bandeja,
    visto,
    nuevos: bandeja?.avisos.filter((a) => esNuevo(a, visto)) ?? [],
    descargadoEn: leido?.descargadoEn ?? null,
    cargando: cargando && !bandeja,
    actualizando: cargando,
    error: error !== null,
    // La app puede publicarse antes que su migración.
    disponible: !leido || bandeja !== null,
    actualizar: recargar,
    marcarVistos,
  }
}
