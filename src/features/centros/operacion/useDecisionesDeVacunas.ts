import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import { datosSinDescargar } from '../../../lib/dominio/incubacion'
import { listarCapturasDeRutina } from '../../../lib/offline/cola'
import type { CapturaLocal } from '../../../lib/offline/db'
import type { VacunaCalendario } from '../../../lib/offline/operacion'

/** Una dosis aplazada o aclarada (R-27) en este celular que el calendario descargado todavía no trae. */
export interface DecisionLocal {
  decision: 'aplazada' | 'ya_aplicada'
  /** La nueva fecha o la fecha en que se aplicó. */
  fecha: string
  /** Falso si ya se envió y solo falta descargarla. */
  porEnviar: boolean
}

export type DecisionesDeVacunas = ReadonlyMap<string, DecisionLocal>

/** Una dosis: la vacuna y la semana del plan de una parvada, igual que en la base. */
export const claveDosis = (v: Pick<VacunaCalendario, 'parvada_id' | 'vacuna' | 'semana_edad'>): string => `${v.parvada_id}|${v.vacuna}|${v.semana_edad}`

/**
 * ¿Se muestra? Las que pasaron sin registro, solo si se puede confiar en eso: quien no registra vacunas antes no podía
 * leer las aplicaciones, y en una copia vieja del celular vería como «sin registro» una que sí se aplicó.
 */
export function seMuestra(v: VacunaCalendario, registra: boolean): boolean {
  return v.estado !== 'sin_registro' || registra || v.fecha_efectiva !== undefined
}

/** La más reciente de cada dosis. Lo que está a medias o con error no cuenta: alguien tiene que terminarlo. */
export function decisionesDelCelular(capturas: readonly CapturaLocal[], sincronizadoEn: string | null): DecisionesDeVacunas {
  const decisiones = new Map<string, DecisionLocal>()
  for (const c of [...capturas].sort((a, b) => a.capturadoEn.localeCompare(b.capturadoEn))) {
    const porEnviar = c.estado === 'pendiente' || c.estado === 'enviando'
    if (!porEnviar && !(c.estado === 'enviada' && datosSinDescargar(c, sincronizadoEn))) continue
    const { parvada, vacuna, semana_plan, decision, nueva_fecha, fecha_aplicacion } = c.datos
    const fecha = decision === 'aplazada' ? nueva_fecha : fecha_aplicacion
    if ((decision !== 'aplazada' && decision !== 'ya_aplicada') || typeof fecha !== 'string') continue
    decisiones.set(claveDosis({ parvada_id: String(parvada), vacuna: String(vacuna), semana_edad: Number(semana_plan) }), { decision, fecha, porEnviar })
  }
  return decisiones
}

/** Las decisiones de este celular, en vivo; vacío mientras se leen. */
export function useDecisionesDeVacunas(sincronizadoEn: string | null | undefined): DecisionesDeVacunas {
  const [decisiones, setDecisiones] = useState<DecisionesDeVacunas>(() => new Map())
  useEffect(() => {
    const suscripcion = liveQuery(async () => decisionesDelCelular(await listarCapturasDeRutina('R-27'), sincronizadoEn ?? null)).subscribe({
      next: setDecisiones,
      error: () => undefined,
    })
    return () => suscripcion.unsubscribe()
  }, [sincronizadoEn])
  return decisiones
}
