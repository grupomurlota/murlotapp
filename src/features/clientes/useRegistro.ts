import { useRef } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { codigoError, guardarConFolio } from '../../lib/dominio/solicitudes'
import { filas } from '../admin/datosCatalogos'
import { nuevoId } from '../centros/captura/logica'
import type { AvisoCambio } from './datosSolicitudes'

export interface Registrado {
  id: string
  folio: string
  /** Llegó el primer envío, sin lo que se cambió después. */
  sinCambios?: true
}

/** Lo que dice la pantalla al abrir lo que se acaba de registrar. */
export const avisoDeRegistro = ({ sinCambios }: Registrado, exito: string): AvisoCambio =>
  sinCambios ? { error: 'Tu primer envío sí llegó, sin tus últimos cambios.' } : { exito }

/**
 * Registra una sola vez un caso o una solicitud a petición de un cliente, aunque se pierda la respuesta. Úsalo en el
 * formulario: el identificador vive mientras esté abierto.
 */
export function useRegistro(cliente: SupabaseClient, funcion: 'registrar_incidencia' | 'registrar_solicitud', tabla: 'incidencias_cliente' | 'solicitudes') {
  const id = useRef('')
  /** Lo que se mandó sin saber si llegó. */
  const sinRespuesta = useRef<string | null>(null)
  return async (datos: object): Promise<Registrado> => {
    const firma = JSON.stringify(datos)
    if (sinRespuesta.current && sinRespuesta.current !== firma) {
      // El envío anterior no contestó y después cambió algo: si sí llegó, lo nuevo no se guardaría.
      const [ya] = filas<Registrado>(await cliente.from(tabla).select('id, folio').eq('id', id.current))
      if (ya) return { ...ya, sinCambios: true }
    }
    sinRespuesta.current = firma
    try {
      return await guardarConFolio(id, nuevoId, async (nuevo) => {
        const { data, error } = await cliente.rpc(funcion, { p: { id: nuevo, ...datos } })
        if (error) throw error
        return data as Registrado
      })
    } catch (e) {
      // Con código, la base contestó que no lo guardó.
      if (codigoError(e)) sinRespuesta.current = null
      throw e
    }
  }
}
