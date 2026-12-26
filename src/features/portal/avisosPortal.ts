import { createContext, useCallback, useContext, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { esNuevo, masReciente, type Bandeja } from '../../lib/dominio/avisos'
import type { EstadoAvisos } from '../../lib/offline/avisos'
import { siExiste } from '../../lib/offline/operacion'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { useAlVolver } from '../casos/useAlVolver'
import { usePortal, type OrganizacionPortal } from './contextoPortal'
import { pedirPortal, usePedidoPortal } from './usePedidoPortal'

/**
 * Los avisos de la organización que se está viendo (`portal_avisos`, RF-AVI-01), con la misma forma que los del
 * equipo: la `Campana` y `PaginaAvisos` son las mismas. Piden señal: no se guardan en el celular.
 * Lo llama una sola vez `LayoutPortal`.
 */
export function useBandejaPortal(): EstadoAvisos {
  const { cliente } = useSesion()
  const de = usePortal().organizacion.id
  /** Por organización, la marca de «visto» que la base todavía no confirma. */
  const sinConfirmar = useRef(new Map<string, string>())
  const mandarMarca = useCallback(async (c: SupabaseClient, org: string) => {
    const hasta = sinConfirmar.current.get(org)
    if (!hasta) return
    try {
      await pedirPortal(c, 'portal_marcar_avisos_vistos', { p_org: org, p_hasta: hasta })
      if (sinConfirmar.current.get(org) === hasta) sinConfirmar.current.delete(org)
    } catch {
      // Se manda otra vez antes de la siguiente lectura.
    }
  }, [])
  const pedir = useCallback(
    async (c: SupabaseClient) => {
      await mandarMarca(c, de)
      const descargadoEn = new Date().toISOString()
      const respuesta = await siExiste(pedirPortal<Bandeja | null>(c, 'portal_avisos', { p_org: de }), null)
      return { de, descargadoEn, bandeja: respuesta?.avisos ? respuesta : null }
    },
    [de, mandarMarca],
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
    sinConfirmar.current.set(de, bandeja.calculado_en)
    void mandarMarca(cliente, de)
  }, [cliente, bandeja, de, mandarMarca])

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

/**
 * Las demás organizaciones de la persona que tienen avisos nuevos. Se vuelven a pedir cuando el portal se revisa (al
 * volver a la app o a la señal) y al cambiar de organización. Con una sola no pide nada. Lo llama una vez `LayoutPortal`.
 */
export function useOtrasConAvisos(): OrganizacionPortal[] {
  const { organizacion, organizaciones } = usePortal()
  const pedir = useCallback(
    async (c: SupabaseClient) => {
      const revisadas = await Promise.all(
        organizaciones
          .filter((o) => o.id !== organizacion.id)
          .map(async (o) => {
            // Si una falla, esa no se marca; las demás sí.
            const suya = await pedirPortal<Bandeja | null>(c, 'portal_avisos', { p_org: o.id }).catch(() => null)
            return suya?.avisos?.some((a) => esNuevo(a, suya.visto_hasta)) ? [o] : []
          }),
      )
      return revisadas.flat()
    },
    [organizacion.id, organizaciones],
  )
  const { datos } = usePedidoPortal(pedir)
  return (datos ?? []).filter((o) => o.id !== organizacion.id)
}

/** Las da `LayoutPortal` a Inicio y a Cuenta. */
export const ContextoOtrasConAvisos = createContext<OrganizacionPortal[]>([])
export const useOtras = () => useContext(ContextoOtrasConAvisos)
