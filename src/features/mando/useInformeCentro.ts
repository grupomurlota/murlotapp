import { useEffect, useState } from 'react'
import type { InformeSemanal } from '../../lib/mando/informe'
import { siExiste } from '../../lib/offline/operacion'
import { useSesion } from '../../lib/supabase/sesionContexto'

export type LecturaInforme =
  | { estado: 'cargando' }
  | { estado: 'error' }
  /** La base todavía no arma el informe. */
  | { estado: 'no_existe' }
  /** `fallo`: la última vez no se pudo leer; el que se ve es el de antes. */
  | { estado: 'listo'; informe: InformeSemanal; fallo: boolean }

/**
 * El informe de un centro y un corte, en línea: el Mando no lo guarda en el celular. Se vuelve a pedir cuando cambia
 * `vuelta`; mientras llega, sigue a la vista el que había.
 */
export function useInformeCentro(centroId: string, corte: string, vuelta: unknown): { lectura: LecturaInforme; reintentar: () => void } {
  const { cliente } = useSesion()
  const [intento, setIntento] = useState(0)
  const de = `${centroId}|${corte}`
  const [leido, setLeido] = useState<{ de: string; lectura: LecturaInforme } | null>(null)
  useEffect(() => {
    if (!cliente) return
    let activo = true
    const pedir = async (): Promise<LecturaInforme> => {
      const { data, error } = await cliente.rpc('informe_semanal', { p_centro: centroId, p_corte: corte })
      if (error) throw error
      const informe = data as InformeSemanal | null
      if (!informe?.actual) throw new Error('La base no mandó el informe.')
      return { estado: 'listo', informe, fallo: false }
    }
    siExiste<LecturaInforme>(pedir(), { estado: 'no_existe' }).then(
      (lectura) => {
        if (activo) setLeido({ de, lectura })
      },
      () => {
        if (!activo) return
        setLeido((previo) => ({ de, lectura: previo?.de === de && previo.lectura.estado === 'listo' ? { ...previo.lectura, fallo: true } : { estado: 'error' } }))
      },
    )
    return () => {
      activo = false
    }
  }, [cliente, centroId, corte, de, vuelta, intento])
  return {
    lectura: leido?.de === de ? leido.lectura : { estado: 'cargando' },
    reintentar: () => {
      // Sin nada que enseñar se vuelve a decir que se está abriendo.
      setLeido((previo) => (previo?.lectura.estado === 'listo' ? previo : null))
      setIntento((n) => n + 1)
    },
  }
}
