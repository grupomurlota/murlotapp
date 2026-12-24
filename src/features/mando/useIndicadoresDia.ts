import { useCallback, useEffect, useState } from 'react'
import { leerTodo } from '../../../supabase/functions/_shared/paginas'
import { sumarDiasFecha } from '../../lib/dominio/fechas'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { fechaHoyMexico } from '../../lib/supabase/tipos'

export interface FilaIndicador {
  centro_id: string
  fecha: string
  aves: number | null
  mortalidad: number | null
  porcentaje_postura: number | null
  /** Gallinas presentes en la bitácora de reproductoras. Ausente si la base todavía no la trae. */
  hembras?: number | null
  alimento_kg: number | null
}

/** Días que se muestran en Indicadores, contando hoy. */
export const DIAS_INDICADORES = 14

/** Aves, mortalidad, postura y alimento por parvada y día. `filas` nulo: todavía no llegan. */
export function useIndicadoresDia() {
  const { cliente } = useSesion()
  const [filas, setFilas] = useState<FilaIndicador[] | null>(null)
  const [vuelta, setVuelta] = useState(0)
  const [actualizando, setActualizando] = useState(false)
  const [fallo, setFallo] = useState(false)
  useEffect(() => {
    if (!cliente) return
    let activo = true
    const desde = sumarDiasFecha(fechaHoyMexico(), -(DIAS_INDICADORES - 1))
    leerTodo<FilaIndicador>((de, a) =>
      cliente
        .from('v_indicadores_parvada_dia')
        .select('*')
        .gte('fecha', desde)
        .order('parvada_id')
        .order('fecha')
        .order('codigo')
        .range(de, a),
    ).then(
      (todas) => {
        if (!activo) return
        setFilas(todas.map((f) => ({ ...f, fecha: String(f.fecha).slice(0, 10) })))
        setFallo(false)
        setActualizando(false)
      },
      () => {
        if (!activo) return
        // Si ya había datos, siguen en la pantalla.
        setFallo(true)
        setActualizando(false)
      },
    )
    return () => {
      activo = false
    }
  }, [cliente, vuelta])
  const recargar = useCallback(() => {
    setActualizando(true)
    setVuelta((v) => v + 1)
  }, [])
  return { filas, recargar, actualizando, fallo }
}
