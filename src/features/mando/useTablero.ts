import { useCallback, useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { leerTodo } from '../../../supabase/functions/_shared/paginas'
import { sumarDiasFecha } from '../../lib/dominio/fechas'
import type { TareaServidor } from '../../lib/mando/cumplimiento'
import type { IndicadoresRed } from '../../lib/mando/tablero'
import { siExiste } from '../../lib/offline/operacion'
import { useSesion } from '../../lib/supabase/sesionContexto'

export interface DatosTablero {
  red: IndicadoresRed
  /** Las rutinas de todas las semanas pedidas, de los centros donde la persona las ve. */
  tareas: TareaServidor[]
  /** Las que se capturaron después de su día. */
  tardias: ReadonlySet<string>
}

/** `leido`: cuándo se leyeron estas cifras (marca ISO). */
export type LecturaTablero = { estado: 'cargando' } | { estado: 'error' } | { estado: 'no_existe' } | ({ estado: 'listo'; leido: string } & DatosTablero)

/** Semanas por petición: cada tramo se lee por páginas y todos a la vez, para que 26 semanas no vayan en fila. */
const SEMANAS_POR_TRAMO = 4

/** Las cifras de la red y sus rutinas, de las `semanas` que terminan en `corte`. Nulo si la base todavía no trae la función. */
export async function cargarTablero(cliente: SupabaseClient, corte: string, semanas: number): Promise<DatosTablero | null> {
  const tramos = Array.from({ length: Math.ceil(semanas / SEMANAS_POR_TRAMO) }, (_, i) => ({
    desde: sumarDiasFecha(corte, -7 * Math.min(semanas, (i + 1) * SEMANAS_POR_TRAMO)),
    hasta: sumarDiasFecha(corte, -7 * i * SEMANAS_POR_TRAMO - 1),
  }))
  const porTramos = async <T>(tabla: string, columnas: string, orden: string): Promise<T[]> =>
    (
      await Promise.all(
        tramos.map(({ desde, hasta }) =>
          leerTodo<T>((de, a) => cliente.from(tabla).select(columnas).gte('fecha', desde).lte('fecha', hasta).order(orden).range(de, a)),
        ),
      )
    ).flat()
  const pedirRed = async () => {
    const { data, error } = await cliente.rpc('indicadores_red', { p_corte: corte, p_semanas: semanas })
    if (error) throw error
    if (!data) throw new Error('La base no mandó los indicadores.')
    return data as IndicadoresRed
  }
  const [red, tareas, tardias] = await Promise.all([
    siExiste<IndicadoresRed | null>(pedirRed(), null),
    porTramos<TareaServidor>('tareas_rutina', 'id, centro_id, fecha, estado', 'id'),
    siExiste(porTramos<{ tarea_id: string }>('v_tareas_tardias', 'tarea_id, centro_id, fecha', 'tarea_id'), []),
  ])
  if (!red) return null
  return { red, tareas: tareas.map((t) => ({ ...t, fecha: String(t.fecha).slice(0, 10) })), tardias: new Set(tardias.map((t) => t.tarea_id)) }
}

/**
 * El tablero en línea: el Mando no lo guarda en el celular. Al cambiar de semana o de periodo se lee otro;
 * con «Actualizar», o cuando cambia `con`, el que había sigue en la pantalla hasta que llega el nuevo.
 */
export function useTablero(corte: string, semanas: number, con?: unknown) {
  const { cliente } = useSesion()
  const de = `${corte}|${semanas}`
  const [vuelta, setVuelta] = useState(0)
  const [leido, setLeido] = useState<{ de: string; vuelta: number; lectura: LecturaTablero; fallo: boolean } | null>(null)
  useEffect(() => {
    if (!cliente) return
    let activo = true
    cargarTablero(cliente, corte, semanas).then(
      (datos) => {
        if (activo) setLeido({ de, vuelta, lectura: datos ? { estado: 'listo', leido: new Date().toISOString(), ...datos } : { estado: 'no_existe' }, fallo: false })
      },
      () => {
        if (!activo) return
        setLeido((previo) => (previo?.de === de && previo.lectura.estado === 'listo' ? { ...previo, vuelta, fallo: true } : { de, vuelta, lectura: { estado: 'error' }, fallo: true }))
      },
    )
    return () => {
      activo = false
    }
  }, [cliente, corte, semanas, de, vuelta, con])
  const recargar = useCallback(() => setVuelta((v) => v + 1), [])
  const suyo = leido?.de === de ? leido : null
  const lectura: LecturaTablero = suyo?.lectura ?? { estado: 'cargando' }
  return { lectura, recargar, actualizando: suyo !== null && suyo.vuelta !== vuelta, fallo: suyo?.fallo ?? false }
}
