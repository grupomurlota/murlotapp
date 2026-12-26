import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import { agruparPorRevisar, puedeRevisar, type DatoPorRevisar, type GrupoPorRevisar } from '../dominio/datosPorRevisar'
import { useSesion } from '../supabase/sesionContexto'
import { db, esDeCola, TIPO_DATO_REVISADO, type PayloadRegistro } from './db'
import { encolarRegistro } from './pendientesCentro'

/** La fila de `datos_revisados` con la que se aclara un renglón. */
export const filaDeRevision = ([d, ...demas]: GrupoPorRevisar, motivo: string, id: string = globalThis.crypto.randomUUID()) => ({
  id,
  centro_id: d.centro_id,
  regla: d.regla,
  claves: [d, ...demas].map((x) => x.clave),
  motivo: motivo.trim(),
  hecho_en: new Date().toISOString(),
})

/** «Está bien así»: se guarda en el celular y sale sola con señal. */
export const encolarDatoRevisado = (grupo: GrupoPorRevisar, motivo: string, autorId: string | null): Promise<void> =>
  encolarRegistro(TIPO_DATO_REVISADO, filaDeRevision(grupo, motivo), autorId)

/**
 * Lo que esta persona puede revisar, sin lo que ya aclaró en este celular aunque falte por enviar. Lo que el servidor
 * rechazó vuelve a salir. Nulo mientras se lee el celular.
 */
export function useDatosPorRevisar(datos: readonly DatoPorRevisar[]): GrupoPorRevisar[] | null {
  const { sesion, persona, roles } = useSesion()
  const personaId = sesion?.user?.id ?? persona?.id
  const [aclaradas, setAclaradas] = useState<Set<string> | null>(null)
  useEffect(() => {
    const s = liveQuery(async () => {
      const envios = await db.cola.filter((e) => e.tipo === TIPO_DATO_REVISADO && e.estado !== 'error' && esDeCola(e, personaId)).toArray()
      return new Set(envios.flatMap((e) => (e.payload as PayloadRegistro).fila.claves as string[]))
    }).subscribe({ next: setAclaradas, error: () => setAclaradas(new Set()) })
    return () => s.unsubscribe()
  }, [personaId])
  return aclaradas && agruparPorRevisar(datos.filter((d) => puedeRevisar(d, roles) && !aclaradas.has(d.clave)))
}
