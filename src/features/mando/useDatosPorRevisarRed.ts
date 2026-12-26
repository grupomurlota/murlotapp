import { useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { leerTodo } from '../../../supabase/functions/_shared/paginas'
import { agruparPorRevisar, puedeRevisar, ROLES_REVISAN_DATOS, type DatoPorRevisar } from '../../lib/dominio/datosPorRevisar'
import { siExiste } from '../../lib/offline/operacion'
import { tieneAlgunRol } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { nombresDe, useLectura } from './useDatosMando'

interface Leidos {
  datos: DatoPorRevisar[]
  nombres: Map<string, string>
}

const noLeer = async (): Promise<Leidos | null> => null
/** Nulo si la base todavía no tiene la vista. */
async function leer(cliente: SupabaseClient): Promise<Leidos | null> {
  const datos = await siExiste<DatoPorRevisar[] | null>(
    leerTodo<DatoPorRevisar>((de, a) => cliente.from('v_datos_por_revisar').select('*').order('clave').range(de, a)),
    null,
  )
  return datos && { datos, nombres: await nombresDe(cliente, datos.map((d) => d.revisado_por)) }
}

/** Los datos por revisar que ve esta persona, de un centro o de todos (nulo). */
export function useDatosPorRevisarRed(centroId: string | null) {
  const { roles } = useSesion()
  const { carga, recargar, actualizando } = useLectura(tieneAlgunRol(roles, ROLES_REVISAN_DATOS) ? leer : noLeer)
  // Lo recién aclarado deja de verse desde ya, aunque la lista nueva no haya llegado.
  const [aclaradas, setAclaradas] = useState<ReadonlySet<string>>(new Set())
  const leidos = carga.estado === 'listo' ? carga.datos : null
  const suyos = (leidos?.datos ?? []).filter((d) => puedeRevisar(d, roles) && (centroId === null || d.centro_id === centroId))
  return {
    fallo: carga.estado === 'error',
    /** Hay algo que enseñar: la lista se leyó, aunque venga vacía, o no se pudo leer. */
    hay: leidos !== null || (carga.estado === 'error' && tieneAlgunRol(roles, ROLES_REVISAN_DATOS)),
    nombres: leidos?.nombres ?? new Map<string, string>(),
    pendientes: agruparPorRevisar(suyos.filter((d) => d.motivo === null && !aclaradas.has(d.clave))),
    aclarados: agruparPorRevisar(suyos.filter((d) => d.motivo !== null)),
    recargar,
    actualizando,
    aclarar: (claves: string[]) => {
      setAclaradas((a) => new Set([...a, ...claves]))
      recargar()
    },
  }
}

export type DatosPorRevisarDeLaRed = ReturnType<typeof useDatosPorRevisarRed>
