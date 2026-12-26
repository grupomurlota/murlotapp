import { createContext, useCallback, useContext } from 'react'
import type { CategoriaCaso, EstadoCaso, MensajeCaso, UrgenciaCaso } from '../../lib/dominio/casos'
import type { Medio } from '../../lib/dominio/medios'
import { m } from '../../lib/idioma/idioma'
import { useEnLinea } from '../../lib/offline/useEnLinea'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { useCarga } from '../admin/useCarga'
import { useAlVolver } from '../casos/useAlVolver'
import { usePortal, useRevisarPortal } from './contextoPortal'
import { sinLeer, useVistos } from './vistos'

/** Cada renglón de `portal_incidencias(p_org)`, primero el del mensaje más reciente. */
export interface CasoPortal {
  id: string
  folio: string
  categoria: CategoriaCaso
  urgencia: UrgenciaCaso
  estado: EstadoCaso
  /** Nombre de la granja, si el caso es de una. */
  granja: string | null
  abierta_en: string
  ultimo_en: string
  ultimo_del_equipo: boolean
  /** Cómo llegó, si lo registró Murlota a petición del cliente. No viene si la base es anterior a la app. */
  medio?: Medio | null
}

/** Lo que contesta `portal_incidencia(p_id)`. */
export interface DetalleCasoPortal extends CasoPortal {
  organizacion_id: string
  calificacion: number | null
  mensajes: MensajeCaso[]
}

/** Como los lee el cliente. Se traducen al pintarlos. */
export const ESTADO_PARA_CLIENTE: Record<EstadoCaso, string> = {
  abierta: m('Recibido'),
  en_atencion: m('En atención'),
  esperando_cliente: m('Esperamos su respuesta'),
  resuelta: m('Resuelto'),
  cerrada: m('Cerrado'),
}

/**
 * Los casos de la organización que se está viendo. Se vuelven a pedir al regresar a la app y al volver la señal.
 * `nuevas`: a cuántos les respondió el equipo y todavía no los abre en este celular.
 * Lo llama una sola vez `LayoutPortal`; las pantallas usan `useIncidencias`.
 */
export function useIncidenciasPortal() {
  const { cliente, sesion } = useSesion()
  const { organizacion } = usePortal()
  const revisar = useRevisarPortal()
  const enLinea = useEnLinea()
  const vistos = useVistos(sesion?.user.id ?? '')
  const cargar = useCallback(async () => {
    if (!enLinea) throw new Error('Sin señal.')
    const { data, error } = await cliente!.rpc('portal_incidencias', { p_org: organizacion.id })
    if (error?.code === '42501') void revisar()
    if (error) throw error
    return { de: organizacion.id, casos: (data ?? []) as CasoPortal[] }
  }, [cliente, organizacion.id, revisar, enLinea])
  const { datos, error, recargar } = useCarga(cargar)

  useAlVolver(recargar)

  // Al cambiar de organización, lo de la anterior no se enseña.
  const casos = datos?.de === organizacion.id ? datos.casos : null
  const nuevas = new Set((casos ?? []).filter((c) => sinLeer(c, vistos)).map((c) => c.id))
  return { casos, nuevas, error, recargar, enLinea }
}

/** Los da `LayoutPortal` a la barra, a Inicio y a la lista. */
export const ContextoIncidencias = createContext<ReturnType<typeof useIncidenciasPortal> | null>(null)

export function useIncidencias() {
  const valor = useContext(ContextoIncidencias)
  if (!valor) throw new Error('useIncidencias debe usarse dentro de <LayoutPortal>.')
  return valor
}
